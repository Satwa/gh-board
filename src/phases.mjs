// Phases: one GitHub milestone per phase of work, ordered by blocked-by relations. Waves are computed from those
// relations rather than written by hand, because hand-written orders drift from the real dependencies.
// Pure, tested offline.

/**
 * Wave of each issue in a phase: 0 when nothing inside the phase blocks it, else 1 + the latest wave among its
 * blockers inside the phase. Closed issues keep their wave, so the plan stays stable while work lands.
 * Blockers outside the phase don't shift waves; `outside` lists the open ones.
 * @param {{ number: number, blockers: { number: number, open: boolean }[] }[]} issues
 * @returns {{ wave: Map<number, number>, cycle: number[], outside: { number: number, blocker: number }[] }}
 */
export function waves(issues) {
  const inPhase = new Map(issues.map((i) => [i.number, i]));
  const wave = new Map();
  const visiting = new Set();
  const cycle = new Set();
  const waveOf = (n) => {
    if (wave.has(n)) return wave.get(n);
    if (visiting.has(n)) {
      cycle.add(n);
      return 0;
    }
    visiting.add(n);
    const inside = inPhase.get(n).blockers.filter((b) => inPhase.has(b.number));
    const w = inside.length ? 1 + Math.max(...inside.map((b) => waveOf(b.number))) : 0;
    visiting.delete(n);
    wave.set(n, w);
    return w;
  };
  for (const i of issues) waveOf(i.number);
  const outside = issues.flatMap((i) =>
    i.blockers.filter((b) => !inPhase.has(b.number) && b.open).map((b) => ({ number: i.number, blocker: b.number })),
  );
  return { wave, cycle: [...cycle].sort((a, b) => a - b), outside };
}

/** The lowest wave that still has open issues: where work happens now. Null when the phase is done. */
export function currentWave(issues, wave) {
  const open = issues.filter((i) => i.open).map((i) => wave.get(i.number));
  return open.length ? Math.min(...open) : null;
}

/**
 * Relations that make `gate` (usually a decision issue) hold the whole phase: every other open issue with no blocker
 * inside the phase gets blocked by it. The rest already wait on those, so the phase waits on the gate transitively.
 * @returns {number[]} issues to mark as blocked by the gate
 */
export function gateLinks(issues, gate) {
  const inPhase = new Set(issues.map((i) => i.number));
  if (!inPhase.has(gate)) throw new Error(`#${gate} is not in this phase: add it to the milestone first`);
  return issues
    .filter((i) => i.open && i.number !== gate && !i.blockers.some((b) => inPhase.has(b.number)))
    .map((i) => i.number);
}

/** Find a phase by milestone number or title (case ignored). */
export function findPhase(phases, nameOrNumber) {
  const wanted = String(nameOrNumber).toLowerCase();
  return phases.find((p) => String(p.number) === wanted || p.title.toLowerCase() === wanted) ?? null;
}
