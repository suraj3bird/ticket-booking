export interface ChargeRequest {
  bookingId: string;
  amountCents: number;
  /** Opaque to us. A real provider would get a card token here. */
  paymentToken: string;
}

export type ChargeResult =
  { approved: true; reference: string } | { approved: false; reason: string };

export interface PaymentGateway {
  charge(request: ChargeRequest): Promise<ChargeResult>;
}
