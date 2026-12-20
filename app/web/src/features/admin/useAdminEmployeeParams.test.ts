import { describe, expect, it } from 'vitest';
import { parseAdminEmployeeParams } from './useAdminEmployeeParams';

const parse = (search: string) => parseAdminEmployeeParams(new URLSearchParams(search));

describe('parseAdminEmployeeParams', () => {
  it('defaults to active employees with no search or department', () => {
    expect(parse('')).toEqual({ q: undefined, status: 'ACTIVE', department: undefined });
  });

  it('reads each filter', () => {
    expect(parse('q=ra&status=deactivated&department=people-ops')).toEqual({
      q: 'ra',
      status: 'DEACTIVATED',
      department: 'people-ops',
    });
    expect(parse('status=all').status).toBe('ALL');
  });

  it('treats values that can’t be valid as not set, and cuts a long search', () => {
    expect(parse('q=%20%20&status=ACTIVE&department=Not%20a%20slug')).toEqual({
      q: undefined,
      status: 'ACTIVE',
      department: undefined,
    });
    expect(parse('status=everyone').status).toBe('ACTIVE');
    expect(parse(`q=${'x'.repeat(150)}`).q).toHaveLength(100);
  });
});
