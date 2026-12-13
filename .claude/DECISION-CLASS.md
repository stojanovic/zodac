# Decision class and the handoff it owes

How `/agent-plan` scores a decision, and what each score obliges the deciding
agent to hand back.

> **Status: the contract is v1 and in force. The boundary map below is a DRAFT and
> has not been ratified.** Until it is, every class it assigns is a proposal, and the
> contract's own rule applies to the map itself: where it is silent, take the higher
> class and log a map gap.

## The problem

`.claude/STEP-COMPLEXITY.md` scores how much *thinking* a step gets. It says nothing
about who may close the decision inside it. An agent running unattended at 3am and a
developer at a keyboard are given the same latitude, so the only thing standing between
a run and an irreversible choice is the agent's own judgement about whether the choice
was a big one. That judgement is made under exactly the conditions that corrupt it:
partial context, mid-task, with finishing the step as the reward.

Complexity asks "how hard is this to get right". Class asks "what does it cost if we got
it wrong". Adding `native_decide` to the statement checker's allowed list is a one-line
change, trivial by complexity and Migrate by class, because every "proven" verdict after
it rests on a trust assumption nobody agreed to.

## The contract (v1)

For every decision you make, ask: **"If this turns out to be wrong, what does it take to
put right?"** Take the class from the boundary map. Classes run from lowest to highest:
Undo, Repair, Migrate, Answer.

- **Undo** (a revert): hand back the result.
- **Repair** (real work, contained to this team): hand back the result and a choice
  story: Chose / Over / Because / Commits us to.
- **Migrate** (coordinated change involving other people): hand back at least two real
  options, or one stated as forced with the constraint that forces it.
- **Answer** (an explanation to someone outside the team with standing to ask, because
  the wrong outcome has reached them and nothing unmakes it): hand back evidence
  labelled observed, inferred, asked or unknown, and your challenges. Do not recommend.

Rules:

- Propose a class at or above the map's floor, never below it.
- Unmapped or unsure: take the higher class and log a map gap.
- A change takes the class of its highest decision.
- Escalate freely and say who it pulls in. A class only ever comes down in writing, with the reason next to it.
- Unattended runs close only Undo. Above Undo, hand back and stop.

## Reading the classes

The ladder is not severity. It is *what putting it right costs*, and the rungs are the
people that cost pulls in: nobody, this team, another team, someone outside.

The discriminator between Repair and Answer is **who the change reaches**. A change that
affects current users is Answer: if a verdict, a report or an output they already rely on
changes, they can ask why. A new default, or anything that reaches only new users or new
configuration, is Repair: nobody has relied on the old behaviour yet. Ask whether an
existing user would notice a difference, not how large or how subtle the change is.

For Zodac, "current users" means anyone running a released version, and anyone whose own
repository holds theorem files, lock files or property files that Zodac produced or checks.
Before the first release that is the first adopter only (see map gap 1).

B19 to B21 read that discriminator for bug fixes, where it would otherwise swallow the
whole category. Fixing a bug changes what users see; that is the point of fixing it, so
B5 taken alone makes every fix an Answer. Two things decide a fix: **who chose the new
outcome**, and **how far the correction spreads**. Both have to come out low for a fix to
be Repair.

On a ticket, somebody with standing has already said the current behaviour is wrong, so
restoring the intended one is Repair (B19). What stays Answer is the part nobody chose: a
behaviour the ticket never raised, or an edge case where the ticket names no expected
outcome and the agent settled it (B20).

**A ticket does not buy down blast radius.** Asking for a fix settles whether the
behaviour was wrong; it says nothing about what correcting it costs.

**No agent closes a change to what decides a verdict on its own (B21).** Zodac's output
that people plan around is the verdict: translation proven, Node comparison passed on N
cases, properties proven. Code that decides one of those is Migrate at the floor, and
Answer the moment it changes verdicts adopters already hold, because a function reported
"proven" yesterday and "tested" today, or the other way round, moves their trust in code
they have shipped. The signal is whether the code decides a verdict, not how large the
change is. When it is arguable whether a helper counts, it counts: that is rule one.

`Do not recommend` at Answer class is the whole point of that rung. If the outcome has
reached someone with standing to ask, the question of what to do about it is theirs.
An agent that hands back a recommendation there has taken a decision that was never its to
take, without saying so, and has dressed the evidence to support it.

## Boundary map (DRAFT, not ratified)

Floors, not ceilings. A decision takes the highest floor it crosses.

### General rows

