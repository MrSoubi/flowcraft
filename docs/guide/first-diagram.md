# Your first diagram

In five minutes you will build a tiny economy: gold comes in every step, the player can spend
it, and the run ends when the player is rich. Along the way you will use every part of the
window.

::: tip In a hurry?
Click **Basic economy** under **Templates** in the left panel. It inserts the finished
diagram from this page. Press **Play** and skip to [step 5](#_5-run-it).
:::

## 1. Add three nodes

In the left panel, under **Nodes**, click **Source**, then **Pool**, then **Drain**. Each
click places a node in the middle of the canvas. Drag them into a row, left to right.

- A **source** creates resources out of nothing.
- A **pool** stores them. The number inside is how many it holds.
- A **drain** destroys them.

Double-click each node to rename it: `Income`, `Gold`, `Spend`.

## 2. Connect them

Hover over `Income`. A blue dot appears. Drag from that dot to `Gold`, then drag from `Gold`
to `Spend`.

Each arrow is a **resource connection**. Its label is how many units move each time. Double-click
the first label and type `2`. Set the second to `5`.

The diagram now reads: every step, 2 gold arrives; spending costs 5 gold.

## 3. Let the player decide when to spend

Right now the drain fires on its own every step (the small `*` beside it means *automatic*).
Make it a player action instead:

1. Click `Spend` to select it. Its settings appear in the right panel.
2. Set **Activation** to **Interactive (click)**.

The node gets a double outline. That is how you recognise something the player can click.

## 4. Add a win condition

1. Add an **End** node and name it `Rich`.
2. Press `S` to switch to **state connections** (or use the **Resource / State** switch at
   the top of the canvas).
3. Drag from `Gold` to `Rich`. A dashed arrow appears.
4. Select the dashed arrow. In the right panel, set **Role** to **Activator** and
   **Condition** to `>=50`.
5. Press `R` to go back to resource connections.

The run now ends as soon as `Gold` holds 50 or more.

## 5. Run it

Press **Play** (or `Space`). Gold climbs by 2 every step, and the line chart at the bottom
follows it.

Click `Spend` while the run is playing. Each click takes 5 gold away on the next step. Let gold
reach 50 and the run stops. The bar on the canvas says **Run ended** and names the end node
that was reached, `Rich`.

Press **Reset** (or `Esc`) to go back to editing.

## 6. Ask how long it usually takes

Playing by hand tells you about one run. To learn about the game, simulate many.

1. Select `Spend` and set **Auto-play chance** to 30%. A simulated player will click it on
   30% of the steps.
2. Click **Batch run** in the toolbar, then **Run 500 simulations**.

The **Batch results** tab shows how gold evolves on average, how much it varies between runs,
how often each ending was reached, and how many steps runs lasted.

Now change the income to `3` and run the batch again to see the difference. That loop, change
a number and compare, is what Flowcraft is for. [Charts and batch runs](./analysis) shows how to
put two versions side by side.

## Where to go next

- [Nodes](./nodes) and [Connections](./connections) describe every building block.
- [Patterns](./patterns) shows common game mechanics you can copy.
- [Save your work](./files) before you close the app.
