import { describe, expect, it } from 'vitest';
import { feedMoment, postDateLine } from './postFormat';
import { announcementsHref, parseFeedFilter, withFeedFilter } from './useFeedParams';

const NOW = new Date('2026-12-15T19:00:00Z');
const params = (search: string) => new URLSearchParams(search);

describe('parseFeedFilter', () => {
  it.each([
    ['', true, 'ALL'],
    ['filter=unread', false, 'UNREAD'],
    ['filter=mine', true, 'MINE'],
    ['filter=mine', false, 'ALL'],
    ['filter=MINE', true, 'ALL'],
    ['filter=nonsense', true, 'ALL'],
  ] as const)('reads "%s" (can post: %s) as %s', (search, canPost, expected) => {
    expect(parseFeedFilter(params(search), canPost)).toBe(expected);
  });
});

describe('withFeedFilter', () => {
  it('sets the filter in lower case, and removes it for All, keeping other params', () => {
    expect(withFeedFilter(params('compose=new'), 'UNREAD').toString()).toBe(
      'compose=new&filter=unread',
    );
    expect(withFeedFilter(params('filter=mine&compose=new'), 'ALL').toString()).toBe('compose=new');
  });
});

describe('announcementsHref', () => {
  it('links to the feed or a post, keeping only the filter', () => {
    expect(announcementsHref(params(''))).toBe('/announcements');
    expect(announcementsHref(params('filter=unread&compose=new'), 'p-1')).toBe(
      '/announcements/p-1?filter=unread',
    );
  });
});

describe('postDateLine', () => {
  const published = {
    publishedAt: '2026-11-29T17:00:00Z',
    updatedAt: '2026-12-14T17:00:00Z',
    editedAt: null,
    isDraft: false,
  };

  it('says when it was posted, ignoring updatedAt (a pin isn’t an edit)', () => {
    expect(postDateLine(published, NOW)).toBe('Posted Nov 29');
  });

  it('adds when it was edited, from editedAt', () => {
    expect(postDateLine({ ...published, editedAt: '2026-11-30T17:00:00Z' }, NOW)).toBe(
      'Posted Nov 29 · Edited Nov 30',
    );
  });

  it('adds the year outside this one', () => {
    expect(postDateLine({ ...published, publishedAt: '2025-11-29T17:00:00Z' }, NOW)).toBe(
      'Posted Nov 29, 2025',
    );
  });

  it.each([
    ['2026-12-15T18:59:30Z', 'Draft · last saved just now'],
    ['2026-12-15T17:00:00Z', 'Draft · last saved 2h ago'],
    ['2026-11-01T17:00:00Z', 'Draft · last saved Nov 1'],
  ])('says when a draft saved at %s was last saved', (updatedAt, expected) => {
    expect(postDateLine({ publishedAt: null, updatedAt, editedAt: null, isDraft: true }, NOW)).toBe(
      expected,
    );
  });
});

describe('feedMoment', () => {
  it('is the publish time, or a draft’s last save', () => {
    expect(feedMoment({ publishedAt: 'P', updatedAt: 'U', isDraft: false })).toBe('P');
    expect(feedMoment({ publishedAt: null, updatedAt: 'U', isDraft: true })).toBe('U');
  });
});
