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
- **Docker Desktop**, for the local Postgres database (used from step 1.3 onward).

### Install

```powershell
npm install
```

This installs every workspace into one root `node_modules`, using the single root `package-lock.json`. Don't run `npm install` inside a workspace folder. To add a package to one workspace, run this from the root:

```powershell
npm install <package> -w app/web
```

Use `-D` for a dev dependency.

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

Tests sit next to the code they test, named `*.test.ts` or `*.test.tsx`. Web tests run in a simulated browser (jsdom) with Testing Library. Their shared setup is in `app/web/src/test/setup.ts`. API tests run in Node.

## 3. Running the site

### Everything at once

```powershell
npm run dev
```

This starts the web app and the API together, with prefixed `[web]` and `[api]` output. Stop both with `Ctrl+C`.

| Service | URL                   | Notes                                                             |
| ------- | --------------------- | ----------------------------------------------------------------- |
| Web     | http://localhost:5173 | Vite dev server with hot reload                                   |
| API     | http://localhost:4000 | Added in step 1.2. Until then it exits at once, which is expected |

### One piece at a time

Start just the web app:

```powershell
npm run dev -w app/web
```

### Preview the production build

Build the web app and serve the built files locally, to check what will be deployed:

```powershell
npm run build -w app/web
```

```powershell
npm run preview -w app/web
```

The preview opens at http://localhost:4173.

## Coming in later steps

This guide is updated as each Phase 1 step lands. Still to come:

- **1.2:** the API dev server on port 4000 (`npm run dev -w app/api`) and a health check at `/api/health`.
- **1.3:** local Postgres (`npm run db:up` / `db:down`), migrations (`db:generate`, `db:migrate`) and a `.env` file copied from `.env.example`.
- **1.4:** demo data (`npm run db:seed`, `npm run db:reset`).
- **1.5:** GraphQL Codegen for the web app, and the Vite `/api` proxy.
- **1.9:** `AUTH_MODE=local` (default, works offline) or `AUTH_MODE=cognito` for sign-in.
