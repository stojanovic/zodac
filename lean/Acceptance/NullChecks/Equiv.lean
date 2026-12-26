-- Generated from Acceptance/NullChecks.ast.json by `lake exe translate`. Do not edit.
import Acceptance.NullChecks

namespace Acceptance.NullChecks

open Semantics

theorem toCents__limit (n : Int) :
    limit table "toCents" [encode n] = .ok (encode (toCents n)) := by
  translation_call toCents__ast [toCents__ast, toCents]

theorem toCents__correct (n : Int) :
    Returns table "toCents" [encode n] (encode (toCents n)) :=
  limit_ok.mp (toCents__limit n)

theorem fixedOf__limit (fees : Fees) :
    limit table "fixedOf" [encode fees] = .ok (encode (fixedOf fees)) := by
  translation_call fixedOf__ast [fixedOf__ast, fixedOf]

theorem fixedOf__correct (fees : Fees) :
    Returns table "fixedOf" [encode fees] (encode (fixedOf fees)) :=
  limit_ok.mp (fixedOf__limit fees)

theorem extraOf__limit (fees : Fees) :
    limit table "extraOf" [encode fees] = .ok (encode (extraOf fees)) := by
  translation_call extraOf__ast [extraOf__ast, extraOf]

theorem extraOf__correct (fees : Fees) :
    Returns table "extraOf" [encode fees] (encode (extraOf fees)) :=
  limit_ok.mp (extraOf__limit fees)

theorem daysOf__limit (rule : Rule) :
    limit table "daysOf" [encode rule] = .ok (encode (daysOf rule)) := by
  cases rule <;> translation_call daysOf__ast [daysOf__ast, daysOf]

theorem daysOf__correct (rule : Rule) :
    Returns table "daysOf" [encode rule] (encode (daysOf rule)) :=
  limit_ok.mp (daysOf__limit rule)

theorem worth__limit (cents : Cents) :
    limit table "worth" [encode cents.val] = .ok (encode (worth cents)) := by
  translation_call worth__ast [worth__ast, worth]

theorem worth__correct (cents : Cents) :
    Returns table "worth" [encode cents] (encode (worth cents)) :=
  limit_ok.mp (worth__limit cents)

theorem worthOr__limit (cents : Option Cents) (other : Int) :
    limit table "worthOr" [encode cents, encode other] = .ok (encode (worthOr cents other)) := by
  cases cents <;> translation_call worthOr__ast [worthOr__ast, worthOr]

theorem worthOr__correct (cents : Option Cents) (other : Int) :
    Returns table "worthOr" [encode cents, encode other] (encode (worthOr cents other)) :=
  limit_ok.mp (worthOr__limit cents other)

theorem either__limit (first : Int) (second : Int) (isFirst : Bool) :
    limit table "either" [encode first, encode second, .bool isFirst] = .ok (encode (either first second isFirst)) := by
  translation_call either__ast [either__ast, either]

theorem either__correct (first : Int) (second : Int) (isFirst : Bool) :
    Returns table "either" [encode first, encode second, encode isFirst] (encode (either first second isFirst)) :=
  limit_ok.mp (either__limit first second isFirst)

theorem firstOf__limit {T : Type} [Encode T] (first : T) (second : T) (n : Int) :
    limit table "firstOf" [encode first, encode second, encode n] = .ok (encode (firstOf first second n)) := by
  translation_call firstOf__ast [firstOf__ast, firstOf]

theorem firstOf__correct {T : Type} [Encode T] (first : T) (second : T) (n : Int) :
    Returns table "firstOf" [encode first, encode second, encode n] (encode (firstOf first second n)) :=
  limit_ok.mp (firstOf__limit first second n)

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

theorem soonerOrFirst__limit (first : Option Wait) (next : Wait) :
    limit table "soonerOrFirst" [encode first, encode next] = .ok (encode (soonerOrFirst first next)) := by
  cases first <;> translation_call soonerOrFirst__ast [soonerOrFirst__ast, soonerOrFirst]

theorem soonerOrFirst__correct (first : Option Wait) (next : Wait) :
    Returns table "soonerOrFirst" [encode first, encode next] (encode (soonerOrFirst first next)) :=
  limit_ok.mp (soonerOrFirst__limit first next)

theorem earliest__limit (a : Option Int) (b : Option Int) :
    limit table "earliest" [encode a, encode b] = .ok (encode (earliest a b)) := by
  cases a <;> cases b <;> translation_call earliest__ast [earliest__ast, earliest]

theorem earliest__correct (a : Option Int) (b : Option Int) :
    Returns table "earliest" [encode a, encode b] (encode (earliest a b)) :=
  limit_ok.mp (earliest__limit a b)

