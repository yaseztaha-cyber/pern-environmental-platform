process.env.DB_CONNECTION_TIMEOUT = '100';

const request = require('supertest');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('../db');
const usersRouter = require('../routes/users');

let app;

function testAuth(req, res, next) {
  const role = req.headers['x-test-role'];
  const sub = req.headers['x-test-sub'];
  if (role) {
    req.user = { sub: sub || 'test-user-id', role };
  }
  next();
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(db, 'getUsers').mockResolvedValue([]);
  vi.spyOn(db, 'getUser').mockResolvedValue(null);
  vi.spyOn(db, 'deleteUser').mockResolvedValue({});

  app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api/users', testAuth, usersRouter);
});

describe('Users Routes', () => {
  describe('GET /api/users', () => {
    it('returns safe DTO array for admin (no secret columns)', async () => {
      const mockUsers = [
        { id: 'user_1', email: 'a@test.com', name: 'User A', role: 'admin', organization_id: 'org-a', email_verified: true, password_hash: 'HASH', two_factor_secret: 'TOTP', reset_token: 'RST', reset_token_expires: 'tomorrow', verification_token: 'VRF' },
        { id: 'user_2', email: 'b@test.com', name: 'User B', role: 'viewer', organization_id: 'org-a', password_hash: 'HASH2' },
      ];
      db.getUsers.mockResolvedValue(mockUsers);

      const res = await request(app)
        .get('/api/users')
        .set('X-Test-Role', 'admin');

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      expect(res.body[0]).toMatchObject({
        id: 'user_1', email: 'a@test.com', name: 'User A', role: 'admin',
        organization_id: 'org-a', email_verified: true,
      });
      for (const row of res.body) {
        expect(row.password_hash).toBeUndefined();
        expect(row.two_factor_secret).toBeUndefined();
        expect(row.reset_token).toBeUndefined();
        expect(row.reset_token_expires).toBeUndefined();
        expect(row.verification_token).toBeUndefined();
      }
      expect(db.getUsers).toHaveBeenCalledOnce();
    });

    it('returns 403 for non-admin roles', async () => {
      const res = await request(app)
        .get('/api/users')
        .set('X-Test-Role', 'viewer');

      expect(res.status).toBe(403);
      expect(db.getUsers).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/users/:id', () => {
    it('returns safe DTO for self (no secret columns)', async () => {
      const mockUser = { id: 'user_1', email: 'a@test.com', name: 'User A', role: 'viewer', password_hash: 'HASH', two_factor_secret: 'TOTP', reset_token: 'RST', verification_token: 'VRF' };
      db.getUser.mockResolvedValue(mockUser);

      const res = await request(app)
        .get('/api/users/user_1')
        .set('X-Test-Role', 'viewer')
        .set('X-Test-Sub', 'user_1');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: 'user_1', email: 'a@test.com', name: 'User A', role: 'viewer' });
      expect(res.body.password_hash).toBeUndefined();
      expect(res.body.two_factor_secret).toBeUndefined();
      expect(res.body.reset_token).toBeUndefined();
      expect(res.body.verification_token).toBeUndefined();
      expect(db.getUser).toHaveBeenCalledWith('user_1');
    });

    it('returns 403 for another non-admin user', async () => {
      db.getUser.mockResolvedValue({ id: 'user_1', email: 'a@test.com' });

      const res = await request(app)
        .get('/api/users/user_1')
        .set('X-Test-Role', 'viewer')
        .set('X-Test-Sub', 'user_2');

      expect(res.status).toBe(403);
    });

    it('returns single user for admin', async () => {
      const mockUser = { id: 'user_1', email: 'a@test.com', name: 'User A', role: 'admin' };
      db.getUser.mockResolvedValue(mockUser);

      const res = await request(app)
        .get('/api/users/user_1')
        .set('X-Test-Role', 'admin');

      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockUser);
    });
  });

  describe('toSafeUser serializer', () => {
    const { toSafeUser, toSafeUserList } = require('../models/user');

    it('strips all secret material, keeps two_factor_enabled flag', () => {
      const dto = toSafeUser({
        id: 'u1', email: 'a@test.com', name: 'A', role: 'viewer',
        organization_id: 'org-a', email_verified: true, two_factor_enabled: true,
        password_hash: 'H', two_factor_secret: 'S', reset_token: 'R',
        reset_token_expires: 'E', verification_token: 'V', created_at: 'now',
      });
      expect(dto).toEqual({
        id: 'u1', email: 'a@test.com', name: 'A', role: 'viewer',
        organization_id: 'org-a', email_verified: true, two_factor_enabled: true,
        created_at: 'now',
      });
    });

    it('returns null for null/non-object input and [] for non-array lists', () => {
      expect(toSafeUser(null)).toBeNull();
      expect(toSafeUser('x')).toBeNull();
      expect(toSafeUserList(null)).toEqual([]);
      expect(toSafeUserList('x')).toEqual([]);
    });
  });

  describe('DELETE /api/users/:id', () => {
    it('succeeds with admin role', async () => {
      const res = await request(app)
        .delete('/api/users/user_2')
        .set('X-Test-Role', 'admin');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(db.deleteUser).toHaveBeenCalledWith('user_2');
    });

    it('returns 403 with non-admin role', async () => {
      const res = await request(app)
        .delete('/api/users/user_2')
        .set('X-Test-Role', 'viewer');

      expect(res.status).toBe(403);
      expect(db.deleteUser).not.toHaveBeenCalled();
    });
  });
});
