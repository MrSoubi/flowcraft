/**
 * Headless backend: same methods as the live app, operating on an in-memory document.
 * File I/O is injected so this module stays platform-neutral.
 */
import { emptyDoc, docToModel, parseDoc, type Doc } from '../doc';
import { runBatch } from '../engine/batch';
import { Simulator } from '../engine/sim';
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

export interface FileIO {
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
}

export function createHeadless(io: FileIO) {
  let doc: Doc = emptyDoc();
  let path: string | null = null;
  let dirty = false;
  let sim: Simulator | null = null;

  const ensureSim = () => (sim ??= new Simulator(structuredClone(docToModel(doc))));

  async function call(method: string, p: Record<string, unknown> = {}): Promise<unknown> {
    if (isEditOp(method)) {
      const { doc: next, result } = applyEdit(doc, method, p);
      doc = next;
      dirty = true;
      sim = null;
      return result;
    }
    switch (method) {
      case 'status':
        return {
          mode: 'headless',
          file: path,
          unsavedChanges: dirty,
          nodes: doc.nodes.length,
          connections: doc.edges.length,
          simulationStep: sim?.step ?? null,
          hint: path ? undefined : 'No file open: use open_diagram or new_diagram, and save_diagram to write it.',
        };
      case 'guide':
        return GUIDE;
      case 'get_diagram':
        return { file: path, unsavedChanges: dirty, ...describe(doc) };
      case 'list_templates':
        return templateList();
      case 'new_diagram':
        doc = emptyDoc();
        path = typeof p.path === 'string' ? p.path : null;
        dirty = true;
        sim = null;
        return { file: path };
      case 'open_diagram': {
        if (typeof p.path !== 'string') throw new ApiError('path is required');
        doc = parseDoc(await io.read(p.path));
        path = p.path;
        dirty = false;
        sim = null;
        return { file: path, nodes: doc.nodes.length, connections: doc.edges.length };
      }
      case 'save_diagram': {
        const target = typeof p.path === 'string' ? p.path : path;
        if (!target) throw new ApiError('No file path: pass path');
        await io.write(target, JSON.stringify(doc, null, 2));
        path = target;
        dirty = false;
        return { saved: target };
      }
      case 'run_simulation': {
        sim = new Simulator(structuredClone(docToModel(doc)), typeof p.seed === 'number' ? p.seed : doc.settings.seed);
        advanceSim(doc, sim, typeof p.steps === 'number' ? p.steps : doc.settings.maxSteps, p as ClickSpec);
        return runSummary(doc, sim, typeof p.points === 'number' ? p.points : 21);
      }
      case 'step_simulation': {
        const s = ensureSim();
        const before = snapshotValues(doc, s);
        applyPlayerValues(doc, s, p.playerValues as Record<string, number> | undefined);
        advanceSim(doc, s, typeof p.steps === 'number' ? p.steps : 1, { everyStep: p.click as string[] | undefined, autoPlay: !!p.autoPlay });
        return stepSummary(doc, s, before);
      }
      case 'reset_simulation':
        sim = null;
        return { reset: true };
      case 'run_batch': {
        const runs = Math.max(1, Math.min(20000, Math.floor(Number(p.runs ?? 500))));
        const model = structuredClone(docToModel(doc));
        return batchSummary(doc, runBatch(model, runs));
      }
      case 'get_selection':
      case 'screenshot':
        throw new ApiError(`${method} needs the Flowcraft app open (live mode).`);
      default:
        throw new ApiError(`Unknown method "${method}"`);
    }
  }

  return { call, getDoc: () => doc };
}
