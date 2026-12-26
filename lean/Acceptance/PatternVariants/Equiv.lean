-- Generated from Acceptance/PatternVariants.ast.json by `lake exe translate`. Do not edit.
import Acceptance.PatternVariants

namespace Acceptance.PatternVariants

open Semantics

theorem weightOf__limit (box : Box) :
    limit table "weightOf" [encode box] = .ok (encode (weightOf box)) := by
  cases box <;> translation_call weightOf__ast [weightOf__ast, weightOf]

theorem weightOf__correct (box : Box) :
    Returns table "weightOf" [encode box] (encode (weightOf box)) :=
  limit_ok.mp (weightOf__limit box)

theorem orZero__limit (amount : Option Int) :
    limit table "orZero" [encode amount] = .ok (encode (orZero amount)) := by
  cases amount <;> translation_call orZero__ast [orZero__ast, orZero]

theorem orZero__correct (amount : Option Int) :
    Returns table "orZero" [encode amount] (encode (orZero amount)) :=
  limit_ok.mp (orZero__limit amount)

theorem nullablePassedWhole__limit (amount : Option Int) (extra : Int) :
    limit table "nullablePassedWhole" [encode amount, encode extra] = .ok (encode (nullablePassedWhole amount extra)) := by
  translation_call nullablePassedWhole__ast [nullablePassedWhole__ast, nullablePassedWhole, orZero__limit]

theorem nullablePassedWhole__correct (amount : Option Int) (extra : Int) :
    Returns table "nullablePassedWhole" [encode amount, encode extra] (encode (nullablePassedWhole amount extra)) :=
  limit_ok.mp (nullablePassedWhole__limit amount extra)

theorem nullablePassedAndTested__limit (amount : Option Int) :
    limit table "nullablePassedAndTested" [encode amount] = .ok (encode (nullablePassedAndTested amount)) := by
  translation_call nullablePassedAndTested__ast [nullablePassedAndTested__ast, nullablePassedAndTested, orZero__limit]

theorem nullablePassedAndTested__correct (amount : Option Int) :
    Returns table "nullablePassedAndTested" [encode amount] (encode (nullablePassedAndTested amount)) :=
  limit_ok.mp (nullablePassedAndTested__limit amount)

theorem checked__limit (amount : Int) :
    limit table "checked" [encode amount] = .ok (encode (checked amount)) := by
  translation_call checked__ast [checked__ast, checked]

theorem checked__correct (amount : Int) :
    Returns table "checked" [encode amount] (encode (checked amount)) :=
  limit_ok.mp (checked__limit amount)

theorem valueOf__limit (result : Except Fault Int) :
    limit table "valueOf" [encode result] = .ok (encode (valueOf result)) := by
  cases result <;> translation_call valueOf__ast [valueOf__ast, valueOf]

theorem valueOf__correct (result : Except Fault Int) :
    Returns table "valueOf" [encode result] (encode (valueOf result)) :=
  limit_ok.mp (valueOf__limit result)

theorem resultPassedWhole__limit (result : Except Fault Int) (extra : Int) :
    limit table "resultPassedWhole" [encode result, encode extra] = .ok (encode (resultPassedWhole result extra)) := by
  translation_call resultPassedWhole__ast [resultPassedWhole__ast, resultPassedWhole, valueOf__limit]

theorem resultPassedWhole__correct (result : Except Fault Int) (extra : Int) :
    Returns table "resultPassedWhole" [encode result, encode extra] (encode (resultPassedWhole result extra)) :=
  limit_ok.mp (resultPassedWhole__limit result extra)

theorem resultComputed__limit (amount : Int) :
    limit table "resultComputed" [encode amount] = .ok (encode (resultComputed amount)) := by
  translation_call resultComputed__ast [resultComputed__ast, resultComputed, checked__limit]

theorem resultComputed__correct (amount : Int) :
    Returns table "resultComputed" [encode amount] (encode (resultComputed amount)) :=
  limit_ok.mp (resultComputed__limit amount)

theorem faultOfComputed__limit (amount : Int) :
    limit table "faultOfComputed" [encode amount] = .ok (encode (faultOfComputed amount)) := by
  translation_call faultOfComputed__ast [faultOfComputed__ast, faultOfComputed, checked__limit]

theorem faultOfComputed__correct (amount : Int) :
    Returns table "faultOfComputed" [encode amount] (encode (faultOfComputed amount)) :=
  limit_ok.mp (faultOfComputed__limit amount)

