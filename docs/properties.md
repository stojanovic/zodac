# Properties and approvals

A property is a hand-written Lean theorem about generated code, with a sentence that says the same in English. Lean checks that the theorem is true. Only a person can check that it says what the sentence says, so `zodac verify --config` passes a property only when its proof is accepted **and** a trusted person approved exactly this statement.

`zodac.config.json` lists the property files under `properties` and the approver list and protected branch under `approvals` ([config.md](config.md)).

## The registry

Beside a property file `<Module/Path>.lean` sits `<Module/Path>.registry.json`:

```json
{
  "version": 1,
  "module": "Wallet.Properties",
  "checks": ["Wallet.Rules.canSpend"],
  "properties": [
    {
      "theorem": "spend_positive",
      "sentence": "A spend that is allowed is above zero.",
      "assumptions": ["h: canSpend accepts the amount"],
      "process": "full"
    }
  ],
  "acceptedSurvivors": [],
  "approvals": []
}
```

| Key | Meaning |
| --- | --- |
| `checks` | Full names of functions that only check inputs. They get their own mutation score. |
| `properties[i].theorem` | The theorem's name without the namespace, which is the module name minus its last segment: `Wallet.spend_positive` here. |
| `properties[i].sentence` | What the theorem says, for a reader who does not know Lean. |
| `properties[i].assumptions` | One `name: what must hold` per assumption of the theorem. |
| `properties[i].process` | `full` when it went through the whole approval process, `before-process` when it existed before there was one. |
| `properties[i].killsNothing` | Optional. Why no mutant can break this property. |
| `properties[i].frozen` | Optional. Hashes written with an approval, used only to name what moved. They approve nothing. |
| `acceptedSurvivors` | Mutants no property notices, each with the reason that is fine. They still count as survived. |
| `approvals` | Signed approvals and retirements. New ones are added at the end; none is ever changed or removed. |

A public theorem of the property file that the registry does not list is not an error. The report names it under `helpers`, so a property someone left out is visible. A listed theorem that does not exist is unproven.

## Do not state a rule with the function it checks

A property says little about a function that its own statement uses to say what is right. When that function is wrong, both sides are wrong in the same way, and the proof still holds.

Take a rule that a spend counts through the last day, inclusive, where `spentThrough` uses `counts` to pick the spends:

| Statement | When `counts` uses `<` instead of `≤` |
| --- | --- |
| `kept = min carried (spentThrough spends lastDay)` | Still proven, because `kept` and `spentThrough` both use `counts`. |
| `counts spend lastDay = true ↔ spend.day ≤ lastDay` | The proof fails. |

So give each function that decides something a property in plain terms: comparisons, fields and numbers, not other functions of the same code. `zodac mutate` helps to find the missing ones: look at each surviving change in a function that a property's statement uses.

## What an approval covers

The signature covers one digest per property. The digest changes, and the property needs approval again, when any of these changes:

- **The statement**, and every hand-written helper and every type it uses, directly or through another helper.
- **What its assumptions rely on:** the body of every generated function, helper and type an assumption reaches, also through another function. A looser check behind an assumption makes the theorem say something else, though its text is the same.
- **The sentence, the assumptions or the process** in the registry.

These need no new approval:

- **The proof.** Lean judges it on every run.
- **The body of a generated function that only the conclusion uses.** The statement names it by its signature, and the proof has to hold for the new body. This is what lets code change under an approved property.
- The other registry keys, the `inputs` file and saved results.

"Generated" is decided from the AST `verify` has just compiled from the TypeScript, not from the committed AST file.

## When a property is approved

Of the approvals signed by a trusted key, the last one that names the property must approve its current digest. Otherwise it awaits approval, with the reason:

| Reason | What happened |
| --- | --- |
| `never approved` | No trusted approval names it. |
| `the statement changed` | The theorem says something else now. |
| `<name>, which the statement uses, changed` | A helper or type of the statement changed. |
| `<name>, which its assumptions rely on, changed` | An assumption reaches this function, helper or type. |
| `the sentence, the assumptions or the process changed` | The registry entry was edited. |
| `the approval is by a key that is not trusted` | The approver list does not have the key, or not on that date. |
| `the approval is new and its key is not trusted today` | The key has ended, or its first day has not come. The base does not have this approval yet, so sign it again with a current key. |
| `it was retired` | A later approval retired it, and it is still listed. |
| `there is no approver list` | Neither the base nor the working tree has one. |

