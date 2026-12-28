import Lean
import Semantics.Core

/-! Reads the frontend's AST JSON, version 6, as `docs/ast-schema.md` specifies. -/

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
  /-- A type parameter of the enclosing function or type declaration. -/
  | typeVar (name : String)
  | function (params : List Ty) (result : Ty)
  /-- What the standard library's `uncons` returns for a non-empty array: `{ head, tail }`. -/
  | uncons (element : Ty)
  /-- A generic record or union `head` applied to `args`, which are never empty: `Pair<bigint, Spend>`. -/
  | app (head : Ty) (args : List Ty)
  /-- A text id: a string that is only held, passed on and compared for equality. -/
  | text
  /-- Fixed text: one of the values its declaration lists. -/
  | choice (name : String)
  deriving Repr, BEq

/-- `Semantics.Expr` plus what the translator needs and erasing drops: a `let`'s value type, a record's or fixed value's
type name, brand casts, the source forms of `match`, `T | null`, `Result`, `divide`, `size`, `entries`,
array literals and record updates, the type `equals` compares at, and the value type of `emptyMap`. -/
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
  /-- `type` names the choice a fixed value belongs to. A tag, and a text id in a random program, has none. -/
  | str (s : String) (type : Option String := none)
  | null
  | and (a b : Expr)
  | or (a b : Expr)
  | not (a : Expr)
  /-- `tagField` is not a key of the JSON: the reader copies it from the union's declaration. Without one, `union`
  names a choice and the variable itself is compared. -/
  | match_ (x union : String) (tagField : Option String) (arms : List (Tag × Expr)) (default : Option Expr)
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
  | closure (f : String) (captures : List String)
  | apply (fn : Expr) (args : List Expr)
  | array (items : List Expr)
  /-- `{ ...record, f: v }`. `declared` is not a key of the JSON: the reader copies the record type's field
  names, in declared order, from its declaration. -/
  | update (record type : String) (declared : List String) (fields : List (String × Expr))
  | uncons (xs : Expr)
  | every (xs : Expr) (item : String) (body : Expr)
  /-- `array.some(…)`, named as `Semantics.Expr.any` is: `some` would shadow `Option.some` in this namespace. -/
  | any (xs : Expr) (item : String) (body : Expr)
  deriving Repr, Inhabited

private def tagValue : Tag → Semantics.Expr
  | .str s => .str s
  | .bool b => .bool b

/-- An array literal as one-item arrays joined by `concat`: the form the array-spread lemmas rewrite. -/
private def arrayLiteral : List Semantics.Expr → Semantics.Expr
  | [] => .array []
  | [a] => .array [a]
  | a :: rest => .concat (.array [a]) (arrayLiteral rest)

/-- Every declared field of an `update`, in declared order: its override, or the field read from `record`. -/
private def updateFields (record : String) (overrides : List (String × Semantics.Expr)) (declared : List String) :
    List (String × Semantics.Expr) :=
  declared.map fun f => (f, (overrides.lookup f).getD (.field (.var record) f))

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
  | .str s _ => .str s
  | .null => .null
  | .and a b => .and a.erase b.erase
  | .or a b => .or a.erase b.erase
  | .not a => .not a.erase
  | .match_ x _ tagField arms default =>
    Expr.eraseArms (tagField.elim (.var x) (.field (.var x) ·)) arms (Expr.eraseDefault default)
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
  | .closure f captures => .closure f captures
  | .apply fn args => .apply fn.erase (Expr.eraseArgs args)
  | .array items => arrayLiteral (Expr.eraseArgs items)
  | .update r _ declared fields => .record (updateFields r (Expr.eraseFields fields) declared)
  | .uncons xs => .uncons xs.erase
  | .every xs item body => .every xs.erase item body.erase
  | .any xs item body => .any xs.erase item body.erase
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

/-- The Lean constructor a union variant with this tag, or a choice's value, renders to and is checked against: the
exact text, which generated code quotes where Lean needs it. -/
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
  /-- Fixed text: at least two values, no two the same. -/
  | choice (name : String) (values : List String)
  /-- A generic record or union: `decl` with its type parameters, which are never empty. -/
  | generic (typeParams : List String) (decl : TypeDecl)
  deriving Repr

def TypeDecl.name : TypeDecl → String
  | .record name _ | .union name .. | .brand name .. | .choice name _ => name
  | .generic _ d => d.name

