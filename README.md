# Trellis

An employee portal (directory, org chart, time-off requests and announcements) built to showcase **React, GraphQL, Node.js and AWS**.

**Live site:** https://d39rniaoswjppa.cloudfront.net (work in progress: pick a demo person on the login page; for now the home page lists a few employees from the database).

It runs on AWS for $0/month: CloudFront and S3 serve the React app, API Gateway and Lambda run the GraphQL API, and the data lives in Neon serverless Postgres.

There's no sign-up and no password: the login page signs you in as one of three shared demo accounts (an employee, a manager and an admin), through Amazon Cognito.

- `app/web`: React frontend (Vite + TypeScript).
- `app/api`: GraphQL API (Node + Apollo Server), run locally with Express and on AWS Lambda.
- `app/infra`: AWS CDK app that deploys everything.
- `design/`: tasking, decisions and mockups.

The repo is an npm workspaces monorepo (Node 24, see `.nvmrc`). From the repo root: `npm install`, then `npm run dev`. Other root scripts: `lint`, `typecheck`, `test`, `build`, `format`. See [DEVELOPMENT.md](DEVELOPMENT.md) for the full command reference.

## Security notes

- **Tokens in `localStorage`.** The web app keeps the sign-in token in `localStorage`, so it survives refreshes and works across tabs. Script injected into the page (XSS) could read it, which is why real apps often prefer HTTP-only cookies. Here the tokens only ever belong to the shared demo accounts, last 8 hours, and the strict Content-Security-Policy allows no third-party or inline scripts, so the simpler approach is an accepted trade-off.
- **No secrets in the repo.** Database URLs and the demo password live in AWS SSM Parameter Store; Lambdas get only the parameter names and read the values at runtime.
