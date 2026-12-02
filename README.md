# Flowcraft

Desktop game-economy diagram & simulator (Tauri 2 + React). See [PLAN.md](PLAN.md) for the
feature list and the simulation step rules.

## Setup (Ubuntu / Debian)

```bash
sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
npm install
```

## Run

| Command | What it does |
|---|---|
| `npm run app:dev` | Desktop app with hot reload |
| `npm run app:build` | Release build → `src-tauri/target/release/bundle/` (.deb, AppImage) |
| `npm run dev` | Web-only dev server on http://localhost:1420 (no native dialogs) |
| `npm test` | Engine and agent-API unit tests |
| `npm run build:mcp` | Build the agent MCP server → `mcp/dist/flowcraft-mcp.mjs` |

## Using it

- Click or drag a node from the palette. Hover a node and drag its blue dot to connect.
- `R` / `S` switch new connections between **Resource** and **State**. Drop a state
  connection on a resource connection's label to make a rate modifier.
- `Space` play/pause · `Enter` step · `Esc` reset · `Ctrl+Z/Y` undo/redo ·
  `Ctrl+C/V/D` copy/paste/duplicate · `Ctrl+S/O` save/open · `Delete` remove.
- During a run, click interactive nodes (double outline) to activate them.
- **Batch run** simulates many runs with a simulated player (each interactive node's
  auto-play chance). Save results as snapshots to compare balance changes.

## Agents (MCP)

Flowcraft ships an MCP server so AI agents can build, edit and simulate diagrams.

```bash
npm run build:mcp
```

- **Claude Code in this folder** picks it up from [.mcp.json](.mcp.json) (approve it when asked).
- **Anywhere else:** `claude mcp add flowcraft -- node /path/to/machination/mcp/dist/flowcraft-mcp.mjs`,
  or the same command/args in any MCP client config.

Two modes, chosen automatically on every call:

- **Live** — the app is open: edits appear in the window as the agent makes them, each one is a
  normal undo step (Ctrl+Z), simulations and batch runs play in the app's charts, and a toolbar badge
  shows the agent's last action. The agent can see your selection (`get_selection`) and a picture of the
  canvas (`screenshot`). It cannot replace a diagram with unsaved changes unless told to discard them.
- **Headless** — no app running: the agent opens / creates `.flow.json` files and saves them explicitly.

Force a mode with `FLOWCRAFT_MODE=live` or `FLOWCRAFT_MODE=headless` in the server's environment.

Tools: `status`, `guide`, `get_diagram`, `list_templates`, `get_selection`, `screenshot`, `add_node`,
`update_node`, `connect`, `update_connection`, `delete`, `edit` (several changes at once, all-or-nothing),
`configure_diagram`, `auto_layout`, `insert_template`, `new_diagram`, `open_diagram`, `save_diagram`,
`run_simulation`, `step_simulation`, `reset_simulation`, `run_batch`.

How live mode connects: the app listens on a random `127.0.0.1` port and writes the port and a random
token to `~/.config/flowcraft/api.json` (readable only by you). Every request needs that token, and
requests from web pages (with an `Origin` header) are refused.
