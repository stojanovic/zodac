-- Generated from Acceptance/ClosedLimits.ast.json by `lake exe translate`. Do not edit.
import Acceptance.ClosedLimits

namespace Acceptance.ClosedLimits

open Semantics

theorem celsius__limit (n : Int) :
    limit table "celsius" [encode n] = .ok (encode (celsius n)) := by
  translation_call celsius__ast [celsius__ast, celsius]

theorem celsius__correct (n : Int) :
    Returns table "celsius" [encode n] (encode (celsius n)) :=
  limit_ok.mp (celsius__limit n)

theorem warmer__limit (degrees : Int) (base : Celsius) :
    limit table "warmer" [encode degrees, encode base.val] = .ok (encode (warmer degrees base)) := by
  translation_call warmer__ast [warmer__ast, warmer]

theorem warmer__correct (degrees : Int) (base : Celsius) :
    Returns table "warmer" [encode degrees, encode base] (encode (warmer degrees base)) :=
  limit_ok.mp (warmer__limit degrees base)

theorem warmerTwice__limit (degrees : Int) (base : Celsius) :
    limit table "warmerTwice" [encode degrees, encode base.val] = .ok (encode (warmerTwice degrees base)) := by
  translation_call warmerTwice__ast [warmerTwice__ast, warmerTwice, warmer__limit]

theorem warmerTwice__correct (degrees : Int) (base : Celsius) :
    Returns table "warmerTwice" [encode degrees, encode base] (encode (warmerTwice degrees base)) :=
  limit_ok.mp (warmerTwice__limit degrees base)

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem sumOf__within (t : Table) (ht : table.Extends t) {T : Type} [Encode T] (items : List T) (amountv : Value)
    (amount : T → Int) (hamount : ∀ x : T, applyValue (limit t) amountv [encode x] = .ok (encode (amount x))) :
    limit t "sumOf" [encode items, amountv] = .ok (encode (sumOf items amount)) := by
  apply limit_call sumOf__ast (ht _ _ rfl) rfl
  translation_equiv [sumOf__ast, sumOf]

theorem sumOf__limit {T : Type} [Encode T] (items : List T) (amountv : Value) (amount : T → Int)
    (hamount : ∀ x : T, applyValue (limit table) amountv [encode x] = .ok (encode (amount x))) :
    limit table "sumOf" [encode items, amountv] = .ok (encode (sumOf items amount)) :=
  sumOf__within table (fun _ _ h => h) items amountv amount hamount

theorem sumOf__correct {T : Type} [Encode T] (items : List T) (amountv : Value) (amount : T → Int)
    (hamount : ∀ x : T, Applies table amountv [encode x] (encode (amount x))) :
    Returns table "sumOf" [encode items, amountv] (encode (sumOf items amount)) :=
  limit_ok.mp (sumOf__limit items amountv amount fun x => limit_apply.mpr (hamount x))

theorem checkedSum__lambda1__limit (reading : Reading) :
    limit table "checkedSum__lambda1" [encode reading] = .ok (encode (checkedSum__lambda1 reading)) := by
  translation_call checkedSum__lambda1__ast [checkedSum__lambda1__ast, checkedSum__lambda1]

theorem checkedSum__lambda1__correct (reading : Reading) :
    Returns table "checkedSum__lambda1" [encode reading] (encode (checkedSum__lambda1 reading)) :=
  limit_ok.mp (checkedSum__lambda1__limit reading)

theorem checkedSum__limit (readings : List Reading) :
    limit table "checkedSum" [encode readings] = .ok (encode (checkedSum readings)) := by
  translation_call checkedSum__ast [checkedSum__ast, checkedSum, checkedSum__lambda1__limit]
    calls [sumOf__within table (fun _ _ h => h) _ _ (fun reading => reading.value)]

theorem checkedSum__correct (readings : List Reading) :
    Returns table "checkedSum" [encode readings] (encode (checkedSum readings)) :=
  limit_ok.mp (checkedSum__limit readings)

theorem chosenSum__lambda1__limit (other : Int) (reading : Reading) :
    limit table "chosenSum__lambda1" [encode other, encode reading] = .ok (encode (chosenSum__lambda1 other reading)) := by
  translation_call chosenSum__lambda1__ast [chosenSum__lambda1__ast, chosenSum__lambda1]

