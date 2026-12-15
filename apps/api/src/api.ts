import type { RequestHandler, Router } from 'express';
import type { AnyZodObject, ZodTypeAny } from 'zod';
import { OpenAPIRegistry, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { validate } from './http';

extendZodWithOpenApi(z);

export interface RouteDef {
  method: 'get' | 'post' | 'put' | 'delete';
  path: string;
  summary: string;
  tag: string;
  body?: ZodTypeAny;
  query?: AnyZodObject;
  params?: AnyZodObject;
  response?: ZodTypeAny;
  /** Multipart upload with a single `file` field. */
  upload?: boolean;
  /** Public (no session) endpoint. Default false. */
  public?: boolean;
  /** Extra middleware before the handler (e.g. multer). */
  pre?: RequestHandler[];
  handler: RequestHandler;
}

export const registry = new OpenAPIRegistry();
registry.registerComponent('securitySchemes', 'cookieAuth', {
  type: 'apiKey',
  in: 'cookie',
  name: 'ubi_session',
});

const toOpenApiPath = (p: string): string => p.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

/** Mounts the route on the router AND documents it in OpenAPI from the same Zod schemas. */
export function mount(router: Router, prefix: string, def: RouteDef): void {
  const full = `${prefix}${def.path === '/' ? '' : def.path}`;
  router[def.method](
    full,
    validate({ body: def.body, query: def.query, params: def.params }),
    ...(def.pre ?? []),
    def.handler,
  );
  registry.registerPath({
    method: def.method,
    path: toOpenApiPath(`/api/v1${full}`),
    summary: def.summary,
    tags: [def.tag],
    security: def.public ? [] : [{ cookieAuth: [] }],
    request: {
      params: def.params,
      query: def.query,
      body: def.upload
        ? {
            content: {
              'multipart/form-data': {
                schema: z.object({ file: z.string().openapi({ type: 'string', format: 'binary' }) }),
              },
            },
          }
        : def.body
          ? { content: { 'application/json': { schema: def.body } } }
          : undefined,
    },
    responses: {
      200: {
        description: 'OK',
        content: def.response ? { 'application/json': { schema: def.response } } : undefined,
      },
      422: { description: 'Validation error' },
      401: { description: 'Not signed in' },
    },
  });
}

/** Typed accessor for the validated query (Express 5 query is read-only). */
export function validatedQuery<T>(req: { validatedQuery?: unknown }): T {
  return req.validatedQuery as T;
}
