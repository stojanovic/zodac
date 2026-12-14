# Phase 1 cost report

Measured on 2026-12-14 after plan 1b's run, with `node examples/golden/cost/measure.ts` on the dev container (Lean 4.36.0, Node 24.24 and 22.24). The spec asks phase 1 to record what the result cost, not only that it proves.

## Proof size

| File | Lines | Bytes | Theorems |
| --- | --- | --- | --- |
| `Golden/Purchase/Equiv.lean` (generated) | 16 | 804 | 2 |
| `Acceptance/Refactored/Equiv.lean` (generated) | 20 | 1,086 | 3 |
| `Golden/Purchase/Properties.lean` (written by a person) | 59 | 3,255 | 3 |

Each equivalence theorem is one line of statement and one call of the fixed tactic. The extracted helper adds one theorem and four lines.

## Proof time

Median of three runs of `lake env lean` on a warm build:

| File | ms |
| --- | --- |
| `Golden/Purchase/Equiv.lean` | 399 |
| `Golden/Purchase/Properties.lean` | 363 |

The statement checker's kernel replay adds about one second per module (decision 13 of plan 1a).

## Tactic breakage under small changes

- **One data point so far: the refactor check.** Extracting `committedSpend` from `decideRequest` regenerated three equivalence theorems, and the fixed tactic proved all of them. The property proofs needed no edit beyond their namespace lines, because they unfold by `translation_def`.
- **Before the attribute, the same refactor broke both property proofs.** A plan-time probe showed `omega` and `simp` failing, because the proofs named `decideRequest` and could not see through the new helper. So the generated shape decides whether a refactor costs proof edits, and today it costs none.
- **The other fixtures were not translated to Lean.** Those are the subtraction variants and the wrong tier policy, and the checks that use them run through DRT and the TypeScript properties. So the breakage rate rests on one refactor, not a sample.

## DRT

| Loop | Cases | ms | Cases per second | Disagreements |
| --- | --- | --- | --- | --- |
| End to end, golden, 1,000 runs per function, Lean + Node 24 + Node 22 | 2,000 | 218 | about 9,200 | 0 |
| Semantics, 200 generated programs (598 functions), 20 runs per function | 11,960 | 1,256 | about 9,500 | 0 |

At this rate the spec's nightly 100,000 cases per function costs well under a minute for the golden example. One `lake exe drt-eval` process and one Node process per binary serve a whole run.

**What the semantics generator produced** (expression nodes over the 200 programs):

| Kind | Count | Kind | Count |
| --- | --- | --- | --- |
| int | 1,707 | let | 629 |
| var | 1,809 | record | 684 |
| bin | 251 (add 78, sub 97, mul 76) | fold | 246, of which 58 over a computed array |
| cmp / if | 276 each (lt 43, le 56, gt 49, ge 47, eq 40, ne 41) | field | 348, of which 11 read a field of a field |
| call | 127 | | |

- **The generator was widened after the first measurement.** The first run had only 38 calls, int-only records and folds over parameters only. Now:
  - record fields can hold earlier record types;
  - functions can return arrays;
  - a fold runs over any array expression (a call, a `let`, an `if`);
  - every program has at least two functions;
  - calls and field reads are weighted up.
- **Thin spots that remain:**
  - reads of a field of a field (11);
  - arrays inside records, which the generator never builds.

## Replay

- **Cases:** 204 recorded from the old floating-point implementation.
- **One difference, `c204`.** The old code's float sum, 100.1 + 899.7 + 0.2, reaches 1000.0000000000001. It rejects the $0.20 request that the cents port escalates at exactly the $1,000 limit.
- **The policy owner approved it on 2026-12-14** as the intended fix (decision 5). It is recorded in `examples/golden/replay/approved.json` together with the port output it covers, and the replay now reports no unapproved difference. If the port's output for the case ever changes, the approval no longer applies.

## Friction of bigint and the subset

Seen while writing the fixtures and the golden example:
- Every literal needs the `n` suffix.
- The limits have to be written in cents (`25000n` for $250).
- Equality and comparison work only on bigint.
- A month's rule must be a `reduce` with a record accumulator rather than a loop.
- Dollars enter only through the converter, which has to reject excess precision. The replay's `toCents` throws on 1.005 rather than rounding it.

None of this blocked the golden example. Whether it is livable for real code is the phase 6 question.

## Governance cost per property

Not measured. The read-back, freeze and gate steps are phase 5 work, and this run did not perform them by hand. The two phase 1 properties were approved in plan 1a's review together with their saved example ($200 committed, a $40 request, approved).

## What building phase 1b cost

- **The plan's run:** 21 agents, about 886,000 subagent tokens and 509 tool calls, in 21 minutes.
- **No repair rounds.** The gate was green, and acceptance raised three notes, all deviations the agents had already declared.
