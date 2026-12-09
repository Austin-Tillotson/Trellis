// Keeps the Cognito half of the demo accounts in step with the database half. The seed checks the
// Cognito setup before it touches the database, then updates the users after its transaction
// commits. The two aren't atomic: if the Cognito update fails, the seed fails and is safe to run
// again.
import { config, type Config, loadSecret, requireCognitoSetting } from '../config';
import { DEMO_USERNAMES } from './demo-users';
import type { CognitoSender } from './types';

/**
 * Makes sure each demo user exists in the user pool with the shared demo password.
 *
 * Creates any missing user without sending an invitation, then sets the password as permanent,
 * so the user can sign in straight away with no "change your password" challenge. Safe to repeat.
 * The Cognito SDK is loaded on first use, so `AUTH_MODE=local` never loads it.
 *
 * @param userPoolId - The Cognito user pool.
 * @param password - The shared demo password, from SSM.
 * @param cognito - The Cognito client. A new one by default; tests pass a stand-in.
 */
export async function ensureDemoUsers(
  userPoolId: string,
  password: string,
  cognito?: CognitoSender,
): Promise<void> {
  const sdk = await import('@aws-sdk/client-cognito-identity-provider');
  const client = cognito ?? new sdk.CognitoIdentityProviderClient({});

  for (const username of Object.values(DEMO_USERNAMES)) {
    try {
      await client.send(
        new sdk.AdminCreateUserCommand({
          UserPoolId: userPoolId,
          Username: username,
          MessageAction: 'SUPPRESS',
        }),
      );
    } catch (err) {
      if (!(err instanceof sdk.UsernameExistsException)) throw err;
    }
    await client.send(
      new sdk.AdminSetUserPasswordCommand({
        UserPoolId: userPoolId,
        Username: username,
        Password: password,
        Permanent: true,
      }),
    );
  }
}

/** Updates the Cognito demo users. Returned by {@link prepareDemoUsers} once setup is checked. */
export type DemoUserSync = () => Promise<void>;

/**
 * Checks everything the Cognito update needs, before the seed touches the database: the pool ID
 * and the demo password (read from SSM). Any problem throws here, while the database is untouched.
 *
 * @param settings - The validated config.
 * @returns A function that updates the users, or `null` in `AUTH_MODE=local`, where sign-in
 *   doesn't use Cognito at all.
 * @throws If a Cognito setting is missing or the password can't be read.
 */
export async function prepareDemoUsers(settings: Config = config): Promise<DemoUserSync | null> {
  if (settings.AUTH_MODE === 'local') return null;
  const userPoolId = requireCognitoSetting(settings, 'COGNITO_USER_POOL_ID');
  const password = await loadSecret(requireCognitoSetting(settings, 'DEMO_PASSWORD_PARAM'));
  return () => ensureDemoUsers(userPoolId, password);
}
