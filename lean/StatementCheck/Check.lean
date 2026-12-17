import Lean
import Semantics
import Ast.Json

/-!
Decides whether each function's equivalence theorem is reported proven. The expected statement is
built from the frontend's AST JSON alone (call chain, encoders, binder types), never from the
generated definitions, and the Lean kernel alone decides whether the theorem proves it: once for
the statement, and once by replaying the proof and everything it depends on outside the toolchain.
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

def approvedAxioms : List Name := [``propext, ``Classical.choice, ``Quot.sound]

structure Namespaces where
  defs : Name
  theorems : Name

private def verdict (name : String) (reasons : List String) : Verdict :=
  { name, status := if reasons.isEmpty then "proven" else "rejected", reasons }

/-- The Lean type the translation must give an AST type. A `literal` has none, so it maps to a
constant no module declares: the kernel then rejects whatever holds it, and `encoder` throws on it. -/
def leanType (defs : Name) : Ast.Ty → Expr
  | .int => mkConst ``Int
  | .bool => mkConst ``Bool
  | .record n | .union n | .brand n => mkConst (Name.mkStr defs n)
  | .array t => mkApp (mkConst ``List [Level.zero]) (leanType defs t)
  | .nullable t => mkApp (mkConst ``Option [Level.zero]) (leanType defs t)
  | .result v e => mkApp2 (mkConst ``Except [Level.zero, Level.zero]) (leanType defs e) (leanType defs v)
  | .library "NonZero" => mkConst ``Semantics.NonZero
  | .library "DivisionByZero" => mkConst ``Semantics.DivisionByZero
  | .orderedMap v => mkApp (mkConst ``Semantics.IntMap) (leanType defs v)
  | .entry v => mkApp2 (mkConst ``Prod [Level.zero, Level.zero]) (mkConst ``Int) (leanType defs v)
  | .library _ | .literal _ => mkConst `StatementCheck.noLeanType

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

private def unionReason (defs : Name) (name tag : String) (variants : List (List Ast.Field)) : MetaM (Option String) := do
  let env ← getEnv
  let s := Name.mkStr defs name
  let head := s!"structure {s} differs from the AST: "
  -- An inductive with no constructors would make every statement over it hold vacuously.
  if variants.isEmpty then return some s!"{head}a union with no variants has no values to quantify over"
  let some (.inductInfo i) := env.find? s | return some s!"{head}it is not an inductive type"
  unless i.numParams == 0 && i.numIndices == 0 && i.levelParams.isEmpty && !i.isUnsafe && (← kernelDefEq i.type (mkSort Level.one)) do
    return some s!"{head}it is not an inductive type in `Type` with no parameters or indices"
  let some tags := variants.mapM (Ast.variantTag tag) | return some s!"{head}a variant has no literal tag field {tag}"
  let expected := tags.map (Name.mkStr s ·.ctorName)
  if i.ctors != expected then return some s!"{head}constructors {ctorNames i.ctors}, expected {ctorNames expected}"
  for (c, fields) in expected.zip variants do
    let type := (fields.filter (·.name != tag)).foldr
      (fun f body => .forallE (Name.mkSimple f.name) (leanType defs f.type) body .default) (mkConst s)
    let sameType ← match env.find? c with
      | some info => kernelDefEq info.type type
      | none => pure false
    unless sameType do return some s!"{head}constructor {c} has different fields"
  return none

private def structureReason (defs : Name) (t : Ast.TypeDecl) : MetaM (Option String) := do
  let env ← getEnv
  let s := Name.mkStr defs t.name
  let head := s!"structure {s} differs from the AST: "
  match t with
  | .union name tag variants => unionReason defs name tag variants
  | .brand _ base none =>
    if ← kernelDefEq (mkConst s) (leanType defs base) then return none
    return some s!"{head}it is not its base type"
  -- A stronger predicate in Lean would let the theorem quantify over fewer inputs than TypeScript accepts.
  | .brand _ base (some check) =>
    if ← kernelDefEq (mkConst s) (← mkAppM ``Subtype #[← brandPredicate (leanType defs base) check]) then return none
    return some s!"{head}it is not the subtype of its base type that its check defines"
  | .record _ fields =>
    -- Checked even for a record with no fields, whose field lists would otherwise match any constant.
    unless isStructure env s do return some s!"{head}it is not a structure"
    let actual := (getStructureFields env s).toList
    let expected := fields.map (Name.mkSimple ·.name)
    if actual != expected then
      return some s!"{head}fields {", ".intercalate (actual.map toString)}, expected {", ".intercalate (fields.map (·.name))}"
    for f in fields do
      let projection := Expr.forallE `self (mkConst s) (leanType defs f.type) .default
      let sameType ← match env.find? (Name.mkStr s f.name) with
        | some info => kernelDefEq info.type projection
        | none => pure false
      unless sameType do return some s!"{head}field {f.name} has a different type"
    return none

