# Development guide

A quick reference for building, checking and running Trellis on your machine. Run every command from the **repo root** unless a section says otherwise.

The repo is an npm workspaces monorepo:

| Workspace   | What it is                         |
| ----------- | ---------------------------------- |
| `app/web`   | React frontend (Vite + TypeScript) |
| `app/api`   | GraphQL API (Node + Apollo Server) |
| `app/infra` | AWS CDK app                        |

## 1. Initial build

### Prerequisites

- **Node 24** (pinned in `.nvmrc`). With nvm: `nvm use`. Check with `node -v`.
- **npm 11** (ships with Node 24).
- **Docker Desktop**, for the local Postgres database. It must be running before `npm run dev`.

### Install

```powershell
npm install
```

This installs every workspace into one root `node_modules`, using the single root `package-lock.json`. Don't run `npm install` inside a workspace folder. To add a package to one workspace, run this from the root:

```powershell
npm install <package> -w app/web
```

Use `-D` for a dev dependency.

### Local settings and database (first time only)

Copy the example settings. `.env` is git-ignored and only holds the throwaway credentials for the local Docker database:

```powershell
Copy-Item .env.example .env
```

Then start Postgres, create the tables and load the demo company:

```powershell
npm run db:up
```

```powershell
npm run db:reset
```

### Clean reinstall

Use this if dependencies get into a strange state:

```powershell
Remove-Item -Recurse -Force node_modules, app/web/node_modules -ErrorAction SilentlyContinue; npm install
```

## 2. Tests and checking

These are the same checks CI runs. Run them all before pushing.

| Command                | What it does                                                    |
| ---------------------- | --------------------------------------------------------------- |
| `npm run lint`         | ESLint across the whole repo, including type-aware rules        |
| `npm run typecheck`    | `tsc --noEmit` in every workspace                               |
| `npm test`             | Vitest in every workspace (single run)                          |
| `npm run build`        | Production build of web (and the API, once it has a build step) |
| `npm run format`       | Prettier: rewrites files to the project style                   |
| `npm run format:check` | Prettier: reports files that aren't formatted, changes nothing  |
| `npm run codegen`      | Regenerates GraphQL types (lint and typecheck run it for you)   |
| `npm run synth`        | Builds the CloudFormation templates (no AWS calls needed)       |

Run everything in one go:

```powershell
npm run lint; if ($?) { npm run typecheck }; if ($?) { npm test }; if ($?) { npm run build }
```

### Working on one workspace

Add `-w <workspace>` to run a workspace's own script:

```powershell
npm test -w app/web
```

```powershell
npm run typecheck -w app/api
```

Run tests in watch mode while you work. They rerun on every save:

```powershell
npm run test:watch -w app/web
```

To run a single test file, pass its name to Vitest:

```powershell
npm test -w app/web -- App.test
```

### Where tests live

Tests sit next to the code they test, named `*.test.ts` or `*.test.tsx`. Web tests run in a simulated browser (jsdom) with Testing Library. Their shared setup is in `app/web/src/test/setup.ts`. API tests run in Node. They call resolvers through Apollo Server, the Express routes through Supertest, and the Lambda handler with sample API Gateway events, so no server needs to be running.

**Database tests** (`app/api/src/db/db.test.ts`) run against the local Postgres whenever `DATABASE_URL` is set, which `.env` does. Start the database first (`npm run db:up`), or those tests fail with a connection error. Without a `.env` they are skipped. The seed tests reload the demo data, exactly as `npm run db:seed` does; the other database tests roll back everything they write.

### GraphQL types

The API is schema-first. `app/api/src/graphql/schema.graphql` is the source of truth, and GraphQL Codegen generates types from it for both sides:

| Workspace | Output (git-ignored)     | What it contains                                                                  |
| --------- | ------------------------ | --------------------------------------------------------------------------------- |
| API       | `app/api/src/generated/` | Resolver types                                                                    |
| Web       | `app/web/src/gql/`       | A typed `graphql()` function: each query written with it returns fully typed data |

`npm run codegen` rebuilds both. `lint`, `typecheck`, `build` and both `dev` scripts run it automatically. After changing the schema or a web query, run `npm run codegen` so your editor sees the new types.

Web queries are checked against the schema. If a query asks for a field the schema doesn't have, codegen fails with `Cannot query field "…"`. If a component reads a field its query didn't request, `tsc` fails.

