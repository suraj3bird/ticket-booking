// Fires many reserve requests at one tier at once, then checks nothing was oversold.
// Needs a running stack (docker compose up --build) and `pnpm build` for the shared package.
//   pnpm load-test --requests 1000 --concurrency 200

import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import {
  DEFAULT_EVENT_ID,
  eventTiersResponseSchema,
  tierCodeSchema,
  type TierCode,
} from '@ticket-booking/shared';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8080' },
    requests: { type: 'string', default: '500' },
    concurrency: { type: 'string', default: '100' },
    tier: { type: 'string', default: 'GA' },
    qty: { type: 'string', default: '1' },
  },
});

const baseUrl = values.url.replace(/\/$/, '');
const totalRequests = Number(values.requests);
const concurrency = Number(values.concurrency);
const tier = tierCodeSchema.parse(values.tier);
const qty = Number(values.qty);

async function available(code: TierCode): Promise<number> {
  const res = await fetch(`${baseUrl}/api/events/${DEFAULT_EVENT_ID}/tiers`);
  const body = eventTiersResponseSchema.parse(await res.json());
  return body.tiers.find((t) => t.code === code)?.available ?? 0;
}

interface Result {
  status: number; // 0 when the request never got a response
  ms: number;
}

async function reserveOnce(i: number): Promise<Result> {
  const started = performance.now();
  try {
    const res = await fetch(`${baseUrl}/api/bookings`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        // A different user per request, like real buyers.
        'x-user-id': `load-${i}`,
        'idempotency-key': randomUUID(),
      },
      body: JSON.stringify({ eventId: DEFAULT_EVENT_ID, items: [{ tier, qty }] }),
    });
    await res.arrayBuffer();
    return { status: res.status, ms: performance.now() - started };
  } catch {
    return { status: 0, ms: performance.now() - started };
  }
}

/** Nearest-rank percentile of an ascending list. */
function percentile(sorted: number[], p: number): number {
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)] ?? 0;
}

async function main(): Promise<void> {
  const before = await available(tier);
  console.log(
    `${totalRequests} requests for ${qty} ${tier} each, ${concurrency} at a time; ${before} ${tier} available`,
  );

  const results: Result[] = [];
  let next = 0;
  // Each worker sends its next request as soon as the last one returns.
  async function worker(): Promise<void> {
    while (next < totalRequests) {
      results.push(await reserveOnce(next++));
    }
  }

  const started = performance.now();
  await Promise.all(Array.from({ length: concurrency }, worker));
  const seconds = (performance.now() - started) / 1000;

  const counts = new Map<number, number>();
  for (const { status } of results) counts.set(status, (counts.get(status) ?? 0) + 1);
  const latencies = results.map((r) => r.ms).sort((a, b) => a - b);
  const fmt = (ms: number): string => `${ms.toFixed(0)} ms`;

  console.log('\nStatus codes');
  for (const [status, count] of [...counts].sort(([a], [b]) => a - b)) {
    console.log(`  ${status === 0 ? 'no response' : status}: ${count}`);
  }
  console.log(`\nThroughput  ${(results.length / seconds).toFixed(0)} requests/s`);
  console.log(
    `Latency     p50 ${fmt(percentile(latencies, 50))}, p95 ${fmt(percentile(latencies, 95))}, ` +
      `p99 ${fmt(percentile(latencies, 99))}, max ${fmt(latencies.at(-1) ?? 0)}`,
  );

  // Every ticket that left the pool must belong to exactly one successful request.
  const after = await available(tier);
  const held = (counts.get(201) ?? 0) * qty;
  const ok = before - after === held;
  console.log(
    `\nInventory   ${before} before, ${after} after, ${held} held by successful requests: ` +
      (ok ? 'consistent' : 'MISMATCH'),
  );
  if (!ok) process.exitCode = 1;
}

await main();
