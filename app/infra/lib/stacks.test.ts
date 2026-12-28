import { Match } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { STACK_NAMES, synthStack, templateOf, testConfig } from './test-utils';

type Resource = { Type: string; Properties?: Record<string, unknown> };

/** The Trellis functions in a stack, not CDK's helper functions: only ours set APP_VERSION. */
function appFunctions(stackName: string): Resource[] {
  const resources = templateOf(stackName).findResources('AWS::Lambda::Function') as Record<
    string,
    Resource
  >;
  return Object.values(resources).filter((r) =>
    JSON.stringify(r.Properties?.Environment ?? {}).includes('APP_VERSION'),
  );
}

/** The IAM policies attached to a function's own role. */
function rolePolicies(stackName: string, fn: Resource): Resource[] {
  const role = fn.Properties?.Role as { 'Fn::GetAtt': [string, string] };
  const roleId = role['Fn::GetAtt'][0];
  const policies = templateOf(stackName).findResources('AWS::IAM::Policy') as Record<
    string,
    Resource
  >;
  return Object.values(policies).filter((p) =>
    (p.Properties?.Roles as { Ref: string }[]).some((r) => r.Ref === roleId),
  );
}

describe('every stack', () => {
  it.each(STACK_NAMES)('%s keeps secrets out of the template and Lambda environment', (name) => {
    const json = JSON.stringify(synthStack(name).template);
    expect(json).not.toMatch(/postgres(ql)?:\/\//);
    expect(json).not.toContain('{{resolve:ssm-secure');
    for (const fn of appFunctions(name)) {
      const vars = (fn.Properties?.Environment as { Variables?: Record<string, string> })
        ?.Variables;
      expect(Object.keys(vars ?? {})).not.toContain('DATABASE_URL');
    }
  });

  it.each(STACK_NAMES)('%s runs its functions with Cognito sign-in', (name) => {
    for (const fn of appFunctions(name)) {
      expect(fn.Properties?.Environment).toMatchObject({
        Variables: { NODE_ENV: 'production', AUTH_MODE: 'cognito' },
      });
    }
  });

  it.each(STACK_NAMES)('%s is in us-east-1 and tagged project=trellis', (name) => {
    const stack = synthStack(name);
    expect(stack.environment.region).toBe('us-east-1');
    expect(stack.tags).toEqual({ project: 'trellis' });
  });
});

describe('DataStack', () => {
  const template = () => templateOf('trellis-data');

  it('has migrate and seed functions on Node 24 arm64 with no VPC', () => {
    const fns = appFunctions('trellis-data');
    expect(fns).toHaveLength(2);
    for (const fn of fns) {
      expect(fn.Properties).toMatchObject({ Runtime: 'nodejs24.x', Architectures: ['arm64'] });
      expect(fn.Properties).not.toHaveProperty('VpcConfig');
    }
  });

  it('gives the migrate function the direct URL parameter name, and runs it on deploy', () => {
    template().hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({
          DATABASE_URL_DIRECT_PARAM: '/trellis/prod/database-url-direct',
        }),
      },
    });
    template().resourceCountIs('Custom::Trigger', 1);
  });

  it('names the seed function so it can be invoked by hand', () => {
    template().hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'trellis-seed',
      Environment: {
        Variables: Match.objectLike({ DATABASE_URL_PARAM: '/trellis/prod/database-url' }),
      },
    });
  });

  it('lets the functions read only the parameters they need', () => {
    const policies = Object.values(template().findResources('AWS::IAM::Policy'));
    const ssmResources = JSON.stringify(policies).match(/parameter\/trellis\/prod\/[\w-]+/g) ?? [];
    expect(new Set(ssmResources)).toEqual(
      new Set([
        'parameter/trellis/prod/database-url-direct',
        'parameter/trellis/prod/database-url',
        'parameter/trellis/prod/demo-password',
      ]),
    );
  });

  it('lets the seed create the demo users and set their password', () => {
    template().hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'trellis-seed',
      Environment: {
        Variables: Match.objectLike({
          COGNITO_USER_POOL_ID: Match.anyValue(),
          DEMO_PASSWORD_PARAM: '/trellis/prod/demo-password',
        }),
      },
    });
    const policies = JSON.stringify(template().findResources('AWS::IAM::Policy'));
    expect(policies).toContain('cognito-idp:AdminCreateUser');
    expect(policies).toContain('cognito-idp:AdminSetUserPassword');
    expect(policies).not.toContain('cognito-idp:AdminInitiateAuth');
  });

  it('gives migrate and seed 7 minutes, and the deploy 8 to wait for the migration', () => {
    // Room for the demo data lock's 5-minute wait, then the run itself.
    for (const fn of appFunctions('trellis-data')) {
      expect(fn.Properties).toMatchObject({ Timeout: 420 });
    }
    template().hasResourceProperties('Custom::Trigger', { Timeout: '480000' });
  });

  it('lets the seed read the direct URL, for the demo data lock', () => {
    template().hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'trellis-seed',
      Environment: {
        Variables: Match.objectLike({
          DATABASE_URL_DIRECT_PARAM: '/trellis/prod/database-url-direct',
        }),
      },
    });
    const seed = appFunctions('trellis-data').find(
      (fn) => fn.Properties?.FunctionName === 'trellis-seed',
    )!;
    expect(JSON.stringify(rolePolicies('trellis-data', seed))).toContain(
      'parameter/trellis/prod/database-url-direct',
    );
  });

  describe('nightly demo reset', () => {
    const seedId = () =>
      Object.keys(
        template().findResources('AWS::Lambda::Function', {
          Properties: { FunctionName: 'trellis-seed' },
        }),
      )[0];

    it('has one schedule at 03:00 Denver, with no flexible window, targeting the seed', () => {
      template().resourceCountIs('AWS::Scheduler::Schedule', 1);
      template().hasResourceProperties('AWS::Scheduler::Schedule', {
        ScheduleExpression: 'cron(0 3 * * ? *)',
        ScheduleExpressionTimezone: 'America/Denver',
        FlexibleTimeWindow: { Mode: 'OFF' },
        State: 'ENABLED',
        Target: Match.objectLike({
          Arn: { 'Fn::GetAtt': [seedId(), 'Arn'] },
          RetryPolicy: { MaximumRetryAttempts: 2, MaximumEventAgeInSeconds: 3600 },
        }),
      });
    });

    it('retries a failing seed at most twice, within the hour', () => {
      template().resourceCountIs('AWS::Lambda::EventInvokeConfig', 1);
      template().hasResourceProperties('AWS::Lambda::EventInvokeConfig', {
        FunctionName: { Ref: seedId() },
        MaximumRetryAttempts: 2,
        MaximumEventAgeInSeconds: 3600,
      });
    });

    it('runs as a role only Scheduler can assume, allowed only to invoke the seed', () => {
      const schedule = Object.values(
        template().findResources('AWS::Scheduler::Schedule'),
      )[0] as Resource;
      const roleId = (
        schedule.Properties?.Target as { RoleArn: { 'Fn::GetAtt': [string, string] } }
      ).RoleArn['Fn::GetAtt'][0];
      const role = template().findResources('AWS::IAM::Role')[roleId] as Resource;
      expect(role.Properties?.AssumeRolePolicyDocument).toMatchObject({
        Statement: [
          {
            Action: 'sts:AssumeRole',
            Effect: 'Allow',
            Principal: { Service: 'scheduler.amazonaws.com' },
            Condition: {
              StringEquals: {
                'aws:SourceAccount': testConfig.account,
                // Schedules in this account's default group, which holds only this one.
                'aws:SourceArn': `arn:aws:scheduler:us-east-1:${testConfig.account}:schedule-group/default`,
              },
            },
          },
        ],
      });
      expect(
        (role.Properties?.AssumeRolePolicyDocument as { Statement: unknown[] }).Statement,
      ).toHaveLength(1);

      const policies = Object.values(template().findResources('AWS::IAM::Policy')).filter((p) =>
        JSON.stringify((p as Resource).Properties?.Roles).includes(roleId),
      ) as Resource[];
      const statements = policies.flatMap(
        (p) => (p.Properties?.PolicyDocument as { Statement: Record<string, unknown>[] }).Statement,
      );
      expect(statements).toHaveLength(1);
      const [statement] = statements;
      expect(statement).toMatchObject({ Action: 'lambda:InvokeFunction', Effect: 'Allow' });
      // The function and its versions (`:*`), nothing else.
      expect(JSON.stringify(statement?.Resource)).toContain(seedId());
      expect(JSON.stringify(statement?.Resource)).not.toContain('"*"');
    });
  });
});

