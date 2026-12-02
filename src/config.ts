import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  GITHUB_WEBHOOK_SECRET: z.string().min(1),
  GITHUB_TOKEN: z.string().min(1),

  ANTHROPIC_API_KEY: z.string().min(1),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-4-5'),

  /** Diffs larger than this are summarised instead of reviewed line by line. */
  MAX_DIFF_BYTES: z.coerce.number().int().positive().default(120_000),
  /** Hard cap on inline comments, so a noisy model cannot spam a pull request. */
  MAX_FINDINGS: z.coerce.number().int().positive().max(50).default(15),
});

export type Config = z.infer<typeof schema>;

/**
 * Parses and validates the environment. Throws on the first boot with a bad
 * config rather than failing later, in the middle of a webhook.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
