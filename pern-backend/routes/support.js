/**
 * Support Routes — support ticket management (persistent PostgreSQL store)
 */
const express = require('express');
const router = express.Router();
const rateLimiter = require('../middleware/rate-limiter');
const { requireRole } = require('../middleware/rbac');
const { sendError } = require('../middleware/error-handler');
const db = require('../db');

const ticketLimiter = rateLimiter(60000, 10);

// Ticket contents include names/emails (PII): listing is admin-only.
router.get('/tickets', requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const tickets = await db.getSupportTickets(50);
    res.json(tickets);
  } catch (err) {
    sendError(res, Object.assign(new Error('Failed to load tickets'), { code: 'INTERNAL_ERROR' }), 500);
  }
});

// Public contact form by design (pre-auth), abuse-limited.
router.post('/ticket', ticketLimiter, async (req, res) => {
  const { name, email, subject, message, priority } = req.body;
  if (!name || !email || !message) {
    return sendError(res, Object.assign(new Error('name, email, and message are required'), { code: 'VALIDATION_ERROR' }), 400);
  }
  const ticket = {
    id: 'st-' + Date.now(),
    subject: subject || 'No Subject',
    status: 'open',
    priority: priority || 'medium',
    name, email, message,
  };
  try {
    const saved = await db.saveSupportTicket(ticket);
    res.json({ success: true, ticket: saved });
  } catch (err) {
    sendError(res, Object.assign(new Error('Failed to save ticket'), { code: 'INTERNAL_ERROR' }), 500);
  }
});

module.exports = router;
