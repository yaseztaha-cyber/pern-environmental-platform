/**
 * Organizations Routes — organization management and team members
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireRole } = require('../middleware/rbac');
const { requireOrgMembership } = require('../middleware/rbac');
const { sendError } = require('../middleware/error-handler');

/**
 * @swagger
 * /organizations:
 *   get:
 *     tags: [Organizations]
 *     summary: List all organizations
 *     responses:
 *       200:
 *         description: Array of organizations
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Organization'
 */
router.get('/', async (req, res) => {
  try {
    const orgs = await db.getOrganizations();
    res.json(orgs);
  } catch (err) { sendError(res, err); }
});

router.get('/:id', async (req, res) => {
  try {
    const org = await db.getOrganization(req.params.id);
    if (!org) return sendError(res, Object.assign(new Error('Organization not found'), { code: 'NOT_FOUND' }), 404);
    res.json(org);
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /organizations:
 *   post:
 *     tags: [Organizations]
 *     summary: Create a new organization
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id, name]
 *             properties:
 *               id:
 *                 type: string
 *                 description: Unique organization identifier
 *               name:
 *                 type: string
 *                 description: Organization display name
 *               description:
 *                 type: string
 *               ownerId:
 *                 type: string
 *               settings:
 *                 type: object
 *     responses:
 *       200:
 *         description: Organization created
 *       400:
 *         description: Missing required fields
 */
router.post('/', requireRole('admin'), async (req, res) => {
  const { id, name, description, ownerId, settings } = req.body;
  if (!id || !name) return sendError(res, Object.assign(new Error('id and name required'), { code: 'VALIDATION_ERROR' }), 400);
  try {
    await db.upsertOrganization({ id, name, description, ownerId, settings });
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.put('/:id', requireRole('admin'), async (req, res) => {
  try {
    const allowedFields = ['name', 'description', 'settings', 'ownerId'];
    const unknownFields = Object.keys(req.body || {}).filter((k) => !allowedFields.includes(k));
    if (unknownFields.length > 0) {
      return sendError(res, Object.assign(new Error(`Unknown fields: ${unknownFields.join(', ')}`), { code: 'VALIDATION_ERROR' }), 400);
    }
    const { name, description, settings, ownerId } = req.body || {};
    if (name !== undefined && (typeof name !== 'string' || name.trim().length === 0)) {
      return sendError(res, Object.assign(new Error('name must be a non-empty string'), { code: 'VALIDATION_ERROR' }), 400);
    }
    if (description !== undefined && typeof description !== 'string') {
      return sendError(res, Object.assign(new Error('description must be a string'), { code: 'VALIDATION_ERROR' }), 400);
    }
    if (settings !== undefined && (typeof settings !== 'object' || settings === null || Array.isArray(settings))) {
      return sendError(res, Object.assign(new Error('settings must be an object'), { code: 'VALIDATION_ERROR' }), 400);
    }
    if (ownerId !== undefined && typeof ownerId !== 'string') {
      return sendError(res, Object.assign(new Error('ownerId must be a string'), { code: 'VALIDATION_ERROR' }), 400);
    }
    const existing = await db.getOrganization(req.params.id);
    if (!existing) return sendError(res, Object.assign(new Error('Organization not found'), { code: 'NOT_FOUND' }), 404);
    await db.upsertOrganization({ id: req.params.id, ...existing, ...req.body, settings: { ...existing.settings, ...req.body.settings } });
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    await db.deleteOrganization(req.params.id);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.get('/:id/members', requireOrgMembership(), async (req, res) => {
  try {
    const members = await db.getTeamMembers(req.params.id);
    res.json(members);
  } catch (err) { sendError(res, err); }
});

router.post('/:id/members', requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    await db.addTeamMember({ orgId: req.params.id, ...req.body });
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.delete('/:id/members/:userId', requireRole('admin'), async (req, res) => {
  try {
    await db.removeTeamMember(req.params.id, req.params.userId);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.put('/:id/members/:userId/role', requireRole('admin'), async (req, res) => {
  try {
    if (!req.body?.role) return sendError(res, Object.assign(new Error('role required'), { code: 'VALIDATION_ERROR' }), 400);
    const VALID_ROLES = ['admin', 'supervisor', 'researcher', 'operator', 'viewer'];
    if (!VALID_ROLES.includes(req.body.role)) {
      return sendError(res, Object.assign(new Error(`Invalid role. Must be one of: ${VALID_ROLES.join(', ')}`), { code: 'VALIDATION_ERROR' }), 400);
    }
    await db.updateTeamMemberRole(req.params.id, req.params.userId, req.body.role);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

// ===================== BRANDING (Task 7.1) =====================

/**
 * @swagger
 * /organizations/{id}/branding:
 *   get:
 *     tags: [Organizations]
 *     summary: Get branding config for an organization
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Branding config
 */
router.get('/:id/branding', async (req, res) => {
  try {
    const branding = await db.getOrganizationBranding(req.params.id);
    if (!branding) return res.json({ logo_url: '', primary_color: '#7c3aed', company_name: '' });
    res.json(branding);
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /organizations/{id}/branding:
 *   put:
 *     tags: [Organizations]
 *     summary: Save branding config for an organization
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               logo_url:
 *                 type: string
 *               primary_color:
 *                 type: string
 *               company_name:
 *                 type: string
 *     responses:
 *       200:
 *         description: Branding saved
 */
router.put('/:id/branding', requireRole('admin'), async (req, res) => {
  try {
    const existing = await db.getOrganization(req.params.id);
    if (!existing) return sendError(res, Object.assign(new Error('Organization not found'), { code: 'NOT_FOUND' }), 404);
    await db.updateOrganizationBranding(req.params.id, {
      logo_url: req.body.logo_url ?? '',
      primary_color: req.body.primary_color ?? '#7c3aed',
      company_name: req.body.company_name ?? '',
    });
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

module.exports = router;
