import Golden.Ledger

namespace Golden.Ledger

open Semantics

/-! Facts about the ordered map the proofs below need: `set` keeps keys strictly increasing, and on such
a map it replaces the value `get` finds. -/

private def Increasing (m : IntMap Int) : Prop := m.Pairwise (fun a b => a.1 < b.1)

private def values (m : IntMap Int) : Int := (m.map (·.2)).sum

private theorem get_none_below (m : IntMap Int) (k : Int) (h : ∀ e ∈ m, k < e.1) : IntMap.get m k = none := by
  induction m with
  | nil => rfl
  | cons e rest ih =>
    have he := h e (by simp)
    simp only [IntMap.get, show e.1 ≠ k by omega, ite_false]
    exact ih (fun x hx => h x (by simp [hx]))

private theorem mem_set (m : IntMap Int) (k : Int) (v : Int) (e : Int × Int) (h : e ∈ IntMap.set m k v) :
    e = (k, v) ∨ e ∈ m := by
  induction m with
  | nil => simp [IntMap.set] at h; simp [h]
  | cons x rest ih =>
    simp only [IntMap.set] at h
    split at h
    · simp only [List.mem_cons] at h; rcases h with h | h | h <;> simp [h]
    · split at h
      · simp only [List.mem_cons] at h; rcases h with h | h <;> simp [h]
      · simp only [List.mem_cons] at h
        rcases h with h | h
        · simp [h]
        · rcases ih h with h' | h' <;> simp [h']

private theorem set_increasing (m : IntMap Int) (k : Int) (v : Int) (h : Increasing m) : Increasing (IntMap.set m k v) := by
  induction m with
  | nil => simp [Increasing, IntMap.set]
  | cons x rest ih =>
    simp only [Increasing, List.pairwise_cons] at h
    obtain ⟨hx, hrest⟩ := h
    simp only [IntMap.set]
    split
    · simp only [Increasing, List.pairwise_cons, List.mem_cons]
      refine ⟨?_, hx, hrest⟩
      intro e he; rcases he with he | he
      · subst he; assumption
      · have := hx e he; omega
    · split
      · simp only [Increasing, List.pairwise_cons]
        refine ⟨?_, hrest⟩
        intro e he; have := hx e he; omega
      · simp only [Increasing, List.pairwise_cons]
        refine ⟨?_, ih hrest⟩
        intro e he
        rcases mem_set rest k v e he with h' | h'
        · subst h'; simp only; omega
        · exact hx e h'

private theorem values_set (m : IntMap Int) (k : Int) (v : Int) (h : Increasing m) :
    values (IntMap.set m k v) = values m - (IntMap.get m k).getD 0 + v := by
  induction m with
  | nil => simp [values, IntMap.set, IntMap.get]
  | cons x rest ih =>
    simp only [Increasing, List.pairwise_cons] at h
    obtain ⟨hx, hrest⟩ := h
    simp only [IntMap.set, IntMap.get]
    split
    · have : IntMap.get rest k = none := get_none_below rest k (fun e he => by have := hx e he; omega)
      simp only [show x.1 ≠ k by omega, ite_false, this]
      simp [values]; omega
    · split
      · rename_i h1 h2; subst h2
        simp [values]; omega
      · simp only [show x.1 ≠ k by omega, ite_false]
        have := ih hrest
        simp only [values, List.map_cons, List.sum_cons] at this ⊢
        omega

private theorem spend_fold (f : IntMap Int → Request → IntMap Int)
    (hf : ∀ m r, f m r = IntMap.set m r.requester ((IntMap.get m r.requester).getD 0 + r.amount))
    (requests : List Request) (m : IntMap Int) (h : Increasing m) :
    values (requests.foldl f m) = values m + (requests.map (·.amount)).sum := by
  induction requests generalizing m with
  | nil => simp
  | cons r rest ih =>
    simp only [List.foldl_cons, List.map_cons, List.sum_cons, hf]
    rw [ih _ (set_increasing _ _ _ h), values_set _ _ _ h]
    omega

private theorem spend_total (f : IntMap Int → Request → IntMap Int)
    (hf : ∀ m r, f m r = IntMap.set m r.requester ((IntMap.get m r.requester).getD 0 + r.amount))
    (requests : List Request) :
    ((requests.foldl f IntMap.empty).map (·.2)).sum = (requests.map (·.amount)).sum := by
  have := spend_fold f hf requests IntMap.empty (by simp [Increasing, IntMap.empty])
  simpa [values, IntMap.empty] using this

/-- Spend per requester, summed over every requester, is the month's total. -/
theorem spend_per_requester_sums_to_total (requests : List Request) :
    ((spendByRequester requests).map (·.2)).sum = (requests.map (·.amount)).sum := by
  simp only [translation_def]
  apply spend_total
  intro m r
  split <;> simp_all

/-- Sorting by amount keeps every request, and puts them in order of amount. -/
theorem sorting_keeps_requests_in_amount_order (requests : List Request) :
    (byAmount requests).Perm requests ∧ (byAmount requests).Pairwise (fun a b => a.amount ≤ b.amount) := by
  simp only [translation_def, sortBy]
  refine ⟨List.mergeSort_perm _ _, ?_⟩
  have := List.pairwise_mergeSort (le := fun a b : Request => decide (a.amount ≤ b.amount))
    (fun a b c hab hbc => by simp at *; omega) (fun a b => by simp; omega) requests
  exact this.imp (fun h => by simpa using h)

private theorem foldl_add (l : List Int) (i : Int) : l.foldl (fun total amount => total + amount) i = i + l.sum := by
  induction l generalizing i with
  | nil => simp
  | cons x rest ih => simp [ih]; omega

private theorem loop_totals (requests : List Request) (s : kindTotals__loop1) :
    let r := requests.foldl (fun state request =>
      if request.refund = true then { purchases__loop1 := state.purchases__loop1, refunds__loop1 := state.refunds__loop1 + request.amount }
      else { purchases__loop1 := state.purchases__loop1 + request.amount, refunds__loop1 := state.refunds__loop1 }) s
    r.purchases__loop1 = s.purchases__loop1 + ((requests.filter (fun r => !r.refund)).map (·.amount)).sum ∧
    r.refunds__loop1 = s.refunds__loop1 + ((requests.filter (fun r => r.refund)).map (·.amount)).sum := by
  induction requests generalizing s with
  | nil => simp
  | cons x rest ih =>
    obtain ⟨h1, h2⟩ := ih (if x.refund = true then { purchases__loop1 := s.purchases__loop1, refunds__loop1 := s.refunds__loop1 + x.amount }
      else { purchases__loop1 := s.purchases__loop1 + x.amount, refunds__loop1 := s.refunds__loop1 })
    simp only [List.foldl_cons]
    constructor
    · rw [h1]; cases hx : x.refund <;> simp [hx] <;> omega
    · rw [h2]; cases hx : x.refund <;> simp [hx] <;> omega

private theorem kinds_add_up (requests : List Request) :
    ((requests.filter (fun r => !r.refund)).map (·.amount)).sum + ((requests.filter (fun r => r.refund)).map (·.amount)).sum
      = (requests.map (·.amount)).sum := by
  induction requests with
  | nil => simp
  | cons x rest ih => cases hx : x.refund <;> simp [hx] <;> omega

/-- The loop's purchase total is the filtered purchase total, and purchases plus refunds is the month's total. -/
theorem kind_totals_add_up (requests : List Request) :
    (kindTotals requests).purchases = purchaseTotal requests ∧
    (kindTotals requests).purchases + (kindTotals requests).refunds = (requests.map (·.amount)).sum := by
  obtain ⟨h1, h2⟩ := loop_totals requests { purchases__loop1 := 0, refunds__loop1 := 0 }
  have hp : purchaseTotal requests = ((requests.filter (fun r => !r.refund)).map (·.amount)).sum := by
    simp only [purchaseTotal]; rw [foldl_add]; simp
  have := kinds_add_up requests
  simp only [Int.zero_add] at h1 h2
  simp only [kindTotals, hp]
  exact ⟨h1, by rw [h1, h2]; exact this⟩

/-- The purchases of two months together are the sum of each month's purchases. -/
theorem combined_purchases_add (first second : List Request) :
    combinedPurchases first second = purchaseTotal first + purchaseTotal second := by
  simp only [translation_def, List.filter_append, List.map_append, foldl_add, List.sum_append]
  omega

end Golden.Ledger
