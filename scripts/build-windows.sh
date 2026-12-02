#!/usr/bin/env bash
# Cross-builds the Windows installer from Linux in a container (MinGW + NSIS, no Windows needed).
# Needs podman or docker, and node_modules already installed (npm install).
# Output: src-tauri/target/win/x86_64-pc-windows-gnu/release/bundle/nsis/Flowcraft_<version>_x64-setup.exe
set -euo pipefail
cd "$(dirname "$0")/.."

engine=$(command -v podman || command -v docker) || { echo "podman or docker is required" >&2; exit 1; }

npm run build

# NSIS 3.09+ is required by Tauri's installer script; Debian trixie ships 3.11.
"$engine" run --rm -v "$PWD":/app -w /app \
  -e CARGO_TARGET_DIR=/app/src-tauri/target/win \
  docker.io/library/node:24-trixie bash -ec '
    apt-get update -qq >/dev/null
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nsis mingw-w64 >/dev/null
    curl -sSf https://sh.rustup.rs | sh -s -- -y -q --profile minimal --target x86_64-pc-windows-gnu
    . "$HOME/.cargo/env"
    npx tauri build --target x86_64-pc-windows-gnu --bundles nsis \
      --config "{\"build\":{\"beforeBuildCommand\":\"\"}}"
  '
