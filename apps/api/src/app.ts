import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Config } from './config.js';
import { createPool } from './db/pool.js';
import { startSweeper, type Sweeper } from './jobs/release-expired-holds.js';
import { bookingRoutes } from './modules/booking/booking.routes.js';
import { createBookingService } from './modules/booking/booking.service.js';
import { catalogRoutes } from './modules/catalog/catalog.routes.js';
import { createCatalogService } from './modules/catalog/catalog.service.js';
import type { PaymentGateway } from './modules/payment/payment.gateway.js';
import { createSimulatedGateway } from './modules/payment/simulated.gateway.js';
import { registerErrorHandler } from './plugins/error-handler.js';

const healthResponseSchema = z.object({ status: z.literal('ok') });

function loggerOptions(config: Config): FastifyServerOptions['logger'] {
  // pino-pretty is only a dev dependency.
  if (config.NODE_ENV === 'development') {
    return { level: config.LOG_LEVEL, transport: { target: 'pino-pretty' } };
  }
  return { level: config.LOG_LEVEL };
}

export interface AppDependencies {
  paymentGateway?: PaymentGateway;
}

// No listen() here, so tests can call inject() without opening a port.
export function buildApp(config: Config, deps: AppDependencies = {}): FastifyInstance {
  const app = Fastify({ logger: loggerOptions(config) }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);

  const pool = createPool(config.DATABASE_URL);
  // Without a listener, an idle connection dropped by Postgres crashes the process.
  pool.on('error', (err) => app.log.error({ err }, 'idle database connection error'));

  let sweeper: Sweeper | undefined;
  if (config.SWEEPER_INTERVAL_SECONDS > 0) {
    app.addHook('onReady', () => {
      sweeper = startSweeper(pool, config.SWEEPER_INTERVAL_SECONDS * 1000, app.log);
    });
  }
  // Stop the sweeper before closing the pool, so a run isn't cut off mid-query.
  app.addHook('onClose', async () => {
    await sweeper?.stop();
    await pool.end();
  });

  app.register(catalogRoutes, { prefix: '/api', catalogService: createCatalogService(pool) });
  app.register(bookingRoutes, {
    prefix: '/api',
    bookingService: createBookingService({
      pool,
      paymentGateway: deps.paymentGateway ?? createSimulatedGateway(config.PAYMENT_DELAY_MS),
      holdTtlSeconds: config.HOLD_TTL_SECONDS,
      log: app.log,
    }),
  });

  // Don't check the DB here, or a short DB outage gets every instance restarted.
  app.get('/health', { schema: { response: { 200: healthResponseSchema } } }, () => ({
    status: 'ok' as const,
  }));

  return app;
}