describe('ApiStack', () => {
  const template = () => templateOf('trellis-api');

  it('has the health, GraphQL and demo sign-in routes', () => {
    for (const RouteKey of ['GET /api/health', 'POST /api/graphql', 'POST /api/auth/demo']) {
      template().hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey });
    }
    template().resourceCountIs('AWS::ApiGatewayV2::Route', 3);
  });

  it('throttles the default stage, and demo sign-in more strictly', () => {
    template().hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      AutoDeploy: true,
      DefaultRouteSettings: { ThrottlingRateLimit: 20, ThrottlingBurstLimit: 40 },
      RouteSettings: {
        'POST /api/auth/demo': { ThrottlingRateLimit: 5, ThrottlingBurstLimit: 10 },
      },
    });
  });

  it('puts a Cognito JWT authorizer on GraphQL only', () => {
    template().hasResourceProperties('AWS::ApiGatewayV2::Authorizer', {
      AuthorizerType: 'JWT',
      IdentitySource: ['$request.header.Authorization'],
      JwtConfiguration: {
        Audience: [Match.anyValue()],
        Issuer: Match.anyValue(),
      },
    });
    template().resourceCountIs('AWS::ApiGatewayV2::Authorizer', 1);

    const routes = Object.values(template().findResources('AWS::ApiGatewayV2::Route')) as {
      Properties: { RouteKey: string; AuthorizationType?: string };
    }[];
    const authByRoute = Object.fromEntries(
      routes.map((r) => [r.Properties.RouteKey, r.Properties.AuthorizationType ?? 'NONE']),
    );
    expect(authByRoute).toEqual({
      'GET /api/health': 'NONE',
      'POST /api/graphql': 'JWT',
      'POST /api/auth/demo': 'NONE',
    });
  });

  it('creates the demo sign-in route before the stage that throttles it', () => {
    // API Gateway rejects route settings for a route that doesn't exist yet (the 1.9 deploy failed
    // this way), so the stage must depend on the route.
    const routes = template().findResources('AWS::ApiGatewayV2::Route', {
      Properties: { RouteKey: 'POST /api/auth/demo' },
    });
    const [stage] = Object.values(template().findResources('AWS::ApiGatewayV2::Stage')) as {
      DependsOn?: string[];
    }[];
    expect(stage?.DependsOn).toEqual(expect.arrayContaining(Object.keys(routes)));
    expect(Object.keys(routes)).toHaveLength(1);
  });

  it('gives the demo-auth function Cognito sign-in and the demo password, but no database', () => {
    const fn = appFunctions('trellis-api').find(
      (f) => f.Properties?.Description === 'Signs visitors in as one of the three demo users',
    );
    const vars = (fn?.Properties?.Environment as { Variables: Record<string, unknown> }).Variables;
    expect(Object.keys(vars).sort()).toEqual([
      'APP_VERSION',
      'AUTH_MODE',
      'COGNITO_CLIENT_ID',
      'COGNITO_USER_POOL_ID',
      'DEMO_PASSWORD_PARAM',
      'NODE_ENV',
    ]);
    const policy = JSON.stringify(rolePolicies('trellis-api', fn!));
    expect(policy).toContain('cognito-idp:AdminInitiateAuth');
    expect(policy).toContain('parameter/trellis/prod/demo-password');
    expect(policy).not.toContain('cognito-idp:AdminCreateUser');
    expect(policy).not.toContain('database-url');
  });

  it('runs the GraphQL function with 512 MB and the pooled URL parameter name', () => {
    template().hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      MemorySize: 512,
      Environment: {
        Variables: Match.objectLike({
          NODE_ENV: 'production',
          DATABASE_URL_PARAM: '/trellis/prod/database-url',
        }),
      },
    });
  });

  it('keeps logs for two weeks', () => {
    template().hasResourceProperties('AWS::Logs::LogGroup', { RetentionInDays: 14 });
  });
});

