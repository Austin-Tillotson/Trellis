import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { departments } from './departments';
import { employeeRole } from './enums';

export const employees = pgTable(
  'employees',
  {
    id: id(),
    authUsername: text('auth_username').unique(), // Cognito username; null = no login (most employees)
    email: text('email').notNull().unique(),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    preferredName: text('preferred_name'),
    pronouns: text('pronouns'),
    jobTitle: text('job_title').notNull(),
    role: employeeRole('role').notNull().default('EMPLOYEE'),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id),
    // Self-reference: AnyPgColumn breaks the circular type. Null only for the CEO.
    managerId: uuid('manager_id').references((): AnyPgColumn => employees.id),
    location: text('location').notNull(), // 'Denver', 'Remote · Austin'
    phone: text('phone'),
    bio: text('bio'),
    avatarColor: text('avatar_color').notNull(), // background for the initials avatar
    hireDate: date('hire_date').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    // When they were deactivated (Admin, 2.5); null while active. Set and cleared with is_active.
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index('employees_manager_id_idx').on(table.managerId),
    index('employees_department_id_idx').on(table.departmentId),
    // Directory sort order and keyset pagination: (last_name, first_name, id).
    index('employees_directory_sort_idx').on(table.lastName, table.firstName, table.id),
    // Nobody manages themselves: a one-person loop in the reporting line. Longer loops
    // (A -> B -> A) need a query to detect and are blocked by Admin (2.5).
    check(
      'employees_not_own_manager',
      sql`${table.managerId} IS NULL OR ${table.managerId} <> ${table.id}`,
    ),
    // Active employees have no deactivation time; deactivated ones always have one.
    check('employees_deactivated_check', sql`${table.isActive} = (${table.deactivatedAt} IS NULL)`),
    // At most one active employee has no manager: the head of the company. Everyone else in the
    // org chart's single tree reports to someone. Former employees may have no manager.
    uniqueIndex('employees_one_top_idx')
      .on(sql`(true)`)
      .where(sql`${table.managerId} IS NULL AND ${table.isActive}`),
  ],
);

export type EmployeeRow = typeof employees.$inferSelect;
