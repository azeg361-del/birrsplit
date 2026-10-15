import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

// In-app replacement for window.confirm(), which some in-app browsers
// (Telegram, embedded webviews) silently block by always returning false.
// With `choices`, the person must also pick one option; the result is its value.

type Choice = { value: string; label: string; hint?: string };
type Options = { title: string; message?: string; confirmLabel?: string; danger?: boolean; choices?: Choice[] };
type Pending = Options & { resolve: (result: string | null) => void };

type Ask = (o: Options) => Promise<string | null>;
const ConfirmContext = createContext<Ask | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  const ask = useCallback<Ask>(
    (o) =>
      new Promise((resolve) => {
        setPicked(null);
        setPending({ ...o, resolve });
      }),
    [],
  );

  const close = (result: string | null) => {
    pending?.resolve(result);
    setPending(null);
  };

  useEffect(() => {
    if (!pending) return;
    if (!pending.choices) okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const needsChoice = Boolean(pending?.choices?.length);
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {pending && (
        <div className="modal-backdrop" onClick={() => close(null)}>
          <div
            className="modal card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="confirm-title" className="modal-title">
              {pending.title}
            </h2>
            {pending.message && <p className="muted">{pending.message}</p>}
            {needsChoice && (
              <div className="choices" role="radiogroup" aria-label="Options">
                {pending.choices!.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    role="radio"
                    aria-checked={picked === c.value}
                    className={`choice ${picked === c.value ? 'on' : ''}`}
                    onClick={() => setPicked(c.value)}
                  >
                    <span className="choice-label">{c.label}</span>
                    {c.hint && <span className="choice-hint">{c.hint}</span>}
                  </button>
                ))}
              </div>
            )}
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => close(null)}>
                Cancel
              </button>
              <button
                ref={okRef}
                className={`btn ${pending.danger ? 'btn-danger' : 'btn-primary'}`}
                disabled={needsChoice && !picked}
                onClick={() => close(needsChoice ? picked : 'ok')}
              >
                {pending.confirmLabel ?? 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

/** Yes/no confirmation: resolves true when confirmed. */
export function useConfirm() {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('useConfirm must be used inside ConfirmProvider');
  return useCallback((o: Omit<Options, 'choices'>) => ask(o).then((r) => r !== null), [ask]);
}

/** Pick-one confirmation: resolves the chosen value, or null if cancelled. */
export function useChoose() {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('useChoose must be used inside ConfirmProvider');
  return ask;
}
