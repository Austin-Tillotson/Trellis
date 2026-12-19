import { sql } from 'drizzle-orm';
import { type DemoUserSync, prepareDemoUsers } from '../../auth/ensure-demo-users';
import { today as companyToday } from '../../time-off/company-date';
import type { Db } from '../client';
import {
  announcementReads,
  announcements,
  departments,
  employeeSkills,
  employees,
  holidays,
  leaveAllowances,
  leaveRequests,
  skills,
} from '../schema';
import {
  buildAllowanceRows,
  buildAnnouncementReadRows,
  buildAnnouncementRows,
  buildDepartmentRows,
  buildEmployeeRows,
  buildEmployeeSkillRows,
  buildHolidayRows,
  buildLeaveRequestRows,
  buildSkillRows,
  seedYears,
} from './build';
import { seedAnnouncements } from './data/announcements';
import { seedDepartments } from './data/departments';
import { seedEmployees } from './data/employees';
import { seedHolidayRules } from './data/holidays';
import { seedSkills } from './data/skills';
import { seedLeaveStories } from './data/time-off';

export type SeedSummary = {
  departments: number;
  employees: number;
  skills: number;
  /** One per employee, leave type and year (last, this and next). */
  allowances: number;
  holidays: number;
  leaveRequests: number;
  /** Published posts and drafts together. */
  announcements: number;
  /** Who has opened which post (authors' own posts need none). */
  announcementReads: number;
  /** Whether the Cognito demo users were created/reset, or skipped (`AUTH_MODE=local`). */
  demoUsers: 'synced' | 'skipped';
};

/** The one-line log message for a finished seed, used by `npm run db:seed` and the seed Lambda. */
export function formatSeedSummary(summary: SeedSummary): string {
  return (
    `Seeded ${summary.departments} departments, ${summary.employees} employees, ` +
    `${summary.skills} skills, ${summary.allowances} leave allowances, ${summary.holidays} ` +
    `holidays, ${summary.leaveRequests} leave requests, ${summary.announcements} announcements ` +
    `and ${summary.announcementReads} announcement reads; demo users ${summary.demoUsers}.`
  );
}

export type SeedOptions = {
  /**
   * The company date to seed for: leave stories and announcements are placed relative to it, and
   * allowances and holidays cover the year before it, its year and the next. Defaults to today in Denver; tests
   * pass a fixed date.
   */
  today?: string;
  /**
   * Checks the Cognito setup and returns the user update, or `null` to skip it. Defaults to
   * {@link prepareDemoUsers}, which skips it in `AUTH_MODE=local`; tests pass a stand-in.
   */
  prepare?: () => Promise<DemoUserSync | null>;
};

/**
 * Wipes the demo data and loads it again from `data/`, all in one transaction, then updates the
 * Cognito demo users.
 *
 * If the database part fails, the transaction rolls back and the database keeps its previous data.
 * Running it again on the same day gives the same result, including the same IDs. Used by
 * `npm run db:seed`, by the seed Lambda and (Phase 3) the nightly reset.
 *
 * The Cognito setup (pool ID, demo password) is checked before any SQL runs, so a configuration
 * problem leaves the database untouched. The Cognito update itself runs after the transaction
 * commits, so the two aren't atomic: if it fails, the seed fails, and running it again fixes both.
 *
 * Order matters: departments first, then employees top-down, so every `manager_id` points at a
 * row that already exists, then skills, then who has which skill, then time off (allowances,
 * holidays and requests, whose employees and approvers then exist), then announcements and who
 * has read them.
 *
 * The leave requests and announcements depend on the date: the same `today` always gives the same
 * data, and each day's run gives a fresh picture (people out this week, requests waiting on
 * Jordan, a few posts from the last day or so).
 *
 * @param db - The database to seed.
 * @param options - The date to seed for and the Cognito step; see {@link SeedOptions}.
 * @returns How many rows of each kind were inserted, and what happened to the demo users.
 */
export async function seed(
  db: Db,
  { today = companyToday(), prepare = prepareDemoUsers }: SeedOptions = {},
): Promise<SeedSummary> {
  // Build (and validate) everything, and check the Cognito setup, before touching the database.
  const departmentRows = buildDepartmentRows(seedDepartments);
  const employeeRows = buildEmployeeRows(seedEmployees, today);
  const skillRows = buildSkillRows(seedSkills);
  const employeeSkillRows = buildEmployeeSkillRows(seedEmployees, seedSkills);
  const years = seedYears(today);
  const allowanceRows = buildAllowanceRows(seedEmployees, years);
  const holidayRows = buildHolidayRows(seedHolidayRules, years);
  const leaveRequestRows = buildLeaveRequestRows(seedLeaveStories, seedEmployees, {
    today,
    holidayDates: new Set(holidayRows.map((row) => row.date)),
    allowances: allowanceRows,
  });
  const announcementRows = buildAnnouncementRows(seedAnnouncements, employeeRows, today);
  const announcementReadRows = buildAnnouncementReadRows(seedAnnouncements, announcementRows, {
    today,
    employees: seedEmployees,
  });
  const syncDemoUsers = await prepare();

  await db.transaction(async (tx) => {
    // CASCADE also empties tables that reference these, such as employee_skills. The time off
    // and announcement tables are named anyway: holidays reference nothing, and naming the others
    // says they reset.
    await tx.execute(
      sql`truncate table ${employees}, ${departments}, ${skills}, ${leaveAllowances}, ${leaveRequests}, ${holidays}, ${announcements}, ${announcementReads} cascade`,
    );
    await tx.insert(departments).values(departmentRows);
    await tx.insert(employees).values(employeeRows);
    await tx.insert(skills).values(skillRows);
    await tx.insert(employeeSkills).values(employeeSkillRows);
    await tx.insert(leaveAllowances).values(allowanceRows);
    await tx.insert(holidays).values(holidayRows);
    await tx.insert(leaveRequests).values(leaveRequestRows);
    await tx.insert(announcements).values(announcementRows);
    await tx.insert(announcementReads).values(announcementReadRows);
  });

  await syncDemoUsers?.();

  return {
    departments: departmentRows.length,
    employees: employeeRows.length,
    skills: skillRows.length,
    allowances: allowanceRows.length,
    holidays: holidayRows.length,
    leaveRequests: leaveRequestRows.length,
    announcements: announcementRows.length,
    announcementReads: announcementReadRows.length,
    demoUsers: syncDemoUsers ? 'synced' : 'skipped',
  };
}