/-- The declaration without its type parameters. -/
def TypeDecl.body : TypeDecl → TypeDecl
  | .generic _ d => d.body
  | d => d

def TypeDecl.typeParams : TypeDecl → List String
  | .generic ps _ => ps
  | _ => []

structure Param where
  name : String
  type : Ty
  deriving Repr

inductive RecursionKind where
  | union
  | uncons
  | countdown
  deriving Repr, BEq

/-- The parameter every self call decreases, and how. -/
structure Recursion where
  kind : RecursionKind
  param : String
  deriving Repr

/-- A lambda lifted out of `parent`: its first parameters are `captures`. -/
structure Lifted where
  parent : String
  captures : List String
  deriving Repr

structure Function where
  name : String
  params : List Param
  result : Ty
  body : Expr
  typeParams : List String := []
  recursion : Option Recursion := none
  lifted : Option Lifted := none
  deriving Repr

/-- An imported function: its type, without a body. -/
structure Signature where
  name : String
  params : List Param
  result : Ty
  typeParams : List String := []
  deriving Repr

/-- Every declaration of a module this one imports, directly or transitively. -/
structure Import where
  source : String
  module : String
  types : List TypeDecl
  functions : List Signature
  /-- The last import does not hold this one's functions, so the module's table adds them. -/
  joined : Bool := false
  deriving Repr

structure Module where
  version : Nat
  source : String
  types : List TypeDecl
  functions : List Function
  /-- In dependency order: a module after every module it imports. -/
  imports : List Import := []
  deriving Repr

private def str (j : Json) (key : String) : Except String String := do
  (← j.getObjVal? key).getStr?

private def list (j : Json) (key : String) : Except String (List Json) := do
  return (← (← j.getObjVal? key).getArr?).toList

/-- A list key new in version 5, which writers omit when empty: a missing key reads as `[]`. -/
private def optList (j : Json) (key : String) : Except String (List Json) :=
  match j.getObjVal? key with
  | .ok v => do return (← v.getArr?).toList
  | .error _ => pure []

private def optBool (j : Json) (key : String) : Except String Bool :=
  match j.getObjVal? key with
  | .ok v => v.getBool?
  | .error _ => pure false

private def optNames (j : Json) (key : String) : Except String (List String) := do
  (← optList j key).mapM (·.getStr?)

/-- An optional key whose empty value is `null`: missing or `null` reads as `none`. -/
private def optObj (j : Json) (key : String) : Option Json :=
  match j.getObjVal? key with
  | .ok .null | .error _ => none
  | .ok v => some v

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
  | "bin", "min" => pure .min
  | "bin", "max" => pure .max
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
  let named (head : Ty) : Except String Ty := do
    match ← (← optList j "args").mapM Ty.fromJson? with
    | [] => pure head
    | args => pure (.app head args)
  match ← str j "kind" with
  | "int" => pure .int
  | "bool" => pure .bool
  | "text" => pure .text
  | "choice" => return .choice (← str j "name")
  | "record" => named (.record (← str j "name"))
  | "union" => named (.union (← str j "name"))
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
  | "typeVar" => return .typeVar (← str j "name")
  | "function" => return .function (← (← list j "params").mapM Ty.fromJson?) (← Ty.fromJson? (← j.getObjVal? "result"))
  | "uncons" => return .uncons (← Ty.fromJson? (← j.getObjVal? "element"))
  | k => throw s!"unknown type kind \"{k}\""

/-- Finds a declaration and the declarations its fields may name: those before it, and a union itself, whose
variants may hold it. Resolving among those only keeps a record that names itself, or a later type, from
looping: the schema declares every type before its use, except a union in its own variants. -/
def resolve (name : String) : List TypeDecl → Option (TypeDecl × List TypeDecl)
  | [] => none
  | d :: rest =>
    if d.name == name then some (d, if d.body matches .union .. then [d] else [])
    else (resolve name rest).map fun (found, before) => (found, d :: before)

/-- Whether `type` names the record or union `name` anywhere inside it. -/
partial def Ty.mentions (name : String) : Ty → Bool
  | .record n | .union n => n == name
  | .array t | .nullable t | .orderedMap t | .entry t | .uncons t => t.mentions name
  | .result v e => v.mentions name || e.mentions name
  | .function ps r => ps.any (·.mentions name) || r.mentions name
  | .app h args => h.mentions name || args.any (·.mentions name)
  | .int | .bool | .text | .choice _ | .brand _ | .library _ | .literal _ | .typeVar _ => false

