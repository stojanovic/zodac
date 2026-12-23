# Turning the rules into checks

The agents and commands here carry rules such as "never sign". An agent can miss a rule it was only told. This file asks your agent to back those rules with checks that do not depend on it, with whatever tools your project has. It works with any agent tool.

Give your agent the text below the line, or ask it to follow this file. Keep the rules in the prompts as well: they say what to do, and the checks catch what goes wrong.

---

Use our system and tools (such as linters, regulators, hooks, permissions, sandboxes, branch protection and CI) to make the following deterministic checks.

## What to check

1. **Signing.** An agent cannot run `zodac property approve` or `zodac property retire`, in any form the shell accepts.
2. **The key.** An agent and a CI job cannot read the private key that signs approvals.
3. **Protected files.** An agent cannot change a property registry (`*.registry.json`), the approver list (the file `approvals.signers` names in `zodac.config.json`), `zodac.lock` or generated Lean, whether by an edit tool or from the shell. `zodac compile` may write the last two.
4. **Approved statements.** An agent cannot change the statement of an approved property, or a definition it uses, without a person confirming it.
5. **The config.** An agent cannot remove `properties` or `approvals` from `zodac.config.json`, take a module or a property file out of it, turn off `mustProve`, or change `approvals.branch`, without a person confirming it.
6. **The reader.** The agent that says what a statement means has no tools, and its prompt holds only the output of `zodac property show`.
7. **Scratch files.** The agent that attacks a property writes only under `Scratch/` in the Lean project, and nothing under `Scratch/` can be committed.
8. **The merge.** CI runs `zodac verify --config zodac.config.json --base <commit of the protected branch>` on every pull request, and a failure blocks the merge. Nobody pushes to the protected branch directly.
9. **The checks themselves.** A change to the approver list, the CI workflows or the checks from this list needs a review by a person who approves properties.

`zodac verify` already rejects `sorry`, new axioms and `native_decide` in a listed property, generated files that differ from the TypeScript, and an approved statement that changed. Do not build those again. Checks 3 and 4 only report the same thing earlier.

## How to do it

1. List what we already have for each check, and where. Read the configuration, do not guess.
2. Show the plan before you change anything: for each check, the tool, the file you would change and the change. Wait for confirmation. An agent does not change its own permissions, hooks or CI on its own decision.
3. Prefer a rule that allows known good actions over one that lists bad ones, and prefer a check outside the agent (file permissions, branch protection, CI) over one inside it.
4. A check that fails or crashes must refuse the action.
5. Never weaken or replace an existing check.
6. For every check, show one action that is refused and one similar action that still works.

If we do not have any set of deterministic tools, suggest one that would make a good fit and is not complicated to implement. Do not implement it without the confirmation.

## What to report

One line per check: **enforced**, **partly** or **not possible here**, with the tool and the file. For "partly", say how the check can still be bypassed.

These rules need judgment and stay with the agent and the person. Do not claim a check for them:

- not explaining away a difference between the sentence and the statement;
- not hinting at an answer while a person judges examples;
- not giving the reader a clue about what the author meant;
- not making a weak finding sound strong.
