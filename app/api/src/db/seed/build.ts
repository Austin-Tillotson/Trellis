// Turns the hand-written seed data into database rows. Pure functions, no database access,
// so the data can be checked by fast unit tests.
import { createHash } from 'node:crypto';
import { MAX_SKILLS_PER_EMPLOYEE, skillNameError } from '../../employees/skill-rules';
import type { departments, employeeSkills, employees, skills } from '../schema';
import type { SeedDepartment } from './data/departments';
import type { SeedEmployee } from './data/employees';

type DepartmentInsert = typeof departments.$inferInsert;
type EmployeeInsert = typeof employees.$inferInsert;
type SkillInsert = typeof skills.$inferInsert;
type EmployeeSkillInsert = typeof employeeSkills.$inferInsert;

/**
 * Derives a stable UUID from a name, in the UUID v5 format (SHA-1 based).
 *
 * The same `kind` and `key` always give the same ID, so every re-seed (including Phase 3's nightly
 * reset) recreates Jordan Reyes with the same `id`. Links such as a future `/people/:id` keep
 * working across resets.
 *
 * @param kind - The table, e.g. `'employee'`, so different tables never share an ID.
 * @param key - The record's key within that table.
 */
export function seedId(kind: string, key: string): string {
  const bytes = createHash('sha1').update(`trellis:${kind}:${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Builds a work email from the name people go by: `Théodore "Theo" Laurent` becomes
 * `theo.laurent@trellis.dev`. Accents are dropped and anything but letters removed (`O'Connor`
 * becomes `oconnor`).
 */
export function emailFor(
  employee: Pick<SeedEmployee, 'firstName' | 'lastName' | 'preferredName'>,
): string {
  const clean = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z]/g, '');
  return `${clean(employee.preferredName ?? employee.firstName)}.${clean(employee.lastName)}@trellis.dev`;
}

/**
 * Orders employees so every manager comes before their reports (top-down), checking the data on
 * the way.
 *
 * @throws Error on a duplicate key, a manager key that doesn't exist, a reporting cycle, or
 *   anything other than exactly one person without a manager (the CEO).
 */
export function orderTopDown(list: readonly SeedEmployee[]): SeedEmployee[] {
  const byKey = new Map<string, SeedEmployee>();
  for (const employee of list) {
    if (byKey.has(employee.key)) throw new Error(`Duplicate employee key "${employee.key}"`);
    byKey.set(employee.key, employee);
  }
  for (const employee of list) {
    if (employee.manager !== null && !byKey.has(employee.manager)) {
      throw new Error(`"${employee.key}" has unknown manager "${employee.manager}"`);
    }
  }
  const roots = list.filter((employee) => employee.manager === null);
  if (roots.length !== 1) {
    throw new Error(`Expected exactly one employee without a manager, found ${roots.length}`);
  }

  // Breadth-first from the CEO: each level is added after the one above it.
  const ordered: SeedEmployee[] = [];
  let level = roots;
  while (level.length > 0) {
    ordered.push(...level);
    const keys = new Set(level.map((employee) => employee.key));
    level = list.filter((employee) => employee.manager !== null && keys.has(employee.manager));
  }
  if (ordered.length !== list.length) {
    // Anyone not reached from the CEO is in a loop of managers.
    const reached = new Set(ordered.map((employee) => employee.key));
    const stuck = list
      .filter((employee) => !reached.has(employee.key))
      .map((employee) => employee.key);
    throw new Error(`Reporting cycle involving: ${stuck.join(', ')}`);
  }
  return ordered;
}

/** Department rows with stable IDs. */
export function buildDepartmentRows(list: readonly SeedDepartment[]): DepartmentInsert[] {
  return list.map((d) => ({ id: seedId('department', d.slug), ...d }));
}

/**
 * Employee rows, top-down, with stable IDs, emails, phone numbers and roles filled in.
 *
 * - **Role:** the entry's `role` if set (e.g. the admin), otherwise `MANAGER` for anyone with
 *   direct reports and `EMPLOYEE` for everyone else.
 * - **Phone:** the entry's `phone` if set (people from the mockups), otherwise a made-up number in
 *   the 555-01xx range, which is reserved for fiction.
 */
export function buildEmployeeRows(list: readonly SeedEmployee[]): EmployeeInsert[] {
  const managerKeys = new Set(list.map((employee) => employee.manager));
  return orderTopDown(list).map((employee, index) => ({
    id: seedId('employee', employee.key),
    authUsername: employee.authUsername ?? null,
    email: emailFor(employee),
    firstName: employee.firstName,
    lastName: employee.lastName,
    preferredName: employee.preferredName ?? null,
    pronouns: employee.pronouns,
    jobTitle: employee.jobTitle,
    role: employee.role ?? (managerKeys.has(employee.key) ? 'MANAGER' : 'EMPLOYEE'),
    departmentId: seedId('department', employee.department),
    managerId: employee.manager === null ? null : seedId('employee', employee.manager),
    location: employee.location,
    phone: employee.phone ?? `(555) 014-${String(1000 + index * 37).padStart(4, '0')}`,
    bio: employee.bio,
    avatarColor: employee.avatarColor,
    hireDate: employee.hireDate,
  }));
}

/**
 * Skill rows with stable IDs, keyed by name.
 *
 * @throws Error on a name that breaks the skill rules ({@link skillNameError}: blank, padded or too
 *   long), or two names that differ only in case. The database rejects most of these too; this
 *   says which name, before any SQL runs.
 */
export function buildSkillRows(names: readonly string[]): SkillInsert[] {
  const seen = new Set<string>();
  return names.map((name) => {
    const error = skillNameError(name);
    if (error) throw new Error(`Invalid skill name "${name}": ${error}`);
    const lower = name.toLowerCase();
    if (seen.has(lower)) throw new Error(`Duplicate skill "${name}"`);
    seen.add(lower);
    return { id: seedId('skill', name), name };
  });
}

/**
 * One `employee_skills` row per skill each employee lists, with `position` from the list order.
 *
 * @param list - The employees, each with their skills by name.
 * @param catalogue - Every skill name that exists (the names given to {@link buildSkillRows}).
 * @throws Error if an employee lists a skill that isn't in the catalogue, lists the same skill twice
 *   (ignoring case), or has more than {@link MAX_SKILLS_PER_EMPLOYEE} skills.
 */
export function buildEmployeeSkillRows(
  list: readonly { key: string; skills: readonly string[] }[],
  catalogue: readonly string[],
): EmployeeSkillInsert[] {
  const known = new Set(catalogue);
  return list.flatMap((employee) => {
    if (employee.skills.length > MAX_SKILLS_PER_EMPLOYEE) {
      throw new Error(
        `"${employee.key}" has ${employee.skills.length} skills; the limit is ${MAX_SKILLS_PER_EMPLOYEE}`,
      );
    }
    const seen = new Set<string>();
    return employee.skills.map((name, position) => {
      if (!known.has(name)) throw new Error(`"${employee.key}" has unknown skill "${name}"`);
      if (seen.has(name.toLowerCase())) {
        throw new Error(`"${employee.key}" lists skill "${name}" twice`);
      }
      seen.add(name.toLowerCase());
      return {
        employeeId: seedId('employee', employee.key),
        skillId: seedId('skill', name),
        position,
      };
    });
  });
}