describe('WebStack', () => {
  const template = () => templateOf('trellis-web');

  it('keeps the bucket private and deletes it with the stack', () => {
    template().hasResource('AWS::S3::Bucket', {
      DeletionPolicy: 'Delete',
      Properties: Match.objectLike({
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
      }),
    });
    template().resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
  });

  it('sends /api/* to the API uncached, forwarding viewer headers except Host', () => {
    template().hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CacheBehaviors: [
          Match.objectLike({
            PathPattern: '/api/*',
            ViewerProtocolPolicy: 'https-only',
            // AWS managed policies: CachingDisabled and AllViewerExceptHostHeader.
            CachePolicyId: '4135ea2d-6df8-44a3-9df3-4b5a84be39ad',
            OriginRequestPolicyId: 'b689b0a8-53d0-40ab-baf2-68738e2966ac',
          }),
        ],
      }),
    });
  });

  it('serves index.html for unknown paths so React Router can handle deep links', () => {
    template().hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CustomErrorResponses: [
          {
            ErrorCode: 403,
            ResponseCode: 200,
            ResponsePagePath: '/index.html',
            ErrorCachingMinTTL: 0,
          },
          {
            ErrorCode: 404,
            ResponseCode: 200,
            ResponsePagePath: '/index.html',
            ErrorCachingMinTTL: 0,
          },
        ],
      }),
    });
  });

  it('adds HSTS, nosniff, a referrer policy and a CSP', () => {
    template().hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: Match.objectLike({
        SecurityHeadersConfig: Match.objectLike({
          StrictTransportSecurity: Match.objectLike({ AccessControlMaxAgeSec: 31536000 }),
          ContentTypeOptions: { Override: true },
          ReferrerPolicy: Match.objectLike({ ReferrerPolicy: 'strict-origin-when-cross-origin' }),
          ContentSecurityPolicy: Match.objectLike({
            ContentSecurityPolicy: Match.stringLikeRegexp("default-src 'self'"),
          }),
        }),
      }),
    });
  });
});
