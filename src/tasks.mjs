// Turns a GitHub issue into the task the board reasons about. Everything here is pure, so it is tested offline.

export const NEEDS_HUMAN = 'needs-human';
export const CONTRACT = 'contract';

/** Lines under a `### <name>` heading of an issue form, without list marks, backticks or empty answers. */
export function section(body, name) {
  const out = [];
  let on = false;
  for (const line of (body ?? '').split(/\r?\n/)) {
    const heading = line.match(/^###\s+(.+?)\s*$/);
    if (heading) on = heading[1].toLowerCase() === name.toLowerCase();
    else if (on) out.push(line.replace(/^[-*`\s]+|[`\s]+$/g, ''));
  }
  return out.filter((l) => l && !/^(_no response_|none)$/i.test(l));
}

/** Contract layers ticked in the "Contract changes" checkboxes, kept only if the project declares them. */
export function tickedLayers(body, layers) {
  const ticked = [];
  let on = false;
  for (const line of (body ?? '').split(/\r?\n/)) {
    const heading = line.match(/^###\s+(.+?)\s*$/);
    if (heading) on = heading[1].toLowerCase() === 'contract changes';
    else if (on) {
      const box = line.match(/^\s*-\s*\[x\]\s*(.+?)\s*$/i);
      const layer = box && layers.find((l) => l.toLowerCase() === box[1].toLowerCase());
      if (layer) ticked.push(layer);
    }
  }
  return ticked;
}

/** "Shared additions": names a task adds to the shared package, one per line or comma-separated. */
export const sharedAdditions = (body) => section(body, 'shared additions').flatMap((l) => l.split(',').map((s) => s.trim()).filter(Boolean));

const KEY_OPS = ['add', 'reword', 'remove', 'rename'];

/**
 * "Message keys": the catalog keys a task changes, one `<op> <key>` per line, `rename <old> <new>` for a rename.
 * A key may end in `.*` for a whole group. A line that does not parse becomes op `?`, treated like a removal.
 */
export function messageKeys(body) {
  return section(body, 'message keys').map((l) => {
    const m = l.match(/^(\w+)\s+(\S+)(?:\s+(?:->|→|to)?\s*(\S+))?$/i);
    const op = m?.[1]?.toLowerCase();
    if (!m || !KEY_OPS.includes(op) || (op === 'rename') !== Boolean(m[3])) return { op: '?', key: l };
    return op === 'rename' ? { op, key: m[2], to: m[3] } : { op, key: m[2] };
  });
}

/** The board status of an issue: the `needs-human` flag wins over the native status it sits on. */
export function statusOf(nativeName, labels, statuses) {
  if (labels.includes(NEEDS_HUMAN)) return NEEDS_HUMAN;
  return Object.keys(statuses).find((s) => statuses[s] === nativeName) ?? 'backlog';
}

/**
 * Labels a move takes off: the `needs-human` flag on any other status, and the `agent:` claim when the task goes
 * back to ready or backlog, since a task nobody works on must be claimable again.
 */
export function droppedLabels(status, labels) {
  if (status === NEEDS_HUMAN) return [];
  const release = ['ready', 'backlog'].includes(status);
  return labels.filter((l) => l === NEEDS_HUMAN || (release && l.startsWith('agent:')));
}

/** 0 = pick first. No priority label means normal. */
export const rankOf = (labels) => (labels.includes('priority:high') ? 0 : labels.includes('priority:low') ? 2 : 1);

/**
 * The contracts a task changes. Light: one shared contract, flagged by the `contract` label. Full: the layers
 * ticked in the form; a `contract` label with nothing ticked counts as every layer, to stay on the safe side.
 */
export function layersOf(body, labels, config) {
  if (config.preset !== 'full' || !config.contractLayers.length) return labels.includes(CONTRACT) ? [CONTRACT] : [];
  const ticked = tickedLayers(body, config.contractLayers);
  if (ticked.length) return ticked;
  return labels.includes(CONTRACT) ? [...config.contractLayers] : [];
}

/** An issue as GraphQL returns it → a task. */
export function toTask(issue, config) {
  const labels = issue.labels.nodes.map((l) => l.name);
  const full = config.preset === 'full';
  return {
    id: issue.id,
    number: issue.number,
    title: issue.title,
    labels,
    status: statusOf(issue.status?.name, labels, config.statuses),
    agent: labels.find((l) => l.startsWith('agent:'))?.slice(6),
    rank: rankOf(labels),
    layers: layersOf(issue.body, labels, config),
    touches: section(issue.body, 'touches'),
    shared: full && config.shared ? sharedAdditions(issue.body) : [],
    messageKeys: full && config.catalog ? messageKeys(issue.body) : [],
    blockers: issue.blockedBy.nodes.map((b) => b.number),
    phase: config.phases ? (issue.milestone?.title ?? null) : null,
  };
}
