import { describe, expect, it } from 'vitest';
import { post } from '../../../test/announcements';
import { newestUnread } from './unreadAnnouncements';

describe('newestUnread', () => {
  it('is the newest unread post, pinned or not', () => {
    const old = post('p-old', { publishedAt: '2026-12-01T10:00:00.000000Z', isPinned: true });
    const newer = post('p-new', { publishedAt: '2026-12-14T10:00:00.000000Z' });
    const newestRead = post('p-read', { publishedAt: '2026-12-15T10:00:00.000000Z', isRead: true });
    expect(newestUnread([old, newestRead, newer])?.id).toBe('p-new');
  });

  it('is undefined when everything is read', () => {
    expect(newestUnread([post('p-1', { isRead: true })])).toBeUndefined();
    expect(newestUnread([])).toBeUndefined();
  });
});
