// Token verification for the local Express server, which has no API Gateway in front of it to do
// the checking. Used only by server/app.ts, so none of this reaches the GraphQL Lambda's bundle.
import { config, type Config, requireCognitoSetting } from '../config';
import type { Claims } from './claims';
import { verifyLocalAccessToken } from './local-jwt';

/** Verifies an access token and returns its claims; throws if the token isn't valid. */
export type VerifyToken = (token: string) => Promise<Claims>;

/**
 * Creates the token verifier for the local server's `AUTH_MODE`: the dev key in `local` mode, or
 * the Cognito user pool's public keys in `cognito` mode (checking it's an access token for our app
 * client, as API Gateway's authorizer does). In `cognito` mode the verifier library is loaded on
 * first use, and the pool's keys are fetched once and cached.
 *
 * @param settings - The validated config.
 * @throws In `cognito` mode, if the pool or client ID is missing, so startup fails clearly.
 */
export function createTokenVerifier(settings: Config = config): VerifyToken {
  if (settings.AUTH_MODE === 'local') return verifyLocalAccessToken;

  const userPoolId = requireCognitoSetting(settings, 'COGNITO_USER_POOL_ID');
  const clientId = requireCognitoSetting(settings, 'COGNITO_CLIENT_ID');
  let verifier: Promise<VerifyToken> | undefined;

  return async (token) => {
    verifier ??= import('aws-jwt-verify').then(({ CognitoJwtVerifier }) => {
      const cognito = CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse: 'access' });
      return async (accessToken: string) => ({
        username: (await cognito.verify(accessToken)).username,
      });
    });
    return (await verifier)(token);
  };
}

/**
 * Verifies the token in an `Authorization: Bearer <token>` header.
 *
 * @param authorization - The header's value, if there is one.
 * @param verify - The verifier, from {@link createTokenVerifier}.
 * @returns The claims, or `null` if the header is missing or malformed or the token isn't valid.
 */
export async function claimsFromHeader(
  authorization: string | undefined,
  verify: VerifyToken,
): Promise<Claims | null> {
  const token = /^Bearer (\S+)$/i.exec(authorization ?? '')?.[1];
  if (!token) return null;
  try {
    return await verify(token);
  } catch {
    return null;
  }
}
