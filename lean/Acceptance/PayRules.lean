-- Generated from Acceptance/PayRules.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.PayRules

open Semantics

inductive Frequency where
  | weekly
  | «bi-weekly»
  | «half-monthly»
  | monthly
  deriving DecidableEq

instance : Encode Frequency := ⟨fun
  | .weekly => .str "weekly"
  | .«bi-weekly» => .str "bi-weekly"
  | .«half-monthly» => .str "half-monthly"
  | .monthly => .str "monthly"⟩

def Frequency.text__weekly : String := "weekly"

@[translation_simp] theorem Frequency.encode__weekly : Value.str Frequency.text__weekly = encode Frequency.weekly := rfl

def Frequency.«text__bi-weekly» : String := "bi-weekly"

@[translation_simp] theorem Frequency.«encode__bi-weekly» : Value.str Frequency.«text__bi-weekly» = encode Frequency.«bi-weekly» := rfl

def Frequency.«text__half-monthly» : String := "half-monthly"

@[translation_simp] theorem Frequency.«encode__half-monthly» : Value.str Frequency.«text__half-monthly» = encode Frequency.«half-monthly» := rfl

def Frequency.text__monthly : String := "monthly"

@[translation_simp] theorem Frequency.encode__monthly : Value.str Frequency.text__monthly = encode Frequency.monthly := rfl

instance : EncodeNotNull Frequency := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode Frequency .scalar :=
  .ofValues [.weekly, .«bi-weekly», .«half-monthly», .monthly] fun a => by cases a <;> exact ⟨rfl, rfl⟩

structure Contract where
  yearly : Int
  frequency : Frequency
  bonus : Option Int
  deriving DecidableEq

instance : Encode Contract := ⟨fun r => .record [("yearly", encode r.yearly), ("frequency", encode r.frequency), ("bonus", encode r.bonus)]⟩

@[translation_simp ←] theorem Contract.encode__mk (yearly : Int) (frequency : Frequency) (bonus : Option Int) :
    encode (Contract.mk yearly frequency bonus) = .record [("yearly", encode yearly), ("frequency", encode frequency), ("bonus", encode bonus)] := rfl

@[translation_simp] theorem Contract.field__yearly (r : Contract) : getField (encode r) "yearly" = .ok (encode r.yearly) := rfl

@[translation_simp] theorem Contract.field__frequency (r : Contract) : getField (encode r) "frequency" = .ok (encode r.frequency) := rfl

@[translation_simp] theorem Contract.field__bonus (r : Contract) : getField (encode r) "bonus" = .ok (encode r.bonus) := rfl

@[translation_def] def perPeriod (params : Contract) : Int :=
  let yearly : Int := params.yearly
  let frequency : Frequency := params.frequency
  match frequency with
  | .weekly => yearly.tdiv 52
  | .«bi-weekly» => yearly.tdiv 26
  | .«half-monthly» => yearly.tdiv 24
  | .monthly => yearly.tdiv 12

@[translation_def] def firstPayment (contract : Contract) : Int :=
  let bonus : Option Int := contract.bonus
  (perPeriod contract) + (bonus.getD 0)

def perPeriod__ast : FunDecl where
  name := "perPeriod"
  params := ["params"]
  body := .let_ "yearly" (.field (.var "params") "yearly") (.let_ "frequency" (.field (.var "params") "frequency") (.ite (.bin .eq (.var "frequency") (.str Frequency.text__weekly)) (.bin .div (.var "yearly") (.int 52)) (.ite (.bin .eq (.var "frequency") (.str Frequency.«text__bi-weekly»)) (.bin .div (.var "yearly") (.int 26)) (.ite (.bin .eq (.var "frequency") (.str Frequency.«text__half-monthly»)) (.bin .div (.var "yearly") (.int 24)) (.bin .div (.var "yearly") (.int 12))))))

def firstPayment__ast : FunDecl where
  name := "firstPayment"
  params := ["contract"]
  body := .let_ "bonus" (.field (.var "contract") "bonus") (.bin .add (.call "perPeriod" [.var "contract"]) (.ite (.bin .eq (.var "bonus") (.null)) (.int 0) (.var "bonus")))

/-- Every function of this module. -/
def table : Table := [perPeriod__ast, firstPayment__ast]

end Acceptance.PayRules