| ID | Boundary crossed | Floor | Why the cost sits there |
| --- | --- | --- | --- |
| B1 | A function body, a test's shape, a roadmap or doc edit | Undo | `git revert` is the whole repair |
| B2 | An in-repo contract between our own modules: an exported type or signature another package imports, a JSON shape one package writes and another reads, before any release | Repair | Callers must move with it, and they are all ours |
| B3 | Test coverage a plan declines to write for a path | Repair | Being wrong means a defect ships that we then fix |
| B4 | A new default, or a behaviour that reaches **only new users or new configuration** | Repair | Nobody has relied on the old behaviour, so a fix reaches people before they do |
| B5 | A change **current users notice**: an output, report, diagnostic or verdict they already get changes | Answer | They have seen or acted on the old result, and can ask why it moved |
| B6 | Material from an adopter's private repository, or recorded production data, entering this open-source repository | Answer | Once pushed it is public, and deleting it does not unpublish it |
| B7 | Anything that moves money | Answer | Money has moved and someone can ask why |
| B8 | `.claude/settings.json` allow and deny lists, the Bash regulator's rules, `.claude/agents/*` | Migrate | It changes what every future unattended run may do, for everyone who runs one |
| B9 | Tightening a lint rule CI enforces, in `oxlint-plugin/repo.mjs` or an oxlint config | Repair when it flags nothing outside the change; Migrate when it does | It can fail other people's code that the change never touched |
| B10 | A new dependency: an npm package or a Lake package | Repair; Migrate when it joins the trust base (a proof backend, a solver, a Lean library whose axioms the checker must approve) | Removing a library is contained work; a new trust assumption is not |
| B11 | A pinned toolchain version: `lean/lean-toolchain` with `devtools/docker/Dockerfile`, the Node versions DRT runs on | Repair | Contained to the repo, but tactics and engine behaviour can change between versions, so it is never a revert |

### Zodac rows

| ID | Boundary crossed | Floor | Why the cost sits there |
| --- | --- | --- | --- |
| B12 | **The trusted base**: the approved axiom list, the statement checker's rules, what the gate bans (`sorry`, new axioms, `native_decide`), the meaning of `eval`, the statements of standard-library lemmas | Migrate; Answer once a release has shipped with it | Every "proven" verdict rests on it. A weaker base makes past proofs claim more than they show, and nobody can see which ones |
| B13 | **The subset**: admitting or excluding a construct, an operator or a runtime shape, or changing the rule that closes a JavaScript and Lean mismatch | Migrate; Answer when it changes what existing theorem files mean | A construct admitted without its rule is where `eval` and Node disagree undetected, and DRT finds it only if a generator happens to produce the case |
| B14 | **What a verdict claims**: the three results each function reports, what counts as proven, tested or stated, default case counts, which generators decide a verdict | Migrate; Answer once adopters hold verdicts | The report is what people trust instead of reading the proofs |
| B15 | **An approved business property statement**: one that has passed governance and is frozen and hashed | Migrate | The person who approved it in plain words must approve the new one; an agent never edits a frozen statement |
| B16 | **A published format or identifier**, after the first release: the AST JSON, the value codec's tagging, the lock file and its hashes, the verdict report JSON, lint diagnostic codes, file suffixes, config keys | Migrate | Adopters' lock files, CI and agents read them. Before the first release this is B2 |
| B17 | **The shape of generated Lean definitions**: names, argument order, types, encodings, which property files are written against | Repair while only this repo's property files use it; Migrate once an adopter's do | Every property file stated against the old shape stops elaborating |
| B18 | The project's name, branding, licence, or its statement of non-affiliation | Migrate | A rename is the accepted worst case, and it reaches the package name, the docs and every adopter's imports |

### Bug fixes

| ID | Boundary crossed | Floor | Why the cost sits there |
| --- | --- | --- | --- |
| B19 | Restoring documented or intended behaviour, where a ticket establishes that what users get today is wrong **and the fix does not decide a verdict (B21)** | Repair, or Migrate when the broken surface is one adopters call | Somebody with standing already decided the old outcome was wrong, and putting it right reaches no further than the surface it broke |
| B20 | A fix that changes behaviour **the ticket did not ask about**, or picks one of several defensible answers where "correct" was never settled | Answer | Users act on the outcome today and nobody with standing chose the one replacing it |
| B21 | **Anything that decides a verdict**: the statement checker, the gate, how an equivalence proof attempt is judged, the DRT comparison and the codec it compares through, mutant generation and kill judgement, including the inputs any of these order, filter or skip | **Migrate**, and **Answer** when it changes verdicts adopters already hold | No agent closes a change to what decides "proven" or "passed" alone. Once a correction flips verdicts people have shipped on, a revert does not restore their trust in what they shipped |

### Known map gaps

Log new ones here rather than guessing and saying nothing.

1. **Is the first adopter a current user before the first release?** Vacation Tracker
   ports real code against Zodac before v1 ships. Read as yes (B5 and the "once adopters"
   halves of B12 to B17 apply from the moment its repository holds Zodac output).
   Unconfirmed.
2. **Deleting a step's planned scope from a roadmap.** Undo as a file edit, but the
   deletion retires an obligation the acceptance agent would have enforced, and nothing
   reports that it did. Unmapped.
3. **A fix that reverses a recorded decision.** An unattended repair agent can undo a
   decision in the log to clear a type error. No row covers it. Proposal: it takes the
   class of the decision it reverses.
4. **The golden example shaped by adopter test details.** The spec has Vacation Tracker's
   test details shape the golden example without carrying its rules. Where "shaped by"
   becomes "carries adopter material" (B6) is not settled. Read as B6 whenever a value,
   name or case is copied rather than invented.
