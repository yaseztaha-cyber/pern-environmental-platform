/**
 * User Model
 * Users, sessions, verification tokens, 2FA, and notification preferences.
 */

const { pool, withFallback } = require('./connection');
const logger = require('../utils/logger');

// ============================================================
// USERS
// ============================================================

async function getUsers(orgId) {
  try {
    const query = orgId
      ? `SELECT * FROM users WHERE organization_id = $1 ORDER BY created_at DESC`
      : `SELECT * FROM users ORDER BY created_at DESC`;
    const params = orgId ? [orgId] : [];
    const result = await pool.query(query, params);
    return result.rows;
  } catch (err) { logger.warn("[DB] getUsers failed", { error: err.message });
    return [];
  }
}

async function getUser(id) {
  try {
    const result = await pool.query(`SELECT * FROM users WHERE id = $1`, [id]);
    return result.rows[0] || null;
  } catch (err) { logger.warn("[DB] getUser failed", { error: err.message });
    return null;
  }
}

async function getUserByEmail(email) {
  try {
    const result = await pool.query(`SELECT * FROM users WHERE email = $1`, [email]);
    return result.rows[0] || null;
  } catch (err) { logger.warn("[DB] getUserByEmail failed", { error: err.message });
    return null;
  }
}

/**
 * Safe user DTO for API responses (F-03 remediation).
 * Allowlist: only fields a client is ever permitted to see. In particular
 * password_hash, two_factor_secret, reset_token(_expires) and
 * verification_token must never leave the server. two_factor_enabled is
 * included as a boolean so Settings can show 2FA status without the secret.
 */
const SAFE_USER_FIELDS = [
  'id', 'email', 'name', 'role', 'organization_id',
  'email_verified', 'two_factor_enabled', 'created_at',
];

function toSafeUser(user) {
  if (!user || typeof user !== 'object') return null;
  const dto = {};
  for (const field of SAFE_USER_FIELDS) {
    if (user[field] !== undefined) dto[field] = user[field];
  }
  return dto;
}

function toSafeUserList(users) {
  if (!Array.isArray(users)) return [];
  return users.map(toSafeUser).filter(Boolean);
}

async function upsertUser(user) {
  try {
    return await pool.query(
      `INSERT INTO users (id, email, name, role, organization_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET
         email = EXCLUDED.email, name = EXCLUDED.name, role = EXCLUDED.role,
         organization_id = EXCLUDED.organization_id`,
      [user.id, user.email, user.name || '', user.role || 'viewer', user.organization_id || 'default']
    );
  } catch (err) { logger.warn("[DB] upsertUser failed", { error: err.message });
  }
}

async function updateUserLastLogin(id) {
  try {
    return await pool.query(`UPDATE users SET last_login = NOW() WHERE id = $1`, [id]);
  } catch (err) { logger.warn("[DB] updateUserLastLogin failed", { error: err.message });
  }
}

async function deleteUser(id) {
  try {
    return await pool.query(`DELETE FROM users WHERE id = $1`, [id]);
  } catch (err) { logger.warn("[DB] deleteUser failed", { error: err.message });
  }
}

async function createLocalUser({ id, email, name, passwordHash, role, organizationId }) {
  try {
    return await pool.query(
      `INSERT INTO users (id, email, name, password_hash, role, organization_id, email_verified)
       VALUES ($1, $2, $3, $4, $5, $6, false)`,
      [id, email, name || '', passwordHash, role || 'viewer', organizationId || 'default']
    );
  } catch (err) {
    throw err;
  }
}

async function setVerificationToken(userId, token) {
  try {
    return await pool.query(
      `UPDATE users SET verification_token = $2 WHERE id = $1`,
      [userId, token]
    );
  } catch (err) { logger.warn("[DB] setVerificationToken failed", { error: err.message }); }
}

async function verifyEmailUser(token) {
  try {
    const result = await pool.query(
      `UPDATE users SET email_verified = true, verification_token = NULL
       WHERE verification_token = $1 RETURNING id, email, name`,
      [token]
    );
    return result.rows[0] || null;
  } catch (err) { logger.warn("[DB] verifyEmailUser failed", { error: err.message }); return null; }
}

async function setResetToken(userId, token, expires) {
  try {
    return await pool.query(
      `UPDATE users SET reset_token = $2, reset_token_expires = $3 WHERE id = $1`,
      [userId, token, expires]
    );
  } catch (err) { logger.warn("[DB] setResetToken failed", { error: err.message }); }
}

