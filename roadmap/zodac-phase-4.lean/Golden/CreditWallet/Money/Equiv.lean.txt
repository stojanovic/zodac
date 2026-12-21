-- Generated from Golden/CreditWallet/Money.ast.json by `lake exe translate`. Do not edit.
import Golden.CreditWallet.Money

namespace Golden.CreditWallet.Money

open Semantics

theorem maxAmount__limit :
    limit table "maxAmount" [] = .ok (encode maxAmount) := by
  translation_call maxAmount__ast [maxAmount__ast, maxAmount]

theorem maxAmount__correct :
    Returns table "maxAmount" [] (encode maxAmount) :=
  limit_ok.mp maxAmount__limit

theorem isAmount__limit (x : Int) :
    limit table "isAmount" [encode x] = .ok (encode (isAmount x)) := by
  translation_call isAmount__ast [isAmount__ast, isAmount, maxAmount__limit]

theorem isAmount__correct (x : Int) :
    Returns table "isAmount" [encode x] (encode (isAmount x)) :=
  limit_ok.mp (isAmount__limit x)

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem sumBy__within (t : Table) (ht : table.Extends t) {T : Type} [Encode T] (xs : List T) (fv : Value)
    (f : T → Int) (hf : ∀ x : T, applyValue (limit t) fv [encode x] = .ok (encode (f x))) :
    limit t "sumBy" [encode xs, fv] = .ok (encode (sumBy xs f)) := by
  apply limit_call sumBy__ast (ht _ _ rfl) rfl
  translation_equiv [sumBy__ast, sumBy]

theorem sumBy__limit {T : Type} [Encode T] (xs : List T) (fv : Value) (f : T → Int)
    (hf : ∀ x : T, applyValue (limit table) fv [encode x] = .ok (encode (f x))) :
    limit table "sumBy" [encode xs, fv] = .ok (encode (sumBy xs f)) :=
  sumBy__within table (fun _ _ h => h) xs fv f hf

theorem sumBy__correct {T : Type} [Encode T] (xs : List T) (fv : Value) (f : T → Int)
    (hf : ∀ x : T, Applies table fv [encode x] (encode (f x))) :
    Returns table "sumBy" [encode xs, fv] (encode (sumBy xs f)) :=
  limit_ok.mp (sumBy__limit xs fv f fun x => limit_apply.mpr (hf x))

end Golden.CreditWallet.Money
