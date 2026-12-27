import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig } from '../src/config.mjs';
import { claimWinner, findConflicts, obstacles, pickNext } from '../src/conflicts.mjs';

const light = resolveConfig({});
const full = resolveConfig({ preset: 'full', contractLayers: ['domain types', 'API types'], shared: { package: 'lib/shared' }, catalog: { path: 'lib/copy.ts' } });
const task = (number, touches, more = {}) => ({ number, touches, status: 'ready', blockers: [], layers: [], shared: [], messageKeys: [], rank: 1, ...more });

test('tasks touching the same folder conflict', () => {
  const found = findConflicts([task(1, ['src/oven/**']), task(2, ['src/oven/timer.ts'])], light);
  assert.equal(found.length, 1);
  assert.match(found[0].reasons[0], /src\/oven/);
});

test('two light contract tasks conflict even on different paths', () => {
  const found = findConflicts([task(1, ['a'], { layers: ['contract'] }), task(2, ['b'], { layers: ['contract'] })], light);
  assert.deepEqual(found[0].reasons, ['both change the contract']);
});

test('full: different contract layers run side by side, the same layer does not', () => {
  assert.equal(findConflicts([task(1, ['a'], { layers: ['API types'] }), task(2, ['b'], { layers: ['domain types'] })], full).length, 0);
  assert.equal(findConflicts([task(1, ['a'], { layers: ['API types'] }), task(2, ['b'], { layers: ['API types'] })], full).length, 1);
});

test('full: the same shared name conflicts, case ignored', () => {
  const found = findConflicts([task(1, ['a'], { shared: ['Recipe'] }), task(2, ['b'], { shared: ['recipe'] })], full);
  assert.deepEqual(found[0].reasons, ['both add Recipe to lib/shared']);
});

test('full: additive catalog work on different keys is free', () => {
  const a = task(1, ['lib/copy.ts'], { messageKeys: [{ op: 'add', key: 'oven.*' }] });
  const b = task(2, ['lib/copy.ts'], { messageKeys: [{ op: 'reword', key: 'home.title' }] });
  assert.equal(findConflicts([a, b], full).length, 0);
});

test('full: catalog collisions on the same key, a removal or undeclared keys', () => {
  const add = (n, key) => task(n, ['lib/copy.ts'], { messageKeys: [{ op: 'add', key }] });
  assert.equal(findConflicts([add(1, 'oven.*'), add(2, 'oven.timer')], full).length, 1, 'a group covers its keys');
  assert.equal(findConflicts([add(1, 'a.b'), task(2, ['lib/copy.ts'], { messageKeys: [{ op: 'remove', key: 'c.d' }] })], full).length, 1);
  assert.equal(findConflicts([add(1, 'a.b'), task(2, ['lib/copy.ts'])], full).length, 1);
});

test('light treats the catalog file like any other file', () => {
  const a = task(1, ['lib/copy.ts'], { messageKeys: [{ op: 'add', key: 'a' }] });
  const b = task(2, ['lib/copy.ts'], { messageKeys: [{ op: 'add', key: 'b' }] });
  assert.equal(findConflicts([a, b], light).length, 1);
});

test('obstacles: status, claim, open blocker and busy conflicts', () => {
  const oven = task(1, ['src/oven/**']);
  assert.deepEqual(obstacles(oven, [oven], light), []);
  assert.deepEqual(obstacles({ ...oven, status: 'backlog' }, [oven], light), ['status is backlog']);
  assert.deepEqual(obstacles({ ...oven, agent: 'ada' }, [oven], light), ['already claimed by ada']);
  assert.deepEqual(obstacles({ ...oven, blockers: [2] }, [oven, task(2, [])], light), ['blocked by #2']);
  assert.deepEqual(obstacles({ ...oven, blockers: [2] }, [oven], light), [], 'a closed blocker no longer holds');
  const busy = task(3, ['src/oven/door.ts'], { status: 'in-review' });
  assert.equal(obstacles(oven, [oven, busy], light).length, 1);
  assert.deepEqual(obstacles(oven, [oven, task(3, ['src/oven/**'])], light), [], 'another ready task does not hold it');
});

test('next picks the highest priority, then the oldest, claimable task', () => {
  const tasks = [task(5, ['a']), task(9, ['b'], { rank: 0 }), task(2, ['c'], { rank: 0, agent: 'bo' })];
  assert.equal(pickNext(tasks, light).number, 9);
  assert.equal(pickNext([task(1, [], { status: 'backlog' })], light), null);
});

test('a simultaneous claim goes to the agent label added first in the timeline', () => {
  assert.equal(claimWinner(['agent:ada', 'agent:zed', 'area:app'], ['area:app', 'agent:zed', 'agent:ada']), 'zed');
  assert.equal(claimWinner(['agent:ada'], ['agent:zed', 'agent:ada']), 'ada', 'a removed label no longer counts');
  assert.equal(claimWinner(['agent:ada', 'agent:zed'], ['agent:ada', 'agent:zed', 'agent:ada']), 'zed', 'a label added again counts from its latest addition');
  assert.equal(claimWinner(['agent:ada', 'agent:zed'], ['agent:zed']), 'ada', 'a label older than the events read was there first');
  assert.equal(claimWinner(['area:app'], []), null);
});

test('both claimants compute the same winner whatever they saw first', () => {
  // Ada re-reads before Zed writes, so she sees only herself; Zed then sees both, in timeline order.
  assert.equal(claimWinner(['agent:ada'], ['agent:ada']), 'ada');
  assert.equal(claimWinner(['agent:ada', 'agent:zed'], ['agent:ada', 'agent:zed']), 'ada');
  // Same second, Zed's name sorting first must not make him win too: order is position, not name.
  assert.equal(claimWinner(['agent:zed', 'agent:ada'], ['agent:ada', 'agent:zed']), 'ada');
});

test('an agent holds one task in progress at a time', () => {
  const held = task(3, ['x'], { status: 'in-progress', agent: 'ada' });
  const free = task(5, ['y']);
  assert.deepEqual(obstacles(free, [held, free], light, 'ada'), ['ada already has #3 in progress: finish it, or move it back to ready']);
  assert.deepEqual(obstacles(free, [held, free], light, 'bo'), []);
  assert.deepEqual(obstacles(free, [{ ...held, status: 'in-review' }, free], light, 'ada'), [], 'work in review frees the agent');
  assert.deepEqual(obstacles(free, [held, free], light), [], 'next, without an agent, ignores it');
});
