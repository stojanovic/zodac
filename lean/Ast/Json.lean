import Lean
import Semantics.Core

/-! Reads the frontend's AST JSON, version 4, as `docs/ast-schema.md` specifies. -/

namespace Ast

open Lean (Json)

/-- A union's tag value: a name, or `true` or `false`. -/
inductive Tag where
  | str (s : String)
  | bool (b : Bool)
  deriving Repr, BEq

inductive Ty where
  | int
  | bool
  | record (name : String)
  | union (name : String)
  | brand (name : String)
  | array (element : Ty)
  | nullable (inner : Ty)
  | result (value error : Ty)
  | library (name : String)
  | literal (value : Tag)
  | orderedMap (value : Ty)
  | entry (value : Ty)
  deriving Repr, BEq

/-- `Semantics.Expr` plus what the translator needs and erasing drops: a `let`'s value type, a record's
type name, brand casts, the source forms of `match`, `T | null`, `Result`, `divide`, `size` and `entries`,
the type `equals` compares at, and the value type of `emptyMap`. -/
inductive Expr where
  | int (n : Int)
  | var (x : String)
  | bin (op : Semantics.BinOp) (a b : Expr)
  | ite (c t e : Expr)
  | let_ (x : String) (type : Ty) (v body : Expr)
  | record (type : String) (fields : List (String × Expr))
  | field (r : Expr) (name : String)
  | call (f : String) (args : List Expr)
  | foldl (xs init : Expr) (acc item : String) (body : Expr)
  | bool (b : Bool)
  | str (s : String)
  | null
  | and (a b : Expr)
  | or (a b : Expr)
  | not (a : Expr)
  /-- `tagField` is not a key of the JSON: the reader copies it from the union's declaration. -/
  | match_ (x union tagField : String) (arms : List (Tag × Expr)) (default : Option Expr)
  | ifNull (v t e : Expr)
  | coalesce (v fallback : Expr)
  | cast (brand : String) (v : Expr)
  | ok (v : Expr)
  | err (e : Expr)
  | divide (op : Semantics.BinOp) (a b : Expr)
  | matchResult (x : String) (onOk onErr : Expr)
  | map (xs : Expr) (item : String) (body : Expr)
  | filter (xs : Expr) (item : String) (body : Expr)
  | concat (a b : Expr)
  | length (xs : Expr)
  | elementAt (xs i : Expr)
  | slice (xs start stop : Expr)
  | range (start stop : Expr)
  | sortBy (xs : Expr) (item : String) (key : Expr)
  /-- `shape` is not a key of the JSON: the reader computes it from `type` and the declarations. -/
  | equals (type : Ty) (shape : Semantics.Shape) (a b : Expr)
  | emptyMap (value : Ty)
  | mapGet (m k : Expr)
  | mapSet (m k v : Expr)
  | mapRemove (m k : Expr)
  | size (m : Expr)
  | entries (m : Expr)
  deriving Repr, Inhabited

private def tagValue : Tag → Semantics.Expr
  | .str s => .str s
  | .bool b => .bool b

