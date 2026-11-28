/**
 * Auth Routes — self-hosted JWT + bcrypt authentication
 * POST /register, POST /login, POST /logout, GET /me, POST /refresh,
 * POST /forgot-password, POST /reset-password, POST /verify-email, POST /resend-verification
 */

const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const db = require('../db');
const logger = require('../utils/logger');
const { validate, z } = require('../middleware/validate');
const { _JWT_SECRET } = require('../auth');
const { sendError } = require('../middleware/error-handler');

const router = express.Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const ACCESS_EXPIRES = process.env.JWT_ACCESS_EXPIRES || '15m';
const REFRESH_EXPIRES = process.env.JWT_REFRESH_EXPIRES || '30d';
const REFRESH_DAYS = 30;
const BCRYPT_ROUNDS = 12;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5174';
const isProd = process.env.NODE_ENV === 'production';

function generateToken(payload, expires) {
  return jwt.sign(payload, _JWT_SECRET, { expiresIn: expires });
}

function setRefreshCookie(res, token) {
  res.cookie('pern_refresh_token', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'strict' : 'lax',
    maxAge: REFRESH_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearRefreshCookie(res) {
  res.clearCookie('pern_refresh_token', { path: '/' });
}

function getTransporter() {
  const host = process.env.SMTP_HOST;
  if (!host) return null;
  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    } : undefined,
  });
}

function validateEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePassword(pw) {
  return typeof pw === 'string' && pw.length >= 8;
}

// ===================== DEMO STATUS (public) =====================
// Lets the login UI show/hide demo access. Reports server-side config only;
// loopback eligibility is still enforced per-request by grantDemoIdentity.
router.get('/demo-status', (req, res) => {
  const { isDemoMode } = require('../auth');
  res.json({ demoMode: isDemoMode() });
});

// ===================== REGISTER =====================
router.post('/register', validate(registerSchema), async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return sendError(res, Object.assign(new Error('Name, email, and password are required'), { code: "VALIDATION_ERROR" }), 400);
    }
    if (!validateEmail(email)) {
      return sendError(res, Object.assign(new Error('Invalid email format'), { code: "VALIDATION_ERROR" }), 400);
    }
    if (!validatePassword(password)) {
      return sendError(res, Object.assign(new Error('Password must be at least 8 characters'), { code: "VALIDATION_ERROR" }), 400);
    }

    const existing = await db.getUserByEmail(email.toLowerCase().trim());
    if (existing) {
      return sendError(res, Object.assign(new Error('An account with this email already exists'), { code: "CONFLICT" }), 409);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const userId = `user_${crypto.randomBytes(12).toString('hex')}`;
    const verificationToken = crypto.randomBytes(32).toString('hex');

    await db.createLocalUser({
      id: userId,
      email: email.toLowerCase().trim(),
      name: name.trim(),
      passwordHash,
      role: 'viewer',
      organizationId: 'default',
    });

    await db.setVerificationToken(userId, verificationToken);

    // Send verification email (best-effort)
    const transporter = getTransporter();
    if (transporter) {
      const verifyUrl = `${FRONTEND_URL}/#/verify-email?token=${verificationToken}`;
      try {
        await transporter.sendMail({
          from: process.env.SMTP_FROM || 'noreply@pern.local',
          to: email.toLowerCase().trim(),
          subject: 'Verify your PERN account',
          html: `<p>Welcome to PERN Platform!</p><p>Click the link below to verify your email:</p><p><a href="${verifyUrl}">Verify Email</a></p><p>This link expires in 24 hours.</p>`,
          text: `Welcome to PERN Platform! Verify your email: ${verifyUrl}`,
        });
      } catch (err) {
        logger.warn('[Auth] Failed to send verification email', { error: err.message });
      }
    }

    // Generate tokens
    const accessToken = generateToken({ sub: userId, email: email.toLowerCase().trim(), name: name.trim(), role: 'viewer', organization_id: 'default' }, ACCESS_EXPIRES);
    const refreshToken = generateToken({ sub: userId, type: 'refresh' }, REFRESH_EXPIRES);
    setRefreshCookie(res, refreshToken);

    // Create session record (Task 5.4)
    const sessionId = crypto.randomBytes(16).toString('hex');
    await db.createSession({
      id: sessionId,
      user_id: userId,
      user_agent: req.headers['user-agent'] || '',
      ip: req.ip || '',
    });

    res.status(201).json({
      accessToken,
      user: {
        id: userId,
        email: email.toLowerCase().trim(),
        name: name.trim(),
        role: 'viewer',
        emailVerified: false,
      },
    });
  } catch (err) {
    logger.error('[Auth] Register failed', { error: err.message });
    sendError(res, Object.assign(new Error('Registration failed'), { code: "INTERNAL_ERROR" }), 500);
  }
});

