# Changelog

All notable changes to Flowcraft are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- `F2` renames the selected node or edits the selected connection's label.
- Releasing a connection on empty canvas offers a menu of nodes to create and connect at that spot.

## [0.1.0] - 2026-12-02

First public release.

### Added
- Diagram editor: pools, sources, drains, converters, traders, gates, registers, delays, queues,
  end conditions, notes and groups, with resource and state connections.
- Simulation: synchronous and turn-based runs, seeded RNG, auto-play for interactive nodes.
- Analysis: live charts, batch runs with percentile bands, snapshots for A/B comparison.
- Files: `.flow.json` diagrams, autosave, PNG / SVG / CSV export, built-in and user templates.
- MCP server for AI agents, live in the open app or headless on files.