mutual
def Expr.erase : Expr → Semantics.Expr
  | .int n => .int n
  | .var x => .var x
  | .bin op a b => .bin op a.erase b.erase
  | .ite c t e => .ite c.erase t.erase e.erase
  | .let_ x _ v body => .let_ x v.erase body.erase
  | .record _ fs => .record (Expr.eraseFields fs)
  | .field r name => .field r.erase name
  | .call f args => .call f (Expr.eraseArgs args)
  | .foldl xs init acc item body => .foldl xs.erase init.erase acc item body.erase
  | .bool b => .bool b
  | .str s => .str s
  | .null => .null
  | .and a b => .and a.erase b.erase
  | .or a b => .or a.erase b.erase
  | .not a => .not a.erase
  | .match_ x _ tagField arms default => Expr.eraseArms (.field (.var x) tagField) arms (Expr.eraseDefault default)
  | .ifNull v t e => .ite (.bin .eq v.erase .null) t.erase e.erase
  | .coalesce v fallback => .ite (.bin .eq v.erase .null) fallback.erase v.erase
  | .cast _ v => v.erase
  | .ok v => .record [("ok", .bool true), ("value", v.erase)]
  | .err e => .record [("ok", .bool false), ("error", e.erase)]
  | .divide op a b =>
    .ite (.bin .eq b.erase (.int 0)) (.record [("ok", .bool false), ("error", .record [("kind", .str "divisionByZero")])])
      (.record [("ok", .bool true), ("value", .bin op a.erase b.erase)])
  | .matchResult x onOk onErr => .ite (.field (.var x) "ok") onOk.erase onErr.erase
  | .map xs item body => .map xs.erase item body.erase
  | .filter xs item body => .filter xs.erase item body.erase
  | .concat a b => .concat a.erase b.erase
  | .length xs => .length xs.erase
  | .elementAt xs i => .elementAt xs.erase i.erase
  | .slice xs start stop => .slice xs.erase start.erase stop.erase
  | .range start stop => .range start.erase stop.erase
  | .sortBy xs item key => .sortBy xs.erase item key.erase
  | .equals _ shape a b => .equals shape a.erase b.erase
  | .emptyMap _ => .emptyMap
  | .mapGet m k => .mapGet m.erase k.erase
  | .mapSet m k v => .mapSet m.erase k.erase v.erase
  | .mapRemove m k => .mapRemove m.erase k.erase
  -- An ordered map is its array of entries at run time.
  | .size m => .length m.erase
  | .entries m => m.erase
def Expr.eraseFields : List (String × Expr) → List (String × Semantics.Expr)
  | [] => []
  | (n, e) :: rest => (n, e.erase) :: Expr.eraseFields rest
def Expr.eraseArgs : List Expr → List Semantics.Expr
  | [] => []
  | e :: rest => e.erase :: Expr.eraseArgs rest
def Expr.eraseArms (tag : Semantics.Expr) : List (Tag × Expr) → Option Semantics.Expr → Semantics.Expr
  | [], some d => d
  | [(_, body)], none => body.erase
  | (t, body) :: rest, d => .ite (.bin .eq tag (tagValue t)) body.erase (Expr.eraseArms tag rest d)
  -- The reader rejects a match with neither arms nor default; built by hand, it fails in `eval` rather than yield a value.
  | [], none => .not .null
def Expr.eraseDefault : Option Expr → Option Semantics.Expr
  | none => none
  | some d => some d.erase
end

structure Field where
  name : String
  type : Ty
  deriving Repr

/-- The Lean constructor a union variant with this tag renders to and is checked against. -/
def Tag.ctorName : Tag → String
  | .str s => s
  | .bool true => "true__"
  | .bool false => "false__"

/-- The literal value of a variant's tag field, if it has one. -/
def variantTag (tag : String) (fields : List Field) : Option Tag :=
  match fields.find? (·.name == tag) with
  | some { type := .literal t, .. } => some t
  | _ => none

inductive TypeDecl where
  | record (name : String) (fields : List Field)
  /-- Each variant is its fields in declared order, the tag field included. -/
  | union (name : String) (tag : String) (variants : List (List Field))
  /-- `check` is the checked brand's parameter and predicate; `none` for an unchecked brand. -/
  | brand (name : String) (base : Ty) (check : Option (String × Expr))
  deriving Repr

def TypeDecl.name : TypeDecl → String
  | .record name _ | .union name .. | .brand name .. => name

structure Param where
  name : String
  type : Ty
  deriving Repr

structure Function where
  name : String
  params : List Param
  result : Ty
  body : Expr
  deriving Repr

structure Module where
  version : Nat
  source : String
  types : List TypeDecl
  functions : List Function
  deriving Repr

private def str (j : Json) (key : String) : Except String String := do
  (← j.getObjVal? key).getStr?

private def list (j : Json) (key : String) : Except String (List Json) := do
  return (← (← j.getObjVal? key).getArr?).toList

