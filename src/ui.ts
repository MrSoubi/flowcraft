import { create } from 'zustand';

/** Transient interface state: dialogs, toasts and inline editing. Not part of the document. */

export type DialogRequest =
  | { type: 'confirm'; title: string; message?: string; confirmLabel: string; danger?: boolean; resolve(ok: boolean): void }
  | { type: 'text'; title: string; label?: string; value: string; confirmLabel: string; resolve(v: string | null): void };

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'error';
}

interface UiState {
  dialog: DialogRequest | null;
  toasts: Toast[];
  /** Id of the node or connection whose label is being edited on the canvas. */
  editing: string | null;
  /** Diagram settings shown in the inspector even though something is selected. */
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  /** Height of the charts panel in px; null = default. */
  bottomHeight: number | null;
  theme: Theme;
  setEditing(id: string | null): void;
  setSettingsOpen(open: boolean): void;
  setShortcutsOpen(open: boolean): void;
  setBottomHeight(h: number): void;
  setTheme(t: Theme): void;
  dismissToast(id: number): void;
}

const BOTTOM_KEY = 'flowcraft:bottom-height';
const THEME_KEY = 'flowcraft:theme';

export type Theme = 'system' | 'light' | 'dark';

function readTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

/** 'system' leaves the choice to the OS setting; the others pin it with a root attribute the stylesheet reads. */
function applyTheme(t: Theme) {
  if (typeof document === 'undefined') return;
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}

function readNumber(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export const useUi = create<UiState>()((set, get) => ({
  dialog: null,
  toasts: [],
  editing: null,
  settingsOpen: false,
  shortcutsOpen: false,
  bottomHeight: readNumber(BOTTOM_KEY),
  theme: readTheme(),
  setEditing(editing) {
    set({ editing });
  },
  setSettingsOpen(settingsOpen) {
    set({ settingsOpen });
  },
  setShortcutsOpen(shortcutsOpen) {
    set({ shortcutsOpen });
  },
  setTheme(theme) {
    set({ theme });
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage unavailable: the choice lasts for this session */
    }
  },
  setBottomHeight(bottomHeight) {
    set({ bottomHeight });
    try {
      localStorage.setItem(BOTTOM_KEY, String(Math.round(bottomHeight)));
    } catch {
      /* storage unavailable: the size just is not remembered */
    }
  },
  dismissToast(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

/** Close any dialog already open, answering it as cancelled. */
function cancelOpen() {
  const d = useUi.getState().dialog;
  if (!d) return;
  if (d.type === 'confirm') d.resolve(false);
  else d.resolve(null);
}

export function askConfirm(title: string, opts: { message?: string; confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  cancelOpen();
  return new Promise((resolve) => {
    useUi.setState({
      dialog: {
        type: 'confirm',
        title,
        message: opts.message,
        confirmLabel: opts.confirmLabel ?? 'OK',
        danger: opts.danger,
        resolve: (ok) => {
          useUi.setState({ dialog: null });
          resolve(ok);
        },
      },
    });
  });
}

export function askText(title: string, opts: { label?: string; value?: string; confirmLabel?: string } = {}): Promise<string | null> {
  cancelOpen();
  return new Promise((resolve) => {
    useUi.setState({
      dialog: {
        type: 'text',
        title,
        label: opts.label,
        value: opts.value ?? '',
        confirmLabel: opts.confirmLabel ?? 'Save',
        resolve: (v) => {
          useUi.setState({ dialog: null });
          resolve(v);
        },
      },
    });
  });
}

/** Shared wording for the three places that can throw away unsaved work. */
export const confirmDiscard = () =>
  askConfirm('Discard unsaved changes?', { message: 'This diagram has changes that have not been saved.', confirmLabel: 'Discard', danger: true });

let nextToast = 1;

export function toast(message: string, kind: Toast['kind'] = 'info') {
  const id = nextToast++;
  useUi.setState({ toasts: [...useUi.getState().toasts.slice(-3), { id, message, kind }] });
  // errors stay until dismissed: they usually need reading
  if (kind === 'info') setTimeout(() => useUi.getState().dismissToast(id), 3200);
}

applyTheme(useUi.getState().theme);
