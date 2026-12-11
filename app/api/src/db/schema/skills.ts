import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { employees } from './employees';

/**
 * The shared skill catalogue. Names are unique case-insensitively ("graphql" and "GraphQL" are the
 * same skill); the catalogue keeps the first spelling used.
 */
export const skills = pgTable(
  'skills',
  {
    id: id(),
    name: text('name').notNull(), // display spelling, 'GraphQL'
    ...timestamps,
  },
  (table) => [
    uniqueIndex('skills_name_lower_idx').on(sql`lower(${table.name})`),
    // Backstop for input validation: a blank or space-padded name would slip past the lower()
    // index as a near-duplicate (' GraphQL' vs 'GraphQL').
    check(
      'skills_name_trimmed_check',
      sql`${table.name} = btrim(${table.name}) AND ${table.name} <> ''`,
    ),
  ],
);

/** Which employee has which skill, in the order the employee chose. */
export const employeeSkills = pgTable(
  'employee_skills',
  {
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(), // 0-based display order
  },
  (table) => [
    primaryKey({ columns: [table.employeeId, table.skillId] }),
    index('employee_skills_skill_id_idx').on(table.skillId),
    check('employee_skills_position_check', sql`${table.position} >= 0`),
  ],
);

export type SkillRow = typeof skills.$inferSelect;
export type EmployeeSkillRow = typeof employeeSkills.$inferSelect;