/-- A decimal integer in canonical form: no leading zeros, no `-0`. The value codec reads `$bigint` with it too. -/
def parseInt (s : String) : Except String Int :=
  let (negative, digits) := match s.toList with
    | '-' :: rest => (true, rest)
    | cs => (false, cs)
  let canonical := match digits with
    | ['0'] => !negative
    | d :: rest => d != '0' && d.isDigit && rest.all Char.isDigit
    | [] => false
  if canonical then
    let n : Int := digits.foldl (fun n c => n * 10 + (c.toNat - '0'.toNat)) 0
    pure (if negative then -n else n)
  else throw s!"non-canonical integer \"{s}\""

private def binOp (kind op : String) : Except String Semantics.BinOp :=
  match kind, op with
  | "bin", "add" => pure .add
  | "bin", "sub" => pure .sub
  | "bin", "mul" => pure .mul
  | "bin", "div" | "divide", "div" => pure .div
  | "bin", "mod" | "divide", "mod" => pure .mod
  | "cmp", "lt" => pure .lt
  | "cmp", "le" => pure .le
  | "cmp", "gt" => pure .gt
  | "cmp", "ge" => pure .ge
  | "cmp", "eq" => pure .eq
  | "cmp", "ne" => pure .ne
  | _, _ => throw s!"unknown operator \"{op}\" for {kind}"

private def tagFromJson? : Json → Except String Tag
  | .str s => pure (.str s)
  | .bool b => pure (.bool b)
  | j => throw s!"tag {j.compress} is not a string or a boolean"

/-- A nullable value would make a missing key and a stored `null` the same result of `get`. -/
private def mapValue (kind : String) : Ty → Except String Ty
  | .nullable _ => throw s!"nullable value type inside {kind}"
  | value => pure value

partial def Ty.fromJson? (j : Json) : Except String Ty := do
  match ← str j "kind" with
  | "int" => pure .int
  | "bool" => pure .bool
  | "record" => return .record (← str j "name")
  | "union" => return .union (← str j "name")
  | "brand" => return .brand (← str j "name")
  | "array" => return .array (← Ty.fromJson? (← j.getObjVal? "element"))
  | "nullable" =>
    -- `Option (Option T)` would encode `some none` and `none` as the same `null`.
    match ← Ty.fromJson? (← j.getObjVal? "inner") with
    | .nullable _ => throw "nullable type inside a nullable type"
    | inner => pure (.nullable inner)
  | "result" => return .result (← Ty.fromJson? (← j.getObjVal? "value")) (← Ty.fromJson? (← j.getObjVal? "error"))
  | "library" =>
    match ← str j "name" with
    | name@"NonZero" | name@"DivisionByZero" => pure (.library name)
    | name => throw s!"unknown library type \"{name}\""
  | "literal" => return .literal (← tagFromJson? (← j.getObjVal? "value"))
  | kind@"orderedMap" => return .orderedMap (← mapValue kind (← Ty.fromJson? (← j.getObjVal? "value")))
  | kind@"entry" => return .entry (← mapValue kind (← Ty.fromJson? (← j.getObjVal? "value")))
  | k => throw s!"unknown type kind \"{k}\""

/-- Finds a declaration and the declarations before it. Resolving the names inside it among those only keeps a
declaration that names itself from looping: the schema declares every type before its use. -/
def resolve (name : String) : List TypeDecl → Option (TypeDecl × List TypeDecl)
  | [] => none
  | d :: rest =>
    if d.name == name then some (d, [])
    else (resolve name rest).map fun (found, before) => (found, d :: before)

private def tagShapeValue : Tag → Semantics.Value
  | .str s => .str s
  | .bool b => .bool b

private def notDeclared (name what : String) : Except String α :=
  throw s!"equals at \"{name}\": not a {what} declared before it"

