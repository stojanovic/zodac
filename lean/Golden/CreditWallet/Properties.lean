import Golden.CreditWallet.Cycles

namespace Golden.CreditWallet

open Semantics
open Golden.CreditWallet.Money
open Golden.CreditWallet.Rules
open Golden.CreditWallet.Wallet
open Golden.CreditWallet.Cycles

/-! ## Helper lemmas about sums over spends -/

theorem foldl_add (a : Int) (l : List Spend) :
    l.foldl (fun total x => total + spendAmount x) a = a + l.foldl (fun total x => total + spendAmount x) 0 := by
  induction l generalizing a with
  | nil => simp
  | cons x xs ih =>
    simp only [List.foldl]
    rw [ih (a + spendAmount x), ih (0 + spendAmount x)]
    omega

theorem sumAmounts_nil : sumAmounts [] = 0 := rfl

theorem sumAmounts_cons (x : Spend) (l : List Spend) :
    sumAmounts (x :: l) = x.amount + sumAmounts l := by
  simp only [sumAmounts, sumBy, List.foldl]
  rw [foldl_add]
  simp only [spendAmount]
  omega

theorem sumAmounts_append_single (l : List Spend) (s : Spend) :
    sumAmounts (l ++ [s]) = sumAmounts l + s.amount := by
  simp [sumAmounts, sumBy, List.foldl_append, spendAmount]

theorem sumAmounts_nonneg (l : List Spend) (h : ∀ s ∈ l, 0 ≤ s.amount) : 0 ≤ sumAmounts l := by
  induction l with
  | nil => simp [sumAmounts_nil]
  | cons x xs ih =>
    rw [sumAmounts_cons]
    have hx := h x (by simp)
    have hxs := ih (fun s hs => h s (by simp [hs]))
    omega

theorem sumAmounts_perm {l l' : List Spend} (h : l.Perm l') : sumAmounts l = sumAmounts l' := by
  induction h with
  | nil => rfl
  | cons x _ ih => rw [sumAmounts_cons, sumAmounts_cons, ih]
  | swap x y l => rw [sumAmounts_cons, sumAmounts_cons, sumAmounts_cons, sumAmounts_cons]; omega
  | trans _ _ ih1 ih2 => rw [ih1, ih2]

theorem spentThrough_append_single (l : List Spend) (s : Spend) (d : Int) :
    spentThrough (l ++ [s]) d = spentThrough l d + (if countsAgainstCarry s d then s.amount else 0) := by
  unfold spentThrough
  rw [List.filter_append]
  by_cases hs : countsAgainstCarry s d = true
  · simp [hs, onOrBefore, sumAmounts_append_single]
  · simp [hs, onOrBefore]

theorem spentThrough_nonneg (l : List Spend) (d : Int) (h : ∀ s ∈ l, 0 ≤ s.amount) :
    0 ≤ spentThrough l d :=
  sumAmounts_nonneg _ (fun s hs => h s (List.mem_filter.mp hs).1)

theorem spentThrough_le_sum (l : List Spend) (d : Int) (h : ∀ s ∈ l, 0 ≤ s.amount) :
    spentThrough l d ≤ sumAmounts l := by
  induction l with
  | nil => simp [spentThrough, sumAmounts_nil]
  | cons x xs ih =>
    have hx := h x (by simp)
    have hxs := ih (fun s hs => h s (by simp [hs]))
    unfold spentThrough at *
    by_cases hd : countsAgainstCarry x d = true
    · simp [List.filter, onOrBefore, hd, sumAmounts_cons]; omega
    · simp [List.filter, onOrBefore, hd, sumAmounts_cons]; omega

/-! ## Carried credit is consumed spend by spend -/

theorem unspentCarry_nonneg (c : Int) (l : List Spend) (d : Int) (hc : 0 ≤ c) : 0 ≤ unspentCarry c l d := by
  induction l generalizing c with
  | nil => simpa [unspentCarry]
  | cons x xs ih =>
    simp only [unspentCarry]
    apply ih
    split <;> omega