**After a Lean upgrade** the approvals still count. An approval covers your definitions by content and Lean's own by name, so the report notes how many properties were approved under another version. Read in Lean's release notes whether a built-in definition the statements use changed, and sign those properties again if one did.

The next step is `zodac property approve <Full.Name> --config <path> --key <file>`, run by a person who has read the statement.

## The commands

Each takes `--config <path>`. Each first checks that the generated files match the TypeScript and that the property file builds, and stops if not.

| Command | What it does |
| --- | --- |
| `zodac property list` | Prints every listed property, its status, whether it is approved, and what moved since. Always exits 0 when it could check them. |
| `zodac property show <Full.Name>` | Prints the statement and everything it depends on, with neutral theorem names and no comments. It leaves out the sentence too, so a reader has to say in their own words what the statement claims. Exits 1 when a warning says the printed form could mislead. |
| `zodac property examples <Full.Name>` | Prints up to six cases to judge without knowing where they come from. |
| `zodac property approve [<Full.Name>...] --key <file>` | Shows the named properties, or every one that awaits approval, and signs them as one approval. |
| `zodac property retire <Full.Name> --key <file>` | Signs that a property is no longer required, and removes it from its registry. |

### Judging examples

`examples` needs a current result of `zodac mutate`, and exits 2 without one. It prints JSON:

```json
{ "theorem": "Wallet.doubled_sum", "cases": [{ "id": "4be0a1c29f3d", "input": [3], "part": "Wallet.doubled a = a + a", "sides": "left {\"$bigint\":\"6\"}, right {\"$bigint\":\"6\"}" }] }
```

`input` lists the values in the order the statement takes them. `part` is the part of the statement the sides belong to: a statement that joins several claims with `∧` has one part per claim, and each case shows one of them. `sides` shows what the two sides of an equation or a comparison came to. For an equivalence (`↔`) it shows whether each side holds, such as `left true, right false`. It is empty for a part of another form, such as `x ≠ 0`. `note` is there when there were too few cases of one kind.

Some cases show what the code does, and some what a changed version of it did when it broke the property. Nothing in the output says which. Write a file that gives each case's `id` the answer `"right"` or `"wrong"`, and pass it with `--answers <file>`. That prints only the cases where the answer differs or is missing, and exits 1 when there is one. `--seed` picks the cases, so give the same one both times.

### Approving

`approve` prints, for each property, the sentence, the assumptions, what changed since the last approval, and the text `show` prints. Then it asks once for `yes`. It asks on the terminal itself and refuses when stdin or stdout is not one, and no option skips the question.

It signs nothing when one of the properties is unproven, has a counterexample saved by `zodac test`, or prints with a warning. Name the other properties to approve those. After signing, it judges the new registries as `verify` would, and writes them only when every entry counts: not with a key the approver list lacks, and not with a date before the property's last approval. Then it prints which files to commit. Dates are in UTC, and the same text by the same key counts once a day: to approve again what you retired or changed back today, sign tomorrow.

`retire` asks in the same way. Retire a property before you remove its file from the config. If someone already deleted it from the registry, `retire` still works for a property the base lists. To move a property to another file, move its theorem and its registry entry, approve it there, then retire it: `retire` takes the file the property left first, and names the file it is about to change. A property that was never approved needs no retirement: delete its registry entry. A retirement is for exactly the text the base approved last, so one signed for a property of the same name in another file does not count.

### Setting up a key

An approver signs with an SSH key. Make one for this purpose, with a passphrase:

```sh
ssh-keygen -t ed25519 -C ana@example.com -f ~/.ssh/property-approval
```

The approver list is the file `approvals.signers` names, in OpenSSH's allowed-signers format, one key per line:

```
ana@example.com namespaces="property-approval" ssh-ed25519 AAAAC3Nz...
```

`namespaces` keeps the key from counting for anything else signed with it. While there is no list, `zodac property approve --key ~/.ssh/property-approval` prints this line for your key and stops. Add it and merge it to the protected branch: once the branch has a list, a change to it counts only after it is merged.

