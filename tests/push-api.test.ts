import { describe, expect, it, vi } from 'vitest';
import { isSecretKey, runHousehold, sendAll } from '../api/push';

type Row = Record<string, unknown>;
/** Tiny stand-in for the Supabase client: enough for push.ts. */
function fakeDb(tables: Record<string, Row[]>) {
  const calls: string[] = [];
  const from = (t: string) => {
    const filters: [string, unknown][] = [];
    const not: [string, unknown][] = [];
    let op: 'select' | 'delete' | 'upsert' = 'select';
    let upsertRows: Row[] = [];
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      is: (k: string, v: unknown) => (filters.push([k, v]), q),
      neq: (k: string, v: unknown) => (not.push([k, v]), q),
      in: (k: string, v: unknown[]) => (filters.push([k, v]), q),
      delete: () => ((op = 'delete'), q),
      upsert: (rows: Row | Row[]) => ((op = 'upsert'), (upsertRows = Array.isArray(rows) ? rows : [rows]), q),
      then: (resolve: (r: { data: Row[] | null; error: null }) => void) => {
        const rows = tables[t] ?? (tables[t] = []);
        const match = (r: Row) => filters.every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v)) && not.every(([k, v]) => r[k] !== v);
        if (op === 'delete') {
          calls.push(`delete ${t}`);
          tables[t] = rows.filter((r) => !match(r));
          return resolve({ data: null, error: null });
        }
        if (op === 'upsert') {
          const fresh = upsertRows.filter((n) => !rows.some((r) => r.household_id === n.household_id && r.day === n.day));
          rows.push(...fresh);
          return resolve({ data: fresh, error: null });
        }
        resolve({ data: rows.filter(match), error: null });
      },
    };
    return q;
  };
  return { db: { from } as never, calls, tables };
}

const household = { id: 'h1', timezone: 'Asia/Manila', settings: { notifications: { dailySummaryTime: '09:00' } } };
const nineAm = new Date('2026-12-11T01:05:00Z');

describe('runHousehold', () => {
  const tables = () => ({
    push_subscriptions: [{ id: 's1', household_id: 'h1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a' }],
    items: [{ id: 'm', household_id: 'h1', name: 'Milk', location_id: 'Fridge', track_stock: true, stock_qty: 1, best_before: '2026-12-11', archived: false }],
    list_entries: [], meals: [], push_sent: [],
  });
  it('sends once, in the chosen hour', async () => {
    const { db } = fakeDb(tables());
    const deliver = vi.fn().mockResolvedValue(undefined);
    expect(await runHousehold(db, household, new Date('2026-12-11T00:05:00Z'), deliver)).toBe('not-now');
    expect(await runHousehold(db, household, nineAm, deliver)).toBe('sent');
    expect(deliver.mock.calls[0][1].title).toBe('Milk expires today');
    expect(await runHousehold(db, household, nineAm, deliver)).toBe('already');
    expect(deliver).toHaveBeenCalledTimes(1);
  });
  it('skips households without phones or news', async () => {
    const t = tables();
    expect(await runHousehold(fakeDb({ ...t, push_subscriptions: [] }).db, household, nineAm, vi.fn())).toBe('no-phones');
    expect(await runHousehold(fakeDb({ ...t, items: [] }).db, household, nineAm, vi.fn())).toBe('nothing');
  });
});

describe('sendAll', () => {
  it('removes phones the push service says are gone', async () => {
    const { db, tables } = fakeDb({ push_subscriptions: [{ id: 'ok' }, { id: 'old' }] });
    const send = vi.fn(async (sub: { endpoint: string }, _payload: string) => {
      if (sub.endpoint === 'e-old') throw Object.assign(new Error('gone'), { statusCode: 410 });
      return {} as never;
    });
    const r = await sendAll(db, [{ id: 'ok', endpoint: 'e-ok', p256dh: 'p', auth: 'a' }, { id: 'old', endpoint: 'e-old', p256dh: 'p', auth: 'a' }],
      { title: 't', body: 'b', url: '/' }, { publicKey: 'pub', privateKey: 'priv' }, 'https://x.test', send as never);
    expect(r).toEqual({ sent: 1, removed: 1 });
    expect(tables.push_subscriptions.map((s) => s.id)).toEqual(['ok']);
    expect(JSON.parse(send.mock.calls[0][1])).toEqual({ title: 't', body: 'b', url: '/' });
  });
});

describe('secret key check', () => {
  const jwt = (role: string) => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`;
  it('accepts the secret or service_role key and rejects the public one', () => {
    expect(isSecretKey('sb_secret_abc')).toBe(true);
    expect(isSecretKey('sb_publishable_abc')).toBe(false);
    expect(isSecretKey(jwt('service_role'))).toBe(true);
    expect(isSecretKey(jwt('anon'))).toBe(false);
  });
});
