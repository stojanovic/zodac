import Lean
import Semantics
import Ast.Json
import StatementCheck.Replay

/-!
Decides whether each function's equivalence theorem is reported proven. The expected statement is
built from the frontend's AST JSON alone (encoders, binder types), never from the generated
definitions; the one generated constant it names, the module's `table`, must first be the AST's
functions to the kernel. The Lean kernel alone decides whether the theorem proves it: once for the
statement, and once by replaying the proof and everything it depends on outside the toolchain.
-/

open Lean Meta

deriving instance Lean.ToExpr for Semantics.BinOp
deriving instance Lean.ToExpr for Semantics.Value
deriving instance Lean.ToExpr for Semantics.Shape
deriving instance Lean.ToExpr for Semantics.Expr
deriving instance Lean.ToExpr for Semantics.FunDecl

namespace StatementCheck

structure Verdict where
  name : String
  status : String
  reasons : List String
  deriving Repr, BEq

structure Namespaces where
  defs : Name
  theorems : Name
  /-- The Lean module that has to declare what an import of this name holds. Only the tests have a module elsewhere. -/
  moduleOf : String → Name := String.toName

private def verdict (name : String) (reasons : List String) : Verdict :=
  { name, status := if reasons.isEmpty then "proven" else "rejected", reasons }

def tableName (defs : Name) : Name := Name.mkStr defs "table"

/-- What a module's types mean in Lean: every declaration, its imports' first, with the namespace each was rendered
in; the type parameters in scope with their `Encode` instances; and the table a statement calls through. -/
structure Scope where
  defs : Name
  types : List Ast.TypeDecl := []
  homes : List (String × Name) := []
  vars : List (String × Expr × Expr) := []
  /-- A recursive union's encoder while its `Encode` instance is checked against the AST. -/
  selves : List (String × Expr) := []
  table : Expr := mkConst (tableName defs)

def Scope.ofModule (ast : Ast.Module) (defs : Name) : Scope where
  defs
  types := ast.imports.flatMap (·.types) ++ ast.types
  homes := ast.imports.flatMap fun i => i.types.map fun t => (t.name, i.module.toName)

def Scope.typeName (s : Scope) (n : String) : Name := Name.mkStr ((s.homes.lookup n).getD s.defs) n

