# Working with Zodac

For an AI agent, or a person, in a project that uses Zodac.

## What this is

A theorem file (`*.theorem.ts`) holds the business logic whose rules must always hold. It is ordinary TypeScript, and the rest of the project imports it like any other module. Zodac translates it to Lean and proves that the translation is equal to the original, so a rule proven in Lean holds for the code, for every input. Node runs the original file, not the translation.

## Run it

Every command here is written `zodac ...`. If the shell does not find it, use `pnpm zodac ...`, or with npm `npm run zodac -- ...` when `package.json` has the script `"zodac": "zodac"`. `node_modules/.bin/zodac ...` always works, and prints nothing but the command's own output.

Run it from the project root. Every command named here takes `--config zodac.config.json`, except `zodac init` and `zodac compare`.

## Set up

You need Node 22.18 or newer, git, and Lean through [elan](https://lean-lang.org/install/).

`zodac init` writes the files that are missing. It never replaces one.

The first command that uses Lean downloads Lean, about 3 GB on disk, when it is not there, and builds Zodac's own Lean code, about 400 MB. That can take a while. Let it finish.

## Check the install

Run these in order. Each one succeeds with exit code 0.

| Command | Success means |
| --- | --- |
| `zodac compile --config zodac.config.json` | The generated files and `zodac.lock` are up to date. |
| `zodac verify --config zodac.config.json` | Every module with `"mustProve": true` is proven, and every listed property is proven and approved. |
| `zodac drt --config zodac.config.json` | Node and Lean gave the same result on every random input. |

## Write a theorem file

1. Create a file such as `src/money.theorem.ts`. Import only from `@zodacjs/stdlib` and other theorem files. Use `bigint` for every number and `Day` from `@zodacjs/stdlib` for a date, make every field `readonly`, and write out every parameter and return type.
2. Add it to `modules` in `zodac.config.json`, after the files it imports:

   ```json
   { "file": "src/money.theorem.ts", "module": "Shop.Money", "mustProve": true }
   ```

3. Run `zodac compile --config zodac.config.json`. A construct that Zodac rejects is reported with a code, such as S101, and a rewrite. Follow the rewrite. Never silence the report.
4. Run `zodac verify --config zodac.config.json`. If a function is unproven, simplify it. If the reason is `depends on unproven f`, correct `f` instead. Do not set `mustProve` to `false` to make the error go away. `was not checked` means the generated Lean does not build. That is a fault in Zodac: report it with the error printed last.
5. Run `zodac drt --config zodac.config.json`. If Node and Lean disagree, report the input it prints.

When the file replaces existing code, compare the two with `zodac compare <file.ts>`. The file exports `comparison`: an object with `inputs` (a fast-check arbitrary), `original` and `port` (each a function of one input), and optionally `cases`, `differences`, and `expected`, the right result where it is known, which finds a mistake the port copied. Write down what the old code does before you port it, draw inputs at and beside every limit, and give a difference a name only when you know its cause. If the old code looks wrong, ask the person: do not decide it.

Commit the theorem file together with the generated Lean, the AST JSON and `zodac.lock`. Never edit generated files: change the TypeScript and compile again.

Git ignores `lean/Scratch/`: use it for trials only. Put Lean you want to keep, such as a lemma for a proof, in the property file or in a module beside it that the property file imports. For `lean/Shop/Properties.lean` that is, for example, `lean/Shop/Lemmas.lean`.

## Business properties

A property is a rule that must always hold, such as "a total is never negative". In Claude Code, use the `/property` command with the rule as one sentence. It stops where a person decides. Wait there for the answer.

## Where to stop

An agent never:

- runs `zodac property approve` or `zodac property retire`;
- edits a registry (`*.registry.json`) or the approver list;
- creates a signing key, or asks for one;
- changes the pinned Lean commit to make an error go away.

When one of these is needed, name what waits for a person, and end the turn.

## For the person

**The guard.** It denies Claude's edits to approved statements and to the files that record approvals. Add it to `.claude/settings.json` yourself, because an agent should not change its own permissions:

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

**Properties and approvals.** Add both keys to `zodac.config.json`:

```json
"properties": [{ "module": "Shop.Properties", "covers": ["Shop.Money"] }],
"approvals": { "signers": "approvers", "branch": "main" }
```

`covers` names modules from `modules`, in the same order. `signers` is the approver list, an OpenSSH allowed-signers file with one line per person: a name, then their public key.

```
ana@example.com namespaces="property-approval" ssh-ed25519 AAAA...
```

`namespaces` keeps the key from counting for anything else signed with it. `branch` is the protected branch that `zodac verify` compares approvals with.

**The registry.** It lists the properties and their approvals. Create it beside the property file before the first `/property`. For `lean/Shop/Properties.lean` that is `lean/Shop/Properties.registry.json`:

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

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Fine. |
| 1 | The code or a proof is at fault, or a property still awaits approval. |
| 2 | The tooling failed, or a file it needs is missing, out of date or does not build. The message says which. No verdict was reached. |
