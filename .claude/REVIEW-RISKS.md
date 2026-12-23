# Reviewing a change: the whole diff, then the risky parts

A review of a large diff at once finds the obvious paths and misses what only shows up file
by file. So every review has two passes.

> **Status: initial.** The two-pass shape comes from an earlier project, where an external
> review found twelve issues the in-house reviews had passed, each inside one risk
> category. The categories below are drawn from the Zodac spec's trust chain and its known
> JavaScript and Lean mismatches, not yet from this project's own failures. Rewrite them as
> real incidents arrive, and name the incident under its category.

## Pass 1: the whole diff

`/code-review` at **medium** effort over the full diff, as the agent-plan runbook describes.
It catches correctness bugs in the main paths.

## Pass 2: the risky parts

1. **Sort the changed files into the categories below.** A file can be in several. Skip a
   category with no files. List the categories you skipped and why, so the skip is visible.
2. **Review each category on its own:** one `model: sonnet` general-purpose agent per
   category, in parallel. Give each one:
   - its category's questions;
   - its files;
   - the callers and the data those files read.

   The agent reads its files whole, not as diff hunks, and reports each finding with a path,
   a line and a concrete failure scenario (what input or state produces what wrong result).
3. **Verify every finding against the code before fixing it.** Reviews produce false
   positives. A finding is real only when the failure scenario holds in the code as it is.
4. **Run Pass 2 again over files changed after the review:** the triage fixes, and fixes from
   the developer's own testing. Changes made after a review are the ones nobody reviewed.

### Categories

**The trusted base.** The statement checker, the gate, the approved axiom list, `eval`,
standard-library lemma statements, PropertyCheck, and the registry and approval rules of
`packages/governance`.
- Can a theorem pass the checker while stating something weaker than the expected statement:
  an added hypothesis, another function's AST, a different encoder, an implicit argument
  that changes meaning?
- Does every path that rejects `sorry`, `native_decide` and unapproved axioms look at the
  axioms the kernel reports, not at the source text?
- Does a check that cannot run (a missing file, a Lean error, an empty list) report failure,
  or does it report nothing and pass?
- Can a change approve itself: are the approver list, the `approvals` key and the earlier
  registries read from the base commit, never from the working tree once the base has them?
- Can what a property says change while its approved digest stays the same?

**JavaScript and Lean disagreeing.** Anything touching `eval`, the subset rules or the
frontend's desugaring.
- Walk each row of the spec's mismatch table that the change touches: signed division and
  modulo, equality of records and arrays, lengths and indices, recursion depth, absent
  values, string ordering, mutation. Is the rule still enforced at every place it applies?
- Does a new construct come with its mismatch rule, or does it rely on DRT to find the case?
- Does the frontend's output for the construct match what Node runs, including evaluation
  order?

**The value boundary.** The codec, generators, checked constructors and anything that
crosses between Node and Lean.
- Does every integer cross as a tagged bigint, including inside nested records, arrays and
  map keys?
- Are missing keys, `undefined` and extra keys rejected, not defaulted?
- Does decoding re-check every brand's predicate, and do generators produce only values that
  satisfy it, and also the boundary values just inside it?

**Verdicts and what they claim.** The report, case counts, mutation scoring.
- Can a function be reported "proven" when its equivalence theorem failed or was skipped?
- Can "passed on N cases" count cases that never ran, were skipped, or compared through a
  codec that hides a difference?
- Is a mutant counted as killed only by a counterexample, never by a proof that stopped
  going through?
- Can a property be reported "tested" when too few inputs met its assumptions, Lean could not
  evaluate or read one, or the result is from an older source? Each of those is "not tested"
  or stale, with the reason, and never a pass.

**Generated and locked output.** The elaborator's output, the lock file `zodac.lock` (its
rules are in `docs/lock-file.md`), the regenerate check.
- Is the output the same on every run for the same input: map order, file order, names?
- Does the lock hash change when a callee changes, and stay the same when only formatting
  or comments change?
- Does the gate recompute every hash itself, or does it trust the lock file?

**Material that must not leave the adopter.** Fixtures, the golden example, recorded cases,
docs and logs.
- Does any value, name, rule or case come from an adopter's private repository or production
  data? The golden example is shaped by such details; it must not carry them.
