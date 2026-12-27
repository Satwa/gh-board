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

test('a PR closing no issue is judged on its own labels and files', () => {
  assert.equal(reviewGate(['README.md'], [], config, []).label, AUTO);
});

test('a PR closing one contract issue needs the decider, with the reason', () => {
  const { label, reasons } = reviewGate(['README.md'], [], config, [{ number: 2, labels: ['contract', 'area:app'] }]);
  assert.equal(label, HUMAN);
  assert.deepEqual(reasons, ['closes #2, labelled contract']);
});

test('a PR closing several issues needs the decider if any is contract or needs-human', () => {
  const plain = { number: 4, labels: ['area:app'] };
  assert.equal(reviewGate(['README.md'], [], config, [plain, { number: 5, labels: [] }]).label, AUTO);
  const { label, reasons } = reviewGate(['README.md'], [], config, [plain, { number: 6, labels: ['needs-human'] }, { number: 7, labels: ['contract'] }]);
  assert.equal(label, HUMAN);
  assert.deepEqual(reasons, ['closes #6, labelled needs-human', 'closes #7, labelled contract']);
});

test('a closing issue the gate cannot read is never auto-approved', () => {
  assert.equal(reviewGate(['README.md'], [], config, [{ number: null, labels: null }]).label, HUMAN);
  assert.deepEqual(reviewGate(['README.md'], [], config, [{ number: 9, labels: null }]).reasons, ["closes #9, which the gate can't read"]);
});
