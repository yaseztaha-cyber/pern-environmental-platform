const { z } = require('zod');
const { sendError } = require('./error-handler');

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const data = source === 'query' ? req.query : source === 'params' ? req.params : req.body;
    const result = schema.safeParse(data);
    if (!result.success) {
      // F-16: canonical envelope — code + field-level issues in `details`.
      return sendError(res, Object.assign(
        new Error('Validation failed'),
        {
          code: 'VALIDATION_ERROR',
          details: result.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })),
        },
      ), 400);
    }
    req[source] = result.data;
    next();
  };
}

module.exports = { validate, z };
