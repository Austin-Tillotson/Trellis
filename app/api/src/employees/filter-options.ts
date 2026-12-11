// The choices for the directory filters, each with how many active employees it would match.
import { asc, count, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  departments,
  employeeSkills,
  employees,
  skills,
  type DepartmentRow,
  type SkillRow,
} from '../db/schema';

export type FilterOptions = {
  departments: { department: DepartmentRow; count: number }[];
  locations: { name: string; count: number }[];
  skills: { skill: SkillRow; count: number }[];
};

/**
 * Departments, locations and skills that at least one active employee has, sorted by name, with
 * counts of active employees. Inactive employees aren't counted, so a skill only they had is left
 * out. Three small grouped queries, run in parallel.
 *
 * @param db - The database.
 */
export async function getFilterOptions(db: Db): Promise<FilterOptions> {
  const isActive = eq(employees.isActive, true);

  const [departmentRows, locationRows, skillRows] = await Promise.all([
    db
      .select({ department: departments, count: count() })
      .from(employees)
      .innerJoin(departments, eq(departments.id, employees.departmentId))
      .where(isActive)
      .groupBy(departments.id)
      .orderBy(asc(departments.name)),
    db
      .select({ name: employees.location, count: count() })
      .from(employees)
      .where(isActive)
      .groupBy(employees.location)
      .orderBy(asc(employees.location)),
    db
      .select({ skill: skills, count: count() })
      .from(employeeSkills)
      .innerJoin(skills, eq(skills.id, employeeSkills.skillId))
      .innerJoin(employees, eq(employees.id, employeeSkills.employeeId))
      .where(isActive)
      .groupBy(skills.id)
      .orderBy(asc(skills.name)),
  ]);

  return { departments: departmentRows, locations: locationRows, skills: skillRows };
}
