# Decisions: what was decided, and what is waiting on you

Reads `roadmap/decision-log.csv` and the session's status-bar ticker, and reports
the decisions worth your attention. Read-only: it never appends, reclassifies or
reverses a row. Those go through `pnpm decision add`.

## Usage

```
/decisions            # this session, then anything standing that needs a person
/decisions all        # every standing decision, grouped by class
/decisions D-20261213-a3f9c2   # one row in full, with what superseded it
/decisions mine       # rows an agent closed without a person signing off
```

## Where the two halves come from

- **`tmp/decision-ticker.json`** is the status bar's feed: what *this session*
  decided, for ten minutes each. It is gitignored, scoped to the session id and
  self-pruning, so it answers "what did it just decide on my behalf" and nothing
  else. Empty is the normal state.
- **`roadmap/decision-log.csv`** is the permanent, append-only record. A row is
  *standing* when no later row names it in `supersedes`. Superseded rows are
  history: report them only when asked for one by id.

## Steps

1. Read the ticker with the Read tool. Entries carry `id`, `class`, `title`,
   `decided_by` and `at`. Drop any whose `session` is not the current one.
2. Read the log. Compute the standing set: every row not named in another row's
   `supersedes`.
3. Report, in this order, stopping early when a section is empty rather than
   padding it:

   **Decided this session.** One line each, newest first:
   `<class> · <title>` with the put-right from `reasoning`.

   **Closed by an agent above Repair.** The contract says an agent hands back
   above Undo. These were closed anyway, so nobody with standing signed them
   off. Show `id`, `class`/`boundary`, `title`, and the agent that closed it.
   This is the section that matters: lead with it when it is non-empty.

   **Answer class.** Every standing Answer row, with who answered. These are the
   ones somebody outside the team could ask about.

   **Unmapped.** Rows whose `boundary` is `unmapped`, which means the boundary
   map had nothing to say and the higher class was taken. Each is a candidate
   map row; cross-check against the "Known map gaps" list in
   `.claude/DECISION-CLASS.md` and say which gap it belongs to, or that it is a
   new one.

   **Reversed or reclassified.** Rows with those events, newest first, each with
   the row it replaced. A reversal that was never revisited is worth a look.

4. For `/decisions all`, group every standing row by class, highest first, and
   give counts per class. Do not print `problem` or `reasoning` in full here;
   they are long and this is a scan.
5. For `/decisions <id>`, print that row's every field, then the chain: what it
   superseded and what superseded it.

## Rules

- **Read-only.** Never append, edit or sort the log, and never write the ticker.
  If the report shows something that should change, say so and let the developer
  run `pnpm decision add`.
- **Standing, not all.** A superseded row is history. Counting it as current
  double-reports decisions that were already revised.
- **Quote, do not summarise, the class and boundary.** `migrate/B13` is the
  fact; "fairly significant" is not.
- **Say when a section is empty.** "No decisions closed above Repair without a
  person" is a useful answer. Silence reads as "not checked".
- Run `pnpm decision verify` first when the log looks wrong. It fails if a
  committed row was edited or removed, which no amount of reading will reveal.
