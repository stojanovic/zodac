import Zodac.Calendar

/-!
What the calendar of the standard library guarantees, for every day and not only for the years people use. The calendar
repeats after an era of 400 years, so one fact about the years of an era is computed for each of its 146,097 days, and
everything else follows from it.
-/

namespace Zodac.Calendar

private theorem quot {a b : Int} (h : 0 ≤ a) : a.tdiv b = a / b := Int.tdiv_eq_ediv_of_nonneg h

/-- The code rounds down by hand, as `/` rounds toward zero. -/
private theorem floored (a b : Int) (hb : 0 < b) : (if a ≥ 0 then a else a - (b - 1)).tdiv b = a / b := by
  split
  · exact quot (by omega)
  · rw [show a - (b - 1) = -(b - 1 - a) by omega, Int.neg_tdiv, quot (by omega)]
    have h1 := Int.emod_add_mul_ediv a b
    have h2 := Int.emod_nonneg a (by omega : b ≠ 0)
    have h3 := Int.emod_lt_of_pos a hb
    rw [show b - 1 - a = (b - 1 - a % b) + b * (-(a / b)) by rw [Int.mul_neg]; omega,
      Int.add_mul_ediv_left _ _ (by omega), Int.ediv_eq_zero_of_lt (by omega) (by omega), Int.zero_add, Int.neg_neg]

/-! ## The years of an era, which start on 1 March -/

/-- Whether the year of the era that contains the next February is a leap year. -/
private def leapNat (y : Nat) : Bool := Nat.beq ((y + 1) % 4) 0 && (!Nat.beq ((y + 1) % 100) 0 || Nat.beq ((y + 1) % 400) 0)

/-- On day `n` of an era, the year the code computes has started and is not over, and its 366th day needs a leap year. -/
private def yearFits (n : Nat) : Bool :=
  (fun y => (fun s => Nat.ble s n && Nat.ble y 399 && (Nat.ble n (s + 364) || Nat.ble n (s + 365) && leapNat y)) (365 * y + y / 4 - y / 100))
    ((n - n / 1460 + n / 36524 - n / 146096) / 365)

/-- `p` on the `2 ^ d` numbers from `n`, halving, so that Lean does not recurse once per number. -/
private def allFrom (p : Nat → Bool) : Nat → Nat → Bool
  | 0, n => Nat.ble 146097 n || p n
  | d + 1, n => allFrom p d n && allFrom p d (n + 2 ^ d)

private theorem allFrom_spec {p : Nat → Bool} :
    ∀ (d n : Nat), allFrom p d n = true → ∀ k, n ≤ k → k < n + 2 ^ d → k < 146097 → p k = true
  | 0, n, h, k, h1, h2, h3 => by
    have : k = n := by omega
    subst this
    simp only [allFrom, Bool.or_eq_true, Nat.ble_eq] at h
    exact h.resolve_left (by omega)
  | d + 1, n, h, k, h1, h2, h3 => by
    simp only [allFrom, Bool.and_eq_true] at h
    by_cases hk : k < n + 2 ^ d
    · exact allFrom_spec d n h.1 k h1 hk h3
    · exact allFrom_spec d _ h.2 k (by omega) (by rw [Nat.pow_succ] at h2; omega) h3

private theorem everyDay : allFrom yearFits 18 0 = true := by decide +kernel

private def Leap (y : Int) : Prop := (y + 1) % 4 = 0 ∧ ((y + 1) % 100 ≠ 0 ∨ (y + 1) % 400 = 0)

private def yearStart (y : Int) : Int := 365 * y + y / 4 - y / 100

