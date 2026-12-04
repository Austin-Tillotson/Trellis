// Shared health check, used by both the REST route (GET /api/health) and the GraphQL `health` query.
import { config } from './config';

export type HealthStatus = {
  status: 'ok';
  version: string;
};

export function getHealth(): HealthStatus {
  return { status: 'ok', version: config.APP_VERSION };
}
