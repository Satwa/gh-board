// A project's board settings live in `.github/board.json`, so every agent, the CLI and the review gate read the
// same rules from the repository itself. Unknown keys are rejected: a typo would otherwise silently do nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG_PATH = '.github/board.json';
export const PRESETS = ['light', 'full'];
export const MERGE_MODES = ['decider', 'coordinator'];

// Board status → the native issue status it is stored as. Repository owners can rename native statuses,
// so a project may override any of these names.
export const DEFAULT_STATUSES = {
  backlog: 'Backlog',
  ready: 'Todo',
  'in-progress': 'In progress',
  'in-review': 'In review',
};

// A pull request must not be able to loosen the rules that judge it, so changing them always needs the decider.
export const ALWAYS_HUMAN = {
  '.github/board.json': 'board settings',
  '.github/workflows/**': 'CI and the review gate',
};

const KEYS = {
  preset: 'string',
  decider: 'string',
  merge: 'string',
  areas: 'array',
  statuses: 'object',
  humanPaths: 'object',
  contractLayers: 'array',
  shared: 'object',
  catalog: 'object',
  phases: 'boolean',
};
// Rules only the full preset applies: they exist for large monorepos with several shared contracts.
const FULL_ONLY = ['contractLayers', 'shared', 'catalog'];

const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

/** Defaults written by `init` for a preset. */
export function presetDefaults(preset = 'light', decider = 'the product owner') {
  const base = {
    preset,
    decider,
    merge: 'decider',
    areas: ['core', 'app', 'docs'],
    humanPaths: { 'AGENTS.md': 'working agreement' },
  };
  if (preset !== 'full') return base;
  return {
    ...base,
    contractLayers: ['core types', 'API types', 'DB schema'],
    shared: { package: 'packages/shared' },
    catalog: { path: 'src/i18n/messages.ts' },
  };
}

/** Validate raw settings and fill the defaults. Throws with every problem found. */
export function resolveConfig(raw = {}) {
  const problems = [];
  if (typeOf(raw) !== 'object') throw new Error(`${CONFIG_PATH} must hold a JSON object`);
  for (const [key, value] of Object.entries(raw)) {
    if (key === '$schema') continue;
    if (!KEYS[key]) problems.push(`unknown key "${key}"`);
    else if (typeOf(value) !== KEYS[key]) problems.push(`"${key}" must be ${KEYS[key] === 'array' ? 'an' : 'a'} ${KEYS[key]}`);
  }
  const preset = raw.preset ?? 'light';
  if (!PRESETS.includes(preset)) problems.push(`"preset" must be one of ${PRESETS.join(', ')}`);
  const merge = raw.merge ?? 'decider';
  if (!MERGE_MODES.includes(merge)) problems.push(`"merge" must be one of ${MERGE_MODES.join(', ')}`);
  if (preset === 'light')
    for (const key of FULL_ONLY) if (key in raw) problems.push(`"${key}" needs "preset": "full"`);
  for (const key of Object.keys(raw.statuses ?? {}))
    if (!DEFAULT_STATUSES[key]) problems.push(`unknown status "${key}" (use ${Object.keys(DEFAULT_STATUSES).join(', ')})`);
  if (raw.shared && typeof raw.shared.package !== 'string') problems.push('"shared.package" must be a path');
  if (raw.catalog && typeof raw.catalog.path !== 'string') problems.push('"catalog.path" must be a path');
  if (problems.length) throw new Error(`${CONFIG_PATH}: ${problems.join('; ')}`);

  return {
    preset,
    decider: raw.decider ?? 'the product owner',
    merge,
    areas: raw.areas ?? [],
    statuses: { ...DEFAULT_STATUSES, ...raw.statuses },
    humanPaths: { ...ALWAYS_HUMAN, ...raw.humanPaths },
    contractLayers: raw.contractLayers ?? [],
    shared: raw.shared ?? null,
    catalog: raw.catalog ?? null,
    phases: raw.phases ?? false,
  };
}

export function parseConfig(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`${CONFIG_PATH} is not valid JSON: ${e.message}`);
  }
  return resolveConfig(raw);
}

/** The repository root, or null outside a git repository. */
export function gitRoot(cwd = process.cwd()) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

/** The repository root, or the current folder outside a git repository. */
export const repoRoot = (cwd = process.cwd()) => gitRoot(cwd) ?? cwd;

/** Settings of the repository in `cwd`, or the light defaults when it has no board.json yet. */
export function loadConfig(cwd = process.cwd()) {
  const file = join(repoRoot(cwd), CONFIG_PATH);
  return existsSync(file) ? parseConfig(readFileSync(file, 'utf8')) : resolveConfig({});
}
