/**
 * Backups: everything the household has in Kusina, saved as one JSON file, and put back from one.
 * Restoring replaces the household's data with the file's (both phones see it).
 */
import { supabase } from '../lib/supabase';
import type { Household } from './types';

/** Tables in the order they can be inserted (each only points at tables before it). */
export const BACKUP_TABLES = [
  'categories', 'locations', 'items', 'list_entries', 'trips', 'receipts', 'receipt_lines', 'price_history', 'barcodes', 'meals',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];
type Row = Record<string, unknown>;

export interface Backup {
  app: 'kusina';
  version: 1;
  exported_at: string;
  household: { name: string; monthly_budget: number; settings: Record<string, unknown> };
  tables: Record<BackupTable, Row[]>;
}

const LABELS: Partial<Record<BackupTable, [string, string]>> = {
  items: ['item', 'items'], list_entries: ['list entry', 'list entries'], receipts: ['receipt', 'receipts'], meals: ['meal', 'meals'],
  categories: ['category', 'categories'],
};

/** "142 items · 31 receipts · 58 meals · 14 categories · 6 list entries" */
export function backupSummary(b: Backup): string {
  return (['items', 'receipts', 'meals', 'categories', 'list_entries'] as const)
    .map((t) => { const n = b.tables[t].length; const [one, many] = LABELS[t]!; return `${n} ${n === 1 ? one : many}`; })
    .join(' · ');
}

/** Reads a backup file's text; throws a plain-English error when it isn't one. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Kusina backup.");
  }
  const b = data as Partial<Backup>;
  if (!b || b.app !== 'kusina' || !b.tables || typeof b.tables !== 'object') throw new Error("That file isn't a Kusina backup.");
  if (b.version !== 1) throw new Error('This backup is from a newer version of Kusina. Update the app and try again.');
  for (const t of BACKUP_TABLES) {
    if (!Array.isArray(b.tables[t])) throw new Error('This backup is incomplete, so nothing was changed.');
  }
  return b as Backup;
}

/** The backup's rows, moved into this household (a backup can come from another household). */
export function rowsFor(b: Backup, table: BackupTable, householdId: string): Row[] {
  return b.tables[table].map((r) => ({ ...r, household_id: householdId }));
}

export function backupFileName(at = new Date()): string {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(at);
  return `kusina-backup-${d}.json`;
}

function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

async function allRows(table: BackupTable, householdId: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const page = check(await db().from(table).select('*').eq('household_id', householdId).range(from, from + 999)) as Row[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

export async function makeBackup(household: Household): Promise<Backup> {
  const tables = {} as Record<BackupTable, Row[]>;
  for (const t of BACKUP_TABLES) tables[t] = await allRows(t, household.id);
  return {
    app: 'kusina',
    version: 1,
    exported_at: new Date().toISOString(),
    household: { name: household.name, monthly_budget: Number(household.monthly_budget), settings: household.settings ?? {} },
    tables,
  };
}

/** Replaces the household's data with the backup: removes what's there now, then puts the backup's rows back. */
export async function restoreBackup(householdId: string, b: Backup, onStep?: (text: string) => void) {
  onStep?.('Clearing current data…');
  for (const t of [...BACKUP_TABLES].reverse()) check(await db().from(t).delete().eq('household_id', householdId));
  for (const t of BACKUP_TABLES) {
    const rows = rowsFor(b, t, householdId);
    onStep?.(`Restoring ${t.replace('_', ' ')}…`);
    for (let i = 0; i < rows.length; i += 500) check(await db().from(t).insert(rows.slice(i, i + 500)));
  }
  check(await db().from('households').update({ monthly_budget: b.household.monthly_budget, settings: b.household.settings }).eq('id', householdId));
}

/** Hands the file to the phone: the share sheet on iPhone (Save to Files), a download elsewhere. */
export async function saveBackupFile(b: Backup): Promise<void> {
  const name = backupFileName(new Date(b.exported_at));
  const file = new File([JSON.stringify(b)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw new Error('Not saved.');
      // fall through to a download
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** A nightly (or before-restore) copy kept online for 14 days; see supabase/migrations/20261213000000_snapshots.sql. */
export interface SnapshotInfo {
  id: string;
  created_at: string;
  reason: string;
  summary: Partial<Record<'items' | 'receipts' | 'meals' | 'categories' | 'list_entries', number>>;
}

/** Null when the snapshots table hasn't been set up in Supabase yet. */
export async function listSnapshots(householdId: string): Promise<SnapshotInfo[] | null> {
  const r = await db().from('snapshots').select('id, created_at, reason, summary').eq('household_id', householdId).order('created_at', { ascending: false }).limit(40);
  if (r.error) {
    if (/snapshots|does not exist|PGRST205|42P01/i.test(`${r.error.message} ${(r.error as { code?: string }).code ?? ''}`)) return null;
    throw new Error(r.error.message);
  }
  return (r.data ?? []) as SnapshotInfo[];
}

export async function loadSnapshot(id: string): Promise<Backup> {
  const row = check(await db().from('snapshots').select('data').eq('id', id).single()) as { data: unknown };
  return parseBackup(JSON.stringify(row.data));
}

/** Saves a snapshot of what's there now (before a restore). False when snapshots aren't set up. */
export async function snapshotNow(householdId: string, why = 'before restore'): Promise<boolean> {
  const r = await db().rpc('take_snapshot', { hid: householdId, why });
  return !r.error;
}

/** "item"/"items" words for a snapshot's counts. */
export function snapshotSummary(s: SnapshotInfo['summary']): string {
  const n = (k: keyof SnapshotInfo['summary'], one: string, many: string) => `${s[k] ?? 0} ${(s[k] ?? 0) === 1 ? one : many}`;
  return [n('items', 'item', 'items'), n('receipts', 'receipt', 'receipts'), n('meals', 'meal', 'meals')].join(' · ');
}
