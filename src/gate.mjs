// The review gate labels every pull request `review:human` (the decider approves before merge) or
// `review:auto-approved` (green checks plus one agent review are enough). Pure, tested offline.
import { matches } from './globs.mjs';
import { CONTRACT, NEEDS_HUMAN } from './tasks.mjs';

export const HUMAN = 'review:human';
export const AUTO = 'review:auto-approved';
// `review:human` is in the list so a label added by hand is never taken away by the gate.
const HUMAN_LABELS = [CONTRACT, NEEDS_HUMAN, HUMAN];

/** @returns {{ label: string, reasons: string[] }} */
export function reviewGate(files, labels, config) {
  const reasons = labels.filter((l) => HUMAN_LABELS.includes(l)).map((l) => `label ${l}`);
  for (const file of files)
    for (const [glob, why] of Object.entries(config.humanPaths)) if (matches(glob, file)) reasons.push(`${file} (${why})`);
  return { label: reasons.length ? HUMAN : AUTO, reasons };
}
