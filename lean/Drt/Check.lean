import Ast.Json

/-!
Checks that a decoded argument is a value of its parameter's AST type. The equivalence theorems quantify
only over such values, so `eval` on anything else compares nothing the proofs cover.
-/

namespace Drt

open Semantics (Value)

private def describe : Value → String
  | .int n => s!"the int {n}"
  | .bool b => s!"the boolean {b}"
  | .str s => s!"the string \"{s}\""
  | .null => "null"
  | .array _ => "an array"
  | .record fs => s!"a record with keys {fs.map (·.1)}"

private def tagOf : Value → Option Ast.Tag
  | .str s => some (.str s)
  | .bool b => some (.bool b)
  | _ => none

private def tagText : Ast.Tag → String
  | .str s => s!"the string \"{s}\""
  | .bool b => s!"the boolean {b}"

private def expected (what : String) (v : Value) : Except String Unit :=
  throw s!"expected {what}, got {describe v}"

structure Scope where
  types : List Ast.TypeDecl
  /-- The module's call table, which a checked brand's predicate runs with. -/
  calls : Semantics.Calls

private def sameKeys (declared : List Ast.Field) (fs : List (String × Value)) : Except String Unit := do
  if let some f := declared.find? (fun f => !fs.any (·.1 == f.name)) then throw s!"missing field {f.name}"
  if let some (k, _) := fs.find? (fun (k, _) => !declared.any (·.name == k)) then throw s!"extra field {k}"

private def keyOf : Value → Option Int
  | .record fs => match fs.lookup "key" with
    | some (.int k) => some k
    | _ => none
  | _ => none

mutual
partial def conforms (s : Scope) (ty : Ast.Ty) (v : Value) : Except String Unit :=
  match ty, v with
  | .int, .int _ => pure ()
  | .int, _ => expected "an int" v
  | .bool, .bool _ => pure ()
  | .bool, _ => expected "a boolean" v
  | .literal t, _ => if tagOf v == some t then pure () else expected (tagText t) v
  | .nullable _, .null => pure ()
  | .nullable inner, _ => conforms s inner v
  | .array element, .array items =>
    items.zipIdx.forM fun (x, i) => (conforms s element x).mapError (s!"element {i}: {·}")
  | .array _, _ => expected "an array" v
  | .result value error, .record fs =>
    match fs.lookup "ok" with
    | some (.bool true) => fieldsConform s [⟨"ok", .literal (.bool true)⟩, ⟨"value", value⟩] fs
    | some (.bool false) => fieldsConform s [⟨"ok", .literal (.bool false)⟩, ⟨"error", error⟩] fs
    | some other => throw s!"field ok: expected a boolean, got {describe other}"
    | none => throw "missing field ok"
  | .result .., _ => expected "a result record" v
  | .library "NonZero", .int n => if n == 0 then expected "a non-zero int" v else pure ()
  | .library "NonZero", _ => expected "a non-zero int" v
  | .library "DivisionByZero", .record fs => fieldsConform s [⟨"kind", .literal (.str "divisionByZero")⟩] fs
  | .library "DivisionByZero", _ => expected "a DivisionByZero record" v
  | .library name, _ => throw s!"unknown library type {name}"
  | .record name, .record fs =>
    match Ast.resolve name s.types with
    | some (.record _ declared, before) => fieldsConform { s with types := before } declared fs
    | _ => throw s!"{name} is not a record declared before its use"
  | .record name, _ => expected s!"a {name} record" v
  | .union name, .record fs =>
    match Ast.resolve name s.types with
    | some (.union _ tag variants, before) => do
      let some tv := fs.lookup tag | throw s!"missing tag field {tag}"
      let some declared := variants.find? (fun fields => (tagOf tv).isSome && Ast.variantTag tag fields == tagOf tv)
        | throw s!"field {tag}: {describe tv} names no {name} variant"
      fieldsConform { s with types := before } declared fs
    | _ => throw s!"{name} is not a union declared before its use"
  | .union name, _ => expected s!"a {name} record" v
  | .orderedMap value, .array items => do
    let mut previous : Option Int := none
    for (x, i) in items.zipIdx do
      (conforms s (.entry value) x).mapError (s!"element {i}: {·}")
      let some k := keyOf x | throw s!"element {i}: no int key"
      if let some p := previous then
        unless p < k do throw s!"element {i}: key {k} is not greater than the key {p} before it"
      previous := some k
  | .orderedMap _, _ => expected "an ordered map array" v
  | .entry value, .record fs => fieldsConform s [⟨"key", .int⟩, ⟨"value", value⟩] fs
  | .entry _, _ => expected "a map entry record" v
  | .brand name, _ =>
    match Ast.resolve name s.types with
    | some (.brand _ base check, before) => do
      conforms { s with types := before } base v
      let some (param, predicate) := check | pure ()
      match Semantics.eval s.calls predicate.erase [(param, v)] with
      | .ok (.bool true) => pure ()
      | .ok (.bool false) => throw s!"{describe v} fails the {name} check"
      | .ok other => throw s!"the {name} check gave {describe other}, not a boolean"
      | .error e => throw s!"the {name} check failed: {e}"
    | _ => throw s!"{name} is not a brand declared before its use"

/-- Records arrive key-sorted from the codec, so keys compare as sets; each field is then checked in declared order. -/
partial def fieldsConform (s : Scope) (declared : List Ast.Field) (fs : List (String × Value)) : Except String Unit := do
  sameKeys declared fs
  for f in declared do
    let some x := fs.lookup f.name | throw s!"missing field {f.name}"
    (conforms s f.type x).mapError (s!"field {f.name}: {·}")
end

end Drt
