import { describe, expect, it } from 'vitest';
import { centreScroll, offsetFromCentre, scrollKeepingAnchor } from './canvasScroll';
import {
  departmentsIn,
  describeTeam,
  findByName,
  formatZoom,
  openForDepartment,
  stepZoom,
  ZOOM_LEVELS,
} from './orgChartModel';
import { buildOrgTree } from './orgTreeModel';

const ENG = { id: 'd1', name: 'Engineering', slug: 'engineering', color: '#7c83ff' };
const DESIGN = { id: 'd2', name: 'Design', slug: 'design', color: '#f0abfc' };
const EXEC = { id: 'd3', name: 'Executive', slug: 'executive', color: '#e5e5ea' };

//     ceo (Executive)
//     ├─ eng (Engineering)
//     │  └─ lead (Engineering)
//     │     └─ designer (Design)
//     └─ art (Design)
const PEOPLE = [
  { id: 'art', managerId: 'ceo', displayName: 'Ana Art', department: DESIGN },
  { id: 'ceo', managerId: null, displayName: 'Cy Chief', department: EXEC },
  { id: 'designer', managerId: 'lead', displayName: 'Dee  Signer', department: DESIGN },
  { id: 'eng', managerId: 'ceo', displayName: 'Eve Eng', department: ENG },
  { id: 'lead', managerId: 'eng', displayName: 'Lee Lead', department: ENG },
];

describe('departmentsIn', () => {
  it('lists each department once, by name', () => {
    expect(departmentsIn(PEOPLE).map((d) => d.name)).toEqual([
      'Design',
      'Engineering',
      'Executive',
    ]);
    expect(departmentsIn([])).toEqual([]);
  });
});

describe('findByName', () => {
  it('finds an exact name, ignoring case and extra spaces', () => {
    expect(findByName(PEOPLE, 'eve eng')?.id).toBe('eng');
    expect(findByName(PEOPLE, '  Dee Signer ')?.id).toBe('designer');
  });

  it('finds nobody for part of a name, or nothing', () => {
    expect(findByName(PEOPLE, 'Eve')).toBeUndefined();
    expect(findByName(PEOPLE, '   ')).toBeUndefined();
  });
});

describe('openForDepartment', () => {
  const tree = buildOrgTree(PEOPLE);

  it('opens everyone above each member, wherever they are', () => {
    expect(openForDepartment(tree, 'design').sort()).toEqual(['ceo', 'eng', 'lead']);
    expect(openForDepartment(tree, 'engineering').sort()).toEqual(['ceo', 'eng']);
  });

  it('opens nobody for the CEO alone, or an unknown department', () => {
    expect(openForDepartment(tree, 'executive')).toEqual([]);
    expect(openForDepartment(tree, 'nope')).toEqual([]);
  });
});

describe('zoom steps', () => {
  it('steps in and out through 50%, 75%, 100% and 125%, stopping at the ends', () => {
    expect(ZOOM_LEVELS.map(formatZoom)).toEqual(['50%', '75%', '100%', '125%']);
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1.25, 1)).toBe(1.25);
    expect(stepZoom(0.75, -1)).toBe(0.5);
    expect(stepZoom(0.5, -1)).toBe(0.5);
  });

  it('steps from 100% when the zoom is not one of the steps', () => {
    expect(stepZoom(0.9, 1)).toBe(1.25);
  });
});

describe('centreScroll', () => {
  const box = { left: 100, top: 50, width: 400, height: 300, scrollLeft: 200, scrollTop: 0 };

  it('scrolls so the target is in the middle of the view', () => {
    // The target's centre is at (700, 400); the view's centre is at (300, 200).
    expect(centreScroll(box, { left: 650, top: 380, width: 100, height: 40 })).toEqual({
      left: 600,
      top: 200,
    });
  });

  it('never scrolls before the start', () => {
    expect(centreScroll(box, { left: 0, top: 0, width: 10, height: 10 })).toEqual({
      left: 0,
      top: 0,
    });
  });
});

describe('offsetFromCentre', () => {
  it('measures from the middle of the visible area to the middle of the target', () => {
    const box = { left: 100, top: 50, width: 400, height: 300, scrollLeft: 0, scrollTop: 0 };
    expect(offsetFromCentre(box, { left: 250, top: 150, width: 100, height: 100 })).toEqual({
      x: 0,
      y: 0,
    });
    expect(offsetFromCentre(box, { left: 0, top: 0, width: 20, height: 20 })).toEqual({
      x: -290,
      y: -190,
    });
  });
});

describe('scrollKeepingAnchor', () => {
  it('puts the anchor back at its old offset from the middle, scaled by the zoom', () => {
    // The anchor was 100px right of the middle; at double size it should be 200px right. After
    // the zoom it's 500px right at scroll 300, so scroll 300px further.
    expect(
      scrollKeepingAnchor({ left: 300, top: 0 }, { x: 100, y: 0 }, { x: 500, y: 0 }, 2),
    ).toEqual({ left: 600, top: 0 });
    // Zooming out: it was 80px above the middle, should now be 40px above, and is 120px above.
    expect(
      scrollKeepingAnchor({ left: 0, top: 400 }, { x: 0, y: -80 }, { x: 0, y: -120 }, 0.5),
    ).toEqual({ left: 0, top: 320 });
  });

  it('never scrolls before the start', () => {
    expect(
      scrollKeepingAnchor({ left: 10, top: 10 }, { x: 0, y: 0 }, { x: -50, y: -50 }, 1),
    ).toEqual({
      left: 0,
      top: 0,
    });
  });
});

describe('describeTeam', () => {
  it('says how many people someone leads, and how many directly when that differs', () => {
    expect(describeTeam(0, 0)).toBe('No reports');
    expect(describeTeam(3, 3)).toBe('Leads 3');
    expect(describeTeam(1, 1)).toBe('Leads 1');
    expect(describeTeam(12, 3)).toBe('Leads 12 (3 direct)');
  });
});
