-- The approved phase 1 business properties of the golden example, as plan step s5 must state them.
-- Copy each statement character for character into lean/Golden/Purchase/Properties.lean and replace
-- every `sorry` with a proof. This file is not built.
import Golden.Purchase

namespace Golden.Purchase

/-- The amounts requested in a month equal the approved, escalated and rejected totals added on top of where the month started. -/
theorem conservation (limits : Limits) (start : Totals) (requests : List Request) :
    let e := decideMonth limits start requests
    e.approved + e.escalated + e.rejected = start.approved + start.escalated + start.rejected + (requests.map (·.amount)).sum := by
  sorry

/-- A request is approved when committed spend plus its amount is at most the auto-approve limit, escalated when that sum is
above it and at most the hard limit, and rejected otherwise; each outcome changes exactly one total, by exactly the amount. -/
theorem exact_tiers (limits : Limits) (totals : Totals) (request : Request) :
    let after := totals.approved + totals.escalated + request.amount
    let d := decideRequest limits totals request
    (after ≤ limits.autoApprove →
        d.approved = totals.approved + request.amount ∧ d.escalated = totals.escalated ∧ d.rejected = totals.rejected) ∧
    (limits.autoApprove < after → after ≤ limits.hard →
        d.approved = totals.approved ∧ d.escalated = totals.escalated + request.amount ∧ d.rejected = totals.rejected) ∧
    (limits.autoApprove < after → limits.hard < after →
        d.approved = totals.approved ∧ d.escalated = totals.escalated ∧ d.rejected = totals.rejected + request.amount) := by
  sorry

/-- The saved example a wrong tier policy fails: $200 committed, a $40 request, limits $250 and $1,000. It is approved. -/
theorem saved_example_200_plus_40 :
    let d := decideRequest ⟨25000, 100000⟩ ⟨20000, 0, 0⟩ ⟨1, 4000⟩
    d.approved = 24000 ∧ d.escalated = 0 ∧ d.rejected = 0 := by
  sorry

end Golden.Purchase