private def encodeWith (type inst : Name) : Expr := mkApp2 (mkConst ``Semantics.Encode.encode) (mkConst type) (mkConst inst)

private def boolValue (b : Bool) : Expr := mkApp (mkConst ``Semantics.Value.bool) (toExpr b)

private def tagValue : Ast.Tag → Expr
  | .str s => mkApp (mkConst ``Semantics.Value.str) (mkStrLit s)
  | .bool b => boolValue b

private def recordValue (pairs : List (String × Expr)) : MetaM Expr := do
  let items ← pairs.mapM fun (name, value) => mkAppM ``Prod.mk #[mkStrLit name, value]
  let pairType ← mkAppM ``Prod #[mkConst ``String, mkConst ``Semantics.Value]
  return mkApp (mkConst ``Semantics.Value.record) (← mkListLit pairType items)

private def valueMotive (type : Expr) : Expr := .lam `x type (mkConst ``Semantics.Value) .default

private def declared (types : List Ast.TypeDecl) (n : String) : MetaM (Ast.TypeDecl × List Ast.TypeDecl) := do
  let some decl := types.find? (·.name == n) | throwError "type {n} is not declared before its use in the AST"
  return (decl, types.takeWhile (·.name != n))

/-- `fun x => encode x` for an AST type, built from the AST and the trusted `Semantics` instances only.
A declared type may name only types declared before it, so a cyclic AST throws instead of looping. -/
private partial def encoder (types : List Ast.TypeDecl) (defs : Name) : Ast.Ty → MetaM Expr
  | .int => pure (encodeWith ``Int ``Semantics.instEncodeInt)
  | .bool => pure (encodeWith ``Bool ``Semantics.instEncodeBool)
  | .library "DivisionByZero" => pure (encodeWith ``Semantics.DivisionByZero ``Semantics.instEncodeDivisionByZero)
  | .library "NonZero" => do
    let int ← encoder types defs .int
    withLocalDeclD `n (mkConst ``Semantics.NonZero) fun n => do
      mkLambdaFVars #[n] (mkApp int (← mkAppM ``Subtype.val #[n]))
  | .array t => do
    let item ← encoder types defs t
    withLocalDeclD `xs (leanType defs (.array t)) fun xs => do
      mkLambdaFVars #[xs] (mkApp (mkConst ``Semantics.Value.array) (← mkAppM ``List.map #[item, xs]))
  | .nullable t => do
    let inner ← encoder types defs t
    withLocalDeclD `o (leanType defs (.nullable t)) fun o => do
      mkLambdaFVars #[o] (← mkAppM ``Option.elim #[o, mkConst ``Semantics.Value.null, inner])
  | .result v e => do
    let value ← encoder types defs v
    let error ← encoder types defs e
    let okMinor ← withLocalDeclD `value (leanType defs v) fun x => do
      mkLambdaFVars #[x] (← recordValue [("ok", boolValue true), ("value", (mkApp value x).headBeta)])
    let errorMinor ← withLocalDeclD `error (leanType defs e) fun x => do
      mkLambdaFVars #[x] (← recordValue [("ok", boolValue false), ("error", (mkApp error x).headBeta)])
    let type := leanType defs (.result v e)
    withLocalDeclD `r type fun r => do
      let cases ← mkAppOptM ``Except.casesOn
        #[leanType defs e, leanType defs v, valueMotive type, r, errorMinor, okMinor]
      mkLambdaFVars #[r] cases
  | .record n => do
    let (.record _ fields, earlier) ← declared types n | throwError "type {n} is not a record"
    let s := Name.mkStr defs n
    withLocalDeclD `r (mkConst s) fun r => do
      let pairs ← fields.mapM fun f => do
        return (f.name, (mkApp (← encoder earlier defs f.type) (← mkAppM (Name.mkStr s f.name) #[r])).headBeta)
      mkLambdaFVars #[r] (← recordValue pairs)
  | .brand n => do
    let (.brand _ base check, earlier) ← declared types n | throwError "type {n} is not a brand"
    let enc ← encoder earlier defs base
    let some check := check | return enc
    let predicate ← brandPredicate (leanType defs base) check
    withLocalDeclD `b (leanType defs (.brand n)) fun b => do
      mkLambdaFVars #[b] (mkApp enc (← mkAppOptM ``Subtype.val #[leanType defs base, predicate, b])).headBeta
  | .union n => do
    let (.union _ tag variants, earlier) ← declared types n | throwError "type {n} is not a union"
    let minors ← variants.mapM fun fields => do
      unless fields.any (·.name == tag) do throwError "a variant of {n} has no tag field {tag}"
      let values := fields.filter (·.name != tag)
      let binders := values.toArray.map fun f => (Name.mkSimple f.name, fun _ => pure (leanType defs f.type))
      withLocalDeclsD binders fun xs => do
        let locals := values.map (·.name) |>.zip xs.toList
        let pairs ← fields.mapM fun f => do
          if f.name == tag then
            let .literal t := f.type | throwError "the tag field {tag} of {n} is not a literal"
            return (f.name, tagValue t)
          let some x := locals.lookup f.name | throwError "field {f.name} of {n} has no binder"
          return (f.name, (mkApp (← encoder earlier defs f.type) x).headBeta)
        mkLambdaFVars xs (← recordValue pairs)
    let type := leanType defs (.union n)
    withLocalDeclD `u type fun u => do
      let cases ← mkAppOptM (Name.mkStr (Name.mkStr defs n) "casesOn") (#[valueMotive type, u] ++ minors.toArray |>.map some)
      mkLambdaFVars #[u] cases
  | .entry v => do
    let key ← encoder types defs .int
    let value ← encoder types defs v
    withLocalDeclD `e (leanType defs (.entry v)) fun e => do
      let pairs := [("key", (mkApp key (← mkAppM ``Prod.fst #[e])).headBeta), ("value", (mkApp value (← mkAppM ``Prod.snd #[e])).headBeta)]
      mkLambdaFVars #[e] (← recordValue pairs)
  | .orderedMap v => do
    let entry ← encoder types defs (.entry v)
    withLocalDeclD `m (leanType defs (.orderedMap v)) fun m => do
      mkLambdaFVars #[m] (mkApp (mkConst ``Semantics.Value.array) (← mkAppM ``List.map #[entry, m]))
  | t => throwError "type {repr t} has no encoder: a literal appears only as a union's tag field"

/-- `∀ params, chain "f" [encode p, ...] = .ok (encode (f params))` for the last function of `upTo`,
where the chain extends `noCalls` with every function of `upTo` in order. -/
def expectedStatement (ast : Ast.Module) (defs : Name) (upTo : List Ast.Function) : MetaM Expr := do
  let some f := upTo.getLast? | throwError "no function to state"
  let chain := upTo.foldl (fun c g => mkApp2 (mkConst ``Semantics.extend) c (toExpr g.toFunDecl)) (mkConst ``Semantics.noCalls)
  let binders : Array (Name × (Array Expr → MetaM Expr)) :=
    f.params.toArray.map fun p => (Name.mkSimple p.name, fun _ => pure (leanType defs p.type))
  withLocalDeclsD binders fun xs => do
    let args ← (f.params.zip xs.toList).mapM fun (p, x) => do
      return (mkApp (← encoder ast.types defs p.type) x).headBeta
    let lhs := mkApp2 chain (mkStrLit f.name) (← mkListLit (mkConst ``Semantics.Value) args)
    let result := (mkApp (← encoder ast.types defs f.result) (mkAppN (mkConst (Name.mkStr defs f.name)) xs)).headBeta
    let rhs ← mkAppOptM ``Except.ok #[mkConst ``String, mkConst ``Semantics.Value, result]
    mkForallFVars xs (← mkEq lhs rhs)

/-- Asks the kernel directly: `Lean.addDecl` defers kernel checking and can report success for a
proof the kernel rejects. The declaration is never added to the environment. -/
private def kernelProves (label : String) (expected : Expr) (proof : Name) : MetaM Bool := do
  let decl := Declaration.thmDecl
    { name := Name.mkStr `statementCheck label, levelParams := [], type := expected, value := mkConst proof }
  match Lean.Kernel.Environment.addDecl (← getEnv).toKernelEnv {} decl with
  | .ok _ => pure true
  | .error _ => pure false

/-- The toolchain modules the replay starts from. Everything they do not load is replayed, so a proof
that needs a toolchain module `Lean` does not import is rejected (never passed). Importing `Std` too
would avoid that, but doubles the memory each check takes. -/
private def toolchainImports : Array Import := #[{ module := `Lean }]

/-- Whether `n` was declared in one of the modules `base` loaded: decided by the exact module set,
not by a name prefix, so a project module called `Lean.Something` is still replayed. -/
private def fromToolchain (base env : Environment) (n : Name) : Bool :=
  match env.getModuleIdxFor? n with
  | some idx => base.header.moduleNames.contains env.header.moduleNames[idx.toNat]!
  | none => false

/-- Every constant `root` depends on outside the toolchain, with whole inductive groups,
so `replay` can rebuild their constructors and recursors. -/
private partial def projectClosure (base env : Environment) (root : Name) : Std.HashMap Name ConstantInfo := Id.run do
  let mut seen : Std.HashMap Name ConstantInfo := {}
  let mut todo := [root]
  while !todo.isEmpty do
    let n := todo.head!
    todo := todo.tail!
    if seen.contains n || fromToolchain base env n then continue
    let some ci := env.find? n | continue
    seen := seen.insert n ci
    let related : List Name := match ci with
      | .inductInfo i => i.all ++ i.ctors ++ i.all.map mkRecName
      | .ctorInfo c => [c.induct]
      | .recInfo r => r.all
      | _ => []
    todo := related ++ ci.getUsedConstantsAsSet.toList ++ todo
  return seen

/-- Sends the theorem and every non-toolchain constant it depends on back through the kernel, on top
of an environment holding only the toolchain. Built modules are trusted when imported, and a module
can add a declaration without kernel checking (`debug.skipKernelTC`), so the theorem's stored type
alone proves nothing about its proof. -/
private def proofReplays (base : Environment) (thm : Name) : MetaM Bool := do
  try
    discard <| base.toKernelEnv.replay (projectClosure base (← getEnv) thm)
    pure true
  catch _ => pure false

private def astDiffers (defs : Name) (f : Ast.Function) : MetaM Bool := do
  let some info := (← getEnv).find? (Name.mkStr defs (f.name ++ "__ast")) | return false
  match info.value? with
  | some value => return !(← kernelDefEq value (toExpr f.toFunDecl))
  | none => return true

private def checkFunction (base : Environment) (ast : Ast.Module) (ns : Namespaces) (upTo : List Ast.Function) : MetaM Verdict := do
  let some f := upTo.getLast? | throwError "no function to check"
  let fn := Name.mkStr ns.defs f.name
  let thm := Name.mkStr ns.theorems (f.name ++ "__correct")
  let env ← getEnv
  let missing := [fn, thm].filter (!env.contains ·)
  unless missing.isEmpty do
    return verdict f.name (missing.map fun n => s!"missing constant {n}")
  let mut reasons : Array String := #[]
  unless env.find? thm matches some (.thmInfo _) do
    reasons := reasons.push "not a theorem"
  unless (← kernelProves f.name (← expectedStatement ast ns.defs upTo) thm) do
    reasons := reasons.push "statement differs from the expected statement"
    if (← astDiffers ns.defs f) then
      reasons := reasons.push "AST differs from the frontend's AST"
  unless (← proofReplays base thm) do
    reasons := reasons.push "proof does not pass the kernel"
  let unapproved := (← collectAxioms thm).toList.filter (!approvedAxioms.contains ·)
  unless unapproved.isEmpty do
    reasons := reasons.push s!"unapproved axioms: {", ".intercalate (unapproved.map toString)}"
  return verdict f.name reasons.toList

/-- One verdict per AST function, in order. A structure that differs from the AST rejects every function.
An AST with no functions is an error: an empty report would pass while proving nothing. -/
unsafe def checkModule (ast : Ast.Module) (defs theorems : Name) : MetaM (List Verdict) := do
  if ast.functions.isEmpty then throwError "the AST declares no functions, so there is nothing to check"
  let structural ← ast.types.filterMapM (structureReason defs)
  unless structural.isEmpty do
    return ast.functions.map fun f => verdict f.name structural
  let base ← importModules toolchainImports {}
  try
    (List.range ast.functions.length).mapM fun i => checkFunction base ast ⟨defs, theorems⟩ (ast.functions.take (i + 1))
  finally
    -- An imported environment stays mapped until freed, so without this every check in one process keeps
    -- its own copy of the toolchain (about 1 GB each). The verdicts hold no reference into it.
    base.freeRegions

end StatementCheck
