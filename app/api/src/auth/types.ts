// Types shared by the demo sign-in modules.
import type { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';

/** What a successful demo sign-in returns. `expiresAt` is an ISO timestamp. */
export type DemoSession = { accessToken: string; expiresAt: string };

/** The part of the Cognito client the auth code uses, so tests can pass a stand-in. */
export type CognitoSender = Pick<CognitoIdentityProviderClient, 'send'>;
