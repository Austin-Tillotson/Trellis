import { describe, expect, it } from 'vitest';
import { arrangeWidgets, DASHBOARD_WIDGETS, type DashboardWidget } from './widgets';

const Empty = () => null;
const widget = (
  id: string,
  area: DashboardWidget['area'],
  order: number,
  roles?: DashboardWidget['roles'],
) => ({ id, area, order, roles, component: Empty }) satisfies DashboardWidget;

const WIDGETS = [
  widget('team', 'side', 1),
  widget('approvals', 'main', 2, ['MANAGER', 'ADMIN']),
  widget('news', 'main', 1),
  widget('balance', 'stats', 1),
];

const ids = (widgets: DashboardWidget[]) => widgets.map((w) => w.id);

describe('arrangeWidgets', () => {
  it('sorts each area by order', () => {
    const layout = arrangeWidgets(WIDGETS, 'MANAGER');
    expect(ids(layout.stats)).toEqual(['balance']);
    expect(ids(layout.main)).toEqual(['news', 'approvals']);
    expect(ids(layout.side)).toEqual(['team']);
  });

  it('leaves out widgets for other roles', () => {
    expect(ids(arrangeWidgets(WIDGETS, 'EMPLOYEE').main)).toEqual(['news']);
  });

  it('leaves out role-restricted widgets while the role is unknown', () => {
    expect(ids(arrangeWidgets(WIDGETS, undefined).main)).toEqual(['news']);
  });

  it('gives empty areas when there are no widgets', () => {
    expect(arrangeWidgets([], 'ADMIN')).toEqual({ stats: [], main: [], side: [] });
  });
});

describe('DASHBOARD_WIDGETS', () => {
  const layoutFor = (role: Parameters<typeof arrangeWidgets>[1]) => {
    const layout = arrangeWidgets(DASHBOARD_WIDGETS, role);
    return { stats: ids(layout.stats), main: ids(layout.main), side: ids(layout.side) };
  };

  it.each(['EMPLOYEE', 'MANAGER', 'ADMIN'] as const)(
    'gives %s time off stats and unread announcements, then announcements above who is out',
    (role) => {
      const layout = layoutFor(role);
      expect(layout.stats).toEqual(['time-off-stats', 'unread-announcements']);
      expect(layout.main).toEqual(['latest-announcements', 'whos-out']);
    },
  );

  it('gives employees their team, and no approvals', () => {
    expect(layoutFor('EMPLOYEE').side).toEqual(['my-team']);
  });

  it.each(['MANAGER', 'ADMIN'] as const)('adds Approvals above My team for %s', (role) => {
    expect(layoutFor(role).side).toEqual(['approvals', 'my-team']);
  });
});
