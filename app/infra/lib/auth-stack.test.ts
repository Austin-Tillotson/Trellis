import { describe, expect, it } from 'vitest';
import { templateOf } from './test-utils';

describe('AuthStack', () => {
  const template = () => templateOf('trellis-auth');

  it('creates a Lite-plan user pool nobody can sign up to', () => {
    template().hasResourceProperties('AWS::Cognito::UserPool', {
      UserPoolName: 'trellis-demo-users',
      UserPoolTier: 'LITE',
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
      UsernameConfiguration: { CaseSensitive: false },
      MfaConfiguration: 'OFF',
    });
    template().hasResource('AWS::Cognito::UserPool', { DeletionPolicy: 'Delete' });
  });

  it('has one public client limited to admin password sign-in and refresh, with no OAuth', () => {
    template().resourceCountIs('AWS::Cognito::UserPoolClient', 1);
    const client = Object.values(template().findResources('AWS::Cognito::UserPoolClient'))[0]
      ?.Properties as Record<string, unknown>;

    expect(client.GenerateSecret).toBe(false);
    expect(client.ExplicitAuthFlows).toEqual([
      'ALLOW_ADMIN_USER_PASSWORD_AUTH',
      'ALLOW_REFRESH_TOKEN_AUTH',
    ]);
    expect(client.AllowedOAuthFlowsUserPoolClient).toBe(false);
    expect(client).not.toHaveProperty('CallbackURLs');
  });

  it('issues 8-hour access and ID tokens and 1-day refresh tokens', () => {
    template().hasResourceProperties('AWS::Cognito::UserPoolClient', {
      AccessTokenValidity: 480,
      IdTokenValidity: 480,
      RefreshTokenValidity: 1440,
      TokenValidityUnits: { AccessToken: 'minutes', IdToken: 'minutes', RefreshToken: 'minutes' },
    });
  });

  it('outputs the pool and client IDs', () => {
    template().hasOutput('UserPoolId', {});
    template().hasOutput('UserPoolClientId', {});
  });
});
