# Running a simulation

A run starts with every pool at its **Start** value and advances one **step** at a time.
Flowcraft either plays the steps for you at a chosen speed or waits for you to end each turn.

## Controls

| Control | Key | What it does |
|---|---|---|
| **Play / Pause** | `Space` | Starts or pauses the run |
| **Step** | `Enter` or `.` | Advances exactly one step |
| **Reset** | `Esc` | Ends the run and returns every node to its starting state |
| **Speed** | | Steps per second, from 1 to 20 |
| **Auto-play** | | Lets a simulated player click the interactive nodes |

The counter next to the buttons shows the current step.

## Playing the diagram

Nodes with a double outline are interactive. During a run, click one to play it. The click
is queued and takes effect on the next step.

Interactive registers show `−` and `+` buttons. Use them to change the register's value
within its minimum and maximum.

## Editing ends the run

While a run is in progress, a bar on the canvas shows whether it is running, paused or ended.
Changing the diagram ends the run, because the result would no longer match what is drawn.
Press **Stop and edit** or `Esc` when you want to go back to editing.

## How a run ends

A run stops when either happens:

- An **End** node's conditions become true. The bar names the end node that was reached.
- The step count reaches **Max steps**, 100 unless you change it in the diagram settings.

## Auto-play

With **Auto-play** on, a simulated player clicks each interactive node at random, using the
node's **Auto-play chance**. A node at 30% is clicked on roughly three steps out of ten.

This lets you watch a plausible game unfold without clicking, and it is how
[batch runs](./analysis#batch-runs) play.

Set the chances to describe the player you have in mind. A cautious player buys upgrades
rarely; an aggressive one buys whenever possible, which is 100% on an all-or-nothing
purchase.

## Turn-based diagrams

For board games and turn-based video games, set **Time mode** to **Turn-based (End turn)**
in the diagram settings. Play and Step are replaced by a single **End turn** button
(`Enter`). Click the interactive nodes you want to play this turn, then end the turn.

**Actions per turn** limits how many interactive nodes the player may click in one turn. The
End turn button shows how many are used, such as `1/2`. Leave it at 0 for no limit.

## Diagram settings

Click the gear in the toolbar, or click an empty part of the canvas so that nothing is
selected.

| Setting | Meaning |
|---|---|
| **Max steps** | A run stops after this many steps if nothing ended it earlier |
| **Seed** | The starting point of the random numbers; see below |
| **Time mode** | Synchronous (timed steps) or turn-based |
| **Actions per turn** | Turn-based only: clicks allowed per turn, 0 for unlimited |
| **Variables** | Named constants for [formulas](./formulas#variables) |
| **Resource colors** | The colors available to pools, sources and connections |

## Randomness and the seed

Dice, percentages and random gates draw from a random sequence determined by the **Seed**.
With the same seed and the same clicks, a run always plays out the same way. That makes a
surprising result easy to replay and understand.

Change the seed to see a different roll of the dice. To see what happens across many
different rolls at once, use a batch run.

## What happens in a step

You rarely need the exact order, but it explains the occasional surprise.

1. **Registers** recalculate their values.
2. **Delays and queues** release the units whose time is up.
3. Flowcraft works out **which nodes act**: automatic nodes, on-start nodes on the first
   step, and the interactive nodes you clicked. Any node with a false activator is left out.
4. Those nodes act, in a random order. Resources leave their pool immediately but **arrive
   at the end of the round**, so a unit cannot travel through two pools in one step.
5. Nodes that succeeded fire their **triggers**. The triggered nodes act in the same step.
6. **End conditions** are checked.

The complete rules are in the [reference](../REFERENCE#step-rules-the-engine-contract).
