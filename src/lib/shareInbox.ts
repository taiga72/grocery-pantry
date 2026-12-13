/** What the iPhone share sheet sent to Kusina (KusinaShare extension -> ShareInboxPlugin), and what it opens. */

import { registerPlugin } from '@capacitor/core';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { isNativeApp } from './nativeAuth';
import { prepareFile, type PreparedImage } from './image';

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

// ---- In the app: pick the share up and open Your dishes with it ----

/** What Your dishes opens Add a recipe with. `id` changes with every share, so a new one opens even on Your dishes. */
export interface SharedRecipe { id: number; url?: string; images?: PreparedImage[]; tookFirst?: boolean }

/** Where a share goes: Your dishes, replacing it (and keeping what it was opened over) when it's already open. */
export function shareNavigation(path: string, state: unknown, share: SharedRecipe): { state: object; replace: boolean } {
  if (path !== '/meals/dishes') return { state: { share }, replace: false };
  return { state: { ...(state && typeof state === 'object' ? state : {}), share }, replace: true };
}

const ShareInbox = registerPlugin<{ take(): Promise<InboxNote> }>('ShareInbox');
let busy = false;

async function toImage(b64: string, i: number): Promise<PreparedImage> {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return prepareFile(new File([bytes], `shared-${i + 1}.jpg`, { type: 'image/jpeg' }));
}

/**
 * iPhone app only: on opening Kusina and on coming back to it, opens Add a recipe with anything shared to it.
 * `tell` shows a message (the app's snackbar) when a share can't be opened.
 */
export function useShareInbox(tell: (message: string) => void): void {
  const navigate = useNavigate();
  // Read when a share arrives, without re-running the effect on every screen change.
  const location = useLocation();
  const where = useRef(location);
  where.current = location;
  useEffect(() => {
    if (!isNativeApp()) return;
    const check = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const pick = decidePickup(await ShareInbox.take(), new Date());
        if (!pick) return;
        const share: SharedRecipe = pick.kind === 'link'
          ? { id: Date.now(), url: pick.url }
          : { id: Date.now(), images: await Promise.all(pick.images.map(toImage)), tookFirst: pick.tookFirst };
        const to = shareNavigation(where.current.pathname, where.current.state, share);
        navigate('/meals/dishes', to);
      } catch (e) {
        console.warn('Share not opened:', e);
        tell("Couldn't open what you shared. Share it to Kusina again.");
      } finally {
        busy = false;
      }
    };
    void check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [navigate, tell]);
}
