// The review gate labels every pull request `review:human` (the decider approves before merge) or
// `review:auto-approved` (green checks plus one agent review are enough). Pure, tested offline.
import { matches } from './globs.mjs';
import { CONTRACT, NEEDS_HUMAN } from './tasks.mjs';

export const HUMAN = 'review:human';
export const AUTO = 'review:auto-approved';
// `review:human` is in the list so a label added by hand is never taken away by the gate.
const HUMAN_LABELS = [CONTRACT, NEEDS_HUMAN, HUMAN];
// The task is framed on the issue, so a contract flagged there counts even when the pull request carries no label.
const ISSUE_LABELS = [CONTRACT, NEEDS_HUMAN];

/**
 * @param {string[]} files paths the pull request changes
 * @param {string[]} labels the pull request's labels
 * @param {{ number: number | null, labels: string[] | null }[]} closing issues the pull request closes ("Closes #n"),
 *   `labels: null` when the gate couldn't read one
 * @returns {{ label: string, reasons: string[] }}
 */
export function reviewGate(files, labels, config, closing = []) {
  const reasons = labels.filter((l) => HUMAN_LABELS.includes(l)).map((l) => `label ${l}`);
  for (const i of closing) {
    // An issue the gate can't read might be a contract task: never auto-approve on a guess.
    if (!i.labels) reasons.push(i.number ? `closes #${i.number}, which the gate can't read` : "closes issues the gate can't read");
    else for (const l of i.labels) if (ISSUE_LABELS.includes(l)) reasons.push(`closes #${i.number}, labelled ${l}`);
  }
  for (const file of files)
    for (const [glob, why] of Object.entries(config.humanPaths)) if (matches(glob, file)) reasons.push(`${file} (${why})`);
  return { label: reasons.length ? HUMAN : AUTO, reasons };
}
