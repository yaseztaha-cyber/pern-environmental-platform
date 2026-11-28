/**
 * Support Ticket Model
 * Persistent support ticket storage (replaces in-memory array).
 */
const { pool, withFallback, memory, dbAvailable } = require('./connection');
const logger = require('../utils/logger');

if (!memory.supportTickets) memory.supportTickets = [];

async function saveSupportTicket(ticket) {
  try {
    const result = await withFallback(() => pool.query(
      `INSERT INTO support_tickets (id, name, email, subject, message, priority, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, created_at`,
      [ticket.id, ticket.name, ticket.email, ticket.subject, ticket.message, ticket.priority, ticket.status]
    ));
    return { ...ticket, createdAt: result.rows[0].created_at };
  } catch (err) {
    logger.warn('[DB] saveSupportTicket failed', { error: err.message });
    memory.supportTickets.push(ticket);
    if (memory.supportTickets.length > 1000) memory.supportTickets.splice(0, memory.supportTickets.length - 1000);
    return ticket;
  }
}

async function getSupportTickets(limit = 50) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT $1`,
      [limit]
    ));
    return result.rows.map(r => ({
      id: r.id,
      name: r.name,
      email: r.email,
      subject: r.subject,
      message: r.message,
      priority: r.priority,
      status: r.status,
      createdAt: r.created_at,
    }));
  } catch (err) {
    logger.warn('[DB] getSupportTickets failed', { error: err.message });
    return memory.supportTickets.slice(-limit).reverse();
  }
}

module.exports = {
  saveSupportTicket,
  getSupportTickets,
};
