import { eventTiersResponseSchema } from '@ticket-booking/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { CatalogService } from './catalog.service.js';

export interface CatalogRoutesOptions {
  catalogService: CatalogService;
}

export const catalogRoutes: FastifyPluginAsyncZod<CatalogRoutesOptions> = async (
  app,
  { catalogService },
) => {
  app.get(
    '/events/:id/tiers',
    {
      schema: {
        params: z.object({ id: z.uuid() }),
        response: { 200: eventTiersResponseSchema },
      },
    },
    (request) => catalogService.getEventTiers(request.params.id),
  );
};
