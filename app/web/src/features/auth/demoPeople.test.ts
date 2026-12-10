import { describe, expect, it } from 'vitest';
import { ROLE_DISPLAY } from '../viewer/roles';
import { DEMO_PEOPLE } from './demoPeople';

describe('DEMO_PEOPLE', () => {
  // ROLE_DISPLAY is a Record over the schema's Role type, so the typecheck keeps it complete;
  // this keeps the login page in step with it.
  it('has one person for each role, in the order the roles are listed', () => {
    expect(DEMO_PEOPLE.map((person) => person.role)).toEqual(Object.keys(ROLE_DISPLAY));
  });
});
