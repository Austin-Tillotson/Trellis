// Turns the hand-written seed data into database rows. Pure functions, no database access,
// so the data can be checked by fast unit tests.
import { createHash } from 'node:crypto';
import { MAX_SKILLS_PER_EMPLOYEE, skillNameError } from '../../employees/skill-rules';
import {
  addDays,
  atCompanyTime,
  dayOfWeek,
  isoDate,
  isWeekend,
  yearOf,
} from '../../time-off/company-date';
import { allowanceRowsFor } from '../../time-off/allowances';
import { addWorkingDays, countHalfDays } from '../../time-off/working-days';
import {
  MAX_ANNOUNCEMENT_BODY_LENGTH,
  MAX_ANNOUNCEMENT_TITLE_LENGTH,
  MAX_PINNED_ANNOUNCEMENTS,
  type announcementReads,
  type announcements,
  type departments,
  type employeeSkills,
  type employees,
  type holidays,
  type leaveAllowances,
  type leaveRequests,
  type skills,
} from '../schema';
import {
  DEMO_UNREAD,
  READ_EVERYTHING_AFTER_DAYS,
  type SeedAgo,
  type SeedAnnouncement,
} from './data/announcements';
import type { SeedDepartment } from './data/departments';
import type { SeedEmployee } from './data/employees';
import type { HolidayRule } from './data/holidays';
import type { SeedLeaveStory } from './data/time-off';

type DepartmentInsert = typeof departments.$inferInsert;
type EmployeeInsert = typeof employees.$inferInsert;
type SkillInsert = typeof skills.$inferInsert;
type EmployeeSkillInsert = typeof employeeSkills.$inferInsert;
type HolidayInsert = typeof holidays.$inferInsert;
type AllowanceInsert = typeof leaveAllowances.$inferInsert;
type LeaveRequestInsert = typeof leaveRequests.$inferInsert;
type AnnouncementInsert = typeof announcements.$inferInsert;
type AnnouncementReadInsert = typeof announcementReads.$inferInsert;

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

/** The Denver time of day former employees were deactivated. */
const DEACTIVATED_AT = { hour: 17, minute: 0 } as const;

/**
 * When a former employee was deactivated: {@link DEACTIVATED_AT} on the day
 * `deactivatedDaysAgo` before `today`. `null` for someone still active.
 *
 * @throws Error if `deactivatedDaysAgo` isn't a whole number of at least 1.
 */
export function deactivatedAtFor(
  employee: Pick<SeedEmployee, 'key' | 'deactivatedDaysAgo'>,
  today: string,
): Date | null {
  const days = employee.deactivatedDaysAgo;
  if (days === undefined) return null;
  if (!Number.isInteger(days) || days < 1) {
    throw new Error(`"${employee.key}": deactivatedDaysAgo must be a whole number of at least 1`);
  }
  return atCompanyTime(addDays(today, -days), DEACTIVATED_AT.hour, DEACTIVATED_AT.minute);
}

/**
 * Employee rows, top-down, with stable IDs, emails, phone numbers, roles and status filled in.
 * Active employees come first and former ones last, so adding a former employee never changes
 * anyone else's made-up phone number.
 *
 * - **Role:** the entry's `role` if set (e.g. the admin), otherwise `MANAGER` for anyone with
 *   direct reports and `EMPLOYEE` for everyone else.
 * - **Phone:** the entry's `phone` if set (people from the mockups), otherwise a made-up number in
 *   the 555-01xx range, which is reserved for fiction.
 * - **Status:** former employees (`deactivatedDaysAgo`) are inactive, deactivated at
 *   {@link deactivatedAtFor}.
 *
 * @param list - The seed employees.
 * @param today - The company date the seed runs on, for the deactivation times.
 * @throws Error on anything {@link orderTopDown} rejects, a former employee without a manager, or
 *   anyone reporting to a former employee.
 */