async function getUserByResetToken(token) {
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE reset_token = $1 AND reset_token_expires > NOW()`,
      [token]
    );
    return result.rows[0] || null;
  } catch (err) { logger.warn("[DB] getUserByResetToken failed", { error: err.message }); return null; }
}

async function resetPasswordHash(userId, passwordHash) {
  try {
    return await pool.query(
      `UPDATE users SET password_hash = $2, reset_token = NULL, reset_token_expires = NULL WHERE id = $1`,
      [userId, passwordHash]
    );
  } catch (err) { logger.warn("[DB] resetPasswordHash failed", { error: err.message }); }
}

// ============================================================
// NOTIFICATION PREFERENCES
// ============================================================

async function getNotificationPreferences(userId) {
  try {
    const result = await pool.query(
      `SELECT * FROM notification_preferences WHERE user_id = $1`, [userId]
    );
    return result.rows;
  } catch (err) { logger.warn("[DB] getNotificationPreferences failed", { error: err.message });
    return [];
  }
}

async function saveNotificationPreference(pref) {
  const typesJson = typeof pref.alert_types === 'object'
    ? JSON.stringify(pref.alert_types)
    : JSON.stringify(pref.alert_types || ['critical', 'warning']);
  try {
    return await pool.query(
      `INSERT INTO notification_preferences (user_id, channel, alert_types, enabled)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, channel) DO UPDATE SET alert_types = EXCLUDED.alert_types, enabled = EXCLUDED.enabled`,
      [pref.user_id, pref.channel, typesJson, pref.enabled !== false]
    );
  } catch (err) { logger.warn("[DB] saveNotificationPreference failed", { error: err.message });
  }
}

async function deleteNotificationPreference(userId, channel) {
  try {
    return await pool.query(
      `DELETE FROM notification_preferences WHERE user_id = $1 AND channel = $2`, [userId, channel]
    );
  } catch (err) { logger.warn("[DB] deleteNotificationPreference failed", { error: err.message });
  }
}

// ============================================================
// 2FA / TOTP
// ============================================================

async function setTwoFactorSecret(userId, secret) {
  try {
    await pool.query(
      `UPDATE users SET two_factor_secret = $2 WHERE id = $1`,
      [userId, secret]
    );
  } catch (err) { logger.warn("[DB] setTwoFactorSecret failed", { error: err.message }); }
}

async function setTwoFactorEnabled(userId, enabled) {
  try {
    await pool.query(
      `UPDATE users SET two_factor_enabled = $2 WHERE id = $1`,
      [userId, enabled]
    );
  } catch (err) { logger.warn("[DB] setTwoFactorEnabled failed", { error: err.message }); }
}

async function getTwoFactorSecret(userId) {
  try {
    const result = await pool.query(
      `SELECT two_factor_secret, two_factor_enabled FROM users WHERE id = $1`,
      [userId]
    );
    return result.rows[0] || null;
  } catch (err) { logger.warn("[DB] getTwoFactorSecret failed", { error: err.message }); return null; }
}

// ============================================================
// SESSIONS (Task 5.4)
// ============================================================

async function createSession(session) {
  try {
    return await withFallback(() => pool.query(
      `INSERT INTO sessions (id, user_id, user_agent, ip) VALUES ($1, $2, $3, $4)`,
      [session.id, session.user_id, session.user_agent || '', session.ip || '']
    ));
  } catch (err) { logger.warn("[DB] createSession failed", { error: err.message }); }
}

async function getSessionsByUser(userId) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT * FROM sessions WHERE user_id = $1 ORDER BY created_at DESC`, [userId]
    ));
    return result.rows;
  } catch (err) { logger.warn("[DB] getSessionsByUser failed", { error: err.message }); return []; }
}

async function updateSessionLastActive(sessionId) {
  try {
    await withFallback(() => pool.query(
      `UPDATE sessions SET last_active_at = NOW() WHERE id = $1 AND revoked = false`, [sessionId]
    ));
  } catch (err) { logger.warn("[DB] updateSessionLastActive failed", { error: err.message }); }
}

async function getSessionById(id) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT * FROM sessions WHERE id = $1`, [id]
    ));
    return (result.rows || [])[0] || null;
  } catch (err) { logger.warn("[DB] getSessionById failed", { error: err.message }); return null; }
}

async function revokeSession(id) {
  try {
    return await withFallback(() => pool.query(
      `UPDATE sessions SET revoked = true WHERE id = $1`, [id]
    ));
  } catch (err) { logger.warn("[DB] revokeSession failed", { error: err.message }); }
}

async function deleteSession(id) {
  try {
    return await withFallback(() => pool.query(
      `DELETE FROM sessions WHERE id = $1`, [id]
    ));
  } catch (err) { logger.warn("[DB] deleteSession failed", { error: err.message }); }
}

module.exports = {
  getUsers, getUser, getUserByEmail, upsertUser, updateUserLastLogin, deleteUser,
  toSafeUser, toSafeUserList, SAFE_USER_FIELDS,
  createLocalUser, setVerificationToken, verifyEmailUser,
  setResetToken, getUserByResetToken, resetPasswordHash,
  getNotificationPreferences, saveNotificationPreference, deleteNotificationPreference,
  setTwoFactorSecret, setTwoFactorEnabled, getTwoFactorSecret,
  createSession, getSessionsByUser, getSessionById, updateSessionLastActive, revokeSession, deleteSession,
};
