/**
 * /api/push — phone notifications (Web Push).
 *
 *   GET                                   → { publicKey }  the key phones subscribe with
 *   POST { action: 'test' }  + user token → sends "notifications work" to the caller's phones
 *   POST { action: 'run' }   + x-cron-secret header → hourly job (Supabase pg_cron): each household
 *        gets its once-a-day notification in the hour it chose (expiring, low stock, shopping day, tonight's meal).
 *
 * Needs SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in Vercel. The VAPID keys and the cron secret
 * are kept in the app_secrets table, which only the server can read; the keys are made on first use.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { buildDigest, localNow, sendHour, type Digest } from '../src/data/digest.js';
import { DEFAULT_NOTIFICATIONS, type NotificationSettings } from '../src/data/pantry.js';
import type { Household, Item, ListEntry, Meal } from '../src/data/types';

class PushError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function env() {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon) throw new PushError(500, 'The server is missing its Supabase settings.');
  if (!secret) throw new PushError(503, 'Notifications are not set up yet: add SUPABASE_SECRET_KEY in Vercel and redeploy.');
  if (!isSecretKey(secret)) {
    throw new PushError(503, 'SUPABASE_SECRET_KEY in Vercel is the public key. Paste the secret key (sb_secret_…) instead and redeploy.');
  }
  return { url, anon, secret };
}

/** True for a Supabase secret key (sb_secret_…) or a legacy service_role JWT, false for the publishable/anon key. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  if (key.startsWith('sb_publishable_')) return false;
  const part = key.split('.')[1];
  if (!part) return true; // unknown format: let Supabase decide
  try {
    const claims = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return claims.role === 'service_role';
  } catch {
    return true;
  }
}

function admin(): SupabaseClient {
  const { url, secret } = env();
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function secretValue(db: SupabaseClient, key: string): Promise<string | null> {
  const { data, error } = await db.from('app_secrets').select('value').eq('key', key).maybeSingle();
  if (error) {
    const hint = /permission denied/i.test(error.message)
      ? 'Run phase6-fix-server-access.sql in the Supabase SQL Editor'
      : 'Run the Phase 6 SQL in Supabase first';
    throw new PushError(503, `${hint} (${error.message}).`);
  }
  return (data?.value as string | undefined) ?? null;
}

/** The VAPID key pair, made once and kept in app_secrets. */
export async function vapidKeys(db: SupabaseClient): Promise<{ publicKey: string; privateKey: string }> {
  const pub = await secretValue(db, 'vapid_public');
  const priv = await secretValue(db, 'vapid_private');
  if (pub && priv) return { publicKey: pub, privateKey: priv };
  const keys = webpush.generateVAPIDKeys();
  // ignoreDuplicates: if two requests race, the first pair wins and is read back.
  await db.from('app_secrets').upsert(
    [{ key: 'vapid_public', value: keys.publicKey }, { key: 'vapid_private', value: keys.privateKey }],
    { onConflict: 'key', ignoreDuplicates: true },
  );
  const again = { publicKey: (await secretValue(db, 'vapid_public'))!, privateKey: (await secretValue(db, 'vapid_private'))! };
  return again.publicKey && again.privateKey ? again : keys;
}

interface Sub {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Sends to each subscription; ones the push service says are gone (404/410) are removed. */
export async function sendAll(
  db: SupabaseClient,
  subs: Sub[],
  payload: Digest & { tag?: string },
  keys: { publicKey: string; privateKey: string },
  subject: string,
  send: typeof webpush.sendNotification = webpush.sendNotification,
): Promise<{ sent: number; removed: number }> {
  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
          vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
          TTL: 60 * 60 * 6,
          urgency: 'normal',
        });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.id);
        else console.error('push failed', code, (e as Error).message);
      }
    }),
  );
  if (gone.length) await db.from('push_subscriptions').delete().in('id', gone);
  return { sent, removed: gone.length };
}

async function caller(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new PushError(401, 'Please sign in again.');
  const { url, anon } = env();
  const sb = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) throw new PushError(401, 'Please sign in again.');
  return data.user.id;
}

function subjectFor(request: Request) {
  return `https://${new URL(request.url).host}`;
}

/** One household's daily notification, if this is its hour and it hasn't gone out today. */
export async function runHousehold(
  db: SupabaseClient,
  h: Pick<Household, 'id' | 'timezone' | 'settings'>,
  at: Date,
  deliver: (subs: Sub[], d: Digest) => Promise<unknown>,
): Promise<'not-now' | 'nothing' | 'no-phones' | 'already' | 'sent'> {
  const settings: NotificationSettings = { ...DEFAULT_NOTIFICATIONS, ...((h.settings?.notifications as Partial<NotificationSettings>) ?? {}) };
  const now = localNow(at, h.timezone || 'Asia/Manila');
  if (now.hour !== sendHour(settings)) return 'not-now';
  const subs = ((await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('household_id', h.id)).data ?? []) as Sub[];
  if (!subs.length) return 'no-phones';
  const [items, entries, meals] = await Promise.all([
    db.from('items').select('*').eq('household_id', h.id).eq('archived', false),
    db.from('list_entries').select('*').eq('household_id', h.id).is('checked_at', null),
    db.from('meals').select('*').eq('household_id', h.id).neq('status', 'saved').eq('date', now.day),
  ]);
  const digest = buildDigest(
    { items: (items.data ?? []) as Item[], entries: (entries.data ?? []) as ListEntry[], meals: (meals.data ?? []) as Meal[], settings },
    now,
  );
  if (!digest) return 'nothing';
  // One per household per day, even if the job runs twice in the hour.
  const { data: first } = await db.from('push_sent').upsert({ household_id: h.id, day: now.day }, { onConflict: 'household_id,day', ignoreDuplicates: true }).select();
  if (!first?.length) return 'already';
  await deliver(subs, digest);
  return 'sent';
}

export async function GET(): Promise<Response> {
  try {
    const keys = await vapidKeys(admin());
    return json({ publicKey: keys.publicKey });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as { action?: string };
    const db = admin();
    if (body.action === 'run') {
      const expected = await secretValue(db, 'cron_secret');
      if (!expected || request.headers.get('x-cron-secret') !== expected) throw new PushError(401, 'Not allowed.');
      const keys = await vapidKeys(db);
      const { data: households } = await db.from('households').select('id, timezone, settings');
      const at = new Date();
      const results: Record<string, string> = {};
      for (const h of (households ?? []) as Pick<Household, 'id' | 'timezone' | 'settings'>[]) {
        results[h.id] = await runHousehold(db, h, at, (subs, d) => sendAll(db, subs, { ...d, tag: 'kusina-daily' }, keys, subjectFor(request)));
      }
      return json({ ok: true, results });
    }
    if (body.action === 'test') {
      const userId = await caller(request);
      const keys = await vapidKeys(db);
      const subs = ((await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId)).data ?? []) as Sub[];
      if (!subs.length) throw new PushError(404, 'This phone isn’t signed up for notifications yet.');
      const r = await sendAll(db, subs, { title: 'Notifications are on', body: 'Kusina will remind you here once a day.', url: '/reminders', tag: 'kusina-test' }, keys, subjectFor(request));
      return json({ ok: true, ...r });
    }
    throw new PushError(400, 'Unknown action.');
  } catch (e) {
    return errorResponse(e);
  }
}

function errorResponse(e: unknown) {
  if (e instanceof PushError) return json({ error: e.message }, e.status);
  console.error('push failed', e);
  return json({ error: 'Something went wrong with notifications.' }, 500);
}
