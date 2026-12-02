// Copies the version in package.json to the Rust crate and dates the changelog.
// Runs from the npm "version" lifecycle (see CONTRIBUTING.md); `--check` only verifies.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const { version } = JSON.parse(read('package.json'));
const check = process.argv.includes('--check');

/** Each entry rewrites one file; `find` must capture exactly the version string. */
const targets = [
  { file: 'src-tauri/Cargo.toml', find: /^(\[package\][^[]*?^version = ")([^"]+)(")/ms },
  { file: 'src-tauri/Cargo.lock', find: /^(name = "flowcraft"\nversion = ")([^"]+)(")/m },
];

let stale = false;
for (const { file, find } of targets) {
  const text = read(file);
  const m = text.match(find);
  if (!m) throw new Error(`${file}: version line not found`);
  if (m[2] === version) continue;
  stale = true;
  if (check) console.error(`${file} is at ${m[2]}, package.json is at ${version}`);
  else {
    writeFileSync(new URL(file, root), text.replace(find, `$1${version}$3`));
    console.log(`${file}: ${m[2]} -> ${version}`);
  }
}

const changelog = read('CHANGELOG.md');
const heading = `## [${version}]`;
if (!changelog.includes(heading)) {
  if (check) {
    stale = true;
    console.error(`CHANGELOG.md has no "${heading}" section`);
  } else {
    const today = new Date().toISOString().slice(0, 10);
    if (!changelog.includes('## [Unreleased]')) throw new Error('CHANGELOG.md: no "## [Unreleased]" section');
    writeFileSync(
      new URL('CHANGELOG.md', root),
      changelog.replace('## [Unreleased]', `## [Unreleased]\n\n${heading} - ${today}`),
    );
    console.log(`CHANGELOG.md: Unreleased -> ${version}`);
  }
}

if (check && stale) process.exit(1);
