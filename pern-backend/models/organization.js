/**
 * Organization Model
 * Organizations, team members, and branding.
 */

const { pool, withFallback } = require('./connection');
const logger = require('../utils/logger');

// ============================================================
// ORGANIZATIONS
// ============================================================

async function getOrganizations() {
  try {
    const result = await withFallback(() => pool.query(`SELECT * FROM organizations ORDER BY created_at DESC`));
    return result.rows;
  } catch (err) { logger.warn("[DB] getOrganizations failed", { error: err.message });
    return [];
  }
}

async function getOrganization(id) {
  try {
    const result = await withFallback(() => pool.query(`SELECT * FROM organizations WHERE id = $1`, [id]));
    return result.rows[0] || null;
  } catch (err) { logger.warn("[DB] getOrganization failed", { error: err.message });
    return null;
  }
}

async function upsertOrganization(org) {
  try {
    return await withFallback(() => pool.query(
      `INSERT INTO organizations (id, name, description, owner_id, settings)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, settings = EXCLUDED.settings`,
      [org.id, org.name, org.description || '', org.ownerId || '', JSON.stringify(org.settings || {})]
    ));
  } catch (err) { logger.warn("[DB] upsertOrganization failed", { error: err.message });
  }
}

async function deleteOrganization(id) {
  try {
    return await withFallback(() => pool.query(`DELETE FROM organizations WHERE id = $1`, [id]));
  } catch (err) { logger.warn("[DB] deleteOrganization failed", { error: err.message });
  }
}

// ============================================================
// TEAM MEMBERS
// ============================================================

async function getTeamMembers(orgId) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT * FROM team_members WHERE organization_id = $1 ORDER BY joined_at DESC`, [orgId]
    ));
    return result.rows;
  } catch (err) { logger.warn("[DB] getTeamMembers failed", { error: err.message });
    return [];
  }
}

async function addTeamMember(member) {
  try {
    return await withFallback(() => pool.query(
      `INSERT INTO team_members (organization_id, user_id, name, email, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (organization_id, user_id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role`,
      [member.orgId, member.userId, member.name, member.email || '', member.role || 'member']
    ));
  } catch (err) { logger.warn("[DB] addTeamMember failed", { error: err.message });
  }
}

async function removeTeamMember(orgId, userId) {
  try {
    return await withFallback(() => pool.query(
      `DELETE FROM team_members WHERE organization_id = $1 AND user_id = $2`, [orgId, userId]
    ));
  } catch (err) { logger.warn("[DB] removeTeamMember failed", { error: err.message });
  }
}

async function updateTeamMemberRole(orgId, userId, role) {
  try {
    return await withFallback(() => pool.query(
      `UPDATE team_members SET role = $3 WHERE organization_id = $1 AND user_id = $2`, [orgId, userId, role]
    ));
  } catch (err) { logger.warn("[DB] updateTeamMemberRole failed", { error: err.message });
  }
}

/**
 * Membership check for server-side tenant enforcement. True when the user is
 * listed in team_members OR carries the org on their user record. Used by
 * requireOrgMembership — never trust client-supplied org context alone.
 */
async function isOrganizationMember(orgId, userId) {
  if (!orgId || !userId) return false;
  try {
    const result = await withFallback(() => pool.query(
      `SELECT 1 FROM team_members WHERE organization_id = $1 AND user_id = $2
       UNION
       SELECT 1 FROM users WHERE id = $2 AND organization_id = $1
       LIMIT 1`, [orgId, userId]
    ));
    return (result.rows || []).length > 0;
  } catch (err) { logger.warn("[DB] isOrganizationMember failed", { error: err.message }); return false; }
}

// ============================================================
// BRANDING (Task 7.1)
// ============================================================

async function getOrganizationBranding(orgId) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT logo_url, primary_color, company_name FROM organizations WHERE id = $1`, [orgId]
    ));
    return result.rows[0] || null;
  } catch (err) { logger.warn("[DB] getOrganizationBranding failed", { error: err.message }); return null; }
}

async function updateOrganizationBranding(orgId, branding) {
  try {
    return await withFallback(() => pool.query(
      `UPDATE organizations SET logo_url = $2, primary_color = $3, company_name = $4 WHERE id = $1`,
      [orgId, branding.logo_url || '', branding.primary_color || '#7c3aed', branding.company_name || '']
    ));
  } catch (err) { logger.warn("[DB] updateOrganizationBranding failed", { error: err.message }); }
}

module.exports = {
  getOrganizations, getOrganization, upsertOrganization, deleteOrganization,
  getTeamMembers, addTeamMember, removeTeamMember, updateTeamMemberRole,
  isOrganizationMember,
  getOrganizationBranding, updateOrganizationBranding,
};
