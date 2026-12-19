import { describe, expect, it } from 'vitest';
import {
  canCreate,
  canDelete,
  canEdit,
  canPin,
  canSee,
  type AnnouncementTarget,
  type AnnouncementViewer,
} from './permissions';

const jordan: AnnouncementViewer = { id: 'jordan', role: 'MANAGER' };
const marcus: AnnouncementViewer = { id: 'marcus', role: 'MANAGER' };
const priya: AnnouncementViewer = { id: 'priya', role: 'ADMIN' };
const sam: AnnouncementViewer = { id: 'sam', role: 'EMPLOYEE' };

const published = (authorId: string): AnnouncementTarget => ({
  authorId,
  publishedAt: new Date('2026-12-10T17:00:00Z'),
});
const draft = (authorId: string): AnnouncementTarget => ({ authorId, publishedAt: null });

describe('canCreate', () => {
  it('lets managers and admins post, not employees', () => {
    expect([jordan, priya, sam].map(canCreate)).toEqual([true, true, false]);
  });
});

describe('announcement permissions', () => {
  // [who, post, see, edit, pin, delete]
  it.each<[string, AnnouncementViewer, AnnouncementTarget, boolean, boolean, boolean, boolean]>([
    ['the author, on their published post', jordan, published('jordan'), true, true, true, true],
    ['the author, on their draft', jordan, draft('jordan'), true, true, false, true],
    ['an admin, on a manager’s published post', priya, published('jordan'), true, true, true, true],
    ['an admin, on a manager’s draft', priya, draft('jordan'), false, false, false, false],
    ['an admin, on their own draft', priya, draft('priya'), true, true, false, true],
    ['another manager, on a post', marcus, published('jordan'), true, false, false, false],
    ['another manager, on a draft', marcus, draft('jordan'), false, false, false, false],
    ['an employee, on a published post', sam, published('jordan'), true, false, false, false],
    ['an employee, on a draft', sam, draft('jordan'), false, false, false, false],
  ])('%s', (_name, viewer, post, see, edit, pin, remove) => {
    expect({
      see: canSee(viewer, post),
      edit: canEdit(viewer, post),
      pin: canPin(viewer, post),
      delete: canDelete(viewer, post),
    }).toEqual({ see, edit, pin, delete: remove });
  });

  it("keeps an author's rights on a published post even if their role drops to employee", () => {
    const demoted: AnnouncementViewer = { id: 'jordan', role: 'EMPLOYEE' };
    expect(canEdit(demoted, published('jordan'))).toBe(true);
    expect(canCreate(demoted)).toBe(false);
  });
});
