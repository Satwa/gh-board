import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig } from '../src/config.mjs';
import { AUTO, HUMAN, reviewGate } from '../src/gate.mjs';

const config = resolveConfig({ humanPaths: { 'db/**': 'schema', 'AGENTS.md': 'working agreement' } });

test('ordinary changes are auto-approved', () => assert.equal(reviewGate(['src/oven.ts', 'README.md'], [], config).label, AUTO));
test('a human path needs the decider, with the reason', () => {
  const { label, reasons } = reviewGate(['db/migrations/001.sql'], [], config);
  assert.equal(label, HUMAN);
  assert.deepEqual(reasons, ['db/migrations/001.sql (schema)']);
});
test('board settings and workflows always need the decider', () => {
  assert.equal(reviewGate(['.github/board.json'], [], config).label, HUMAN);
  assert.equal(reviewGate(['.github/workflows/ci.yml'], [], config).label, HUMAN);
});
test('contract and needs-human labels need the decider', () => {
  assert.equal(reviewGate(['src/a.ts'], ['contract'], config).label, HUMAN);
  assert.equal(reviewGate(['src/a.ts'], ['needs-human'], config).label, HUMAN);
});
test('a review:human label added by hand is kept', () => assert.equal(reviewGate(['src/a.ts'], [HUMAN], config).label, HUMAN));
