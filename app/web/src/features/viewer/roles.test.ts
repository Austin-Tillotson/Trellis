import { describe, expect, it } from 'vitest';
import { isVisibleTo } from './roles';

describe('isVisibleTo', () => {
  it('shows unrestricted things to everyone, even before the role is known', () => {
    expect(isVisibleTo(undefined, 'EMPLOYEE')).toBe(true);
    expect(isVisibleTo(undefined, undefined)).toBe(true);
  });

  it('shows restricted things to a listed role', () => {
    expect(isVisibleTo(['MANAGER', 'ADMIN'], 'ADMIN')).toBe(true);
  });

  it('hides restricted things from other roles', () => {
    expect(isVisibleTo(['MANAGER', 'ADMIN'], 'EMPLOYEE')).toBe(false);
  });

  it('hides restricted things while the role is unknown', () => {
    expect(isVisibleTo(['MANAGER'], undefined)).toBe(false);
  });
});
