// Test setup file - sets environment variables before tests run

process.env.ENFORCE_AUTH = 'true';
process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'false';
process.env.JWT_SECRET = 'test-secret-key-for-testing-only-32chars-long-enough';
process.env.PERN_AI_URL = 'http://localhost:8000';