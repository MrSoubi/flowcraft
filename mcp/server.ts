/**
 * Flowcraft MCP server (stdio).
 *
 * Live mode: when the Flowcraft app is running, every call is forwarded to it (edits appear in the window,
 * are undoable, simulations play in its charts). Headless mode: otherwise, calls run on an in-memory
 * document that is read from / written to .flow.json files.
 *
 * FLOWCRAFT_MODE=auto (default) | live | headless
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import pkg from '../package.json';
import { NODE_KINDS } from '../src/api/commands';
import { createHeadless } from '../src/api/headless';

const MODE = (process.env.FLOWCRAFT_MODE ?? 'auto').toLowerCase();
const VERSION: string = pkg.version;

const headless = createHeadless({
  read: (p) => readFile(p, 'utf8'),
  write: (p, text) => writeFile(p, text, 'utf8'),
});

// ---------------- live connection ----------------

interface LiveTarget {
  port: number;
  token: string;
}

function discoveryPath() {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return join(base, 'flowcraft', 'api.json');
}

let cached: { at: number; target: LiveTarget | null } | null = null;

async function liveTarget(): Promise<LiveTarget | null> {
  if (MODE === 'headless') return null;
  if (cached && Date.now() - cached.at < 3000) return cached.target;
  let target: LiveTarget | null = null;
  try {
    const info = JSON.parse(await readFile(discoveryPath(), 'utf8'));
    const res = await fetch(`http://127.0.0.1:${info.port}/ping`, {
      headers: { Authorization: `Bearer ${info.token}` },
      signal: AbortSignal.timeout(1000),
    });
    const body = await res.json();
    if (res.ok && body.app === 'flowcraft' && body.ready) target = { port: info.port, token: info.token };
  } catch {
    target = null;
  }
  cached = { at: Date.now(), target };
  return target;
}

async function rpc(t: LiveTarget, method: string, params: Record<string, unknown>) {
  const res = await fetch(`http://127.0.0.1:${t.port}/rpc`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${t.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, params }),
  });
  const body = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!body.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body.result;
}

async function call(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const p: Record<string, unknown> = { ...params };
  if (typeof p.path === 'string') p.path = resolve(p.path);
  const live = await liveTarget();
  if (!live) {
    if (MODE === 'live') throw new Error('The Flowcraft app is not running (FLOWCRAFT_MODE=live). Start it and retry.');
    return headless.call(method, p);
  }
  if (method === 'open_diagram') {
    if (typeof p.path !== 'string') throw new Error('path is required');
    p.text = await readFile(p.path, 'utf8');
  }
  const result = await rpc(live, method, p);
  if (method === 'save_diagram') {
    const r = result as { path: string; text: string };
    await writeFile(r.path, r.text, 'utf8');
    await rpc(live, '_saved', { path: r.path });
    return { saved: r.path };
  }
  return result;
}

// ---------------- tools ----------------

const server = new McpServer(
  { name: 'flowcraft', version: VERSION },
  {
    instructions:
      'Flowcraft is a game-economy diagram & simulation tool. Call `guide` once to learn the node kinds, label syntax and step rules, ' +
      'then `status` and `get_diagram`. If the app is open you are editing live in front of the human (your edits are undoable there; ' +
      'use get_selection / screenshot to see what they see). Otherwise you work headless on a file: open_diagram/new_diagram, then save_diagram.',
  },
);

type Args = Record<string, unknown>;

function reply(result: unknown) {
  if (result && typeof result === 'object' && '__image' in result) {
    const r = result as { __image: string; mimeType: string };
    return { content: [{ type: 'image' as const, data: r.__image, mimeType: r.mimeType }] };
  }
  const text = typeof result === 'string' ? result : JSON.stringify(result);
  return { content: [{ type: 'text' as const, text }] };
}

function tool(name: string, description: string, shape: z.ZodRawShape, method = name) {
  server.registerTool(name, { description, inputSchema: shape }, async (args: Args) => {
    try {
      return reply(await call(method, args));
    } catch (e) {
      return { content: [{ type: 'text' as const, text: `Error: ${(e as Error).message}` }], isError: true };
    }
  });
}

const activation = z.enum(['passive', 'automatic', 'interactive', 'onstart', 'computed']);
const nodeProps = {
  label: z.string().optional().describe('Unique label; also the identifier used in formulas'),
  activation: activation.optional().describe("passive | automatic | interactive | onstart (registers: computed | interactive)"),
  mode: z.enum(['pull', 'push']).optional().describe('Pools: pull from inputs or push to outputs'),
  distribution: z.enum(['any', 'all']).optional().describe('all = move nothing unless every amount fits'),
  color: z.string().optional().describe('Resource color name (see get_diagram colors)'),
  start: z.number().optional().describe('Pool starting amount / interactive register starting value'),
  capacity: z.number().optional().describe('Pool capacity, -1 = unlimited'),
  gateType: z.enum(['deterministic', 'random']).optional(),
  formula: z.string().optional().describe('Register formula, e.g. "gold * 0.1 + 1"'),
  min: z.number().optional(),
  max: z.number().optional(),
  delay: z.union([z.string(), z.number()]).optional().describe('Delay/queue: steps (number or expression)'),
  chart: z.boolean().optional(),
  autoChance: z.number().min(0).max(100).optional().describe('% chance per step the simulated player clicks this interactive node'),
  text: z.string().optional().describe('Note text'),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional().describe('Group width'),
  height: z.number().optional().describe('Group height'),
};
const connectProps = {
  from: z.string().describe('Source node (label or id)'),
  to: z.string().optional().describe('Target node (label or id). Omit when using modifies'),
  type: z.enum(['resource', 'state']).optional().describe('Default resource'),
  label: z.string().optional().describe('Resource: amount ("3", "D6", "20%", "all", "gold*0.1"). State: factor ("+1") or condition (">=5")'),
  color: z.string().optional().describe('Resource: only this color moves. State: read only this color'),
  interval: z.number().optional().describe('Resource: flow every N steps'),
  role: z.enum(['modifier', 'trigger', 'activator']).optional().describe('State connections'),
  modifies: z.string().optional().describe('State modifier on a resource connection: its id or "A -> B"'),
};
const clicks = {
  everyStep: z.array(z.string()).optional().describe('Interactive nodes to click every step'),
  atStep: z.record(z.string(), z.array(z.string())).optional().describe('{"3": ["Buy farm"]}: clicks on given steps'),
  autoPlay: z.boolean().optional().describe('Simulated player clicks interactive nodes using their autoChance'),
  playerValues: z.record(z.string(), z.number()).optional().describe('Interactive register -> value'),
};

tool('status', 'Mode (live app or headless), open file, unsaved changes, counts, current simulation step, the human\'s selection.', {});
tool('guide', 'Reference: node kinds, properties, label syntax, connection roles, step rules. Read once before editing.', {});
tool('get_diagram', 'The whole diagram: settings, variables, colors, nodes (with properties and positions), connections (with refs like "A -> B") and label errors.', {});
tool('list_templates', 'Built-in diagram templates that insert_template can add.', {});
tool('get_selection', 'Live only: the nodes and connections the human currently has selected.', {});
tool('screenshot', 'Live only: PNG image of the whole diagram as the human sees it (with current simulation values).', {
  scale: z.number().min(0.5).max(2).optional().describe('Pixel ratio, default 1'),
});

tool('add_node', `Add a node. Without x/y it is placed in free space (right of "near" if given). Returns its id and final label. Kinds: ${NODE_KINDS.join(', ')}.`, {
  kind: z.enum(NODE_KINDS as [string, ...string[]]),
  near: z.string().optional().describe('Place to the right of this node'),
  ...nodeProps,
});
tool('update_node', 'Change properties of a node (only the given fields).', { node: z.string().describe('Label or id'), ...nodeProps });
tool('connect', 'Connect two nodes with a resource or state connection, or add a rate modifier with "modifies".', connectProps);
tool('update_connection', 'Change a connection\'s label, color, interval or role.', {
  connection: z.string().describe('Id, "From -> To" (resource) or "From ~> To" (state)'),
  label: z.string().optional(),
  color: z.string().optional().describe('"" for any color'),
  interval: z.number().optional(),
  role: z.enum(['modifier', 'trigger', 'activator']).optional(),
});
tool('delete', 'Delete nodes (with their connections) and/or connections.', {
  items: z.array(z.string()).describe('Node labels/ids, connection ids or "A -> B" refs'),
});
tool(
  'edit',
  'Apply several edits atomically (all or nothing, one undo step). Each operation is {"op": <tool name>, ...that tool\'s arguments}; ' +
    'ops: add_node, update_node, connect, update_connection, delete, configure_diagram, auto_layout, insert_template. ' +
    'Later operations can reference nodes added earlier by label.',
  { operations: z.array(z.object({ op: z.string() }).passthrough()).min(1) },
);
tool('configure_diagram', 'Diagram settings, variables and resource colors.', {
  maxSteps: z.number().optional(),
  seed: z.number().optional(),
  timeMode: z.enum(['sync', 'turn']).optional(),
  actionsPerTurn: z.number().optional().describe('Turn mode: interactive clicks per turn, 0 = unlimited'),
  stepsPerSecond: z.number().optional().describe('Live playback speed'),
  variables: z.record(z.string(), z.number().nullable()).optional().describe('name -> value (null removes); usable in any label/formula'),
  colors: z.record(z.string(), z.string().nullable()).optional().describe('name -> "#rrggbb" (null removes)'),
});
tool('auto_layout', 'Arrange nodes left-to-right along the resource flow (notes and groups stay put).', {});
tool('insert_template', 'Insert a built-in template (see list_templates). Placed below the existing diagram unless x/y given.', {
  name: z.string(),
  x: z.number().optional(),
  y: z.number().optional(),
});

tool('new_diagram', 'Start an empty diagram (live: replaces the app\'s diagram).', {
  path: z.string().optional().describe('File it will be saved to'),
  discardUnsaved: z.boolean().optional().describe('Live: discard the app\'s unsaved changes'),
});
tool('open_diagram', 'Open a .flow.json file.', {
  path: z.string(),
  discardUnsaved: z.boolean().optional().describe('Live: discard the app\'s unsaved changes'),
});
tool('save_diagram', 'Save the diagram (to its file, or to path).', { path: z.string().optional() });

tool('run_simulation', 'Run one simulation from the start (to maxSteps or an end condition) and return final values, sampled curves and how it ended. Live: the run shows in the app.', {
  steps: z.number().optional().describe('Default: maxSteps'),
  seed: z.number().optional().describe('One-off seed for this run'),
  points: z.number().optional().describe('Curve sample points (default 21)'),
  ...clicks,
});
tool('step_simulation', 'Advance the current run like a player: optionally click interactive nodes, then step. Starts a run if there is none; continues the run left by run_simulation or earlier steps (reset_simulation to start over). Returns what fired and flowed on the last step, and the values that changed.', {
  steps: z.number().optional().describe('Default 1'),
  click: z.array(z.string()).optional().describe('Interactive nodes to click this step'),
  autoPlay: z.boolean().optional(),
  playerValues: z.record(z.string(), z.number()).optional(),
});
tool('reset_simulation', 'Discard the current run.', {});
tool('run_batch', 'Run many simulations with the simulated player and return distributions per series (mean, p10, median, p90, curves), end-condition frequencies and run lengths. Use it to judge balance.', {
  runs: z.number().min(1).max(20000).optional().describe('Default 500'),
});

await server.connect(new StdioServerTransport());
