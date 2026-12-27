// gh board: GitHub Issues as a kanban for agents, on GitHub's native issue status. `gh board help` lists commands.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CONFIG_PATH, loadConfig, parseConfig, repoRoot, resolveConfig } from './config.mjs';
import { ACTIVE, claimWinner, findConflicts, obstacles, pickNext } from './conflicts.mjs';
import { AUTO, HUMAN, reviewGate } from './gate.mjs';
import { fileAt, gh, issue, move, nativeStatuses, openTasks, prFiles, prLabels } from './github.mjs';
import { init } from './init.mjs';
import { labelsFor } from './labels.mjs';
import { render, templateVars } from './render.mjs';
import { NEEDS_HUMAN } from './tasks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

const USAGE = `gh board <command>

  list                          open tasks by status, with blockers and claims
  next                          the best task to claim right now
  conflicts                     active tasks that can't run at the same time, and why
  claim <n> <agent>             claim a ready task: checks status, blockers and conflicts, then moves it to in-progress
  move <n> <status>             backlog | ready | in-progress | in-review | needs-human
  link <n> <blocker>...         mark #n as blocked by other issues (native blocked-by)
  unlink <n> <blocker>...       remove those blocked-by relations
  shared                        names active tasks add to the shared package (full preset)
  labels                        create or update the labels, and check the native statuses exist
  init [--preset light|full] [--decider <name>] [--force]
                                write ${CONFIG_PATH}, the issue forms, the PR template and the review-gate workflow
  guide                         the working agreement for this project, for agents and people
  gate <pr> [--base <ref>]      label a pull request review:human or review:auto-approved (run by the action)
`;

const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
};

const number = (value, what = 'issue number') => {
  if (!/^\d+$/.test(value ?? '')) throw new Error(`${what} expected, got "${value ?? ''}"`);
  return Number(value);
};

function list(config) {
  const tasks = openTasks(config);
  const open = new Set(tasks.map((t) => t.number));
  for (const status of [NEEDS_HUMAN, 'in-review', 'in-progress', 'ready', 'backlog'])
    for (const t of tasks.filter((x) => x.status === status)) {
      const waiting = t.blockers.filter((n) => open.has(n)).map((n) => `#${n}`);
      const notes = [
        t.agent && `(${t.agent})`,
        t.rank !== 1 && `[${t.rank === 0 ? 'high' : 'low'}]`,
        t.layers.length && `[contract: ${t.layers.join(', ')}]`,
        waiting.length && `[blocked by ${waiting.join(', ')}]`,
      ].filter(Boolean);
      console.log(`${status.padEnd(12)} #${t.number} ${t.title}${notes.length ? `  ${notes.join(' ')}` : ''}`);
    }
}

function claim(config, n, agent) {
  if (!agent || !/^[\w.-]+$/.test(agent)) throw new Error('agent name expected (letters, digits, . _ -)');
  const tasks = openTasks(config);
  const task = tasks.find((t) => t.number === n);
  const why = task ? obstacles(task, tasks, config) : ['not an open issue'];
  if (why.length) return fail(`cannot claim #${n}:\n  ${why.join('\n  ')}`);
  const label = `agent:${agent}`;
  gh('label', 'create', label, '--color', 'cccccc', '--force');
  gh('issue', 'edit', String(n), '--add-label', label);
  const after = issue(n);
  const winner = claimWinner(after.labels, after.events);
  if (winner !== agent) {
    gh('issue', 'edit', String(n), '--remove-label', label);
    return fail(`cannot claim #${n}: ${winner} claimed it at the same time`);
  }
  gh('issue', 'comment', String(n), '--body', `claimed by ${agent}`);
  move(n, 'in-progress', config);
  console.log(`#${n} claimed by ${agent}`);
}