// ===================== LOGIN =====================
router.post('/login', validate(loginSchema), async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return sendError(res, Object.assign(new Error('Email and password are required'), { code: "VALIDATION_ERROR" }), 400);
    }

    const user = await db.getUserByEmail(email.toLowerCase().trim());
    if (!user || !user.password_hash) {
      return sendError(res, Object.assign(new Error('Invalid email or password'), { code: "UNAUTHORIZED" }), 401);
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return sendError(res, Object.assign(new Error('Invalid email or password'), { code: "UNAUTHORIZED" }), 401);
    }

    // Email verification gate: require verified email before login.
    // Re-enabled per remediation plan Task 2.1.
    // TEMPorarily disabled on 2026-10-24 (user request): REQUIRE_EMAIL_VERIFICATION=false in .env turns it off.
    if (!user.email_verified && process.env.REQUIRE_EMAIL_VERIFICATION !== 'false') {
      return sendError(res, Object.assign(new Error('Please verify your email before logging in'), { code: 'EMAIL_NOT_VERIFIED' }), 403);
    }

    await db.updateUserLastLogin(user.id);

    // Check if 2FA is enabled
    if (user.two_factor_enabled) {
      const tempToken = generateToken({ sub: user.id, type: '2fa-pending' }, '5m');
      return res.json({ requires2FA: true, tempToken });
    }

    const accessToken = generateToken({ sub: user.id, email: user.email, name: user.name, role: user.role || 'viewer', organization_id: user.organization_id || 'default' }, ACCESS_EXPIRES);
    const refreshToken = generateToken({ sub: user.id, type: 'refresh' }, REFRESH_EXPIRES);
    setRefreshCookie(res, refreshToken);

    // Create session record (Task 5.4)
    const sessionId = crypto.randomBytes(16).toString('hex');
    await db.createSession({
      id: sessionId,
      user_id: user.id,
      user_agent: req.headers['user-agent'] || '',
      ip: req.ip || '',
    });

    res.json({
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role || 'viewer',
        emailVerified: user.email_verified,
      },
    });
  } catch (err) {
    logger.error('[Auth] Login failed', { error: err.message });
    sendError(res, Object.assign(new Error('Login failed'), { code: "INTERNAL_ERROR" }), 500);
  }
});

// ===================== LOGOUT =====================
router.post('/logout', async (req, res) => {
  try {
    // Best-effort revocation of the caller's session(s). Sessions are
    // persisted in the `sessions` table; refresh tokens are stateless JWTs
    // carried in the httpOnly cookie, so clearing the cookie plus revoking
    // the DB session row(s) fully terminates the session.
    let userId = null;
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const accessToken = match ? match[1] : null;
    const refreshToken = req.cookies?.pern_refresh_token || null;
    for (const token of [accessToken, refreshToken]) {
      if (!token || userId) break;
      try {
        const decoded = jwt.verify(token, _JWT_SECRET);
        if (decoded?.sub) userId = decoded.sub;
      } catch { /* try next token */ }
    }
    if (userId) {
      try {
        const sessions = await db.getSessionsByUser(userId);
        if (Array.isArray(sessions)) {
          for (const s of sessions) {
            if (s?.id && !s.revoked) {
              try { await db.revokeSession(s.id); } catch { /* best-effort */ }
            }
          }
        }
      } catch { /* best-effort: still clear cookie below */ }
    }
  } catch { /* never fail logout on revocation errors */ }
  clearRefreshCookie(res);
  res.json({ success: true });
});

