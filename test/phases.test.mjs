import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentWave, findPhase, gateLinks, waves } from '../src/phases.mjs';

const issue = (number, blockers = [], open = true) => ({ number, open, blockers: blockers.map((b) => (typeof b === 'number' ? { number: b, open: true } : b)) });
// A decision gating two tracks that meet at the end.
const phase = [issue(10), issue(11, [10]), issue(12, [10]), issue(13, [11]), issue(14, [13, 12])];

test('a wave is 1 + the latest wave among blockers in the phase', () => {
  const { wave, cycle } = waves(phase);
  assert.deepEqual([...wave].sort((a, b) => a[0] - b[0]), [[10, 0], [11, 1], [12, 1], [13, 2], [14, 3]]);
  assert.deepEqual(cycle, []);
});

test('closed issues keep their wave, so the plan stays stable', () => {
  const done = phase.map((i) => (i.number === 10 ? { ...i, open: false } : i));
  assert.equal(waves(done).wave.get(14), 3);
});

test('blockers outside the phase do not shift waves, open ones are reported', () => {
  const { wave, outside } = waves([issue(1, [{ number: 99, open: true }, { number: 98, open: false }])]);
  assert.equal(wave.get(1), 0);
  assert.deepEqual(outside, [{ number: 1, blocker: 99 }]);
});

test('a blocked-by cycle is reported instead of looping', () => {
  const { cycle } = waves([issue(1, [2]), issue(2, [1])]);
  assert.ok(cycle.length > 0);
});

test('the current wave is the lowest one with open issues', () => {
  const { wave } = waves(phase);
  assert.equal(currentWave(phase, wave), 0);
  const later = phase.map((i) => ([10, 11, 12].includes(i.number) ? { ...i, open: false } : i));
  assert.equal(currentWave(later, wave), 2);
  assert.equal(currentWave(phase.map((i) => ({ ...i, open: false })), wave), null);
});

test('a gate blocks only the open roots of the phase', () => {
  const phaseWithoutGate = [issue(20), issue(21), issue(22, [21]), issue(23, [], false), issue(24, [{ number: 99, open: true }])];
  assert.deepEqual(gateLinks([...phaseWithoutGate, issue(30)], 30), [20, 21, 24]);
});

test('gating again changes nothing once the roots wait on the gate', () => {
  assert.deepEqual(gateLinks(phase, 10), []);
});

test('the gate must be in the phase', () => assert.throws(() => gateLinks(phase, 99), /not in this phase/));

test('a phase is found by number or title, case ignored', () => {
  const phases = [{ number: 1, title: 'Scores' }, { number: 2, title: 'Practice plan' }];
  assert.equal(findPhase(phases, '2').title, 'Practice plan');
  assert.equal(findPhase(phases, 'scores').number, 1);
  assert.equal(findPhase(phases, 'nope'), null);
});
