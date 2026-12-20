import { describe, expect, it } from 'vitest';
import { emailProblem } from './employeeRules';

describe('emailProblem', () => {
  it('wants an address', () => {
    expect(emailProblem('')).toBe('Add a work email.');
    expect(emailProblem('   ')).toBe('Add a work email.');
  });

  it.each([
    'ada.okafor@trellis.dev',
    'Ada.Okafor@Trellis.dev',
    '  ada@trellis.dev  ',
    "o'brien+hr@mail.example.co.uk",
    'a_b-c@x-y.io',
  ])('accepts %s, as the API does', (email) => {
    expect(emailProblem(email)).toBeNull();
  });

  it.each([
    'a@b.c',
    'a..b@x.com',
    'a@-x.com',
    '.ada@trellis.dev',
    'ada.@trellis.dev',
    'ada@trellis',
    'ada@@trellis.dev',
    'ada okafor@trellis.dev',
    'ada@trellis..dev',
  ])('refuses %s, as the API does', (email) => {
    expect(emailProblem(email)).toBe('Enter a valid email address.');
  });

  it('refuses an address longer than 254 characters', () => {
    expect(emailProblem(`${'a'.repeat(250)}@x.io`)).toBe('Enter a valid email address.');
  });
});