To end a key's use, add `valid-before="YYYYMMDD"` to its line instead of deleting it. The approvals the protected branch has by then stay valid. One that is not merged yet has to be signed again with a current key: the signer writes the date, so an earlier date proves nothing.

## The base

A change must not be able to approve itself, so the approver list, the `approvals` key and the earlier registries are read from the **base**: the commit given with `--base`, or `origin/<branch>`, or `<branch>` when there is no such remote branch. Compared with it:

- The approvals of the base are still there, unchanged and in the same order.
- An approval the base does not have is by a key that is trusted today, as well as on the approval's date.
- A property approved at the base is still listed, or a signed approval retires it.
- A property file the base's config lists is still configured, or all its properties are retired.
- Only the base's approver list counts once it has one. Until then the working tree's is used, and the report says `the approver list is not on <branch> yet`.

Any difference is an error of its own, also when every listed property is approved. If the base cannot be read, as in a shallow clone, `verify` stops with exit code 2 and says how to fetch it.

A project with neither `properties` nor `approvals` in its config never calls git, unless `--base` is given.

## Statuses

| Status | Meaning |
| --- | --- |
| `proven` | Lean accepts the proof in a separate kernel run, and it uses only axioms the checker approves. A `sorry`, an axiom of the file or `native_decide` makes it unproven. |
| `tested` | It is not proven, and `zodac test` passed on the current source. |
| `stated` | Neither. |

The status says nothing about approval: a proven property may await approval, and an approved one may be unproven. Proof, test and approval are three separate facts in the report.

`verify` exits 1 when a listed property is unproven, awaits approval, or has a counterexample `zodac test` saved for the current source. A missing or outdated test result does not fail it. When a property file does not build, all its properties are unproven, each naming Lean's error or the theorem that failed, and the other files are still checked. When a module the file covers does not build, its properties are not checked, and `verify` exits 2.

## Known limits

- **Building a project runs its code.** Lean runs a file's own macros and `#eval` commands while it builds, with the rights of whoever runs `verify`. Do not run it on a change you would not run a script from.
- **A value that decides how much a library function looks at is not seen as an assumption.** A claim about `xs.take (limit s)` says nothing when `limit s` is 0, and a change to `limit` is not shown as a change to an assumption. The same goes for a list or an optional value a library function branches on, as in `(found s).elim True p`. A true-or-false value passed to a library function is seen as one. Write a condition as an assumption of the theorem.
- **Some recursive definitions are shown only in compiled form.** A recursion on two arguments at once, such as merging two sorted lists, by two definitions that call each other, or on patterns more than three constructors deep gets the note "is recursive and is shown in compiled form", and a property with a note cannot be approved. Write such a helper with one shrinking argument.
- **Some properties that mislead nobody get a note and cannot be approved.** Lean reads every printed definition and statement again, and a note says when it cannot, or when it does not get the same thing. That happens to a type's own `==`, `+` or `≤`, to a type class of your own, to a field of a structure with a type parameter, to a statement or helper over `α : Type u` (`α : Type` is fine), to `match h : x with`, to a function passed on without its arguments, as in `Function.Injective List.length`, and to a loop that returns early. A `match` prints only when its patterns are constructors, numbers and texts, and some whose patterns overlap get "does not behave as an ordinary match". A text with a character such as `é` or `€` has "unexpected characters", a decimal number does not show its type, and two private lemmas of one name cannot be told apart. Use a named function, `fun (xs : List Int) => xs.length`, plain characters, a fraction, or another name.
- **Two printed names can leave out where they come from.** When a helper of yours is in a namespace of Lean's own, such as `Int.keep`, Lean's functions of that namespace print without it: `fmod a b` for `Int.fmod a b`. And when an unknown type has two orders in scope, `a ≤ b` does not say which one is meant.
- **What changed is read from the merged registry.** For an approval that is not merged yet, the list comes from the change itself, and a line says so. The statement printed below it is always the current one.
- **Whoever can use the key can approve.** The signature shows which key signed, not that a person read the statement. Keep the key where an agent or a CI job cannot use it.
- **The branch name comes from the working tree.** A change can point `approvals.branch` at another branch, or remove both `properties` and `approvals`. It can also move the config, and the report then only notes that the base has no such file. CI should name both itself: `zodac verify --config zodac.config.json --base <commit of the protected branch>`.