## 3. Running the site

### Everything at once

```powershell
npm run dev
```

This starts the web app and the API together, with prefixed `[web]` and `[api]` output. Stop both with `Ctrl+C`.

| Service | URL                   | Notes                                           |
| ------- | --------------------- | ----------------------------------------------- |
| Web     | http://localhost:5173 | Vite dev server with hot reload                 |
| API     | http://localhost:4000 | Express + Apollo Server, restarts on every save |

`npm run dev` starts the database first (`npm run db:up`), so Docker Desktop must be running.

The web app calls the API at `/api/...`. Vite proxies that path to `http://localhost:4000`, so the browser only ever talks to port 5173, the same way it will talk to CloudFront in production. Opening http://localhost:5173 takes you to the login page. Pick any of the three demo people to sign in (see [Signing in locally](#signing-in-locally)). `/` is then the dashboard, which greets you using your record from the database, proving the whole web → API → database loop works.

If the page shows "Received status code 502" right after startup, the web app loaded before the API was listening. Wait for `[api] API ready` and refresh.

### One piece at a time

Start just the web app:

```powershell
npm run dev -w app/web
```

Start just the API:

```powershell
npm run dev -w app/api
```

### API endpoints

| URL                               | What you get                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| http://localhost:4000/api/health  | `{ "status": "ok", "version": ..., "db": "ok" }`. `db` is `"error"` if Postgres is unreachable |
| http://localhost:4000/api/graphql | GraphQL, signed-in only. Open in a browser for **Apollo Sandbox** to explore the schema        |
| `POST /api/auth/demo`             | Demo sign-in: send `{ "role": "EMPLOYEE" }` (or `MANAGER`, `ADMIN`), get tokens back           |

`/api/health` is public. From PowerShell:

```powershell
Invoke-RestMethod http://localhost:4000/api/health
```

GraphQL needs a signed-in user, as in AWS: a request without a valid token gets `401 {"message":"Unauthorized"}`. To query it from PowerShell, sign in as a demo user first and send the token:

```powershell
$token = (Invoke-RestMethod -Method Post http://localhost:4000/api/auth/demo -ContentType 'application/json' -Body '{"role":"MANAGER"}').accessToken
```

```powershell
Invoke-RestMethod -Method Post http://localhost:4000/api/graphql -ContentType 'application/json' -Headers @{ Authorization = "Bearer $token" } -Body '{"query":"{ me { displayName role } }"}' | ConvertTo-Json -Depth 5
```

In Apollo Sandbox, add the same `Authorization: Bearer <token>` header under **Connection settings → Headers** (print it with `$token`). Then try `{ me { displayName role } }` or `{ employees(first: 5) { totalCount edges { node { displayName department { name } } } } }`.

**How sign-in is checked.** In AWS, API Gateway's JWT authorizer verifies the token before the GraphQL Lambda runs, so a bad request never wakes the database. Locally, the Express server verifies it itself (`auth/verify-token.ts`): with the development key in `AUTH_MODE=local`, or against the Cognito user pool in `AUTH_MODE=cognito`. Either way, the API then looks up the employee whose `auth_username` matches the token's `username`, and that employee's database `role` is what the role guards (`auth/guards.ts`) check. A valid token for someone who isn't an active employee also gets a `401`. The web app signs out on any `401`, so an expired session goes back to the login page.

### Environment variables

The API reads `.env` at the repo root, validates its settings at startup, and stops with a clear message if one is missing or invalid. Variables already set in your shell take priority over `.env`.

| Variable       | Default             | Notes                                                                     |
| -------------- | ------------------- | ------------------------------------------------------------------------- |
| `API_PORT`     | `4000`              | Port for the local API server                                             |
| `APP_VERSION`  | the package version | Shown by `/api/health`. CI sets it to the git SHA                         |
| `NODE_ENV`     | `development`       | `development`, `test` or `production`                                     |
| `DATABASE_URL` | none (required)     | Local Postgres URL, from `.env.example`. In AWS it comes from SSM instead |
| `AUTH_MODE`    | `local`             | How sign-in and token checks work: `local` or `cognito` (next section)    |

