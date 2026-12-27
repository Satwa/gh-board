// Every GitHub read and write goes through the gh CLI, so the board needs no token handling or dependency of its
// own: it acts as whoever is signed in to gh. `{owner}` and `{repo}` are resolved by gh from GH_REPO or the
// repository in the current folder.
import { execFileSync } from 'node:child_process';
import { droppedLabels, statusOf, toTask, NEEDS_HUMAN } from './tasks.mjs';

/** What gh said went wrong, without the command line (which holds whole GraphQL queries). */
export function ghFailure(stderr, fallback = 'gh failed') {
  const lines = String(stderr ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const message = lines.length ? lines.slice(0, 3).join('\n') : fallback;
  // gh can't tell which repository the board is: say how to name it.
  return /parsing "(owner|repo)"/.test(message) ? `${message}\nRun gh board inside a clone of the project, or set GH_REPO=owner/repo.` : message;
}

export function gh(...args) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(ghFailure(e.stderr, `gh ${args[0]} failed`));
  }
}

export function graphql(query, vars = {}) {
  const fields = Object.entries(vars).flatMap(([k, v]) => [typeof v === 'number' ? '-F' : '-f', `${k}=${v}`]);
  return JSON.parse(gh('api', 'graphql', '-f', `query=${query}`, '-F', 'owner={owner}', '-F', 'name={repo}', ...fields)).data;
}

const OPEN_ISSUES = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(states: OPEN, first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { id number title body status { name } milestone { title }
        labels(first: 50) { nodes { name } }
        blockedBy(first: 50) { nodes { number } } } } } }`;

/** Every open issue as a task, page by page. */
export function openTasks(config) {
  const tasks = [];
  let after;
  do {
    const page = graphql(OPEN_ISSUES, after ? { after } : {}).repository.issues;
    tasks.push(...page.nodes.map((i) => toTask(i, config)));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : undefined;
  } while (after);
  return tasks;
}

/** Open milestones as phases: due date first (none last), then milestone number. */
export function phases() {
  const { repository } = graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {
    milestones(states: OPEN, first: 100) { nodes { number title description dueOn
      open: issues(states: OPEN) { totalCount } closed: issues(states: CLOSED) { totalCount } } } } }`);
  return repository.milestones.nodes
    .map((m) => ({ number: m.number, title: m.title, description: m.description ?? '', dueOn: m.dueOn, open: m.open.totalCount, closed: m.closed.totalCount }))
    .sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || a.number - b.number);
}

const PHASE_ISSUES = `query($owner: String!, $name: String!, $n: Int!, $after: String) {
  repository(owner: $owner, name: $name) { milestone(number: $n) {
    issues(first: 100, after: $after, states: [OPEN, CLOSED]) {
      pageInfo { hasNextPage endCursor }
      nodes { number title state status { name } labels(first: 50) { nodes { name } }
        blockedBy(first: 50) { nodes { number state } } } } } } }`;

/** Every issue of a phase, open and closed, page by page. */
export function phaseIssues(milestone, config) {
  const issues = [];
  let after;
  do {
    const page = graphql(PHASE_ISSUES, after ? { n: milestone, after } : { n: milestone }).repository.milestone.issues;
    for (const i of page.nodes) {
      const open = i.state === 'OPEN';
      issues.push({
        number: i.number,
        title: i.title,
        open,
        status: open ? statusOf(i.status?.name, i.labels.nodes.map((l) => l.name), config.statuses) : 'closed',
        blockers: i.blockedBy.nodes.map((b) => ({ number: b.number, open: b.state === 'OPEN' })),
      });
    }
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : undefined;
  } while (after);
  return issues;
}

/** Native statuses the repository offers, by name. */
export function nativeStatuses() {
  const { repository } = graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {
    planningStatuses(first: 20) { nodes { id name } } } }`);
  return new Map((repository.planningStatuses?.nodes ?? []).map((s) => [s.name, s.id]));
}

const ISSUE = `query($owner: String!, $name: String!, $n: Int!) { repository(owner: $owner, name: $name) {
  issue(number: $n) { id labels(first: 50) { nodes { name } } blockedBy(first: 50) { nodes { number } }
    timelineItems(itemTypes: [LABELED_EVENT], last: 50) { nodes { ... on LabeledEvent { createdAt label { name } } } } } } }`;

/** An issue's id, labels, blockers and the labels its label-added events added, oldest first. */
export function issue(number) {
  const i = graphql(ISSUE, { n: number }).repository.issue;
  if (!i) throw new Error(`#${number} is not an issue of this repository`);
  return {
    id: i.id,
    labels: i.labels.nodes.map((l) => l.name),
    added: i.timelineItems.nodes.map((e) => e.label.name), // oldest first
    blockers: i.blockedBy.nodes.map((b) => b.number),
  };
}

/**
 * Set a task's board status. `needs-human` is a flag added on top of the native status; any other status sets the
 * native one and lowers the flag, and ready or backlog also release the claim. Closing statuses (Done, Not planned)
 * are never set here: closing the issue does it.
 */
export function move(number, status, config) {
  if (status === NEEDS_HUMAN) return void gh('issue', 'edit', String(number), '--add-label', NEEDS_HUMAN);
  const name = config.statuses[status];
  if (!name) throw new Error(`unknown status "${status}" (use ${[...Object.keys(config.statuses), NEEDS_HUMAN].join(', ')})`);
  const id = nativeStatuses().get(name);
  if (!id) throw new Error(`native status "${name}" is not available in this repository`);
  const target = issue(number);
  graphql(
    `mutation($issue: ID!, $status: ID!) { setIssueStatus(input: { issueId: $issue, statusId: $status }) { issue { number } } }`,
    { issue: target.id, status: id },
  );
  const dropped = droppedLabels(status, target.labels);
  if (dropped.length) gh('issue', 'edit', String(number), '--remove-label', dropped.join(','));
  return dropped;
}

/** Files a pull request changes, all pages. */
export function prFiles(pr) {
  return gh('api', '--paginate', `repos/{owner}/{repo}/pulls/${pr}/files`, '--jq', '.[].filename').split('\n').filter(Boolean);
}

/** A pull request's labels, and the issues it closes with their labels. */
export function prContext(pr) {
  const { pullRequest } = graphql(
    `query($owner: String!, $name: String!, $n: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $n) {
      labels(first: 50) { nodes { name } }
      closingIssuesReferences(first: 50) { totalCount nodes { number labels(first: 50) { nodes { name } } } } } } }`,
    { n: pr },
  ).repository;
  if (!pullRequest) throw new Error(`#${pr} is not a pull request of this repository`);
  const refs = pullRequest.closingIssuesReferences;
  // A reference the token can't see comes back null, and past 50 the rest are unread: both are marked unreadable.
  const closing = refs.nodes.map((i) => (i ? { number: i.number, labels: i.labels.nodes.map((l) => l.name) } : { number: null, labels: null }));
  if (refs.totalCount > refs.nodes.length) closing.push({ number: null, labels: null });
  return { labels: pullRequest.labels.nodes.map((l) => l.name), closing };
}

/** A file's text at a git ref, or null when it doesn't exist there. */
export function fileAt(path, ref) {
  try {
    const out = execFileSync('gh', ['api', `repos/{owner}/{repo}/contents/${path}?ref=${ref}`, '--jq', '.content'], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return Buffer.from(out, 'base64').toString('utf8');
  } catch (e) {
    if (/HTTP 404/.test(String(e.stderr))) return null;
    throw e;
  }
}
