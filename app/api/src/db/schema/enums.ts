import { pgEnum } from 'drizzle-orm/pg-core';

/** What an employee may do in Trellis. The single source of truth for roles (not Cognito). */
export const employeeRole = pgEnum('employee_role', ['EMPLOYEE', 'MANAGER', 'ADMIN']);
