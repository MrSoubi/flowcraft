# Install and launch

Flowcraft is a desktop application. There is no installer to download yet, so you build it
once from its source code. This takes about ten minutes, most of it waiting.

::: tip Just want to try it?
[Run it in a browser](#run-it-in-a-browser-instead) needs only Node.js and skips the longest step.
:::

## What you need

- **Linux.** Flowcraft is developed and tested on Linux. The underlying toolkit also targets
  macOS and Windows, but those are untested.
- [Node.js](https://nodejs.org) 20 or newer.
- [Rust](https://rustup.rs) 1.92 or newer.
- The Tauri system libraries. On Ubuntu or Debian:

  ```bash
  sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  ```

  For other systems, see the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

## Run the desktop app

```bash
git clone https://github.com/MrSoubi/flowcraft.git
cd flowcraft
npm install
npm run app:dev
```

The first launch compiles the desktop shell and takes a few minutes. Later launches are fast.

## Build an installable version

```bash
npm run app:build
```

This produces a `.deb` package and an AppImage in `src-tauri/target/release/bundle/`. Install
the `.deb`, or make the AppImage executable and run it, and you no longer need the terminal
to start Flowcraft.

## Run it in a browser instead

If you do not want to install Rust:

```bash
npm install
npm run dev
```

Then open `http://localhost:1420` in your browser. Everything works except two things:

- Open and Save use your browser's upload and download instead of native file dialogs.
- AI agents cannot drive the open window (see [Working with AI agents](./agents)).

## Next

[Build your first diagram](./first-diagram) in five minutes.
