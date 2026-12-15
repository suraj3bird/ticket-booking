import {
  bookingListResponseSchema,
  bookingResponseSchema,
  createBookingRequestSchema,
  payBookingRequestSchema,
} from '@ticket-booking/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireMockUser } from '../../plugins/mock-user.js';
import type { BookingService } from './booking.service.js';

export interface BookingRoutesOptions {
  bookingService: BookingService;
}

// looseObject keeps the other headers instead of stripping them.
const reserveHeadersSchema = z.looseObject({ 'idempotency-key': z.uuid() });
const bookingParamsSchema = z.object({ id: z.uuid() });

export const bookingRoutes: FastifyPluginAsyncZod<BookingRoutesOptions> = async (
  app,
  { bookingService },
) => {
  requireMockUser(app);

  app.post(
    '/bookings',
    {
      schema: {
        headers: reserveHeadersSchema,
        body: createBookingRequestSchema,
        response: { 200: bookingResponseSchema, 201: bookingResponseSchema },
      },
    },
    async (request, reply) => {
      const { booking, created } = await bookingService.reserve({
        userId: request.userId,
        idempotencyKey: request.headers['idempotency-key'],
        request: request.body,
      });
      return reply.status(created ? 201 : 200).send(booking);
    },
  );

  app.get(
    '/bookings',
    { schema: { response: { 200: bookingListResponseSchema } } },
    async (request) => ({ bookings: await bookingService.listBookings(request.userId) }),
  );

  app.get(
    '/bookings/:id',
    {
      schema: {
        params: bookingParamsSchema,
        response: { 200: bookingResponseSchema },
      },
    },
    (request) => bookingService.getBooking(request.params.id, request.userId),
  );

  app.post(
    '/bookings/:id/pay',
    {
      schema: {
        params: bookingParamsSchema,
        body: payBookingRequestSchema,
        response: { 200: bookingResponseSchema },
      },
    },
    (request) =>
      bookingService.pay({
        bookingId: request.params.id,
        userId: request.userId,
        paymentToken: request.body.simulate,
      }),
  );
};
