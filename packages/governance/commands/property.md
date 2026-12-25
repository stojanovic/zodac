---
description: Takes one plain sentence about your code to a proven Lean property that a person has checked and can approve.
argument-hint: <one sentence that must always be true>
---

# Property

Take one sentence through seven steps, in order. The sentence: $ARGUMENTS

A proof only shows that the code meets the Lean statement. These steps check that the statement says what the person meant.

## Rules

- One sentence at a time. If it holds two claims, ask the person which one goes first.
- Where a step says **STOP**, end your turn and wait for the person. Never answer for them.
- Agents never sign. Never run `zodac property approve` or `zodac property retire`, and never edit a registry or the approver list.
- Exit code 2 from any command means the tooling failed. Report it and stop: it says nothing about the property.
- When the statement changes, every result after step 1 is out of date. Go back to step 1.

Run every command from the project root. If the shell does not find `zodac`, `ZODAC.md` says how to run it. `<Full.Name>` is the theorem's full name, such as `Shop.total_nonneg`.

## Before you start

Ask the person for what is missing: the sentence, its assumptions (each as `name: what must hold`), and which property file it belongs to, if `zodac.config.json` lists more than one under `properties`. Write down the sentence exactly as they wrote it.

## Step 1: Write

Start the `property-writer` agent with the sentence, the assumptions and the property file's module.

Show the person what it could not express. If that is anything but "nothing", **STOP** and ask whether to change the sentence or the theorem.

Then give the person this entry to add to `properties` in the registry beside the property file, and **STOP** until it is there:

```json
{ "theorem": "<name without the namespace>", "sentence": "<the sentence>", "assumptions": ["<name>: <what must hold>"], "process": "full" }
```

Once it is there, check the proof:

```
zodac verify --config zodac.config.json
```

It exits with 1, because the property awaits approval. That is expected here. If it says that the property is unproven or that its file does not build, show the reason and **STOP**.

If the guard later refuses a new version of this theorem because it is already listed, ask the person to take the entry out until the statement is settled.

## Step 2: Test

```
zodac test --config zodac.config.json
```

- A counterexample: show the input, then **STOP**. Either the sentence or the code is wrong, and the person decides which.
- `not-tested`: report the reason. Too few inputs meeting the assumptions often means that they are too narrow. **STOP** and ask how to go on.
- `passed`: continue.

## Step 3: Read

```
zodac property show <Full.Name> --config zodac.config.json
```

If it exits with 1, printing has a warning: show it and **STOP**.

Start the `property-reader` agent. Its prompt is that output and nothing else: not the sentence, the theorem's name, the file or what you think it means.

## Step 4: Compare

Put the sentence and the reading side by side for the person, both word for word. List every difference: an input one covers and the other does not, a condition only one has, "at most" against "exactly", and anything under "What it does not say" that the sentence promises.

On any difference, however small, **STOP**. The person decides whether to change the sentence, change the theorem or accept the difference. Never explain a difference away.

## Step 5: Break

Start the `property-breaker` agent with `<Full.Name>`, the sentence and the assumptions.

- A finding: show it with its scratch file, then **STOP**. The person decides whether the property needs to say more.
- "no finding": say so and continue.

## Step 6: Judge examples blind

The person judges cases before seeing any verdict on them. Half of the cases come from mutants, so run `zodac mutate --config zodac.config.json` first and keep its output to yourself. Skip that only if it ran after the last change to the code and the property file.

```
zodac property examples <Full.Name> --config zodac.config.json
```

Show every case's input, the part it is about and its sides, and ask for "right" or "wrong" on each. If you have a tool that shows the person options to select, use it: one question per case, with only the options "Right" and "Wrong", always in that order, and neither marked as recommended. Do not say what you think, which cases look odd, or that some come from mutants. **STOP** until every case has an answer.

Write the answers, exactly as given, to a JSON file outside the project, as `{ "<id>": "right" }` or `"wrong"` for each case. Then run:

```
zodac property examples <Full.Name> --config zodac.config.json --answers <file>
```

If it exits with 1, an answer differs. Show which one and **STOP**: the property, the code or the person's expectation is off, and only the person can say which. Never change an answer.

## Step 7: Record, and ask for approval

Ask the person how long their own part took, in minutes. Do not estimate it for them.

Add a section to the file beside the property file that has its name with `.process.md` in place of `.lean`. Create the file if it does not exist:

```markdown
## <Full.Name>

- Sentence: <the sentence>
- Agents: <each agent used, how many times, and its model if you know it>
- Differences found: <what steps 1 to 6 turned up and what the person decided, or "none">
- The person's time: <minutes, as they said it>
```

Then ask the person to run this themselves, in their own terminal, with their own key:

```
zodac property approve <Full.Name> --config zodac.config.json --key <file>
```

It shows the statement again, asks for `yes` and signs. Do not run it, and do not ask for the key. The property awaits approval until they have signed, and `zodac verify --config zodac.config.json` says so.
