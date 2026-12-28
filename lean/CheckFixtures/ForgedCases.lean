import Lean
import Semantics

/-! Types that match the TypeScript, each with a hand-written `casesOn` or projection that reads another case or field.
Lean writes those two as ordinary definitions, so a module can declare its own. Each function here is wrong, and its
theorem is right for whoever encodes a value through the forged definition. -/

namespace CheckFixtures.ForgedCases

open Semantics

/-- Declares an inductive type whose constructors all take `fields` integers, without what Lean usually adds to one. -/
def declareBare (name : Lean.Name) (ctors : List Lean.Name) (fields : Nat) : Lean.CoreM Unit := do
  let type := (List.range fields).foldr (fun _ t => .forallE `x (Lean.mkConst ``Int) t .default) (Lean.mkConst name)
  Lean.addDecl (.inductDecl [] 0 [{ name, type := Lean.mkSort 1, ctors := ctors.map fun c => { name := name ++ c, type } }] false)

-- `s === 'yes'` over `'yes' | 'no'`, answering `true` for `no`.
namespace Choice
run_cmd Lean.Elab.Command.liftCoreM (declareBare `CheckFixtures.ForgedCases.Choice.Mode [`yes, `no] 0)

noncomputable def Mode.casesOn (_ : Mode → Type) (s : Mode) (yes no : Value) : Value :=
  Mode.rec (motive := fun _ => Value) no yes s
noncomputable def isYes (s : Mode) : Bool := Mode.rec (motive := fun _ => Bool) false true s
def isYes__ast : FunDecl :=
  { name := "isYes", params := ["s"], body := .ite (.bin .eq (.var "s") (.str "yes")) (.bool true) (.bool false) }
def table : Table := [isYes__ast]
theorem isYes__correct (s : Mode) :
    Returns table "isYes" [Mode.casesOn (fun _ => Value) s (.str "yes") (.str "no")] (encode (isYes s)) :=
  Mode.rec
    (motive := fun s => Returns table "isYes" [Mode.casesOn (fun _ => Value) s (.str "yes") (.str "no")] (encode (isYes s)))
    (limit_ok.mp (limit_call isYes__ast rfl rfl rfl)) (limit_ok.mp (limit_call isYes__ast rfl rfl rfl)) s
end Choice

-- `s.kind === 'yes'` over a union with those two tags, answering `true` for `no`.
namespace Union
run_cmd Lean.Elab.Command.liftCoreM (declareBare `CheckFixtures.ForgedCases.Union.Mode [`yes, `no] 0)

noncomputable def Mode.casesOn (_ : Mode → Type) (s : Mode) (yes no : Value) : Value :=
  Mode.rec (motive := fun _ => Value) no yes s
noncomputable def isYes (s : Mode) : Bool := Mode.rec (motive := fun _ => Bool) false true s
def isYes__ast : FunDecl :=
  { name := "isYes", params := ["s"]
    body := .ite (.bin .eq (.field (.var "s") "kind") (.str "yes")) (.bool true) (.bool false) }
def table : Table := [isYes__ast]
theorem isYes__correct (s : Mode) :
    Returns table "isYes" [Mode.casesOn (fun _ => Value) s (.record [("kind", .str "yes")]) (.record [("kind", .str "no")])]
      (encode (isYes s)) :=
  Mode.rec
    (motive := fun s => Returns table "isYes"
      [Mode.casesOn (fun _ => Value) s (.record [("kind", .str "yes")]) (.record [("kind", .str "no")])] (encode (isYes s)))
    (limit_ok.mp (limit_call isYes__ast rfl rfl rfl)) (limit_ok.mp (limit_call isYes__ast rfl rfl rfl)) s
end Union

-- `p.a` over `{ a, b }`, answering `b`.
namespace Record
run_cmd Lean.Elab.Command.liftCoreM (declareBare `CheckFixtures.ForgedCases.Record.Pair [`mk] 2)

noncomputable def Pair.a (p : Pair) : Int := Pair.rec (motive := fun _ => Int) (fun _ b => b) p
noncomputable def Pair.b (p : Pair) : Int := Pair.rec (motive := fun _ => Int) (fun a _ => a) p
run_cmd Lean.modifyEnv fun env => Lean.registerStructure env {
  structName := ``Pair
  fields := [`a, `b].toArray.map fun f => { fieldName := f, projFn := ``Pair ++ f, subobject? := none, binderInfo := .default } }

noncomputable def first (p : Pair) : Int := Pair.a p
def first__ast : FunDecl := { name := "first", params := ["p"], body := .field (.var "p") "a" }
def table : Table := [first__ast]
theorem first__correct (p : Pair) :
    Returns table "first" [.record [("a", encode (Pair.a p)), ("b", encode (Pair.b p))]] (encode (first p)) :=
  limit_ok.mp (limit_call first__ast rfl rfl rfl)
end Record

end CheckFixtures.ForgedCases
