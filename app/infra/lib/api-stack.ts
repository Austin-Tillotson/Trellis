import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import { HttpApi, HttpMethod, HttpStage } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';
import type { InfraConfig } from './config';
import { ApiFunction } from './constructs/api-function';

export type ApiStackProps = StackProps & { readonly config: InfraConfig };

/**
 * The public API: an API Gateway HTTP API in front of the GraphQL Lambda.
 *
 * Routes are `GET /api/health` and `POST /api/graphql`, matching the local Express server, so
 * CloudFront can forward `/api/*` unchanged. There's no authorizer yet (1.10 adds the JWT one).
 * A stage-wide throttle stops a runaway client from using up the free allowances.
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
    StringParameter.fromSecureStringParameterAttributes(this, 'DatabaseUrl', {
      parameterName: config.database.pooledUrlParam,
    }).grantRead(graphql);

    const api = new HttpApi(this, 'HttpApi', {
      apiName: `${config.project}-api`,
      description: 'Trellis API (reached through CloudFront at /api/*)',
      createDefaultStage: false,
    });
    new HttpStage(this, 'DefaultStage', {
      httpApi: api,
      stageName: '$default',
      autoDeploy: true,
      throttle: { rateLimit: 20, burstLimit: 40 },
    });

    const integration = new HttpLambdaIntegration('GraphqlIntegration', graphql);
    api.addRoutes({ path: '/api/health', methods: [HttpMethod.GET], integration });
    api.addRoutes({ path: '/api/graphql', methods: [HttpMethod.POST], integration });

    this.apiDomain = `${api.apiId}.execute-api.${this.region}.${this.urlSuffix}`;

    new CfnOutput(this, 'ApiEndpoint', {
      value: api.apiEndpoint,
      description: 'Direct API Gateway URL (the site uses CloudFront /api/* instead)',
    });
  }
}