theorem unspentCarry_le (c : Int) (l : List Spend) (d : Int) (hc : 0 ≤ c) (h : ∀ s ∈ l, 0 ≤ s.amount) :
    unspentCarry c l d ≤ c := by
  induction l generalizing c with
  | nil => simp [unspentCarry]
  | cons x xs ih =>
    have hx := h x (by simp)
    simp only [unspentCarry]
    split
    · have := ih (max 0 (c - x.amount)) (by omega) (fun s hs => h s (by simp [hs]))
      omega
    · exact ih c hc (fun s hs => h s (by simp [hs]))

theorem unspentCarry_append_single (c : Int) (l : List Spend) (s : Spend) (d : Int) :
    unspentCarry c (l ++ [s]) d =
      (if countsAgainstCarry s d then max 0 (unspentCarry c l d - s.amount) else unspentCarry c l d) := by
  induction l generalizing c with
  | nil => by_cases hs : countsAgainstCarry s d = true <;> simp [unspentCarry, hs]
  | cons x xs ih =>
    simp only [List.cons_append, unspentCarry]
    exact ih _

/-- Consuming carried credit spend by spend leaves exactly what the closed formula says, for non-negative amounts. -/
theorem unspentCarry_eq (c : Int) (l : List Spend) (d : Int) (hc : 0 ≤ c) (h : ∀ s ∈ l, 0 ≤ s.amount) :
    unspentCarry c l d = max 0 (c - spentThrough l d) := by
  induction l generalizing c with
  | nil => simp [unspentCarry, spentThrough, sumAmounts, sumBy]; omega
  | cons x xs ih =>
    have hx := h x (by simp)
    have hxs : ∀ s ∈ xs, 0 ≤ s.amount := fun s hs => h s (by simp [hs])
    have hsp := spentThrough_nonneg xs d hxs
    simp only [unspentCarry]
    by_cases hd : countsAgainstCarry x d = true
    · have e : spentThrough (x :: xs) d = x.amount + spentThrough xs d := by
        simp [spentThrough, onOrBefore, hd, sumAmounts_cons]
      have hif : (if countsAgainstCarry x d = true then max 0 (c - x.amount) else c) = max 0 (c - x.amount) := by
        simp [hd]
      rw [hif, ih _ (by omega) hxs, e]
      omega
    · have e : spentThrough (x :: xs) d = spentThrough xs d := by
        simp [spentThrough, onOrBefore, hd]
      have hif : (if countsAgainstCarry x d = true then max 0 (c - x.amount) else c) = c := by
        simp [hd]
      rw [hif, ih _ hc hxs, e]

/-- For non-negative amounts, the order spends are consumed in does not change what carried credit is left. -/
theorem unspentCarry_perm (c : Int) (d : Int) {l l' : List Spend} (hp : l.Perm l') (h : ∀ s ∈ l, 0 ≤ s.amount) :
    unspentCarry c l d = unspentCarry c l' d := by
  induction hp generalizing c with
  | nil => rfl
  | cons x _ ih =>
    simp only [unspentCarry]
    exact ih _ (fun s hs => h s (by simp [hs]))
  | swap x y l =>
    have hx := h x (by simp)
    have hy := h y (by simp)
    simp only [unspentCarry]
    congr 1
    by_cases h1 : countsAgainstCarry x d = true <;> by_cases h2 : countsAgainstCarry y d = true <;>
      simp only [h1, h2, ite_true, Bool.false_eq_true, ite_false] <;> omega
  | trans p _ ih1 ih2 =>
    rw [ih1 c h, ih2 c (fun s hs => h s (p.mem_iff.mpr hs))]

/-! ## Validity -/

/-- A valid input only holds spends with non-negative amounts. -/
theorem valid_amounts_nonneg {i : CycleInput} (h : isValid i = true) : ∀ s ∈ i.spends, 0 ≤ s.amount := by
  intro s hs
  simp only [isValid, Bool.and_eq_true, List.all_eq_true] at h
  have := h.2 s hs
  simp only [isValidSpend, isAmount, Bool.and_eq_true, decide_eq_true_eq] at this
  omega

