import { describe, expect, it } from 'vitest';
import { atCompanyTime } from '../../time-off/company-date';
import {
  buildEmployeeRows,
  buildEmployeeSkillRows,
  buildSkillRows,
  deactivatedAtFor,
  emailFor,
  orderTopDown,
  seedId,
} from './build';
import { seedDepartments } from './data/departments';
import { seedEmployees, type SeedEmployee } from './data/employees';
import { seedSkills } from './data/skills';
import { MAX_SKILL_NAME_LENGTH, MAX_SKILLS_PER_EMPLOYEE } from '../../employees/skill-rules';

/** A fixed seed date, so deactivation times never depend on when the tests run. */
const TODAY = '2026-12-14';

const person = (key: string, manager: string | null): SeedEmployee => ({
  key,
  firstName: key,
  lastName: 'Test',
  pronouns: 'they/them',
  jobTitle: 'Tester',
  department: 'engineering',
  manager,
  location: 'Denver',
  avatarColor: '#7c83ff',
  hireDate: '2026-01-01',
  bio: 'Tests things.',
  skills: ['Testing', 'CI'],
});

describe('seed data', () => {
  const rows = buildEmployeeRows(seedEmployees, TODAY);
  const byKey = new Map(seedEmployees.map((e) => [e.key, e]));

  it('has about 50 employees across the departments', () => {
    expect(seedEmployees.length).toBeGreaterThanOrEqual(45);
    expect(seedEmployees.length).toBeLessThanOrEqual(55);
    const used = new Set(seedEmployees.map((e) => e.department));
    expect(used).toEqual(new Set(seedDepartments.map((d) => d.slug)));
  });

  it('has unique emails and unique department slugs', () => {
    expect(new Set(rows.map((r) => r.email)).size).toBe(rows.length);
    expect(new Set(seedDepartments.map((d) => d.slug)).size).toBe(seedDepartments.length);
  });

  it('is 3 to 4 levels deep below the CEO', () => {
    const depth = (e: SeedEmployee): number => (e.manager ? 1 + depth(byKey.get(e.manager)!) : 0);
    expect(Math.max(...seedEmployees.map(depth))).toBeGreaterThanOrEqual(3);
    expect(Math.max(...seedEmployees.map(depth))).toBeLessThanOrEqual(4);
  });

  it('links the three demo users to the right people and roles', () => {
    const demo = rows.filter((r) => r.authUsername);
    expect(
      demo.map((r) => [r.authUsername, `${r.firstName} ${r.lastName}`, r.jobTitle, r.role]),
    ).toEqual(
      expect.arrayContaining([
        ['demo-employee', 'Sam Chen', 'Software Engineer', 'EMPLOYEE'],
        ['demo-manager', 'Jordan Reyes', 'Engineering Manager', 'MANAGER'],
        ['demo-admin', 'Priya Shah', 'Head of People', 'ADMIN'],
      ]),
    );
    expect(demo).toHaveLength(3);
  });

  it('gives the demo manager exactly 3 direct reports', () => {
    expect(seedEmployees.filter((e) => e.manager === 'jordan')).toHaveLength(3);
  });

  it('makes everyone with reports a manager (or admin), and no one else unless their entry says', () => {
    const managers = new Set(seedEmployees.map((e) => e.manager));
    for (const row of rows) {
      const entry = seedEmployees.find((e) => seedId('employee', e.key) === row.id)!;
      expect(row.role === 'EMPLOYEE', entry.key).toBe(
        !managers.has(entry.key) && entry.role === undefined,
      );
    }
  });

  it('lists managers before their reports', () => {
    const seen = new Set<string | null>([null]);
    for (const row of rows) {
      expect(seen.has(row.managerId ?? null)).toBe(true);
      seen.add(row.id!);
    }
  });

  it('gives everyone a one-line bio and 2 to 6 skills', () => {
    for (const employee of seedEmployees) {
      expect(employee.bio.trim(), employee.key).not.toBe('');
      expect(employee.bio, employee.key).not.toContain('\n');
      expect(employee.skills.length, employee.key).toBeGreaterThanOrEqual(2);
      expect(employee.skills.length, employee.key).toBeLessThanOrEqual(6);
    }
  });

  it('has about 40 skills, each held by someone, with the demo favourites widely shared', () => {
    expect(seedSkills.length).toBeGreaterThanOrEqual(35);
    expect(seedSkills.length).toBeLessThanOrEqual(45);
    const holders = (skill: string) =>
      seedEmployees.filter((e) => e.skills.some((s) => s === skill));
    for (const skill of seedSkills) expect(holders(skill).length, skill).toBeGreaterThan(0);
    for (const skill of ['GraphQL', 'React', 'Leadership', 'Recruiting', 'Figma', 'Excel']) {
      expect(holders(skill).length, skill).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps the mockup and demo-user skills, in order', () => {
    const skillsOf = (key: string) => byKey.get(key)?.skills;
    expect(skillsOf('nina')).toEqual(['TypeScript', 'GraphQL', 'Postgres', 'AWS CDK']);
    expect(skillsOf('sam')).toEqual(['React', 'CSS', 'Accessibility']);
    expect(skillsOf('jordan')).toEqual(['Leadership', 'Node.js', 'System design']);
    expect(skillsOf('priya')).toEqual(['Recruiting', 'People analytics', 'Employment law']);
  });

  it('builds skill rows that all pass validation', () => {
    expect(buildSkillRows(seedSkills)).toHaveLength(seedSkills.length);
    const links = buildEmployeeSkillRows(seedEmployees, seedSkills);
    expect(links).toHaveLength(seedEmployees.reduce((n, e) => n + e.skills.length, 0));
  });
});

describe('buildSkillRows', () => {
  it('gives each skill a stable ID from its name', () => {
    expect(buildSkillRows(['GraphQL', 'React'])).toEqual([
      { id: seedId('skill', 'GraphQL'), name: 'GraphQL' },
      { id: seedId('skill', 'React'), name: 'React' },
    ]);
  });

  it('rejects names that differ only in case', () => {
    expect(() => buildSkillRows(['GraphQL', 'graphql'])).toThrow('Duplicate skill "graphql"');
  });

  it.each(['', ' ', ' GraphQL', 'GraphQL '])('rejects the blank or padded name %j', (name) => {
    expect(() => buildSkillRows([name])).toThrow('Invalid skill name');
  });

  it('rejects a name over the length limit', () => {
    const name = 'x'.repeat(MAX_SKILL_NAME_LENGTH + 1);
    expect(() => buildSkillRows([name])).toThrow('longer than 40 characters');
  });
});

describe('buildEmployeeSkillRows', () => {
  const catalogue = ['GraphQL', 'React', 'CSS'];

  it('links each skill to the employee, with position from the list order', () => {
    expect(
      buildEmployeeSkillRows([{ key: 'nina', skills: ['React', 'GraphQL'] }], catalogue),
    ).toEqual([
      { employeeId: seedId('employee', 'nina'), skillId: seedId('skill', 'React'), position: 0 },
      { employeeId: seedId('employee', 'nina'), skillId: seedId('skill', 'GraphQL'), position: 1 },
    ]);
  });

  it('rejects a skill that is not in the catalogue', () => {
    expect(() => buildEmployeeSkillRows([{ key: 'nina', skills: ['Cobol'] }], catalogue)).toThrow(
      '"nina" has unknown skill "Cobol"',
    );
  });

  it('rejects the same skill twice on one person', () => {
    expect(() =>
      buildEmployeeSkillRows([{ key: 'nina', skills: ['React', 'CSS', 'React'] }], catalogue),
    ).toThrow('"nina" lists skill "React" twice');
  });

  it('allows the limit of skills but rejects one more', () => {
    const names = Array.from({ length: MAX_SKILLS_PER_EMPLOYEE + 1 }, (_, i) => `Skill ${i}`);
    const withCount = (n: number) => [{ key: 'nina', skills: names.slice(0, n) }];
    expect(buildEmployeeSkillRows(withCount(MAX_SKILLS_PER_EMPLOYEE), names)).toHaveLength(
      MAX_SKILLS_PER_EMPLOYEE,
    );
    expect(() => buildEmployeeSkillRows(withCount(MAX_SKILLS_PER_EMPLOYEE + 1), names)).toThrow(
      `"nina" has ${MAX_SKILLS_PER_EMPLOYEE + 1} skills; the limit is ${MAX_SKILLS_PER_EMPLOYEE}`,
    );
  });
});

describe('orderTopDown', () => {
  it('rejects an unknown manager', () => {
    expect(() => orderTopDown([person('ceo', null), person('a', 'ghost')])).toThrow(
      /unknown manager/,
    );
  });

  it('rejects more than one person without a manager', () => {
    expect(() => orderTopDown([person('a', null), person('b', null)])).toThrow(/exactly one/);
  });

  it('rejects a reporting cycle', () => {
    expect(() => orderTopDown([person('ceo', null), person('a', 'b'), person('b', 'a')])).toThrow(
      /cycle involving: a, b/,
    );
  });
});

describe('former employees', () => {
  const rows = buildEmployeeRows(seedEmployees, TODAY);
  const former = rows.filter((row) => !row.isActive);

  it('are Rachel (a former manager) and Ian, deactivated about 150 and 90 days ago at 17:00', () => {
    expect(former.map((row) => [row.firstName, row.role, row.deactivatedAt])).toEqual([
      ['Rachel', 'MANAGER', atCompanyTime('2026-07-17', 17, 0)],
      ['Ian', 'EMPLOYEE', atCompanyTime('2026-09-15', 17, 0)],
    ]);
  });

  it('come last, after every active employee, and have no reports', () => {
    expect(rows.slice(-former.length)).toEqual(former);
    const formerIds = new Set(former.map((row) => row.id));
    expect(rows.filter((row) => formerIds.has(row.managerId ?? ''))).toEqual([]);
  });

  it('leave everyone active with no deactivation time', () => {
    for (const row of rows.filter((r) => r.isActive)) expect(row.deactivatedAt).toBeNull();
  });

  it("don't change anyone else's made-up phone number", () => {
    const active = seedEmployees.filter((e) => e.deactivatedDaysAgo === undefined);
    const withoutFormer = buildEmployeeRows(active, TODAY);
    expect(rows.filter((row) => row.isActive)).toEqual(withoutFormer);
  });

  it('move with the seed date', () => {
    const later = buildEmployeeRows(seedEmployees, '2026-12-15').find((r) => r.firstName === 'Ian');
    expect(later?.deactivatedAt).toEqual(atCompanyTime('2026-09-16', 17, 0));
  });

  it('rejects someone reporting to a former employee', () => {
    const list = [person('ceo', null), { ...person('gone', 'ceo'), deactivatedDaysAgo: 30 }];
    expect(() => buildEmployeeRows([...list, person('a', 'gone')], TODAY)).toThrow(
      /"a" reports to former employee "gone"/,
    );
  });

  it('rejects a former employee without a manager', () => {
    const list = [person('ceo', null), { ...person('gone', null), deactivatedDaysAgo: 30 }];
    expect(() => buildEmployeeRows(list, TODAY)).toThrow(/"gone" needs a manager/);
  });

  it.each([0, -5, 1.5])('rejects deactivatedDaysAgo %s', (days) => {
    expect(() => deactivatedAtFor({ key: 'gone', deactivatedDaysAgo: days }, TODAY)).toThrow(
      /"gone": deactivatedDaysAgo must be a whole number/,
    );
  });
});

describe('helpers', () => {
  it('seedId is stable and a valid v5 UUID', () => {
    expect(seedId('employee', 'jordan')).toBe(seedId('employee', 'jordan'));
    expect(seedId('employee', 'jordan')).not.toBe(seedId('department', 'jordan'));
    expect(seedId('employee', 'jordan')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('emailFor uses the preferred name and strips accents and punctuation', () => {
    expect(emailFor({ firstName: 'Théodore', preferredName: 'Theo', lastName: 'Laurent' })).toBe(
      'theo.laurent@trellis.dev',
    );
    expect(emailFor({ firstName: 'Liam', lastName: "O'Connor" })).toBe('liam.oconnor@trellis.dev');
    expect(emailFor({ firstName: 'Inês', lastName: 'Duarte' })).toBe('ines.duarte@trellis.dev');
  });
});