The Cognito settings (`COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `DEMO_PASSWORD_PARAM`) are only needed with `AUTH_MODE=cognito`.

### Signing in locally

There are no passwords to type: each button on the login page signs in as one of the three demo people. `AUTH_MODE` in `.env` decides who issues the tokens.

- **`local` (the default):** the local API signs its own tokens with a development key. No AWS needed, so it works offline. The API refuses this mode in production.
- **`cognito`:** signs in through the real Cognito user pool, to test the real integration. Your AWS profile needs a current session (`aws sso login --profile trellis`). Add these to `.env` (the IDs aren't secrets; they're the `trellis-auth` stack's outputs):

  ```ini
  AUTH_MODE=cognito
  AWS_PROFILE=trellis
  AWS_REGION=us-east-1
  COGNITO_USER_POOL_ID=us-east-1_xxxxxxxxx
  COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
  DEMO_PASSWORD_PARAM=/trellis/prod/demo-password
  ```

  Get the two IDs with:

  ```powershell
  aws cloudformation describe-stacks --stack-name trellis-auth --profile trellis --query "Stacks[0].Outputs" --output table
  ```

  In this mode, `npm run db:seed` also resets the Cognito demo users, as the seed Lambda does. Tests never touch Cognito.

The session is kept in the browser's `localStorage` (`trellis.session`), so it survives refreshes. To sign out before the app shell adds a button (step 1.12), clear it in the browser's dev tools.

### Preview the production build

Build the web app and serve the built files locally, to check what will be deployed:

```powershell
npm run build -w app/web
```

```powershell
npm run preview -w app/web
```

The preview opens at http://localhost:4173.

### Styles and shared components

- **Colours, type, spacing and the rest** are CSS variables in `app/web/src/styles/tokens.css`, the only file that writes colour values. Use `var(--accent)` and so on everywhere else; for a see-through version of a token use `color-mix(in srgb, var(--accent) 45%, transparent)`. Every text colour meets WCAG AA contrast on every surface; keep it that way when adding one.
- **`styles/base.css`** sets the page font (Inter, self-hosted by the `@fontsource-variable/inter` package), the keyboard focus ring on everything focusable, scrollbars and reduced-motion handling. Don't remove the focus ring on a component: round it with `border-radius` instead.
- **Shared components** are in `app/web/src/components/ui/`: `Button`, `Avatar`, `Card`, `Pill`, `Spinner`, `EmptyState` and `Icon`. Icons come from [Lucide](https://lucide.dev/icons) (`lucide-react`): import one by name and pass it to `Icon`, e.g. `<Icon icon={Calendar} />`, which applies the app's size and stroke. Only the icons imported end up in the build. When you use an icon for the first time, add it to `ICONS_IN_USE` in `features/dev/UiSandbox.tsx`, so the sandbox shows it at the default size.
- **App shell** (`app/web/src/components/shell/`): the sidebar, top bar and account menu around every signed-in page. To add a page to the sidebar, add one entry to `NAV_SECTIONS` in `nav.ts`; give it `roles` to show it only to those roles. Sections with nothing in them for the signed-in role are hidden. The shell gets the signed-in person from the `me` query (`features/viewer/useViewer.ts`), which any component can call without another request. Below 760px wide, the sidebar moves into a drawer opened from the top bar.
- **Dashboard widgets** (`app/web/src/features/dashboard/widgets.ts`): the home page shows whatever is in `DASHBOARD_WIDGETS`. To add a widget, add one entry with its `area` (`stats` row, or the `main` or `side` column), its `order` within that area, optional `roles`, and the component to render; `DashboardPage` itself doesn't change. With nothing to show, the page shows its "getting started" empty state.
- **UI sandbox:** with `npm run dev` running, http://localhost:5173/dev/ui shows every component in each of its variants and sizes. It exists only in development; production builds leave it out.

## 4. The local database

Postgres 17 runs in Docker (`docker-compose.yml`) on port 5432, with its data kept in a Docker volume between restarts.

| Command               | What it does                                                        |
| --------------------- | ------------------------------------------------------------------- |
| `npm run db:up`       | Starts Postgres and waits until it is ready                         |
| `npm run db:down`     | Stops Postgres. Data is kept                                        |
| `npm run db:migrate`  | Applies any migrations not yet run. Safe to repeat                  |
| `npm run db:generate` | Writes a new SQL migration from changes in `app/api/src/db/schema/` |
| `npm run db:seed`     | Wipes the demo data and loads it again. Safe to repeat              |
| `npm run db:reset`    | `db:migrate`, then `db:seed`                                        |

Start and stop the database:

```powershell
npm run db:up
```

```powershell
npm run db:down
```

### After pulling changes

`npm run dev` starts the database but does not migrate it. If the changes you pulled include new files in `app/api/src/db/migrations/`, apply them before starting the site:

```powershell
npm run db:migrate
```

Running it when there is nothing new is harmless: already-applied migrations are skipped.

### Changing the database schema

1. Edit the table definitions in `app/api/src/db/schema/`.
2. Generate a migration. It writes a new numbered `.sql` file to `app/api/src/db/migrations/`:

   ```powershell
   npm run db:generate
   ```

3. Read the generated SQL before applying it. Look out for anything that loses data, such as a dropped or renamed column. drizzle-kit may ask whether a change is a rename or a drop.
4. Apply it to your local database:

   ```powershell
   npm run db:migrate
   ```

5. Commit the schema change and the migration files (including `migrations/meta/`) together. Never edit a migration that has already been applied; add a new one instead.

### Where migrations run automatically

Generating a migration is always manual, so a person reviews the SQL. Applying migrations happens on its own in these places:

| Where              | When                                  | How                                                                         |
| ------------------ | ------------------------------------- | --------------------------------------------------------------------------- |
| API tests          | `npm test`, when a database is set    | `db.test.ts` runs all migrations first                                      |
| Live site (Neon)   | Every deploy (from steps 1.7 and 1.8) | The migrate Lambda runs during `cdk deploy`, triggered by merging to `main` |
| `npm run db:reset` | When you run it                       | Migrates, then reloads the demo data                                        |

### Demo data

The seed loads a fictional company: 50 employees across 7 departments, up to 4 levels deep under the CEO, Helen Ward. Three of them are the demo users that the sign-in buttons log in as:

| Role     | Employee                          | `auth_username` |
| -------- | --------------------------------- | --------------- |
| Employee | Sam Chen, Software Engineer       | `demo-employee` |
| Manager  | Jordan Reyes, Engineering Manager | `demo-manager`  |
| Admin    | Priya Shah, Head of People        | `demo-admin`    |

Each demo user's `auth_username` is also their Cognito username, and that's the only link between the two. The seed updates both halves, but not atomically. It first checks the Cognito settings and reads the demo password, so a configuration problem fails the seed before the database is touched. Then it reloads the database in one transaction, and after that commits it creates any missing Cognito demo user and sets the shared demo password (all skipped in `AUTH_MODE=local`). If that last part fails, the seed reports the failure; run it again, since every part is safe to repeat.

The data is hand-written in `app/api/src/db/seed/data/`. To change it, edit those files and run `npm run db:seed`. Each person keeps the same ID across re-seeds.

To undo changes you made to the data while testing, reload it:

```powershell
npm run db:seed
```

### Looking at the data

Open a `psql` prompt inside the container:

```powershell
docker exec -it trellis-postgres psql -U trellis -d trellis
```

Useful commands there: `\dt` lists tables, `\d employees` describes one, `\q` quits.

### Starting over

To delete the local database completely and recreate it from scratch:

```powershell
docker compose down -v; npm run db:up; npm run db:reset
```

## 5. AWS infrastructure

The AWS setup is a CDK app in `app/infra`. `bin/trellis.ts` creates every stack, `lib/config.ts` holds the shared settings, and each stack has its own file in `lib/`. Everything is deployed to `us-east-1` and tagged `project=trellis`.

| Stack          | Stack name in AWS | Contains                                                                        |
| -------------- | ----------------- | ------------------------------------------------------------------------------- |
| `AccountStack` | `trellis-account` | $5/month cost budget, and the GitHub Actions deploy role (OIDC)                 |
| `AuthStack`    | `trellis-auth`    | Cognito user pool (Lite plan, no sign-up) and its app client                    |
| `DataStack`    | `trellis-data`    | Migrate Lambda (runs during deploys), seed Lambda, and its nightly schedule     |
| `ApiStack`     | `trellis-api`     | API Gateway HTTP API with a Cognito JWT authorizer, GraphQL and sign-in Lambdas |
| `WebStack`     | `trellis-web`     | Private S3 bucket and CloudFront, which also routes `/api/*` to the API         |

The Lambdas are bundled from `app/api` by esbuild during synth (`lib/constructs/api-function.ts`). The database is Neon, outside AWS, so no stack can delete it.

### Replacing the user pool

The user pool holds no data of its own (the seed refills it), but replacing it isn't a one-deploy change. `DataStack` and `ApiStack` read the pool's ID and ARN, and the app client's ID, through CloudFormation exports from `trellis-auth`. CloudFormation refuses to remove or change an export another stack still uses ("Export … cannot be deleted as it is in use"). CDK also creates an export only while another stack references the value, so switching the other stacks to a new pool would make CDK drop the old exports. `AuthStack` deploys first, while `trellis-data` and `trellis-api` still import them, so that deploy would fail. Any change that replaces the pool (renaming it, for example) therefore needs two deploys:

1. In `AuthStack`, add the new pool and client next to the old ones under new construct IDs, and point `DataStack` and `ApiStack` at them. Keep the old values exported explicitly, since nothing references them any more: `this.exportValue(oldPool.userPoolId)`, `this.exportValue(oldPool.userPoolArn)` and `this.exportValue(oldClient.userPoolClientId)`. Deploy.
2. Remove the old pool, its client and those three `exportValue` calls together, and deploy again. Nothing imports the old exports by then, so they can be deleted.

Then reseed (see "Demo data in Neon" below), so the new pool has the demo users.

### What you need

- **AWS CLI v2** with a named profile, `trellis`, that signs in through IAM Identity Center (SSO). Never use the root user.
- **`TRELLIS_ALERT_EMAIL`** in the repo-root `.env`: the address that receives budget alerts. It's personal, so it's kept out of the repo. Synth stops with a clear message if it's missing.
- **A web build** in `app/web/dist`. `npm run synth` at the root builds it first; when running `npx cdk` directly, run `npm run build -w app/web` before.
- **The SSM parameters** (below): the two Neon ones and the demo password, before the first deploy.

No AWS credentials are needed for `npm run synth`, `npm test` or `npm run typecheck`.

### Secrets in SSM

The Lambdas read their secrets from SSM Parameter Store once per cold start. Their environment only holds the parameter **names**, so the values never appear in the repo, the templates, CDK output or the Lambda console.

| Parameter                           | Used by                  | Value                                                  |
| ----------------------------------- | ------------------------ | ------------------------------------------------------ |
| `/trellis/prod/database-url`        | GraphQL and seed Lambdas | Neon **pooled** connection string (host has `-pooler`) |
| `/trellis/prod/database-url-direct` | Migrate Lambda           | Neon **direct** connection string                      |
| `/trellis/prod/demo-password`       | Seed and demo-auth       | The shared password of the three Cognito demo users    |

Create or update the Neon parameters with this helper, which asks for the values at hidden prompts:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/put-neon-params.ps1
```

Nobody needs to know the demo password, so this helper generates a random one and stores it without showing it:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/put-demo-password.ps1
```

After replacing the demo password, run the reseed (below) so the Cognito users get the new one.

Run SSM commands from PowerShell, not Git Bash: Git Bash rewrites arguments that look like Unix paths, so `/trellis/prod/...` would become a Windows path.

### Commands

All CDK commands run from `app/infra`. `npx cdk` uses the CDK version pinned in its `package.json`.

| Command                                                            | What it does                                                          |
| ------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `aws sso login --profile trellis`                                  | Signs in. Sessions expire, so run this again when AWS says so         |
| `npx cdk synth`                                                    | Builds the templates and Lambda bundles into `cdk.out/` (git-ignored) |
| `npx cdk diff --profile trellis`                                   | Shows what a deploy would change in the account                       |
| `npx cdk deploy --all --profile trellis`                           | Deploys every stack, in dependency order. Changes your AWS account    |
| `npx cdk deploy ApiStack --profile trellis`                        | Deploys one stack                                                     |
| `npx cdk bootstrap aws://<account-id>/us-east-1 --profile trellis` | One time per account and region: creates CDK's staging resources      |

Read `cdk diff` before every deploy. When a deploy adds IAM permissions, CDK lists them and asks for confirmation. Merging to `main` deploys automatically (section 6), so manual deploys are only for setup and emergencies.

Migrations run by themselves during a deploy: the migrate Lambda is a CDK Trigger, so it runs whenever its bundle changes, which includes every new migration file. A failed migration fails the deploy.

### Demo data in Neon

Reload the demo data (wipes and reseeds, like `npm run db:seed` locally), and create or reset the Cognito demo users. Run it once after the first deploy of `AuthStack`, or the sign-in buttons have no users to sign in as. The easiest way is GitHub: **Actions → Reseed demo data → Run workflow** (on `main`). From your machine:

```powershell
$env:AWS_MAX_ATTEMPTS = 1; aws lambda invoke --function-name trellis-seed --cli-read-timeout 0 --profile trellis "$env:TEMP/seed.json"; Get-Content "$env:TEMP/seed.json"; Remove-Item Env:AWS_MAX_ATTEMPTS
```

`--cli-read-timeout 0` waits for the seed to finish, and `AWS_MAX_ATTEMPTS=1` stops the CLI retrying, which would start a second seed while the first still runs.

To look at the live data, use the **SQL Editor** in the Neon console.

### Nightly reset

An EventBridge Scheduler schedule, `trellis-nightly-demo-reset` (in `DataStack`), invokes the seed Lambda every night at **03:00 Denver time** (`America/Denver`, so it follows daylight saving), so visitors' changes don't pile up. A failed run is retried up to twice, within about an hour (both Scheduler's retry policy and the seed function's async invoke settings say so), so a retry never resets the demo in the middle of the day. Scheduler's role may only invoke the seed function. It's free: Scheduler, Lambda and its logs all stay well inside the free tier.

- **See it:** AWS console → **EventBridge → Schedules** shows the schedule and its next run. Each run's output is in the seed function's log group in CloudWatch.
- **Change the time:** edit `demoReset` in `app/infra/lib/config.ts` (a Scheduler cron and an IANA time zone) and ship it like any change.
- **Deploys and resets never overlap.** Migrations and seeds (the Lambdas, and `npm run db:migrate` / `npm run db:seed` locally) all take the demo data lock (`app/api/src/db/run-lock.ts`), a Postgres advisory lock on a connection of its own, which in AWS uses Neon's direct URL. A run that finds it taken waits up to 5 minutes, then fails saying so; that's why the migrate and seed Lambdas have 7-minute timeouts.
- **Pause it:** **Disable** the schedule in the EventBridge console, or set `enabled: false` on the `Schedule` in `app/infra/lib/data-stack.ts` and ship it. A schedule disabled in the console **stays disabled** through later deploys (CloudFormation compares templates, not what's live), so the nightly reset stops until someone turns it back on.
- **Turn it back on:** **Enable** it in the EventBridge console, or, if you paused it in code, set `enabled` back to `true` and ship it. Check that the schedule shows a next run at 03:00 Denver.

### Checking the live site

The live site is **https://d39rniaoswjppa.cloudfront.net** (the `trellis-web` stack's `SiteUrl` output). The address stays the same across deploys; it only changes if the CloudFront distribution is deleted and recreated. `/api/health` there reports the deployed version (the git commit SHA when GitHub deployed it, `local` for a manual deploy) and whether the database answers.

Lambda logs are in **CloudWatch → Log groups**, kept for two weeks.

### Cost

The target is **$0/month**. The `trellis-monthly-cost` budget emails `TRELLIS_ALERT_EMAIL` at 20%, 50% and 100% of $5 actual spend, and when the month's forecast passes $5. It ignores credits, so real usage shows up even while free-tier credits are paying for it. Any alert means something unexpected is running: check **Billing and Cost Management → Bills**, or **Cost Explorer** grouped by the `project` tag.

Neon's free plan never bills: if the `trellis` project ever hits a limit, Neon suspends it instead. Check its usage in the Neon console now and then.

## 6. Shipping changes (CI/CD)

Changes reach the live site through GitHub. There is nothing to run by hand.

### How a change goes live

1. Work on a branch, commit and push it.
2. Open a pull request into `main`. GitHub runs the **`ci`** check: format, lint, typecheck, tests (API tests against a throwaway Postgres), the production build and `cdk synth`. Branch protection stops the merge until it passes.
3. Merge the pull request. GitHub runs **Deploy**: the same checks again, then `cdk deploy --all`, then a smoke test against the live site.
4. Watch it in the repo's **Actions** tab. A deploy takes a few minutes (longer when CloudFront changes). When it's green, the site is updated: `/api/health` shows the merged commit's SHA as `version`.

Migrations in the change run automatically during step 3, before the new API code goes live.

### The workflows

| File                           | Runs when                                           | What it does                                           |
| ------------------------------ | --------------------------------------------------- | ------------------------------------------------------ |
| `.github/workflows/ci.yml`     | Every pull request, and pushes to non-main branches | All checks. Never touches AWS                          |
| `.github/workflows/deploy.yml` | Every push to `main`; or by hand (**Run workflow**) | Checks, deploys every stack, smoke-tests the live site |
| `.github/workflows/reseed.yml` | By hand only (**Run workflow**, on `main`)          | Invokes the seed Lambda to reset the demo data         |

The smoke test is `scripts/smoke-test.mjs`. You can run it yourself against any deployment, including your local dev server: `node scripts/smoke-test.mjs https://d39rniaoswjppa.cloudfront.net`. It signs in as the demo employee, so a brand-new environment needs one run of **Reseed demo data** before it passes.

### If something fails

- **`ci` fails on a pull request:** open the failed run in the Actions tab, fix it on the branch, push again. Nothing was deployed.
- **Deploy fails:** CloudFormation rolls the failing stack back, so the site keeps running the previous version. Read the error in the Actions log (CloudFormation's reason is near the end), fix it in a new pull request, or rerun the workflow if it was a temporary problem.
- **A stack is stuck in `UPDATE_ROLLBACK_FAILED`:** the rollback itself failed, and the stack can't be deployed again until it's unstuck. The failed stack events name the resource that wouldn't roll back:

  ```powershell
  aws cloudformation describe-stack-events --stack-name trellis-api --profile trellis --query "StackEvents[?contains(ResourceStatus,'FAILED')].[LogicalResourceId,ResourceStatusReason]"
  ```

  Check that the real resource still matches the previous version (for example with `aws apigatewayv2 get-stage`), then finish the rollback, skipping that resource. Then fix the cause and deploy again:

  ```powershell
  aws cloudformation continue-update-rollback --stack-name trellis-api --resources-to-skip <LogicalResourceId> --profile trellis
  ```

- **Smoke test fails:** the deploy finished but the site isn't healthy. Check `/api/health` and the GraphQL Lambda's logs in CloudWatch. If demo sign-in fails, check the demo-auth Lambda's logs; `NotAuthorizedException` usually means the demo users don't exist yet (run **Reseed demo data**).

### How GitHub is allowed to deploy (no AWS keys)

GitHub stores no AWS keys. Each deploy job asks GitHub for a short-lived **OIDC token** that says which repo and branch it's running on. AWS trusts GitHub's tokens (the OIDC provider in `AccountStack`) and exchanges one for temporary credentials for the `trellis-github-deploy` role, but only if the token's subject is `repo:Austin-Tillotson@264837640/Trellis@1478346269:ref:refs/heads/main` (GitHub includes the owner's and repo's permanent numeric IDs next to their names). Pull requests and other branches can't deploy. The role itself can only use the CDK bootstrap roles and invoke the seed Lambda. See `app/infra/lib/account-stack.ts`.

The deploy role can't change its own trust policy, so changes to `trellis-account` are deployed by hand (`npx cdk deploy AccountStack --profile trellis` in `app/infra`; the CLI picks stacks by construct ID, not by the `trellis-…` stack name). If GitHub sign-in fails with "Not authorized to perform sts:AssumeRoleWithWebIdentity", CloudTrail's failed `AssumeRoleWithWebIdentity` events show the subject GitHub actually sent.

### GitHub repository settings

Set once, in the repo on GitHub:

| Setting                                                    | Value                                                                                         |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Settings → Secrets and variables → Actions → **Variables** | `AWS_REGION` = `us-east-1`                                                                    |
|                                                            | `AWS_DEPLOY_ROLE_ARN` = the `trellis-account` stack's `DeployRoleArn` output                  |
| Settings → Secrets and variables → Actions → **Secrets**   | `TRELLIS_ALERT_EMAIL` = the budget alert address (a secret so it's masked in the public logs) |
| Settings → Branches → branch protection for `main`         | Require the `ci` status check to pass before merging                                          |

### Deploying by hand

Only for setup or an emergency (for example, when GitHub Actions is down). From the repo root:

```powershell
aws sso login --profile trellis
```

```powershell
npm run build -w app/web
```

```powershell
cd app/infra; npx cdk diff --profile trellis
```

```powershell
npx cdk deploy --all --profile trellis
```

The web build must be fresh: the deploy uploads whatever is in `app/web/dist`. A manual deploy sets `version` to `local`; the next GitHub deploy replaces it.

## Coming in later steps

All Phase 1 steps have landed. Phase 2 adds features (and their dashboard widgets) on top.
