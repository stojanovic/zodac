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

/-- The Lean type the translation must give an AST type. -/
def leanType (defs : Name) : Ast.Ty → Expr
  | .int => mkConst ``Int
  | .record n => mkConst (Name.mkStr defs n)
  | .array t => mkApp (mkConst ``List [Level.zero]) (leanType defs t)

private def kernelDefEq (a b : Expr) : MetaM Bool := do
  match Lean.Kernel.isDefEq (← getEnv) {} a b with
  | .ok result => pure result
  | .error _ => pure false

private def structureReason (defs : Name) (t : Ast.TypeDecl) : MetaM (Option String) := do
  let env ← getEnv
  let s := Name.mkStr defs t.name
  let head := s!"structure {s} differs from the AST: "
  -- Checked even for a record with no fields, whose field lists would otherwise match any constant.
  unless isStructure env s do return some s!"{head}it is not a structure"
  let actual := (getStructureFields env s).toList
  let expected := t.fields.map (Name.mkSimple ·.name)
  if actual != expected then
    return some s!"{head}fields {", ".intercalate (actual.map toString)}, expected {", ".intercalate (t.fields.map (·.name))}"
  for f in t.fields do
    let projection := Expr.forallE `self (mkConst s) (leanType defs f.type) .default
    let sameType ← match env.find? (Name.mkStr s f.name) with
      | some info => kernelDefEq info.type projection
      | none => pure false
    unless sameType do return some s!"{head}field {f.name} has a different type"
  return none

/-- `fun x => encode x` for an AST type, built from the AST and the trusted `Encode Int` only.
A record's fields may name only types declared before it, so a cyclic AST throws instead of looping. -/
private partial def encoder (types : List Ast.TypeDecl) (defs : Name) : Ast.Ty → MetaM Expr
  | .int => pure (mkApp2 (mkConst ``Semantics.Encode.encode) (mkConst ``Int) (mkConst ``Semantics.instEncodeInt))
  | .array t => do
    let item ← encoder types defs t
    withLocalDeclD `xs (leanType defs (.array t)) fun xs => do
      mkLambdaFVars #[xs] (mkApp (mkConst ``Semantics.Value.array) (← mkAppM ``List.map #[item, xs]))
  | .record n => do
    let some decl := types.find? (·.name == n) | throwError "record type {n} is not declared before its use in the AST"
    let earlier := types.takeWhile (·.name != n)
    let s := Name.mkStr defs n
    withLocalDeclD `r (mkConst s) fun r => do
      let pairs ← decl.fields.mapM fun f => do
        let value := (mkApp (← encoder earlier defs f.type) (← mkAppM (Name.mkStr s f.name) #[r])).headBeta
        mkAppM ``Prod.mk #[mkStrLit f.name, value]
      let pairType ← mkAppM ``Prod #[mkConst ``String, mkConst ``Semantics.Value]
      mkLambdaFVars #[r] (mkApp (mkConst ``Semantics.Value.record) (← mkListLit pairType pairs))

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
  let some info := (← getEnv).find? (Name.mkStr defs (f.name ++ "_ast")) | return false
  match info.value? with
  | some value => return !(← kernelDefEq value (toExpr f.toFunDecl))
  | none => return true

private def checkFunction (base : Environment) (ast : Ast.Module) (ns : Namespaces) (upTo : List Ast.Function) : MetaM Verdict := do
  let some f := upTo.getLast? | throwError "no function to check"
  let fn := Name.mkStr ns.defs f.name
  let thm := Name.mkStr ns.theorems (f.name ++ "_correct")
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