/-- The Lean type the translation must give an AST type. A `literal` has none, and the checker states no type for
`uncons`, a generic application or a type parameter out of scope, so they map to a constant no module declares:
the kernel then rejects whatever holds it, and `encoder` throws on it. -/
partial def typeIn (s : Scope) : Ast.Ty → Expr
  | .int => mkConst ``Int
  | .bool => mkConst ``Bool
  | .text => mkConst ``String
  | .record n | .union n | .brand n | .choice n => mkConst (s.typeName n)
  | .array t => mkApp (mkConst ``List [Level.zero]) (typeIn s t)
  | .nullable t => mkApp (mkConst ``Option [Level.zero]) (typeIn s t)
  | .result v e => mkApp2 (mkConst ``Except [Level.zero, Level.zero]) (typeIn s e) (typeIn s v)
  | .library "NonZero" => mkConst ``Semantics.NonZero
  | .library "DivisionByZero" => mkConst ``Semantics.DivisionByZero
  | .orderedMap v => mkApp (mkConst ``Semantics.IntMap) (typeIn s v)
  | .entry v => mkApp2 (mkConst ``Prod [Level.zero, Level.zero]) (mkConst ``Int) (typeIn s v)
  | .typeVar n => match s.vars.lookup n with
    | some (t, _) => t
    | none => mkConst `StatementCheck.noLeanType
  | .function ps r => ps.foldr (fun p body => .forallE `a (typeIn s p) body .default) (typeIn s r)
  | .library _ | .literal _ | .uncons _ | .app .. => mkConst `StatementCheck.noLeanType

/-- Whether a value of the type can hold a function, which has no `encode`. A union may name itself, so `seen`
holds the declarations already being read. -/
private partial def holdsFunction (types : List Ast.TypeDecl) (seen : List String) : Ast.Ty → Bool
  | .function .. => true
  | .record n | .union n =>
    !seen.contains n && match (types.find? (·.name == n)).map Ast.TypeDecl.body with
      | some (.record _ fields) => fields.any (holdsFunction types (n :: seen) ·.type)
      | some (.union _ _ variants) => variants.any (·.any (holdsFunction types (n :: seen) ·.type))
      | _ => false
  | .array t | .nullable t | .orderedMap t | .entry t | .uncons t => holdsFunction types seen t
  | .result v e => holdsFunction types seen v || holdsFunction types seen e
  | .app h args => holdsFunction types seen h || args.any (holdsFunction types seen)
  | .int | .bool | .text | .choice _ | .brand _ | .library _ | .literal _ | .typeVar _ => false

private def kernelDefEq (a b : Expr) : MetaM Bool := do
  match Lean.Kernel.isDefEq (← getEnv) {} a b with
  | .ok result => pure result
  | .error _ => pure false

private def predicateOperand (param : String) (x : Expr) : Ast.Expr → MetaM Expr
  | .var n => if n == param then pure x else throwError "a brand check reads {n}, which is not its parameter {param}"
  | .int n => pure (toExpr n)
  | e => throwError "a brand check compares {repr e}, which is neither its parameter nor an integer literal"

/-- `rel Int inst a b` with the order instance named, never synthesized: an `LT Int` or `LE Int` instance that
the proof's imports declare would otherwise decide what the AST's comparison means. -/
private def intOrder (rel inst : Name) (a b : Expr) : Expr :=
  mkApp4 (mkConst rel [.zero]) (mkConst ``Int) (mkConst inst) a b

/-- The proposition a checked brand's AST predicate states about `x`. -/
private def predicateProp (param : String) (x : Expr) : Ast.Expr → MetaM Expr
  | .bin op a b => do
    let a ← predicateOperand param x a
    let b ← predicateOperand param x b
    match op with
    | .lt => return intOrder ``LT.lt ``Int.instLTInt a b
    | .le => return intOrder ``LE.le ``Int.instLEInt a b
    | .gt => return intOrder ``GT.gt ``Int.instLTInt a b
    | .ge => return intOrder ``GE.ge ``Int.instLEInt a b
    | .eq => mkEq a b
    | .ne => mkAppM ``Ne #[a, b]
    | op => throwError "a brand check uses {repr op}, which is not a comparison"
  | .and a b => return mkApp2 (mkConst ``And) (← predicateProp param x a) (← predicateProp param x b)
  | .or a b => return mkApp2 (mkConst ``Or) (← predicateProp param x a) (← predicateProp param x b)
  | .not a => return mkApp (mkConst ``Not) (← predicateProp param x a)
  | e => throwError "a brand check holds {repr e}, which is not a comparison, `&&`, `||` or `!`"

/-- `fun param => predicate` over the brand's base type, built from the AST alone. -/
private def brandPredicate (base : Expr) (check : String × Ast.Expr) : MetaM Expr :=
  withLocalDeclD (Name.mkSimple check.1) base fun x => do mkLambdaFVars #[x] (← predicateProp check.1 x check.2)

private def ctorNames (ctors : List Name) : String :=
  ", ".intercalate (ctors.map fun | .str _ s => s | n => toString n)

/-- Whether the type `name` is an inductive type in `Type` with exactly these constructors, in this order, each taking
exactly these fields. -/
private def inductiveReason (s : Scope) (name : String) (ctors : List (String × List Ast.Field)) : MetaM (Option String) := do
  let env ← getEnv
  let u := s.typeName name
  let head := s!"structure {u} differs from the AST: "
  let some (.inductInfo i) := env.find? u | return some s!"{head}it is not an inductive type"
  unless i.numParams == 0 && i.numIndices == 0 && i.levelParams.isEmpty && !i.isUnsafe && (← kernelDefEq i.type (mkSort Level.one)) do
    return some s!"{head}it is not an inductive type in `Type` with no parameters or indices"
  let expected := ctors.map (Name.mkStr u ·.1)
  if i.ctors != expected then return some s!"{head}constructors {ctorNames i.ctors}, expected {ctorNames expected}"
  for (c, _, fields) in expected.zip ctors do
    let type := fields.foldr (fun f body => .forallE (Name.mkSimple f.name) (typeIn s f.type) body .default) (mkConst u)
    let sameType ← match env.find? c with
      | some info => kernelDefEq info.type type
      | none => pure false
    unless sameType do return some s!"{head}constructor {c} has different fields"
  return none

private def structureReason (s : Scope) (t : Ast.TypeDecl) : MetaM (Option String) := do
  let env ← getEnv
  let name := s.typeName t.name
  let head := s!"structure {name} differs from the AST: "
  match t with
  | .union n tag variants =>
    -- An inductive with no constructors would make every statement over it hold vacuously.
    if variants.isEmpty then return some s!"{head}a union with no variants has no values to quantify over"
    let some tags := variants.mapM (Ast.variantTag tag) | return some s!"{head}a variant has no literal tag field {tag}"
    inductiveReason s n ((tags.map (·.ctorName)).zip (variants.map (·.filter (·.name != tag))))
  | .choice n values =>
    if values.isEmpty then return some s!"{head}a choice with no values has none to quantify over"
    inductiveReason s n (values.map (·, []))
  | .brand _ base none =>
    if ← kernelDefEq (mkConst name) (typeIn s base) then return none
    return some s!"{head}it is not its base type"
  -- A stronger predicate in Lean would let the theorem quantify over fewer inputs than TypeScript accepts.
  | .brand _ base (some check) =>
    if ← kernelDefEq (mkConst name) (← mkAppM ``Subtype #[← brandPredicate (typeIn s base) check]) then return none
    return some s!"{head}it is not the subtype of its base type that its check defines"
  | .record n fields =>
    -- Checked even for a record with no fields, whose field lists would otherwise match any constant.
    unless isStructure env name do return some s!"{head}it is not a structure"
    let actual := (getStructureFields env name).toList
    let expected := fields.map (Name.mkSimple ·.name)
    if actual != expected then
      return some s!"{head}fields {", ".intercalate (actual.map toString)}, expected {", ".intercalate (fields.map (·.name))}"
    for (f, i) in fields.zipIdx do
      let projection := Expr.forallE `self (mkConst name) (typeIn s f.type) .default
      let sameType ← match env.find? (Name.mkStr name f.name) with
        | some info => kernelDefEq info.type projection
        | none => pure false
      unless sameType do return some s!"{head}field {f.name} has a different type"
      -- Properties read a field by this name, so it has to be the field the encoding reads by position.
      unless ← kernelDefEq (mkConst (Name.mkStr name f.name)) (.lam `self (mkConst name) (.proj name i (.bvar 0)) .default) do
        return some s!"{head}{f.name} reads another field"
    -- What a structure's fields are is recorded beside the type, by the module. The constructor is what the kernel knows.
    inductiveReason s n [("mk", fields)]
  | .generic .. => return some s!"{head}a generic declaration has no Lean form the checker states"

private def encodeBy (type inst : Expr) : Expr := mkApp2 (mkConst ``Semantics.Encode.encode) type inst

private def encodeWith (type inst : Name) : Expr := encodeBy (mkConst type) (mkConst inst)

private def valueType : Expr := mkConst ``Semantics.Value

private def boolValue (b : Bool) : Expr := mkApp (mkConst ``Semantics.Value.bool) (toExpr b)

private def tagValue : Ast.Tag → Expr
  | .str s => mkApp (mkConst ``Semantics.Value.str) (mkStrLit s)
  | .bool b => boolValue b

private def recordValue (pairs : List (String × Expr)) : MetaM Expr := do
  let items ← pairs.mapM fun (name, value) => mkAppM ``Prod.mk #[mkStrLit name, value]
  let pairType ← mkAppM ``Prod #[mkConst ``String, valueType]
  return mkApp (mkConst ``Semantics.Value.record) (← mkListLit pairType items)

private def valueMotive (type : Expr) : Expr := .lam `x type valueType .default

/-- `fun x => <the minor of x's constructor>` for an inductive type that does not hold itself. It uses the recursor, which
the kernel makes with the type. `casesOn` is an ordinary definition, so a module could declare one that swaps cases. -/
private def byConstructor (type : Name) (minors : List Expr) : Expr :=
  mkAppN (mkConst (Name.mkStr type "rec") [Level.one]) (#[valueMotive (mkConst type)] ++ minors.toArray)

/-- Each field with its value in the record `x`, read by the kernel's own projection: `T.f` is an ordinary definition, so a
module could declare one that reads another field. -/
private def fieldsOf (type : Name) (fields : List Ast.Field) (x : Expr) : List (Ast.Field × Expr) :=
  fields.zipIdx.map fun (f, i) => (f, .proj type i x)

private def declared (types : List Ast.TypeDecl) (n : String) : MetaM (Ast.TypeDecl × List Ast.TypeDecl) := do
  let some decl := types.find? (·.name == n) | throwError "type {n} is not declared before its use in the AST"
  return (decl, types.takeWhile (·.name != n))

/-- `fun x => encode x` for an AST type, built from the AST and the trusted `Semantics` instances only.
A declared type may name only types declared before it, so a cyclic AST throws instead of looping. A union that
names itself encodes through its `Encode` instance once the kernel finds that instance encodes each constructor as
the AST's fields do: on an inductive type, those equations leave one function. -/
private partial def encoder (s : Scope) (types : List Ast.TypeDecl) : Ast.Ty → MetaM Expr
  | .int => pure (encodeWith ``Int ``Semantics.instEncodeInt)
  | .bool => pure (encodeWith ``Bool ``Semantics.instEncodeBool)
  | .text => pure (encodeWith ``String ``Semantics.instEncodeString)
  | .choice n => do
    let (.choice _ values, _) ← declared types n | throwError "type {n} is not a choice"
    return byConstructor (s.typeName n) (values.map fun v => tagValue (.str v))
  | .library "DivisionByZero" => pure (encodeWith ``Semantics.DivisionByZero ``Semantics.instEncodeDivisionByZero)
  | .library "NonZero" => do
    let int ← encoder s types .int
    withLocalDeclD `n (mkConst ``Semantics.NonZero) fun n => do
      mkLambdaFVars #[n] (mkApp int (← mkAppM ``Subtype.val #[n]))
  | .typeVar n => do
    let some (t, inst) := s.vars.lookup n | throwError "type parameter {n} is not in scope"
    return encodeBy t inst
  | .array t => do
    let item ← encoder s types t
    withLocalDeclD `xs (typeIn s (.array t)) fun xs => do
      mkLambdaFVars #[xs] (mkApp (mkConst ``Semantics.Value.array) (← mkAppM ``List.map #[item, xs]))
  | .nullable t => do
    let inner ← encoder s types t
    withLocalDeclD `o (typeIn s (.nullable t)) fun o => do
      mkLambdaFVars #[o] (← mkAppM ``Option.elim #[o, mkConst ``Semantics.Value.null, inner])
  | .result v e => do
    let value ← encoder s types v
    let error ← encoder s types e
    let okMinor ← withLocalDeclD `value (typeIn s v) fun x => do
      mkLambdaFVars #[x] (← recordValue [("ok", boolValue true), ("value", (mkApp value x).headBeta)])
    let errorMinor ← withLocalDeclD `error (typeIn s e) fun x => do
      mkLambdaFVars #[x] (← recordValue [("ok", boolValue false), ("error", (mkApp error x).headBeta)])
    let type := typeIn s (.result v e)
    withLocalDeclD `r type fun r => do
      let cases ← mkAppOptM ``Except.casesOn
        #[typeIn s e, typeIn s v, valueMotive type, r, errorMinor, okMinor]
      mkLambdaFVars #[r] cases
  | .record n => do
    let (.record _ fields, earlier) ← declared types n | throwError "type {n} is not a record"
    let r_ := s.typeName n
    withLocalDeclD `r (mkConst r_) fun r => do
      let pairs ← (fieldsOf r_ fields r).mapM fun (f, x) => do
        return (f.name, (mkApp (← encoder s earlier f.type) x).headBeta)
      mkLambdaFVars #[r] (← recordValue pairs)
  | .brand n => do
    let (.brand _ base check, earlier) ← declared types n | throwError "type {n} is not a brand"
    let enc ← encoder s earlier base
    let some check := check | return enc
    let predicate ← brandPredicate (typeIn s base) check
    withLocalDeclD `b (typeIn s (.brand n)) fun b => do
      mkLambdaFVars #[b] (mkApp enc (← mkAppOptM ``Subtype.val #[typeIn s base, predicate, b])).headBeta
  | .union n => do
    if let some self := s.selves.lookup n then return self
    let (.union _ tag variants, earlier) ← declared types n | throwError "type {n} is not a union"
    let variant (sc : Scope) (fields : List Ast.Field) : MetaM Expr := do
      unless fields.any (·.name == tag) do throwError "a variant of {n} has no tag field {tag}"
      let values := fields.filter (·.name != tag)
      let binders := values.toArray.map fun f => (Name.mkSimple f.name, fun _ => pure (typeIn s f.type))
      withLocalDeclsD binders fun xs => do
        let locals := values.map (·.name) |>.zip xs.toList
        let pairs ← fields.mapM fun f => do
          if f.name == tag then
            let .literal t := f.type | throwError "the tag field {tag} of {n} is not a literal"
            return (f.name, tagValue t)
          let some x := locals.lookup f.name | throwError "field {f.name} of {n} has no binder"
          return (f.name, (mkApp (← encoder sc earlier f.type) x).headBeta)
        mkLambdaFVars xs (← recordValue pairs)
    let type := typeIn s (.union n)
    unless Ast.recursiveUnion n variants do
      return byConstructor (s.typeName n) (← variants.mapM (variant s))
    -- The translator's named encoder when there is one: check-statements loads modules without their extensions, so
    -- it cannot synthesize instances. Either way the kernel checks below that the encoder encodes each constructor
    -- as the AST's fields do.
    let encoderName := Ast.encoderName (s.typeName n)
    let self ← if (← getEnv).contains encoderName then pure (mkConst encoderName)
      else pure (encodeBy type (← synthInstance (mkApp (mkConst ``Semantics.Encode) type)))
    for fields in variants do
      let some t := Ast.variantTag tag fields | throwError "a variant of {n} has no literal tag field {tag}"
      let c := Name.mkStr (s.typeName n) t.ctorName
      let minor ← variant { s with selves := (n, self) :: s.selves } fields
      let encoded ← forallTelescopeReducing (← getConstInfo c).type fun xs _ => do
        mkLambdaFVars xs (mkApp self (mkAppN (mkConst c) xs))
      unless ← kernelDefEq encoded minor do
        throwError "the Encode instance of {n} does not encode {c} as the AST's fields do"
    return self
  | .entry v => do
    let key ← encoder s types .int
    let value ← encoder s types v
    withLocalDeclD `e (typeIn s (.entry v)) fun e => do
      let pairs := [("key", (mkApp key (← mkAppM ``Prod.fst #[e])).headBeta), ("value", (mkApp value (← mkAppM ``Prod.snd #[e])).headBeta)]
      mkLambdaFVars #[e] (← recordValue pairs)
  | .orderedMap v => do
    let entry ← encoder s types (.entry v)
    withLocalDeclD `m (typeIn s (.orderedMap v)) fun m => do
      mkLambdaFVars #[m] (mkApp (mkConst ``Semantics.Value.array) (← mkAppM ``List.map #[entry, m]))
  | t => throwError "type {repr t} has no encoder: a literal appears only as a union's tag field"

private def encodeTerm (s : Scope) (type : Ast.Ty) (x : Expr) : MetaM Expr := do
  return (mkApp (← encoder s s.types type) x).headBeta

/-- A value as the table holds it, and as the Lean definitions hold it. -/
structure Side where
  value : Expr
  lean : Expr

private def mkAnd (a b : Expr) : Expr := mkApp2 (mkConst ``And) a b

/-- `∃ x, body` over the `Value` local `x`. -/
private def existsValue (x body : Expr) : MetaM Expr := do
  return mkApp2 (mkConst ``Exists [Level.one]) valueType (← mkLambdaFVars #[x] body)

private def andAll : List Expr → Expr
  | [] => mkConst ``True
  | [a] => a
  | a :: rest => mkAnd a (andAll rest)

mutual
/-- What `x.value` must be for `x.lean` of a type that holds a function: a function applies as the Lean function to
every encoded argument, and a record is its fields, each related by its own type. -/
private partial def relation (s : Scope) (x : Side) : Ast.Ty → MetaM Expr
  | .function ps r => do
    if (r :: ps).any (holdsFunction s.types []) then
      throwError "a function type whose parameters or result hold a function has no statement form"
    withLocalDeclsD (ps.toArray.map fun p => (`x, fun _ => pure (typeIn s p))) fun ys => do
      let args ← (ps.zip ys.toList).mapM fun (p, y) => encodeTerm s p y
      let result ← encodeTerm s r (mkAppN x.lean ys)
      mkForallFVars ys (mkApp4 (mkConst ``Semantics.Applies) s.table x.value (← mkListLit valueType args) result)
  | .record n => repBody s x n
  | t => throwError "type {repr t} holds a function, which has a statement form only as itself or in a record"

/-- `∃ ws, x.value = .record [...] ∧ ...`: a field with no function is its encoding, and one that holds a function
is a value `w` related to the field by its type. -/
private partial def repBody (s : Scope) (x : Side) (n : String) : MetaM Expr := do
  let some (.record _ fields) := s.types.find? (·.name == n) | throwError "type {n} is not a record"
  let read := fieldsOf (s.typeName n) fields x.lean
  let holding := read.filter (holdsFunction s.types [] ·.1.type)
  withLocalDeclsD (holding.toArray.map fun (f, _) => (Name.mkSimple (f.name ++ "v"), fun _ => pure valueType)) fun ws => do
    let held := holding.map (·.1.name) |>.zip ws.toList
    let pairs ← read.mapM fun (f, value) => do
      match held.lookup f.name with
      | some w => return (f.name, w)
      | none => return (f.name, ← encodeTerm s f.type value)
    let related ← (holding.zip ws.toList).mapM fun ((f, value), w) => relation s ⟨w, value⟩ f.type
    let body := mkAnd (mkApp3 (mkConst ``Eq [Level.one]) valueType x.value (← recordValue pairs)) (andAll related)
    ws.foldrM existsValue body
end

/-- Binds one parameter for the rest of the statement. A value with no function is passed encoded; one that holds a
function is bound twice, as the value the table receives and as the Lean value, with the hypothesis relating them. -/
private def withParam (s : Scope) (p : Ast.Param) (k : Side → MetaM Expr) : MetaM Expr := do
  let name := Name.mkSimple p.name
  unless holdsFunction s.types [] p.type do
    return ← withLocalDeclD name (typeIn s p.type) fun x => do mkForallFVars #[x] (← k ⟨← encodeTerm s p.type x, x⟩)
  withLocalDeclD (Name.mkSimple (p.name ++ "v")) valueType fun v =>
    withLocalDeclD name (typeIn s p.type) fun x => do
      let side : Side := ⟨v, x⟩
      withLocalDeclD `h (← relation s side p.type) fun h => do mkForallFVars #[v, x, h] (← k side)

private def withParams (s : Scope) (ps : List Ast.Param) (k : List Side → MetaM Expr) : MetaM Expr :=
  match ps with
  | [] => k []
  | p :: rest => withParam s p fun x => withParams s rest fun xs => k (x :: xs)

/-- `{T : Type} [Encode T]` for each type parameter, in order. -/
private def withTypeParams (s : Scope) (names : List String) (k : Scope → MetaM Expr) : MetaM Expr :=
  match names with
  | [] => k s
  | n :: rest =>
    withLocalDecl (Name.mkSimple n) .implicit (mkSort Level.one) fun t =>
      withLocalDecl `inst .instImplicit (mkApp (mkConst ``Semantics.Encode) t) fun i => do
        mkForallFVars #[t, i] (← withTypeParams { s with vars := (n, t, i) :: s.vars } rest k)

/-- `∀ params, Returns table "f" [encode p, ...] (encode (f params))`, with `table` the module's `table`
constant. `tableReason` has already checked that constant against the AST. A function-typed result is
`∃ v, Returns table "f" [...] v ∧ ∀ x, Applies table v [encode x] (encode (f params x))`. -/
def expectedStatement (ast : Ast.Module) (defs : Name) (f : Ast.Function) : MetaM Expr :=
  withTypeParams (Scope.ofModule ast defs) f.typeParams fun s => withParams s f.params fun xs => do
    let typeArgs := s.vars.reverse.map (·.2.1)
    let call := mkAppN (mkConst (Name.mkStr defs f.name)) (typeArgs ++ xs.map (·.lean)).toArray
    let returns := mkApp3 (mkConst ``Semantics.Returns) s.table (mkStrLit f.name) (← mkListLit valueType (xs.map (·.value)))
    if f.result matches .function .. then
      return ← withLocalDeclD `v valueType fun v => do
        existsValue v (mkAnd (mkApp returns v) (← relation s ⟨v, call⟩ f.result))
    if holdsFunction s.types [] f.result then
      throwError "the result of {f.name} holds a function, which has a statement form only as the result itself"
    return mkApp returns (← encodeTerm s f.result call)

/-- A record holding a function has no `encode`: statements relate a value to it by `<R>.Rep`, which the module must
define as the relation the AST's fields give. -/
private def repReason (s : Scope) (n : String) : MetaM (Option String) := do
  let rep := Name.mkStr (s.typeName n) "Rep"
  unless (← getEnv).contains rep do return some s!"missing constant {rep}"
  let expected ← withLocalDeclD `t (mkConst ``Semantics.Table) fun t => withLocalDeclD `v valueType fun v =>
    withLocalDeclD `r (mkConst (s.typeName n)) fun r => do
      mkLambdaFVars #[t, v, r] (← repBody { s with table := t } ⟨v, r⟩ n)
  if ← kernelDefEq (mkConst rep) expected then return none
  return some s!"{rep} differs from the relation the AST's fields give"

private def typeReason (s : Scope) (t : Ast.TypeDecl) : MetaM (Option String) := do
  if let some reason ← structureReason s t then return some reason
  match t with
  | .record n _ => if holdsFunction s.types [] (.record n) then repReason s n else return none
  | .union n _ variants =>
    unless Ast.recursiveUnion n variants do return none
    try
      discard <| encoder s s.types (.union n)
      return none
    catch e => return some (← e.toMessageData.toString)
  | _ => return none

/-- A name the AST lists under an import has to be found in the module's table as that import's own table has it, and a
function of the module as the AST has it. So no other table in front can hold another function of that name, also when the
AST leaves one of its names out. The import's table is checked against that module's AST when that module is checked, so
it has to be that module that declares it: a copy the checked module brings along was checked by nobody. `Zodac.Calendar`
is checked in Zodac's own repository, and a project's `verify` compares its files with those of the release. -/
private def lookupReason (ast : Ast.Module) (ns : Namespaces) : MetaM (Option String) := do
  if ast.imports.isEmpty then return none
  let env ← getEnv
  let find (table : Name) (f : String) := mkApp2 (mkConst ``Semantics.Table.find) (mkConst table) (toExpr f)
  let own := tableName ns.defs
  for i in ast.imports do
    let theirs := tableName i.module.toName
    let some at_ := env.getModuleIdxFor? theirs | return some s!"{theirs} is not declared by the module {i.module}"
    unless env.getModuleIdx? (ns.moduleOf i.module) == some at_ do
      return some s!"{theirs} is not declared by the module {i.module}"
    for f in i.functions do
      unless ← kernelDefEq (find own f.name) (find theirs f.name) do
        return some s!"{own} holds another function {f.name} than the module {i.module}"
  for f in ast.functions do
    let decl := mkApp2 (mkConst ``Option.some [Level.zero]) (mkConst ``Semantics.FunDecl) (toExpr f.toFunDecl)
    unless ← kernelDefEq (find own f.name) decl do
      return some s!"{own} holds an imported function {f.name} in front of the module's own"
  return none

/-- Every statement calls through the module's `table`, so the kernel must find it to be the last import's table (the
imports are in dependency order, so that table already holds every earlier one but the joined ones), the tables of the
joined imports, then exactly the AST's functions in order: a table with another body for a name would make each statement
about another program. `lookupReason` checks what those tables hold. -/
private def tableReason (ast : Ast.Module) (ns : Namespaces) : MetaM (Option String) := do
  let defs := ns.defs
  let t := tableName defs
  unless (← getEnv).contains t do return some s!"missing constant {t}"
  let own := toExpr (ast.functions.map (·.toFunDecl))
  let before (i : Ast.Import) (rest : Expr) :=
    mkApp3 (mkConst ``List.append [Level.zero]) (mkConst ``Semantics.FunDecl) (mkConst (tableName i.module.toName)) rest
  let expected := match ast.imports.getLast? with
    | none => own
    | some last => before last ((ast.imports.filter (·.joined)).foldr before own)
  if ← kernelDefEq (mkConst t) expected then return ← lookupReason ast ns
  return some s!"{t} differs from the frontend's functions"

/-- Asks the kernel directly: `Lean.addDecl` defers kernel checking and can report success for a
proof the kernel rejects. The declaration is never added to the environment. -/
private def kernelProves (label : String) (expected : Expr) (proof : Name) : MetaM Bool := do
  let decl := Declaration.thmDecl
    { name := Name.mkStr `statementCheck label, levelParams := [], type := expected, value := mkConst proof }
  match Lean.Kernel.Environment.addDecl (← getEnv).toKernelEnv {} decl with
  | .ok _ => pure true
  | .error _ => pure false

private def astDiffers (defs : Name) (f : Ast.Function) : MetaM Bool := do
  let some info := (← getEnv).find? (Name.mkStr defs (f.name ++ "__ast")) | return false
  match info.value? with
  | some value => return !(← kernelDefEq value (toExpr f.toFunDecl))
  | none => return true

private def checkFunction (replayer : Replayer) (ast : Ast.Module) (ns : Namespaces) (f : Ast.Function) : MetaM Verdict := do
  let fn := Name.mkStr ns.defs f.name
  let thm := Name.mkStr ns.theorems (f.name ++ "__correct")
  let env ← getEnv
  let missing := [fn, thm].filter (!env.contains ·)
  unless missing.isEmpty do
    return verdict f.name (missing.map fun n => s!"missing constant {n}")
  let mut reasons : Array String := #[]
  unless env.find? thm matches some (.thmInfo _) do
    reasons := reasons.push "not a theorem"
  unless (← kernelProves f.name (← expectedStatement ast ns.defs f) thm) do
    reasons := reasons.push "statement differs from the expected statement"
  unless (← replayer.proves env thm) do
    reasons := reasons.push "proof does not pass the kernel"
  let unapproved := replayer.unapprovedAxioms env thm
  unless unapproved.isEmpty do
    reasons := reasons.push s!"unapproved axioms: {", ".intercalate (unapproved.map toString)}"
  return verdict f.name reasons.toList

/-- The verdicts that need no proof: a type, own or imported, or a table that differs from the AST rejects every
function; a table that differs also names each function whose own `__ast` differs.
An AST with no functions is an error: an empty report would pass while proving nothing. -/
private def rejectedByShape? (ast : Ast.Module) (ns : Namespaces) : MetaM (Option (List Verdict)) := do
  let defs := ns.defs
  if ast.functions.isEmpty then throwError "the AST declares no functions, so there is nothing to check"
  let s := Scope.ofModule ast defs
  let structural ← s.types.filterMapM (typeReason s)
  unless structural.isEmpty do
    return some (ast.functions.map fun f => verdict f.name structural)
  let some reason ← tableReason ast ns | return none
  return some (← ast.functions.mapM fun f => do
    let own := if ← astDiffers defs f then ["AST differs from the frontend's AST"] else []
    return verdict f.name (reason :: own))

/-- Each function has Lean's limit of work to itself, so that a module is not refused for its size. Reaching the limit is
an error, never a verdict. -/
private def checkFunctions (replayer : Replayer) (ast : Ast.Module) (ns : Namespaces) : MetaM (List Verdict) :=
  ast.functions.mapM fun f => withCurrHeartbeats (checkFunction replayer ast ns f)

/-- One verdict per AST function, in order. -/
def checkModuleWith (replayer : Replayer) (ast : Ast.Module) (ns : Namespaces) : MetaM (List Verdict) := do
  if let some verdicts ← rejectedByShape? ast ns then return verdicts
  checkFunctions replayer ast ns

/-- Never inlined: the replayer refers into the memory `checkModule` frees, so it must be dropped when this returns. -/
@[noinline] private def checkOnBase (base : Environment) (ast : Ast.Module) (ns : Namespaces) : MetaM (List Verdict) := do
  let replayer ← Replayer.new base
  checkFunctions replayer ast ns

/-- One verdict per AST function, in order, on a toolchain environment of its own, for a caller that already runs in
the module's environment. It finds the toolchain on the caller's search path; `Session` does not trust that path. -/
unsafe def checkModule (ast : Ast.Module) (defs theorems : Name) (moduleOf : String → Name := String.toName) : MetaM (List Verdict) := do
  let ns : Namespaces := { defs, theorems, moduleOf }
  if let some verdicts ← rejectedByShape? ast ns then return verdicts
  let base ← importModules toolchainImports {}
  try
    checkOnBase base ast ns
  finally
    -- An imported environment stays mapped until freed, so without this every check in one process keeps
    -- its own copy of the toolchain (about 1 GB each). The verdicts hold no reference into it.
    base.freeRegions

end StatementCheck
