---
description: Looks for holes in properties you already have, wrong code they would accept and behavior none of them covers.
argument-hint: <Full.Name of a property, or a module>
---

# Property holes

Look for what the properties miss. The target: $ARGUMENTS

A property can be true, proven and approved, and still accept code that anyone would call wrong. This command finds such cases and shows them. It fixes nothing.

## Rules

- Change no property, registry, approver list, generated Lean or TypeScript. The only new files are the breaker's scratch files.
- Never run `zodac property approve` or `zodac property retire`.
- Exit code 2 from any command means the tooling failed. Report it and stop: it says nothing about the properties.
- Report only what a command or a compiled Lean file shows. List a suspicion as a suspicion.

Run every command from the project root. If the shell does not find `zodac`, `ZODAC.md` says how to run it.

## Step 1: Find the properties

```
zodac property list --config zodac.config.json
```

`zodac.config.json` says which modules each property file covers, under `covers`. If the target is a property, take that one and the modules its file covers. If it is a module, take every listed property of the files that cover it. If it is missing or matches nothing, show the list and ask which one.

With more than five properties, say how many there are and ask whether to attack all of them or a few, because each one takes an agent of its own.

## Step 2: Collect the survivors

For each covered module:

```
zodac mutate --config zodac.config.json --module <Module.Name>
```

A survivor is a small change to the code that no property noticed. Leave out the ones shown as accepted. For each other one, read the line it names and say in plain words what the changed code does differently. Some changes make no difference to any result: mark those, with the reason.

Also note the properties that killed nothing, and the ones that judged no change, with the reason printed.

## Step 3: Attack

For each property, take its sentence and assumptions from the registry beside its property file. Start one `property-breaker` agent with the full name, the sentence, the assumptions and the survivors in the functions the property is about. Do not tell it what you expect to find.

Before you report a finding, check that its scratch file exists and compiles without `sorry`, a new `axiom` or `native_decide`.

## Step 4: Report, and stop

Two lists, worst first:

1. **Properties that are too weak.** For each: the sentence, the wrong code or the input it allows, and the scratch file that shows it.
2. **Behavior no property covers.** Survivors that change a result, grouped by function. For each group, one plain sentence that would have caught them, for the person to accept, change or drop.

Then one line each for what was tried without a result, for the changes that make no difference, and for what could not be judged. "No holes found" is a normal answer, and not proof that there are none.

**STOP.** The person decides about each hole:

- **Strengthen the property.** Its statement changes, so it needs approval again.
- **Add a property.** Start the `property` command with the sentence.
- **Accept it.** The person records a survivor, with the reason, under `acceptedSurvivors` in the registry.

Ask whether to delete the scratch files. Do not commit them.