private def yearOf (doe : Int) : Int := (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365

private theorem year_fits (doe : Int) (h0 : 0 ≤ doe) (h1 : doe < 146097) :
    0 ≤ yearOf doe ∧ yearOf doe ≤ 399 ∧ yearStart (yearOf doe) ≤ doe ∧
      (doe ≤ yearStart (yearOf doe) + 364 ∨ doe = yearStart (yearOf doe) + 365 ∧ Leap (yearOf doe)) := by
  obtain ⟨n, rfl⟩ := Int.eq_ofNat_of_zero_le h0
  have h := allFrom_spec 18 0 everyDay n (by omega) (by omega) (by omega)
  simp only [yearFits, leapNat, Bool.and_eq_true, Bool.or_eq_true, Nat.ble_eq, Nat.beq_eq, Bool.not_eq_true'] at h
  have hy : yearOf n = ((n - n / 1460 + n / 36524 - n / 146096) / 365 : Nat) := by simp only [yearOf]; omega
  rw [hy]
  generalize (n - n / 1460 + n / 36524 - n / 146096) / 365 = y at h
  obtain ⟨⟨h2, h3⟩, h4⟩ := h
  refine ⟨by omega, by omega, by simp only [yearStart]; omega, ?_⟩
  rcases h4 with h4 | ⟨h4, h5, h6⟩
  · left; simp only [yearStart]; omega
  · by_cases h7 : n ≤ 365 * y + y / 4 - y / 100 + 364
    · left; simp only [yearStart]; omega
    · right
      refine ⟨by simp only [yearStart]; omega, by omega, ?_⟩
      rcases h6 with h6 | h6
      · left
        have : (y + 1) % 100 ≠ 0 := by
          intro h8; rw [h8] at h6; exact absurd h6 (by decide)
        omega
      · right; omega

/-- Of two years of an era, the later one starts after the other has ended. -/
private theorem starts_after {y z : Int} (h0 : 0 ≤ y) (h : y < z) (h1 : z ≤ 399) :
    yearStart y + 365 ≤ yearStart z ∧ (Leap y → yearStart y + 366 ≤ yearStart z) := by
  have mono : ∀ a b : Int, a ≤ b → a - a / 25 ≤ b - b / 25 := by intro a b h; omega
  have e1 : y / 100 = y / 4 / 25 := by omega
  have e2 : z / 100 = z / 4 / 25 := by omega
  have m1 := mono (y / 4) (z / 4) (by omega)
  have m2 := mono ((y + 1) / 4) (z / 4) (by omega)
  simp only [yearStart, Leap]
  constructor
  · omega
  · intro hl
    have e3 : (y + 1) / 100 = (y + 1) / 4 / 25 := by omega
    have e4 : (y + 1) % 100 ≠ 0 := by omega
    omega

/-- A day of a year is in that year only: the code finds the year a date was made from. -/
private theorem year_unique (y doy : Int) (h0 : 0 ≤ y) (h1 : y ≤ 399) (h2 : 0 ≤ doy) (h3 : doy ≤ 364 ∨ doy = 365 ∧ Leap y) :
    0 ≤ yearStart y + doy ∧ yearStart y + doy < 146097 ∧ yearOf (yearStart y + doy) = y := by
  have b0 : 0 ≤ yearStart y + doy := by simp only [yearStart]; omega
  have b1 : yearStart y + doy < 146097 := by simp only [yearStart, Leap] at *; omega
  obtain ⟨f0, f1, f2, f3⟩ := year_fits _ b0 b1
  refine ⟨b0, b1, ?_⟩
  generalize yearOf (yearStart y + doy) = z at *
  rcases Int.lt_trichotomy y z with h | h | h
  · obtain ⟨s1, s2⟩ := starts_after h0 h f1
    rcases h3 with h3 | ⟨h3, h4⟩
    · omega
    · have := s2 h4; omega
  · exact h.symm
  · obtain ⟨s1, s2⟩ := starts_after f0 h h1
    rcases f3 with f3 | ⟨f3, f4⟩
    · omega
    · have := s2 f4; omega

/-! ## A date, in terms of its era, its year of the era and its day of that year -/

private def monthFromMarch (doy : Int) : Int := (5 * doy + 2) / 153

private def monthStart (mp : Int) : Int := (153 * mp + 2) / 5

private def dateAt (era y doy : Int) : CalendarDate :=
  let month := if monthFromMarch doy < 10 then monthFromMarch doy + 3 else monthFromMarch doy - 9
  { year := if month ≤ 2 then y + era * 400 + 1 else y + era * 400, month, day := doy - monthStart (monthFromMarch doy) + 1 }

private theorem dateOf_eq (day era doe : Int) (h : day + 719468 = era * 146097 + doe) (d0 : 0 ≤ doe) (d1 : doe < 146097) :
    dateOf day = dateAt era (yearOf doe) (doe - yearStart (yearOf doe)) := by
  obtain ⟨f0, f1, f2, f3⟩ := year_fits doe d0 d1
  have h1 : (if day + 719468 ≥ 0 then day + 719468 else day + 719468 - 146096).tdiv 146097 = era := by
    have := floored (day + 719468) 146097 (by decide)
    rw [show (146097 : Int) - 1 = 146096 from rfl] at this
    rw [this]; omega
  have h2 : (doe - doe.tdiv 1460 + doe.tdiv 36524 - doe.tdiv 146096).tdiv 365 = yearOf doe := by
    have h0 : 0 ≤ doe - doe / 1460 + doe / 36524 - doe / 146096 := by omega
    rw [quot (b := 1460) d0, quot (b := 36524) d0, quot (b := 146096) d0, quot h0]; rfl
  have h3 : 0 ≤ doe - yearStart (yearOf doe) := by omega
  simp only [dateOf]
  rw [h1, show day + 719468 - era * 146097 = doe by omega, h2, quot (b := 4) f0, quot (b := 100) f0]
  rw [show doe - (365 * yearOf doe + yearOf doe / 4 - yearOf doe / 100) = doe - yearStart (yearOf doe) from rfl]
  generalize doe - yearStart (yearOf doe) = doy at *
  rw [quot (b := 153) (by omega : 0 ≤ 5 * doy + 2), quot (b := 5) (by omega : 0 ≤ 153 * ((5 * doy + 2) / 153) + 2)]
  rfl

/-- The year that starts on 1 March, and the month counted from it. -/
private def marchYear (year month : Int) : Int := if month ≤ 2 then year - 1 else year

private def fromMarch (month : Int) : Int := if month > 2 then month - 3 else month + 9

private theorem calendarDay_eq (year month day : Int) (h1 : 1 ≤ month) :
    calendarDay { year, month, day } + 719468 = marchYear year month / 400 * 146097 +
      (yearStart (marchYear year month - marchYear year month / 400 * 400) + (monthStart (fromMarch month) + day - 1)) := by
  have h2 := floored (marchYear year month) 400 (by decide)
  rw [show (400 : Int) - 1 = 399 from rfl] at h2
  have h3 : 0 ≤ marchYear year month - marchYear year month / 400 * 400 := by omega
  have h4 : 0 ≤ 153 * fromMarch month + 2 := by simp only [fromMarch]; split <;> omega
  simp only [calendarDay]
  rw [show (if month ≤ 2 then year - 1 else year) = marchYear year month from rfl,
    show (if month > 2 then month - 3 else month + 9) = fromMarch month from rfl, h2, quot h3, quot h3, quot h4]
  simp only [yearStart, monthStart]
  omega

private theorem leap_year (y era : Int) : (isLeapYear (y + era * 400 + 1) = true) ↔ Leap y := by
  simp only [isLeapYear, Leap, Bool.or_eq_true, Bool.and_eq_true, decide_eq_true_eq, ne_eq, Int.tmod_eq_emod]
  constructor
  · intro h; split at h <;> split at h <;> split at h <;> simp at * <;> omega
  · intro h; split <;> split <;> split <;> simp at * <;> omega

private theorem dayOf_some {year month day : Int} {found : Day} :
    dayOf year month day = some found ↔
      1 ≤ month ∧ month ≤ 12 ∧ 1 ≤ day ∧ day ≤ daysInMonth year month ∧ found = calendarDay { year, month, day } := by
  simp only [dayOf]
  split
  · rename_i h
    simp only [Bool.or_eq_true, decide_eq_true_eq] at h
    simp only [reduceCtorEq, false_iff]
    omega
  · rename_i h
    simp only [Bool.or_eq_true, decide_eq_true_eq, not_or] at h
    simp only [Option.some.injEq]
    constructor
    · intro e; exact ⟨by omega, by omega, by omega, by omega, e.symm⟩
    · intro e; exact e.2.2.2.2.symm

/-- The date at a day of a year has a month that has that day, and is made from the same numbers again. -/
private theorem dateAt_spec (era y doy : Int) (h2 : 0 ≤ doy) (h3 : doy ≤ 364 ∨ doy = 365 ∧ Leap y) :
    let date := dateAt era y doy
    1 ≤ date.month ∧ date.month ≤ 12 ∧ 1 ≤ date.day ∧ date.day ≤ daysInMonth date.year date.month ∧
      marchYear date.year date.month = y + era * 400 ∧ monthStart (fromMarch date.month) + date.day - 1 = doy := by
  have hm : 0 ≤ monthFromMarch doy ∧ monthFromMarch doy ≤ 11 := by simp only [monthFromMarch]; omega
  have hd : monthStart (monthFromMarch doy) ≤ doy ∧ doy < monthStart (monthFromMarch doy + 1) := by
    simp only [monthFromMarch, monthStart]; omega
  simp only [dateAt]
  generalize monthFromMarch doy = mp at *
  obtain ⟨m0, m1⟩ := hm
  have cases : mp = 0 ∨ mp = 1 ∨ mp = 2 ∨ mp = 3 ∨ mp = 4 ∨ mp = 5 ∨ mp = 6 ∨ mp = 7 ∨ mp = 8 ∨ mp = 9 ∨ mp = 10 ∨ mp = 11 := by omega
  have leap := leap_year y era
  rcases cases with h | h | h | h | h | h | h | h | h | h | h | h <;> subst h <;>
    simp [daysInMonth, marchYear, fromMarch, monthStart] at * <;> (try split) <;> (try simp_all) <;> omega

private theorem taken_apart (day : Int) : ∃ era y doy : Int, 0 ≤ y ∧ y ≤ 399 ∧ 0 ≤ doy ∧ (doy ≤ 364 ∨ doy = 365 ∧ Leap y) ∧
    dateOf day = dateAt era y doy ∧ day + 719468 = era * 146097 + (yearStart y + doy) := by
  obtain ⟨era, doe, h, d0, d1⟩ : ∃ era doe : Int, day + 719468 = era * 146097 + doe ∧ 0 ≤ doe ∧ doe < 146097 :=
    ⟨(day + 719468) / 146097, (day + 719468) % 146097, by omega, by omega, by omega⟩
  obtain ⟨f0, f1, f2, f3⟩ := year_fits doe d0 d1
  refine ⟨era, yearOf doe, doe - yearStart (yearOf doe), f0, f1, by omega, ?_, dateOf_eq day era doe h d0 d1, by omega⟩
  rcases f3 with f3 | ⟨f3, f4⟩
  · left; omega
  · right; exact ⟨by omega, f4⟩

private theorem calendarDay_dateOf (day : Int) : calendarDay (dateOf day) = day := by
  obtain ⟨era, y, doy, y0, y1, h2, h3, h4, h5⟩ := taken_apart day
  obtain ⟨s1, s2, s3, s4, s5, s6⟩ := dateAt_spec era y doy h2 h3
  rw [h4]
  have h6 := calendarDay_eq (dateAt era y doy).year (dateAt era y doy).month (dateAt era y doy).day s1
  rw [s5, s6, show (y + era * 400) / 400 = era by omega, show y + era * 400 - era * 400 = y by omega] at h6
  have h7 : (calendarDay (dateAt era y doy) : Int) + 719468 = day + 719468 := by rw [h5]; exact h6
  omega

/-- The day of the year a date falls on, with what is needed to find the date again. -/
private theorem in_year (year month day : Int) (h1 : 1 ≤ month) (h2 : month ≤ 12) (h3 : 1 ≤ day) (h4 : day ≤ daysInMonth year month) :
    let y := marchYear year month - marchYear year month / 400 * 400
    let doy := monthStart (fromMarch month) + day - 1
    0 ≤ doy ∧ (doy ≤ 364 ∨ doy = 365 ∧ Leap y) ∧ dateAt (marchYear year month / 400) y doy = { year, month, day } := by
  have leap := leap_year (marchYear year month - marchYear year month / 400 * 400) (marchYear year month / 400)
  have cases : month = 1 ∨ month = 2 ∨ month = 3 ∨ month = 4 ∨ month = 5 ∨ month = 6 ∨ month = 7 ∨ month = 8 ∨ month = 9 ∨
    month = 10 ∨ month = 11 ∨ month = 12 := by omega
  rcases cases with h | h | h | h | h | h | h | h | h | h | h | h <;> subst h
  case inr.inl =>
    simp only [marchYear, fromMarch, monthStart, Int.reduceLE, ite_true, Int.reduceGT, ite_false] at leap ⊢
    rw [show year - 1 - (year - 1) / 400 * 400 + (year - 1) / 400 * 400 + 1 = year by omega] at leap
    have hd : day ≤ 29 ∧ (day = 29 → Leap (year - 1 - (year - 1) / 400 * 400)) := by
      simp only [daysInMonth, ite_true] at h4
      split at h4
      · rename_i hl; exact ⟨h4, fun _ => leap.mp hl⟩
      · exact ⟨by omega, fun _ => by omega⟩
    refine ⟨by omega, ?_, ?_⟩
    · by_cases h9 : day = 29
      · right; exact ⟨by omega, hd.2 h9⟩
      · left; omega
    · have hm : monthFromMarch ((153 * (2 + 9) + 2) / 5 + day - 1) = 11 := by simp only [monthFromMarch]; omega
      simp only [dateAt, hm, monthStart]
      simp
      omega
  all_goals
    simp [daysInMonth] at h4
    simp only [marchYear, fromMarch, monthStart, Int.reduceLE, ite_true, Int.reduceGT, ite_false]
    refine ⟨by omega, by left; omega, ?_⟩
  all_goals
    simp only [dateAt, monthFromMarch, monthStart, CalendarDate.mk.injEq]
    refine ⟨?_, ?_, ?_⟩ <;> repeat' split
  all_goals omega

/-! ## The rules -/

/-- Every day has a date that exists: a month from 1 to 12, and a day that the month has in that year. -/
theorem dateOf_exists (day : Day) :
    1 ≤ (dateOf day).month ∧ (dateOf day).month ≤ 12 ∧ 1 ≤ (dateOf day).day ∧
      (dateOf day).day ≤ daysInMonth (dateOf day).year (dateOf day).month := by
  obtain ⟨era, y, doy, y0, y1, h2, h3, h4, h5⟩ := taken_apart day
  obtain ⟨s1, s2, s3, s4, _⟩ := dateAt_spec era y doy h2 h3
  rw [h4]
  exact ⟨s1, s2, s3, s4⟩

/-- The date of a day leads back to that day. -/
theorem dayOf_dateOf (day : Day) : dayOf (dateOf day).year (dateOf day).month (dateOf day).day = some day := by
  obtain ⟨h1, h2, h3, h4⟩ := dateOf_exists day
  exact dayOf_some.mpr ⟨h1, h2, h3, h4, (calendarDay_dateOf day).symm⟩

/-- A date that exists leads to a day, and that day has this date. -/
theorem dateOf_dayOf (year month day : Int) (h1 : 1 ≤ month) (h2 : month ≤ 12) (h3 : 1 ≤ day) (h4 : day ≤ daysInMonth year month) :
    ∃ found, dayOf year month day = some found ∧ dateOf found = { year, month, day } := by
  refine ⟨_, dayOf_some.mpr ⟨h1, h2, h3, h4, rfl⟩, ?_⟩
  obtain ⟨d0, d1, d2⟩ := in_year year month day h1 h2 h3 h4
  have h5 := calendarDay_eq year month day h1
  obtain ⟨u0, u1, u2⟩ := year_unique (marchYear year month - marchYear year month / 400 * 400)
    (monthStart (fromMarch month) + day - 1) (by omega) (by omega) d0 d1
  rw [dateOf_eq _ _ _ h5 u0 u1, u2, ← d2]
  congr 1
  omega

private theorem dateOf_calendarDay (year month day : Int) (h1 : 1 ≤ month) (h2 : month ≤ 12) (h3 : 1 ≤ day) (h4 : day ≤ daysInMonth year month) :
    dateOf (calendarDay { year, month, day }) = { year, month, day } := by
  obtain ⟨found, h5, h6⟩ := dateOf_dayOf year month day h1 h2 h3 h4
  rw [← (dayOf_some.mp h5).2.2.2.2]; exact h6

private theorem days_positive (year month : Int) : 28 ≤ daysInMonth year month := by
  simp only [daysInMonth]; repeat' split
  all_goals omega

/-- Days of one month are as far apart as their numbers. -/
private theorem within_month (day n : Int) :
    calendarDay { year := (dateOf day).year, month := (dateOf day).month, day := n } = day - (dateOf day).day + n := by
  have h1 := (dateOf_exists day).1
  have h2 := calendarDay_eq (dateOf day).year (dateOf day).month n h1
  have h3 := calendarDay_eq (dateOf day).year (dateOf day).month (dateOf day).day h1
  have h4 : calendarDay (dateOf day) = day := calendarDay_dateOf day
  have h5 : calendarDay { year := (dateOf day).year, month := (dateOf day).month, day := (dateOf day).day } = calendarDay (dateOf day) := rfl
  rw [h5, h4] at h3
  omega

/-- The first day of a month has the same month and year, and the number 1. -/
theorem dateOf_startOfMonth (day : Day) : dateOf (startOfMonth day) = { dateOf day with day := 1 } := by
  obtain ⟨h1, h2, _, _⟩ := dateOf_exists day
  have h3 := days_positive (dateOf day).year (dateOf day).month
  rw [show startOfMonth day = calendarDay { year := (dateOf day).year, month := (dateOf day).month, day := 1 } from (within_month day 1).symm]
  exact dateOf_calendarDay _ _ _ h1 h2 (by omega) (by omega)

/-- The last day of a month has the same month and year, and the number of days the month has. -/
theorem dateOf_endOfMonth (day : Day) :
    dateOf (endOfMonth day) = { dateOf day with day := daysInMonth (dateOf day).year (dateOf day).month } := by
  obtain ⟨h1, h2, _, _⟩ := dateOf_exists day
  have h3 := days_positive (dateOf day).year (dateOf day).month
  rw [show endOfMonth day = calendarDay { year := (dateOf day).year, month := (dateOf day).month, day := daysInMonth (dateOf day).year (dateOf day).month } from
    (within_month day _).symm]
  exact dateOf_calendarDay _ _ _ h1 h2 (by omega) (Int.le_refl _)

/-- Adding months moves the month by exactly that many, and keeps the day, or takes the last one the month has. -/
theorem dateOf_addMonths (day : Day) (months : Int) :
    let result := dateOf (addMonths day months)
    result.year * 12 + result.month = (dateOf day).year * 12 + (dateOf day).month + months ∧
      result.day = min (dateOf day).day (daysInMonth result.year result.month) := by
  obtain ⟨h1, h2, h3, _⟩ := dateOf_exists day
  simp only [addMonths]
  generalize dateOf day = date at *
  have h5 := floored (date.year * 12 + date.month - 1 + months) 12 (by decide)
  rw [show (12 : Int) - 1 = 11 from rfl] at h5
  rw [h5]
  generalize ht : date.year * 12 + date.month - 1 + months = total at *
  have h6 := days_positive (total / 12) (total - total / 12 * 12 + 1)
  rw [dateOf_calendarDay _ _ _ (by omega) (by omega) (by split <;> omega) (by split <;> omega)]
  refine ⟨by simp only; omega, ?_⟩
  simp only [Int.min_def]
  split <;> split <;> omega

/-! ## Months follow each other -/

/-- The months of all years, counted in one line. -/
private def monthOf (day : Day) : Int := (dateOf day).year * 12 + (dateOf day).month

/-- The day of the month `n`, counted from 1, or the last or the first one. -/
theorem dateOf_dayInMonth (day : Day) (n : Int) :
    dateOf (dayInMonth day n) =
      { dateOf day with day := if n < 1 then 1 else min n (daysInMonth (dateOf day).year (dateOf day).month) } := by
  obtain ⟨h1, h2, _, _⟩ := dateOf_exists day
  have h3 := days_positive (dateOf day).year (dateOf day).month
  generalize hk : (if n < 1 then 1 else min n (daysInMonth (dateOf day).year (dateOf day).month)) = k
  have h4 : 1 ≤ k ∧ k ≤ daysInMonth (dateOf day).year (dateOf day).month := by split at hk <;> omega
  have h5 : dayInMonth day n = day - (dateOf day).day + k := by
    have h6 : (if n < 1 then 1 else if n < daysInMonth (dateOf day).year (dateOf day).month then n
        else daysInMonth (dateOf day).year (dateOf day).month) = k := by
      rw [← hk]; split <;> (try split) <;> omega
    simp only [dayInMonth]; rw [h6]
  rw [h5, ← within_month]
  exact dateOf_calendarDay _ _ _ h1 h2 h4.1 h4.2

/-- Adding months moves a day by exactly that many months. -/
theorem monthsBetween_addMonths (day : Day) (months : Int) : monthsBetween day (addMonths day months) = months := by
  have h := (dateOf_addMonths day months).1
  simp only [monthsBetween] at *; omega

/-- The day after the last one of a month is the first of the next, also across a year and after either kind of February. -/
private theorem next_month (year month : Int) (h1 : 1 ≤ month) (h2 : month ≤ 12) :
    calendarDay { year, month, day := daysInMonth year month } + 1 =
      calendarDay { year := if month = 12 then year + 1 else year, month := if month = 12 then 1 else month + 1, day := 1 } := by
  have h3 := calendarDay_eq year month (daysInMonth year month) h1
  have h4 := calendarDay_eq (if month = 12 then year + 1 else year) (if month = 12 then 1 else month + 1) 1 (by split <;> omega)
  have cases : month = 1 ∨ month = 2 ∨ month = 3 ∨ month = 4 ∨ month = 5 ∨ month = 6 ∨ month = 7 ∨ month = 8 ∨ month = 9 ∨
    month = 10 ∨ month = 11 ∨ month = 12 := by omega
  have leap := leap_year (marchYear year month - marchYear year month / 400 * 400) (marchYear year month / 400)
  rcases cases with h | h | h | h | h | h | h | h | h | h | h | h <;> subst h
  case inr.inl =>
    simp only [marchYear, Int.reduceLE, ite_true] at leap
    rw [show year - 1 - (year - 1) / 400 * 400 + (year - 1) / 400 * 400 + 1 = year by omega] at leap
    simp [marchYear, fromMarch, monthStart, yearStart, daysInMonth, Leap] at *
    by_cases hl : isLeapYear year = true
    · have := leap.mp hl; simp only [hl, ite_true] at *; omega
    · have : ¬ _ := fun h => hl (leap.mpr h)
      simp only [hl] at *; simp at *; omega
  all_goals
    simp [marchYear, fromMarch, monthStart, yearStart, daysInMonth] at *
    omega

/-- The day after the last day of a month is the first day of the next month. -/
theorem addDays_endOfMonth (day : Day) : addDays (endOfMonth day) 1 = addMonths (startOfMonth day) 1 := by
  obtain ⟨h1, h2, _, _⟩ := dateOf_exists day
  have h3 : endOfMonth day = calendarDay { year := (dateOf day).year, month := (dateOf day).month, day := daysInMonth (dateOf day).year (dateOf day).month } :=
    (within_month day _).symm
  obtain ⟨h4, h5⟩ := dateOf_addMonths (startOfMonth day) 1
  obtain ⟨h6, h7, _, _⟩ := dateOf_exists (addMonths (startOfMonth day) 1)
  have h8 := days_positive (dateOf (addMonths (startOfMonth day) 1)).year (dateOf (addMonths (startOfMonth day) 1)).month
  have h9 := calendarDay_dateOf (addMonths (startOfMonth day) 1)
  rw [dateOf_startOfMonth] at h4 h5
  simp only [addDays]
  rw [h3, next_month _ _ h1 h2, ← h9]
  congr 1
  generalize dateOf (addMonths (startOfMonth day) 1) = date at *
  obtain ⟨year, month, number⟩ := date
  simp only at *
  simp only [CalendarDate.mk.injEq]
  refine ⟨?_, ?_, ?_⟩ <;> (try split) <;> omega

private theorem same_day {a b : Day} (h : dateOf a = dateOf b) : a = b := by
  have h1 := calendarDay_dateOf a
  rw [h, calendarDay_dateOf] at h1
  exact h1.symm

/-- The first days of months are found from each other. -/
private theorem starts_of_months (day : Day) (n : Int) :
    startOfMonth (addMonths day n) = addMonths (startOfMonth day) n ∧
      addMonths (startOfMonth (addMonths day n)) 1 = addMonths (startOfMonth day) (n + 1) := by
  have key : ∀ a b : Day, monthOf a = monthOf b → (dateOf a).day = (dateOf b).day → a = b := by
    intro a b h1 h2
    obtain ⟨a1, a2, _, _⟩ := dateOf_exists a
    obtain ⟨b1, b2, _, _⟩ := dateOf_exists b
    apply same_day
    simp only [monthOf] at h1
    generalize dateOf a = x at *; generalize dateOf b = y at *
    obtain ⟨_, _, _⟩ := x; obtain ⟨_, _, _⟩ := y
    simp only [CalendarDate.mk.injEq] at *
    omega
  have h1 := dateOf_addMonths day n
  have h2 := dateOf_addMonths (startOfMonth day) n
  have h3 := dateOf_addMonths (startOfMonth (addMonths day n)) 1
  have h4 := dateOf_addMonths (startOfMonth day) (n + 1)
  simp only [dateOf_startOfMonth] at h1 h2 h3 h4
  have p := fun d : Day => days_positive (dateOf d).year (dateOf d).month
  have p1 := p (addMonths (startOfMonth day) n)
  have p2 := p (addMonths (startOfMonth (addMonths day n)) 1)
  have p3 := p (addMonths (startOfMonth day) (n + 1))
  constructor <;> apply key <;> (try simp only [monthOf, dateOf_startOfMonth]) <;> omega

/-- A day as a number, as `omega` does not see that a `Day` is one. -/
private abbrev num (day : Day) : Int := day

private theorem within (day : Day) : num (startOfMonth day) ≤ num day ∧ num day ≤ num (endOfMonth day) := by
  obtain ⟨_, _, _, _⟩ := dateOf_exists day
  have h1 : num (startOfMonth day) = num day - (dateOf day).day + 1 := rfl
  have h2 : num (endOfMonth day) = num day - (dateOf day).day + daysInMonth (dateOf day).year (dateOf day).month := rfl
  omega

private theorem next_start (day : Day) : num (endOfMonth day) + 1 = num (addMonths (startOfMonth day) 1) := addDays_endOfMonth day

private theorem start_grows (day : Day) : ∀ n : Nat, num (endOfMonth day) < num (addMonths (startOfMonth day) (n + 1 : Nat))
  | 0 => by
    have h := next_start day
    rw [show ((0 + 1 : Nat) : Int) = 1 from rfl]; omega
  | n + 1 => by
    have h1 := start_grows day n
    have h2 := next_start (addMonths day (n + 1 : Nat))
    obtain ⟨h3, h4⟩ := starts_of_months day (n + 1 : Nat)
    have h5 := within (addMonths day (n + 1 : Nat))
    rw [h3] at h5
    rw [h4] at h2
    rw [show ((n + 1 + 1 : Nat) : Int) = (n + 1 : Nat) + 1 from rfl]; omega

/-- A day of an earlier month is an earlier day. -/
theorem lt_of_monthsBetween (first last : Day) (h : 0 < monthsBetween first last) : first < last := by
  show num first < num last
  obtain ⟨n, hn⟩ : ∃ n : Nat, monthsBetween first last = (n + 1 : Nat) := ⟨(monthsBetween first last).toNat - 1, by omega⟩
  have h1 := start_grows first n
  have h2 : startOfMonth last = addMonths (startOfMonth first) (n + 1 : Nat) := by
    obtain ⟨a1, a2, _, _⟩ := dateOf_exists first
    obtain ⟨b1, b2, _, _⟩ := dateOf_exists last
    have h3 := dateOf_addMonths (startOfMonth first) (n + 1 : Nat)
    obtain ⟨c1, c2, _, _⟩ := dateOf_exists (addMonths (startOfMonth first) (n + 1 : Nat))
    have h4 := days_positive (dateOf (addMonths (startOfMonth first) (n + 1 : Nat))).year (dateOf (addMonths (startOfMonth first) (n + 1 : Nat))).month
    apply same_day
    simp only [dateOf_startOfMonth] at *
    simp only [monthsBetween] at hn
    generalize dateOf (addMonths (startOfMonth first) (n + 1 : Nat)) = x at *
    obtain ⟨_, _, _⟩ := x
    simp only [CalendarDate.mk.injEq] at *
    omega
  have h5 := within first
  have h6 := within last
  rw [h2] at h6
  omega

/-- The day of the week is a number from 0 to 6. -/
theorem weekdayOf_range (day : Day) : 0 ≤ weekdayOf day ∧ weekdayOf day ≤ 6 := by
  simp only [weekdayOf, Int.tmod_eq_emod]; split <;> split at * <;> simp at * <;> omega

/-- The next day has the next day of the week, and Sunday follows Saturday. -/
theorem weekdayOf_next (day : Day) : weekdayOf (addDays day 1) = if weekdayOf day = 6 then 0 else weekdayOf day + 1 := by
  have floor : ∀ d : Int, weekdayOf d = (d + 4) % 7 := by
    intro d; simp only [weekdayOf, Int.tmod_eq_emod]; split <;> split at * <;> simp at * <;> omega
  rw [floor, floor]; simp only [addDays]; split <;> omega

end Zodac.Calendar
