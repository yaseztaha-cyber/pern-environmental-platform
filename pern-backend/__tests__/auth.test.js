process.env.DB_CONNECTION_TIMEOUT = '100';

const request = require('supertest');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');

const { _JWT_SECRET: JWT_SECRET } = require('../auth');

const db = require('../db');
const authRouter = require('../routes/auth');

let app;
let testPasswordHash;

beforeAll(async () => {
  testPasswordHash = await bcrypt.hash('testpassword123', 10);
  process.env.ENFORCE_AUTH = 'true';
});

afterAll(() => {
  delete process.env.ENFORCE_AUTH;
});

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(db, 'getUserByEmail').mockResolvedValue(null);
  vi.spyOn(db, 'createLocalUser').mockResolvedValue({});
  vi.spyOn(db, 'setVerificationToken').mockResolvedValue({});
  vi.spyOn(db, 'getUser').mockResolvedValue(null);
  vi.spyOn(db, 'updateUserLastLogin').mockResolvedValue({});

  app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api/auth', authRouter);
});

describe('Auth Routes', () => {
  describe('POST /api/auth/register', () => {
    it('creates user and returns tokens', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'test@example.com', password: 'testpassword123', name: 'Test User' });

      expect(res.status).toBe(201);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.user).toMatchObject({
        email: 'test@example.com',
        name: 'Test User',
        role: 'viewer',
      });
      expect(db.createLocalUser).toHaveBeenCalledOnce();
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns access token with valid credentials', async () => {
      db.getUserByEmail.mockResolvedValue({
        id: 'user_123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'viewer',
        password_hash: testPasswordHash,
        email_verified: true,
      });

      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'test@example.com', password: 'testpassword123' });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.user).toMatchObject({
        id: 'user_123',
        email: 'test@example.com',
      });
    });

    it('returns 401 with invalid credentials', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'wrong@example.com', password: 'wrongpassword' });

      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns user info with valid token', async () => {
      const token = jwt.sign(
        { sub: 'user_123', email: 'test@example.com', name: 'Test User', role: 'viewer' },
        JWT_SECRET,
        { expiresIn: '15m' }
      );
      db.getUser.mockResolvedValue({
        id: 'user_123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'viewer',
        organization_id: 'default',
        email_verified: true,
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: 'user_123',
        email: 'test@example.com',
      });
    });

    it('returns 401 without token when ENFORCE_AUTH=true', async () => {
      const res = await request(app).get('/api/auth/me');

      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('clears refresh cookie', async () => {
      const res = await request(app).post('/api/auth/logout');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const setCookie = res.headers['set-cookie'];
      expect(setCookie).toBeDefined();
      expect(setCookie.some(c => c.includes('pern_refresh_token'))).toBe(true);
    });
  });

  describe('POST /api/auth/refresh', () => {
    it('issues new access token', async () => {
      const refreshToken = jwt.sign(
        { sub: 'user_123', type: 'refresh' },
        JWT_SECRET,
        { expiresIn: '30d' }
      );
      db.getUser.mockResolvedValue({
        id: 'user_123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'viewer',
      });

      const res = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `pern_refresh_token=${refreshToken}`);

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
    });
  });
});
