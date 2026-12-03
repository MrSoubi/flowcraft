import { useEffect, useRef, useState } from 'react';
import { useUi, type DialogRequest } from '../ui';

function Dialog({ d }: { d: DialogRequest }) {
  const [text, setText] = useState(d.type === 'text' ? d.value : '');
  const input = useRef<HTMLInputElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const restore = useRef<Element | null>(null);

  useEffect(() => {
    restore.current = document.activeElement;
    if (d.type === 'text') input.current?.select();
    else primary.current?.focus();
    return () => (restore.current as HTMLElement | null)?.focus?.();
  }, [d]);

  const cancel = () => (d.type === 'confirm' ? d.resolve(false) : d.resolve(null));
  const accept = () => {
    if (d.type === 'confirm') d.resolve(true);
    else if (text.trim()) d.resolve(text.trim());
  };

  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && cancel()}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onSubmit={(e) => {
          e.preventDefault();
          accept();
        }}
        onKeyDown={(e) => {
          // keep app shortcuts (Esc = reset run, Space = play…) from firing behind the dialog
          e.stopPropagation();
          if (e.key === 'Escape') cancel();
        }}
      >
        <h2 id="dialog-title">{d.title}</h2>
        {d.type === 'confirm' && d.message && <p className="muted">{d.message}</p>}
        {d.type === 'text' && (
          <label className="field">
            {d.label && <span className="field-label">{d.label}</span>}
            <input ref={input} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          </label>
        )}
        <div className="dialog-actions">
          <button type="button" onClick={cancel}>
            Cancel
          </button>
          <button
            ref={primary}
            type="submit"
            className={d.type === 'confirm' && d.danger ? 'primary destructive' : 'primary'}
            disabled={d.type === 'text' && !text.trim()}
          >
            {d.confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

const SHORTCUTS: [string, [string, string][]][] = [
  [
    'Diagram',
    [
      ['F2 or double-click', 'Rename a node or edit a connection'],
      ['Drag to empty canvas', 'Connect to a new node'],
      ['R / S', 'Draw resource / state connections'],
      ['Delete', 'Remove the selection'],
      ['Shift + drag', 'Select an area'],
      ['Ctrl+C / Ctrl+V', 'Copy / paste'],
      ['Ctrl+D', 'Duplicate'],
      ['Ctrl+A', 'Select all'],
      ['Ctrl+Z / Ctrl+Y', 'Undo / redo'],
      ['F', 'Fit the diagram in view'],
    ],
  ],
  [
    'Simulation',
    [
      ['Space', 'Play / pause'],
      ['Enter or .', 'Step (end turn)'],
      ['Esc', 'Reset the run'],
    ],
  ],
  [
    'File',
    [
      ['Ctrl+O', 'Open'],
      ['Ctrl+S', 'Save'],
      ['Ctrl+Shift+S', 'Save as'],
      ['?', 'Show this list'],
    ],
  ],
];

function Shortcuts({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="dialog wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
      >
        <h2 id="shortcuts-title">Keyboard shortcuts</h2>
        <div className="shortcut-groups">
          {SHORTCUTS.map(([group, rows]) => (
            <section key={group}>
              <h3>{group}</h3>
              <dl>
                {rows.map(([keys, what]) => (
                  <div key={keys}>
                    <dt>
                      <kbd>{keys}</kbd>
                    </dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <div className="dialog-actions">
          <button ref={close} className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export function DialogHost() {
  const dialog = useUi((s) => s.dialog);
  const shortcutsOpen = useUi((s) => s.shortcutsOpen);
  const setShortcutsOpen = useUi((s) => s.setShortcutsOpen);
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismissToast);
  return (
    <>
      {dialog && <Dialog key={dialog.title} d={dialog} />}
      {shortcutsOpen && !dialog && <Shortcuts onClose={() => setShortcutsOpen(false)} />}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.message}</span>
            <button className="icon" onClick={() => dismiss(t.id)} title="Dismiss" aria-label="Dismiss">
              ×
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
