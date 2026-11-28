/**
 * Shared Dashboards API
 * CRUD for user-created dashboard configurations.
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const logger = require('../utils/logger');
const { sendError } = require('../middleware/error-handler');

/**
 * Ownership gate for a single dashboard row. Visible to its owner, members
 * of the same organization (org-shared rows), anyone when public, or admins.
 * Writes require ownership or admin. Never trusts client-supplied identity.
 */
function callerOf(req) {
  return req.user?.sub ?? req.user?.id ?? null;
}

function canRead(row, req, callerId) {
  if (!row) return false;
  const role = req.user?.role;
  if (role === 'admin') return true;
  if (row.user_id === callerId) return true;
  if (row.is_public) return true;
  if (row.organization_id && req.orgId && row.organization_id === req.orgId) return true;
  return false;
}

function canWrite(row, req, callerId) {
  if (!row || !callerId) return false;
  if (req.user?.role === 'admin') return true;
  return row.user_id === callerId;
}

// GET /api/shared-dashboards — list all dashboards for the current user
router.get('/', async (req, res) => {
  try {
    // Identity comes from the verified JWT/demo context — never client headers.
    const userId = req.user?.sub ?? req.user?.id;
    if (!userId) {
      return sendError(res, Object.assign(new Error('Unauthorized'), { code: 'UNAUTHORIZED' }), 401);
    }
    if (!req.orgId) {
      return sendError(res, Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }), 403);
    }
    const orgId = req.orgId;

    const result = await db.query(
      `SELECT * FROM shared_dashboards WHERE (user_id = $1 OR organization_id = $2 OR is_public = true) ORDER BY updated_at DESC`,
      [userId, orgId]
    );
    res.json(result.rows || []);
  } catch (err) {
    logger.warn('[SharedDashboards] List failed', { error: err.message });
    // In-memory fallback
    sendError(res, err, 503);
  }
});

// GET /api/shared-dashboards/:id — get a single dashboard
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM shared_dashboards WHERE id = $1', [req.params.id]);
    if (!result.rows || result.rows.length === 0) {
      return sendError(res, Object.assign(new Error('Dashboard not found'), { code: 'NOT_FOUND' }), 404);
    }
    const row = result.rows[0];
    if (!canRead(row, req, callerOf(req))) {
      return sendError(res, Object.assign(new Error('Dashboard not found'), { code: 'NOT_FOUND' }), 404);
    }
    res.json(row);
  } catch (err) {
    logger.warn('[SharedDashboards] Get failed', { error: err.message });
    sendError(res, err, 500);
  }
});

// POST /api/shared-dashboards — create a new dashboard
router.post('/', async (req, res) => {
  try {
    const { name, description, layout, is_public } = req.body;
    if (!name) return sendError(res, Object.assign(new Error('Name is required'), { code: 'VALIDATION_ERROR' }), 400);

    const userId = callerOf(req);
    if (!userId) {
      return sendError(res, Object.assign(new Error('Unauthorized'), { code: 'UNAUTHORIZED' }), 401);
    }
    if (!req.orgId) {
      return sendError(res, Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }), 403);
    }
    const orgId = req.orgId;
    const id = `dash-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const result = await db.query(
      `INSERT INTO shared_dashboards (id, name, description, layout, user_id, organization_id, is_public)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [id, name, description || '', JSON.stringify(layout || {}), userId, orgId, is_public || false]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    logger.warn('[SharedDashboards] Create failed', { error: err.message });
    sendError(res, err, 500);
  }
});

// PUT /api/shared-dashboards/:id — update a dashboard
router.put('/:id', async (req, res) => {
  try {
    const { name, description, layout, is_public } = req.body;
    const existing = await db.query('SELECT * FROM shared_dashboards WHERE id = $1', [req.params.id]);
    const row = (existing.rows || [])[0];
    if (!row) {
      return sendError(res, Object.assign(new Error('Dashboard not found'), { code: 'NOT_FOUND' }), 404);
    }
    if (!canWrite(row, req, callerOf(req))) {
      return sendError(res, Object.assign(new Error('Dashboard not found'), { code: 'NOT_FOUND' }), 404);
    }
    const result = await db.query(
      `UPDATE shared_dashboards SET
         name = COALESCE($1, name),
         description = COALESCE($2, description),
         layout = COALESCE($3, layout),
         is_public = COALESCE($4, is_public),
         updated_at = NOW()
       WHERE id = $5 RETURNING *`,
      [name, description, layout ? JSON.stringify(layout) : null, is_public, req.params.id]
    );

    if (!result.rows || result.rows.length === 0) {
      return sendError(res, Object.assign(new Error('Dashboard not found'), { code: 'NOT_FOUND' }), 404);
    }
    res.json(result.rows[0]);
  } catch (err) {
    logger.warn('[SharedDashboards] Update failed', { error: err.message });
    sendError(res, err, 500);
  }
});

// DELETE /api/shared-dashboards/:id — delete a dashboard
router.delete('/:id', async (req, res) => {
  try {
    const existing = await db.query('SELECT * FROM shared_dashboards WHERE id = $1', [req.params.id]);
    const row = (existing.rows || [])[0];
    if (!row) {
      return sendError(res, Object.assign(new Error('Dashboard not found'), { code: 'NOT_FOUND' }), 404);
    }
    if (!canWrite(row, req, callerOf(req))) {
      return sendError(res, Object.assign(new Error('Dashboard not found'), { code: 'NOT_FOUND' }), 404);
    }
    const result = await db.query('DELETE FROM shared_dashboards WHERE id = $1 RETURNING id', [req.params.id]);
    if (!result.rows || result.rows.length === 0) {
      return sendError(res, Object.assign(new Error('Dashboard not found'), { code: 'NOT_FOUND' }), 404);
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    logger.warn('[SharedDashboards] Delete failed', { error: err.message });
    sendError(res, err, 500);
  }
});

module.exports = router;
