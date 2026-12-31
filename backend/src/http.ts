import type { ZodTypeAny } from 'zod';
import type { RequestHandler } from 'express';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown): HttpError =>
  new HttpError(400, 'BAD_REQUEST', msg, details);
export const unauthorized = (msg = 'Not signed in'): HttpError => new HttpError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'Forbidden'): HttpError => new HttpError(403, 'FORBIDDEN', msg);
export const notFound = (msg = 'Not found'): HttpError => new HttpError(404, 'NOT_FOUND', msg);
export const conflict = (msg: string, details?: unknown): HttpError =>
  new HttpError(409, 'CONFLICT', msg, details);

/** Validate req.body / req.query / req.params with Zod (every endpoint uses this). */
export function validate(schemas: {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}): RequestHandler {
  return (req, _res, next) => {
    for (const part of ['body', 'query', 'params'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const r = schema.safeParse(req[part]);
      if (!r.success) {
        next(
          new HttpError(
            422,
            'VALIDATION_ERROR',
            'Validation failed',
            r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
          ),
        );
        return;
      }
      if (part === 'query') {
        // Express 5 makes req.query a getter; stash parsed output separately.
        (req as unknown as { validatedQuery: unknown }).validatedQuery = r.data;
      } else {
        (req as unknown as Record<string, unknown>)[part] = r.data;
      }
    }
    next();
  };
}
