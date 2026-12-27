# Changelog

Notable changes to gh board. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
versions follow [Semantic Versioning](https://semver.org): a new setting or command is a minor version, a change
that breaks a project's `board.json`, forms or workflow is a major one.

## [Unreleased]

### Changed
- README: the install command pins v1.1.0, and the note on private copies no longer assumes this repository is
  private.

## [1.1.0] - 2026-12-27

### Added
- Phases: one GitHub milestone per phase of work.
  - `gh board phases` lists open phases with their progress and the wave being worked on.
  - `gh board phase <milestone>` shows a phase's waves, computed from blocked-by relations: an issue's wave is 1 + the
    latest wave among its blockers in the phase. Closed issues keep their wave, open blockers outside the phase are
    listed, and blocked-by cycles are reported.
  - `gh board phase <milestone> --gate <n>` makes one issue, usually a decision, hold the whole phase by blocking every
    open task that has no blocker in the phase. Safe to run again.
- `"phases": true` in `board.json` shows each task's phase in `gh board list` and adds a phases section to
  `gh board guide`. Works with both presets.

## [1.0.0] - 2026-12-27

### Added
- `gh board` extension: `list`, `next`, `conflicts`, `claim`, `move`, `link`, `unlink`, `shared`, `labels`, `init`,
  `guide`, `gate`, on GitHub's native issue status with a `needs-human` flag.
- `.github/board.json` settings with `light` and `full` presets, validated.
- Conflicts from Touches overlaps and contracts; full adds contract layers, shared names and a key-by-key message
  catalog.
- Claims that settle two agents claiming the same task at once.
- Review gate action, `Satwa/gh-board/review-gate@v1`, reading the settings from the pull request's base commit.
- `init` templates: four-field task form, decision form, PR template with "Not verified", review-gate workflow.

[Unreleased]: https://github.com/Satwa/gh-board/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/Satwa/gh-board/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Satwa/gh-board/releases/tag/v1.0.0
