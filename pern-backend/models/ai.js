/**
 * AI Model
 * AI conversations and messages.
 */

const { pool, withFallback } = require('./connection');
const logger = require('../utils/logger');

// ============================================================
// AI CONVERSATIONS
// ============================================================

async function createConversation(id, title, userId, orgId, model) {
  try {
    return await withFallback(() => pool.query(
      `INSERT INTO ai_conversations (id, title, user_id, organization_id, model) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO UPDATE SET updated_at = NOW()`,
      [id, title || 'New Chat', userId || 'anonymous', orgId || 'default', model || null]
    ));
  } catch (err) { logger.warn("[DB] createConversation failed", { error: err.message }); }
}

async function getConversations(userId, orgId, limit = 50) {
  try {
    const conditions = [];
    const params = [];
    let idx = 1;
    if (userId) { conditions.push(`user_id = $${idx++}`); params.push(userId); }
    if (orgId) { conditions.push(`organization_id = $${idx++}`); params.push(orgId); }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await withFallback(() => pool.query(
      `SELECT id, title, model, created_at, updated_at FROM ai_conversations ${where} ORDER BY updated_at DESC LIMIT $${idx}`,
      [...params, limit]
    ));
    return result.rows;
  } catch (err) { logger.warn("[DB] getConversations failed", { error: err.message }); return []; }
}

async function updateConversation(id, updates) {
  const sets = [];
  const params = [];
  let idx = 1;
  if (updates.title) { sets.push(`title = $${idx++}`); params.push(updates.title); }
  if (updates.model) { sets.push(`model = $${idx++}`); params.push(updates.model); }
  sets.push(`updated_at = NOW()`);
  params.push(id);
  try {
    return await withFallback(() => pool.query(
      `UPDATE ai_conversations SET ${sets.join(', ')} WHERE id = $${idx}`, params
    ));
  } catch (err) { logger.warn("[DB] updateConversation failed", { error: err.message }); }
}

async function deleteConversation(id) {
  try {
    return await withFallback(() => pool.query(
      `DELETE FROM ai_conversations WHERE id = $1`, [id]
    ));
  } catch (err) { logger.warn("[DB] deleteConversation failed", { error: err.message }); }
}

async function saveMessage(conversationId, role, content, model, tokensUsed, metadata) {
  try {
    return await withFallback(() => pool.query(
      `INSERT INTO ai_messages (conversation_id, role, content, model, tokens_used, metadata) VALUES ($1, $2, $3, $4, $5, $6)`,
      [conversationId, role, content, model || null, tokensUsed || 0, metadata ? JSON.stringify(metadata) : '{}']
    ));
  } catch (err) { logger.warn("[DB] saveMessage failed", { error: err.message }); }
}

async function getMessages(conversationId, limit = 100) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT id, role, content, model, tokens_used, metadata, created_at FROM ai_messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT $2`,
      [conversationId, limit]
    ));
    return result.rows;
  } catch (err) { logger.warn("[DB] getMessages failed", { error: err.message }); return []; }
}

async function getRecentMessages(conversationId, limit = 12) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT role, content FROM (SELECT role, content, created_at FROM ai_messages WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2) sub ORDER BY created_at ASC`,
      [conversationId, limit]
    ));
    return result.rows;
  } catch (err) { logger.warn("[DB] getRecentMessages failed", { error: err.message }); return []; }
}

async function searchConversations(query, userId, limit = 20) {
  try {
    const conditions = [`(title ILIKE $1 OR id ILIKE $1)`];
    const params = [`%${query}%`];
    let idx = 2;
    if (userId) { conditions.push(`user_id = $${idx++}`); params.push(userId); }
    const where = conditions.join(' AND ');
    const result = await withFallback(() => pool.query(
      `SELECT id, title, model, created_at, updated_at FROM ai_conversations WHERE ${where} ORDER BY updated_at DESC LIMIT $${idx}`,
      [...params, limit]
    ));
    return result.rows;
  } catch (err) { logger.warn("[DB] searchConversations failed", { error: err.message }); return []; }
}

async function getConversation(id) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT id, title, user_id, organization_id, model, created_at, updated_at FROM ai_conversations WHERE id = $1`, [id]
    ));
    return (result.rows || [])[0] || null;
  } catch (err) { logger.warn("[DB] getConversation failed", { error: err.message }); return null; }
}

module.exports = {
  createConversation, getConversation, getConversations, updateConversation, deleteConversation,
  saveMessage, getMessages, getRecentMessages, searchConversations,
};
