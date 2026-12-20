import {
  AdminCreateUserCommand,
  AdminInitiateAuthCommand,
  AdminSetUserPasswordCommand,
  UsernameExistsException,
} from '@aws-sdk/client-cognito-identity-provider';
import { SignJWT } from 'jose';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { clearSecretCache, loadSecret, parseConfig } from '../config';
import { buildEmployeeRows } from '../db/seed/build';
import { seedEmployees } from '../db/seed/data/employees';
import { createCognitoSignIn, handleDemoSignIn, parseJsonBody } from './demo-sign-in';
import { DEMO_USERNAMES } from './demo-users';
import { ensureDemoUsers, prepareDemoUsers } from './ensure-demo-users';
import { signLocalSession, verifyLocalAccessToken } from './local-jwt';
import type { CognitoSender } from './types';

/** A Cognito client stand-in that records each command and answers with `reply`. */
function fakeCognito(reply: (command: unknown) => unknown = () => ({})) {
  const commands: unknown[] = [];
  // Wrapped in a promise, so a `reply` that throws becomes a rejected send, as with the real SDK.
  const send = vi.fn((command: unknown) => {
    commands.push(command);
    return Promise.resolve().then(() => reply(command));
  });
  return { cognito: { send } as unknown as CognitoSender, commands };
}

const cognitoSettings = parseConfig({
  AUTH_MODE: 'cognito',
  COGNITO_USER_POOL_ID: 'us-east-1_pool',
  COGNITO_CLIENT_ID: 'client-123',
  DEMO_PASSWORD_PARAM: '/test/demo-password',
});

describe('demo users', () => {
  it('match the seeded employees and their roles', () => {
    const rows = buildEmployeeRows(seedEmployees, '2026-12-14'); // roles don't depend on the date
    for (const [role, username] of Object.entries(DEMO_USERNAMES)) {
      expect(rows.find((row) => row.authUsername === username)?.role).toBe(role);
    }
  });
});

describe('handleDemoSignIn', () => {
  const session = { accessToken: 'a', expiresAt: '2026-01-01T00:00:00.000Z' };

  it('signs in as the demo user for the role', async () => {
    const signInAs = vi.fn().mockResolvedValue(session);
    expect(await handleDemoSignIn({ role: 'MANAGER' }, signInAs)).toEqual({
      status: 200,
      body: session,
    });
    expect(signInAs).toHaveBeenCalledWith('demo-manager');
  });

  it.each([undefined, {}, { role: 'CEO' }, { role: 'manager' }])(
    'rejects %j with 400 without signing in',
    async (body) => {
      const signInAs = vi.fn();
      expect((await handleDemoSignIn(body, signInAs)).status).toBe(400);
      expect(signInAs).not.toHaveBeenCalled();
    },
  );

  it('answers 502 with a generic message, logging the error name', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Files share one process (vitest.config.ts): unmuted again even if an assertion fails.
    onTestFinished(() => log.mockRestore());
    const error = Object.assign(new Error('Incorrect username or password.'), {
      name: 'NotAuthorizedException',
    });
    const signInAs = vi.fn().mockRejectedValue(error);

    expect(await handleDemoSignIn({ role: 'ADMIN' }, signInAs)).toEqual({
      status: 502,
      body: { error: 'Sign-in failed. Please try again.' },
    });
    expect(log).toHaveBeenCalledWith(
      'Demo sign-in failed:',
      'NotAuthorizedException: Incorrect username or password.',
    );
  });
});

describe('parseJsonBody', () => {
  it('parses JSON, and gives undefined for a missing or invalid body', () => {
    expect(parseJsonBody('{"role":"ADMIN"}')).toEqual({ role: 'ADMIN' });
    expect(parseJsonBody('{not json')).toBeUndefined();
    expect(parseJsonBody('')).toBeUndefined();
    expect(parseJsonBody(undefined)).toBeUndefined();
  });
});

