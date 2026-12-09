import { join } from 'node:path';
import { RemovalPolicy, type Duration } from 'aws-cdk-lib';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';
import type { InfraConfig } from '../config';

/** A file or folder from `app/api/src` to place next to the bundle. */
type BundledFile = {
  /** Path relative to `app/api/src`, e.g. `graphql/schema.graphql`. */
  readonly from: string;
  /** Name inside the bundle folder, e.g. `schema.graphql`. */
  readonly to: string;
};

export type ApiFunctionProps = {
  readonly config: InfraConfig;
  /** Entry file relative to `app/api/src`, e.g. `lambda/graphql.ts`. */
  readonly entry: string;
  readonly description: string;
  readonly timeout: Duration;
  /** Defaults to 512 MB. */
  readonly memorySize?: number;
  /** A fixed name, for functions people invoke by hand. Omit to let CloudFormation pick one. */
  readonly functionName?: string;
  /** Extra environment variables. Parameter *names* only: never secret values. */
  readonly environment?: Record<string, string>;
  /** Files the code reads from disk next to itself (`new URL('./x', import.meta.url)`). */
  readonly bundledFiles?: readonly BundledFile[];
};

// esbuild bundles to ESM, but some dependencies (pg, express) are CommonJS and call require() for
// Node built-ins. ESM has no require, so the bundle defines one.
const REQUIRE_SHIM =
  "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);";

/**
 * Builds a shell command that copies a file or folder. It runs `node` rather than `cp`, so it
 * works in both Windows `cmd` (local deploys) and Linux `bash` (CI).
 */
function copyCommand(from: string, to: string): string {
  const script = "require('node:fs').cpSync(process.argv[1], process.argv[2], { recursive: true })";
  return `node -e "${script}" "${from}" "${to}"`;
}

/**
 * A Lambda function built from the API workspace (`app/api`), with the settings every Trellis
 * function shares: Node.js 24 on arm64, no VPC, an ESM bundle made by esbuild, and its own log
 * group kept for two weeks.
 *
 * `@aws-sdk/*` isn't bundled because the Lambda runtime already provides it, which keeps bundles
 * small and cold starts fast.
 */
export class ApiFunction extends NodejsFunction {
  private parameterCount = 0;

  constructor(scope: Construct, id: string, props: ApiFunctionProps) {
    const { config, bundledFiles = [] } = props;

    const logGroup = new LogGroup(scope, `${id}Logs`, {
      retention: RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    super(scope, id, {
      entry: join(config.paths.apiSrc, props.entry),
      projectRoot: config.paths.repoRoot,
      depsLockFilePath: join(config.paths.repoRoot, 'package-lock.json'),
      description: props.description,
      functionName: props.functionName,
      runtime: Runtime.NODEJS_24_X,
      architecture: Architecture.ARM_64,
      memorySize: props.memorySize ?? 512,
      timeout: props.timeout,
      logGroup,
      environment: {
        NODE_ENV: 'production',
        APP_VERSION: config.appVersion,
        // The API's config refuses the offline sign-in mode in production.
        AUTH_MODE: 'cognito',
        ...props.environment,
      },
      bundling: {
        format: OutputFormat.ESM,
        target: 'node24',
        mainFields: ['module', 'main'],
        banner: REQUIRE_SHIM,
        // pg-native is an optional pg add-on that Trellis doesn't use.
        externalModules: ['@aws-sdk/*', 'pg-native'],
        commandHooks: {
          beforeBundling: () => [],
          beforeInstall: () => [],
          afterBundling: (_inputDir, outputDir) =>
            bundledFiles.map((file) =>
              copyCommand(join(config.paths.apiSrc, file.from), join(outputDir, file.to)),
            ),
        },
      },
    });
  }

  /**
   * Lets the function read (and decrypt) an SSM SecureString parameter, such as a database URL.
   * Only the parameter's name goes into the function's environment; the code reads the value at
   * run time.
   *
   * @param parameterName - The full parameter name, e.g. `/trellis/prod/database-url`.
   */
  grantReadParameter(parameterName: string): void {
    this.parameterCount += 1;
    StringParameter.fromSecureStringParameterAttributes(this, `Parameter${this.parameterCount}`, {
      parameterName,
    }).grantRead(this);
  }
}
