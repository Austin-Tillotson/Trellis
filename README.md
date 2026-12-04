# Trellis

An employee portal (directory, org chart, time-off requests and announcements) built to showcase **React, GraphQL, Node.js and AWS**.

- `app/web`: React frontend (Vite + TypeScript).
- `app/api`, `app/infra`: GraphQL API and AWS CDK app (in progress).
- `design/`: tasking, decisions and mockups.

The repo is an npm workspaces monorepo (Node 24, see `.nvmrc`). From the repo root: `npm install`, then `npm run dev`. Other root scripts: `lint`, `typecheck`, `test`, `build`, `format`. See [DEVELOPMENT.md](DEVELOPMENT.md) for the full command reference.
