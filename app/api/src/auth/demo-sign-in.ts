// POST /api/auth/demo: signs a visitor in as one of the three demo users. Shared by the local
// Express server and the demo-auth Lambda, so both behave the same.
import { z } from 'zod';
import { config, type Config, loadSecret, requireCognitoSetting } from '../config';
import { DEMO_USERNAMES, demoRoleSchema } from './demo-users';
import { signLocalSession } from './local-jwt';
import type { CognitoSender, DemoSession } from './types';

/** Signs in as the given username and returns its tokens. */
export type SignInAs = (username: string) => Promise<DemoSession>;

/**
 * Creates a sign-in function that authenticates against the Cognito user pool.
 *
 * The shared demo password is read from SSM on first use and cached for the life of the process.
 * `AdminInitiateAuth` needs IAM permission rather than a client secret, so only the demo-auth
 * Lambda (or a developer's AWS profile) can call it. The Cognito SDK is loaded on first use, so
 * the local server never loads it in `AUTH_MODE=local`.
 *
 * @param settings - Must include the pool ID, client ID and demo-password parameter name.
 * @param cognito - The Cognito client. Created on first use by default.
 * @throws At creation, if any of the three settings is missing.
 */
export function createCognitoSignIn(settings: Config, cognito?: CognitoSender): SignInAs {
  const userPoolId = requireCognitoSetting(settings, 'COGNITO_USER_POOL_ID');
  const clientId = requireCognitoSetting(settings, 'COGNITO_CLIENT_ID');
  const passwordParam = requireCognitoSetting(settings, 'DEMO_PASSWORD_PARAM');

  return async (username) => {
    const [sdk, password] = await Promise.all([
      import('@aws-sdk/client-cognito-identity-provider'),
      loadSecret(passwordParam),
    ]);
    cognito ??= new sdk.CognitoIdentityProviderClient({});
    const { AuthenticationResult: tokens, ChallengeName } = await cognito.send(
      new sdk.AdminInitiateAuthCommand({
        UserPoolId: userPoolId,
        ClientId: clientId,
        AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
        AuthParameters: { USERNAME: username, PASSWORD: password },
      }),
    );
    if (!tokens?.AccessToken || !tokens.ExpiresIn) {
      const challenge = ChallengeName ? ` (challenge: ${ChallengeName})` : '';
      throw new Error(`Cognito returned no tokens for ${username}${challenge}`);
    }
    return {
      accessToken: tokens.AccessToken,
      expiresAt: new Date(Date.now() + tokens.ExpiresIn * 1000).toISOString(),
    };
  };
}

/**
 * Picks the sign-in method for the configured `AUTH_MODE`: local dev tokens or Cognito.
 *
 * @param settings - The validated config.
 * @throws If `AUTH_MODE=cognito` and a Cognito setting is missing, so startup fails clearly.
 */
export function signInForMode(settings: Config = config): SignInAs {
  return settings.AUTH_MODE === 'local'
    ? (username) => signLocalSession(username)
    : createCognitoSignIn(settings);
}

/**
 * Parses a request body as JSON. Used by both the Express route and the Lambda, so an invalid
 * body gets the same 400 answer from each.
 *
 * @param text - The raw body text, if there is one.
 * @returns The parsed value, or `undefined` if the body is missing or isn't valid JSON.
 */
export function parseJsonBody(text: string | undefined): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

const requestSchema = z.object({ role: demoRoleSchema });

export type DemoSignInResponse =
  { status: 200; body: DemoSession } | { status: 400 | 502; body: { error: string } };

/**
 * Handles a demo sign-in request: validates the role, maps it to its demo username and signs in.
 *
 * Failures are logged with the error's name and message (never the password or tokens) and
 * answered with a generic message, so nothing about the account reaches the browser.
 *
 * @param body - The parsed JSON request body, e.g. `{ "role": "MANAGER" }`; `undefined` if the
 *   body was missing or invalid.
 * @param signInAs - How to sign in, from {@link signInForMode}.
 * @returns The HTTP status and JSON body to send back.
 */
export async function handleDemoSignIn(
  body: unknown,
  signInAs: SignInAs,
): Promise<DemoSignInResponse> {
  const request = requestSchema.safeParse(body);
  if (!request.success) {
    return { status: 400, body: { error: 'role must be EMPLOYEE, MANAGER or ADMIN' } };
  }
  try {
    return { status: 200, body: await signInAs(DEMO_USERNAMES[request.data.role]) };
  } catch (err) {
    // The name is often the useful part, e.g. NotAuthorizedException or UserNotFoundException.
    console.error(
      'Demo sign-in failed:',
      err instanceof Error ? `${err.name}: ${err.message}` : err,
    );
    return { status: 502, body: { error: 'Sign-in failed. Please try again.' } };
  }
}
