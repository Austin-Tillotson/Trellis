import { describe, expect, it } from 'vitest';
import { encodeCursor } from '../employees/cursor';
import { adminListArgsSchema, managerCandidatesArgsSchema } from './employee-list';

const DEPT = '00000000-0000-4000-8000-000000000001';

describe('adminListArgsSchema', () => {
  it('defaults to 25 active employees with no search', () => {
    expect(adminListArgsSchema.parse({})).toEqual({
      first: 25,
      after: null,
      filter: { search: null, status: 'ACTIVE', departmentId: null },
    });
  });

  it('tidies the search: trimmed, spaces collapsed, blank ignored, one letter kept', () => {
    const search = (value: string | null) =>
      adminListArgsSchema.parse({ filter: { search: value } }).filter.search;
    expect(search('  nina   alv ')).toBe('nina alv');
    expect(search('   ')).toBeNull();
    expect(search(null)).toBeNull();
    expect(search('z')).toBe('z');
  });

  it('treats an explicit null status as ACTIVE, and keeps the others', () => {
    const status = (value: string | null) =>
      adminListArgsSchema.parse({ filter: { status: value } }).filter.status;
    expect(status(null)).toBe('ACTIVE');
    expect(status('DEACTIVATED')).toBe('DEACTIVATED');
    expect(status('ALL')).toBe('ALL');
  });

  it('decodes the cursor and keeps the department', () => {
    const cursor = { lastName: 'Lee', firstName: 'Marcus', id: DEPT };
    expect(
      adminListArgsSchema.parse({ after: encodeCursor(cursor), filter: { departmentId: DEPT } }),
    ).toMatchObject({ after: cursor, filter: { departmentId: DEPT } });
  });

  it.each([
    [{ first: 0 }, 'first'],
    [{ first: 51 }, 'first'],
    [{ first: 2.5 }, 'first'],
    [{ after: 'nope!' }, 'after'],
    [{ filter: { departmentId: 'x' } }, 'filter.departmentId'],
    [{ filter: { search: 'x'.repeat(101) } }, 'filter.search'],
  ])('rejects %j on %s', (args, path) => {
    const result = adminListArgsSchema.safeParse(args);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
  });
});

describe('managerCandidatesArgsSchema', () => {
  it('defaults to 10, with no search or employee', () => {
    expect(managerCandidatesArgsSchema.parse({})).toEqual({
      search: null,
      forEmployeeId: null,
      first: 10,
    });
  });

  it.each([
    [{ first: 21 }, 'first'],
    [{ first: 0 }, 'first'],
    [{ forEmployeeId: 'nope' }, 'forEmployeeId'],
  ])('rejects %j on %s', (args, path) => {
    const result = managerCandidatesArgsSchema.safeParse(args);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
  });
});
