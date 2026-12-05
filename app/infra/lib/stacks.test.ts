import { Match } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { STACK_NAMES, synthStack, templateOf } from './test-utils';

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

  it('lets each function read only its own parameter', () => {
    const policies = Object.values(template().findResources('AWS::IAM::Policy'));
    const ssmResources = JSON.stringify(policies).match(/parameter\/trellis\/prod\/[\w-]+/g) ?? [];
    expect(new Set(ssmResources)).toEqual(
      new Set([
        'parameter/trellis/prod/database-url-direct',
        'parameter/trellis/prod/database-url',
      ]),
    );
  });
});

describe('ApiStack', () => {
  const template = () => templateOf('trellis-api');

  it('routes GET /api/health and POST /api/graphql to the GraphQL function', () => {
    template().hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /api/health' });
    template().hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'POST /api/graphql' });
    template().resourceCountIs('AWS::ApiGatewayV2::Route', 2);
  });

  it('throttles the default stage', () => {
    template().hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      AutoDeploy: true,
      DefaultRouteSettings: { ThrottlingRateLimit: 20, ThrottlingBurstLimit: 40 },
    });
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
