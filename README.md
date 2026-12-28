# Trellis

An employee portal (directory, org chart, time off and announcements) built with **React, GraphQL, Node.js, Postgres and AWS**.

## Live demo

**https://d39rniaoswjppa.cloudfront.net**

No sign-up: pick Employee, Manager or Admin on the login page. Data resets nightly at 3:00 am Mountain Time.

## What to try

**Sam Chen, Employee**

- Search the directory by name, title or skill, and open someone's profile.
- Find anyone in the org chart, expand and collapse teams, and centre it on yourself.
- Request time off and watch the working days and remaining balance update as you pick dates.
- Read announcements and see unread posts marked on the dashboard and in the nav.

**Jordan Reyes, Manager** (the most to explore)

- See your team on the dashboard: who's out this week and the requests waiting on you.
- Approve or deny time off, with each request's balance and team coverage alongside it.
- Post an announcement in Markdown, and pin it to the top of the feed.
- Edit your own profile: bio, phone, pronouns and skills.

**Priya Shah, Admin**

- Add an employee and see them appear in the directory and the org chart.
- Move someone to a new manager or department, and watch the org chart follow.
- Deactivate and reactivate employees.
- Edit, pin or delete anyone's published post.

## Screenshots

| Dashboard (Jordan)                                    | Directory with a profile open                                                |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| ![Jordan's dashboard](docs/screenshots/dashboard.png) | ![The directory with a profile open](docs/screenshots/directory-profile.png) |

| Org chart                                        | Approvals (Jordan)                                          |
| ------------------------------------------------ | ----------------------------------------------------------- |
| ![The org chart](docs/screenshots/org-chart.png) | ![Jordan's approvals queue](docs/screenshots/approvals.png) |

| Announcements                                                 | Admin editor on a phone (Priya)                                                                           |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| ![The announcements feed](docs/screenshots/announcements.png) | <img src="docs/screenshots/admin-editor-mobile.png" alt="The employee editor at phone width" width="260"> |

## Architecture

```mermaid
flowchart LR
  browser([Browser]) --> cf[CloudFront]
  cf -->|"the app"| s3[(S3)]
  cf -->|"/api/*"| apigw[API Gateway]
  apigw --> gql[GraphQL Lambda]
  apigw -->|"demo sign-in"| auth[Demo sign-in Lambda]
  auth --> cognito[Cognito]
  gql --> neon[(Neon Postgres)]
  sched[EventBridge Scheduler] -->|"03:00 Denver"| seed[Seed Lambda]
  seed --> neon
  seed -->|"demo users"| cognito
  migrate[Migrate Lambda] --> neon
  ssm[SSM Parameter Store] -.->|"pooled URL"| gql
  ssm -.->|"demo password"| auth
  ssm -.->|"pooled and direct URLs, demo password"| seed
  ssm -.->|"direct URL"| migrate
  gha[GitHub Actions] -->|"OIDC, cdk deploy"| aws[AWS account]
```

CloudFront serves the React app from a private S3 bucket and sends `/api/*` to an API Gateway HTTP API, so the browser only ever talks to one origin. API Gateway checks the Cognito token before a GraphQL request reaches its Lambda (Apollo Server), which reads Neon Postgres through Neon's pooled endpoint. A deploy runs the migrate Lambda before the new API goes live, and every night EventBridge Scheduler runs the seed Lambda to reset the demo data and the Cognito demo users; the two share a database lock, so a reset never overlaps a migration. Each function reads only the SSM parameters it needs, at runtime. Everything is defined in AWS CDK ([`app/infra`](app/infra)) and deployed by GitHub Actions, which signs in to AWS with OIDC instead of stored keys.

## Highlights

- **DataLoader** batches and caches lookups per request, so a page of employees with their managers and departments is a handful of queries, not hundreds: [`graphql/loaders.ts`](app/api/src/graphql/loaders.ts).
- **Keyset (cursor) pagination** for the directory, the admin list and the announcement feed, stable while rows are added: [`employees/cursor.ts`](app/api/src/employees/cursor.ts), [`announcements/cursor.ts`](app/api/src/announcements/cursor.ts).
- **Postgres advisory locks** keep the three-post pin limit and reporting-line changes race-free, and keep the nightly reset from overlapping a migration: [`announcements/posts.ts`](app/api/src/announcements/posts.ts), [`admin/org-lock.ts`](app/api/src/admin/org-lock.ts), [`db/run-lock.ts`](app/api/src/db/run-lock.ts).
- **zod validation with `fieldErrors`**: mutation inputs are parsed with zod, and a bad one comes back as a GraphQL error with one message per field, which the forms show under the right field: [`graphql/errors.ts`](app/api/src/graphql/errors.ts).
- **An exclusion constraint** in Postgres makes overlapping leave for the same person impossible, whatever the API does: [`migrations/0004_time_off.sql`](app/api/src/db/migrations/0004_time_off.sql).
- **A deterministic, relative seed**: the same fictional company every time, with leave and posts placed relative to today, so the demo always has something upcoming: [`db/seed/index.ts`](app/api/src/db/seed/index.ts).
- **Safe Markdown**: posts render with `react-markdown` (no raw HTML), and links are limited to `http`, `https`, `mailto` and in-app paths: [`MarkdownView.tsx`](app/web/src/components/ui/MarkdownView.tsx), [`safeMarkdownUrl.ts`](app/web/src/components/ui/safeMarkdownUrl.ts).
- **Accessibility tests**: screens run through axe in their tests, and the text and background colour pairs the design tokens use are checked for WCAG AA contrast: [`test/a11y.ts`](app/web/src/test/a11y.ts), [`styles/contrast.test.ts`](app/web/src/styles/contrast.test.ts).

## Running locally

You need Node 24 (see `.nvmrc`) and Docker Desktop running. From the repo root:

```powershell
npm install
Copy-Item .env.example .env
npm run db:up
npm run db:reset
npm run dev
```

Then open http://localhost:5173 and pick a demo person. [DEVELOPMENT.md](DEVELOPMENT.md) has the full command reference: tests, the database, deploying and the AWS setup.

The repo is an npm workspaces monorepo:

- `app/web`: React frontend (Vite, TypeScript, Apollo Client).
- `app/api`: GraphQL API (Apollo Server, Drizzle), run locally with Express and on AWS Lambda.
- `app/infra`: AWS CDK app that deploys everything.
- `design/`: tasking, decisions and mockups.

## Cost

It runs for **$0 a month**:

- **Database:** Neon's free plan, outside AWS. If it ever hits a limit, Neon suspends it rather than billing.
- **No VPC:** the Lambdas reach Neon over the internet with TLS, so there are no NAT gateways, which are the usual hidden cost.
- **Pay-per-use AWS services, all inside the free tier:** CloudFront, S3, API Gateway, Lambda, Cognito (Lite plan), EventBridge Scheduler, and CloudWatch logs kept for two weeks.
- **Secrets** are SSM Parameter Store standard parameters, which are free.
- A **$5 AWS budget** emails an alert at the first sign of real spend.

## Security notes

- **Tokens in `localStorage`.** The web app keeps the sign-in token in `localStorage`, so it survives refreshes and works across tabs. Script injected into the page (XSS) could read it, which is why real apps often prefer HTTP-only cookies. Here the tokens only ever belong to the shared demo accounts, last 8 hours, and the strict Content-Security-Policy allows no third-party or inline scripts, so the simpler approach is an accepted trade-off.
- **No secrets in the repo.** Database URLs and the demo password live in AWS SSM Parameter Store; Lambdas get only the parameter names and read the values at runtime.