theorem valid_cycle {i : CycleInput} (h : isValid i = true) :
    0 < i.cycleLength ∧ 0 ≤ i.activeFrom ∧ i.activeFrom < i.cycleLength ∧ 0 ≤ i.rules.cycleGrant := by
  simp only [isValid, isAmount, Bool.and_eq_true, decide_eq_true_eq] at h
  omega

/-! ## Proration: integer division must never grant more than the full amount -/

theorem proratedGrant_nonneg (g L a : Int) (hg : 0 ≤ g) (hL : 0 < L) (ha : a < L) :
    0 ≤ proratedGrant g L a := by
  simp only [proratedGrant, show L ≠ 0 by omega, ne_eq, not_false_eq_true, dite_true]
  exact Int.tdiv_nonneg (Int.mul_nonneg hg (by omega)) (by omega)

/-- The prorated grant never exceeds the exact share of the cycle. Truncation rounds down only for a
non-negative share, so the share must be one: a grant that is not negative, and a start inside the cycle. -/
theorem proratedGrant_never_exceeds_share (g L a : Int) (hg : 0 ≤ g) (hL : 0 < L) (ha : a ≤ L) :
    proratedGrant g L a * L ≤ g * (L - a) := by
  simp only [proratedGrant, show L ≠ 0 by omega, ne_eq, not_false_eq_true, dite_true]
  rw [Int.tdiv_eq_ediv_of_nonneg (Int.mul_nonneg hg (by omega))]
  exact Int.ediv_mul_le _ (by omega)

theorem proratedGrant_full_cycle (g L : Int) (hL : 0 < L) : proratedGrant g L 0 = g := by
  simp only [proratedGrant, show L ≠ 0 by omega, ne_eq, not_false_eq_true, dite_true]
  rw [Int.sub_zero]
  exact Int.mul_tdiv_cancel g (by omega)

theorem proratedGrant_antitone (g L a b : Int) (hg : 0 ≤ g) (hL : 0 < L) (hab : a ≤ b) (hb : b ≤ L) :
    proratedGrant g L b ≤ proratedGrant g L a := by
  simp only [proratedGrant, show L ≠ 0 by omega, ne_eq, not_false_eq_true, dite_true]
  rw [Int.tdiv_eq_ediv_of_nonneg (Int.mul_nonneg hg (by omega)),
    Int.tdiv_eq_ediv_of_nonneg (Int.mul_nonneg hg (by omega))]
  exact Int.ediv_le_ediv hL (Int.mul_le_mul_of_nonneg_left (by omega) hg)

theorem proratedGrant_le_grant (g L a : Int) (hg : 0 ≤ g) (hL : 0 < L) (ha : 0 ≤ a) :
    proratedGrant g L a ≤ g := by
  by_cases haL : a ≤ L
  · have := proratedGrant_antitone g L 0 a hg hL ha haL
    rw [proratedGrant_full_cycle g L hL] at this
    exact this
  · simp only [proratedGrant, show L ≠ 0 by omega, ne_eq, not_false_eq_true, dite_true]
    have hx : g * (L - a) ≤ 0 := Int.mul_nonpos_of_nonneg_of_nonpos hg (by omega)
    have := Int.tdiv_nonneg (a := -(g * (L - a))) (b := L) (by omega) (by omega)
    rw [Int.neg_tdiv] at this
    omega

/-! ## Carry-over: a cap on credit, never on debt -/

theorem carried_le_cap (p c : Int) (hp : 0 < p) : carriedOver p c ≤ c := by
  simp only [carriedOver]
  split <;> omega

theorem carried_le_previous (p c : Int) : carriedOver p c ≤ p := by
  simp only [carriedOver]
  split <;> omega

theorem debt_carries_in_full (p c : Int) (hp : p ≤ 0) : carriedOver p c = p := by
  simp [carriedOver, hp]

