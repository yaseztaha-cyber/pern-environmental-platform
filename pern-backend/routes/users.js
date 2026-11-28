/**
 * Users Routes — user management
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireRole, requireOwnership } = require('../middleware/rbac');
const { sendError } = require('../middleware/error-handler');
const { validate, z } = require('../middleware/validate');

const userSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  name: z.string().optional(),
  role: z.string().optional(),
  organization_id: z.string().optional(),
}).passthrough();

/**
 * @swagger
 * /users:
 *   get:
 *     tags: [Users]
 *     summary: List all users
 *     responses:
 *       200:
 *         description: Array of users
 */
router.get('/', requireRole('admin'), async (req, res) => {
  try {
    const users = await db.getUsers(req.orgId);
    res.json(db.toSafeUserList(users));
  } catch (err) { sendError(res, err, 503); }
});

/**
 * @swagger
 * /users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Get user by ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: User details
 *       404:
 *         description: User not found
 */
router.get('/:id', requireOwnership(req => req.params.id), async (req, res) => {
  try {
    const user = await db.getUser(req.params.id);
    if (!user) return sendError(res, Object.assign(new Error('User not found'), { code: 'NOT_FOUND' }), 404);
    res.json(db.toSafeUser(user));
  } catch (err) { sendError(res, Object.assign(new Error('User not found'), { code: 'NOT_FOUND' }), 404); }
});

/**
 * @swagger
 * /users:
 *   post:
 *     tags: [Users]
 *     summary: Create or update a user (admin only)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id, email]
 *             properties:
 *               id:
 *                 type: string
 *               email:
 *                 type: string
 *               name:
 *                 type: string
 *               role:
 *                 type: string
 *     responses:
 *       200:
 *         description: User saved
 */
router.post('/', requireRole('admin'), validate(userSchema), async (req, res) => {
  const { id, email, name, role, organization_id } = req.body;
  if (!id || !email) return sendError(res, Object.assign(new Error('id and email required'), { code: 'VALIDATION_ERROR' }), 400);
  try {
    await db.upsertUser({ id, email, name, role, organization_id });
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     tags: [Users]
 *     summary: Delete a user (admin only)
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: User deleted
 */
router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    await db.deleteUser(req.params.id);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

module.exports = router;
