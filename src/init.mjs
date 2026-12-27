// `gh board init`: writes the settings and the GitHub files a project needs. Files only, no GitHub calls, so it can
// be reviewed in a pull request before anything changes on the board. Existing files are kept unless --force.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG_PATH, parseConfig, presetDefaults, resolveConfig } from './config.mjs';
import { render, templateVars } from './render.mjs';

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates');

// Template → where it goes in the project. The workflow is copied as is: it holds GitHub's own `${{ }}` syntax.
const FILES = [
  ['task.yml', '.github/ISSUE_TEMPLATE/task.yml', true],
  ['decision.yml', '.github/ISSUE_TEMPLATE/decision.yml', true],
  ['pull_request_template.md', '.github/pull_request_template.md', true],
  ['review-gate.yml', '.github/workflows/review-gate.yml', false],
];

/**
 * @param {string} root the project's repository root
 * @param {{ preset?: string, decider?: string, force?: boolean }} options preset and decider only seed a new board.json
 * @returns {{ path: string, action: 'wrote' | 'kept' }[]}
 */
export function init(root, { preset, decider, force = false } = {}) {
  const done = [];
  const write = (path, text) => {
    const file = join(root, path);
    if (existsSync(file) && !force) return done.push({ path, action: 'kept' });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    done.push({ path, action: 'wrote' });
  };

  // Settings first. An existing board.json is the source of truth and is never overwritten, even with --force:
  // editing it and re-running `init --force` regenerates the GitHub files from it.
  const settingsFile = join(root, CONFIG_PATH);
  if (existsSync(settingsFile)) done.push({ path: CONFIG_PATH, action: 'kept' });
  else {
    const seed = presetDefaults(preset, decider);
    resolveConfig(seed); // an unknown preset fails here, before anything is written
    mkdirSync(dirname(settingsFile), { recursive: true });
    writeFileSync(settingsFile, `${JSON.stringify(seed, null, 2)}\n`);
    done.push({ path: CONFIG_PATH, action: 'wrote' });
  }
  const config = parseConfig(readFileSync(settingsFile, 'utf8'));

  const vars = templateVars(config);
  for (const [template, path, rendered] of FILES) {
    const text = readFileSync(join(TEMPLATES, template), 'utf8');
    write(path, rendered ? render(text, vars) : text);
  }
  return done;
}
