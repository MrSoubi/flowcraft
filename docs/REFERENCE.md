# Flowcraft — game economy diagram & simulator

A solo, desktop tool for game designers: draw a game economy as a graph of
resource nodes and connections, simulate it step by step or in batches, and read
charts to balance it.

Stack: Tauri 2 (desktop shell, native file dialogs) · Vite + React + TypeScript ·
@xyflow/react (canvas) · Zustand (state) · Recharts (charts) · Vitest (engine tests).
The simulation engine (`src/engine`) is plain TypeScript with no UI dependency and
runs batch simulations in a Web Worker.

## Features

### Editor
- Pan / zoom / minimap, snap to grid, multi-select, copy / paste, delete, undo / redo
- Palette to add nodes; drag from a node's connector dot to connect
- Connection tool: **Resource** or **State** (toolbar toggle, keys `R` / `S`)
- Inspector for the selected node / connection; diagram settings when nothing is selected
- Notes (free text) and Groups (resizable frames that move their contents)
- Templates: built-in examples + "save selection as template"

### Nodes
| Node | Behaviour |
|---|---|
| Pool | Stores resources (per color), optional capacity |
| Source | Produces resources (infinite) |
| Drain | Destroys what it pulls / receives |
| Converter | Collects every input amount, then produces its outputs |
| Trader | Pulls all inputs at once, routes each unit to the output of matching color |
| Gate | No storage; routes incoming units to outputs (deterministic or random, by weight/%) |
| Register | Computed value: formula + modifiers; interactive registers are player-set knobs |
| Delay | Holds each arriving batch N steps, then releases it |
| Queue | Like Delay but releases one unit at a time |
| End condition | Stops the run when all its activators are true |

Node options: activation (passive / automatic / interactive / on start),
mode (pull / push), distribution (any / all), resource color, chart visibility,
auto-play chance (how often a simulated player clicks an interactive node).

### Connections
- **Resource**: label = amount per activation, color filter, interval (every N steps)
- **State**, with a role:
  - **Modifier** (`+1`, `-0.5`): adds `factor × source value` to a resource connection's
    rate (drop it on the connection's label) or to a register
  - **Trigger**: fires the target when the source fires successfully
  - **Activator** (`>=5`, `<3`, `==0`, `!=2`, `3..7`): target can only fire while true

### Labels and formulas
`3`, `D6`, `2D6+1`, `1..4` (uniform integer), `20%` (20% chance of 1 unit; on gate
outputs a routing probability), `all` (entire source pool), and expressions using
`+ - * / % ^ ( )`, `min max floor ceil round abs sqrt pow rand(a,b) random()`,
global variables, node names (pool total / register value) and `t` (current step).
Fractional amounts accumulate (0.5 per step = 1 every 2 steps).

### Simulation
- Synchronous mode: play / pause / step / speed / reset; clicks on interactive nodes
  queue for the next step
- Turn-based mode: the step advances on "End turn"; optional actions-per-turn limit
- Seeded RNG (reproducible), max steps, live counters and flow animation
- Auto-play: simulated player clicks interactive nodes with their auto-play chance

### Analysis
- Live line chart of chosen pools/registers (per color for multicolor pools)
- Batch runs in a worker: mean / min / max and p10–p90 bands per step, end-condition
  frequencies, end-step histogram
- Save batch results as snapshots and overlay them (A/B balance comparisons)

### Files
Open / save `.flow.json` (native dialogs), autosave, export PNG / SVG of the diagram,
export chart data as CSV.

### Agent API (MCP)
- MCP server (`mcp/`, stdio) with 22 tools: inspect, edit (atomic batches), lay out, templates,
  open / save, run / step / batch simulations, selection and screenshots
- Live mode drives the running app (undoable edits, visible runs, agent activity badge);
  headless mode works on files with the same commands (`src/api/commands.ts`)
- References by label or id; connections as `A -> B` (resource) or `A ~> B` (state)
- Local bridge: Tauri HTTP endpoint on 127.0.0.1, token in `~/.config/flowcraft/api.json`

### Not included
Accounts, cloud, collaboration, version history, comments, spreadsheet sync,
engine integration, AI features, nested sub-diagrams.

## Step rules (the engine contract)

Each step `t` (starting at 1):

1. **Registers** update in node order: `value = formula(env) + Σ modifiers`
   (interactive registers keep their player-set value + modifiers).
2. **Delays / queues** release units whose timer has expired along their outputs
   (round-robin). Refused units stay inside.
3. **Firing set**: automatic nodes, on-start nodes (t = 1 only), clicked interactive
   nodes. Any node with an activator that is false is removed.
4. **Waves**: the firing set is shuffled with the seeded RNG and each node acts once:
   - pull: take each input's amount from its source (sources are infinite)
   - push: send each output's amount from its own contents
   - `any` moves what is possible; `all` moves nothing unless every amount fits
   - removals are immediate; arrivals into pools apply at the end of the wave
     (capacity is checked against pending arrivals)
   - a node **succeeds** when every requested amount moved and at least one unit
     moved (nodes with nothing to pull or push always succeed); success fires its
     trigger connections
   - triggered nodes form the next wave (same step), each node at most once per step,
     at most 32 waves
5. Delay timers tick, history is recorded.
6. **End**: an end node whose activators are all true ends the run; the run also ends
   at max steps.

Values used by activators / modifiers / expressions: pool total (or count of the
connection's color), register value.
