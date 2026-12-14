import Acceptance.Refactored

namespace Acceptance.Refactored

/-- The amounts requested in a month equal the approved, escalated and rejected totals added on top of where the month started. -/
theorem conservation (limits : Limits) (start : Totals) (requests : List Request) :
    let e := decideMonth limits start requests
    e.approved + e.escalated + e.rejected = start.approved + start.escalated + start.rejected + (requests.map (·.amount)).sum := by
  have step : ∀ (t : Totals) (r : Request),
      (decideRequest limits t r).approved + (decideRequest limits t r).escalated + (decideRequest limits t r).rejected =
        t.approved + t.escalated + t.rejected + r.amount := by
    intro t r
    -- By attribute, not by name, so a refactor that extracts a helper needs no proof edit.
    simp only [translation_def]
    by_cases h1 : t.approved + t.escalated + r.amount ≤ limits.autoApprove
    · simp only [h1, ite_true]
      omega
    · by_cases h2 : t.approved + t.escalated + r.amount ≤ limits.hard
      · simp only [h1, h2, ite_true, ite_false]
        omega
      · simp only [h1, h2, ite_false]
        omega
  unfold decideMonth
  induction requests generalizing start with
  | nil => simp
  | cons r rs ih =>
    simp only [List.foldl, List.map, List.sum_cons]
    have h := ih (decideRequest limits start r)
    have hs := step start r
    simp only at h
    omega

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
  simp only [translation_def]
  refine ⟨fun h1 => ?_, fun h1 h2 => ?_, fun h1 h2 => ?_⟩
  · simp only [h1, ite_true, and_self]
  · have n1 : ¬ (totals.approved + totals.escalated + request.amount ≤ limits.autoApprove) := by omega
    simp only [n1, h2, ite_true, ite_false, and_self]
  · have n1 : ¬ (totals.approved + totals.escalated + request.amount ≤ limits.autoApprove) := by omega
    have n2 : ¬ (totals.approved + totals.escalated + request.amount ≤ limits.hard) := by omega
    simp only [n1, n2, ite_false, and_self]

/-- The saved example a wrong tier policy fails: $200 committed, a $40 request, limits $250 and $1,000. It is approved. -/
theorem saved_example_200_plus_40 :
    let d := decideRequest ⟨25000, 100000⟩ ⟨20000, 0, 0⟩ ⟨1, 4000⟩
    d.approved = 24000 ∧ d.escalated = 0 ∧ d.rejected = 0 := by
  decide

end Acceptance.Refactored