/-- A positive balance carries over in full, up to the cap. -/
theorem credit_carries_up_to_cap (p c : Int) (credit : 0 < p) (_cap : 0 ≤ c) : carriedOver p c = min p c := by
  simp only [carriedOver]
  split <;> omega

/-! ## Expiry -/

/-- A spend counts against carried credit exactly when its day is on or before the last day. -/
theorem countsAgainstCarry_iff_on_or_before_last_day (s : Spend) (lastDay : Int) :
    countsAgainstCarry s lastDay = true ↔ s.day ≤ lastDay := by
  simp [countsAgainstCarry]

theorem expired_nonneg (i : CycleInput) (c : Int) : 0 ≤ expiredAmount i c := by
  simp only [expiredAmount]
  split
  · omega
  · split
    · omega
    · split
      · omega
      · first | omega | exact unspentCarry_nonneg _ _ _ (by omega)

theorem expired_le_carried (i : CycleInput) (c : Int) (h : isValid i = true) :
    expiredAmount i c ≤ max c 0 := by
  have hn := valid_amounts_nonneg h
  simp only [expiredAmount]
  split
  · omega
  · split
    · omega
    · split
      · omega
      · first | omega | exact Int.le_trans (unspentCarry_le c i.spends _ (by omega) hn) (by omega)

theorem nothing_expires_without_last_day (i : CycleInput) (c : Int)
    (h : i.rules.carryOverLastDay = none) : expiredAmount i c = 0 := by
  simp [expiredAmount, h]

theorem nothing_expires_through_last_day (i : CycleInput) (c d : Int)
    (h : i.rules.carryOverLastDay = some d) (ht : i.today ≤ d) : expiredAmount i c = 0 := by
  simp [expiredAmount, h, ht]

/-- After the last day, the carried credit that survives is exactly what was spent through that day.
Credit is now consumed spend by spend, so this needs the spends' amounts not to be negative. -/
theorem only_spent_carry_survives (i : CycleInput) (c d : Int)
    (h : i.rules.carryOverLastDay = some d) (ht : d < i.today) (hc : 0 < c) (hv : isValid i = true) :
    c - expiredAmount i c = min c (spentThrough i.spends d) := by
  have hn := valid_amounts_nonneg hv
  have ht' : ¬ i.today ≤ d := by omega
  have hc' : ¬ c ≤ 0 := by omega
  simp only [expiredAmount, h, ht', hc', ite_false]
  rw [unspentCarry_eq c i.spends d (by omega) hn]
  have := spentThrough_nonneg i.spends d hn
  omega

/-! ## The balance -/

theorem balance_identity (i : CycleInput) :
    (closeCycle i).balance =
      (closeCycle i).carried + (closeCycle i).grant - (closeCycle i).spent - (closeCycle i).expired := rfl

/-- Changing only the spends must not change any spend-independent field, by definition (`rfl`).
A compiler that turns `{ ...input, spends }` into something other than a structure update breaks this. -/
theorem withSpend_keeps_carried (i : CycleInput) (s : Spend) :
    (closeCycle (withSpend i s)).carried = (closeCycle i).carried := rfl

theorem withSpend_keeps_grant (i : CycleInput) (s : Spend) :
    (closeCycle (withSpend i s)).grant = (closeCycle i).grant := rfl

/-- A new spend can save carried credit from expiring, but never more than its own amount. -/
theorem expired_withSpend (i : CycleInput) (s : Spend) (c : Int) (hs : 0 ≤ s.amount) :
    expiredAmount i c ≤ expiredAmount (withSpend i s) c + s.amount := by
  simp only [expiredAmount, withSpend]
  cases i.rules.carryOverLastDay with
  | none => simp; omega
  | some d =>
    simp only [unspentCarry_append_single]
    by_cases h1 : i.today ≤ d <;> by_cases h2 : c ≤ 0 <;> by_cases h3 : countsAgainstCarry s d = true <;>
      simp only [h1, h2, h3, ite_true, Bool.false_eq_true, ite_false] <;>
      (try have := unspentCarry_nonneg c i.spends d (by omega)) <;> omega

