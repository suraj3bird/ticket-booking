import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  HOLD_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  PAYMENT_DELAY_MS: z.coerce.number().int().min(0).default(300),
  // 0 turns the sweeper off (tests run it directly).
  SWEEPER_INTERVAL_SECONDS: z.coerce.number().int().min(0).default(10),
});

export type Config = z.infer<typeof envSchema>;

// Fail at startup, not on the first request that needs a bad value.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
