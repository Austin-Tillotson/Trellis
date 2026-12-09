import { describe, expect, it } from 'vitest';
// The API's list of roles. A test-only import across workspaces: it makes this test fail if a role
// is added to or removed from one side only. Once a query selects `Role` (1.10's `me`), the web
// app can use the codegen-generated `Role` type instead.
import { demoRoleSchema } from '../../../../api/src/auth/demo-users';
import { DEMO_PEOPLE } from './demoPeople';

describe('DEMO_PEOPLE', () => {
  it('has one person for each role the sign-in API accepts, in the same order', () => {
    expect(DEMO_PEOPLE.map((person) => person.role)).toEqual(demoRoleSchema.options);
  });
});
