# Zodac governance

Zodac proves that your code meets a Lean statement. The material here helps you check that the statement says what you meant, and keeps an approved one from changing without a person's approval.

## Claude Code files

| File | What it is |
| --- | --- |
| `agents/property-writer.md` | Turns one sentence and its assumptions into a theorem in your property file, and proves it. |
| `agents/property-reader.md` | Says what a printed statement guarantees. It has no tools and never sees your sentence, so its reading is independent. |
| `agents/property-breaker.md` | Looks for a wrong implementation that still satisfies the property. Every finding is a Lean file that compiles. |
| `commands/property.md` | `/property <sentence>`: the seven steps from a sentence to a property that is ready for approval. It stops where a person decides. |
| `commands/property-holes.md` | `/property-holes <Full.Name or module>`: looks for wrong code your existing properties accept and behavior none of them covers. It changes nothing. |
| `hooks/property-guard.mjs` | Denies edits by Claude to approved statements and to the files that record approvals. |

`zodac init` copies `agents/`, `commands/` and `hooks/` into your project's `.claude/` directory. Copying them by hand still works. The guard needs Node and nothing else.

With another agent tool, use the same texts as prompts and leave out the header between the `---` lines, which is Claude Code's format.

## Enforce the rules

[ENFORCE.md](ENFORCE.md) lists the rules a tool can check, such as "an agent cannot sign", and asks your agent to enforce them with what your project already has. It works with any agent tool. The guard below is one ready-made part of it, for Claude Code.

## Wire the guard

A person adds this to the project's `.claude/settings.json`. An agent should not change its own permissions.

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit",
        "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/property-guard.mjs\"" }]
      }
    ]
  }
}
```

## What the guard does

It uses the nearest `zodac.config.json` above the edited file. A file with none above it is always allowed. In a project it denies:

- every edit to a property registry, the approver list, `zodac.lock` and generated Lean;
- in a property file whose registry holds an approval, an edit that changes the statement of a listed theorem, a definition in that file, or a command above either one that decides how it reads (`open`, `variable`, `notation`, `instance`);
- any edit it cannot check, with the reason. That includes every file in a project whose `zodac.config.json` it cannot read, and a property file that has no registry yet.

Proofs, comments, new theorems and new definitions may change freely. Until a registry holds its first approval, so may everything else in its property file.

A person creates the registry, beside the property file. For `Shop/Properties.lean` that is `Shop/Properties.registry.json`:

```json
{
  "version": 1,
  "module": "Shop.Properties",
  "checks": [],
  "properties": [],
  "acceptedSurvivors": [],
  "approvals": []
}
```

## What the guard does not do

It is early feedback. It reads Lean with regular expressions, sees only the Edit, Write and MultiEdit tools, and does not see a file changed from the shell. It does not protect `zodac.config.json` either. `zodac verify` is what catches a change to an approved property, so run it in CI on every pull request.
