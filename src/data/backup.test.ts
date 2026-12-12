import { describe, expect, it } from 'vitest';
import { BACKUP_TABLES, backupFileName, backupSummary, parseBackup, rowsFor, type Backup } from './backup';

const empty = () => Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])) as unknown as Backup['tables'];
const backup = (): Backup => ({
  app: 'kusina', version: 1, exported_at: '2026-12-12T18:00:00Z',
  household: { name: 'Home', monthly_budget: 10000, settings: {} },
  tables: { ...empty(), items: [{ id: 'a', household_id: 'old', name: 'Eggs' }, { id: 'b', household_id: 'old', name: 'Rice' }], meals: [{ id: 'm', household_id: 'old' }] },
});

describe('backups', () => {
  it('reads a backup file and refuses anything else', () => {
    expect(parseBackup(JSON.stringify(backup())).tables.items).toHaveLength(2);
    expect(() => parseBackup('not json')).toThrow("isn't a Kusina backup");
    expect(() => parseBackup(JSON.stringify({ app: 'other', tables: {} }))).toThrow("isn't a Kusina backup");
    expect(() => parseBackup(JSON.stringify({ ...backup(), version: 2 }))).toThrow('newer version');
    const missing = backup() as unknown as { tables: Record<string, unknown> };
    delete missing.tables.receipts;
    expect(() => parseBackup(JSON.stringify(missing))).toThrow('incomplete');
  });
  it('moves rows into the household being restored', () => {
    expect(rowsFor(backup(), 'items', 'new').map((r) => r.household_id)).toEqual(['new', 'new']);
  });
  it('summarises and names the file by Manila date', () => {
    expect(backupSummary(backup())).toBe('2 items · 0 receipts · 1 meal · 0 categories · 0 list entries');
    expect(backupFileName(new Date('2026-12-12T18:00:00Z'))).toBe('kusina-backup-2026-12-13.json');
  });
});
