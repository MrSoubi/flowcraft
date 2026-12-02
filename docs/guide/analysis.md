# Charts and batch runs

The panel at the bottom of the window answers two questions. **Live chart**: what is
happening in this run? **Batch results**: what happens in general?

## Choosing what is charted

Pools, registers, delays and queues can appear in the charts. Select a node and tick or
untick **Show in charts** in the inspector.

Above each chart, click a name to hide or show its line. Up to eight lines can be shown at
once. A pool holding several colors gets one line per color as well as its total.

## Live chart

The live chart draws one line per charted node, step by step, as the run plays. Use it to
follow a single game: when does gold run out, when does the engine take off, what happened on
the step where everything changed.

**Export CSV** saves the run's values, one row per step, for a spreadsheet.

## Batch runs

One run is one story. A batch runs the diagram hundreds of times, each with different luck
and different player clicks, and summarises the results.

1. Give each interactive node an **Auto-play chance**. Batch runs play with the simulated
   player; a node left at 0% is never clicked.
2. Click **Batch run** in the toolbar.
3. Set the number of **Runs**. 500 is a good default. Use more when outcomes are rare or very
   random.
4. Click **Run … simulations**. The button shows progress and lets you stop early.

The diagram is not changed by a batch run.

### Reading the results

**The main chart** shows, for each charted node:

- a **line**: the average value at each step, across all runs;
- a **band**: the range between the 10th and 90th percentile. Eight runs out of ten fall
  inside it.

A narrow band means the game plays out the same way every time. A wide band means luck or
player choices matter a lot. Whether that is good depends on the game you are making.

**How runs ended** counts how often each End node was reached, and how often the run hit the
step limit instead. If a "Defeat" node ends 70% of runs, the game is hard. If one ending is
never reached, it may be impossible.

**Run length** is a histogram of the step on which runs ended. It tells you how long a game
lasts and how predictable that is.

**Export CSV** saves the per-step statistics.

::: warning Out-of-date results
If you edit the diagram after a batch, the panel warns that the results no longer match it.
Run the batch again.
:::

## Comparing two versions

Balancing means changing a number and asking whether things got better. Snapshots keep an
earlier batch so you can put it beside a new one.

1. Run a batch.
2. Click **Save as snapshot** and name it, for example `Income 2`.
3. Change the diagram.
4. Run a batch again.
5. Click **Compare snapshots** and choose the node to compare.

The chart overlays the current results and every saved snapshot for that node, so you can see
directly how the change moved the curve. Remove a snapshot with the `×` next to its name.

::: tip A balancing routine
Change one thing at a time, and name each snapshot after the change. When two changes are made
together, you cannot tell which one moved the curve.
:::