/-- Whether a union's variants name the union `name` itself in a field. -/
def recursiveUnion (name : String) (variants : List (List Field)) : Bool :=
  variants.any (·.any (·.type.mentions name))

/-- The suffix of the encoder the translator writes for a recursive union, `<T>.encode__`, which the statement checker
names instead of synthesizing the union's `Encode` instance. -/
def encoderSuffix : String := "encode__"

/-- The encoder the translator writes for the recursive union `typeName`. -/
def encoderName (typeName : Lean.Name) : Lean.Name := Lean.Name.mkStr typeName encoderSuffix

private def tagShapeValue : Tag → Semantics.Value
  | .str s => .str s
  | .bool b => .bool b

private def notDeclared (name what : String) : Except String α :=
  throw s!"equals at \"{name}\": not a {what} declared before it"

/-- The shape `equals` compares values of `type` by, from the declarations `types`. `vars` are the shapes bound
to the type parameters of the generic declaration whose fields are being read: a type argument is shaped where it
is written, so it may name a type its generic declaration cannot see. -/
partial def shapeIn (types : List TypeDecl) (vars : List (String × Semantics.Shape)) (type : Ty) :
    Except String Semantics.Shape := do
  let fieldShapes (before : List TypeDecl) (bound : List (String × Semantics.Shape)) (fields : List Field) :
      Except String (List (String × Semantics.Shape)) :=
    fields.mapM fun f => do return (f.name, ← shapeIn before bound f.type)
  let entry (value : Ty) : Except String Semantics.Shape := do
    return .record [("key", .scalar), ("value", ← shapeIn types vars value)]
  let declared (name what : String) (args : List Ty) :
      Except String (TypeDecl × List TypeDecl × List (String × Semantics.Shape)) := do
    let some (d, before) := resolve name types | notDeclared name what
    unless d.typeParams.length == args.length do
      throw s!"equals at \"{name}\": {args.length} type arguments for {d.typeParams.length} type parameters"
    return (d.body, before, d.typeParams.zip (← args.mapM (shapeIn types vars)))
  let record (name : String) (args : List Ty) : Except String Semantics.Shape := do
    match ← declared name "record" args with
    | (.record _ fields, before, bound) => return .record (← fieldShapes before bound fields)
    | _ => notDeclared name "record"
  let union (name : String) (args : List Ty) : Except String Semantics.Shape := do
    match ← declared name "union" args with
    | (.union _ tag variants, before, bound) => do
      if recursiveUnion name variants then throw s!"equals at \"{name}\": a recursive union"
      let shapes ← variants.mapM fun fields => do
        let some t := variantTag tag fields | throw s!"equals at \"{name}\": a variant has no literal tag field \"{tag}\""
        return (tagShapeValue t, ← fieldShapes before bound (fields.filter (·.name != tag)))
      return .union tag shapes
    | _ => notDeclared name "union"
  match type with
  | .int | .bool | .text | .literal _ | .library "NonZero" => pure .scalar
  | .brand name => match resolve name types with
    | some (.brand .., _) => pure .scalar
    | _ => notDeclared name "brand"
  | .choice name => match resolve name types with
    | some (.choice .., _) => pure .scalar
    | _ => notDeclared name "choice"
  | .record name => record name []
  | .union name => union name []
  | .app (.record name) args => record name args
  | .app (.union name) args => union name args
  | .app .. => throw "equals at a type application whose head is not a record or a union"
  | .typeVar name => match vars.lookup name with
    | some s => pure s
    | none => throw s!"equals at type parameter \"{name}\", whose shape is not known"
  | .function .. => throw "equals at a function type"
  | .uncons t => do
    let s ← shapeIn types vars t
    return .record [("head", s), ("tail", .array s)]
  | .array t => return .array (← shapeIn types vars t)
  | .nullable t => return .nullable (← shapeIn types vars t)
  | .result v e =>
    return .union "ok" [(.bool true, [("value", ← shapeIn types vars v)]), (.bool false, [("error", ← shapeIn types vars e)])]
  | .library "DivisionByZero" => pure (.record [("kind", .scalar)])
  | .library name => throw s!"unknown library type \"{name}\""
  | .orderedMap v => return .array (← entry v)
  | .entry v => entry v

def shapeOf (types : List TypeDecl) (type : Ty) : Except String Semantics.Shape :=
  shapeIn types [] type

