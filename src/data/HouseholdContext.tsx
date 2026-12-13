import { forgetAll } from '../lib/screenCache';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { fetchAll } from '../lib/fetchAll';

/** Every row of a query (paged past Supabase's 1000-row cap), in the { data, error } shape of a normal query. */
type Ranged = { range: (a: number, b: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> };
async function pagedResult(query: () => Ranged): Promise<{ data: unknown[]; error: Error | null }> {
  try {
    return { data: await fetchAll((a, b) => query().range(a, b)), error: null };
  } catch (e) {
    return { data: [], error: e as Error };
  }
}
import type { Category, Household, Item, ListEntry, Location, Meal, Member } from './types';

type Status = 'loading' | 'signed-out' | 'no-household' | 'ready' | 'error';

interface HouseholdState {
  status: Status;
  error: string | null;
  session: Session | null;
  household: Household | null;
  me: Member | null;
  members: Member[];
  categories: Category[];
  locations: Location[];
  items: Item[];
  entries: ListEntry[];
  /** Meals from three weeks ago onwards. */
  meals: Meal[];
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Optimistic local updates; the server write happens in data/actions.ts. */
  setEntries: React.Dispatch<React.SetStateAction<ListEntry[]>>;
  setItems: React.Dispatch<React.SetStateAction<Item[]>>;
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>;
  setLocations: React.Dispatch<React.SetStateAction<Location[]>>;
  setHousehold: React.Dispatch<React.SetStateAction<Household | null>>;
  setMeals: React.Dispatch<React.SetStateAction<Meal[]>>;
}

const Ctx = createContext<HouseholdState | null>(null);

export function useHousehold(): HouseholdState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useHousehold must be used inside <HouseholdProvider>');
  return v;
}

/** Convenience for screens that only render once a household is loaded. */
export function useReadyHousehold() {
  const h = useHousehold();
  if (!h.household || !h.me) throw new Error('Household not loaded');
  return { ...h, household: h.household, me: h.me };
}

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [me, setMe] = useState<Member | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [entries, setEntries] = useState<ListEntry[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);

  // Auth session
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  const reload = useCallback(async () => {
    if (!supabase || !userId) return;
    setError(null);
    try {
      const { data: mine, error: mErr } = await supabase
        .from('household_members')
        .select('household_id, user_id, display_name')
        .eq('user_id', userId)
        .order('joined_at')
        .limit(1);
      if (mErr) throw mErr;
      const membership = (mine?.[0] as Member | undefined) ?? null;
      if (!membership) {
        setMe(null);
        setHousehold(null);
        setStatus('no-household');
        return;
      }
      const hid = membership.household_id;
      const since = new Date(Date.now() - 21 * 86400_000);
      const sinceDay = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-${String(since.getDate()).padStart(2, '0')}`;
      const [h, mem, cats, locs, its, ents, mls] = await Promise.all([
        supabase.from('households').select('*').eq('id', hid).single(),
        supabase.from('household_members').select('household_id, user_id, display_name').eq('household_id', hid),
        supabase.from('categories').select('*').eq('household_id', hid).order('sort'),
        supabase.from('locations').select('*').eq('household_id', hid).order('sort'),
        pagedResult(() => supabase!.from('items').select('*').eq('household_id', hid).order('name').order('id')),
        pagedResult(() => supabase!.from('list_entries').select('*').eq('household_id', hid).order('sort').order('id')),
        supabase.from('meals').select('*').eq('household_id', hid).neq('status', 'saved').gte('date', sinceDay).order('date'),
      ]);
      for (const r of [h, mem, cats, locs, its, ents, mls]) if (r.error) throw r.error;
      setMe(membership);
      setHousehold(h.data as Household);
      setMembers((mem.data ?? []) as Member[]);
      setCategories((cats.data ?? []) as Category[]);
      setLocations((locs.data ?? []) as Location[]);
      setItems((its.data ?? []) as Item[]);
      setEntries((ents.data ?? []) as ListEntry[]);
      setMeals((mls.data ?? []) as Meal[]);
      setStatus('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
      setStatus('error');
    }
  }, [userId]);

  useEffect(() => {
    if (!supabase || !authReady) return;
    if (!userId) {
      setStatus('signed-out');
      return;
    }
    setStatus('loading');
    void reload();
  }, [authReady, userId, reload]);

  // Live updates from the other phone.
  const hid = household?.id;
  useEffect(() => {
    if (!supabase || !hid) return;
    const client = supabase;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), 300);
    };
    const channel = client.channel(`household:${hid}`);
    for (const table of ['list_entries', 'items', 'categories', 'locations', 'meals']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${hid}` }, schedule);
    }
    channel.subscribe();
    const onVisible = () => document.visibilityState === 'visible' && schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      void client.removeChannel(channel);
    };
  }, [hid, reload]);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
    forgetAll();
    setHousehold(null);
    setMe(null);
  }, []);

  const value = useMemo<HouseholdState>(
    () => ({
      status, error, session, household, me, members, categories, locations, items, entries, meals, reload, signOut,
      setEntries, setItems, setCategories, setLocations, setHousehold, setMeals,
    }),
    [status, error, session, household, me, members, categories, locations, items, entries, meals, reload, signOut],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