// ===================== ME =====================
router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1] : null;
    if (!token) return sendError(res, Object.assign(new Error('No token provided'), { code: "UNAUTHORIZED" }), 401);

    let decoded;
    try {
      decoded = jwt.verify(token, _JWT_SECRET);
    } catch {
      // Invalid/foreign token: only a demo-eligible local request may proceed.
      const { grantDemoIdentity } = require('../auth');
      const demo = grantDemoIdentity(req);
      if (!demo) {
        return sendError(res, Object.assign(new Error('Invalid token'), { code: "UNAUTHORIZED" }), 401);
      }
      return res.json({
        id: demo.sub,
        name: 'Demo User',
        email: 'demo@pern.dev',
        role: demo.role,
        demo: true,
      });
    }
    const user = await db.getUser(decoded.sub);
    if (!user) return sendError(res, Object.assign(new Error('User not found'), { code: "NOT_FOUND" }), 404);

    res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role || 'viewer',
      organizationId: user.organization_id,
      emailVerified: user.email_verified,
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return sendError(res, Object.assign(new Error('Token expired'), { code: 'TOKEN_EXPIRED' }), 401);
    }
    return sendError(res, Object.assign(new Error('Invalid token'), { code: "UNAUTHORIZED" }), 401);
  }
});

// ===================== REFRESH =====================
router.post('/refresh', async (req, res) => {
  try {
    const token = req.cookies?.pern_refresh_token;
    if (!token) return sendError(res, Object.assign(new Error('No refresh token'), { code: "UNAUTHORIZED" }), 401);

    const decoded = jwt.verify(token, _JWT_SECRET);
    if (decoded.type !== 'refresh') return sendError(res, Object.assign(new Error('Invalid refresh token'), { code: "UNAUTHORIZED" }), 401);

    const user = await db.getUser(decoded.sub);
    if (!user) return sendError(res, Object.assign(new Error('User not found'), { code: "UNAUTHORIZED" }), 401);

    const accessToken = generateToken({ sub: user.id, email: user.email, name: user.name, role: user.role || 'viewer', organization_id: user.organization_id || 'default' }, ACCESS_EXPIRES);
    const newRefreshToken = generateToken({ sub: user.id, type: 'refresh' }, REFRESH_EXPIRES);
    setRefreshCookie(res, newRefreshToken);

    res.json({ accessToken });
  } catch (err) {
    clearRefreshCookie(res);
    if (err.name === 'TokenExpiredError') {
      return sendError(res, Object.assign(new Error('Refresh token expired'), { code: "UNAUTHORIZED" }), 401);
    }
    return sendError(res, Object.assign(new Error('Invalid refresh token'), { code: "UNAUTHORIZED" }), 401);
  }
});

// ===================== VERIFY EMAIL =====================
router.post('/verify-email', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return sendError(res, Object.assign(new Error('Verification token required'), { code: "VALIDATION_ERROR" }), 400);

    const user = await db.verifyEmailUser(token);
    if (!user) return sendError(res, Object.assign(new Error('Invalid or expired verification token'), { code: "VALIDATION_ERROR" }), 400);

    res.json({ success: true, message: 'Email verified successfully' });
  } catch (err) {
    sendError(res, Object.assign(new Error('Verification failed'), { code: "INTERNAL_ERROR" }), 500);
  }
});

