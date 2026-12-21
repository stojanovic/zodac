import Semantics.FunctionTests

open Semantics

/-! A second module calling an imported generic higher-order function with a lambda of its own. The
module's table is the import's table followed by its own functions, so it extends the import's table.
The imported function's proof lemma is stated for every table extending its module's (`__within`): the
lambda the caller passes exists only in the caller's table. -/

namespace ImportTests

open FunctionTests (Item sumBy sumBy__ast)

/-- What `FunctionTests`' equivalence file would emit for an exported function: its proof lemma over any
table that extends the module's own. -/
theorem sumBy__within (t : Table) (ht : FunctionTests.table.Extends t) {T : Type} [Encode T] (xs : List T)
    (fv : Value) (f : T → Int) (hf : ∀ x : T, applyValue (limit t) fv [encode x] = .ok (encode (f x))) :
    limit t "sumBy" [encode xs, fv] = .ok (encode (sumBy xs f)) := by
  apply limit_call sumBy__ast (ht _ _ rfl) rfl
  translation_equiv [sumBy__ast, sumBy]

@[translation_def] def doubledTotal__lambda1 (r : Item) : Int := r.amount * 2

def doubledTotal__lambda1__ast : FunDecl where
  name := "doubledTotal__lambda1"
  params := ["r"]
  body := .bin .mul (.field (.var "r") "amount") (.int 2)

/-- `function doubledTotal(items: readonly Item[]): bigint { return sumBy(items, (r) => r.amount * 2n) }` -/
@[translation_def] def doubledTotal (items : List Item) : Int :=
  sumBy items (fun r => doubledTotal__lambda1 r)

def doubledTotal__ast : FunDecl where
  name := "doubledTotal"
  params := ["items"]
  body := .call "sumBy" [.var "items", .closure "doubledTotal__lambda1" []]

def table : Table := FunctionTests.table ++ [doubledTotal__lambda1__ast, doubledTotal__ast]

theorem table__extends : FunctionTests.table.Extends table := Table.extends_append _ _

theorem doubledTotal__lambda1__limit (r : Item) :
    limit table "doubledTotal__lambda1" [encode r] = .ok (encode (doubledTotal__lambda1 r)) := by
  translation_call doubledTotal__lambda1__ast [doubledTotal__lambda1__ast, doubledTotal__lambda1]

theorem doubledTotal__limit (items : List Item) :
    limit table "doubledTotal" [encode items] = .ok (encode (doubledTotal items)) := by
  translation_call doubledTotal__ast [doubledTotal__ast, doubledTotal, doubledTotal__lambda1__limit]
    calls [sumBy__within table table__extends _ _ (fun r => doubledTotal__lambda1 r)]

theorem doubledTotal__correct (items : List Item) :
    Returns table "doubledTotal" [encode items] (encode (doubledTotal items)) :=
  limit_ok.mp (doubledTotal__limit items)

/-- A first-order import transfers without re-proof. -/
theorem amountTotal__imported (items : List Item) :
    limit table "amountTotal" [encode items] = .ok (encode (FunctionTests.amountTotal items)) :=
  limit_extend table__extends (FunctionTests.amountTotal__limit items)

end ImportTests
