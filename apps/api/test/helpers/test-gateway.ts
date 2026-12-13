import { randomUUID } from 'node:crypto';
import type {
  ChargeRequest,
  ChargeResult,
  PaymentGateway,
} from '../../src/modules/payment/payment.gateway.js';

/**
 * Records every charge. Declines the 'fail' token like the simulated gateway.
 * Set beforeReply to run something (or wait) while a payment is in flight.
 */
export interface TestGateway extends PaymentGateway {
  charges: ChargeRequest[];
  beforeReply: (() => Promise<void>) | undefined;
  reset(): void;
}

export function createTestGateway(): TestGateway {
  const gateway: TestGateway = {
    charges: [],
    beforeReply: undefined,
    async charge(request): Promise<ChargeResult> {
      gateway.charges.push(request);
      await gateway.beforeReply?.();
      if (request.paymentToken === 'fail') {
        return { approved: false, reason: 'card declined' };
      }
      return { approved: true, reference: `test_${randomUUID()}` };
    },
    reset() {
      gateway.charges = [];
      gateway.beforeReply = undefined;
    },
  };
  return gateway;
}
