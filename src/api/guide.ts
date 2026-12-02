export const GUIDE = `# Flowcraft guide for agents

Flowcraft models game economies as a graph: nodes hold or move resources, connections carry them,
and a step-based simulation shows how the economy evolves.

## Referencing things
- Nodes: by id or by label (labels are unique). Labels double as formula identifiers
  (spaces -> _, e.g. "Gold mine" -> Gold_mine).
- Connections: by id, "From -> To" (resource) or "From ~> To" (state).
- Prefer the \`edit\` tool to build several things at once: one atomic change, one undo step for the human.

## Node kinds (add_node kind=...)
| kind | does | key props |
|---|---|---|
| pool | stores resources | start, capacity (-1 = none), mode pull/push, color |
| source | creates resources along its outputs (infinite) | activation, color |
| drain | destroys what it pulls | activation |
| converter | collects every input amount, then produces its outputs | distribution all/any, color (produced) |
| trader | pulls all inputs at once, sends each unit to the output with the same color | activation |
| gate | no storage; routes arriving units to outputs by weight (deterministic) or chance (random) | gateType |
| register | computed value (formula) or interactive player knob | formula, or activation=interactive + start/min/max |
| delay | holds each arriving batch N steps | delay (expression) |
| queue | releases one unit every N steps | delay |
| end | ends the run when all its activators are true, or when triggered | — |
| note / group | text / visual frame (not simulated) | text / width, height, color |

Common props: label, activation (passive | automatic | interactive | onstart), distribution (any | all),
autoChance (0-100: how often the simulated player clicks an interactive node), chart (show in charts).
Defaults: sources, drains, converters are automatic; everything else passive.
A passive node only acts when triggered. Pools are passive receivers by default; make a pool
automatic+pull to have it pull from its inputs, or automatic+push to push its contents.

## Connections (connect)
- type "resource": label = amount per activation. Syntax: \`3\`, \`D6\`, \`2D6+1\`, \`1..4\` (uniform int),
  \`20%\` (20% chance of 1 unit; on gate outputs: routing probability), \`all\` (whole source pool),
  expressions with + - * / % ^ ( ), min max floor ceil round abs sqrt pow rand(a,b) random(),
  variables, node labels (pool total / register value) and t (current step). Fractions accumulate.
  Options: color (only that resource color moves), interval (flow every N steps).
  On gate outputs the label is a weight (deterministic) or probability (random; % labels).
- type "state", role:
  - modifier: label = factor (+1, -0.5). Adds factor × source value to a register (to=register) or to a
    resource connection's amount (use modifies="A -> B" instead of to).
  - trigger: fires the target whenever the source fires successfully (same step).
  - activator: label = condition on the source value (>=5, <3, ==0, !=2, 3..7). Target can only fire while true.
    Activators on an end node define the win/lose condition.
  Option color: read only that color of the source pool.

## Step rules
Each step: registers update -> delays release -> automatic / on-start (step 1) / clicked interactive nodes fire
in random (seeded) order -> each node pulls its input amounts (or pushes its outputs) -> "all" moves nothing unless
everything fits -> nodes that fully succeeded (and moved at least one unit) fire their triggers (same step) -> end conditions are checked ->
the run ends on an end node or at maxSteps.

## Simulating
- run_simulation: one run from the start, with optional clicks (everyStep, atStep, autoPlay) and playerValues.
- step_simulation: advance the current run one step at a time, clicking like a player would.
- run_batch: many runs with the simulated player; returns distributions (mean / p10 / p90), end-condition
  frequencies and run lengths. Use it to judge balance; compare before/after a change.
- Same seed + same clicks = same result. configure_diagram seed=... to vary it.

## Live vs headless
In live mode (the Flowcraft app is open) every edit shows up immediately in the human's window and can be
undone with Ctrl+Z; simulations play in the app's charts. Use get_selection to see what the human is pointing
at and screenshot to see the canvas. In headless mode you work on a file: open_diagram / new_diagram,
then save_diagram — edits are not written to disk until you save.
`;