theorem resultUsed__limit (order : Order) :
    limit table "resultUsed" [encode order] = .ok (encode (resultUsed order)) := by
  translation_call resultUsed__ast [resultUsed__ast, resultUsed, fixedOf__limit]

theorem resultUsed__correct (order : Order) :
    Returns table "resultUsed" [encode order] (encode (resultUsed order)) :=
  limit_ok.mp (resultUsed__limit order)

theorem resultInConst__limit (order : Order) :
    limit table "resultInConst" [encode order] = .ok (encode (resultInConst order)) := by
  translation_call resultInConst__ast [resultInConst__ast, resultInConst, fixedOf__limit]

theorem resultInConst__correct (order : Order) :
    Returns table "resultInConst" [encode order] (encode (resultInConst order)) :=
  limit_ok.mp (resultInConst__limit order)

theorem resultNullable__limit (order : Order) :
    limit table "resultNullable" [encode order] = .ok (encode (resultNullable order)) := by
  translation_call resultNullable__ast [resultNullable__ast, resultNullable, extraOf__limit, fixedOf__limit, either__limit]

theorem resultNullable__correct (order : Order) :
    Returns table "resultNullable" [encode order] (encode (resultNullable order)) :=
  limit_ok.mp (resultNullable__limit order)

theorem ofParameter__limit (fees : Option Fees) :
    limit table "ofParameter" [encode fees] = .ok (encode (ofParameter fees)) := by
  translation_call ofParameter__ast [ofParameter__ast, ofParameter, fixedOf__limit]

theorem ofParameter__correct (fees : Option Fees) :
    Returns table "ofParameter" [encode fees] (encode (ofParameter fees)) :=
  limit_ok.mp (ofParameter__limit fees)

theorem ofNumber__limit (order : Order) :
    limit table "ofNumber" [encode order] = .ok (encode (ofNumber order)) := by
  translation_call ofNumber__ast [ofNumber__ast, ofNumber, either__limit]

theorem ofNumber__correct (order : Order) :
    Returns table "ofNumber" [encode order] (encode (ofNumber order)) :=
  limit_ok.mp (ofNumber__limit order)

theorem ofChecked__limit (order : Order) :
    limit table "ofChecked" [encode order] = .ok (encode (ofChecked order)) := by
  translation_call ofChecked__ast [ofChecked__ast, ofChecked, worthOr__limit, worth__limit]

theorem ofChecked__correct (order : Order) :
    Returns table "ofChecked" [encode order] (encode (ofChecked order)) :=
  limit_ok.mp (ofChecked__limit order)

theorem twoChecks__limit (order : Order) :
    limit table "twoChecks" [encode order] = .ok (encode (twoChecks order)) := by
  translation_call twoChecks__ast [twoChecks__ast, twoChecks, fixedOf__limit, daysOf__limit]

theorem twoChecks__correct (order : Order) :
    Returns table "twoChecks" [encode order] (encode (twoChecks order)) :=
  limit_ok.mp (twoChecks__limit order)

theorem inLoop__limit (orders : List Order) :
    limit table "inLoop" [encode orders] = .ok (encode (inLoop orders)) := by
  translation_call inLoop__ast [inLoop__ast, inLoop, twoChecks__limit, soonerOrFirst__limit]

theorem inLoop__correct (orders : List Order) :
    Returns table "inLoop" [encode orders] (encode (inLoop orders)) :=
  limit_ok.mp (inLoop__limit orders)

theorem inFilter__limit (orders : List Order) :
    limit table "inFilter" [encode orders] = .ok (encode (inFilter orders)) := by
  translation_call inFilter__ast [inFilter__ast, inFilter, either__limit]
    steps [(fun (order : Order) => ((let gift : Option Bool := order.gift; (match gift with | none => false | some gift => gift && ((either order.placed 1 gift) > 3))) : Bool))]

theorem inFilter__correct (orders : List Order) :
    Returns table "inFilter" [encode orders] (encode (inFilter orders)) :=
  limit_ok.mp (inFilter__limit orders)

theorem toGeneric__limit (order : Order) :
    limit table "toGeneric" [encode order] = .ok (encode (toGeneric order)) := by
  cases h__fees : order.fees with
  | none =>
    translation_call toGeneric__ast [toGeneric__ast, toGeneric]
  | some fees =>
    translation_call toGeneric__ast [toGeneric__ast, toGeneric, firstOf__limit]

theorem toGeneric__correct (order : Order) :
    Returns table "toGeneric" [encode order] (encode (toGeneric order)) :=
  limit_ok.mp (toGeneric__limit order)

