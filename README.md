# Trellis

An employee portal (directory, org chart, time-off requests and announcements) built to showcase **React, GraphQL, Node.js and AWS**.

**Live site:** https://d39rniaoswjppa.cloudfront.net (work in progress: for now it lists a few employees from the database).

It runs on AWS for $0/month: CloudFront and S3 serve the React app, API Gateway and Lambda run the GraphQL API, and the data lives in Neon serverless Postgres.

- `app/web`: React frontend (Vite + TypeScript).
- `app/api`: GraphQL API (Node + Apollo Server), run locally with Express and on AWS Lambda.
- `app/infra`: AWS CDK app that deploys everything.
- `design/`: tasking, decisions and mockups.

The repo is an npm workspaces monorepo (Node 24, see `.nvmrc`). From the repo root: `npm install`, then `npm run dev`. Other root scripts: `lint`, `typecheck`, `test`, `build`, `format`. See [DEVELOPMENT.md](DEVELOPMENT.md) for the full command reference.
