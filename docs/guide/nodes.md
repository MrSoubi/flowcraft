# Nodes

Nodes hold resources, create them, destroy them or move them. A diagram is a set of nodes
joined by [connections](./connections).

## The node types

| Node | What it does | Typical use |
|---|---|---|
| **Pool** | Stores resources. Shows how many it holds. | Gold, health, inventory, score |
| **Source** | Creates resources. It never runs out. | Income, spawning, drawing cards |
| **Drain** | Destroys the resources it takes or receives. | Costs, damage, upkeep |
| **Converter** | Collects all of its input amounts, then produces its outputs. | Crafting, buying, upgrading |
| **Trader** | Takes from all of its inputs at once and passes each unit to the output of the same color. | Exchanges between two players |
| **Gate** | Holds nothing. Routes each arriving unit to one of its outputs. | Loot tables, random events, splitting a flow |
| **Register** | A number, either calculated from a formula or set by the player. | Derived stats, difficulty, a tax rate |
| **Delay** | Holds each arriving batch for a number of steps, then releases it. | Travel time, cooldowns, growth |
| **Queue** | Like a delay, but releases one unit at a time. | Build queues, production lines |
| **End** | Stops the run when its conditions are met. | Victory, defeat |
| **Note** | Free text. Not simulated. | Explaining the diagram |
| **Group** | A resizable frame. Moving it moves the nodes inside. Not simulated. | Organising a large diagram |

## Activation: when a node acts

Every simulated node has an **Activation** setting.

| Activation | The node acts… | Mark on the canvas |
|---|---|---|
| **Passive** | only when another node triggers it | none |
| **Automatic** | every step | `*` |
| **Interactive** | when the player clicks it | double outline |
| **On start** | once, on the first step | `s` |

New sources, drains and converters are automatic. Everything else starts passive.

::: info A passive pool still receives
Passive does not mean inert. A passive pool accepts whatever other nodes send to it, and other
nodes can take from it. It just does not move anything on its own initiative.
:::

## Pull and push

When a node acts, it either **pulls** resources along its incoming connections or **pushes**
its contents along its outgoing ones. Pools let you choose with the **Mode** setting.

- A drain pulls: it takes its input amounts from the pools behind it.
- A source pushes: it sends its output amounts forward.
- A pool set to automatic and **Pull** drags resources in from its inputs every step.
- A pool set to automatic and **Push** sends its contents out every step. It is marked `p`.

## Distribution: what happens when there is not enough

- **As much as possible** moves whatever is available. If a cost is 5 and the pool holds 3,
  3 units move.
- **All or nothing** moves nothing unless every amount can move in full. The node is
  marked `&`.

Use **All or nothing** for anything that should behave like a purchase: the player either
pays the whole price or the action does not happen.

## Settings by node type

### Pool

- **Start**: how many resources it holds at the beginning of a run.
- **Capacity**: the most it can hold. Unlimited unless you set one. The canvas shows it as
  `/20` after the count.
- **Color**: the color of its starting resources.

### Source and converter

- **Produces color**: the color of the resources it creates.

### Gate

- **Deterministic**: output labels are weights, and units are shared out in proportion. With
  outputs labelled `1` and `3`, a quarter of the units go to the first.
- **Random**: each unit picks one output by chance. Label the outputs with percentages such
  as `70%`, `25%`, `5%`, or with weights.

### Register

A register in **Computed (formula)** mode shows the result of its **Formula**, recalculated
every step. The formula can use other nodes and variables; see
[Amounts and formulas](./formulas).

A register in **Interactive (player-set)** mode is a knob. It has **Start**, **Min** and **Max**
values, and the player changes it during a run with the `−` and `+` buttons on the node.

### Delay and queue

- **Delay (steps)**: how long units are held. This can be a number or an expression such as
  `D4` for a random wait.

A delay releases a whole batch when its time is up. A queue works through its contents one
unit at a time, so three units with a delay of 3 come out about three steps apart instead of
all together.

### End

An end node stops the run when **all** the activators pointing at it are true, or when another
node triggers it. Set its activation to **Interactive (click to end)** to let the player end
the run by hand. Name your end nodes: batch results count how often each one was reached.

## Options shared by several types

- **Label**: the node's name. The inspector shows how to refer to it in formulas, with spaces
  turned into underscores (`Gold mine` becomes `Gold_mine`). Give each node a different name.
- **Auto-play chance**, on interactive nodes: how often a simulated player clicks this node,
  per step. It is used by auto-play and by batch runs.
- **Show in charts**, on pools, registers, delays and queues: whether the node appears in the
  charts.

## Resource colors

Resources can have a color, so one diagram can track wood, stone and gold separately, or the
belongings of two players. A pool can hold several colors at once and shows a count for each.

Colors matter in three places:

- A source or converter creates resources of its **Produces color**.
- A resource connection with a **Color** only lets that color through.
- A trader sends each unit it receives to the output connection of the same color.

Add, rename or recolor resource colors in the [diagram settings](./simulation#diagram-settings).