theorem chosenSum__lambda1__correct (other : Int) (reading : Reading) :
    Returns table "chosenSum__lambda1" [encode other, encode reading] (encode (chosenSum__lambda1 other reading)) :=
  limit_ok.mp (chosenSum__lambda1__limit other reading)

theorem chosenSum__limit (readings : List Reading) (other : Int) :
    limit table "chosenSum" [encode readings, encode other] = .ok (encode (chosenSum readings other)) := by
  translation_call chosenSum__ast [chosenSum__ast, chosenSum, chosenSum__lambda1__limit]
    calls [sumOf__within table (fun _ _ h => h) _ _ (fun reading => (if reading.checked then other else reading.value - reading.value))]

theorem chosenSum__correct (readings : List Reading) (other : Int) :
    Returns table "chosenSum" [encode readings, encode other] (encode (chosenSum readings other)) :=
  limit_ok.mp (chosenSum__limit readings other)

theorem allCheckedSomeCold__limit (readings : List Reading) :
    limit table "allCheckedSomeCold" [encode readings] = .ok (encode (allCheckedSomeCold readings)) := by
  translation_call allCheckedSomeCold__ast [allCheckedSomeCold__ast, allCheckedSomeCold]

theorem allCheckedSomeCold__correct (readings : List Reading) :
    Returns table "allCheckedSomeCold" [encode readings] (encode (allCheckedSomeCold readings)) :=
  limit_ok.mp (allCheckedSomeCold__limit readings)

theorem knownStations__limit (readings : List Reading) (positions : List Int) :
    limit table "knownStations" [encode readings, encode positions] = .ok (encode (knownStations readings positions)) := by
  translation_call knownStations__ast [knownStations__ast, knownStations]
    steps [(fun (position : Int) => (((let reading : Option Reading := elementAt readings position; (match reading with | none => (-1) | some reading => reading.station)) : Int) : Int))]

theorem knownStations__correct (readings : List Reading) (positions : List Int) :
    Returns table "knownStations" [encode readings, encode positions] (encode (knownStations readings positions)) :=
  limit_ok.mp (knownStations__limit readings positions)

theorem twoMaps__limit (key : Int) (reading : Reading) :
    limit table "twoMaps" [encode key, encode reading] = .ok (encode (twoMaps key reading)) := by
  translation_call twoMaps__ast [twoMaps__ast, twoMaps, Semantics.encode_emptyMap (V := Int), Semantics.encode_emptyMap (V := Reading)]

theorem twoMaps__correct (key : Int) (reading : Reading) :
    Returns table "twoMaps" [encode key, encode reading] (encode (twoMaps key reading)) :=
  limit_ok.mp (twoMaps__limit key reading)

theorem differs__limit (reading : Reading) (most : Int) :
    limit table "differs" [encode reading, encode most] = .ok (encode (differs reading most)) := by
  translation_call differs__ast [differs__ast, differs]

theorem differs__correct (reading : Reading) (most : Int) :
    Returns table "differs" [encode reading, encode most] (encode (differs reading most)) :=
  limit_ok.mp (differs__limit reading most)

theorem agrees__limit (reading : Reading) (most : Int) :
    limit table "agrees" [encode reading, encode most] = .ok (encode (agrees reading most)) := by
  translation_call agrees__ast [agrees__ast, agrees]

theorem agrees__correct (reading : Reading) (most : Int) :
    Returns table "agrees" [encode reading, encode most] (encode (agrees reading most)) :=
  limit_ok.mp (agrees__limit reading most)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem keptLast__limit (n : Int) (sum : Int) (rate : Int) :
    limit table "keptLast" [encode n, encode sum, encode rate] = .ok (encode (keptLast n sum rate)) := by
  fun_induction keptLast n sum rate <;> (try simp +zetaDelta only at *) <;>
    translation_call keptLast__ast [keptLast__ast]

theorem keptLast__correct (n : Int) (sum : Int) (rate : Int) :
    Returns table "keptLast" [encode n, encode sum, encode rate] (encode (keptLast n sum rate)) :=
  limit_ok.mp (keptLast__limit n sum rate)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem keptUnread__limit (rate : Int) (n : Int) (sum : Int) :
    limit table "keptUnread" [encode rate, encode n, encode sum] = .ok (encode (keptUnread rate n sum)) := by
  fun_induction keptUnread rate n sum <;> (try simp +zetaDelta only at *) <;>
    translation_call keptUnread__ast [keptUnread__ast]

