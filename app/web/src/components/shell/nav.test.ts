import { House, Inbox, Shield } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { NAV_SECTIONS, type NavSection, navForRole } from './nav';

const SECTIONS: NavSection[] = [
  { id: 'main', items: [{ label: 'Home', path: '/', icon: House }] },
  {
    id: 'manage',
    label: 'Manage',
    items: [{ label: 'Approvals', path: '/approvals', icon: Inbox, roles: ['MANAGER', 'ADMIN'] }],
  },
  {
    id: 'admin',
    label: 'Admin',
    items: [{ label: 'People', path: '/admin/people', icon: Shield, roles: ['ADMIN'] }],
  },
];

const labels = (sections: NavSection[]) =>
  sections.map((section) => [section.id, section.items.map((item) => item.label)]);

describe('navForRole', () => {
  it('shows each role only its own items, and hides sections left empty', () => {
    expect(labels(navForRole('EMPLOYEE', SECTIONS))).toEqual([['main', ['Home']]]);
    expect(labels(navForRole('MANAGER', SECTIONS))).toEqual([
      ['main', ['Home']],
      ['manage', ['Approvals']],
    ]);
    expect(labels(navForRole('ADMIN', SECTIONS))).toEqual([
      ['main', ['Home']],
      ['manage', ['Approvals']],
      ['admin', ['People']],
    ]);
  });

  it('shows only items for everyone while the role is unknown', () => {
    expect(labels(navForRole(undefined, SECTIONS))).toEqual([['main', ['Home']]]);
  });

  it('shows Home, Employees, Time off and Announcements to every role, and Admin › Employees to admins only', () => {
    for (const role of ['EMPLOYEE', 'MANAGER'] as const) {
      expect(labels(navForRole(role, NAV_SECTIONS))).toEqual([
        ['main', ['Home', 'Employees', 'Time off', 'Announcements']],
      ]);
    }
    expect(labels(navForRole('ADMIN', NAV_SECTIONS))).toEqual([
      ['main', ['Home', 'Employees', 'Time off', 'Announcements']],
      ['admin', ['Employees']],
    ]);
    const admin = navForRole('ADMIN', NAV_SECTIONS)[1]!;
    expect(admin.label).toBe('Admin');
    expect(admin.items[0]?.path).toBe('/admin/employees');
  });
});
