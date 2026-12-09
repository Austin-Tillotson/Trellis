import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import { type CfnStage, HttpApi, HttpMethod, HttpStage } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type { IUserPool, IUserPoolClient } from 'aws-cdk-lib/aws-cognito';
import type { Construct } from 'constructs';
import type { InfraConfig } from './config';
import { ApiFunction } from './constructs/api-function';

export type ApiStackProps = StackProps & {
  readonly config: InfraConfig;
  readonly userPool: IUserPool;
  readonly userPoolClient: IUserPoolClient;
};

/** Demo sign-in is public, so it gets a much lower limit than the rest of the API. */
const DEMO_SIGN_IN_ROUTE = 'POST /api/auth/demo';

/**
 * The public API: an API Gateway HTTP API in front of two Lambdas.
 *
 * - **GraphQL function:** `GET /api/health` and `POST /api/graphql`.
 * - **Demo-auth function:** `POST /api/auth/demo`. It may only sign in to the user pool and read
 *   the demo password, and has no database access.
 *
 * Routes match the local Express server, so CloudFront can forward `/api/*` unchanged.
 * `POST /api/graphql` has a JWT authorizer: API Gateway checks the Cognito access token itself and
 * answers `401` to a missing or invalid one, so those requests never run the Lambda or wake the
 * database. The health check and demo sign-in stay public. A stage-wide throttle stops a runaway
 * client from using up the free allowances, and the public sign-in route has a stricter one of its
 * own.
 */
export class ApiStack extends Stack {
  /** The API's own hostname, for CloudFront's `/api/*` origin. */
  readonly apiDomain: string;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    const { config } = props;

    const graphql = new ApiFunction(this, 'GraphqlFunction', {
      config,
      entry: 'lambda/graphql.ts',
      description: 'Trellis GraphQL API and health check',
      timeout: Duration.seconds(15),
      environment: { DATABASE_URL_PARAM: config.database.pooledUrlParam },
      bundledFiles: [{ from: 'graphql/schema.graphql', to: 'schema.graphql' }],
    });
    graphql.grantReadParameter(config.database.pooledUrlParam);

    const demoAuth = new ApiFunction(this, 'DemoAuthFunction', {
      config,
      entry: 'lambda/demo-auth.ts',
      description: 'Signs visitors in as one of the three demo users',
      memorySize: 256,
      timeout: Duration.seconds(10),
      environment: {
        COGNITO_USER_POOL_ID: props.userPool.userPoolId,
        COGNITO_CLIENT_ID: props.userPoolClient.userPoolClientId,
        DEMO_PASSWORD_PARAM: config.auth.demoPasswordParam,
      },
    });
    props.userPool.grant(demoAuth, 'cognito-idp:AdminInitiateAuth');
    demoAuth.grantReadParameter(config.auth.demoPasswordParam);

    const api = new HttpApi(this, 'HttpApi', {
      apiName: `${config.project}-api`,
      description: 'Trellis API (reached through CloudFront at /api/*)',
      createDefaultStage: false,
    });
    const stage = new HttpStage(this, 'DefaultStage', {
      httpApi: api,
      stageName: '$default',
      autoDeploy: true,
      throttle: { rateLimit: 20, burstLimit: 40 },
    });
    const integration = new HttpLambdaIntegration('GraphqlIntegration', graphql);
    api.addRoutes({ path: '/api/health', methods: [HttpMethod.GET], integration });
    api.addRoutes({
      path: '/api/graphql',
      methods: [HttpMethod.POST],
      integration,
      // A JWT authorizer for the user pool: the token must be signed by the pool, unexpired, and
      // issued to our app client. Its claims reach the Lambda in requestContext.authorizer.jwt.
      authorizer: new HttpUserPoolAuthorizer('CognitoAuthorizer', props.userPool, {
        userPoolClients: [props.userPoolClient],
      }),
    });
    const demoSignInRoutes = api.addRoutes({
      path: '/api/auth/demo',
      methods: [HttpMethod.POST],
      integration: new HttpLambdaIntegration('DemoAuthIntegration', demoAuth),
    });

    // The CDK construct has no per-route throttling, so set it on the underlying resource. API
    // Gateway rejects settings for a route that doesn't exist yet, and nothing else tells
    // CloudFormation to create the route first, so the stage has to depend on it explicitly.
    const cfnStage = stage.node.defaultChild as CfnStage;
    cfnStage.routeSettings = {
      [DEMO_SIGN_IN_ROUTE]: { ThrottlingRateLimit: 5, ThrottlingBurstLimit: 10 },
    };
    stage.node.addDependency(...demoSignInRoutes);

    this.apiDomain = `${api.apiId}.execute-api.${this.region}.${this.urlSuffix}`;

    new CfnOutput(this, 'ApiEndpoint', {
      value: api.apiEndpoint,
      description: 'Direct API Gateway URL (the site uses CloudFront /api/* instead)',
    });
  }
}