theorem keptUnread__correct (rate : Int) (n : Int) (sum : Int) :
    Returns table "keptUnread" [encode rate, encode n, encode sum] (encode (keptUnread rate n sum)) :=
  limit_ok.mp (keptUnread__limit rate n sum)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem keptInCondition__limit (n : Int) (sum : Int) (most : Int) :
    limit table "keptInCondition" [encode n, encode sum, encode most] = .ok (encode (keptInCondition n sum most)) := by
  fun_induction keptInCondition n sum most <;> (try simp +zetaDelta only at *) <;>
    translation_call keptInCondition__ast [keptInCondition__ast]

theorem keptInCondition__correct (n : Int) (sum : Int) (most : Int) :
    Returns table "keptInCondition" [encode n, encode sum, encode most] (encode (keptInCondition n sum most)) :=
  limit_ok.mp (keptInCondition__limit n sum most)

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem clashing__within (t : Table) (ht : table.Extends t) (fv__0 : Value) (fv : Int) (hf : Int)
    (f : Int → Int) (hf__0 : ∀ x : Int, applyValue (limit t) fv__0 [encode x] = .ok (encode (f x))) :
    limit t "clashing" [fv__0, encode fv, encode hf] = .ok (encode (clashing f fv hf)) := by
  apply limit_call clashing__ast (ht _ _ rfl) rfl
  translation_equiv [clashing__ast, clashing]

theorem clashing__limit (fv__0 : Value) (fv : Int) (hf : Int) (f : Int → Int)
    (hf__0 : ∀ x : Int, applyValue (limit table) fv__0 [encode x] = .ok (encode (f x))) :
    limit table "clashing" [fv__0, encode fv, encode hf] = .ok (encode (clashing f fv hf)) :=
  clashing__within table (fun _ _ h => h) fv__0 fv hf f hf__0

theorem clashing__correct (fv__0 : Value) (f : Int → Int)
    (hf__0 : ∀ x : Int, Applies table fv__0 [encode x] (encode (f x))) (fv : Int) (hf : Int) :
    Returns table "clashing" [fv__0, encode fv, encode hf] (encode (clashing f fv hf)) :=
  limit_ok.mp (clashing__limit fv__0 fv hf f fun x => limit_apply.mpr (hf__0 x))

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem clashingTable__within (t__0 : Table) (ht__0 : table.Extends t__0) (t : Int) (fv : Value) (ht : Int)
    (f : Int → Int) (hf : ∀ x : Int, applyValue (limit t__0) fv [encode x] = .ok (encode (f x))) :
    limit t__0 "clashingTable" [encode t, fv, encode ht] = .ok (encode (clashingTable t f ht)) := by
  apply limit_call clashingTable__ast (ht__0 _ _ rfl) rfl
  translation_equiv [clashingTable__ast, clashingTable]

theorem clashingTable__limit (t : Int) (fv : Value) (ht : Int) (f : Int → Int)
    (hf : ∀ x : Int, applyValue (limit table) fv [encode x] = .ok (encode (f x))) :
    limit table "clashingTable" [encode t, fv, encode ht] = .ok (encode (clashingTable t f ht)) :=
  clashingTable__within table (fun _ _ h => h) t fv ht f hf

theorem clashingTable__correct (t : Int) (fv : Value) (f : Int → Int)
    (hf : ∀ x : Int, Applies table fv [encode x] (encode (f x))) (ht : Int) :
    Returns table "clashingTable" [encode t, fv, encode ht] (encode (clashingTable t f ht)) :=
  limit_ok.mp (clashingTable__limit t fv ht f fun x => limit_apply.mpr (hf x))

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem sumWith__within (t : Table) (ht : table.Extends t) (readings : List Reading) (amountv : Value)
    (amount : Reading → Int) (hamount : ∀ x : Reading, applyValue (limit t) amountv [encode x] = .ok (encode (amount x))) :
    limit t "sumWith" [encode readings, amountv] = .ok (encode (sumWith readings amount)) := by
  induction readings <;> (
    apply limit_call sumWith__ast (ht _ _ rfl) rfl
    translation_equiv [sumWith__ast, sumWith])

