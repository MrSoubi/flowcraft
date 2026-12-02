/**
 * Live backend: runs agent commands inside the open app, against the same store the human uses.
 * Edits become undoable steps; simulations play in the app's view and charts.
 */
import { parseDoc } from '../doc';
import { renderDiagram } from '../fileio';
import { computeView, useApp } from '../store';
import {
  ApiError,
  advanceSim,
  applyEdit,
  applyPlayerValues,
  batchSummary,
  describe,
  isEditOp,
  runSummary,
  snapshotValues,
  stepSummary,
  templateList,
  type ClickSpec,
} from './commands';
import { GUIDE } from './guide';

const S = () => useApp.getState();

function refresh() {
  const sim = S().sim;
  if (sim) useApp.setState({ view: computeView(sim) });
}

function waitForBatch(): Promise<void> {
  return new Promise((resolve) => {
    const unsub = useApp.subscribe((s) => {
      if (!s.batchRunning) {
        unsub();
        resolve();
      }
    });
  });
}

export async function handleLive(method: string, p: Record<string, unknown> = {}): Promise<unknown> {
  if (isEditOp(method)) {
    const { doc, result } = applyEdit(S().toDoc(), method, p);
    S().applyAgentDoc(doc);
    return result;
  }
  switch (method) {
    case 'status': {
      const s = S();
      return {
        mode: 'live',
        file: s.filePath,
        unsavedChanges: s.dirty,
        nodes: s.nodes.length,
        connections: s.edges.length,
        simulationStep: s.view?.step ?? null,
        selected: s.nodes.filter((n) => n.selected).map((n) => n.data.label),
      };
    }
    case 'guide':
      return GUIDE;
    case 'get_diagram':
      return { file: S().filePath, unsavedChanges: S().dirty, ...describe(S().toDoc()) };
    case 'list_templates':
      return templateList();
    case 'get_selection': {
      const s = S();
      const doc = s.toDoc();
      const full = describe(doc);
      const sel = new Set(s.nodes.filter((n) => n.selected).map((n) => n.id));
      const selE = new Set(s.edges.filter((e) => e.selected).map((e) => e.id));
      return {
        nodes: full.nodes.filter((n) => sel.has(n.id as string)),
        connections: full.connections.filter((c) => selE.has(c.id as string)),
        hint: sel.size || selE.size ? undefined : 'Nothing is selected in the app.',
      };
    }
    case 'screenshot': {
      const url = await renderDiagram('png', typeof p.scale === 'number' ? p.scale : 1);
      if (!url) throw new ApiError('The diagram is empty');
      return { __image: url.split(',')[1], mimeType: 'image/png' };
    }
    case 'new_diagram':
      if (S().dirty && !p.discardUnsaved)
        throw new ApiError('The app has unsaved changes. Save them first (save_diagram) or pass discardUnsaved: true.');
      S().newDoc();
      if (typeof p.path === 'string') S().setFilePath(p.path);
      return { file: S().filePath };
    case 'open_diagram': {
      if (typeof p.text !== 'string' || typeof p.path !== 'string') throw new ApiError('open_diagram needs path');
      if (S().dirty && !p.discardUnsaved)
        throw new ApiError('The app has unsaved changes. Save them first (save_diagram) or pass discardUnsaved: true.');
      S().loadDoc(parseDoc(p.text), p.path);
      return { file: p.path, nodes: S().nodes.length, connections: S().edges.length };
    }
    case 'save_diagram': {
      const target = typeof p.path === 'string' ? p.path : S().filePath;
      if (!target) throw new ApiError('The diagram has no file yet: pass path');
      return { path: target, text: JSON.stringify(S().toDoc(), null, 2) };
    }
    case '_saved':
      S().setFilePath(String(p.path));
      S().markSaved();
      return { saved: p.path };
    case 'run_simulation': {
      S().setPlaying(false);
      S().resetSim();
      if (typeof p.seed === 'number') {
        // a one-off seed for this run, without editing the diagram
        const model = S().toModel();
        const { Simulator } = await import('../engine/sim');
        useApp.setState({ sim: new Simulator(structuredClone(model), p.seed) });
      }
      const sim = S().ensureSim();
      const doc = S().toDoc();
      advanceSim(doc, sim, typeof p.steps === 'number' ? p.steps : doc.settings.maxSteps, p as ClickSpec);
      refresh();
      useApp.setState({ bottomTab: 'chart', bottomOpen: true });
      return runSummary(doc, sim, typeof p.points === 'number' ? p.points : 21);
    }
    case 'step_simulation': {
      S().setPlaying(false);
      const sim = S().ensureSim();
      const doc = S().toDoc();
      const before = snapshotValues(doc, sim);
      applyPlayerValues(doc, sim, p.playerValues as Record<string, number> | undefined);
      const clicks = new Set([...((p.click as string[] | undefined) ?? []), ...S().queued.map((id) => doc.nodes.find((n) => n.id === id)?.data.label ?? id)]);
      advanceSim(doc, sim, typeof p.steps === 'number' ? p.steps : 1, { everyStep: [...clicks], autoPlay: !!p.autoPlay });
      useApp.setState({ queued: [], actionsUsed: 0 });
      refresh();
      return stepSummary(doc, sim, before);
    }
    case 'reset_simulation':
      S().resetSim();
      return { reset: true };
    case 'run_batch': {
      if (S().batchRunning) throw new ApiError('A batch is already running in the app');
      const runs = Math.max(1, Math.min(20000, Math.floor(Number(p.runs ?? 500))));
      S().setBatchRuns(runs);
      const done = waitForBatch();
      S().startBatch();
      await done;
      const r = S().batchResult;
      if (!r) throw new ApiError('Batch did not produce a result');
      return batchSummary(S().toDoc(), r);
    }
    default:
      throw new ApiError(`Unknown method "${method}"`);
  }
}

/** Listen for API requests forwarded by the Tauri shell. */
let started = false;
const handled = new Set<number>();
export async function startLiveBridge() {
  if (started || !('__TAURI_INTERNALS__' in window)) return;
  started = true;
  const { listen } = await import('@tauri-apps/api/event');
  const { invoke } = await import('@tauri-apps/api/core');
  const unlisten = await listen<{ id: number; method: string; params: Record<string, unknown> }>('flowcraft://api', async (ev) => {
    const { id, method, params } = ev.payload;
    // Tauri can deliver one emit to both the window and its webview (same label): handle each id once.
    if (handled.has(id)) return;
    handled.add(id);
    if (handled.size > 500) handled.delete(handled.values().next().value!);
    let response: string;
    try {
      const result = await handleLive(method, params ?? {});
      response = JSON.stringify({ ok: true, result });
      if (!method.startsWith('_') && method !== 'status') S().setAgentActivity(method);
    } catch (e) {
      response = JSON.stringify({ ok: false, error: (e as Error).message });
      S().setAgentActivity(method, (e as Error).message);
    }
    await invoke('api_reply', { id, response });
  });
  import.meta.hot?.dispose(() => unlisten());
  await invoke('api_ready');
}
