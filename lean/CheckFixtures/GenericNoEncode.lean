import Semantics

/-! `count__correct` binds `T` without `[Encode T]` and states the call for one encoding of `T` only, every element
as `null`. Lean accepts its proof; the checker must reject it, since it covers fewer inputs than TypeScript passes. -/

namespace CheckFixtures.GenericNoEncode

open Semantics

@[translation_def] def count {T : Type} (xs : List T) : Int := xs.length

def count__ast : FunDecl where
  name := "count"
  params := ["xs"]
  body := .length (.var "xs")

def table : Table := [count__ast]

theorem count__limit {T : Type} [Encode T] (xs : List T) :
    limit table "count" [encode xs] = .ok (encode (count xs)) := by
  translation_call count__ast [count__ast, count]

theorem count__correct {T : Type} (xs : List T) :
    Returns table "count" [.array (xs.map fun _ => .null)] (encode (count xs)) :=
  limit_ok.mp (@count__limit T ⟨fun _ => .null⟩ xs)

end CheckFixtures.GenericNoEncode
