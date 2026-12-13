import type { FastifyInstance, FastifyRequest } from 'fastify';
import { UnauthorizedError } from '../errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
  }
}

const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

// Stands in for real auth. With real auth, a verified token would set userId here
// and the routes using it would not change.
function readUserId(request: FastifyRequest): void {
  const header = request.headers['x-user-id'];
  if (typeof header !== 'string' || !USER_ID_PATTERN.test(header)) {
    throw new UnauthorizedError('Missing or invalid x-user-id header');
  }
  request.userId = header;
}

/** Requires x-user-id on every route registered in this plugin scope. */
export function requireMockUser(app: FastifyInstance): void {
  app.decorateRequest('userId', '');
  app.addHook('onRequest', async (request) => readUserId(request));
}
