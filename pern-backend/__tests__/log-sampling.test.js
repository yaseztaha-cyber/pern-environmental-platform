const express = require('express');
const request = require('supertest');
const WebSocket = require('ws');
const jwt = require('jsonwebtoken');

const logger = require('../utils/logger');
const requestLogger = require('../middleware/request-logger');

function jsonLines(spy) {
  return spy.mock.calls.map(([line]) => JSON.parse(line));
}

describe('logger.sampleError (F-22 log sampling)', () => {
  let errSpy;
  beforeEach(() => {
    logger._resetLogSampling();
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    errSpy.mockRestore();
  });

  it('logs the first 10 occurrences, suppresses the rest until the 100th', () => {
    for (let i = 1; i <= 150; i++) {
      logger.sampleError('db down', 'boom', { path: '/api/sensors' });
    }
    const lines = jsonLines(errSpy);
    // 1..10 individually + the 100th occurrence
    expect(lines.length).toBe(11);
    expect(lines[0].occurrence).toBe(1);
    expect(lines[9].occurrence).toBe(10);
    expect(lines[9].suppressed).toBe(0);
    expect(lines[10].occurrence).toBe(100);
    // occurrences 11..99 were suppressed before this line
    expect(lines[10].suppressed).toBe(89);
    expect(lines[10].message).toBe('boom');
    expect(lines[10].path).toBe('/api/sensors');
  });

  it('tracks keys independently', () => {
    logger.sampleError('key-a', 'a');
    logger.sampleError('key-b', 'b');
    logger.sampleError('key-a', 'a');
    const lines = jsonLines(errSpy);
    expect(lines.map(l => [l.message, l.occurrence])).toEqual([
      ['a', 1],
      ['b', 1],
      ['a', 2],
    ]);
  });

  it('samples repeated 5xx request logs but logs each distinct request shape', async () => {
    const app = express();
    app.use(requestLogger);
    app.get('/fail', (_req, res) => res.status(500).json({ ok: false }));
    app.get('/bad', (_req, res) => res.status(400).json({ ok: false }));

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 12; i++) await request(app).get('/fail');
    await request(app).get('/bad');
    warnSpy.mockRestore();

    const lines = jsonLines(errSpy);
    const failLines = lines.filter(l => l.message === 'HTTP request' && l.url === '/fail');
    expect(failLines.length).toBe(10);
    expect(failLines[9].occurrence).toBe(10);
    expect(failLines[0].status).toBe(500);
  });
});

describe('WebSocket client cap (F-22 backpressure)', () => {
  const PORT = 18000 + Math.floor(Math.random() * 2000);
  let startActuatorWebSocket;
  let stopActuatorWebSocket;

  beforeAll(async () => {
    process.env.WS_MAX_CLIENTS = '1';
    vi.resetModules();
    const imported = await import('../websocket/actuator-ws.js');
    const mod = imported.default || imported;
    startActuatorWebSocket = mod.startActuatorWebSocket;
    stopActuatorWebSocket = mod.stopActuatorWebSocket;
    startActuatorWebSocket(PORT);
  });

  afterAll(() => {
    stopActuatorWebSocket && stopActuatorWebSocket();
    delete process.env.WS_MAX_CLIENTS;
  });

  function connect() {
    const { _JWT_SECRET } = require('../auth');
    const token = jwt.sign({ sub: 'test-user' }, _JWT_SECRET);
    return new WebSocket(`ws://127.0.0.1:${PORT}/?token=${token}`);
  }

  it('accepts connections up to the cap and rejects the next with 1013', async () => {
    const first = connect();
    await new Promise((resolve, reject) => {
      first.on('open', resolve);
      first.on('error', reject);
    });

    const second = connect();
    const [code] = await new Promise((resolve, reject) => {
      second.on('close', (c) => resolve([c]));
      second.on('error', reject);
    });
    expect(code).toBe(1013);

    first.close();
  });
});