export function buildEmployeeRows(list: readonly SeedEmployee[], today: string): EmployeeInsert[] {
  const managerKeys = new Set(list.map((employee) => employee.manager));
  const former = new Set(
    list.filter((employee) => employee.deactivatedDaysAgo !== undefined).map((e) => e.key),
  );
  for (const employee of list) {
    if (former.has(employee.key) && employee.manager === null) {
      throw new Error(`Former employee "${employee.key}" needs a manager`);
    }
    if (employee.manager !== null && former.has(employee.manager)) {
      throw new Error(`"${employee.key}" reports to former employee "${employee.manager}"`);
    }
  }
  // Nobody reports to a former employee, so moving them to the end keeps the order top-down.
  const ordered = orderTopDown(list);
  const active = ordered.filter((employee) => !former.has(employee.key));
  const inactive = ordered.filter((employee) => former.has(employee.key));
  return [...active, ...inactive].map((employee, index) => ({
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
    isActive: !former.has(employee.key),
    deactivatedAt: deactivatedAtFor(employee, today),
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

/** The years the time off seed covers around `today`: last year, this year and next. */
export function seedYears(today: string): number[] {
  const year = yearOf(today);
  return [year - 1, year, year + 1];
}

/** The date a holiday rule gives in `year`, before moving it off a weekend. */
export function holidayDate(rule: HolidayRule, year: number): string {
  if (rule.kind === 'fixed') return isoDate(year, rule.month, rule.day);
  if (rule.n > 0) {
    const first = isoDate(year, rule.month, 1);
    const toWeekday = (rule.weekday - dayOfWeek(first) + 7) % 7;
    return addDays(first, toWeekday + (rule.n - 1) * 7 + (rule.plusDays ?? 0));
  }
  // The last such weekday: count back from the month's last day.
  const last = isoDate(year, rule.month + 1, 0);
  const back = (dayOfWeek(last) - rule.weekday + 7) % 7;
  return addDays(last, -back + (rule.plusDays ?? 0));
}

/** The weekday before `iso`. */
function previousWeekday(iso: string): string {
  let date = addDays(iso, -1);
  while (isWeekend(date)) date = addDays(date, -1);
  return date;
}

/**
 * Holiday rows for `years`, sorted by date, with stable IDs (`seedId('holiday', '2027:christmas-day')`).
 *
 * - A fixed date on a weekend is observed on the nearest weekday: Saturday → Friday, Sunday →
 *   Monday. Rules by weekday always fall on a weekday already.
 * - When an observed date is already another holiday's, the earlier holiday moves back one more
 *   weekday: Christmas Day 2027 (Sat) is observed Fri Dec 24, so Christmas Eve moves to Thu Dec 23.
 *   Holidays are placed latest first, so a later holiday always keeps its observed day.
 * - Each holiday belongs to the year it's generated for but is stored on its observed date, even
 *   when that's in the year before (New Year's Day 2028 on Fri Dec 31, 2027).
 *
 * @throws Error if two rules share a key (the dates are unique by construction).
 */
export function buildHolidayRows(
  rules: readonly HolidayRule[],
  years: readonly number[],
): HolidayInsert[] {
  const keys = new Set<string>();
  for (const rule of rules) {
    if (keys.has(rule.key)) throw new Error(`Duplicate holiday key "${rule.key}"`);
    keys.add(rule.key);
  }

  const nominal = years.flatMap((year) =>
    rules.map((rule) => ({ rule, year, date: holidayDate(rule, year) })),
  );
  const taken = new Set<string>();
  const rows: HolidayInsert[] = [];
  // Latest first, so the earlier of two colliding holidays is the one that moves.
  for (const { rule, year, date } of nominal.toSorted((a, b) => b.date.localeCompare(a.date))) {
    let observed = date;
    if (rule.kind === 'fixed' && isWeekend(date)) {
      observed = addDays(date, dayOfWeek(date) === 6 ? -1 : 1);
    }
    while (taken.has(observed)) observed = previousWeekday(observed);
    taken.add(observed);
    rows.push({ id: seedId('holiday', `${year}:${rule.key}`), date: observed, name: rule.name });
  }
  return rows.toSorted((a, b) => a.date.localeCompare(b.date));
}

/**
 * One allowance row per employee, leave type and year, from {@link allowanceRowsFor} (the same
 * defaults Admin gives new employees), with stable IDs.
 */
export function buildAllowanceRows(
  list: readonly Pick<SeedEmployee, 'key'>[],
  years: readonly number[],
): AllowanceInsert[] {
  return list.flatMap((employee) =>
    allowanceRowsFor(seedId('employee', employee.key), years).map((row) => ({
      id: seedId('leave-allowance', `${employee.key}:${row.leaveType}:${row.year}`),
      ...row,
    })),
  );
}

/** When a story's request was submitted, and decided or cancelled, as Denver times. */
const SUBMITTED_AT = { hour: 9, minute: 30 };
const CLOSED_AT = { hour: 14, minute: 0 };

/** What the leave builder needs to place and check the stories. */
export type LeaveSeedContext = {
  /** The company date the seed runs on. */
  today: string;
  /** Holiday dates (ISO), for counting working days. */
  holidayDates: ReadonlySet<string>;
  /** Every allowance, for the balance check. */
  allowances: readonly AllowanceInsert[];
};

/**
 * Leave request rows from the stories, placed relative to `today`, with stable IDs
 * (`seedId('leave-request', key)`) and `half_days` from {@link countHalfDays}.
 *
 * - **Dates:** `start` and `length` count working days from day 0 (today, or the next working
 *   day), so no request starts or ends on a weekend or holiday.
 * - **Approver:** the employee's manager. The CEO has none, so their requests are approved
 *   automatically, by themselves, when submitted.
 * - **Times:** submitted at 09:30 and decided or cancelled at 14:00 Denver time, on working days
 *   counted from day 0, so the same `today` always gives the same rows.
 *
 * @throws Error naming the story on: an unknown or duplicate key or employee, a length below 1,
 *   a start before the employee's hire date, a former employee's request that is pending or doesn't
 *   end before the day they left, a submit, decision or cancellation that isn't in the
 *   past (or comes before the submit), a decision or note on a request that wasn't decided, a
 *   CEO request that isn't approved, overlapping pending or approved requests for one person, or
 *   pending and approved days beyond an allowance (or with no allowance at all).
 */
export function buildLeaveRequestRows(
  stories: readonly SeedLeaveStory[],
  list: readonly Pick<SeedEmployee, 'key' | 'manager' | 'hireDate' | 'deactivatedDaysAgo'>[],
  { today, holidayDates, allowances }: LeaveSeedContext,
): LeaveRequestInsert[] {
  const people = new Map(list.map((employee) => [employee.key, employee]));
  const day = (offset: number) => addWorkingDays(today, offset, holidayDates);
  const keys = new Set<string>();

  const rows = stories.map((story): LeaveRequestInsert => {
    const fail = (problem: string) => new Error(`Leave story "${story.key}": ${problem}`);
    if (keys.has(story.key)) throw fail('duplicate key');
    keys.add(story.key);
    const person = people.get(story.employee);
    if (!person) throw fail(`unknown employee "${story.employee}"`);
    if (story.length < 1) throw fail('length must be at least 1');

    const range = {
      startDate: day(story.start),
      endDate: day(story.start + story.length - 1),
      startsMidday: story.startsMidday ?? false,
      endsMidday: story.endsMidday ?? false,
    };
    const { halfDays } = countHalfDays(range, holidayDates);
    if (halfDays <= 0) throw fail('costs no time');
    if (range.startDate < person.hireDate) {
      throw fail(`starts ${range.startDate}, before ${story.employee} was hired`);
    }
    if (person.deactivatedDaysAgo !== undefined) {
      // Deactivation cancels pending requests (2.5.4), and nobody takes leave after leaving.
      if (story.status === 'PENDING')
        throw fail(`${story.employee} has left, so it can't be pending`);
      const left = addDays(today, -person.deactivatedDaysAgo);
      if (range.endDate >= left) {
        throw fail(`ends ${range.endDate}, not before ${story.employee} left on ${left}`);
      }
    }

    const decided = story.status === 'APPROVED' || story.status === 'DENIED';
    const closes = decided || story.status === 'CANCELLED';
    const submitted = story.submitted ?? Math.min(story.start, 0) - 3;
    const closed = closes ? (story.closed ?? submitted + 1) : undefined;
    if (submitted > -1) throw fail('must be submitted before day 0');
    if (closed !== undefined && (closed > -1 || closed < submitted)) {
      throw fail('must be decided or cancelled after submitting and before day 0');
    }
    if (!closes && story.closed !== undefined) throw fail('only a closed request has `closed`');
    if (!decided && story.decisionNote !== undefined) {
      throw fail('only a decided request has a decision note');
    }

    const employeeId = seedId('employee', story.employee);
    const approverId = person.manager === null ? null : seedId('employee', person.manager);
    if (approverId === null && story.status !== 'APPROVED') {
      throw fail('has no manager to decide it, so it must be APPROVED (automatically)');
    }
    const createdAt = atCompanyTime(day(submitted), SUBMITTED_AT.hour, SUBMITTED_AT.minute);
    // The CEO's requests are approved the moment they're submitted.
    const closedAt =
      closed === undefined
        ? null
        : approverId === null
          ? createdAt
          : atCompanyTime(day(closed), CLOSED_AT.hour, CLOSED_AT.minute);

    return {
      id: seedId('leave-request', story.key),
      employeeId,
      leaveType: story.type,
      ...range,
      halfDays,
      note: story.note ?? null,
      status: story.status,
      approverId,
      decidedById: decided ? (approverId ?? employeeId) : null,
      decidedAt: decided ? closedAt : null,
      decisionNote: story.decisionNote ?? null,
      cancelledAt: story.status === 'CANCELLED' ? closedAt : null,
      createdAt,
      updatedAt: closedAt ?? createdAt,
    };
  });

  checkNoOverlaps(rows, stories);
  checkBalances(rows, stories, allowances);
  return rows;
}

/** Requests that take up days: the only ones the overlap and balance rules count. */
function takesDays(row: LeaveRequestInsert): boolean {
  return row.status === 'PENDING' || row.status === 'APPROVED';
}

/**
 * The seed's copy of the `leave_requests_no_overlap` constraint, to name the stories before any
 * SQL runs. Rows and stories are in the same order.
 */
function checkNoOverlaps(rows: readonly LeaveRequestInsert[], stories: readonly SeedLeaveStory[]) {
  rows.forEach((a, i) => {
    rows.forEach((b, j) => {
      if (j <= i || a.employeeId !== b.employeeId || !takesDays(a) || !takesDays(b)) return;
      if (a.startDate <= b.endDate && b.startDate <= a.endDate) {
        throw new Error(`Leave stories "${stories[i]!.key}" and "${stories[j]!.key}" overlap`);
      }
    });
  });
}

/** Pending and approved half-days, per employee, type and the year each request starts in. */
function checkBalances(
  rows: readonly LeaveRequestInsert[],
  stories: readonly SeedLeaveStory[],
  allowances: readonly AllowanceInsert[],
) {
  const keyOf = (employeeId: string, type: string, year: number) => `${employeeId}:${type}:${year}`;
  const left = new Map(
    allowances.map((a) => [keyOf(a.employeeId, a.leaveType, a.year), a.allowanceHalfDays]),
  );
  rows.forEach((row, i) => {
    if (!takesDays(row)) return;
    const key = keyOf(row.employeeId, row.leaveType, yearOf(row.startDate));
    const remaining = (left.get(key) ?? 0) - row.halfDays;
    if (remaining < 0) {
      throw new Error(
        `Leave story "${stories[i]!.key}" takes ${stories[i]!.employee} over their ${row.leaveType} allowance for ${yearOf(row.startDate)}`,
      );
    }
    left.set(key, remaining);
  });
}

const HOUR_MS = 60 * 60_000;

/**
 * The base time for announcement offsets, in Denver time on the seed day: "hours ago" counts back
 * from it ("4h" is 20:00 the day before), and every read happens before it. 00:00 is never later
 * than the seed runs, so every post is in the past and the same day gives the same times.
 */
const ANNOUNCEMENT_BASE_TIME = { hour: 0, minute: 0 } as const;

/** {@link ANNOUNCEMENT_BASE_TIME} on `today`. */
function announcementBase(today: string): Date {
  return atCompanyTime(today, ANNOUNCEMENT_BASE_TIME.hour, ANNOUNCEMENT_BASE_TIME.minute);
}

/**
 * The instant a {@link SeedAgo} names, before `today`: a fixed Denver time on an earlier day, or
 * whole hours before the start of the seed day.
 *
 * @throws Error on an offset that isn't a positive whole number, or a time of day outside 00:00 to
 *   23:59, so nothing lands on or after the seed day.
 */
export function seedAgoTime(ago: SeedAgo, today: string): Date {
  if ('hoursAgo' in ago) {
    if (!Number.isInteger(ago.hoursAgo) || ago.hoursAgo < 1) {
      throw new Error(`hoursAgo must be a whole number of at least 1, got ${ago.hoursAgo}`);
    }
    return new Date(announcementBase(today).getTime() - ago.hoursAgo * HOUR_MS);
  }
  const [hour, minute] = ago.at;
  if (!Number.isInteger(ago.daysAgo) || ago.daysAgo < 1) {
    throw new Error(`daysAgo must be a whole number of at least 1, got ${ago.daysAgo}`);
  }
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute)) {
    throw new Error(`invalid time of day ${hour}:${minute}`);
  }
  if (minute < 0 || minute > 59) throw new Error(`invalid time of day ${hour}:${minute}`);
  return atCompanyTime(addDays(today, -ago.daysAgo), hour, minute);
}

/** Roles that may post announcements. */
const POSTER_ROLES: ReadonlySet<string> = new Set(['MANAGER', 'ADMIN']);

/**
 * Announcement rows from the seed posts, with stable IDs (`seedId('announcement', key)`) and
 * timestamps from {@link seedAgoTime}, so the same `today` always gives the same rows.
 *
 * - **Published posts** were created when published (unless `created` says otherwise) and last
 *   saved at their latest change: publishing, pinning or editing.
 * - **Drafts** have no publish, pin or edit time, and were last saved at `saved`.
 *
 * @param posts - The seed posts.
 * @param employeeRows - The employee rows (from {@link buildEmployeeRows}), for the authors' roles.
 * @param today - The company date the seed runs on.
 * @throws Error naming the post on: a duplicate key; an unknown author, or one who isn't a manager
 *   or an admin; a title or body that is empty, padded with spaces or over the limit; a draft
 *   that is pinned or edited or has no `saved`; a published post with `saved`; a pin or edit
 *   before publishing; a creation after publishing or saving; a post saved (published, pinned or
 *   edited) after its author left. Also throws if more than
 *   {@link MAX_PINNED_ANNOUNCEMENTS} posts are pinned.
 */
export function buildAnnouncementRows(
  posts: readonly SeedAnnouncement[],
  employeeRows: readonly Pick<EmployeeInsert, 'id' | 'role' | 'deactivatedAt'>[],
  today: string,
): AnnouncementInsert[] {
  const roles = new Map(employeeRows.map((row) => [row.id, row.role ?? 'EMPLOYEE']));
  const leftAt = new Map(employeeRows.map((row) => [row.id, row.deactivatedAt ?? null]));
  const keys = new Set<string>();
  const at = (ago: SeedAgo | undefined) => (ago ? seedAgoTime(ago, today) : null);

  const rows = posts.map((post): AnnouncementInsert => {
    const fail = (problem: string) => new Error(`Announcement "${post.key}": ${problem}`);
    if (keys.has(post.key)) throw fail('duplicate key');
    keys.add(post.key);

    const authorId = seedId('employee', post.author);
    const role = roles.get(authorId);
    if (role === undefined) throw fail(`unknown author "${post.author}"`);
    if (!POSTER_ROLES.has(role)) throw fail(`${post.author} is ${role}, and can't post`);

    // The same rules as the API's post input (trimmed, 1 to the limit, in characters).
    const textProblem = (name: string, value: string, max: number) => {
      if (value.trim() !== value) return `${name} has spaces at the ends`;
      if (value.length === 0) return `${name} is empty`;
      if ([...value].length > max) return `${name} is over ${max} characters`;
      return null;
    };
    const problem =
      textProblem('title', post.title, MAX_ANNOUNCEMENT_TITLE_LENGTH) ??
      textProblem('body', post.body, MAX_ANNOUNCEMENT_BODY_LENGTH);
    if (problem) throw fail(problem);

    const publishedAt = at(post.published);
    const pinnedAt = at(post.pinned);
    const editedAt = at(post.edited);
    if (publishedAt === null) {
      if (pinnedAt || editedAt) throw fail("a draft can't be pinned or edited");
      if (!post.saved) throw fail('a draft needs `saved`');
    } else {
      if (post.saved) throw fail('only a draft has `saved`');
      if (pinnedAt && pinnedAt < publishedAt) throw fail('pinned before it was published');
      if (editedAt && editedAt <= publishedAt) throw fail('edited before it was published');
    }

    const savedAt =
      publishedAt === null
        ? at(post.saved)!
        : new Date(Math.max(...[publishedAt, pinnedAt, editedAt].map((t) => t?.getTime() ?? 0)));
    const createdAt = at(post.created) ?? publishedAt ?? savedAt;
    if (createdAt > (publishedAt ?? savedAt)) throw fail('created after it was published or saved');
    const left = leftAt.get(authorId);
    if (left && savedAt >= left) throw fail(`${post.author} had left by then`);

    return {
      id: seedId('announcement', post.key),
      authorId,
      title: post.title,
      body: post.body,
      publishedAt,
      editedAt,
      pinnedAt,
      createdAt,
      updatedAt: savedAt,
    };
  });

  const pinned = rows.filter((row) => row.pinnedAt);
  if (pinned.length > MAX_PINNED_ANNOUNCEMENTS) {
    throw new Error(
      `${pinned.length} announcements are pinned; at most ${MAX_PINNED_ANNOUNCEMENTS} may be`,
    );
  }
  return rows;
}

/**
 * A number from 0 to 255 fixed by `parts`, for choices that should look random but never change
 * between runs (who has read a post, and how soon).
 */
function seedHash(...parts: string[]): number {
  return createHash('sha1')
    .update(`trellis:${parts.join(':')}`)
    .digest()[0]!;
}

/** What the read builder needs besides the posts. */
export type AnnouncementReadContext = {
  /** The company date the seed runs on. */
  today: string;
  /** Every employee: who could have read a post, from when, and until when (former employees). */
  employees: readonly Pick<SeedEmployee, 'key' | 'hireDate' | 'deactivatedDaysAgo'>[];
  /** The posts each demo user hasn't read (see {@link DEMO_UNREAD}). */
  demoUnread?: Readonly<Record<string, readonly string[]>>;
};

/**
 * Who has read which published post, as `announcement_reads` rows.
 *
 * - **Authors** have always read their own posts, which needs no row, so they get none.
 * - **Demo users** (`demoUnread`) have read every published post but the ones listed.
 * - **Everyone else** has read every post more than {@link READ_EVERYTHING_AFTER_DAYS} days old;
 *   for newer ones, {@link seedHash} of the person and the post marks about half as read.
 * - **When:** some hours after it was published (from the hash), but before the seed day starts,
 *   and not before the reader's first day (09:00 Denver on their hire date). Someone who starts on
 *   or after the seed day has read nothing yet.
 * - **Former employees** read nothing from the moment they were deactivated
 *   ({@link deactivatedAtFor}), so nothing published since.
 *
 * Drafts are never read.
 *
 * @param posts - The seed posts, in the same order as `rows`.
 * @param rows - The announcement rows from {@link buildAnnouncementRows}.
 * @throws Error on a demo user or a listed post that doesn't exist, a listed post that is a draft
 *   or the demo user's own, or (as a check on this function) a read of a draft or one before the
 *   post was published.
 */
export function buildAnnouncementReadRows(
  posts: readonly SeedAnnouncement[],
  rows: readonly AnnouncementInsert[],
  { today, employees, demoUnread = DEMO_UNREAD }: AnnouncementReadContext,
): AnnouncementReadInsert[] {
  const dayStart = announcementBase(today).getTime();
  const readAllBefore = dayStart - READ_EVERYTHING_AFTER_DAYS * 24 * HOUR_MS;
  const byKey = new Map(posts.map((post, i) => [post.key, { post, row: rows[i]! }]));
  const people = new Set(employees.map((employee) => employee.key));

  for (const [person, keys] of Object.entries(demoUnread)) {
    if (!people.has(person)) throw new Error(`Demo unread: unknown employee "${person}"`);
    for (const key of keys) {
      const entry = byKey.get(key);
      if (!entry) throw new Error(`Demo unread for ${person}: unknown announcement "${key}"`);
      if (!entry.row.publishedAt) throw new Error(`Demo unread for ${person}: "${key}" is a draft`);
      if (entry.post.author === person) {
        throw new Error(`Demo unread for ${person}: "${key}" is their own post`);
      }
    }
  }

  const reads: AnnouncementReadInsert[] = [];
  for (const { post, row } of byKey.values()) {
    if (!row.publishedAt) continue;
    const published = row.publishedAt.getTime();
    for (const employee of employees) {
      if (employee.key === post.author) continue;
      const hash = seedHash('announcement-read', employee.key, post.key);
      const unread = demoUnread[employee.key];
      const hasRead = unread
        ? !unread.includes(post.key)
        : published < readAllBefore || hash % 2 === 0;
      if (!hasRead) continue;

      // 1 to 48 hours later, but no later than halfway to the start of the seed day.
      const lag = Math.min(((hash % 48) + 1) * HOUR_MS, (dayStart - published) / 2);
      const firstDay = atCompanyTime(employee.hireDate, 9, 0).getTime();
      const readAt = Math.max(published + lag, firstDay);
      if (readAt >= dayStart) continue; // Not working here yet.
      const left = deactivatedAtFor(employee, today);
      if (left && readAt >= left.getTime()) continue; // Not working here any more.
      reads.push({
        announcementId: row.id!,
        employeeId: seedId('employee', employee.key),
        readAt: new Date(readAt),
      });
    }
  }

  // The builder's own guarantees, checked so a later change can't quietly break them.
  const published = new Map(rows.map((row) => [row.id, row.publishedAt]));
  for (const read of reads) {
    const at = published.get(read.announcementId);
    if (!at) throw new Error(`Read of draft ${read.announcementId}`);
    if (read.readAt! < at)
      throw new Error(`Read of ${read.announcementId} before it was published`);
  }
  return reads;
}
