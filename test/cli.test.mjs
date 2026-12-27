import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ghFailure } from '../src/github.mjs';

const CLI = new URL('../src/cli.mjs', import.meta.url).pathname;
// Offline only: every case here fails or finishes before gh is called.
const run = (cwd, ...args) => spawnSync('node', [CLI, ...args], { cwd, encoding: 'utf8' });
const fresh = () => mkdtempSync(join(tmpdir(), 'gh-board-cli-'));

test('--version and version print the package version', () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(run(fresh(), '--version').stdout.trim(), version);
  assert.equal(run(fresh(), 'version').stdout.trim(), version);
});

test('init outside a git repository refuses and writes nothing', () => {
  const dir = fresh();
  const r = run(dir, 'init');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not inside a git repository/);
  assert.ok(!existsSync(join(dir, '.github')));
});

test('move without a status names the statuses', () => {
  const r = run(fresh(), 'move', '5');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /status expected: backlog, ready, in-progress, in-review, needs-human/);
});

test('a missing issue number is a short error', () => {
  const r = run(fresh(), 'claim', 'abc', 'ada');
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(), 'issue number expected, got "abc"');
});

test('gh failures keep what gh said and drop the command line', () => {
  const stderr = '\nGraphQL: Could not resolve to an Issue with the number of 999. (repository.issue)\n';
  assert.equal(ghFailure(stderr), 'GraphQL: Could not resolve to an Issue with the number of 999. (repository.issue)');
  assert.equal(ghFailure('', 'gh api failed'), 'gh api failed');
  assert.match(ghFailure('error parsing "owner" value: no git remotes found'), /set GH_REPO=owner\/repo/);
});
