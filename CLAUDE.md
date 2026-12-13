# Zodac

Zodac compiles a strict subset of TypeScript to Lean, with a checked equivalence theorem per function and differential random testing against Node. The specification is the feature-prep document for the TypeScript → Lean compiler in `roadmap/`.

@CONTRIBUTING.md

## Working in this repo as Claude

- **The Bash regulator** (`.claude/hooks/claude-bash-regulator/`) checks every Bash command, segment by segment. A denial names the alternative: follow it instead of working around it.
  - File edits go through Edit or Write, so the lint hook runs on them. No `sed -i`, no `> file`, no `tee` into the repo.
  - Multi-line scripts go to `/tmp/claude-transient/<name>.mjs` and run from there.
  - pnpm, not npm. Dependency changes (`pnpm add`, `lake update`, `elan`) ask first.
  - Publishing (`pnpm publish`, `gh release`, `docker push`, `lake upload`) is always denied: ask the user to run it.
- **Changing permissions is a decision above Undo.** That covers the regulator's rules, `.claude/settings.json` allow and deny lists, and any `.claude/agents/*` definition. Propose the change with its options; never grant yourself a permission.
- **Lint runs after every edit** (`.claude/hooks/lint-changed.mjs`). Fix what it reports before moving on.
- **Planning a feature:** `/feature-prep` writes the intent brief, `/agent-plan` turns it into a plan and a Workflow script, and `/decisions` shows what was decided and what waits on a person.
