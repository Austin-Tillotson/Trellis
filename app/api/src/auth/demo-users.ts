// The three demo accounts. Their usernames match `employees.auth_username` in the seed data,
// which is the only link between a Cognito user and an employee row.
import { z } from 'zod';
import { employeeRole } from '../db/schema/enums';
import type { Role } from '../generated/resolvers-types';

/** A role as the database lists it (`employeeRole`, the single source of truth for roles). */
type EmployeeRole = (typeof employeeRole.enumValues)[number];

/** The roles a visitor can pick on the login page: every role in the database enum. */
export const demoRoleSchema = z.enum(employeeRole.enumValues);

/**
 * Cognito (and local-mode) username for each demo role.
 *
 * Typed against both role lists, so a role added to the database enum or the GraphQL `Role` enum
 * fails the typecheck here until it has a demo account (and the two enums can't drift apart).
 */
export const DEMO_USERNAMES: Readonly<Record<Role, string>> = {
  EMPLOYEE: 'demo-employee',
  MANAGER: 'demo-manager',
  ADMIN: 'demo-admin',
} satisfies Record<EmployeeRole, string>;
