## Golden.CreditWallet.credit_carries_up_to_cap

- Sentence: A positive balance carries over in full, up to the cap.
- Agents: property-writer once, property-reader once, property-breaker once
- Differences found:
  - The proof does not need the cap assumption. The person kept it, so the property says nothing about negative caps, which `isValid` rejects.
  - The reader noted that negative caps are left out, which the sentence does not say. The person accepted this, because the assumption says it.
  - The breaker reported no finding.
  - All six examples were judged as Zodac expected.
- The person's time: about 2:15 minutes, as they said it

## Golden.CreditWallet.canSpend_iff_balance_nonneg

- Sentence: Without overdraft permission, a positive amount can be spent today exactly when closing the cycle today with that spend leaves a balance of zero or more.
- Agents: property-writer twice, property-reader twice, property-breaker once
- Differences found:
  - The first sentence said "the balance after spending it" and named neither the day nor which balance. The person changed the sentence, and the theorem stayed the same.
  - The reader noted that the theorem does not say what `withSpend` and `closeCycle` do, only that `canSpend` agrees with their result. The person accepted this.
  - The breaker found that `canSpend` approves an amount over the maximum, which `isValidSpend` rejects, and that the theorem requires this. The person accepted it: a caller has to check both.
  - The examples first came without the two sides to judge, because Zodac did not show them for an equivalence. That was fixed and the examples were drawn again.
  - All six examples were judged as Zodac expected. The person first asked how the balance is calculated, and got the sum for each case with its numbers filled in.
- The person's time: not measured

## Golden.CreditWallet.canSpend_iff_balance_within_overdraft

- Sentence: With overdraft permission, a positive amount can be spent today exactly when closing the cycle today with that spend leaves a balance no lower than minus the overdraft limit.
- Agents: property-writer once, property-reader once, property-breaker once
- Differences found:
  - The reader noted that the theorem does not say what `withSpend` and `closeCycle` do, only that `canSpend` agrees with their result. The person accepted this.
  - The breaker found that a negative overdraft limit, which `isValid` rejects, makes spending stricter than having no overdraft permission. The person accepted it.
  - The breaker found that `canSpend` approves a spend that makes the wallet invalid: an amount over the maximum, or one spend more than the maximum number. The person accepted it: a caller has to check validity separately.
  - All six examples were judged as Zodac expected. Each was shown with its sum and its lowest allowed balance filled in.
- The person's time: not measured, "a minute or two" as they said it

## Golden.CreditWallet.countsAgainstCarry_iff_on_or_before_last_day

- Sentence: A spend counts against carried credit exactly when its day is on or before the last day.
- Agents: property-writer once, property-reader once, property-breaker once
- Differences found:
  - The reader noted that the theorem fixes only the answer of `countsAgainstCarry`, not how that answer changes the carried credit. The person accepted this, because `only_spent_carry_survives` covers it.
  - The breaker reported no finding.
  - Two examples held a spend of 0, and the person said that such a spend should not be allowed. `isValid` accepted one, so it was changed to reject it. The theorem stayed the same. The person then judged both examples by the day alone.
  - All six examples were judged as Zodac expected. The person first asked for more details on one, and got an explanation of the terms.
- The person's time: not measured

## Golden.CreditWallet.nextCycle_starts_fresh_from_closed_balance

- Sentence: The next cycle starts with the closed balance, is active from day 0 and has no spends, and its rules, its length and today stay the same.
- Agents: property-writer once, property-reader once, property-breaker once
- Differences found:
  - The reader noted that the theorem takes the balance of any result, not only of one that comes from closing the same cycle. The person accepted this, because `closeCycles_iterates` covers closing cycles in a row.
  - The breaker reported no finding. It noted that the closed balance is the one before the carry-over cap applies.
  - All six examples were judged as Zodac expected. Each was shown with the field that its two sides compare.
- The person's time: not measured
