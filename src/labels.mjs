// The labels a project's board uses, derived from its settings. Status is not a label: it is the native issue status.
import { AUTO, HUMAN } from './gate.mjs';
import { CONTRACT, NEEDS_HUMAN } from './tasks.mjs';

/** @returns {[name: string, color: string, description: string][]} */
export function labelsFor(config) {
  const who = config.decider;
  const merger = config.merge === 'decider' ? who : 'the coordinator';
  return [
    [NEEDS_HUMAN, 'd93f0b', `Waiting for ${who}: a flag on top of any status`],
    [CONTRACT, 'b60205', `Changes a shared contract: ${who} approves before merge`],
    [HUMAN, 'd93f0b', `PR: ${who} reviews and approves before merge`],
    [AUTO, '0e8a16', `PR: checks and one agent review are enough, ${merger} merges`],
    ['priority:high', 'b60205', 'Unblocks others or is urgent: pick first'],
    ['priority:low', 'e4e4e4', 'Nice to have, follow-up: pick when nothing else is ready'],
    ...(config.preset === 'full'
      ? [
          ['size:s', 'c2e0c6', 'Up to 2 hours'],
          ['size:m', 'bfd4f2', 'Up to a day'],
          ['size:l', 'f9d0c4', 'Too big: split it'],
        ]
      : []),
    ...config.areas.map((a) => [`area:${a}`, '1d76db', `Lives in ${a}`]),
  ];
}
