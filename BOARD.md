# How this project's board works

Agents build, {{decider}} decides. The board is the repository's GitHub Issues: one issue per task, its status is
GitHub's native issue status, and `gh board` is the only tool you need to read and move it. Read this once before
your first task.

## Statuses

| Board status | Native status | Meaning |
|---|---|---|
| `backlog` | Backlog | An idea or a bug, not framed yet. Every new issue starts here |
| `ready` | Todo | Framed with the task form, nothing blocking it: claimable |
| `in-progress` | In progress | Claimed by one agent (`agent:<name>` label), branch open |
| `in-review` | In review | Pull request open |
| closed | Done, Not planned | Never set with `move`: closing the issue does it |

`needs-human` is a **label, not a status**: it sits on top of any status and means the task waits for {{decider}}.
`gh board move <n> needs-human` raises it, any other `move` lowers it.

GitHub also moves statuses on its own: a linked draft pull request → In progress, an open one → In review, closing →
Done. Don't assign people to tasks: GitHub moves an assigned issue back to Todo.

## A task's life

1. **Frame.** Fill the task form: Goal, Out of scope, **Touches** (the path globs the task may change), Acceptance{{#if full}}, plus the contract, shared-name and message-key fields the form asks for{{/if}}{{#if light}}, and the `contract` label by hand if the task changes the shared contract{{/if}}.
   Then mark what must close first: `gh board link <n> <blocker>...`. Blockers are a GitHub relationship, never text in the body.
2. **Claim.** `gh board next` names the best claimable task, `gh board claim <n> <you>` takes it. Claimable means:
   status `ready`, no `agent:` label, every blocker closed, and no conflict with work in progress or in review.
   `claim` re-checks all of it. By convention an agent has one task in progress at a time: the board doesn't check
   it. To give a task back, `gh board move <n> ready`: it removes your `agent:` label so someone else can claim it.
3. **Build** on branch `t/<n>-<slug>`, in your own worktree, inside the task's Touches only. Need another path?
   Update the issue first and claim again only if `gh board conflicts` stays clean.
4. **Pull request.** Conventional Commits title (`feat(app): add the share sheet`), the template filled, `Closes #<n>`,
   then `gh board move <n> in-review`. Fill **Not verified** with what you could not check yourself.
5. **Merge.** Checks green and one review. {{#if mergeByDecider}}{{Decider}} merges every pull request: agents never merge.{{/if}}{{#if mergeByCoordinator}}The coordinator merges once the checks and its review pass; {{decider}} approves `review:human` pull requests first.{{/if}}

Every follow-up you mention in a pull request or a report becomes an issue (Backlog, usually `priority:low`).

## Conflicts

Two open tasks can't run at the same time when:

- their **Touches** globs could match a common path, or
- both change the same contract{{#if light}} (both carry the `contract` label){{/if}}{{#if contractLayers}} layer (ticked in "Contract changes"){{/if}}{{#if shared}}, or
- both add the same name to `{{sharedPackage}}` ("Shared additions"){{/if}}{{#if catalog}}, or
- both touch `{{catalogPath}}` and their "Message keys" collide: adding or rewording different keys is fine, a removal
  or a rename collides with any other catalog task{{/if}}.

Only work already in progress or in review holds a task back; between two ready tasks, the first to claim wins.
Contract work goes first and alone: tasks that need it are blocked by it.

{{#if phases}}
## Phases

A phase is a GitHub milestone: a group of tasks that ships together, opened with a decision issue when {{decider}}
has to agree to it first. Order inside a phase comes only from blocked-by relations; never write waves by hand.

- `gh board phases`: every open phase, its progress and the wave being worked on.
- `gh board phase <milestone>`: the phase's waves. A wave is 1 + the latest wave among an issue's blockers in the
  phase, so wave 0 can start now and each later wave starts as its blockers close.
- `gh board phase <milestone> --gate <decision>`: the decision issue holds the whole phase. Every task with no
  blocker in the phase gets blocked by it; run it again after adding tasks.

To open a phase: create the milestone (`gh api repos/{owner}/{repo}/milestones -f title="<name>" -f description="<goal>"`),
file the decision issue and the tasks in it, link their blockers, then gate it.

{{/if}}
## When {{decider}} is needed

Open a decision issue (the Decision form): the question in one line, 2–3 options with your recommendation first, what
is blocked. Then pick another task instead of waiting. Always for {{decider}}: money, accounts and keys, scope
changes, privacy and auth, and merging contract changes.

The review gate labels every pull request: `review:human` when it carries `contract` or `needs-human`, or changes a
path listed in `.github/board.json` "humanPaths" (the board settings and workflows always are); `review:auto-approved`
otherwise. Anyone may add `review:human` by hand; the gate never removes it.

## Labels

`needs-human`, `contract`, `priority:high` / `priority:low` (no label = normal){{#if full}}, `size:s` / `size:m` /
`size:l` (l = split it){{/if}}, areas: {{areas}}.

## Known limits

- `claim` reads, then writes. Two agents claiming the same task at once both write their `agent:` label; each then
  re-reads the issue's timeline and only the earliest label stays, so one claim fails cleanly instead of both
  succeeding.
- A task reads its first 50 labels and 50 blockers. Open issues are read page by page, with no limit.