/-- The shape `equals` compares values of `type` by, from the declarations `types`. -/
partial def shapeOf (types : List TypeDecl) (type : Ty) : Except String Semantics.Shape := do
  let fieldShapes (before : List TypeDecl) (fields : List Field) : Except String (List (String × Semantics.Shape)) :=
    fields.mapM fun f => do return (f.name, ← shapeOf before f.type)
  let entry (value : Ty) : Except String Semantics.Shape := do
    return .record [("key", .scalar), ("value", ← shapeOf types value)]
  match type with
  | .int | .bool | .literal _ | .library "NonZero" => pure .scalar
  | .brand name => match resolve name types with
    | some (.brand .., _) => pure .scalar
    | _ => notDeclared name "brand"
  | .record name => match resolve name types with
    | some (.record _ fields, before) => return .record (← fieldShapes before fields)
    | _ => notDeclared name "record"
  | .union name => match resolve name types with
    | some (.union _ tag variants, before) => do
      let shapes ← variants.mapM fun fields => do
        let some t := variantTag tag fields | throw s!"equals at \"{name}\": a variant has no literal tag field \"{tag}\""
        return (tagShapeValue t, ← fieldShapes before (fields.filter (·.name != tag)))
      return .union tag shapes
    | _ => notDeclared name "union"
  | .array t => return .array (← shapeOf types t)
  | .nullable t => return .nullable (← shapeOf types t)
  | .result v e =>
    return .union "ok" [(.bool true, [("value", ← shapeOf types v)]), (.bool false, [("error", ← shapeOf types e)])]
  | .library "DivisionByZero" => pure (.record [("kind", .scalar)])
  | .library name => throw s!"unknown library type \"{name}\""
  | .orderedMap v => return .array (← entry v)
  | .entry v => entry v

/-- `types` are the declarations read so far: a `match` takes its tag field from its union's. -/
partial def exprFromJson? (types : List TypeDecl) (j : Json) : Except String Expr := do
  let sub (key : String) : Except String Expr := do exprFromJson? types (← j.getObjVal? key)
  match ← str j "kind" with
  | "int" => return .int (← parseInt (← str j "value"))
  | "bool" => return .bool (← (← j.getObjVal? "value").getBool?)
  | "str" => return .str (← str j "value")
  | "null" => pure .null
  | "var" => return .var (← str j "name")
  | kind@"bin" | kind@"cmp" => return .bin (← binOp kind (← str j "op")) (← sub "left") (← sub "right")
  | "and" => return .and (← sub "left") (← sub "right")
  | "or" => return .or (← sub "left") (← sub "right")
  | "not" => return .not (← sub "operand")
  | "if" => return .ite (← sub "cond") (← sub "then") (← sub "else")
  | "let" => return .let_ (← str j "name") (← Ty.fromJson? (← j.getObjVal? "type")) (← sub "value") (← sub "body")
  | "record" =>
    let type ← str j "type"
    let fields ← (← list j "fields").mapM fun f => do return (← str f "name", ← exprFromJson? types (← f.getObjVal? "value"))
    return .record type fields
  | "field" => return .field (← sub "record") (← str j "name")
  | "call" => return .call (← str j "fn") (← (← list j "args").mapM (exprFromJson? types))
  | "fold" => return .foldl (← sub "array") (← sub "init") (← str j "acc") (← str j "item") (← sub "body")
  | "match" =>
    let x ← str j "on"
    let union ← str j "union"
    let some (.union _ tagField _) := types.find? (·.name == union)
      | throw s!"match on \"{x}\": \"{union}\" is not a union declared before it"
    let arms ← (← list j "arms").mapM fun a => do
      return (← tagFromJson? (← a.getObjVal? "tag"), ← exprFromJson? types (← a.getObjVal? "body"))
    let default ← match ← j.getObjVal? "default" with
      | .null => pure none
      | d => do pure (some (← exprFromJson? types d))
    if arms.isEmpty && default.isNone then throw s!"match on \"{x}\" has no arms and no default"
    return .match_ x union tagField arms default
  | "ifNull" => return .ifNull (← sub "value") (← sub "then") (← sub "else")
  | "coalesce" => return .coalesce (← sub "value") (← sub "fallback")
  | "cast" => return .cast (← str j "brand") (← sub "value")
  | "ok" => return .ok (← sub "value")
  | "err" => return .err (← sub "error")
  | kind@"divide" => return .divide (← binOp kind (← str j "op")) (← sub "left") (← sub "right")
  | "matchResult" => return .matchResult (← str j "on") (← sub "ok") (← sub "err")
  | "map" => return .map (← sub "array") (← str j "item") (← sub "body")
  | "filter" => return .filter (← sub "array") (← str j "item") (← sub "body")
  | "concat" => return .concat (← sub "left") (← sub "right")
  | "length" => return .length (← sub "array")
  | "elementAt" => return .elementAt (← sub "array") (← sub "index")
  | "slice" => return .slice (← sub "array") (← sub "start") (← sub "end")
  | "range" => return .range (← sub "start") (← sub "end")
  | "sortBy" => return .sortBy (← sub "array") (← str j "item") (← sub "key")
  | "equals" =>
    let type ← Ty.fromJson? (← j.getObjVal? "type")
    return .equals type (← shapeOf types type) (← sub "left") (← sub "right")
  | kind@"emptyMap" => return .emptyMap (← mapValue kind (← Ty.fromJson? (← j.getObjVal? "value")))
  | "get" => return .mapGet (← sub "map") (← sub "key")
  | "set" => return .mapSet (← sub "map") (← sub "key") (← sub "value")
  | "remove" => return .mapRemove (← sub "map") (← sub "key")
  | "size" => return .size (← sub "map")
  | "entries" => return .entries (← sub "map")
  | k => throw s!"unknown expression kind \"{k}\""

