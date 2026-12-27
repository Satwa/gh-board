# gh board

GitHub Issues as a kanban for AI agents that build in parallel, with one person deciding. A `gh` extension with no
dependencies beyond Node: it reads GitHub's native issue status and blocked-by relations, finds tasks that would step
on each other, and labels every pull request for a human or an agent review.

```mermaid
flowchart LR
  B["Backlog"] -->|"frame with the task form"| R["Todo = ready"]
  R -->|"gh board claim"| P["In progress"]
  P -->|"open PR"| V["In review"]
  V -->|"merged"| D(("Done"))
  H["needs-human label"] -.-|"flag on any status"| R
```

## Install

Needs [gh](https://cli.github.com) 2.97 or later, signed in, and Node.js 22 or later. The repository must have
GitHub's native issue status (Backlog, Todo, In progress, In review).

```bash
gh extension install Satwa/gh-board --pin v1.1.1
```

From a private copy (a private fork, or this repository while it is private), installing needs a gh session that
can read it, and other repositories can use its review-gate action only if its Actions access allows them (Settings →
Actions → General → Access).

A pinned extension doesn't upgrade on its own: to move to a newer version, `gh extension remove board` and install
again with the new `--pin`.

## Start a project

In the project's repository:

```bash
gh board init --preset light --decider "Robin"
```

That writes, without touching GitHub:

| File | What |
|---|---|
| `.github/board.json` | the settings (below) |
| `.github/ISSUE_TEMPLATE/task.yml` | the task form: Goal, Out of scope, Touches, Acceptance (+ full-preset fields) |
| `.github/ISSUE_TEMPLATE/decision.yml` | a question only the decider can answer, labelled `needs-human` |
| `.github/pull_request_template.md` | Problem, Solution, Demo, Not verified |
| `.github/workflows/review-gate.yml` | runs the review gate on every pull request |

Then edit `board.json`, run `gh board init --force` to regenerate the forms from it, commit, and run
`gh board labels`. Add one line to the project's `AGENTS.md` (or `CLAUDE.md`): *Read `gh board guide` before your
first task.* The guide is the working agreement, rendered for this project's settings and always matching the
installed version.

### The first task

New issues start in Backlog. File one with the task form (on GitHub, or `gh issue create --template task.yml`),
then make it claimable and take it:

```bash
gh board move 1 ready
gh board next
gh board claim 1 agent-a
```

On a light board, a task that changes the shared contract gets the `contract` label by hand
(`gh issue edit 1 --add-label contract`); on a full board, tick the layers in the form's "Contract changes".

## Commands

| Command | Does |
|---|---|
| `gh board list` | open tasks by status, with claims, priorities, contracts and open blockers |
| `gh board next` | the best task to claim now |
| `gh board claim <n> <agent>` | checks status, claim, blockers and conflicts, then labels, comments and moves to In progress |
| `gh board move <n> <status>` | `backlog`, `ready`, `in-progress`, `in-review`, or `needs-human` (a flag). Moving back to `ready` or `backlog` releases the claim |
| `gh board conflicts` | active tasks that can't run at the same time, and why |
| `gh board link <n> <blocker>...` / `unlink` | native blocked-by relations |
| `gh board shared` | names active tasks add to the shared package (full) |
| `gh board phases` | open milestones as phases: progress and the wave being worked on |
| `gh board phase <milestone> [--gate <n>]` | a phase's waves from blocked-by; `--gate` makes issue n hold the whole phase |
| `gh board labels` | create or update the labels, check the native statuses exist |
| `gh board init` | write the settings and GitHub files |
| `gh board guide` | print the working agreement for this project |
| `gh board gate <pr>` | label a pull request `review:human` or `review:auto-approved` (the action runs it) |

`next` and `claim` share one rule (`obstacles`): a task is claimable when it is `ready`, unclaimed, every blocker is
closed, and it doesn't collide with anything in progress or in review.

## Presets

| | light | full |
|---|---|---|
| Native status, `needs-human` flag, priorities, areas | ✓ | ✓ |
| Blocked-by relations | ✓ | ✓ |
| **Touches** overlaps | ✓ | ✓ |
| Contract | one: the `contract` label, added by hand | layers, ticked in the form |
| Shared names (two tasks adding the same type) | | ✓ |
| Message catalog compared key by key | | ✓ |
| Size labels | | ✓ |
| Review gate | ✓ | ✓ |

Light fits a small app built by a few agents in a day. Full fits a monorepo whose packages share types and copy.

## Settings: `.github/board.json`

```json
{
  "preset": "full",
  "decider": "Robin",
  "merge": "decider",
  "areas": ["kitchen", "pantry", "docs"],
  "humanPaths": { "db/**": "schema and access rules", "AGENTS.md": "working agreement" },
  "statuses": { "ready": "Todo" },
  "contractLayers": ["domain types", "API types", "DB schema"],
  "shared": { "package": "packages/shared" },
  "catalog": { "path": "packages/copy/src/messages.ts" },
  "phases": true
}
```

| Key | Default | Meaning |
|---|---|---|
| `preset` | `light` | `light` or `full` |
| `decider` | `the product owner` | who decides: shown in labels, forms and the guide |
| `merge` | `decider` | who merges: `decider` (every PR) or `coordinator` (a coordinating agent, after checks and its review; the decider still approves `review:human`) |
| `areas` | `[]` (`init` writes `core`, `app`, `docs` to start from) | `area:<name>` labels |
| `humanPaths` | `{}` | glob → reason: changing a matching file needs the decider. `.github/board.json` and `.github/workflows/**` always do |
| `statuses` | Backlog, Todo, In progress, In review | native status names, if the repository renamed them |
| `contractLayers` | none | full: the contracts a task can tick |
| `shared` | none | full: `{ "package": path }` for "Shared additions" |
| `catalog` | none | full: `{ "path": file }` for "Message keys" |
| `phases` | `false` | `true`: tasks show their milestone in `list` and the guide explains phases. The phase commands work either way |

Unknown keys and full-only keys on a light board are errors, so a typo never silently does nothing.

## Phases

For work that comes in phases, each a GitHub milestone, often opened by a decision only the decider can take:

```text
$ gh board phase "Scores" --gate 40
#41 #42 #43 now blocked by #40

Scores (milestone 2): 0/9 closed

wave 0   #40 needs-human  decide whether to open the scores phase
wave 1   #41 backlog      import scores
wave 1   #42 backlog      model key signatures
wave 1   #43 backlog      answer with a midi keyboard
wave 2   #44 backlog      draw key signatures
…
```

A wave is 1 + the latest wave among an issue's blockers inside the phase, so the order always matches the
blocked-by relations; nothing to keep in sync by hand. Closed issues keep their wave, blockers outside the phase are
listed, and a blocked-by cycle is reported. `--gate` blocks every open task that has no blocker in the phase, so the
whole phase waits on that one issue; it is safe to run again after adding tasks.

## Review gate

```yaml
jobs:
  label:
    runs-on: ubuntu-latest
    steps:
      - uses: Satwa/gh-board/review-gate@v1
```

It reads `board.json` from the pull request's **base** commit, so a pull request can't loosen the rules that judge
it. It labels `review:human` when the pull request carries `contract` or `needs-human`, or changes a `humanPaths`
file; `review:auto-approved` otherwise. It never removes a `review:human` label added by hand. Pull requests from
forks get a read-only token and can't be labelled.

## Known limits

- **Claims are checked, not locked.** `claim` reads then writes, so two agents can pass the check together. Each then
  re-reads the issue's timeline and only the earliest `agent:` label stays: one claim fails cleanly.
- A task reads its first 50 labels and 50 blockers; open issues are read page by page with no limit.
- Native issue status is a GitHub public preview: its API may change.
- macOS and Linux only (the extension entry is a shell script).

## Develop

```bash
node --test
```

No dependencies: Node's test runner, `node:util` for flags, and `gh` for every GitHub call. Tests use made-up
projects only.

## License

[MIT](LICENSE)
