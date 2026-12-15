import {
  bookingListResponseSchema,
  bookingResponseSchema,
  errorResponseSchema,
  eventTiersResponseSchema,
  type BookingListResponse,
  type BookingResponse,
  type CreateBookingRequest,
  type ErrorCode,
  type EventTiersResponse,
  type PayBookingRequest,
} from '@ticket-booking/shared';

/** Server error codes, plus one for when the request never reached the server. */
export type ApiErrorCode = ErrorCode | 'NETWORK_ERROR';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Any of the shared Zod schemas. Typed by shape so this app needn't depend on zod itself. */
interface ResponseSchema<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  userId?: string;
  idempotencyKey?: string;
  body?: unknown;
}

async function request<T>(
  path: string,
  schema: ResponseSchema<T>,
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.userId) headers['x-user-id'] = options.userId;
  if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      "Can't reach the server. Check your connection and try again.",
    );
  }

  const json: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const parsed = errorResponseSchema.safeParse(json);
    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      throw new ApiError(res.status, code, message, details);
    }
    throw new ApiError(res.status, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiError(res.status, 'INTERNAL_ERROR', 'Unexpected response from the server.');
  }
  return parsed.data;
}

export function getEventTiers(eventId: string): Promise<EventTiersResponse> {
  return request(`/events/${eventId}/tiers`, eventTiersResponseSchema);
}

export function createBooking(
  userId: string,
  idempotencyKey: string,
  body: CreateBookingRequest,
): Promise<BookingResponse> {
  return request('/bookings', bookingResponseSchema, {
    method: 'POST',
    userId,
    idempotencyKey,
    body,
  });
}

export function listBookings(userId: string): Promise<BookingListResponse> {
  return request('/bookings', bookingListResponseSchema, { userId });
}

export function getBooking(userId: string, bookingId: string): Promise<BookingResponse> {
  return request(`/bookings/${bookingId}`, bookingResponseSchema, { userId });
}

export function payBooking(
  userId: string,
  bookingId: string,
  body: PayBookingRequest,
): Promise<BookingResponse> {
  return request(`/bookings/${bookingId}/pay`, bookingResponseSchema, {
    method: 'POST',
    userId,
    body,
  });
}
