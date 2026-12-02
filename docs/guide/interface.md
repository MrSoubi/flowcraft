# The window

![The Flowcraft window](/screenshot.png)

The window has five areas.

| Area | Where | What it is for |
|---|---|---|
| Toolbar | Top | File menu, undo and redo, run controls, batch run, diagram settings |
| Palette | Left | Nodes and templates to add to the diagram |
| Canvas | Centre | The diagram itself |
| Inspector | Right | Settings of whatever is selected |
| Charts | Bottom | Live chart of the current run and batch results |

## Toolbar

**Left.** The file button shows the diagram's name, with a dot when there are unsaved changes.
It opens the menu for New, Open, Save, Save as, Export as PNG or SVG, the theme (Auto, Light,
Dark) and the list of keyboard shortcuts. Next to it are **Undo** and **Redo**.

**Centre.** The run controls: **Reset**, **Play / Pause**, **Step**, the step counter, the
speed, and the **Auto-play** toggle. In turn-based diagrams, Play and Step are replaced by
**End turn**. See [Running a simulation](./simulation).

**Right.**

- A warning count appears when a label or formula cannot be understood. Hover it to read the
  errors.
- **Batch run** simulates the diagram many times.
- The gear opens the [diagram settings](./simulation#diagram-settings) in the inspector.
- When an AI agent is working on the diagram, a badge shows its latest action.

## Palette

Click a node type to add it at the centre of the view, or drag it to an exact spot. Templates
work the same way. **Save selection as template** stores the selected nodes for reuse in any
diagram; see [Files, export and templates](./files#templates).

## Canvas

| To do this | Do this |
|---|---|
| Move around | Drag the background |
| Zoom | Scroll, or use the buttons at the bottom left. Click the percentage to return to 100% |
| See the whole diagram | Press `F` |
| Select several nodes | Hold `Shift` and drag an area, or `Shift`-click nodes one by one |
| Rename a node | Double-click it |
| Edit a connection's label | Double-click the label |
| Connect two nodes | Hover the first node and drag its blue dot onto the second |
| Open a context menu | Right-click a node, a connection or the background |

Nodes snap to a grid. When you drag a single node, it also snaps into line with nearby nodes
and shows a dashed guide. Hold `Alt` while dragging to place it freely.

The **Resource / State** switch at the top of the canvas chooses which kind of connection
your next drag creates. `R` and `S` do the same from the keyboard.

Right-clicking the background offers **Paste here**, **Select all**, **Fit diagram in view**
and a quick way to add the most common nodes at that spot.

The minimap in the bottom-right corner shows the whole diagram. Drag inside it to move around.

## Inspector

The inspector shows the settings of the current selection:

- **One node**: its label, activation and the options for its type. See [Nodes](./nodes).
- **One connection**: its amount or condition. See [Connections](./connections).
- **Several nodes**: buttons to align them or space them evenly (three or more nodes for
  spacing).
- **Nothing**: the diagram settings.

## Charts

The bottom panel has two tabs, **Live chart** and **Batch results**. Drag its top edge to
resize it, or use the arrow on the right to collapse it. See
[Charts and batch runs](./analysis).

## While a run is in progress

A bar on the canvas tells you the run's state. Clicking a node during a run plays it rather
than selecting it, and any edit to the diagram ends the run. Press **Stop and edit** or `Esc`
to return to editing.
