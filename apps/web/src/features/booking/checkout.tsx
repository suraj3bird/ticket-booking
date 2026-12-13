import {
  PAYMENT_SIMULATIONS,
  type BookingResponse,
  type PayBookingRequest,
} from '@ticket-booking/shared';
import { useState, type ReactElement } from 'react';
import type { ApiError } from '../../api/client';
import { Alert } from '../../components/alert';
import { Button } from '../../components/button';
import { formatRemaining } from '../../lib/countdown';
import { HoldTimer } from './hold-timer';
import { OrderSummary } from './order-summary';

type Outcome = PayBookingRequest['simulate'];

const OUTCOME_LABELS: Record<Outcome, string> = {
  success: 'Payment succeeds',
  fail: 'Card is declined',
};

interface CheckoutProps {
  booking: BookingResponse;
  remainingMs: number;
  paying: boolean;
  payError: ApiError | null;
  onPay: (simulate: Outcome) => void;
}

function payErrorAlert(error: ApiError, remainingMs: number): ReactElement {
  switch (error.code) {
    case 'PAYMENT_FAILED':
      return (
        <Alert tone="error" title="Payment declined">
          Your tickets are still held. Try again within {formatRemaining(remainingMs)}.
        </Alert>
      );
    case 'PAYMENT_IN_PROGRESS':
      return <Alert tone="info">A payment for this booking is already being processed.</Alert>;
    default:
      return (
        <Alert tone="error" title="Payment didn't go through">
          {error.message}
        </Alert>
      );
  }
}

export function Checkout({
  booking,
  remainingMs,
  paying,
  payError,
  onPay,
}: CheckoutProps): ReactElement {
  const [outcome, setOutcome] = useState<Outcome>('success');
  const processing = paying || booking.status === 'PROCESSING';

  return (
    <section className="panel" aria-labelledby="checkout-title">
      <h2 id="checkout-title">Checkout</h2>
      <HoldTimer remainingMs={remainingMs} />
      <OrderSummary booking={booking} />

      <fieldset className="outcome" disabled={processing}>
        <legend>Simulated payment outcome</legend>
        {PAYMENT_SIMULATIONS.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="outcome"
              value={value}
              checked={outcome === value}
              onChange={() => setOutcome(value)}
            />
            {OUTCOME_LABELS[value]}
          </label>
        ))}
      </fieldset>

      {payError && !paying && payErrorAlert(payError, remainingMs)}

      <Button loading={processing} onClick={() => onPay(outcome)}>
        {processing ? 'Processing payment' : 'Pay now'}
      </Button>
    </section>
  );
}