theorem toFunction__lambda1__limit (amount : Int) :
    limit table "toFunction__lambda1" [encode amount] = .ok (encode (toFunction__lambda1 amount)) := by
  translation_call toFunction__lambda1__ast [toFunction__lambda1__ast, toFunction__lambda1]

theorem toFunction__lambda1__correct (amount : Int) :
    Returns table "toFunction__lambda1" [encode amount] (encode (toFunction__lambda1 amount)) :=
  limit_ok.mp (toFunction__lambda1__limit amount)

theorem toFunction__limit (order : Order) :
    limit table "toFunction" [encode order] = .ok (encode (toFunction order)) := by
  cases h__amounts : order.amounts with
  | none =>
    translation_call toFunction__ast [toFunction__ast, toFunction]
  | some amounts =>
    translation_call toFunction__ast [toFunction__ast, toFunction, toFunction__lambda1__limit]
      calls [sumOf__within table (fun _ _ h => h) _ _ (fun amount => amount * 2)]

theorem toFunction__correct (order : Order) :
    Returns table "toFunction" [encode order] (encode (toFunction order)) :=
  limit_ok.mp (toFunction__limit order)

theorem closedOver__lambda1__limit (bonus : Int) (wait : Wait) :
    limit table "closedOver__lambda1" [encode bonus, encode wait] = .ok (encode (closedOver__lambda1 bonus wait)) := by
  translation_call closedOver__lambda1__ast [closedOver__lambda1__ast, closedOver__lambda1]

theorem closedOver__lambda1__correct (bonus : Int) (wait : Wait) :
    Returns table "closedOver__lambda1" [encode bonus, encode wait] (encode (closedOver__lambda1 bonus wait)) :=
  limit_ok.mp (closedOver__lambda1__limit bonus wait)

theorem closedOver__limit (order : Order) (waits : List Wait) :
    limit table "closedOver" [encode order, encode waits] = .ok (encode (closedOver order waits)) := by
  cases h__bonus : order.bonus with
  | none =>
    translation_call closedOver__ast [closedOver__ast, closedOver]
  | some bonus =>
    translation_call closedOver__ast [closedOver__ast, closedOver, closedOver__lambda1__limit]
      calls [sumOf__within table (fun _ _ h => h) _ _ (fun wait => wait.waitsUntil * bonus)]

theorem closedOver__correct (order : Order) (waits : List Wait) :
    Returns table "closedOver" [encode order, encode waits] (encode (closedOver order waits)) :=
  limit_ok.mp (closedOver__limit order waits)

theorem plainPassed__limit (next : Wait) (first : Wait) :
    limit table "plainPassed" [encode next, encode first] = .ok (encode (plainPassed next first)) := by
  translation_call plainPassed__ast [plainPassed__ast, plainPassed, soonerOrFirst__limit]

theorem plainPassed__correct (next : Wait) (first : Wait) :
    Returns table "plainPassed" [encode next, encode first] (encode (plainPassed next first)) :=
  limit_ok.mp (plainPassed__limit next first)

theorem plainAndNullPassed__limit (n : Int) (order : Order) :
    limit table "plainAndNullPassed" [encode n, encode order] = .ok (encode (plainAndNullPassed n order)) := by
  translation_call plainAndNullPassed__ast [plainAndNullPassed__ast, plainAndNullPassed, earliest__limit]

theorem plainAndNullPassed__correct (n : Int) (order : Order) :
    Returns table "plainAndNullPassed" [encode n, encode order] (encode (plainAndNullPassed n order)) :=
  limit_ok.mp (plainAndNullPassed__limit n order)

theorem plainInReduce__limit (waits : List Wait) (first : Wait) :
    limit table "plainInReduce" [encode waits, encode first] = .ok (encode (plainInReduce waits first)) := by
  translation_call plainInReduce__ast [plainInReduce__ast, plainInReduce, soonerOrFirst__limit]

theorem plainInReduce__correct (waits : List Wait) (first : Wait) :
    Returns table "plainInReduce" [encode waits, encode first] (encode (plainInReduce waits first)) :=
  limit_ok.mp (plainInReduce__limit waits first)

theorem widerStart__limit (waits : List Wait) (start : Int) :
    limit table "widerStart" [encode waits, encode start] = .ok (encode (widerStart waits start)) := by
  translation_call widerStart__ast [widerStart__ast, widerStart, earliest__limit]

theorem widerStart__correct (waits : List Wait) (start : Int) :
    Returns table "widerStart" [encode waits, encode start] (encode (widerStart waits start)) :=
  limit_ok.mp (widerStart__limit waits start)

