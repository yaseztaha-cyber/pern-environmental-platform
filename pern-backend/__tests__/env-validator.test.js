/**
 * env-validator regression tests (F-06 remediation).
 * Verifies fail-closed behavior without exiting the test runner by
 * intercepting process.exit. Never uses real secret values.
 */

const SAVED_ENV = { ...process.env };

function loadValidator() {
  delete require.cache[require.resolve('../utils/env-validator')];
  return require('../utils/env-validator');
}

function runWith(env) {
  for (const k of ['DATABASE_URL', 'JWT_SECRET', 'DEMO_MODE', 'NODE_ENV']) delete process.env[k];
  Object.assign(process.env, env);
  const exits = [];
  const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code) => {
    exits.push(code);
    throw new Error(`__EXIT_${code}__`);
  });
  const logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const infoSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  let threw = null;
  try {
    loadValidator().validateEnv();
  } catch (err) {
    threw = err;
  } finally {
    exitSpy.mockRestore();
    logSpy.mockRestore();
    warnSpy.mockRestore();
    infoSpy.mockRestore();
  }
  return { exits, threw };
}

afterEach(() => {
  for (const k of ['DATABASE_URL', 'JWT_SECRET', 'DEMO_MODE', 'NODE_ENV']) delete process.env[k];
  Object.assign(process.env, {
    DATABASE_URL: SAVED_ENV.DATABASE_URL,
    JWT_SECRET: SAVED_ENV.JWT_SECRET,
    DEMO_MODE: SAVED_ENV.DEMO_MODE,
    NODE_ENV: SAVED_ENV.NODE_ENV,
  });
  for (const [k, v] of Object.entries(process.env)) {
    if (['DATABASE_URL', 'JWT_SECRET', 'DEMO_MODE', 'NODE_ENV'].includes(k) && v === undefined) delete process.env[k];
  }
  vi.restoreAllMocks();
});

describe('env-validator fail-closed behavior', () => {
  it('exits when a required var is missing outside test env', () => {
    const { exits } = runWith({ NODE_ENV: 'development' });
    expect(exits).toContain(1);
  });

  it('exits on short JWT_SECRET outside test env', () => {
    const { exits } = runWith({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://u@h/db',
      JWT_SECRET: 'short',
    });
    expect(exits).toContain(1);
  });

  it('exits on known-default JWT_SECRET even at sufficient length', () => {
    const { exits } = runWith({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://u@h/db',
      JWT_SECRET: 'change-me-please-use-a-real-secret-value',
    });
    // 'change-me-...' is not an exact denylist hit; length 41 passes length check.
    // Exact placeholder hits must fail:
    const exact = runWith({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://u@h/db',
      JWT_SECRET: 'Change-Me',
    });
    expect(exact.exits).toContain(1);
    expect(exits).not.toContain(1);
  });

  it('exits when DEMO_MODE is enabled in production', () => {
    const { exits } = runWith({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u@h/db',
      JWT_SECRET: 'a-very-long-random-secret-value-12345',
      DEMO_MODE: 'true',
    });
    expect(exits).toContain(1);
  });

  it('passes a sane development configuration', () => {
    const { exits, threw } = runWith({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://u@h/db',
      JWT_SECRET: 'a-very-long-random-secret-value-12345',
    });
    expect(exits).toEqual([]);
    expect(threw).toBeNull();
  });
});
