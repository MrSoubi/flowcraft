import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('Cargo.toml, Cargo.lock and the changelog match the package.json version', () => {
  expect(() => execFileSync('node', ['scripts/sync-version.mjs', '--check'], { stdio: 'pipe' })).not.toThrow();
});
