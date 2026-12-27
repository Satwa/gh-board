import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../src/config.mjs';
import { init } from '../src/init.mjs';
import { labelsFor } from '../src/labels.mjs';
import { render, templateVars } from '../src/render.mjs';

const fresh = () => mkdtempSync(join(tmpdir(), 'gh-board-'));
const read = (root, path) => readFileSync(join(root, path), 'utf8');
const guide = readFileSync(new URL('../BOARD.md', import.meta.url), 'utf8');

test('render keeps or drops blocks, inline or on their own lines', () => {
  assert.equal(render('a\n{{#if x}}\nb\n{{/if}}\nc', { x: false }), 'a\nc');
  assert.equal(render('a\n{{#if x}}\nb\n{{/if}}\nc', { x: true }), 'a\nb\nc');
  assert.equal(render('one{{#if x}}, two{{/if}}.', { x: false }), 'one.');
  assert.equal(render('hi {{name}} ${{ github.token }}', { name: 'Robin' }), 'hi Robin ${{ github.token }}');
});

test('light init writes the settings and four GitHub files with the four-field form', () => {
  const root = fresh();
  const done = init(root, { preset: 'light', decider: 'Robin' });
  assert.equal(done.filter((d) => d.action === 'wrote').length, 5);
  const settings = JSON.parse(read(root, '.github/board.json'));
  assert.equal(settings.preset, 'light');
  assert.equal(settings.decider, 'Robin');
  const form = read(root, '.github/ISSUE_TEMPLATE/task.yml');
  for (const field of ['Goal', 'Out of scope', 'Touches', 'Acceptance']) assert.match(form, new RegExp(`label: ${field}`));
  assert.doesNotMatch(form, /Contract changes|Shared additions|Message keys/);
  assert.match(read(root, '.github/ISSUE_TEMPLATE/decision.yml'), /only Robin can answer/);
  assert.match(read(root, '.github/pull_request_template.md'), /## Not verified/);
  assert.match(read(root, '.github/workflows/review-gate.yml'), /\$\{\{ github\.event\.pull_request\.number \}\}/);
  for (const path of ['.github/ISSUE_TEMPLATE/task.yml', '.github/pull_request_template.md'])
    assert.doesNotMatch(read(root, path), /\{\{[#/]?\w/, `${path} has no template marks left`);
});

test('full init renders the contract layers and the extra fields from the settings', () => {
  const root = fresh();
  init(root, { preset: 'full' });
  const form = read(root, '.github/ISSUE_TEMPLATE/task.yml');
  assert.match(form, /- label: "core types"\n\s+- label: "API types"/);
  assert.match(form, /Names this task adds to packages\/shared/);
  assert.match(form, /Keys of src\/i18n\/messages\.ts/);
  assert.match(read(root, '.github/pull_request_template.md'), /- \[ \] DB schema/);
});

test('init keeps existing files, --force rewrites them but never the settings', () => {
  const root = fresh();
  init(root, { decider: 'Robin' });
  writeFileSync(join(root, '.github/board.json'), JSON.stringify({ decider: 'Sam', areas: ['oven'] }));
  assert.ok(init(root).every((d) => d.action === 'kept'));
  const forced = init(root, { force: true, decider: 'ignored' });
  assert.equal(forced.find((d) => d.path === '.github/board.json').action, 'kept');
  assert.match(read(root, '.github/ISSUE_TEMPLATE/decision.yml'), /only Sam can answer/);
});

test('an unknown preset fails before writing anything', () => {
  const root = fresh();
  assert.throws(() => init(root, { preset: 'huge' }), /preset/);
  assert.ok(!existsSync(join(root, '.github')));
});

test('the guide renders for both presets and both merge modes with no marks left', () => {
  for (const settings of [{}, { preset: 'full', contractLayers: ['API types'], shared: { package: 'lib' }, catalog: { path: 'copy.ts' } }, { merge: 'coordinator' }]) {
    const text = render(guide, templateVars(resolveConfig({ decider: 'Robin', ...settings })));
    assert.doesNotMatch(text, /\{\{[#/]?\w/);
    assert.match(text, /Robin/);
  }
  const light = render(guide, templateVars(resolveConfig({})));
  assert.doesNotMatch(light, /Message keys|size:s/);
  assert.match(render(guide, templateVars(resolveConfig({ merge: 'coordinator' }))), /The coordinator merges/);
  assert.doesNotMatch(light, /## Phases/);
  const phased = render(guide, templateVars(resolveConfig({ phases: true })));
  assert.match(phased, /## Phases/);
  assert.doesNotMatch(phased, /\{\{[#/]?\w/);
  assert.match(light, /The product owner merges every pull request/, 'a sentence never starts in lower case');
});

test('labels follow the preset and the areas', () => {
  const names = (c) => labelsFor(resolveConfig(c)).map(([n]) => n);
  assert.ok(names({ areas: ['oven'] }).includes('area:oven'));
  assert.ok(!names({}).includes('size:s'));
  assert.ok(names({ preset: 'full' }).includes('size:s'));
  assert.ok(!names({}).some((n) => n.startsWith('status:')), 'status is native, never a label');
});
