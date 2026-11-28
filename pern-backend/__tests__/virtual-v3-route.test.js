/**
 * /api/v3/virtual-sensors — real deletion + tenant scoping regression tests.
 * The former DELETE route was a fake stub echoing {deleted:true} without
 * touching the registry. The in-memory registry (satellite-engine) and the
 * durable virtual_sensors table each have their own id plane (string pin id
 * / serial row id); both paths must be honored and gated by org scope.
 */

const request = require('supertest');
const express = require('express');
const db = require('../db');
const satelliteEngine = require('../services/satellite-engine');
const globalV3 = require('../routes/global-v3');

function makeApp(role = 'supervisor', orgId = 'org-a') {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { sub: 'u1', role, organization_id: orgId };
    req.orgId = orgId;
    next();
  });
  app.use('/api/v3', globalV3);
  return app;
}

describe('virtual sensors v3 route', () => {
  afterEach(() => {
    satelliteEngine.virtualSensors.clear();
    vi.restoreAllMocks();
  });

  it('POST stores organization_id from the authenticated user claim', async () => {
    vi.spyOn(satelliteEngine, 'createVirtualSensor')
      .mockResolvedValue({ id: 'vs_x', parameters: ['no2'], organization_id: 'org-a' });
    const create = vi.spyOn(db, 'createVirtualSensor').mockResolvedValue({ id: 1 });

    const res = await request(makeApp('supervisor', 'org-a'))
      .post('/api/v3/virtual-sensors')
      .send({ lat: 30.04, lng: 31.24, name: 'Cairo Pin' });

    expect(res.status).toBe(201);
    expect(res.body.organization_id).toBe('org-a');
    expect(satelliteEngine.createVirtualSensor).toHaveBeenCalledWith(30.04, 31.24, 'Cairo Pin', 'org-a');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org-a' }));
  });

  it('LIST passes the caller org scope (null scope for admins only)', async () => {
    const list = vi.spyOn(satelliteEngine, 'listVirtualSensors').mockReturnValue([]);

    await request(makeApp('supervisor', 'org-a')).get('/api/v3/virtual-sensors');
    expect(list).toHaveBeenLastCalledWith(undefined, undefined, 'org-a');

    await request(makeApp('admin', 'org-a')).get('/api/v3/virtual-sensors');
    expect(list).toHaveBeenLastCalledWith(undefined, undefined, null);
  });

  it('GET :id hides cross-org pins behind 404 for non-admins', async () => {
    satelliteEngine.virtualSensors.set('vs_own', { id: 'vs_own', organization_id: 'org-a' });
    satelliteEngine.virtualSensors.set('vs_other', { id: 'vs_other', organization_id: 'org-b' });

    const own = await request(makeApp('supervisor', 'org-a')).get('/api/v3/virtual-sensors/vs_own');
    expect(own.status).toBe(200);
    expect(own.body.organization_id).toBe('org-a');

    const foreign = await request(makeApp('supervisor', 'org-a')).get('/api/v3/virtual-sensors/vs_other');
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('NOT_FOUND');

    const admin = await request(makeApp('admin', 'org-a')).get('/api/v3/virtual-sensors/vs_other');
    expect(admin.status).toBe(200);
  });

  it('DELETE of an unknown id is a canonical 404, never a fake success', async () => {
    const dbDelete = vi.spyOn(db, 'deleteVirtualSensor').mockResolvedValue(null);

    const res = await request(makeApp('supervisor', 'org-a')).delete('/api/v3/virtual-sensors/vs_missing');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(dbDelete).toHaveBeenCalledWith('vs_missing', { organizationId: 'org-a' });
  });

  it('DELETE removes the in-memory pin and hits the durable registry best-effort', async () => {
    satelliteEngine.virtualSensors.set('vs_s5p_pin1', { id: 'vs_s5p_pin1', organization_id: 'org-a' });
    const dbDelete = vi.spyOn(db, 'deleteVirtualSensor').mockResolvedValue(null);

    const res = await request(makeApp('supervisor', 'org-a')).delete('/api/v3/virtual-sensors/vs_s5p_pin1');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: true, id: 'vs_s5p_pin1' });
    expect(satelliteEngine.virtualSensors.has('vs_s5p_pin1')).toBe(false);
    expect(dbDelete).toHaveBeenCalledWith('vs_s5p_pin1', { organizationId: 'org-a' });
  });

  it('DELETE succeeds for a durable-only row (serial id plane) then 404s on repeat', async () => {
    const dbDelete = vi.spyOn(db, 'deleteVirtualSensor')
      .mockResolvedValueOnce({ id: 7, organization_id: 'org-a' })
      .mockResolvedValueOnce(null);

    const first = await request(makeApp('supervisor', 'org-a')).delete('/api/v3/virtual-sensors/7');
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ deleted: true, id: '7' });

    const again = await request(makeApp('supervisor', 'org-a')).delete('/api/v3/virtual-sensors/7');
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe('NOT_FOUND');
  });

  it('DELETE respects tenant scope: own pin ok, cross-org pin 404, admin unrestricted', async () => {
    satelliteEngine.virtualSensors.set('vs_admin_pin', { id: 'vs_admin_pin', organization_id: 'org-b' });
    const dbDelete = vi.spyOn(db, 'deleteVirtualSensor').mockResolvedValue(null);

    const supervisor = await request(makeApp('supervisor', 'org-a')).delete('/api/v3/virtual-sensors/vs_admin_pin');
    expect(supervisor.status).toBe(404);
    expect(satelliteEngine.virtualSensors.has('vs_admin_pin')).toBe(true);

    const admin = await request(makeApp('admin', 'org-a')).delete('/api/v3/virtual-sensors/vs_admin_pin');
    expect(admin.status).toBe(200);
    expect(admin.body).toEqual({ deleted: true, id: 'vs_admin_pin' });
    expect(satelliteEngine.virtualSensors.has('vs_admin_pin')).toBe(false);
    expect(dbDelete).toHaveBeenLastCalledWith('vs_admin_pin', { organizationId: null });
  });
});