// ===================== RESEND VERIFICATION =====================
router.post('/resend-verification', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return sendError(res, Object.assign(new Error('Email required'), { code: "VALIDATION_ERROR" }), 400);

    const user = await db.getUserByEmail(email.toLowerCase().trim());
    if (!user) return res.json({ success: true }); // Don't reveal if user exists

    if (user.email_verified) {
      return res.json({ success: true, message: 'Email already verified' });
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    await db.setVerificationToken(user.id, verificationToken);

    const transporter = getTransporter();
    if (transporter) {
      const verifyUrl = `${FRONTEND_URL}/#/verify-email?token=${verificationToken}`;
      try {
        await transporter.sendMail({
          from: process.env.SMTP_FROM || 'noreply@pern.local',
          to: user.email,
          subject: 'Verify your PERN account',
          html: `<p>Click the link below to verify your email:</p><p><a href="${verifyUrl}">Verify Email</a></p><p>This link expires in 24 hours.</p>`,
          text: `Verify your email: ${verifyUrl}`,
        });
      } catch (err) {
        logger.warn('[Auth] Failed to resend verification email', { error: err.message });
      }
    }

    res.json({ success: true });
  } catch (err) {
    sendError(res, Object.assign(new Error('Failed to resend verification'), { code: "INTERNAL_ERROR" }), 500);
  }
});

// ===================== FORGOT PASSWORD =====================
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return sendError(res, Object.assign(new Error('Email required'), { code: "VALIDATION_ERROR" }), 400);

    const user = await db.getUserByEmail(email.toLowerCase().trim());
    if (!user) return res.json({ success: true }); // Don't reveal if user exists

    const resetToken = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await db.setResetToken(user.id, resetToken, expires);

    const transporter = getTransporter();
    if (transporter) {
      const resetUrl = `${FRONTEND_URL}/#/reset-password?token=${resetToken}`;
      try {
        await transporter.sendMail({
          from: process.env.SMTP_FROM || 'noreply@pern.local',
          to: user.email,
          subject: 'Reset your PERN password',
          html: `<p>You requested a password reset.</p><p><a href="${resetUrl}">Reset Password</a></p><p>This link expires in 1 hour.</p><p>If you didn't request this, ignore this email.</p>`,
          text: `Reset your password: ${resetUrl}`,
        });
      } catch (err) {
        logger.warn('[Auth] Failed to send reset email', { error: err.message });
      }
    }

    res.json({ success: true });
  } catch (err) {
    sendError(res, Object.assign(new Error('Failed to process request'), { code: "INTERNAL_ERROR" }), 500);
  }
});

// ===================== RESET PASSWORD =====================
router.post('/reset-password', async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return sendError(res, Object.assign(new Error('Token and password required'), { code: "VALIDATION_ERROR" }), 400);
    if (!validatePassword(password)) {
      return sendError(res, Object.assign(new Error('Password must be at least 8 characters'), { code: "VALIDATION_ERROR" }), 400);
    }

    const user = await db.getUserByResetToken(token);
    if (!user) return sendError(res, Object.assign(new Error('Invalid or expired reset token'), { code: "VALIDATION_ERROR" }), 400);

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await db.resetPasswordHash(user.id, passwordHash);

    res.json({ success: true, message: 'Password reset successfully' });
  } catch (err) {
    sendError(res, Object.assign(new Error('Password reset failed'), { code: "INTERNAL_ERROR" }), 500);
  }
});

// ===================== 2FA / TOTP =====================

/**
 * @swagger
 * /auth/2fa/setup:
 *   post:
 *     tags: [Auth]
 *     summary: Generate TOTP secret and QR code for 2FA setup
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: QR code data URL and secret
 */
router.post('/2fa/setup', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1] : null;
    if (!token) return sendError(res, Object.assign(new Error('No token provided'), { code: "UNAUTHORIZED" }), 401);

    const decoded = jwt.verify(token, _JWT_SECRET);
    const user = await db.getUser(decoded.sub);
    if (!user) return sendError(res, Object.assign(new Error('User not found'), { code: "NOT_FOUND" }), 404);

    const secret = speakeasy.generateSecret({
      name: `PERN Platform (${user.email})`,
      issuer: 'PERN EIQ',
      length: 20,
    });

    await db.setTwoFactorSecret(user.id, secret.base32);

    const qrCodeDataUrl = await QRCode.toDataURL(secret.otpauth_url);

    res.json({
      secret: secret.base32,
      qrCode: qrCodeDataUrl,
      message: 'Scan the QR code with your authenticator app, then verify with the 6-digit code.',
    });
  } catch (err) {
    logger.error('[Auth] 2FA setup failed', { error: err.message });
    sendError(res, Object.assign(new Error('2FA setup failed'), { code: "INTERNAL_ERROR" }), 500);
  }
});

