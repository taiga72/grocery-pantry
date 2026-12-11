import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface SnackOptions {
  action?: { label: string; onClick: () => void };
  /** ms; default 5000 (long enough to reach Undo with a thumb). */
  duration?: number;
}
interface Snack extends SnackOptions {
  id: number;
  message: string;
}

const Ctx = createContext<(message: string, opts?: SnackOptions) => void>(() => {});

export const useSnackbar = () => useContext(Ctx);

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Snack | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nextId = useRef(1);

  const show = useCallback((message: string, opts: SnackOptions = {}) => {
    clearTimeout(timer.current);
    const s = { id: nextId.current++, message, ...opts };
    setSnack(s);
    timer.current = setTimeout(() => setSnack((cur) => (cur?.id === s.id ? null : cur)), opts.duration ?? 5000);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="snackbar-region" aria-live="polite">
        {snack && (
          <div key={snack.id} className="snackbar" role="status">
            <span>{snack.message}</span>
            {snack.action && (
              <button
                type="button"
                onClick={() => {
                  snack.action!.onClick();
                  setSnack(null);
                }}
              >
                {snack.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
