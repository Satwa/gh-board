import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globsOverlap, matches } from '../src/globs.mjs';

test('a file inside a folder overlaps the folder', () => assert.ok(globsOverlap('src/mic/**', 'src/mic/level.swift')));
test('sibling folders do not overlap', () => assert.ok(!globsOverlap('src/mic/**', 'src/player/**')));
test('a shared name prefix is not a shared folder', () => assert.ok(!globsOverlap('src/mic/**', 'src/microphone/**')));
test('** matches zero segments', () => assert.ok(globsOverlap('src/**/index.ts', 'src/index.ts')));
test('two wildcards overlap when a common name exists', () => assert.ok(globsOverlap('src/*.test.ts', 'src/a*.ts')));
test('two wildcards with different extensions do not', () => assert.ok(!globsOverlap('src/*.ts', 'src/*.md')));
test('** on both sides overlaps', () => assert.ok(globsOverlap('**/types.ts', 'packages/**')));
test('matches is exact for a concrete path', () => {
  assert.ok(matches('.github/workflows/**', '.github/workflows/ci.yml'));
  assert.ok(!matches('docs/spec.md', 'docs/spec.mdx'));
  assert.ok(matches('AGENTS.md', 'AGENTS.md'));
});
