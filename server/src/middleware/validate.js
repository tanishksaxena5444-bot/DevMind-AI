'use strict';

module.exports = schema => (req, res, next) => {
  const parsed = schema.safeParse({
    body: req.body,
    params: req.params,
    query: req.query,
  });

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: parsed.error.issues.map(issue => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
      requestId: req.requestId,
    });
  }

  // Controllers historically read req.body / req.params directly. Replace
  // them with Zod's parsed values so trimming, coercion, defaults, and unknown
  // key stripping are actually applied after validation.
  req.validated = parsed.data;
  if (Object.hasOwn(parsed.data, 'body')) req.body = parsed.data.body;
  if (Object.hasOwn(parsed.data, 'params')) req.params = parsed.data.params;
  if (Object.hasOwn(parsed.data, 'query')) {
    // Express 5 exposes req.query through a prototype getter, so define an
    // own property instead of assigning to the getter-only accessor.
    Object.defineProperty(req, 'query', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: parsed.data.query,
    });
  }

  return next();
};
