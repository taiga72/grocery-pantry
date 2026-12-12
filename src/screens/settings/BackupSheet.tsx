import { useState, type ChangeEvent } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useHousehold, useReadyHousehold } from '../../data/HouseholdContext';
import { backupSummary, makeBackup, parseBackup, restoreBackup, saveBackupFile, type Backup } from '../../data/backup';
import { forgetAll } from '../../lib/screenCache';

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Save everything to a file, or put a saved file back. */
export function BackupSheet({ onClose }: { onClose: () => void }) {
  const { household } = useReadyHousehold();
  const { reload } = useHousehold();
  const snack = useSnackbar();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<Backup | null>(null); // a fresh backup of what's here now, waiting to be saved
  const [picked, setPicked] = useState<Backup | null>(null); // a backup file chosen to restore
  const [savedFirst, setSavedFirst] = useState(false);

  async function prepare() {
    setError(null);
    setBusy('Gathering your data…');
    try {
      setReady(await makeBackup(household));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't make the backup. Check your connection.");
    } finally {
      setBusy(null);
    }
  }

  async function save(b: Backup) {
    setError(null);
    try {
      await saveBackupFile(b);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the file.");
      return false;
    }
  }

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      setPicked(parseBackup(await file.text()));
      setSavedFirst(false);
      if (!ready) void prepare();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.");
    }
  }

  async function restore() {
    if (!picked) return;
    setError(null);
    try {
      await restoreBackup(household.id, picked, setBusy);
      forgetAll();
      await reload();
      onClose();
      snack(`Restored your backup from ${when(picked.exported_at)}`);
    } catch (e) {
      setBusy(null);
      setError(`${e instanceof Error ? e.message : 'Something went wrong'}. Restore the copy you saved first to get back what you had.`);
    }
  }

  return (
    <BottomSheet title="Back up your data" onClose={busy ? () => {} : onClose}>
      {!picked && (
        <section className="backup-step">
          <p className="sheet-note" style={{ margin: 0 }}>
            Saves everything in Kusina to one file: your pantry, list, categories, receipts, prices and meals. Keep it in Files or Google Drive.
          </p>
          {ready ? (
            <>
              <p className="backup-step__summary">{backupSummary(ready)}</p>
              <button type="button" className="btn filled" onClick={() => void save(ready).then((ok) => ok && snack('Backup saved'))}>
                <Icon name="save" size={18} />Save backup file
              </button>
            </>
          ) : (
            <button type="button" className="btn filled" onClick={() => void prepare()} disabled={!!busy}>
              <Icon name="save" size={18} />{busy ?? 'Make a backup'}
            </button>
          )}
        </section>
      )}

      <section className="backup-step">
        <h3>Restore from a backup</h3>
        {!picked ? (
          <>
            <p className="sheet-note" style={{ margin: 0 }}>Replaces what's in Kusina now, for both of you, with what's in the file.</p>
            <label className="btn tonal backup-pick">
              <Icon name="history" size={18} />Choose a backup file
              <input type="file" accept="application/json,.json" onChange={(e) => void choose(e)} />
            </label>
          </>
        ) : (
          <>
            <p className="backup-step__summary">
              Backup from {when(picked.exported_at)}<br /><small>{backupSummary(picked)}</small>
            </p>
            <p className="sheet-note" style={{ margin: 0 }}>
              Everything in Kusina now is replaced with this backup. Save a copy of what you have now first, so you can go back.
            </p>
            {!savedFirst ? (
              <>
                <button type="button" className="btn filled" disabled={!ready || !!busy}
                  onClick={() => ready && void save(ready).then((ok) => ok && setSavedFirst(true))}>
                  <Icon name="save" size={18} />{ready ? 'Save a copy of what you have now' : busy ?? 'Getting a copy ready…'}
                </button>
                <button type="button" className="btn text" onClick={() => setSavedFirst(true)} disabled={!!busy}>Skip, I don't need a copy</button>
              </>
            ) : (
              <button type="button" className="btn danger-fill" onClick={() => void restore()} disabled={!!busy}>
                {busy ?? 'Replace with this backup'}
              </button>
            )}
            <button type="button" className="btn text" onClick={() => setPicked(null)} disabled={!!busy}>Cancel</button>
          </>
        )}
      </section>
      {error && <p className="error-text" role="alert">{error}</p>}
    </BottomSheet>
  );
}
