import { describe, expect, it } from 'vitest';
import { allowanceRowsFor, DEFAULT_ALLOWANCE_DAYS } from './allowances';

const ID = '00000000-0000-4000-8000-000000000001';

describe('allowanceRowsFor', () => {
  it('gives the default days, in half-days, for each type and year', () => {
    expect(allowanceRowsFor(ID, [2026, 2027])).toEqual([
      { employeeId: ID, leaveType: 'VACATION', year: 2026, allowanceHalfDays: 40 },
      { employeeId: ID, leaveType: 'SICK', year: 2026, allowanceHalfDays: 16 },
      { employeeId: ID, leaveType: 'PERSONAL', year: 2026, allowanceHalfDays: 8 },
      { employeeId: ID, leaveType: 'VACATION', year: 2027, allowanceHalfDays: 40 },
      { employeeId: ID, leaveType: 'SICK', year: 2027, allowanceHalfDays: 16 },
      { employeeId: ID, leaveType: 'PERSONAL', year: 2027, allowanceHalfDays: 8 },
    ]);
  });

  it('gives nothing for no years', () => {
    expect(allowanceRowsFor(ID, [])).toEqual([]);
  });

  it('matches the 20 / 8 / 4 days of 2.3', () => {
    expect(DEFAULT_ALLOWANCE_DAYS).toEqual({ VACATION: 20, SICK: 8, PERSONAL: 4 });
  });
});