theorem sumWith__limit (readings : List Reading) (amountv : Value) (amount : Reading → Int)
    (hamount : ∀ x : Reading, applyValue (limit table) amountv [encode x] = .ok (encode (amount x))) :
    limit table "sumWith" [encode readings, amountv] = .ok (encode (sumWith readings amount)) :=
  sumWith__within table (fun _ _ h => h) readings amountv amount hamount

theorem sumWith__correct (readings : List Reading) (amountv : Value) (amount : Reading → Int)
    (hamount : ∀ x : Reading, Applies table amountv [encode x] (encode (amount x))) :
    Returns table "sumWith" [encode readings, amountv] (encode (sumWith readings amount)) :=
  limit_ok.mp (sumWith__limit readings amountv amount fun x => limit_apply.mpr (hamount x))

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem countWith__within (t : Table) (ht : table.Extends t) (n : Int) (sum : Int) (stepv : Value)
    (step : Int → Int) (hstep : ∀ x : Int, applyValue (limit t) stepv [encode x] = .ok (encode (step x))) :
    limit t "countWith" [encode n, encode sum, stepv] = .ok (encode (countWith n sum step)) := by
  fun_induction countWith n sum step <;> (try simp +zetaDelta only at *) <;>
    (
    apply limit_call countWith__ast (ht _ _ rfl) rfl
    translation_equiv [countWith__ast])

theorem countWith__limit (n : Int) (sum : Int) (stepv : Value) (step : Int → Int)
    (hstep : ∀ x : Int, applyValue (limit table) stepv [encode x] = .ok (encode (step x))) :
    limit table "countWith" [encode n, encode sum, stepv] = .ok (encode (countWith n sum step)) :=
  countWith__within table (fun _ _ h => h) n sum stepv step hstep

theorem countWith__correct (n : Int) (sum : Int) (stepv : Value) (step : Int → Int)
    (hstep : ∀ x : Int, Applies table stepv [encode x] (encode (step x))) :
    Returns table "countWith" [encode n, encode sum, stepv] (encode (countWith n sum step)) :=
  limit_ok.mp (countWith__limit n sum stepv step fun x => limit_apply.mpr (hstep x))

theorem stationsTwice__limit (readings : List Reading) (positions : List Int) :
    limit table "stationsTwice" [encode readings, encode positions] = .ok (encode (stationsTwice readings positions)) := by
  translation_call stationsTwice__ast [stationsTwice__ast, stationsTwice]
    steps [(fun (position : Int) => (((let reading : Option Reading := elementAt readings position; (match reading with | none => 0 | some reading => reading.station)) : Int) : Int)), (fun (position : Int) => (((let reading : Option Reading := elementAt readings (position + 1); (match reading with | none => 1 | some reading => reading.value)) : Int) : Int)), (fun (station : Int) => (station > 0 : Bool))]

theorem stationsTwice__correct (readings : List Reading) (positions : List Int) :
    Returns table "stationsTwice" [encode readings, encode positions] (encode (stationsTwice readings positions)) :=
  limit_ok.mp (stationsTwice__limit readings positions)

theorem readingsOrNone__limit (reading : Reading) (other : Option Int) :
    limit table "readingsOrNone" [encode reading, encode other] = .ok (encode (readingsOrNone reading other)) := by
  cases other <;> translation_call readingsOrNone__ast [readingsOrNone__ast, readingsOrNone]

theorem readingsOrNone__correct (reading : Reading) (other : Option Int) :
    Returns table "readingsOrNone" [encode reading, encode other] (encode (readingsOrNone reading other)) :=
  limit_ok.mp (readingsOrNone__limit reading other)

theorem spreadNullable__limit (x : Int) (ys : List (Option Int)) :
    limit table "spreadNullable" [encode x, encode ys] = .ok (encode (spreadNullable x ys)) := by
  translation_call spreadNullable__ast [spreadNullable__ast, spreadNullable]

theorem spreadNullable__correct (x : Int) (ys : List (Option Int)) :
    Returns table "spreadNullable" [encode x, encode ys] (encode (spreadNullable x ys)) :=
  limit_ok.mp (spreadNullable__limit x ys)

theorem spreadBoth__limit (x : Int) (ys : List (Option Int)) :
    limit table "spreadBoth" [encode x, encode ys] = .ok (encode (spreadBoth x ys)) := by
  translation_call spreadBoth__ast [spreadBoth__ast, spreadBoth]

theorem spreadBoth__correct (x : Int) (ys : List (Option Int)) :
    Returns table "spreadBoth" [encode x, encode ys] (encode (spreadBoth x ys)) :=
  limit_ok.mp (spreadBoth__limit x ys)

