import { describe, expect, it } from 'vitest';
import { decidePickup, shareNavigation, type InboxNote } from '../src/lib/shareInbox';

const now = new Date('2026-12-14T03:00:00Z');
const H = 3600;
const at = now.getTime() / 1000 - 60;
// Shaped like ShareInboxPlugin's resolve: url is null for a photo share, `at` is Unix seconds.
const note = (o: Partial<InboxNote>): InboxNote => ({ found: true, url: null, images: [], total: 0, at, ...o });

describe('what a share becomes', () => {
  it('nothing when the inbox is empty', () => {
    expect(decidePickup({ found: false }, now)).toBeNull();
  });
  it('nothing when it has no time, or is over a day old', () => {
    expect(decidePickup(note({ url: 'https://example.com/adobo', at: undefined }), now)).toBeNull();
    expect(decidePickup(note({ url: 'https://example.com/adobo', at: at - 25 * H }), now)).toBeNull();
  });
  it('a link that is under a day old', () => {
    expect(decidePickup(note({ url: 'https://example.com/adobo', at: at - 23 * H }), now)).toEqual({ kind: 'link', url: 'https://example.com/adobo' });
  });
  it('a web link', () => {
    expect(decidePickup(note({ url: 'https://example.com/adobo' }), now)).toEqual({ kind: 'link', url: 'https://example.com/adobo' });
  });
  it('nothing for a link that is not a web page', () => {
    expect(decidePickup(note({ url: 'file:///x.jpg' }), now)).toBeNull();
    expect(decidePickup(note({ url: 'ftp://x' }), now)).toBeNull();
  });
  it('up to 4 photos, read straight away', () => {
    expect(decidePickup(note({ images: ['a', 'b'], total: 2 }), now)).toEqual({ kind: 'photos', images: ['a', 'b'], tookFirst: false });
  });
  it('the first 4 of more photos, and says so', () => {
    expect(decidePickup(note({ images: ['a', 'b', 'c', 'd'], total: 6 }), now)).toEqual({ kind: 'photos', images: ['a', 'b', 'c', 'd'], tookFirst: true });
  });
  it('never more than 4, even if more arrive', () => {
    const got = decidePickup(note({ images: ['a', 'b', 'c', 'd', 'e', 'f'], total: 6 }), now);
    expect(got).toEqual({ kind: 'photos', images: ['a', 'b', 'c', 'd'], tookFirst: true });
  });
  it('photos win over a link shared with them', () => {
    expect(decidePickup(note({ url: 'https://example.com', images: ['a'], total: 1 }), now)).toEqual({ kind: 'photos', images: ['a'], tookFirst: false });
  });
  it('no total means nothing was left out', () => {
    expect(decidePickup(note({ images: ['a'], total: undefined }), now)).toEqual({ kind: 'photos', images: ['a'], tookFirst: false });
  });
});

describe('where a share goes', () => {
  const share = { id: 1, url: 'https://example.com/adobo' };
  it('opens Your dishes from anywhere else', () => {
    expect(shareNavigation('/', null, share)).toEqual({ state: { share }, replace: false });
  });
  it('replaces Your dishes when it is already open, keeping what it was opened over', () => {
    const background = { pathname: '/meals' };
    expect(shareNavigation('/meals/dishes', { background }, share)).toEqual({ state: { background, share }, replace: true });
  });
  it('replaces Your dishes opened with no other state', () => {
    expect(shareNavigation('/meals/dishes', null, share)).toEqual({ state: { share }, replace: true });
  });
});