5. **DRT generators.** Changing a fast-check generator changes what "passed on N cases"
   covers without changing N. Read as B14. Unconfirmed.

## Recording decisions: `roadmap/decision-log.csv`

Every decision above Undo gets a row in one append-only log, so it can be audited later:
when it changed, what was decided, its class, the reasoning, and whose agent made it. Undo
decisions are not logged: a revert fixes them, and they crowd out the ones that matter. The
script refuses them, except a `reclassified` row that lowers an already logged decision to Undo,
because a committed row cannot be removed and would otherwise keep its old class as the label.

```
pnpm decision add --plan roadmap/<plan>.md --decision 7 --title "..." --problem "..." \
  --class migrate --boundary B12 --event closed --decided-by developer --agent main-session \
  --model claude-opus-5-5 --reasoning "Chose ... Over ... Because ... Commits us to ..."
pnpm decision verify
```

| Column | Meaning |
| --- | --- |
| `timestamp` | When the row was recorded, ISO 8601 UTC. Stamped by the script |
| `plan`, `decision`, `title` | Which plan, which decision in it, and what was decided |
| `problem` | The evaluation input: the situation and the proposed change, 80 to 1200 characters, written so a model that knows only the boundary map could score it. Say what it touches, who it reaches, and whether anything is released or relied on. The script rejects a problem that names a class or a map row |
| `class` | undo, repair, migrate or answer |
| `boundary` | The map row that set the floor (`B12`), several joined with `+` (`B2+B16`), or `unmapped` |
| `event` | proposed (open), closed, reclassified, reversed |
| `decided_by` | developer (a person made the call and the agent recorded it) or agent |
| `owner` | Whose session it was. Defaults to `git config user.email` |
| `agent` | Which agent wrote it: main-session, implementer s5, gate-repair |
| `model` | The model id, when known |
| `supersedes` | The row this one replaces. Required for reclassified and reversed |
| `reasoning` | The handback the class owes, in prose |

Rules:

- **Append only.** `scripts/decision-log.mjs` is the only writer and never rewrites a row. A
  decision that changes gets a new row pointing at the old one, so a lowered class, a reversal
  and its repair all stay visible. `verify` fails if a committed row was edited or removed.
- **No merge conflicts.** `.gitattributes` merges the log with `merge=union`, so rows appended
  on two branches both survive. Ids are the day plus random hex (`D-20261213-a3f9c2`), not a
  running number two branches would both take. Every field is a single line, so a union merge
  never splits a row.
- **The main session records.** Wave agents cannot run the script, so the main session adds a
  row for every decision closed during planning, and after each run for every decision an agent
  reports in its results, including one it should have handed back and did not.
- **Rows reference plans, plans do not reference rows.** The plan's Key Design Decisions stay
  the readable account; the log is the timeline.

### Checking decisions with a model

`pnpm decision export-eval --out cases.jsonl` writes one case per decision that still
stands (a row replaced by a later one is history, not a label):
`{ id, problem, expected: { class, boundary }, reasoning, decided_by }`. Give the model this
file's contract and boundary map plus `problem` only, ask for a class and the map row, and
compare with `expected`. Disagreements are the useful output: either the decision was scored
wrong, the problem leaves out a fact the score depended on, or the map has a gap.

## Applying it in `/agent-plan`

- **Every entry in Key Design Decisions carries a class and the handback its class owes:**

  ```
  3. **The codec package owns the round-trip tests.** [Undo]
     The frontend and the DRT runner both read the codec...

  7. **Division by zero returns a Result, not 0.** [Migrate]
     **Options**: (a) `Result` from every division ... (b) a checked non-zero brand on the divisor ...
     **Forced by**: `1n / 0n` throws in JavaScript and returns 0 in Lean, so `eval` must pick one.
     **Pulls in**: the policy owner, whose properties state what a quota spread over periods does.
  ```

  A plan whose highest class is Migrate or Answer says so in its Summary. The reviewer
  should not have to read to decision 9 to learn the plan contains one.
- **Every step inherits the class of the highest decision it closes**, and carries it as
  a `class:` field beside `complexity:`.
- **Unattended runs close only Undo.** A wave runs with nobody watching, so an
  implementer that reaches a decision above Undo returns `blocked` with the handback its
  class owes, and does not pick. This replaces "blocked over improvising" with a test the
  agent can actually apply: *would a revert fix this if I chose wrong?*
- **Additional permissions are Migrate floor, always (B8).** Changes to
  `.claude/settings.json` allow and deny lists, the Bash regulator's rules, or any
  `.claude/agents/*` definition widen what every future unattended run may do. They stay
  main-session steps, they state at least two options or the constraint that forces one,
  and they name who the widening pulls in. An agent never grants itself a permission.
- A step at Migrate or Answer that the plan intends to run unattended anyway is a
  planning error. Split it: the Undo-class mechanical part becomes a step, the decision
  goes to the runbook as a main-session question answered before the script runs.