theorem boxFor__limit (order : Order) (most : Int) :
    limit table "boxFor" [encode order, encode most] = .ok (encode (boxFor order most)) := by
  translation_call boxFor__ast [boxFor__ast, boxFor]

theorem boxFor__correct (order : Order) (most : Int) :
    Returns table "boxFor" [encode order, encode most] (encode (boxFor order most)) :=
  limit_ok.mp (boxFor__limit order most)

theorem switchOnComputed__limit (order : Order) (most : Int) :
    limit table "switchOnComputed" [encode order, encode most] = .ok (encode (switchOnComputed order most)) := by
  translation_call switchOnComputed__ast [switchOnComputed__ast, switchOnComputed, boxFor__limit]

theorem switchOnComputed__correct (order : Order) (most : Int) :
    Returns table "switchOnComputed" [encode order, encode most] (encode (switchOnComputed order most)) :=
  limit_ok.mp (switchOnComputed__limit order most)

theorem nestedSwitch__limit (order : Order) (most : Int) :
    limit table "nestedSwitch" [encode order, encode most] = .ok (encode (nestedSwitch order most)) := by
  translation_call nestedSwitch__ast [nestedSwitch__ast, nestedSwitch]

theorem nestedSwitch__correct (order : Order) (most : Int) :
    Returns table "nestedSwitch" [encode order, encode most] (encode (nestedSwitch order most)) :=
  limit_ok.mp (nestedSwitch__limit order most)

theorem spareRoute__limit (order : Order) (most : Int) :
    limit table "spareRoute" [encode order, encode most] = .ok (encode (spareRoute order most)) := by
  translation_call spareRoute__ast [spareRoute__ast, spareRoute]

theorem spareRoute__correct (order : Order) (most : Int) :
    Returns table "spareRoute" [encode order, encode most] (encode (spareRoute order most)) :=
  limit_ok.mp (spareRoute__limit order most)

theorem fieldPassedAndSwitched__limit (order : Order) :
    limit table "fieldPassedAndSwitched" [encode order] = .ok (encode (fieldPassedAndSwitched order)) := by
  translation_call fieldPassedAndSwitched__ast [fieldPassedAndSwitched__ast, fieldPassedAndSwitched, weightOf__limit]

theorem fieldPassedAndSwitched__correct (order : Order) :
    Returns table "fieldPassedAndSwitched" [encode order] (encode (fieldPassedAndSwitched order)) :=
  limit_ok.mp (fieldPassedAndSwitched__limit order)

theorem keepsUnion__limit (box : Box) (count : Int) :
    limit table "keepsUnion" [encode box, encode count] = .ok (encode (keepsUnion box count)) := by
  translation_call keepsUnion__ast [keepsUnion__ast, keepsUnion, weightOf__limit]

theorem keepsUnion__correct (box : Box) (count : Int) :
    Returns table "keepsUnion" [encode box, encode count] (encode (keepsUnion box count)) :=
  limit_ok.mp (keepsUnion__limit box count)

theorem returnsUnion__limit (box : Box) (other : Box) :
    limit table "returnsUnion" [encode box, encode other] = .ok (encode (returnsUnion box other)) := by
  translation_call returnsUnion__ast [returnsUnion__ast, returnsUnion, weightOf__limit]

theorem returnsUnion__correct (box : Box) (other : Box) :
    Returns table "returnsUnion" [encode box, encode other] (encode (returnsUnion box other)) :=
  limit_ok.mp (returnsUnion__limit box other)

theorem sumOver__limit (orders : List Order) (box : Box) :
    limit table "sumOver" [encode orders, encode box] = .ok (encode (sumOver orders box)) := by
  translation_call sumOver__ast [sumOver__ast, sumOver, weightOf__limit]

theorem sumOver__correct (orders : List Order) (box : Box) :
    Returns table "sumOver" [encode orders, encode box] (encode (sumOver orders box)) :=
  limit_ok.mp (sumOver__limit orders box)

theorem anyBoxed__limit (orders : List Order) (box : Box) (most : Int) :
    limit table "anyBoxed" [encode orders, encode box, encode most] = .ok (encode (anyBoxed orders box most)) := by
  translation_call anyBoxed__ast [anyBoxed__ast, anyBoxed, switchOnComputed__limit, weightOf__limit]

theorem anyBoxed__correct (orders : List Order) (box : Box) (most : Int) :
    Returns table "anyBoxed" [encode orders, encode box, encode most] (encode (anyBoxed orders box most)) :=
  limit_ok.mp (anyBoxed__limit orders box most)