/**
 * @swagger
 * /auth/2fa/verify:
 *   post:
 *     tags: [Auth]
 *     summary: Verify TOTP token and enable 2FA for user
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [code]
 *             properties:
 *               code:
 *                 type: string
 *     responses:
 *       200:
 *         description: 2FA enabled successfully
 */
router.post('/2fa/verify', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1] : null;
    if (!token) return sendError(res, Object.assign(new Error('No token provided'), { code: "UNAUTHORIZED" }), 401);

    const decoded = jwt.verify(token, _JWT_SECRET);
    const user = await db.getUser(decoded.sub);
    if (!user) return sendError(res, Object.assign(new Error('User not found'), { code: "NOT_FOUND" }), 404);

    const { code } = req.body;
    if (!code) return sendError(res, Object.assign(new Error('6-digit code required'), { code: "VALIDATION_ERROR" }), 400);

    const secretData = await db.getTwoFactorSecret(user.id);
    if (!secretData?.two_factor_secret) {
      return sendError(res, Object.assign(new Error('Run /2fa/setup first'), { code: "VALIDATION_ERROR" }), 400);
    }

    const verified = speakeasy.totp.verify({
      secret: secretData.two_factor_secret,
      encoding: 'base32',
      token: String(code),
      window: 1,
    });

    if (!verified) {
      return sendError(res, Object.assign(new Error('Invalid code. Please try again.'), { code: "VALIDATION_ERROR" }), 400);
    }

    await db.setTwoFactorEnabled(user.id, true);
    res.json({ success: true, message: '2FA enabled successfully' });
  } catch (err) {
    logger.error('[Auth] 2FA verify failed', { error: err.message });
    sendError(res, Object.assign(new Error('2FA verification failed'), { code: "INTERNAL_ERROR" }), 500);
  }
});

/**
 * @swagger
 * /auth/2fa/disable:
 *   post:
 *     tags: [Auth]
 *     summary: Disable 2FA for user
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 2FA disabled
 */
router.post('/2fa/disable', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1] : null;
    if (!token) return sendError(res, Object.assign(new Error('No token provided'), { code: "UNAUTHORIZED" }), 401);

    const decoded = jwt.verify(token, _JWT_SECRET);
    const user = await db.getUser(decoded.sub);
    if (!user) return sendError(res, Object.assign(new Error('User not found'), { code: "NOT_FOUND" }), 404);

    const { code } = req.body || {};
    const secretData = await db.getTwoFactorSecret(user.id);
    if (!secretData?.two_factor_enabled) {
      return sendError(res, Object.assign(new Error('2FA is not enabled'), { code: "VALIDATION_ERROR" }), 400);
    }

    // Require TOTP code to disable 2FA (same verification as /2fa/verify)
    if (!code) {
      return sendError(res, Object.assign(new Error('6-digit code required'), { code: "VALIDATION_ERROR" }), 400);
    }
    if (!secretData.two_factor_secret) {
      return sendError(res, Object.assign(new Error('2FA not configured. Run /2fa/setup first'), { code: "VALIDATION_ERROR" }), 400);
    }
    {
      const verified = speakeasy.totp.verify({
        secret: secretData.two_factor_secret,
        encoding: 'base32',
        token: String(code),
        window: 1,
      });
      if (!verified) return sendError(res, Object.assign(new Error('Invalid code'), { code: "UNAUTHORIZED" }), 401);
    }

    await db.setTwoFactorEnabled(user.id, false);
    res.json({ success: true, message: '2FA disabled' });
  } catch (err) {
    logger.error('[Auth] 2FA disable failed', { error: err.message });
    sendError(res, Object.assign(new Error('Failed to disable 2FA'), { code: "INTERNAL_ERROR" }), 500);
  }
});

/**
 * @swagger
 * /auth/2fa/login:
 *   post:
 *     tags: [Auth]
 *     summary: Complete login with 2FA TOTP code
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [tempToken, code]
 *             properties:
 *               tempToken:
 *                 type: string
 *               code:
 *                 type: string
 *     responses:
 *       200:
 *         description: Access token and user info
 */