private def typed (j : Json) : Except String (String × Ty) := do
  return (← str j "name", ← Ty.fromJson? (← j.getObjVal? "type"))

private def fieldsFromJson? (j : Json) : Except String (List Field) := do
  (← list j "fields").mapM fun f => do
    let (name, type) ← typed f
    return ({ name, type } : Field)

private def typeDeclFromJson? (earlier : List TypeDecl) (j : Json) : Except String TypeDecl := do
  match ← str j "kind" with
  | "record" => return .record (← str j "name") (← fieldsFromJson? j)
  | "union" => return .union (← str j "name") (← str j "tag") (← (← list j "variants").mapM fieldsFromJson?)
  | "brand" =>
    let check ← match ← j.getObjVal? "check" with
      | .null => pure none
      | c => do pure (some (← str c "param", ← exprFromJson? earlier (← c.getObjVal? "predicate")))
    return .brand (← str j "name") (← Ty.fromJson? (← j.getObjVal? "base")) check
  | k => throw s!"unknown type declaration kind \"{k}\""

private def functionFromJson? (types : List TypeDecl) (j : Json) : Except String Function := do
  let params ← (← list j "params").mapM fun p => do
    let (name, type) ← typed p
    return ({ name, type } : Param)
  return {
    name := ← str j "name"
    params
    result := ← Ty.fromJson? (← j.getObjVal? "result")
    body := ← exprFromJson? types (← j.getObjVal? "body") }

def Module.fromJson? (j : Json) : Except String Module := do
  let version ← (← j.getObjVal? "version").getNat?
  unless version == 4 do throw s!"unsupported AST version {version}"
  let types ← (← list j "types").foldlM (fun earlier t => do return earlier ++ [← typeDeclFromJson? earlier t]) []
  return {
    version
    source := ← str j "source"
    types
    functions := ← (← list j "functions").mapM (functionFromJson? types) }

def Module.load (path : System.FilePath) : IO Module := do
  let text ← try IO.FS.readFile path catch e => throw (IO.userError s!"{path}: {e}")
  match Lean.Json.parse text >>= Module.fromJson? with
  | .ok m => pure m
  | .error message => throw (IO.userError s!"{path}: {message}")

def Function.toFunDecl (f : Function) : Semantics.FunDecl := ⟨f.name, f.params.map (·.name), f.body.erase⟩

end Ast
