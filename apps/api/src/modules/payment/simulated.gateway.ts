import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { PaymentGateway } from './payment.gateway.js';

/** Declines when the token is "fail". The delay stands in for a real provider's network call. */
export function createSimulatedGateway(delayMs: number): PaymentGateway {
  return {
    async charge({ paymentToken }) {
      await sleep(delayMs);
      if (paymentToken === 'fail') {
        return { approved: false, reason: 'Card declined (simulated)' };
      }
      return { approved: true, reference: `sim_${randomUUID()}` };
    },
  };
}