theorem plainInRecursion__limit (ns : List Int) (best : Option Int) :
    limit table "plainInRecursion" [encode ns, encode best] = .ok (encode (plainInRecursion ns best)) := by
  induction ns generalizing best <;> cases best <;> translation_call plainInRecursion__ast [plainInRecursion__ast, plainInRecursion]

theorem plainInRecursion__correct (ns : List Int) (best : Option Int) :
    Returns table "plainInRecursion" [encode ns, encode best] (encode (plainInRecursion ns best)) :=
  limit_ok.mp (plainInRecursion__limit ns best)

theorem booleansPassed__limit (n : Int) (fees : Fees) :
    limit table "booleansPassed" [encode n, encode fees] = .ok (encode (booleansPassed n fees)) := by
  translation_call booleansPassed__ast [booleansPassed__ast, booleansPassed, either__limit]

theorem booleansPassed__correct (n : Int) (fees : Fees) :
    Returns table "booleansPassed" [encode n, encode fees] (encode (booleansPassed n fees)) :=
  limit_ok.mp (booleansPassed__limit n fees)

theorem booleanInCallback__limit (ns : List Int) (flags : List Bool) :
    limit table "booleanInCallback" [encode ns, encode flags] = .ok (encode (booleanInCallback ns flags)) := by
  translation_call booleanInCallback__ast [booleanInCallback__ast, booleanInCallback, either__limit]

theorem booleanInCallback__correct (ns : List Int) (flags : List Bool) :
    Returns table "booleanInCallback" [encode ns, encode flags] (encode (booleanInCallback ns flags)) :=
  limit_ok.mp (booleanInCallback__limit ns flags)

theorem eitherNull__limit (order : Order) :
    limit table "eitherNull" [encode order] = .ok (encode (eitherNull order)) := by
  translation_call eitherNull__ast [eitherNull__ast, eitherNull, fixedOf__limit]

theorem eitherNull__correct (order : Order) :
    Returns table "eitherNull" [encode order] (encode (eitherNull order)) :=
  limit_ok.mp (eitherNull__limit order)

theorem bothPresent__limit (a : Option Int) (b : Option Int) :
    limit table "bothPresent" [encode a, encode b] = .ok (encode (bothPresent a b)) := by
  cases a <;> cases b <;> translation_call bothPresent__ast [bothPresent__ast, bothPresent]

theorem bothPresent__correct (a : Option Int) (b : Option Int) :
    Returns table "bothPresent" [encode a, encode b] (encode (bothPresent a b)) :=
  limit_ok.mp (bothPresent__limit a b)

theorem sharedReads__limit (a : Option Int) (b : Option Int) :
    limit table "sharedReads" [encode a, encode b] = .ok (encode (sharedReads a b)) := by
  cases a <;> cases b <;> translation_call sharedReads__ast [sharedReads__ast, sharedReads]

theorem sharedReads__correct (a : Option Int) (b : Option Int) :
    Returns table "sharedReads" [encode a, encode b] (encode (sharedReads a b)) :=
  limit_ok.mp (sharedReads__limit a b)

theorem closedOverBoth__lambda1__limit (bonus : Option Int) (n : Int) :
    limit table "closedOverBoth__lambda1" [encode bonus, encode n] = .ok (encode (closedOverBoth__lambda1 bonus n)) := by
  cases bonus <;> translation_call closedOverBoth__lambda1__ast [closedOverBoth__lambda1__ast, closedOverBoth__lambda1]

theorem closedOverBoth__lambda1__correct (bonus : Option Int) (n : Int) :
    Returns table "closedOverBoth__lambda1" [encode bonus, encode n] (encode (closedOverBoth__lambda1 bonus n)) :=
  limit_ok.mp (closedOverBoth__lambda1__limit bonus n)

theorem closedOverBoth__lambda2__limit (bonus : Int) (n : Int) :
    limit table "closedOverBoth__lambda2" [encode bonus, encode n] = .ok (encode (closedOverBoth__lambda2 bonus n)) := by
  translation_call closedOverBoth__lambda2__ast [closedOverBoth__lambda2__ast, closedOverBoth__lambda2]

theorem closedOverBoth__lambda2__correct (bonus : Int) (n : Int) :
    Returns table "closedOverBoth__lambda2" [encode bonus, encode n] (encode (closedOverBoth__lambda2 bonus n)) :=
  limit_ok.mp (closedOverBoth__lambda2__limit bonus n)

