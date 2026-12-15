import Golden.Decision

namespace Golden.Decision

/-- Applying a decision adds its amount to exactly the total its kind names, and leaves the other two unchanged. -/
theorem one_decision_one_total (totals : Totals) (decision : Decision) :
    let t := apply totals decision
    match decision with
    | .approved a => t.approved = totals.approved + a.val ∧ t.escalated = totals.escalated ∧ t.rejected = totals.rejected
    | .escalated a => t.approved = totals.approved ∧ t.escalated = totals.escalated + a.val ∧ t.rejected = totals.rejected
    | .rejected a _ => t.approved = totals.approved ∧ t.escalated = totals.escalated ∧ t.rejected = totals.rejected + a.val := by
  cases decision <;> simp [translation_def]

/-- When validation returns ok, the request's amount is positive. -/
theorem validated_amount_positive (raw : RawRequest) (request : Request) (_ : validate raw = .ok request) :
    request.amount.val > 0 :=
  request.amount.property

/-- With committed spend between 0 and the hard limit, the basis points of budget used are between 0 and 10,000. -/
theorem budget_used_in_range (limits : Limits) (totals : Totals)
    (low : 0 ≤ totals.approved + totals.escalated) (high : totals.approved + totals.escalated ≤ limits.hard.val) :
    0 ≤ budgetUsedBasisPoints limits totals ∧ budgetUsedBasisPoints limits totals ≤ 10000 := by
  simp only [translation_def]
  have hard : 0 < limits.hard.val := by have := limits.hard.property; omega
  rw [Int.tdiv_eq_ediv_of_nonneg (by omega)]
  constructor
  · exact Int.ediv_nonneg (by omega) (by omega)
  · exact Int.ediv_le_of_le_mul hard (by
      have := Int.mul_le_mul_of_nonneg_right high (show (0 : Int) ≤ 10000 by omega)
      rw [Int.mul_comm 10000 limits.hard.val]; exact this)

end Golden.Decision
