import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Config } from './config.js';

const healthResponseSchema = z.object({ status: z.literal('ok') });

function loggerOptions(config: Config): FastifyServerOptions['logger'] {
  // pino-pretty is only a dev dependency.
  if (config.NODE_ENV === 'development') {
    return { level: config.LOG_LEVEL, transport: { target: 'pino-pretty' } };
  }
  return { level: config.LOG_LEVEL };
}

// No listen() here, so tests can call inject() without opening a port.
export function buildApp(config: Config): FastifyInstance {
  const app = Fastify({ logger: loggerOptions(config) }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Don't check the DB here, or a short DB outage gets every instance restarted.
  app.get('/health', { schema: { response: { 200: healthResponseSchema } } }, () => ({
    status: 'ok' as const,
  }));

  return app;
}
