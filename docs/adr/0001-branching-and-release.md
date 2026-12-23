# Branching and release flow

Development happens on `dev`; `main` is protected and always represents the latest released version. A release is cut only by merging `dev → main` via PR (squash) after CI and manual vault tests pass, then tagging the merge commit with the manifest version; the tag is the sole trigger for deploying the three satellite plugin repos.

## Considered Options

- **Direct commits to `main` + manual tag push** — dropped: no gate between untested code and the published plugins, and a stray `workflow_dispatch` could publish from any branch.
- **Feature / release branches on top of `dev`** — dropped: single maintainer and one synchronized three-variant build; extra branches add merge overhead without reducing risk.
- **Allowing `workflow_dispatch` on `release.yml`** — dropped: it bypassed the "merged to main first" rule and could deploy dev code to three public repos.

## Consequences

- `main` requires a PR with a passing `verify` check and disallows direct pushes, including for admins.
- `release.yml` verifies both tag↔manifest version and that the tagged commit is an ancestor of `origin/main`.
- Obsidian UI test results live in each test vault's `测试检查清单.md` and act as a manual release gate recorded in `docs/runbook.md`; CI cannot enforce it.