describe('local JWTs', () => {
  it('sign an 8-hour session whose access token verifies', async () => {
    const now = Math.floor(Date.now() / 1000) * 1000; // whole seconds, as JWT times are
    const session = await signLocalSession('demo-admin', now);

    expect(Date.parse(session.expiresAt)).toBe(now + 8 * 60 * 60 * 1000);
    expect(await verifyLocalAccessToken(session.accessToken)).toEqual({ username: 'demo-admin' });
  });

  it('reject a tampered token or one signed with another key', async () => {
    const { accessToken } = await signLocalSession('demo-admin');
    await expect(verifyLocalAccessToken(`${accessToken}x`)).rejects.toThrow();

    const forged = await new SignJWT({ token_use: 'access', username: 'demo-admin' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('trellis-local')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('some-other-key'));
    await expect(verifyLocalAccessToken(forged)).rejects.toThrow();
  });
});

describe('Cognito sign-in', () => {
  // Pre-fill the secret cache, so sign-in "reads" the demo password without SSM.
  beforeEach(async () => {
    clearSecretCache();
    await loadSecret('/test/demo-password', () => Promise.resolve('pw'));
  });

  it('fails at startup when a Cognito setting is missing', () => {
    expect(() => createCognitoSignIn(parseConfig({ AUTH_MODE: 'cognito' }))).toThrow(
      'COGNITO_USER_POOL_ID must be set',
    );
  });

  it('calls AdminInitiateAuth with the demo password and returns the tokens', async () => {
    const { cognito, commands } = fakeCognito(() => ({
      AuthenticationResult: { AccessToken: 'access', ExpiresIn: 28800 },
    }));

    const session = await createCognitoSignIn(cognitoSettings, cognito)('demo-employee');

    expect(session).toMatchObject({ accessToken: 'access' });
    expect(Date.parse(session.expiresAt) - Date.now()).toBeGreaterThan(28_790_000);
    expect(commands[0]).toBeInstanceOf(AdminInitiateAuthCommand);
    expect((commands[0] as AdminInitiateAuthCommand).input).toEqual({
      UserPoolId: 'us-east-1_pool',
      ClientId: 'client-123',
      AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: 'demo-employee', PASSWORD: 'pw' },
    });
  });

  it('fails, naming the challenge, if Cognito answers with one instead of tokens', async () => {
    const { cognito } = fakeCognito(() => ({ ChallengeName: 'NEW_PASSWORD_REQUIRED' }));

    await expect(createCognitoSignIn(cognitoSettings, cognito)('demo-admin')).rejects.toThrow(
      'Cognito returned no tokens for demo-admin (challenge: NEW_PASSWORD_REQUIRED)',
    );
  });

  it('fails with a clean message if Cognito returns neither tokens nor a challenge', async () => {
    const { cognito } = fakeCognito(() => ({}));

    await expect(createCognitoSignIn(cognitoSettings, cognito)('demo-admin')).rejects.toThrow(
      /^Cognito returned no tokens for demo-admin$/,
    );
  });
});

describe('ensureDemoUsers', () => {
  it('creates missing users quietly and sets a permanent password for all three', async () => {
    const { cognito, commands } = fakeCognito((command) => {
      // demo-manager already exists from an earlier seed
      if (command instanceof AdminCreateUserCommand && command.input.Username === 'demo-manager') {
        throw new UsernameExistsException({ message: 'exists', $metadata: {} });
      }
      return {};
    });

    await ensureDemoUsers('us-east-1_pool', 'pw', cognito);

    const created = commands.filter((c) => c instanceof AdminCreateUserCommand);
    const passwords = commands.filter((c) => c instanceof AdminSetUserPasswordCommand);
    expect(created.map((c) => c.input)).toEqual(
      ['demo-employee', 'demo-manager', 'demo-admin'].map((Username) => ({
        UserPoolId: 'us-east-1_pool',
        Username,
        MessageAction: 'SUPPRESS',
      })),
    );
    expect(passwords.map((c) => [c.input.Username, c.input.Password, c.input.Permanent])).toEqual([
      ['demo-employee', 'pw', true],
      ['demo-manager', 'pw', true],
      ['demo-admin', 'pw', true],
    ]);
  });

  it('stops on any other Cognito error', async () => {
    const { cognito } = fakeCognito(() => {
      throw new Error('AccessDenied');
    });
    await expect(ensureDemoUsers('pool', 'pw', cognito)).rejects.toThrow('AccessDenied');
  });

  it('is skipped in AUTH_MODE=local', async () => {
    expect(await prepareDemoUsers(parseConfig({}))).toBeNull();
  });

  it('checks the Cognito setup up front', async () => {
    clearSecretCache();
    await expect(
      prepareDemoUsers(parseConfig({ AUTH_MODE: 'cognito', DEMO_PASSWORD_PARAM: '/test/pw' })),
    ).rejects.toThrow('COGNITO_USER_POOL_ID must be set');
  });
});
