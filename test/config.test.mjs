import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig, presetDefaults, resolveConfig } from '../src/config.mjs';

test('defaults: light, decider-merged, standard native statuses, settings always human', () => {
  const c = resolveConfig({});
  assert.equal(c.preset, 'light');
  assert.equal(c.merge, 'decider');
  assert.equal(c.statuses.ready, 'Todo');
  assert.ok(c.humanPaths['.github/board.json']);
  assert.ok(c.humanPaths['.github/workflows/**']);
});

test('both preset defaults are valid settings', () => {
  for (const preset of ['light', 'full']) assert.doesNotThrow(() => resolveConfig(presetDefaults(preset, 'Robin')));
});

test('project paths add to the always-human ones', () => {
  const c = resolveConfig({ humanPaths: { 'db/**': 'schema' } });
  assert.equal(c.humanPaths['db/**'], 'schema');
  assert.ok(c.humanPaths['.github/board.json']);
});

test('every problem is reported at once', () => {
  assert.throws(
    () => resolveConfig({ preset: 'huge', merge: 'anyone', aras: [], statuses: { done: 'Done' } }),
    (e) => /unknown key "aras"/.test(e.message) && /preset/.test(e.message) && /merge/.test(e.message) && /unknown status "done"/.test(e.message),
  );
});

test('full-only rules are refused on light', () => {
  assert.throws(() => resolveConfig({ catalog: { path: 'x' } }), /needs "preset": "full"/);
});

test('wrong value types are refused', () => {
  assert.throws(() => resolveConfig({ areas: 'app' }), /"areas" must be an array/);
});

test('phases is an opt-in flag on either preset', () => {
  assert.equal(resolveConfig({}).phases, false);
  assert.equal(resolveConfig({ phases: true }).phases, true);
  assert.equal(resolveConfig({ preset: 'full', phases: true }).phases, true);
  assert.throws(() => resolveConfig({ phases: 'yes' }), /"phases" must be a boolean/);
});

test('broken JSON names the settings file', () => {
  assert.throws(() => parseConfig('{ "preset": '), /^Error: \.github\/board\.json is not valid JSON/);
});