/-- Spending more never raises the balance, for any input: a spend saves at most its own amount from expiring. -/
theorem more_spend_never_raises_balance (i : CycleInput) (s : Spend) (hs : 0 ≤ s.amount) :
    (closeCycle (withSpend i s)).balance ≤ (closeCycle i).balance := by
  have he := expired_withSpend i s (carriedOver i.previousBalance i.rules.carryOverCap) hs
  have hsum : sumAmounts (withSpend i s).spends = sumAmounts i.spends + s.amount :=
    sumAmounts_append_single _ _
  simp only [closeCycle] at *
  have hc : (withSpend i s).previousBalance = i.previousBalance := rfl
  have hr : (withSpend i s).rules = i.rules := rfl
  have hl : (withSpend i s).cycleLength = i.cycleLength := rfl
  have ha : (withSpend i s).activeFrom = i.activeFrom := rfl
  rw [hsum, hc, hr, hl, ha]
  omega

/-- Moving a spend from after the last day of carried credit to any other day, on or before the last day
included, never lowers the balance. -/
theorem earlier_spend_never_lowers_balance (i : CycleInput) (early late d : Int) (amt : Int)
    (h : i.rules.carryOverLastDay = some d) (hl : d < late) (ha : 0 ≤ amt) :
    (closeCycle (withSpend i ⟨late, amt⟩)).balance ≤ (closeCycle (withSpend i ⟨early, amt⟩)).balance := by
  have hcl : countsAgainstCarry ⟨late, amt⟩ d = false := by
    simp only [countsAgainstCarry, decide_eq_false_iff_not]
    omega
  simp only [closeCycle, withSpend, sumAmounts_append_single, expiredAmount, h, unspentCarry_append_single,
    hcl, Bool.false_eq_true, ite_false]
  generalize carriedOver i.previousBalance i.rules.carryOverCap = c
  by_cases hce : countsAgainstCarry ⟨early, amt⟩ d = true <;>
    by_cases h1 : i.today ≤ d <;> by_cases h2 : c ≤ 0 <;>
    simp only [hce, h1, h2, ite_true, Bool.false_eq_true, ite_false] <;>
    (try have := unspentCarry_nonneg c i.spends d (by omega)) <;> omega

/-- The order spends arrive in does not matter. Credit is now consumed spend by spend, so this needs
the spends' amounts not to be negative: a negative amount would refill credit an earlier spend used up. -/
theorem order_independent (i : CycleInput) (l : List Spend) (hp : i.spends.Perm l) (hv : isValid i = true) :
    closeCycle { i with spends := l } = closeCycle i := by
  have hn := valid_amounts_nonneg hv
  have hs : sumAmounts l = sumAmounts i.spends := (sumAmounts_perm hp).symm
  have hu : ∀ c d, unspentCarry c l d = unspentCarry c i.spends d := fun c d =>
    (unspentCarry_perm c d hp hn).symm
  simp only [closeCycle, expiredAmount, hs, hu]

/-! ## Spending permission -/

theorem canSpend_positive (i : CycleInput) (a : Int) (h : canSpend i a = true) : 0 < a := by
  simp only [canSpend, Bool.and_eq_true, decide_eq_true_eq] at h
  exact h.1

theorem no_overdraft_without_permission (i : CycleInput) (a : Int)
    (hr : i.rules.overdraftAllowed = false) (h : canSpend i a = true) :
    0 ≤ (closeCycle (withSpend i ⟨i.today, a⟩)).balance := by
  simp only [canSpend, spendFloor, hr, Bool.and_eq_true, decide_eq_true_eq, Bool.false_eq_true, ite_false] at h
  omega

theorem overdraft_is_bounded (i : CycleInput) (a : Int) (h : canSpend i a = true) :
    -i.rules.overdraftLimit ≤ (closeCycle (withSpend i ⟨i.today, a⟩)).balance ∨
      0 ≤ (closeCycle (withSpend i ⟨i.today, a⟩)).balance := by
  simp only [canSpend, spendFloor, Bool.and_eq_true, decide_eq_true_eq] at h
  have h2 := h.2
  split at h2 <;> simp only [decide_eq_true_eq] at h2
  · left; omega
  · right; omega

