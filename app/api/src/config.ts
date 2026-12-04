// Environment configuration, validated once at startup.
// A missing or malformed variable fails fast with a message naming the variable.
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Not plain PORT: tools often set that for the web dev server, and the two would collide.
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  // Git SHA in AWS (set by CI); the package version when run through npm locally.
  APP_VERSION: z
    .string()
    .min(1)
    .default(process.env.npm_package_version ?? 'dev'),
  // Locally from .env. Optional here because in AWS it comes from SSM Parameter Store (1.7).
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
});

export type Config = z.infer<typeof envSchema>;

/**
 * Validates environment variables against the schema above and returns typed settings.
 *
 * Unset variables fall back to their defaults, and string values are coerced where needed
 * (for example `API_PORT=8080` becomes the number `8080`).
 *
 * @param env - The variables to read. Defaults to `process.env`; tests pass their own object.
 * @returns The validated, typed configuration.
 * @throws Error listing every invalid variable and why, so startup fails with a clear message.
 */
export function parseConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export const config: Config = parseConfig();