/-- `types` are the declarations read so far: a `match` takes its tag field from its union's. -/
partial def exprFromJson? (types : List TypeDecl) (j : Json) : Except String Expr := do
  let sub (key : String) : Except String Expr := do exprFromJson? types (← j.getObjVal? key)
  match ← str j "kind" with
  | "int" => return .int (← parseInt (← str j "value"))
  | "bool" => return .bool (← (← j.getObjVal? "value").getBool?)
  | "str" =>
    let value ← str j "value"
    let some type := optObj j "type" | return .str value
    let name ← type.getStr?
    let some (.choice _ values) := types.find? (·.name == name) | throw s!"\"{name}\" is not a choice declared before its value"
    unless values.contains value do throw s!"{repr value} is not a value of \"{name}\""
    return .str value (some name)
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
    let (tagField, values) ← match (types.find? (·.name == union)).map TypeDecl.body with
      | some (.union _ tagField _) => pure (some tagField, none)
      | some (.choice _ values) => pure (none, some values)
      | _ => throw s!"match on \"{x}\": \"{union}\" is not a union or a choice declared before it"
    let arms ← (← list j "arms").mapM fun a => do
      let tag ← tagFromJson? (← a.getObjVal? "tag")
      if let some values := values then
        unless values.any (tag == .str ·) do throw s!"match on \"{x}\": {repr tag} is not a value of \"{union}\""
      return (tag, ← exprFromJson? types (← a.getObjVal? "body"))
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
  | "closure" => return .closure (← str j "fn") (← (← list j "captures").mapM (·.getStr?))
  | "apply" => return .apply (← sub "fn") (← (← list j "args").mapM (exprFromJson? types))
  | "array" => return .array (← (← list j "items").mapM (exprFromJson? types))
  | "update" =>
    let .var record ← sub "record" | throw "update: its record is not a variable"
    let type ← str j "type"
    let some (.record _ declared) := (types.find? (·.name == type)).map TypeDecl.body
      | throw s!"update of \"{type}\": not a record declared before it"
    let fields ← (← list j "fields").mapM fun f => do return (← str f "name", ← exprFromJson? types (← f.getObjVal? "value"))
    let declaredNames := declared.map (·.name)
    let overridden := fields.map (·.1)
    -- Erasing fills every declared field, so an unknown, repeated or reordered field would be dropped or moved.
    unless declaredNames.filter (overridden.contains ·) == overridden do
      throw s!"update of \"{type}\": fields {overridden} are not distinct fields of it in declared order"
    return .update record type declaredNames fields
  | "uncons" => return .uncons (← sub "array")
  | "every" => return .every (← sub "array") (← str j "item") (← sub "body")
  | "some" => return .any (← sub "array") (← str j "item") (← sub "body")
  | k => throw s!"unknown expression kind \"{k}\""

private def typed (j : Json) : Except String (String × Ty) := do
  return (← str j "name", ← Ty.fromJson? (← j.getObjVal? "type"))

private def fieldsFromJson? (j : Json) : Except String (List Field) := do
  (← list j "fields").mapM fun f => do
    let (name, type) ← typed f
    return ({ name, type } : Field)

private def typeDeclFromJson? (earlier : List TypeDecl) (j : Json) : Except String TypeDecl := do
  let typeParams ← optNames j "typeParams"
  let generic (decl : TypeDecl) : TypeDecl := if typeParams.isEmpty then decl else .generic typeParams decl
  match ← str j "kind" with
  | "record" => return generic (.record (← str j "name") (← fieldsFromJson? j))
  | "union" => return generic (.union (← str j "name") (← str j "tag") (← (← list j "variants").mapM fieldsFromJson?))
  | "brand" =>
    let name ← str j "name"
    unless typeParams.isEmpty do throw s!"brand \"{name}\" has type parameters"
    let check ← match ← j.getObjVal? "check" with
      | .null => pure none
      | c => do pure (some (← str c "param", ← exprFromJson? earlier (← c.getObjVal? "predicate")))
    return .brand name (← Ty.fromJson? (← j.getObjVal? "base")) check
  | "choice" =>
    let name ← str j "name"
    unless typeParams.isEmpty do throw s!"choice \"{name}\" has type parameters"
    let values ← (← list j "values").mapM (·.getStr?)
    if values.length < 2 then throw s!"choice \"{name}\" has fewer than two values"
    if let some v := values.find? (values.count · > 1) then throw s!"choice \"{name}\" lists {repr v} more than once"
    return .choice name values
  | k => throw s!"unknown type declaration kind \"{k}\""

