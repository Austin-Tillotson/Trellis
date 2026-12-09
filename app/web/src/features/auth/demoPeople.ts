// What the login page shows for each demo account. The people, titles and avatar colours match the
// seed data (app/api/src/db/seed/data/employees.ts). The colours are each person's data (the
// database stores them too, as `employees.avatar_color`), not theme colours, so they're written
// here rather than in tokens.css.
import type { PillTone } from '../../components/ui/Pill';
import type { DemoRole } from '../../lib/auth/useDemoSignIn';

export type DemoPerson = {
  role: DemoRole;
  name: string;
  /** Job title plus context, e.g. "Engineering Manager · 3 reports". */
  detail: string;
  /** One line on what this role can do in the demo. */
  summary: string;
  /** Avatar background, the employee's `avatarColor` in the seed. */
  avatarColor: string;
  roleLabel: string;
  pillTone: PillTone;
  /** Highlighted with a "Most to explore" badge. */
  featured?: boolean;
};

export const DEMO_PEOPLE: readonly DemoPerson[] = [
  {
    role: 'EMPLOYEE',
    name: 'Sam Chen',
    detail: 'Software Engineer · Platform',
    summary: 'Directory, time off and announcements.',
    avatarColor: '#60a5fa',
    roleLabel: 'Employee',
    pillTone: 'neutral',
  },
  {
    role: 'MANAGER',
    name: 'Jordan Reyes',
    detail: 'Engineering Manager · 3 reports',
    summary: 'Everything an employee sees, plus approvals.',
    avatarColor: '#7c83ff',
    roleLabel: 'Manager',
    pillTone: 'accent',
    featured: true,
  },
  {
    role: 'ADMIN',
    name: 'Priya Shah',
    detail: 'Head of People · People Ops',
    summary: 'Manage people, teams and company posts.',
    avatarColor: '#4ade80',
    roleLabel: 'Admin',
    pillTone: 'success',
  },
];
