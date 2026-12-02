import { getNodesBounds } from '@xyflow/react';
import { toPng, toSvg } from 'html-to-image';
import { parseDoc } from './doc';
import { useApp } from './store';
import { confirmDiscard, toast } from './ui';

export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const FILTER = [{ name: 'Flowcraft diagram', extensions: ['json'] }];

function browserDownload(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openDiagram() {
  const s = useApp.getState();
  if (s.dirty && !(await confirmDiscard())) return;
  try {
    if (isTauri()) {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const { readTextFile } = await import('@tauri-apps/plugin-fs');
      const path = await open({ multiple: false, directory: false, filters: FILTER });
      if (typeof path !== 'string') return;
      s.loadDoc(parseDoc(await readTextFile(path)), path);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        useApp.getState().loadDoc(parseDoc(await f.text()), f.name);
      } catch (e) {
        toast('Could not open file: ' + (e as Error).message, 'error');
      }
    };
    input.click();
  } catch (e) {
    toast('Could not open file: ' + (e as Error).message, 'error');
  }
}

export async function saveDiagram(saveAs = false) {
  const s = useApp.getState();
  const text = JSON.stringify(s.toDoc(), null, 2);
  try {
    if (isTauri()) {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const { writeTextFile } = await import('@tauri-apps/plugin-fs');
      const pick = (suggested: string | null) => save({ filters: FILTER, defaultPath: suggested ?? 'diagram.flow.json' });
      let path = s.filePath;
      let picked = false;
      if (!path || saveAs) {
        path = await pick(path);
        if (!path) return;
        picked = true;
      }
      try {
        await writeTextFile(path, text);
      } catch (e) {
        // File access is granted per session by the dialog: a path restored after a restart, or set by an
        // agent, has to be confirmed in the dialog once.
        if (picked) throw e;
        path = await pick(path);
        if (!path) return;
        await writeTextFile(path, text);
      }
      s.setFilePath(path);
      s.markSaved();
      toast(`Saved ${path.split(/[\\/]/).pop()}`);
      return;
    }
    browserDownload(s.filePath?.split('/').pop() || 'diagram.flow.json', text, 'application/json');
    s.markSaved();
  } catch (e) {
    toast('Could not save: ' + (e as Error).message, 'error');
  }
}

async function saveBinary(defaultName: string, ext: string, data: Uint8Array | string, mime: string) {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const fs = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: defaultName, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return;
    if (typeof data === 'string') await fs.writeTextFile(path, data);
    else await fs.writeFile(path, data);
    return;
  }
  browserDownload(defaultName, data as BlobPart, mime);
}

/** Render the whole diagram to a data URL. */
export async function renderDiagram(kind: 'png' | 'svg', pixelRatio = 2): Promise<string | null> {
  const nodes = useApp.getState().nodes;
  const el = document.querySelector<HTMLElement>('.react-flow__viewport');
  if (!el || !nodes.length) return null;
  const bounds = getNodesBounds(nodes);
  const pad = 60;
  const width = Math.ceil(bounds.width + pad * 2);
  const height = Math.ceil(bounds.height + pad * 2);
  const bg = getComputedStyle(document.body).getPropertyValue('--canvas').trim() || '#fff';
  // 1:1 scale, diagram bounds plus padding
  const opts = {
    backgroundColor: bg,
    width,
    height,
    pixelRatio,
    style: { width: `${width}px`, height: `${height}px`, transform: `translate(${pad - bounds.x}px, ${pad - bounds.y}px) scale(1)` },
    filter: (n: Node) => !(n instanceof HTMLElement && n.classList.contains('conn-dot')),
  };
  return kind === 'png' ? toPng(el, opts) : toSvg(el, opts);
}

export async function exportImage(kind: 'png' | 'svg') {
  try {
    const url = await renderDiagram(kind);
    if (!url) return;
    if (kind === 'png') {
      const bin = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
      await saveBinary('diagram.png', 'png', bin, 'image/png');
    } else {
      const svg = decodeURIComponent(url.slice(url.indexOf(',') + 1));
      await saveBinary('diagram.svg', 'svg', svg, 'image/svg+xml');
    }
  } catch (e) {
    toast('Export failed: ' + (e as Error).message, 'error');
  }
}

export async function exportCsv(name: string, header: string[], rows: (number | string)[][]) {
  const esc = (v: number | string) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v));
  const text = [header.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  await saveBinary(name, 'csv', text, 'text/csv');
}

// ---------- autosave ----------
const AUTOSAVE_KEY = 'flowcraft:autosave';

export function startAutosave() {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return useApp.subscribe((s, prev) => {
    if (s.nodes === prev.nodes && s.edges === prev.edges && s.settings === prev.settings && s.globals === prev.globals && s.colors === prev.colors)
      return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        const st = useApp.getState();
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ doc: st.toDoc(), path: st.filePath, dirty: st.dirty }));
      } catch {
        /* storage unavailable */
      }
    }, 800);
  });
}

export function restoreAutosave(): boolean {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return false;
    const { doc, path, dirty } = JSON.parse(raw);
    useApp.getState().loadDoc(parseDoc(JSON.stringify(doc)), path);
    if (dirty) useApp.setState({ dirty: true });
    return true;
  } catch {
    return false;
  }
}