theorem closedOverBoth__lambda3__limit (bonus : Int) (fees : Fees) (n : Int) :
    limit table "closedOverBoth__lambda3" [encode bonus, encode fees, encode n] = .ok (encode (closedOverBoth__lambda3 bonus fees n)) := by
  translation_call closedOverBoth__lambda3__ast [closedOverBoth__lambda3__ast, closedOverBoth__lambda3]

theorem closedOverBoth__lambda3__correct (bonus : Int) (fees : Fees) (n : Int) :
    Returns table "closedOverBoth__lambda3" [encode bonus, encode fees, encode n] (encode (closedOverBoth__lambda3 bonus fees n)) :=
  limit_ok.mp (closedOverBoth__lambda3__limit bonus fees n)

theorem closedOverBoth__limit (order : Order) (ns : List Int) :
    limit table "closedOverBoth" [encode order, encode ns] = .ok (encode (closedOverBoth order ns)) := by
  cases h__bonus : order.bonus with
  | none =>
    translation_call closedOverBoth__ast [closedOverBoth__ast, closedOverBoth, closedOverBoth__lambda1__limit]
      calls [sumOf__within table (fun _ _ h => h) _ _ (let bonus := order.bonus; (fun n => n + (bonus.getD 1)))]
  | some bonus =>
    cases h__fees : order.fees with
    | none =>
      translation_call closedOverBoth__ast [closedOverBoth__ast, closedOverBoth, closedOverBoth__lambda2__limit]
        calls [sumOf__within table (fun _ _ h => h) _ _ (fun n => n + bonus)]
    | some fees =>
      translation_call closedOverBoth__ast [closedOverBoth__ast, closedOverBoth, closedOverBoth__lambda3__limit]
        calls [sumOf__within table (fun _ _ h => h) _ _ (fun n => (n * bonus) + fees.fixed)]

theorem closedOverBoth__correct (order : Order) (ns : List Int) :
    Returns table "closedOverBoth" [encode order, encode ns] (encode (closedOverBoth order ns)) :=
  limit_ok.mp (closedOverBoth__limit order ns)

theorem readsChecked__limit (order : Order) (n : Int) :
    limit table "readsChecked" [encode order, encode n] = .ok (encode (readsChecked order n)) := by
  translation_call readsChecked__ast [readsChecked__ast, readsChecked, fixedOf__limit]

theorem readsChecked__correct (order : Order) (n : Int) :
    Returns table "readsChecked" [encode order, encode n] (encode (readsChecked order n)) :=
  limit_ok.mp (readsChecked__limit order n)

theorem lowest__limit (ns : List Int) :
    limit table "lowest" [encode ns] = .ok (encode (lowest ns)) := by
  translation_call lowest__ast [lowest__ast, lowest]

theorem lowest__correct (ns : List Int) :
    Returns table "lowest" [encode ns] (encode (lowest ns)) :=
  limit_ok.mp (lowest__limit ns)

theorem lowestAndCount__limit (ns : List Int) :
    limit table "lowestAndCount" [encode ns] = .ok (encode (lowestAndCount ns)) := by
  translation_call lowestAndCount__ast [lowestAndCount__ast, lowestAndCount, ← lowestAndCount__loop1.encode__mk]
    steps [(fun (loop1__state : lowestAndCount__loop1) (n : Int) => (((let loop1__join1 : lowestAndCount__loop1 := (let best : Option Int := loop1__state.best__loop1; (match best with | none => { best__loop1 := some n, count__loop1 := loop1__state.count__loop1 } | some best => (if n < best then { best__loop1 := some n, count__loop1 := loop1__state.count__loop1 } else { best__loop1 := loop1__state.best__loop1, count__loop1 := loop1__state.count__loop1 }))); (let best : Option Int := loop1__join1.best__loop1; (let count : Int := loop1__join1.count__loop1; { best__loop1 := best, count__loop1 := count + 1 }))) : lowestAndCount__loop1) : lowestAndCount__loop1))]

theorem lowestAndCount__correct (ns : List Int) :
    Returns table "lowestAndCount" [encode ns] (encode (lowestAndCount ns)) :=
  limit_ok.mp (lowestAndCount__limit ns)

theorem lowestFrom__limit (ns : List Int) (best : Option Int) :
    limit table "lowestFrom" [encode ns, encode best] = .ok (encode (lowestFrom ns best)) := by
  induction ns generalizing best <;> cases best <;> translation_call lowestFrom__ast [lowestFrom__ast, lowestFrom]

theorem lowestFrom__correct (ns : List Int) (best : Option Int) :
    Returns table "lowestFrom" [encode ns, encode best] (encode (lowestFrom ns best)) :=
  limit_ok.mp (lowestFrom__limit ns best)

end Acceptance.NullChecks
