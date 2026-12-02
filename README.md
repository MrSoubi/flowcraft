# Flowcraft

[![CI](https://github.com/MrSoubi/flowcraft/actions/workflows/ci.yml/badge.svg)](https://github.com/MrSoubi/flowcraft/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A desktop tool for game designers: draw a game economy as a graph of resource nodes and
connections, simulate it step by step or in batches, and read the charts to balance it.

![Flowcraft editor showing a wood → planks → houses production chain](docs/public/screenshot.png)

- **Editor** — pools, sources, drains, converters, traders, gates, registers, delays, queues and
  end conditions, linked by resource and state connections. Undo/redo, copy/paste, groups, notes,
  templates.
- **Simulation** — play, pause, step, or turn-based; seeded RNG so runs are reproducible.
- **Analysis** — live charts, batch runs (mean, min/max, p10–p90 bands, end-condition frequencies)
  and snapshots to compare two versions of a balance.
- **Files** — diagrams are plain `.flow.json`; export the diagram as PNG/SVG and chart data as CSV.
- **Agents** — an MCP server lets AI agents such as Claude build, edit and simulate diagrams,
  live in the open app or headless on files.

**[Read the user manual](https://mrsoubi.github.io/flowcraft/)** for a tutorial and a guide to
every node, connection and chart. The full feature list, the label/formula syntax and the exact
simulation step rules are in [docs/REFERENCE.md](docs/REFERENCE.md).

Built with Tauri 2, React, TypeScript, [React Flow](https://reactflow.dev), Zustand and Recharts.

## Download

Installers are on the [releases page](https://github.com/MrSoubi/flowcraft/releases/latest):

| System | File | Notes |
|---|---|---|
| Ubuntu / Debian | `Flowcraft_<version>_amd64.deb` | `sudo apt install ./Flowcraft_<version>_amd64.deb` |
| Other Linux | `Flowcraft_<version>_amd64.AppImage` | `chmod +x` the file, then run it |
| Windows 10 / 11 | `Flowcraft_<version>_x64-setup.exe` | Not code-signed: SmartScreen shows a warning, choose "More info" → "Run anyway" |

## Build from source

### Prerequisites

- [Node.js](https://nodejs.org) 20 or newer
- [Rust](https://rustup.rs) 1.92 or newer (stable)
- The Tauri system libraries for your OS — see the
  [Tauri prerequisites](https://tauri.app/start/prerequisites/). On Ubuntu / Debian:

  ```bash
  sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  ```

Flowcraft is developed and tested on Linux. The Windows installer is cross-built from Linux and
has had less testing; macOS is untested.

### Install and run

```bash
git clone https://github.com/MrSoubi/flowcraft.git
cd flowcraft
npm install
npm run app:dev
```

The first launch compiles the Rust shell and takes a few minutes; later launches are fast.

No Rust toolchain? `npm run dev` serves the editor in a browser at http://localhost:1420. Everything
works except native open/save dialogs and the agent live mode.

### Commands

| Command | What it does |
|---|---|
| `npm run app:dev` | Desktop app with hot reload |
| `npm run app:build` | Release build → `src-tauri/target/release/bundle/` (`.deb`, AppImage) |
| `npm run app:build:windows` | Windows installer, cross-built from Linux in a podman/docker container |
| `npm run dev` | Web-only dev server on http://localhost:1420 (no native dialogs) |
| `npm test` | Engine and agent-API unit tests |
| `npm run build` | Type-check and build the web front end |
| `npm run docs:dev` | Preview the user manual (`docs/`) on http://localhost:5173/flowcraft/ |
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
- New here? Click one of the built-in templates in the left panel and press Play.

## Agents (MCP)

Flowcraft ships an MCP server so AI agents can build, edit and simulate diagrams.

```bash
npm run build:mcp
```

- **Claude Code in this folder** picks it up from [.mcp.json](.mcp.json) (approve it when asked).
- **Anywhere else:** `claude mcp add flowcraft -- node /path/to/flowcraft/mcp/dist/flowcraft-mcp.mjs`,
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
token to `~/.config/flowcraft/api.json` (`%USERPROFILE%\.config\flowcraft\api.json` on Windows; readable only by you on Linux). Every request needs that token, and
requests from web pages (with an `Origin` header) are refused.

## Project layout

| Path | Contents |
|---|---|
| `src/engine/` | Simulation engine: plain TypeScript, no UI dependency, unit-tested |
| `src/components/`, `src/nodes/`, `src/edges/` | React editor UI |
| `src/api/` | Agent commands, shared by the live app and the headless MCP server |
| `mcp/` | MCP server (stdio) |
| `src-tauri/` | Rust desktop shell and the local agent endpoint |
| `docs/` | User manual (VitePress, published with GitHub Pages), feature reference and step rules |

## Contributing

Bug reports and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