theorem nestedEmpty__limit (xs : List Int) :
    limit table "nestedEmpty" [encode xs] = .ok (encode (nestedEmpty xs)) := by
  translation_call nestedEmpty__ast [nestedEmpty__ast, nestedEmpty]

theorem nestedEmpty__correct (xs : List Int) :
    Returns table "nestedEmpty" [encode xs] (encode (nestedEmpty xs)) :=
  limit_ok.mp (nestedEmpty__limit xs)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem constRead__limit (n : Int) (sum : Int) (rate : Int) :
    limit table "constRead" [encode n, encode sum, encode rate] = .ok (encode (constRead n sum rate)) := by
  fun_induction constRead n sum rate <;> (try simp +zetaDelta only at *) <;>
    translation_call constRead__ast [constRead__ast]

theorem constRead__correct (n : Int) (sum : Int) (rate : Int) :
    Returns table "constRead" [encode n, encode sum, encode rate] (encode (constRead n sum rate)) :=
  limit_ok.mp (constRead__limit n sum rate)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem coalesceRead__limit (n : Int) (sum : Int) (cap : Option Int) :
    limit table "coalesceRead" [encode n, encode sum, encode cap] = .ok (encode (coalesceRead n sum cap)) := by
  fun_induction coalesceRead n sum cap <;> (try simp +zetaDelta only at *) <;>
    (try cases cap) <;> translation_call coalesceRead__ast [coalesceRead__ast]

theorem coalesceRead__correct (n : Int) (sum : Int) (cap : Option Int) :
    Returns table "coalesceRead" [encode n, encode sum, encode cap] (encode (coalesceRead n sum cap)) :=
  limit_ok.mp (coalesceRead__limit n sum cap)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem nullTest__limit (n : Int) (sum : Int) (cap : Option Int) :
    limit table "nullTest" [encode n, encode sum, encode cap] = .ok (encode (nullTest n sum cap)) := by
  fun_induction nullTest n sum cap <;> (try simp +zetaDelta only at *) <;>
    (try cases cap) <;> translation_call nullTest__ast [nullTest__ast]

theorem nullTest__correct (n : Int) (sum : Int) (cap : Option Int) :
    Returns table "nullTest" [encode n, encode sum, encode cap] (encode (nullTest n sum cap)) :=
  limit_ok.mp (nullTest__limit n sum cap)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem nullInArgument__limit (n : Int) (sum : Int) (cap : Option Int) :
    limit table "nullInArgument" [encode n, encode sum, encode cap] = .ok (encode (nullInArgument n sum cap)) := by
  fun_induction nullInArgument n sum cap <;> (try simp +zetaDelta only at *) <;>
    (try cases cap) <;> translation_call nullInArgument__ast [nullInArgument__ast]

theorem nullInArgument__correct (n : Int) (sum : Int) (cap : Option Int) :
    Returns table "nullInArgument" [encode n, encode sum, encode cap] (encode (nullInArgument n sum cap)) :=
  limit_ok.mp (nullInArgument__limit n sum cap)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem firstNull__limit (cap : Option Int) (n : Int) (sum : Int) :
    limit table "firstNull" [encode cap, encode n, encode sum] = .ok (encode (firstNull cap n sum)) := by
  fun_induction firstNull cap n sum <;> (try simp +zetaDelta only at *) <;>
    (try cases cap) <;> translation_call firstNull__ast [firstNull__ast]

theorem firstNull__correct (cap : Option Int) (n : Int) (sum : Int) :
    Returns table "firstNull" [encode cap, encode n, encode sum] (encode (firstNull cap n sum)) :=
  limit_ok.mp (firstNull__limit cap n sum)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem switchKept__limit (n : Int) (sum : Int) (mode : Mode) :
    limit table "switchKept" [encode n, encode sum, encode mode] = .ok (encode (switchKept n sum mode)) := by
  fun_induction switchKept n sum mode <;> (try simp +zetaDelta only at *) <;>
    (try cases mode) <;> translation_call switchKept__ast [switchKept__ast]

