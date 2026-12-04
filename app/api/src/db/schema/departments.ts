import { pgTable, text } from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';

export const departments = pgTable('departments', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(), // 'engineering'
  color: text('color').notNull(), // token name or hex, used for department dots and bars
  ...timestamps,
});

export type DepartmentRow = typeof departments.$inferSelect;
