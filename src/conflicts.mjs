// Which tasks can't run at the same time, and why a task can't be claimed. Pure, tested offline.
import { globsOverlap } from './globs.mjs';

export const ACTIVE = ['ready', 'in-progress', 'in-review'];
const BUSY = ['in-progress', 'in-review'];

const keysOverlap = (x, y) => {
  const group = (k) => (k.endsWith('.*') ? k.slice(0, -1) : null);
  const gx = group(x);
  const gy = group(y);
  return x === y || (gx !== null && y.startsWith(gx)) || (gy !== null && x.startsWith(gy));
};

/**
 * Two tasks that both touch the message catalog are compared key by key, since nearly every UI task edits it.
 * Adding or rewording different keys is fine. A removal, a rename or an unreadable line collides with any other
 * catalog task, because something else may still read that key. Undeclared keys fall back to the file rule.
 */
export function catalogReasons(a, b, catalog) {
  const missing = [a, b].filter((t) => !t.messageKeys.length).map((t) => `#${t.number}`);
  if (missing.length) return [`both touch ${catalog}, no message keys declared on ${missing.join(', ')}`];
  const reasons = [];
  for (const t of [a, b])
    for (const k of t.messageKeys)
      if (!['add', 'reword'].includes(k.op))
        reasons.push(k.op === '?' ? `#${t.number} has an unreadable message key line "${k.key}"` : `#${t.number} ${k.op}s ${k.key}`);
  const names = (t) => t.messageKeys.flatMap((k) => (k.to ? [k.key, k.to] : [k.key]));
  for (const x of names(a)) for (const y of names(b)) if (keysOverlap(x, y)) reasons.push(`both change message key ${x}`);
  return reasons;
}

/** Why two tasks collide, or [] when they can run side by side. */
export function pairReasons(a, b, config) {
  const catalog = config.catalog?.path;
  const reasons = [];
  for (const x of a.touches)
    for (const y of b.touches) {
      if (catalog && x === catalog && y === catalog) reasons.push(...catalogReasons(a, b, catalog));
      else if (globsOverlap(x, y)) reasons.push(`both touch ${x === y ? x : `${x} ↔ ${y}`}`);
    }
  for (const layer of a.layers) if (b.layers.includes(layer)) reasons.push(layer === 'contract' ? 'both change the contract' : `both change ${layer}`);
  for (const name of a.shared)
    if (b.shared.some((m) => m.toLowerCase() === name.toLowerCase())) reasons.push(`both add ${name} to ${config.shared?.package}`);
  return [...new Set(reasons)];
}

/** Every pair of tasks that collides, with the reasons. */
export function findConflicts(tasks, config) {
  const found = [];
  tasks.forEach((a, i) => {
    for (const b of tasks.slice(i + 1)) {
      const reasons = pairReasons(a, b, config);
      if (reasons.length) found.push({ a: a.number, b: b.number, reasons });
    }
  });
  return found;
}

/**
 * Every reason a task can't be claimed now, or [] when it can. `next` and `claim` both use it, so the task `next`
 * suggests is exactly one `claim` accepts. Only work already in progress or in review holds a task back: two ready
 * tasks that collide go to whoever claims first. With an agent, it also holds one task in progress per agent.
 */
export function obstacles(task, tasks, config, agent) {
  const open = new Set(tasks.map((t) => t.number));
  const busy = tasks.filter((t) => t.number !== task.number && BUSY.includes(t.status));
  return [
    ...(task.status === 'ready' ? [] : [`status is ${task.status}`]),
    ...(task.agent ? [`already claimed by ${task.agent}`] : []),
    ...(agent
      ? tasks
          .filter((t) => t.number !== task.number && t.agent === agent && t.status === 'in-progress')
          .map((t) => `${agent} already has #${t.number} in progress: finish it, or move it back to ready`)
      : []),
    ...task.blockers.filter((n) => open.has(n)).map((n) => `blocked by #${n}`),
    ...busy.flatMap((b) => {
      const reasons = pairReasons(task, b, config);
      return reasons.length ? [`conflicts with #${b.number}: ${reasons.join('; ')}`] : [];
    }),
  ];
}

/** The best task to claim now: highest priority, then oldest. */
export function pickNext(tasks, config) {
  return [...tasks].sort((a, b) => a.rank - b.rank || a.number - b.number).find((t) => !obstacles(t, tasks, config).length) ?? null;
}

/**
 * Who holds a task when two agents claim it at once. `claim` reads then writes, so both may pass the check; after
 * writing, each re-reads the issue and the `agent:` label added first wins. "First" is the label's position in the
 * issue's timeline, not its timestamp: timestamps have one-second precision, so two claims in the same second would
 * otherwise need a tie-break that can let both win. Both sides read the same timeline, so exactly one keeps the task.
 * @param {string[]} labels the issue's current labels
 * @param {string[]} added labels of the issue's label-added events, oldest first
 */
export function claimWinner(labels, added) {
  // A label's latest addition counts (it may have been removed and added again); one older than the events read sorts first.
  const position = (label) => added.lastIndexOf(label);
  const agents = labels.filter((l) => l.startsWith('agent:'));
  return agents.sort((x, y) => position(x) - position(y) || x.localeCompare(y))[0]?.slice(6) ?? null;
}
