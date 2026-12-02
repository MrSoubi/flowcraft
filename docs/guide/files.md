# Files, export and templates

## Saving and opening

Diagrams are saved as `.flow.json` files. Use the file menu at the top left, or:

| Action | Key |
|---|---|
| Open | `Ctrl+O` |
| Save | `Ctrl+S` |
| Save as | `Ctrl+Shift+S` |

A dot next to the file name means there are unsaved changes. Flowcraft asks before it
discards them.

A `.flow.json` file contains the whole diagram: nodes, connections, variables, resource colors
and settings. It is plain text, so it works well with version control and is easy to share.

::: warning Not saved in the file
Batch results and snapshots belong to the current session. They are cleared when you open
another diagram or start a new one. Export them as CSV if you need to keep them.
:::

## Autosave

Flowcraft keeps a copy of the diagram you are working on and restores it the next time you
launch, including unsaved changes. This protects you from a crash or an accidental close.

It holds one diagram only and is not a substitute for saving: opening or creating another
diagram replaces it.

## Exporting a picture

**File menu → Export as PNG** or **Export as SVG** saves a picture of the diagram.

- **PNG** for documents, slides and chat.
- **SVG** for print or for editing in a vector drawing tool. It stays sharp at any size.

## Exporting chart data

Each chart has an **Export CSV** button. The live chart exports the current run, one row per
step. The batch chart exports the per-step statistics. Open the file in any spreadsheet.

## Templates

A template is a piece of diagram you can insert again and again.

**Insert a template** by clicking it in the left panel, or drag it to a spot on the canvas.
The built-in ones are described in [Patterns](./patterns).

**Make your own:**

1. Select the nodes you want to reuse. Connections between them are included.
2. Click **Save selection as template** at the bottom of the left panel.
3. Give it a name.

Your templates appear below the built-in ones and are available in every diagram. Remove one
with the `×` beside it. Saving a template under an existing name replaces it.

Templates are stored on your computer by the app, not inside diagram files. To share a
mechanism with someone else, send them a `.flow.json` that contains it.

## Copying between diagrams

Copy and paste (`Ctrl+C`, `Ctrl+V`) work within a diagram. To move part of one diagram into
another, save it as a template first, open the other diagram, and insert the template.
