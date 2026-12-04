import { describe, expect, it } from 'vitest';
import { buildEmployeeRows, emailFor, orderTopDown, seedId } from './build';
import { seedDepartments } from './data/departments';
import { seedEmployees, type SeedEmployee } from './data/employees';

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
});

describe('seed data', () => {
  const rows = buildEmployeeRows(seedEmployees);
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

  it('makes everyone with reports a manager (or admin), and no one else', () => {
    const managers = new Set(seedEmployees.map((e) => e.manager));
    for (const row of rows) {
      const key = seedEmployees.find((e) => seedId('employee', e.key) === row.id)!.key;
      expect(row.role === 'EMPLOYEE').toBe(!managers.has(key));
    }
  });

  it('lists managers before their reports', () => {
    const seen = new Set<string | null>([null]);
    for (const row of rows) {
      expect(seen.has(row.managerId ?? null)).toBe(true);
      seen.add(row.id!);
    }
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