theorem switchKept__correct (n : Int) (sum : Int) (mode : Mode) :
    Returns table "switchKept" [encode n, encode sum, encode mode] (encode (switchKept n sum mode)) :=
  limit_ok.mp (switchKept__limit n sum mode)

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem paramT__within (t__0 : Table) (ht : table.Extends t__0) (tv : Value)
    (t : Int → Int) (ht__0 : ∀ x : Int, applyValue (limit t__0) tv [encode x] = .ok (encode (t x))) :
    limit t__0 "paramT" [tv] = .ok (encode (paramT t)) := by
  apply limit_call paramT__ast (ht _ _ rfl) rfl
  translation_equiv [paramT__ast, paramT]

theorem paramT__limit (tv : Value) (t : Int → Int)
    (ht__0 : ∀ x : Int, applyValue (limit table) tv [encode x] = .ok (encode (t x))) :
    limit table "paramT" [tv] = .ok (encode (paramT t)) :=
  paramT__within table (fun _ _ h => h) tv t ht__0

theorem paramT__correct (tv : Value) (t : Int → Int)
    (ht__0 : ∀ x : Int, Applies table tv [encode x] (encode (t x))) :
    Returns table "paramT" [tv] (encode (paramT t)) :=
  limit_ok.mp (paramT__limit tv t fun x => limit_apply.mpr (ht__0 x))

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem both__within (t : Table) (ht : table.Extends t) (hv : Value) (vv : Value)
    (h : Int → Int) (v : Int → Int) (hh : ∀ x : Int, applyValue (limit t) hv [encode x] = .ok (encode (h x))) (hv__0 : ∀ x : Int, applyValue (limit t) vv [encode x] = .ok (encode (v x))) :
    limit t "both" [hv, vv] = .ok (encode (both h v)) := by
  apply limit_call both__ast (ht _ _ rfl) rfl
  translation_equiv [both__ast, both]

theorem both__limit (hv : Value) (vv : Value) (h : Int → Int) (v : Int → Int)
    (hh : ∀ x : Int, applyValue (limit table) hv [encode x] = .ok (encode (h x))) (hv__0 : ∀ x : Int, applyValue (limit table) vv [encode x] = .ok (encode (v x))) :
    limit table "both" [hv, vv] = .ok (encode (both h v)) :=
  both__within table (fun _ _ h => h) hv vv h v hh hv__0

theorem both__correct (hv : Value) (h : Int → Int)
    (hh : ∀ x : Int, Applies table hv [encode x] (encode (h x))) (vv : Value) (v : Int → Int)
    (hv__0 : ∀ x : Int, Applies table vv [encode x] (encode (v x))) :
    Returns table "both" [hv, vv] (encode (both h v)) :=
  limit_ok.mp (both__limit hv vv h v (fun x => limit_apply.mpr (hh x)) fun x => limit_apply.mpr (hv__0 x))

theorem callsBoth__lambda1__limit (n : Int) (x : Int) :
    limit table "callsBoth__lambda1" [encode n, encode x] = .ok (encode (callsBoth__lambda1 n x)) := by
  translation_call callsBoth__lambda1__ast [callsBoth__lambda1__ast, callsBoth__lambda1]

theorem callsBoth__lambda1__correct (n : Int) (x : Int) :
    Returns table "callsBoth__lambda1" [encode n, encode x] (encode (callsBoth__lambda1 n x)) :=
  limit_ok.mp (callsBoth__lambda1__limit n x)

theorem callsBoth__lambda2__limit (x : Int) :
    limit table "callsBoth__lambda2" [encode x] = .ok (encode (callsBoth__lambda2 x)) := by
  translation_call callsBoth__lambda2__ast [callsBoth__lambda2__ast, callsBoth__lambda2]

theorem callsBoth__lambda2__correct (x : Int) :
    Returns table "callsBoth__lambda2" [encode x] (encode (callsBoth__lambda2 x)) :=
  limit_ok.mp (callsBoth__lambda2__limit x)

theorem callsBoth__limit (n : Int) :
    limit table "callsBoth" [encode n] = .ok (encode (callsBoth n)) := by
  translation_call callsBoth__ast [callsBoth__ast, callsBoth, callsBoth__lambda1__limit, callsBoth__lambda2__limit]
    calls [both__within table (fun _ _ h => h) _ _ (fun x => x + n) (fun x => x * 2)]

theorem callsBoth__correct (n : Int) :
    Returns table "callsBoth" [encode n] (encode (callsBoth n)) :=
  limit_ok.mp (callsBoth__limit n)

end Acceptance.ClosedLimits
