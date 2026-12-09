import { describe, expect, it } from 'vitest';
import type { EmployeeRow } from '../db/schema';
import type { Role } from '../generated/resolvers-types';
import { requireAnyRole, requireRole } from './guards';

const as = (role: Role) => ({ viewer: { role } as EmployeeRow });

describe('role guards', () => {
  it('requireRole allows only that role', () => {
    expect(() => requireRole(as('ADMIN'), 'ADMIN')).not.toThrow();
    for (const role of ['EMPLOYEE', 'MANAGER'] as const) {
      expect(() => requireRole(as(role), 'ADMIN')).toThrow(
        expect.objectContaining({ extensions: { code: 'FORBIDDEN' } }),
      );
    }
  });

  it('requireAnyRole allows any of the listed roles', () => {
    expect(() => requireAnyRole(as('MANAGER'), ['MANAGER', 'ADMIN'])).not.toThrow();
    expect(() => requireAnyRole(as('ADMIN'), ['MANAGER', 'ADMIN'])).not.toThrow();
    expect(() => requireAnyRole(as('EMPLOYEE'), ['MANAGER', 'ADMIN'])).toThrow(
      expect.objectContaining({ extensions: { code: 'FORBIDDEN' } }),
    );
  });
});
