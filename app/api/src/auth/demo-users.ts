// The three demo accounts. Their usernames match `employees.auth_username` in the seed data,
// which is the only link between a Cognito user and an employee row.
import { z } from 'zod';

/** The roles a visitor can pick on the login page. */
export const demoRoleSchema = z.enum(['EMPLOYEE', 'MANAGER', 'ADMIN']);

export type DemoRole = z.infer<typeof demoRoleSchema>;

/** Cognito (and local-mode) username for each demo role. */
export const DEMO_USERNAMES: Readonly<Record<DemoRole, string>> = {
  EMPLOYEE: 'demo-employee',
  MANAGER: 'demo-manager',
  ADMIN: 'demo-admin',
};
