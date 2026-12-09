import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import {
  AccountRecovery,
  FeaturePlan,
  Mfa,
  UserPool,
  type UserPoolClient,
} from 'aws-cdk-lib/aws-cognito';
import type { Construct } from 'constructs';
import type { InfraConfig } from './config';

export type AuthStackProps = StackProps & { readonly config: InfraConfig };

/**
 * Demo sign-in: a Cognito user pool for the three demo users, and the app client the demo-auth
 * Lambda signs in through.
 *
 * Nobody can sign up, and the users themselves aren't defined here: the seed creates them and
 * sets the shared demo password (from SSM) after it reloads the database rows. It checks the
 * Cognito settings before touching the database, and is safe to run again if the Cognito update
 * fails.
 * The pool uses Cognito's Lite plan, the one with no charge for the first 10,000 monthly users.
 */
export class AuthStack extends Stack {
  readonly userPool: UserPool;
  readonly userPoolClient: UserPoolClient;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);
    const { project } = props.config;

    this.userPool = new UserPool(this, 'UserPool', {
      userPoolName: `${project}-demo-users`,
      featurePlan: FeaturePlan.LITE,
      selfSignUpEnabled: false,
      signInAliases: { username: true },
      signInCaseSensitive: false,
      mfa: Mfa.OFF,
      // No email or phone on the demo users, so there's nothing to recover with.
      accountRecovery: AccountRecovery.NONE,
      // Holds no data of its own: a replacement pool is filled again by the next seed. Replacing it
      // takes two deploys, though: DataStack and ApiStack read the pool through CloudFormation
      // exports, an export can't be deleted while another stack imports it, and CDK drops an
      // export as soon as nothing references it. So the first deploy must keep the old pool's
      // values exported with explicit this.exportValue(...) calls, and that is what makes it
      // work. See DEVELOPMENT.md ("Replacing the user pool").
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // Public client (no secret): the browser never talks to Cognito directly. Only the demo-auth
    // Lambda signs in, with ADMIN_USER_PASSWORD_AUTH, which needs IAM permission. CDK always adds
    // REFRESH_TOKEN_AUTH alongside it. No hosted UI or OAuth.
    this.userPoolClient = this.userPool.addClient('WebClient', {
      userPoolClientName: `${project}-web`,
      generateSecret: false,
      authFlows: { adminUserPassword: true },
      disableOAuth: true,
      // Long enough that a visitor is never signed out mid-demo, so the web app needs no refresh.
      accessTokenValidity: Duration.hours(8),
      idTokenValidity: Duration.hours(8),
      refreshTokenValidity: Duration.days(1),
      preventUserExistenceErrors: true,
    });

    // Not secrets. Useful for AUTH_MODE=cognito locally (see DEVELOPMENT.md).
    new CfnOutput(this, 'UserPoolId', { value: this.userPool.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', { value: this.userPoolClient.userPoolClientId });
  }
}
