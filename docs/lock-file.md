# zodac.lock

`zodac compile --config` writes `zodac.lock` beside `zodac.config.json`. Commit it with the generated Lean. It records which source each generated definition and theorem came from, so `zodac verify --config` can tell that a proof is about the current TypeScript. Do not edit it: `verify` recomputes every line.

## Format

```
# Written by `zodac compile --config`. Do not edit: `zodac verify --config` recomputes every line.
lock 1
lean <the text of lean-toolchain>
zodac <hash>
Wallet.Money.low ast:<hash> definition:<hash> statement:<hash>
Wallet.Money.total ast:<hash> definition:<hash> statement:<hash>
```

There is one entry per function, sorted by name. A hash is the first 32 hex digits of a SHA-256. Any other form, such as a repeated entry or a merge conflict's markers, is an error naming the line.

## What each hash covers

| Field | Covers |
| --- | --- |
| `lean` | The Lean version in the project's `lean-toolchain`. It is the text itself, not a hash. |
| `zodac` | The tool: the TypeScript version, the source of the `frontend` package, and the Lean sources of `Ast`, `Semantics`, `StatementCheck` and `Translate`, the file beside each directory included and `Tests.lean` left out. An installed copy uses the hashes of the `frontend` source recorded when it was packed, so the same version gives the same value everywhere, and reads the Lean sources from the installed Lean package. |
| `ast` | The function's own AST, every type it reaches, the conditions of the brands among them, and the `ast` hash of every function it calls or uses as a value, imported ones included. |
| `definition` | The text of the generated Lean definition. |
| `statement` | The text of the generated equivalence theorem's statement. |

## What invalidates an entry

- **A change to the function**, to a type or brand condition it reaches, or to a function it calls or uses as a value, directly or through others. The entries of its callers change too, in other modules as well. Other entries stay as they are.
- **A change to the tool.** Any change to the translator, the frontend or the trusted Lean changes the `zodac` line and invalidates every entry until `compile` runs, even if the generated Lean comes out the same. A new Lean version does the same through the `lean` line.
- **A function added, renamed or removed.** `verify` names an entry that is missing and one the source no longer declares.
- **A module removed from the config.** Its entries go with the next `compile`. Its generated files stay, and nothing checks them any more: delete them.

A change to a comment or to formatting in the TypeScript does not change an `ast` hash.

`zodac verify --config` and `zodac compile --config --check` compare the lock and every generated file with what the source generates. On a difference they name each file or entry and exit 1, and `verify` proves nothing. Run `zodac compile --config` and commit the result.

## Merge conflicts

Do not merge the lines by hand. Resolve the TypeScript first, then take either side of `zodac.lock` and of the generated files, and run `zodac compile --config <zodac.config.json>`. It never reads the old lock, so the result is the same whichever side you took.
