import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig } from '../src/config.mjs';
import { droppedLabels, layersOf, messageKeys, rankOf, section, sharedAdditions, statusOf, tickedLayers, toTask } from '../src/tasks.mjs';

const light = resolveConfig({});
const full = resolveConfig({ preset: 'full', contractLayers: ['domain types', 'API types'], shared: { package: 'lib/shared' }, catalog: { path: 'lib/copy.ts' } });
const body = (sections) => Object.entries(sections).map(([k, v]) => `### ${k}\n\n${v}\n`).join('\n');

test('a form section is read without list marks, backticks or empty answers', () => {
  assert.deepEqual(section(body({ Touches: '- `src/oven/**`\n\nsrc/timer.ts', Goal: 'x' }), 'touches'), ['src/oven/**', 'src/timer.ts']);
  assert.deepEqual(section(body({ Touches: '_No response_' }), 'touches'), []);
});

test('only declared contract layers count when ticked', () => {
  const b = body({ 'Contract changes': '- [X] domain types\n- [ ] API types\n- [x] something else' });
  assert.deepEqual(tickedLayers(b, ['domain types', 'API types']), ['domain types']);
});

test('shared additions split on lines and commas, none means nothing', () => {
  assert.deepEqual(sharedAdditions(body({ 'Shared additions': 'Recipe, Pantry\n`Shelf`' })), ['Recipe', 'Pantry', 'Shelf']);
  assert.deepEqual(sharedAdditions(body({ 'Shared additions': 'none' })), []);
});

test('message keys parse ops, renames and unreadable lines', () => {
  const keys = messageKeys(body({ 'Message keys': 'add oven.*\nrename timer.go timer.start\nreword home.title\nmove x' }));
  assert.deepEqual(keys, [
    { op: 'add', key: 'oven.*' },
    { op: 'rename', key: 'timer.go', to: 'timer.start' },
    { op: 'reword', key: 'home.title' },
    { op: '?', key: 'move x' },
  ]);
});

test('needs-human wins over the native status, unknown native reads as backlog', () => {
  assert.equal(statusOf('In progress', ['needs-human'], light.statuses), 'needs-human');
  assert.equal(statusOf('Todo', [], light.statuses), 'ready');
  assert.equal(statusOf(undefined, [], light.statuses), 'backlog');
  assert.equal(statusOf('Ready', [], resolveConfig({ statuses: { ready: 'Ready' } }).statuses), 'ready');
});

test('priority labels rank tasks, no label is normal', () => {
  assert.deepEqual([rankOf(['priority:high']), rankOf([]), rankOf(['priority:low'])], [0, 1, 2]);
});

test('light: the contract label is the one shared contract', () => {
  assert.deepEqual(layersOf('', ['contract'], light), ['contract']);
  assert.deepEqual(layersOf('', [], light), []);
});

test('full: ticked layers, or every layer for a bare contract label', () => {
  assert.deepEqual(layersOf(body({ 'Contract changes': '- [x] API types' }), [], full), ['API types']);
  assert.deepEqual(layersOf('', ['contract'], full), ['domain types', 'API types']);
});

test('an issue becomes a task', () => {
  const issue = {
    id: 'I_1', number: 7, title: 'bake', status: { name: 'Todo' },
    body: body({ Touches: 'src/oven/**', 'Shared additions': 'Recipe', 'Message keys': 'add oven.*' }),
    labels: { nodes: [{ name: 'agent:ada' }, { name: 'priority:high' }] },
    blockedBy: { nodes: [{ number: 3 }] },
  };
  const t = toTask(issue, full);
  assert.equal(t.status, 'ready');
  assert.equal(t.agent, 'ada');
  assert.equal(t.rank, 0);
  assert.deepEqual(t.touches, ['src/oven/**']);
  assert.deepEqual(t.shared, ['Recipe']);
  assert.deepEqual(t.blockers, [3]);
  assert.deepEqual(toTask(issue, light).shared, [], 'light ignores shared additions');
});

test('a task carries its milestone as phase only when phases are on', () => {
  const issue = { id: 'I_2', number: 8, title: 't', body: '', status: null, milestone: { title: 'Scores' }, labels: { nodes: [] }, blockedBy: { nodes: [] } };
  assert.equal(toTask(issue, resolveConfig({ phases: true })).phase, 'Scores');
  assert.equal(toTask(issue, light).phase, null);
  assert.equal(toTask({ ...issue, milestone: null }, resolveConfig({ phases: true })).phase, null);
});

test('moving back to ready or backlog releases the claim, any move lowers needs-human', () => {
  const labels = ['agent:ada', 'needs-human', 'area:app'];
  assert.deepEqual(droppedLabels('ready', labels), ['agent:ada', 'needs-human']);
  assert.deepEqual(droppedLabels('backlog', labels), ['agent:ada', 'needs-human']);
  assert.deepEqual(droppedLabels('in-review', labels), ['needs-human']);
  assert.deepEqual(droppedLabels('needs-human', labels), []);
});
