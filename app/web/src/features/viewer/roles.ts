import type { PillTone } from '../../components/ui/Pill';
import type { Role } from '../../gql/graphql';

/**
 * How each role is shown: its label and the colour of its pill. A `Record` over every role, so
 * adding a role to the API's schema fails the typecheck here until it has a label.
 */
export const ROLE_DISPLAY: Record<Role, { label: string; tone: PillTone }> = {
  EMPLOYEE: { label: 'Employee', tone: 'neutral' },
  MANAGER: { label: 'Manager', tone: 'accent' },
  ADMIN: { label: 'Admin', tone: 'success' },
};
