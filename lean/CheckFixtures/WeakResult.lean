import Semantics

/-! `adder__correct` states only that `adder` returns some value, not that the value applies as `adder k`. Lean
accepts its proof; the checker must reject it. -/

namespace CheckFixtures.WeakResult

open Semantics

@[translation_def] def adder__lambda1 (k : Int) (x : Int) : Int := x + k

def adder__lambda1__ast : FunDecl where
  name := "adder__lambda1"
  params := ["k", "x"]
  body := .bin .add (.var "x") (.var "k")

@[translation_def] def adder (k : Int) : Int → Int :=
  fun x => adder__lambda1 k x

def adder__ast : FunDecl where
  name := "adder"
  params := ["k"]
  body := .closure "adder__lambda1" ["k"]

def table : Table := [adder__lambda1__ast, adder__ast]

theorem adder__lambda1__limit (k : Int) (x : Int) :
    limit table "adder__lambda1" [encode k, encode x] = .ok (encode (adder__lambda1 k x)) := by
  translation_call adder__lambda1__ast [adder__lambda1__ast, adder__lambda1]

theorem adder__lambda1__correct (k : Int) (x : Int) :
    Returns table "adder__lambda1" [encode k, encode x] (encode (adder__lambda1 k x)) :=
  limit_ok.mp (adder__lambda1__limit k x)

theorem adder__limit (k : Int) :
    ∃ v, limit table "adder" [encode k] = .ok v ∧
      ∀ x : Int, applyValue (limit table) v [encode x] = .ok (encode (adder k x)) := by
  apply Exists.intro
  constructor
  · translation_call adder__ast [adder__ast]
  · intro x
    simp [translation_simp, adder, adder__lambda1__limit]

theorem adder__correct (k : Int) : ∃ v, Returns table "adder" [encode k] v := by
  obtain ⟨v, hv, _⟩ := adder__limit k
  exact ⟨v, limit_ok.mp hv⟩

end CheckFixtures.WeakResult
