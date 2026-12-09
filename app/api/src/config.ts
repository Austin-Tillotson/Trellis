// Environment configuration, validated once at startup.
// A missing or malformed variable fails fast with a message naming the variable.
import { z } from 'zod';

const ssmParameterName = z
  .string()
  .regex(/^\/[\w./-]+$/, 'must be an SSM parameter name like /a/b');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // Not plain PORT: tools often set that for the web dev server, and the two would collide.
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    // Git SHA in AWS (set by CI); the package version when run through npm locally.
    APP_VERSION: z
      .string()
      .min(1)
      .default(process.env.npm_package_version ?? 'dev'),
    // Locally from .env. In AWS it's unset: the URL is read from SSM Parameter Store instead.
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
    // In AWS: the *names* of the SSM parameters holding the Neon URLs, never the values.
    DATABASE_URL_PARAM: ssmParameterName.optional(),
    DATABASE_URL_DIRECT_PARAM: ssmParameterName.optional(),

    // Demo sign-in. `local` signs JWTs with a dev key (offline, development only); `cognito` uses
    // the real user pool. The pool and client IDs aren't secrets; the password is read from SSM.
    AUTH_MODE: z.enum(['local', 'cognito']).default('local'),
    COGNITO_USER_POOL_ID: z.string().min(1).optional(),
    COGNITO_CLIENT_ID: z.string().min(1).optional(),
    DEMO_PASSWORD_PARAM: ssmParameterName.optional(),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.AUTH_MODE === 'cognito', {
    message: 'AUTH_MODE must be cognito in production (local mode is for development only)',
    path: ['AUTH_MODE'],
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

/** The settings `AUTH_MODE=cognito` needs, which are optional otherwise. */
type CognitoSetting = 'COGNITO_USER_POOL_ID' | 'COGNITO_CLIENT_ID' | 'DEMO_PASSWORD_PARAM';

/**
 * Returns a Cognito setting that Cognito sign-in or the demo-user sync can't work without.
 *
 * @param settings - The validated config.
 * @param key - The variable to read.
 * @throws If the variable isn't set, naming it and the current `AUTH_MODE`.
 */
export function requireCognitoSetting(settings: Config, key: CognitoSetting): string {
  const value = settings[key];
  if (!value) {
    throw new Error(`${key} must be set when AUTH_MODE=${settings.AUTH_MODE}`);
  }
  return value;
}

/** Reads one decrypted SSM parameter value by name. */
export type ParameterReader = (name: string) => Promise<string>;

/**
 * Reads a `SecureString` parameter from SSM Parameter Store, decrypted.
 *
 * The AWS SDK is imported on first use, so the local server never loads it. In Lambda the SDK
 * comes from the Node.js runtime rather than the bundle.
 *
 * @param name - The parameter name, e.g. `/trellis/prod/database-url`.
 * @throws If the parameter doesn't exist, has no value, or this Lambda isn't allowed to read it.
 */
export const readSsmParameter: ParameterReader = async (name) => {
  const { SSMClient, GetParameterCommand } = await import('@aws-sdk/client-ssm');
  const client = new SSMClient({});
  const result = await client.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  const value = result.Parameter?.Value;
  if (!value) throw new Error(`SSM parameter ${name} has no value`);
  return value;
};

const secretCache = new Map<string, Promise<string>>();

/**
 * Returns a secret from SSM Parameter Store, fetching it at most once per process.
 *
 * In Lambda that means once per cold start: later invocations reuse the in-memory value. A failed
 * read is not cached, so the next invocation tries again. Values never go into environment
 * variables or logs.
 *
 * @param name - The SSM parameter name.
 * @param read - How to fetch it. Defaults to SSM; tests pass a stand-in.
 */
export function loadSecret(
  name: string,
  read: ParameterReader = readSsmParameter,
): Promise<string> {
  let pending = secretCache.get(name);
  if (!pending) {
    pending = read(name);
    secretCache.set(name, pending);
    pending.catch(() => secretCache.delete(name));
  }
  return pending;
}

/** Clears cached secrets. For tests only. */
export function clearSecretCache(): void {
  secretCache.clear();
}

/**
 * Finds the database connection string for this environment.
 *
 * Locally, `DATABASE_URL` from `.env` is used for both kinds. In AWS, the URL is loaded from the
 * SSM parameter named by `DATABASE_URL_PARAM` (Neon's pooled endpoint, for the app) or
 * `DATABASE_URL_DIRECT_PARAM` (the direct endpoint, which migrations need).
 *
 * @param kind - `'pooled'` for normal queries, `'direct'` for migrations.
 * @param settings - The validated config; tests pass their own.
 * @param read - How to read SSM parameters; tests pass a stand-in.
 * @throws If neither a URL nor the matching parameter name is configured, or the stored value
 *   isn't a postgres URL. Error messages never include the value itself.
 */
export async function resolveDatabaseUrl(
  kind: 'pooled' | 'direct',
  settings: Config = config,
  read: ParameterReader = readSsmParameter,
): Promise<string> {
  if (settings.DATABASE_URL) return settings.DATABASE_URL;

  const param =
    kind === 'direct' ? settings.DATABASE_URL_DIRECT_PARAM : settings.DATABASE_URL_PARAM;
  if (!param) {
    const variable = kind === 'direct' ? 'DATABASE_URL_DIRECT_PARAM' : 'DATABASE_URL_PARAM';
    throw new Error(
      `No database configured: set DATABASE_URL (locally, via .env) or ${variable} (in AWS).`,
    );
  }

  const url = await loadSecret(param, read);
  if (!/^postgres(ql)?:\/\//.test(url)) {
    throw new Error(`SSM parameter ${param} doesn't hold a postgres:// connection string`);
  }
  return url;
}