function labels(config) {
  for (const [name, color, description] of labelsFor(config))
    gh('label', 'create', name, '--color', color, '--description', description, '--force');
  console.log(`${labelsFor(config).length} labels ensured`);
  const offered = nativeStatuses();
  const missing = Object.values(config.statuses).filter((s) => !offered.has(s));
  if (missing.length)
    fail(`native statuses missing in this repository: ${missing.join(', ')}. Rename them in board.json "statuses" or in the repository's issue settings.`);
}

function gate(pr, base) {
  // Read the settings from the base branch, so a pull request can't loosen the rules that judge it.
  const text = base ? fileAt(CONFIG_PATH, base) : null;
  const config = text ? parseConfig(text) : base ? resolveConfig({}) : loadConfig();
  const current = prLabels(pr);
  const { label, reasons } = reviewGate(prFiles(pr), current, config);
  const other = label === HUMAN ? AUTO : HUMAN;
  const args = ['pr', 'edit', String(pr), '--add-label', label];
  if (current.includes(other)) args.push('--remove-label', other);
  gh(...args);
  console.log(`#${pr} → ${label}${reasons.length ? `\n  ${reasons.join('\n  ')}` : ''}`);
}

function main(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      preset: { type: 'string' },
      decider: { type: 'string' },
      force: { type: 'boolean', default: false },
      base: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [command, ...args] = positionals;
  if (!command || command === 'help' || values.help) return void console.log(USAGE);
  if (command === 'init') {
    for (const { path, action } of init(repoRoot(), values)) console.log(`${action.padEnd(5)} ${path}`);
    console.log(`\nNext: review ${CONFIG_PATH} (decider, areas, humanPaths), run \`gh board init --force\` if you changed it,\nthen \`gh board labels\`, and tell agents to read \`gh board guide\` (e.g. one line in AGENTS.md).`);
    return;
  }
  if (command === 'gate') return gate(number(args[0], 'pull request number'), values.base);

  const config = loadConfig();
  switch (command) {
    case 'list':
      return list(config);
    case 'next': {
      const tasks = openTasks(config);
      const best = pickNext(tasks, config);
      return void console.log(best ? `#${best.number} ${best.title}` : 'nothing to claim right now');
    }
    case 'conflicts': {
      const found = findConflicts(openTasks(config).filter((t) => ACTIVE.includes(t.status)), config);
      for (const c of found) console.log(`#${c.a} ↔ #${c.b}: ${c.reasons.join('; ')}`);
      return void (found.length || console.log('no conflicts'));
    }
    case 'claim':
      return claim(config, number(args[0]), args[1]);
    case 'move':
      move(number(args[0]), args[1], config);
      return void console.log(`#${args[0]} → ${args[1]}`);
    case 'link':
    case 'unlink': {
      const n = number(args[0]);
      const blockers = args.slice(1).map((b) => number(b, 'blocker issue number'));
      if (!blockers.length) throw new Error('at least one blocker expected');
      for (const b of blockers) gh('issue', 'edit', String(n), command === 'link' ? '--add-blocked-by' : '--remove-blocked-by', String(b));
      return void console.log(`#${n} ${command === 'link' ? 'blocked by' : 'no longer blocked by'} ${blockers.map((b) => `#${b}`).join(', ')}`);
    }
    case 'shared': {
      if (!config.shared) return fail('no shared package: set "shared" in board.json (full preset)');
      const tasks = openTasks(config).filter((t) => ACTIVE.includes(t.status) && t.shared.length);
      for (const t of tasks) console.log(`#${t.number} adds ${t.shared.join(', ')}`);
      return void (tasks.length || console.log('no shared additions in active tasks'));
    }
    case 'labels':
      return labels(config);
    case 'guide':
      return void console.log(render(readFileSync(join(HERE, '..', 'BOARD.md'), 'utf8'), templateVars(config)));
    default:
      fail(`unknown command "${command}"\n\n${USAGE}`);
  }
}

try {
  main(process.argv.slice(2));
} catch (e) {
  fail(e.message);
}
