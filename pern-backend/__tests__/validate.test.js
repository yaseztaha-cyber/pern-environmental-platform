const { validate, z } = require('../middleware/validate');

describe('Zod validate middleware', () => {
  function createReqRes(body) {
    const req = { body, query: {}, params: {} };
    const res = {
      statusCode: null,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(data) { this.body = data; },
    };
    return { req, res };
  }

  it('passes valid body through', () => {
    const schema = z.object({ name: z.string().min(1) });
    const { req, res } = createReqRes({ name: 'test' });
    let called = false;
    validate(schema)(req, res, () => { called = true; });
    expect(called).toBe(true);
    expect(req.body.name).toBe('test');
  });

  it('returns 400 with the canonical error envelope for invalid body', () => {
    const schema = z.object({ name: z.string().min(1) });
    const { req, res } = createReqRes({ name: '' });
    validate(schema)(req, res, () => {});
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toBe('Validation failed');
    expect(res.body.error.details).toBeInstanceOf(Array);
  });

  it('validates query params when source=query', () => {
    const schema = z.object({ page: z.string() });
    const req = { body: {}, query: { page: '1' }, params: {} };
    const res = {
      statusCode: null, body: null,
      status(code) { this.statusCode = code; return this; },
      json(data) { this.body = data; },
    };
    let called = false;
    validate(schema, 'query')(req, res, () => { called = true; });
    expect(called).toBe(true);
  });

  it('validates params when source=params', () => {
    const schema = z.object({ id: z.string() });
    const req = { body: {}, query: {}, params: { id: '123' } };
    const res = {
      statusCode: null, body: null,
      status(code) { this.statusCode = code; return this; },
      json(data) { this.body = data; },
    };
    let called = false;
    validate(schema, 'params')(req, res, () => { called = true; });
    expect(called).toBe(true);
  });

  it('returns error details with path and message', () => {
    const schema = z.object({
      email: z.string().email(),
      age: z.number().min(0),
    });
    const { req, res } = createReqRes({ email: 'bad', age: -5 });
    validate(schema)(req, res, () => {});
    expect(res.statusCode).toBe(400);
    expect(res.body.error.details.length).toBe(2);
    expect(res.body.error.details[0].path).toBe('email');
    expect(res.body.error.details[1].path).toBe('age');
  });

  it('exports z from zod', () => {
    expect(typeof z.string).toBe('function');
    expect(typeof z.object).toBe('function');
    expect(typeof z.number).toBe('function');
  });
});
