/**
 * Words for an error that a person can act on. A dropped connection or a database
 * error (which has a code, like "23505" or "PGRST301") reads as a plain sentence;
 * messages the app wrote itself pass through unchanged.
 */
export function errorText(e: unknown, fallback = "Couldn't save that. Try again in a moment."): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/failed to fetch|load failed|networkerror|network request failed|fetch failed|timed? ?out/i.test(msg)) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  const code = typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code ?? '') : '';
  if (code || !msg.trim()) return fallback;
  return msg;
}
