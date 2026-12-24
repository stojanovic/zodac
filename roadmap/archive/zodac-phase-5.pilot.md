# Zodac phase 5: the property pilot

Three new credit-wallet properties went through the whole `property` process on 2026-12-23 and 2026-12-24: write, test, read blind, compare, break, judge examples blind, record and sign. The process records are in `lean/Golden/CreditWallet/Properties.process.md`.

## Cost per property

| Property | Agent runs | Agent tokens | Agent time | The person's time |
| --- | --- | --- | --- | --- |
| `credit_carries_up_to_cap` | 3 | about 80,000 | 86 s | about 2:15 minutes, as they said it |
| `canSpend_iff_balance_nonneg` | 5 | about 177,000 | 233 s | not measured |
| `canSpend_iff_balance_within_overdraft` | 3 | about 104,000 | 152 s | not measured, "a minute or two" as they said it |

- The second property took five runs because its sentence changed after the first reading. That is what a changed sentence costs: the writer and the reader run again.
- Of the agents, the breaker and the writer cost the most. The reader costs about 8,000 tokens a run.
- The tokens are what each agent run reported. The main session's own tokens are not included and were not measured.
- Each round of `zodac test` and `zodac mutate` took about a minute and a half on 16 cores.
- The times come from one person who knows the wallet, on properties of one small module. They say little about a person new to Zodac.

## What the process caught

| Step | Found | Outcome |
| --- | --- | --- |
| Write | The first property does not need its cap assumption | Kept, as the person's choice |
| Read and compare | "The balance after spending it" named neither the day nor which balance | Sentence changed |
| Compare | A suggested sentence about scheduled spends, which `canSpend` cannot answer | Sentence limited to today |
| Read and compare | The `canSpend` properties do not say that `withSpend` and `closeCycle` are right | Accepted twice |
| Break | `canSpend` approves an amount over the maximum, and a spend beyond the maximum number | Accepted: callers check validity |
| Break | A negative overdraft limit makes spending stricter than having no overdraft | Accepted: `isValid` rejects it |
| Judge examples | An equivalence showed no sides, so there was nothing to judge | `lean/PropertyRun/Compile.lean` fixed |

- No step found a wrong theorem or a bug in the wallet. The value was in sentences that say what the theorem says, and in limits a person now knows about.
- All 18 example answers matched. The person needed the calculation of the balance explained before they could judge the second property's cases.

## What the properties added

- Before them, a `canSpend` that refused every spend satisfied every approved property. Now it fails.
- In the last mutation run, two changes to the rules are caught only by the new properties: `spendFloor` without the overdraft limit, and `canSpend` with a smallest amount of 2 instead of 1. The wallet's rules went from 45 to 47 of 53 changes caught.
- Six changes to the rules still survive on random inputs:

| Change | |
| --- | --- |
| `canSpend`: `>=` to `>` | The breaker proved that the new properties rule it out. Random inputs did not land exactly on the boundary. |
| `spendFloor`: `0n` to `1n` | The same |
| `countsAgainstCarry`: `<=` to `<` | Not looked at in the pilot |
| `expiredAmount`: `<=` to `<` | Not looked at in the pilot |
| `proratedGrant`: `0n` to `1n` | Not looked at in the pilot |
| `nextCycle`: `0n` to `1n` | Not looked at in the pilot |

## Governance scope

Left open by the developer: every new property still gets the full process, and the scope is settled from the first adopter's experience in phase 7.

## What to change

Done during the pilot:

- An equivalence shows whether each side holds.
- The command asks for each answer with a choice of "Right" and "Wrong", where the tool allows it.

Open, for the documentation and packaging phase:

1. **Show the calculation with each example.** The raw input was too hard to judge until the sum was filled in by hand. `property examples` could print the result of each function the statement calls.
2. **Prefer valid inputs for examples.** Most cases had days outside the cycle or a negative limit. They are allowed by the statement, but harder to judge than a wallet that could exist.
3. **Say when a survivor is ruled out by a proof.** A survivor means only that random inputs missed it. Inputs aimed at the boundary would catch the first two in the table.
4. **Start the timer in the command.** Two of the three times were not measured, because the command asks only at the end.
