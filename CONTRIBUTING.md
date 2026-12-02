# Contributing to Flowcraft

## Reporting a problem

Open an [issue](https://github.com/MrSoubi/flowcraft/issues). For a simulation bug, attach the
`.flow.json` file and give the seed and the step where the result is wrong — runs are
reproducible from those.

## Working on the code

Set up as described in the [README](README.md#build-from-source), then:

```bash
npm run app:dev
```

Before opening a pull request, make sure these pass (CI runs the same):

```bash
npm test
```

```bash
npm run build
```

```bash
npm run build:mcp
```

If you touched `src-tauri/`, also run `cargo check` there.

## Guidelines

- **Engine changes need a test.** `src/engine/` is plain TypeScript with no UI dependency; add a
  case to `src/engine/engine.test.ts`. The step rules in
  [docs/REFERENCE.md](docs/REFERENCE.md#step-rules-the-engine-contract) are the contract — if you
  change behaviour, update them in the same pull request.
- **Agent commands live in one place.** `src/api/commands.ts` is shared by the live app and the
  headless MCP server, so a new command works in both. Document it in `src/api/guide.ts` and the
  README tool list.
- **Keep the file format compatible.** Existing `.flow.json` files must keep opening.
- One topic per pull request, with a short description of what changed and why.

## Versions and releases

Flowcraft follows [Semantic Versioning](https://semver.org/). The version in `package.json` is the
single source: the desktop app and the MCP server read it from there, and a script copies it to the
Rust crate. Never edit a version number by hand.

While you work, describe user-visible changes under `## [Unreleased]` in
[CHANGELOG.md](CHANGELOG.md). To cut a release from an up-to-date, clean `main`:

```bash
npm version minor
```

Use `patch` for fixes only, `minor` for new features, `major` for changes that break existing
`.flow.json` files or agent commands. The command bumps `package.json`, syncs `src-tauri/Cargo.toml`
and `Cargo.lock`, turns the changelog's Unreleased section into the new version with today's date,
then commits and tags it `vX.Y.Z`. Publish the commit and the tag:

```bash
git push --follow-tags
```

Then build the installers (`npm run app:build` for Linux, `npm run app:build:windows` for Windows)
and attach them to a GitHub release for that tag.
`npm run version:check` (also part of `npm test`) fails if the files are out of sync.
