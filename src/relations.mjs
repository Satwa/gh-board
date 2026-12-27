// Which blocked-by relations a link or unlink actually changes, so the board confirms only what it did. Pure.

/**
 * @param {'link' | 'unlink'} command
 * @param {number} n the issue being blocked
 * @param {number[]} blockers the issues asked for
 * @param {number[]} current the issue's blockers now
 * @returns {{ changes: number[], notes: string[] }}
 */
export function relationChanges(command, n, blockers, current) {
  const changes = [];
  const notes = [];
  for (const b of new Set(blockers)) {
    if (b === n) notes.push(`#${n} can't block itself`);
    else if (command === 'link' && current.includes(b)) notes.push(`#${n} was already blocked by #${b}`);
    else if (command === 'unlink' && !current.includes(b)) notes.push(`#${n} was not blocked by #${b}`);
    else changes.push(b);
  }
  return { changes, notes };
}
