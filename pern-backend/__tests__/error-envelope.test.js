/**
 * F-16: canonical error envelope + 503-on-failure discipline.
 *  - AI outage must be a 503 with the deterministic fallback inside the
 *    error envelope — never a silent 200;
 *  - conversation-store outage must not masquerade as an empty list;
 *  - upstream proxy failures must not be 200s full of nulls.
 */
const request = require('supertest');
const express = require('express');

const chatbotRouter = require('../routes/chatbot');
const aiRouter = require('../services/ai-router');
const aiCopilot = require('../services/ai-copilot');
const conversationMemory = require('../services/conversation-memory');
const openaqRouter = require('../routes/openaq');

function makeApp(router, mount) {
  const app = express();
  app.use(express.json());
  app.use(mount, router);
  return app;
}

describe('Error envelope honesty (F-16)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('chatbot route', () => {
    it('returns 503 AI_UNAVAILABLE with the fallback inside the envelope when the AI service fails', async () => {
      vi.spyOn(aiCopilot, 'buildLiveContext').mockResolvedValue({});
      vi.spyOn(aiRouter, 'chat').mockRejectedValue(new Error('openrouter 500'));
      const res = await request(makeApp(chatbotRouter, '/chatbot'))
        .post('/chatbot/chat')
        .send({ message: 'hello' });
      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('AI_UNAVAILABLE');
      expect(res.body.fallback.model).toBe('fallback');
      expect(res.body.fallback.response).toContain('temporarily offline');
    });

    it('validates an empty message with the canonical 400 envelope', async () => {
      const res = await request(makeApp(chatbotRouter, '/chatbot'))
        .post('/chatbot/chat')
        .send({ message: '   ' });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('does not mask a conversation-store outage as an empty list', async () => {
      vi.spyOn(conversationMemory, 'list').mockRejectedValue(new Error('db down'));
      const res = await request(makeApp(chatbotRouter, '/chatbot')).get('/chatbot/conversations');
      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeTruthy();
    });
  });

  describe('openaq proxy', () => {
    it('returns 503 UPSTREAM_UNAVAILABLE on upstream failure (no 200 full of nulls)', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
      const res = await request(makeApp(openaqRouter, '/openaq')).get('/openaq?city=Cairo');
      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('UPSTREAM_UNAVAILABLE');
      expect(res.body.pm25).toBeUndefined();
    });

    it('returns 503 UPSTREAM_NO_DATA when the upstream payload lacks current data', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
      const res = await request(makeApp(openaqRouter, '/openaq')).get('/openaq?city=Cairo');
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('UPSTREAM_NO_DATA');
    });

    it('returns real values when the upstream is healthy', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          current: { pm2_5: 12, pm10: 20, nitrogen_dioxide: 5, ozone: 30, time: '2026-10-15T00:00' },
        }),
      }));
      const res = await request(makeApp(openaqRouter, '/openaq')).get('/openaq?city=Cairo');
      expect(res.status).toBe(200);
      expect(res.body.pm25).toBe(12);
    });

    it('validates a missing city with the canonical 400 envelope', async () => {
      const res = await request(makeApp(openaqRouter, '/openaq')).get('/openaq');
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
