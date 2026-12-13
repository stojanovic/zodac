# Per-step model and effort selection

How `/agent-plan` decides how much model and how much reasoning each plan step gets.

## The problem

An agentic implementation run treats every step the same. Adding a lint rule that mirrors
an existing one gets the same model and the same reasoning budget as writing the tactic that
proves an elaborated definition equal to `eval`. That is wrong in both directions at once:
you overpay for boilerplate, and you under-think the code that can hurt you.

The usual fix is to let the executor decide per step. That fails in practice, because the
executor is deciding under time pressure, with partial context, on the step it is about to
do. Those are exactly the conditions under which "this looks easy" is most likely to be wrong.

## The mechanism

Move the decision to planning time, where the whole shape of the work is visible, and
record it in the plan as one field per step (`complexity:` in the step's yaml block). The
workflow script maps it to an agent, a model and a reasoning effort. The plan becomes a
cost and quality dial a reviewer can see and argue with before any tokens are spent.

## The tiers

| Tier | Model | Effort | What belongs here |
| --- | --- | --- | --- |
| `trivial` | `sonnet` | `medium` | Mechanical work with an in-repo template to copy and no design decisions left open: a lint rule mirroring a sibling, a fixture added to an existing table, wiring an export, a package scaffold copied from another package. |
| `standard` | *inherit the session model* | `medium` | Ordinary work: logic plus tests, following a known pattern, still making local judgement calls. |
| `complex` | *inherit, or upgrade (never downgrade)* | `high` | Anything whose failure mode is silent or expensive: the `eval` semantics and its mismatch rules, the elaborator and its equivalence tactic, the statement checker and the gate, the value codec, lock-file hashing, DRT comparison and generators, mutation-kill judgement, standard-library lemmas. |

A step with no tier declared is `standard`.

An optional per-step `model:` override wins over the tier, for a reason stated in the
step's prose.

## Two rules that matter more than the table

### 1. `complex` is a floor, not a fixed model

The tempting implementation is `complex -> model: opus`. It is a bug. If the session is
already running a model above Opus, pinning Opus *downgrades* the riskiest steps in the
plan. That is the opposite of the intent, and nothing reports it.

So `complex` names no model at all. Omitting the model inherits the session's model,
which is "current or better" by construction. Name a model explicitly only to *raise* a
session that is running something small.

In a top-tier session, `complex` and `standard` resolve to the same model, and the tier's
only live effect is effort. It still earns its place: it records where the risk is for
reviewers, and it forces the upgrade when the same plan is later run from a weaker session.

### 2. Effort is medium by default, high only for `complex`

High reasoning effort on mechanical work buys nothing and costs real tokens. The tiers
above the default (`xhigh`, `max`) are not used for implementation steps at all.

`trivial` downgrades the *model* but not the *effort*. Cheap model, normal thinking.
Dropping both at once is how mechanical steps start getting things wrong unnoticed.

## The platform constraint that shapes the wiring

Model and effort are not configured the same way:

| | Per Agent-tool call | Agent definition frontmatter | Workflow `agent()` call |
| --- | --- | --- | --- |
| `model` | yes, and takes precedence | yes | yes |
| `effort` | no | yes: `effort: low\|medium\|high\|xhigh\|max` | yes |

Re-check this before trusting it. Guessing a frontmatter key that is ignored without an
error is the worst outcome available, because it looks like it works.

Because effort is definition-only for the Agent tool, two effort levels need two agent
definitions: `.claude/agents/implementer.md` (medium) and
`.claude/agents/implementer-complex.md` (high). The workflow script passes both the agent
type and the effort, so it is right either way. The high-effort variant's prompt asks for
more than the same work done slower: it requires the agent to name the invariant the step
preserves, prove it with a test or theorem that would fail if it broke, and list which edge
cases it did and did not cover, with unrecognized inputs failing toward the safe outcome.

Two details in the workflow script that are easy to get wrong:

- **Throw on an unknown tier.** Defaulting a typo to `standard` strips `high` effort off a
  step someone marked risky, with no warning. Fail before anything spawns.
- **Log the resolved model and effort per step before the run starts.** The point of
  deciding at planning time is that it can be inspected; an unlogged resolution cannot.

## How to classify a step

**Judge by blast radius and subtlety, not by diff size.**

A twenty-line function that encodes bigint values for the codec is `complex`. A
two-hundred-line lint rule that mirrors an existing one is `trivial`. When a step is small
but a wrong answer would go *unnoticed* rather than break loudly, rate it up.

The test that matters: *if this is wrong, how do we find out?* A compile error, a red test
or a Lean error is loud, and loud failures are cheap. An `eval` that agrees with Lean and
disagrees with Node on negative division, a statement checker that accepts an added
hypothesis, a lock file that hashes formatting and misses a changed callee: nothing fails
for those. That is `complex`, however few lines it takes.

## Rules for the executor

- Never downgrade a step's tier without saying so. You may *upgrade* one, and say why, if
  reading the code shows the plan underrated it.
- An undeclared tier is `standard`, never an error.
- An *unknown* tier is an error, never `standard`.