/-- Each declaration reads the names in `earlier` and the declarations before it in `js`. -/
private def declsFromJson? (earlier : List TypeDecl) (js : List Json) : Except String (List TypeDecl) :=
  js.foldlM (fun done t => do return done ++ [← typeDeclFromJson? (earlier ++ done) t]) []

private def paramsFromJson? (j : Json) : Except String (List Param) := do
  (← list j "params").mapM fun p => do
    let (name, type) ← typed p
    return ({ name, type } : Param)

/-- The parameter's type must be one its kind can decrease: Lean's termination check is the real proof, this keeps
a mislabelled function from reaching it. -/
private def recursionFromJson? (params : List Param) (j : Json) : Except String Recursion := do
  let kindName ← str j "kind"
  let kind : RecursionKind ← match kindName with
    | "union" => pure .union
    | "uncons" => pure .uncons
    | "countdown" => pure .countdown
    | k => throw s!"unknown recursion kind \"{k}\""
  let param ← str j "param"
  let some p := params.find? (·.name == param) | throw s!"recursion on \"{param}\", which is not a parameter"
  let fits := match kind, p.type with
    | .union, .union _ | .union, .app (.union _) _ | .uncons, .array _ | .countdown, .int => true
    | _, _ => false
  unless fits do throw s!"recursion on \"{param}\": a {kindName} recursion cannot decrease a parameter of its type"
  return { kind, param }

private def liftedFromJson? (params : List Param) (j : Json) : Except String Lifted := do
  let parent ← str j "parent"
  let captures ← (← list j "captures").mapM (·.getStr?)
  unless (params.map (·.name)).take captures.length == captures do
    throw s!"lambda lifted from \"{parent}\": captures {captures} are not its first parameters"
  return { parent, captures }

private def functionFromJson? (types : List TypeDecl) (j : Json) : Except String Function := do
  let params ← paramsFromJson? j
  return {
    name := ← str j "name"
    typeParams := ← optNames j "typeParams"
    params
    result := ← Ty.fromJson? (← j.getObjVal? "result")
    recursion := ← (optObj j "recursion").mapM (recursionFromJson? params)
    lifted := ← (optObj j "lifted").mapM (liftedFromJson? params)
    body := ← exprFromJson? types (← j.getObjVal? "body") }

private def signatureFromJson? (j : Json) : Except String Signature := do
  return {
    name := ← str j "name"
    typeParams := ← optNames j "typeParams"
    params := ← paramsFromJson? j
    result := ← Ty.fromJson? (← j.getObjVal? "result") }

/-- `earlier` are the types of the imports listed before this one, which are the only ones it can import. -/
private def importFromJson? (earlier : List TypeDecl) (j : Json) : Except String Import := do
  return {
    source := ← str j "source"
    module := ← str j "module"
    types := ← declsFromJson? earlier (← list j "types")
    functions := ← (← list j "functions").mapM signatureFromJson?
    joined := (← optBool j "joined") }

/-- The frontend declares a top-level name once across a module and its imports (S116). Rejecting a repeat keeps
the order a name is looked up in from ever deciding what it means. -/
private def unique (what : String) (names : List String) : Except String Unit := do
  if let some n := names.find? (names.count · > 1) then throw s!"{what} \"{n}\" is declared more than once"

def Module.fromJson? (j : Json) : Except String Module := do
  let version ← (← j.getObjVal? "version").getNat?
  unless version == 6 do throw s!"unsupported AST version {version}"
  let imports ← (← optList j "imports").foldlM
    (fun done i => do return done ++ [← importFromJson? (done.flatMap (·.types)) i]) []
  let imported := imports.flatMap (·.types)
  let types ← declsFromJson? imported (← list j "types")
  unique "type" ((imported ++ types).map TypeDecl.name)
  let functions ← (← list j "functions").mapM (functionFromJson? (imported ++ types))
  unique "function" (imports.flatMap (·.functions.map (·.name)) ++ functions.map (·.name))
  return { version, source := ← str j "source", types, functions, imports }

def Module.load (path : System.FilePath) : IO Module := do
  let text ← try IO.FS.readFile path catch e => throw (IO.userError s!"{path}: {e}")
  match Lean.Json.parse text >>= Module.fromJson? with
  | .ok m => pure m
  | .error message => throw (IO.userError s!"{path}: {message}")

def Function.toFunDecl (f : Function) : Semantics.FunDecl := ⟨f.name, f.params.map (·.name), f.body.erase⟩

end Ast