theorem countWeights__limit (orders : List Order) (box : Box) :
    limit table "countWeights" [encode orders, encode box] = .ok (encode (countWeights orders box)) := by
  induction orders <;> translation_call countWeights__ast [countWeights__ast, countWeights, weightOf__limit]

theorem countWeights__correct (orders : List Order) (box : Box) :
    Returns table "countWeights" [encode orders, encode box] (encode (countWeights orders box)) :=
  limit_ok.mp (countWeights__limit orders box)

theorem firstTwo__limit (orders : List Order) :
    limit table "firstTwo" [encode orders] = .ok (encode (firstTwo orders)) := by
  translation_call firstTwo__ast [firstTwo__ast, firstTwo]

theorem firstTwo__correct (orders : List Order) :
    Returns table "firstTwo" [encode orders] (encode (firstTwo orders)) :=
  limit_ok.mp (firstTwo__limit orders)

theorem routeAt__limit (orders : List Order) (i : Int) :
    limit table "routeAt" [encode orders, encode i] = .ok (encode (routeAt orders i)) := by
  translation_call routeAt__ast [routeAt__ast, routeAt]

theorem routeAt__correct (orders : List Order) (i : Int) :
    Returns table "routeAt" [encode orders, encode i] (encode (routeAt orders i)) :=
  limit_ok.mp (routeAt__limit orders i)

theorem sameLength__limit (orders : List Order) :
    limit table "sameLength" [encode orders] = .ok (encode (sameLength orders)) := by
  translation_call sameLength__ast [sameLength__ast, sameLength, ← sameLength__loop1.encode__mk]

theorem sameLength__correct (orders : List Order) :
    Returns table "sameLength" [encode orders] (encode (sameLength orders)) :=
  limit_ok.mp (sameLength__limit orders)

theorem onlyRanks__limit (orders : List Order) :
    limit table "onlyRanks" [encode orders] = .ok (encode (onlyRanks orders)) := by
  translation_call onlyRanks__ast [onlyRanks__ast, onlyRanks]

theorem onlyRanks__correct (orders : List Order) :
    Returns table "onlyRanks" [encode orders] (encode (onlyRanks orders)) :=
  limit_ok.mp (onlyRanks__limit orders)

theorem countRanks__limit (orders : List Order) :
    limit table "countRanks" [encode orders] = .ok (encode (countRanks orders)) := by
  translation_call countRanks__ast [countRanks__ast, countRanks]

theorem countRanks__correct (orders : List Order) :
    Returns table "countRanks" [encode orders] (encode (countRanks orders)) :=
  limit_ok.mp (countRanks__limit orders)

theorem allWeights__limit (orders : List Order) :
    limit table "allWeights" [encode orders] = .ok (encode (allWeights orders)) := by
  translation_call allWeights__ast [allWeights__ast, allWeights, routeAt__limit]

theorem allWeights__correct (orders : List Order) :
    Returns table "allWeights" [encode orders] (encode (allWeights orders)) :=
  limit_ok.mp (allWeights__limit orders)

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem scaledSum__within (t : Table) (ht : table.Extends t) {T : Type} [Encode T] (items : List T) (amountv : Value) (scale : Int)
    (amount : T → Int) (hamount : ∀ x : T, applyValue (limit t) amountv [encode x] = .ok (encode (amount x))) :
    limit t "scaledSum" [encode items, amountv, encode scale] = .ok (encode (scaledSum items amount scale)) := by
  apply limit_call scaledSum__ast (ht _ _ rfl) rfl
  translation_equiv [scaledSum__ast, scaledSum]

theorem scaledSum__limit {T : Type} [Encode T] (items : List T) (amountv : Value) (scale : Int) (amount : T → Int)
    (hamount : ∀ x : T, applyValue (limit table) amountv [encode x] = .ok (encode (amount x))) :
    limit table "scaledSum" [encode items, amountv, encode scale] = .ok (encode (scaledSum items amount scale)) :=
  scaledSum__within table (fun _ _ h => h) items amountv scale amount hamount