/-- Without overdraft permission, a positive amount can be spent today exactly when closing the cycle today with that spend leaves a balance of zero or more. -/
theorem canSpend_iff_balance_nonneg (i : CycleInput) (a : Int)
    (no_overdraft : i.rules.overdraftAllowed = false) (positive : 0 < a) :
    canSpend i a = true ↔ 0 ≤ (closeCycle (withSpend i ⟨i.today, a⟩)).balance := by
  simp [canSpend, spendFloor, no_overdraft, positive]

/-- With overdraft permission, a positive amount can be spent today exactly when closing the cycle today with that spend leaves a balance no lower than minus the overdraft limit. -/
theorem canSpend_iff_balance_within_overdraft (i : CycleInput) (a : Int)
    (overdraft : i.rules.overdraftAllowed = true) (positive : 0 < a) :
    canSpend i a = true ↔ -i.rules.overdraftLimit ≤ (closeCycle (withSpend i ⟨i.today, a⟩)).balance := by
  simp [canSpend, spendFloor, overdraft, positive]

/-! ## Tiered grant rules (a recursive union) -/

/-- A valid tiered rule never grants a negative amount. -/
theorem ruleGrant_nonneg (r : GrantRule) (h : isValidRule r = true) : 0 ≤ ruleGrant r := by
  induction r with
  | flat a =>
    simp only [isValidRule, isAmount, Bool.and_eq_true, decide_eq_true_eq] at h
    simp only [ruleGrant]
    omega
  | plus b inner ih =>
    simp only [isValidRule, isAmount, Bool.and_eq_true, decide_eq_true_eq] at h
    have := ih h.2
    simp only [ruleGrant]
    omega
  | capped c inner ih =>
    simp only [isValidRule, isAmount, Bool.and_eq_true, decide_eq_true_eq] at h
    have := ih h.2
    simp only [ruleGrant]
    omega

/-- A cap tier is a ceiling, whatever the tiers under it grant. -/
theorem ruleGrant_capped_le (c : Int) (inner : GrantRule) : ruleGrant (.capped c inner) ≤ c := by
  simp only [ruleGrant]
  omega

/-! ## Closing several cycles (a bigint countdown) -/

/-- The next cycle starts with the closed balance, is active from day 0 and has no spends, and its rules, its length and today stay the same. -/
theorem nextCycle_starts_fresh_from_closed_balance (i : CycleInput) (r : CycleResult) :
    (nextCycle i r).previousBalance = r.balance ∧
      (nextCycle i r).activeFrom = 0 ∧
      (nextCycle i r).spends = [] ∧
      (nextCycle i r).rules = i.rules ∧
      (nextCycle i r).cycleLength = i.cycleLength ∧
      (nextCycle i r).today = i.today :=
  ⟨rfl, rfl, rfl, rfl, rfl, rfl⟩

/-- One cycle closed and the next one opened from its balance. -/
def openNext (j : CycleInput) : CycleInput := nextCycle j (closeCycle j)

/-- `openNext` applied `k` times. -/
def openNextTimes : Nat → CycleInput → CycleInput
  | 0, j => j
  | k + 1, j => openNextTimes k (openNext j)

/-- Closing `k + 1` cycles is closing one cycle `k + 1` times, each from the last one's balance. -/
theorem closeCycles_iterates (i : CycleInput) (k : Nat) :
    closeCycles i ((k : Int) + 1) = closeCycle (openNextTimes k i) := by
  induction k generalizing i with
  | zero =>
    rw [closeCycles]
    simp [openNextTimes]
  | succ k ih =>
    rw [closeCycles]
    have hn : ¬ (((k + 1 : Nat) : Int) + 1 ≤ 1) := by omega
    have he : ((k + 1 : Nat) : Int) + 1 - 1 = (k : Int) + 1 := by omega
    simp only [hn, ite_false, he, ih, openNextTimes, openNext]

end Golden.CreditWallet