router.post('/2fa/login', async (req, res) => {
  try {
    const { tempToken, code } = req.body;
    if (!tempToken || !code) {
      return sendError(res, Object.assign(new Error('tempToken and code are required'), { code: "VALIDATION_ERROR" }), 400);
    }

    let decoded;
    try {
      decoded = jwt.verify(tempToken, _JWT_SECRET);
    } catch {
      return sendError(res, Object.assign(new Error('Invalid or expired temporary token'), { code: "UNAUTHORIZED" }), 401);
    }

    if (decoded.type !== '2fa-pending') {
      return sendError(res, Object.assign(new Error('Invalid token type'), { code: "VALIDATION_ERROR" }), 400);
    }

    const user = await db.getUser(decoded.sub);
    if (!user) return sendError(res, Object.assign(new Error('User not found'), { code: "NOT_FOUND" }), 404);

    const secretData = await db.getTwoFactorSecret(user.id);
    if (!secretData?.two_factor_secret) {
      return sendError(res, Object.assign(new Error('2FA not configured'), { code: "VALIDATION_ERROR" }), 400);
    }

    const verified = speakeasy.totp.verify({
      secret: secretData.two_factor_secret,
      encoding: 'base32',
      token: String(code),
      window: 1,
    });

    if (!verified) {
      return sendError(res, Object.assign(new Error('Invalid code'), { code: "UNAUTHORIZED" }), 401);
    }

    await db.updateUserLastLogin(user.id);

    const accessToken = generateToken({ sub: user.id, email: user.email, name: user.name, role: user.role || 'viewer', organization_id: user.organization_id || 'default' }, ACCESS_EXPIRES);
    const refreshToken = generateToken({ sub: user.id, type: 'refresh' }, REFRESH_EXPIRES);
    setRefreshCookie(res, refreshToken);

    res.json({
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role || 'viewer',
        emailVerified: user.email_verified,
      },
    });
  } catch (err) {
    logger.error('[Auth] 2FA login failed', { error: err.message });
    sendError(res, Object.assign(new Error('2FA login failed'), { code: "INTERNAL_ERROR" }), 500);
  }
});

// ===================== SESSIONS (Task 5.4) =====================

function extractUserId(req) {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1] : null;
    if (!token) return null;
    const decoded = jwt.verify(token, _JWT_SECRET);
    return decoded.sub;
  } catch { return null; }
}

/**
 * @swagger
 * /auth/sessions:
 *   get:
 *     tags: [Auth]
 *     summary: List active sessions for current user
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Array of active sessions
 */
router.get('/sessions', async (req, res) => {
  try {
    const userId = extractUserId(req);
    if (!userId) return sendError(res, Object.assign(new Error('Unauthorized'), { code: "UNAUTHORIZED" }), 401);
    const sessions = await db.getSessionsByUser(userId);
    res.json(sessions);
  } catch (err) {
    logger.error('[Auth] Get sessions failed', { error: err.message });
    sendError(res, err);
  }
});

/**
 * @swagger
 * /auth/sessions/{id}:
 *   delete:
 *     tags: [Auth]
 *     summary: Revoke a specific session
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Session revoked
 */
router.delete('/sessions/:id', async (req, res) => {
  try {
    const userId = extractUserId(req);
    if (!userId) return sendError(res, Object.assign(new Error('Unauthorized'), { code: "UNAUTHORIZED" }), 401);
    const session = await db.getSessionById(req.params.id);
    if (!session) return sendError(res, Object.assign(new Error('Session not found'), { code: "NOT_FOUND" }), 404);
    if (session.user_id !== userId) {
      return sendError(res, Object.assign(new Error('Session not found'), { code: "NOT_FOUND" }), 404);
    }
    await db.revokeSession(req.params.id);
    res.json({ success: true });
  } catch (err) {
    logger.error('[Auth] Revoke session failed', { error: err.message });
    sendError(res, Object.assign(new Error('Failed to revoke session'), { code: "INTERNAL_ERROR" }), 500);
  }
});

module.exports = router;