theorem scaledSum__correct {T : Type} [Encode T] (items : List T) (amountv : Value) (amount : T → Int)
    (hamount : ∀ x : T, Applies table amountv [encode x] (encode (amount x))) (scale : Int) :
    Returns table "scaledSum" [encode items, amountv, encode scale] (encode (scaledSum items amount scale)) :=
  limit_ok.mp (scaledSum__limit items amountv scale amount fun x => limit_apply.mpr (hamount x))

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem sumWhere__within (t : Table) (ht : table.Extends t) {T : Type} [Encode T] (isKeptv : Value) (items : List T) (amountv : Value)
    (isKept : T → Bool) (amount : T → Int) (hisKept : ∀ x : T, applyValue (limit t) isKeptv [encode x] = .ok (encode (isKept x))) (hamount : ∀ x : T, applyValue (limit t) amountv [encode x] = .ok (encode (amount x))) :
    limit t "sumWhere" [isKeptv, encode items, amountv] = .ok (encode (sumWhere isKept items amount)) := by
  apply limit_call sumWhere__ast (ht _ _ rfl) rfl
  translation_equiv [sumWhere__ast, sumWhere]

theorem sumWhere__limit {T : Type} [Encode T] (isKeptv : Value) (items : List T) (amountv : Value) (isKept : T → Bool) (amount : T → Int)
    (hisKept : ∀ x : T, applyValue (limit table) isKeptv [encode x] = .ok (encode (isKept x))) (hamount : ∀ x : T, applyValue (limit table) amountv [encode x] = .ok (encode (amount x))) :
    limit table "sumWhere" [isKeptv, encode items, amountv] = .ok (encode (sumWhere isKept items amount)) :=
  sumWhere__within table (fun _ _ h => h) isKeptv items amountv isKept amount hisKept hamount

theorem sumWhere__correct {T : Type} [Encode T] (isKeptv : Value) (isKept : T → Bool)
    (hisKept : ∀ x : T, Applies table isKeptv [encode x] (encode (isKept x))) (items : List T) (amountv : Value) (amount : T → Int)
    (hamount : ∀ x : T, Applies table amountv [encode x] (encode (amount x))) :
    Returns table "sumWhere" [isKeptv, encode items, amountv] (encode (sumWhere isKept items amount)) :=
  limit_ok.mp (sumWhere__limit isKeptv items amountv isKept amount (fun x => limit_apply.mpr (hisKept x)) fun x => limit_apply.mpr (hamount x))

theorem scaledRanks__lambda1__limit (order : Order) :
    limit table "scaledRanks__lambda1" [encode order] = .ok (encode (scaledRanks__lambda1 order)) := by
  translation_call scaledRanks__lambda1__ast [scaledRanks__lambda1__ast, scaledRanks__lambda1]

theorem scaledRanks__lambda1__correct (order : Order) :
    Returns table "scaledRanks__lambda1" [encode order] (encode (scaledRanks__lambda1 order)) :=
  limit_ok.mp (scaledRanks__lambda1__limit order)

theorem scaledRanks__limit (orders : List Order) (scale : Int) :
    limit table "scaledRanks" [encode orders, encode scale] = .ok (encode (scaledRanks orders scale)) := by
  translation_call scaledRanks__ast [scaledRanks__ast, scaledRanks, scaledRanks__lambda1__limit]
    calls [scaledSum__within table (fun _ _ h => h) _ _ _ (fun order => order.rank)]

theorem scaledRanks__correct (orders : List Order) (scale : Int) :
    Returns table "scaledRanks" [encode orders, encode scale] (encode (scaledRanks orders scale)) :=
  limit_ok.mp (scaledRanks__limit orders scale)

theorem bestAndCount__limit (orders : List Order) :
    limit table "bestAndCount" [encode orders] = .ok (encode (bestAndCount orders)) := by
  translation_call bestAndCount__ast [bestAndCount__ast, bestAndCount, ← bestAndCount__loop1.encode__mk]
    steps [(fun (loop1__state : bestAndCount__loop1) (order : Order) => (((let best : Option Int := (let best : Option Int := loop1__state.best__loop1; (match best with | none => some order.rank | some best => (if order.rank > best then some order.rank else some best))); { best__loop1 := best, count__loop1 := loop1__state.count__loop1 + 1 }) : bestAndCount__loop1) : bestAndCount__loop1))]

theorem bestAndCount__correct (orders : List Order) :
    Returns table "bestAndCount" [encode orders] (encode (bestAndCount orders)) :=
  limit_ok.mp (bestAndCount__limit orders)

theorem emptyThenEmpty__limit (orders : List Order) :
    limit table "emptyThenEmpty" [encode orders] = .ok (encode (emptyThenEmpty orders)) := by
  translation_call emptyThenEmpty__ast [emptyThenEmpty__ast, emptyThenEmpty]

theorem emptyThenEmpty__correct (orders : List Order) :
    Returns table "emptyThenEmpty" [encode orders] (encode (emptyThenEmpty orders)) :=
  limit_ok.mp (emptyThenEmpty__limit orders)

end Acceptance.PatternVariants
