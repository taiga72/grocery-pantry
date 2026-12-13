/** What the iPhone share sheet sent to Kusina (KusinaShare extension -> ShareInboxPlugin), and what it opens. */

/** What ShareInbox.take() resolves with. `at` is Unix seconds; `url` is null when only photos were shared. */
export interface InboxNote { found: boolean; url?: string | null; images?: string[]; total?: number; at?: number }

export type SharePickup = { kind: 'link'; url: string } | { kind: 'photos'; images: string[]; tookFirst: boolean };

/** A share left in the inbox longer than this (e.g. by a sign-in that never finished) is dropped. */
export const SHARE_MAX_AGE_MS = 86_400_000;

const MAX_PHOTOS = 4;

/** What Kusina does with what the share sheet left: open it as a link or photos, or nothing (empty, stale, not a web page). */
export function decidePickup(note: InboxNote, now: Date, maxAgeMs = SHARE_MAX_AGE_MS): SharePickup | null {
  if (!note.found || !note.at || now.getTime() - note.at * 1000 > maxAgeMs) return null;
  const images = note.images ?? [];
  if (images.length) {
    return { kind: 'photos', images: images.slice(0, MAX_PHOTOS), tookFirst: Math.max(note.total ?? 0, images.length) > MAX_PHOTOS };
  }
  return note.url && /^https?:\/\//i.test(note.url) ? { kind: 'link', url: note.url } : null;
}
