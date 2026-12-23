import Lean

/-!
What the statement checker and the property check share: loading modules, replaying a proof in the kernel, and the
axiom allowlist. Project modules are loaded without running their initializers or filling environment extensions, so
nothing a project module declares can change what these functions see.
-/

open Lean

namespace StatementCheck

def approvedAxioms : List Name := [``propext, ``Classical.choice, ``Quot.sound]

/-- The toolchain modules the replay starts from. Everything they do not load is replayed, so a proof
that needs a toolchain module `Lean` does not import is rejected (never passed). Importing `Std` too
would avoid that, but doubles the memory each check takes. -/
def toolchainImports : Array Import := #[{ module := `Lean }]

/-- Runs `load` with modules found under the sysroot alone, so no project directory can stand in for the toolchain.
An environment loaded this way must never be passed to `freeRegions`: doing so crashes the process. -/
def withToolchainPath (load : IO α) : IO α := do
  let sysroot ← findSysroot
  let path ← searchPathRef.get
  searchPathRef.set [sysroot / "lib" / "lean"]
  try load finally searchPathRef.set path

/-- The kernel's side of a check, shared by every theorem and module one process checks: the toolchain's constants,
and on top of them each constant the kernel has accepted so far. -/
structure Replayer where
  base : Kernel.Environment
  modules : Std.HashSet Name
  accepted : IO.Ref Kernel.Environment

def Replayer.new (base : Environment) : BaseIO Replayer := do
  return { base := base.toKernelEnv, modules := .ofArray base.header.moduleNames, accepted := ← IO.mkRef base.toKernelEnv }

/-- Whether `n` is the toolchain's own constant. The module must be one of those the toolchain environment loaded, by
exact name, so a project module called `Lean.Something` is still replayed. The toolchain must also have the constant:
`env` files a project constant under a toolchain module that compiled code by the same name. -/
def Replayer.fromToolchain (r : Replayer) (env : Environment) (n : Name) : Bool :=
  match env.getModuleIdxFor? n with
  | some idx => r.modules.contains env.header.moduleNames[idx.toNat]! && (r.base.find? n).isSome
  | none => false

/-- The axioms of `thm` outside the allowlist, found by walking every proof: Lean's own table of them can be overwritten
by a module's code. A toolchain constant is read from the toolchain alone. On import, a module's theorem takes the place
of an axiom with its name and type, and `env` would then hold `sorryAx` as a theorem. -/
partial def Replayer.unapprovedAxioms (r : Replayer) (env : Environment) (thm : Name) : List Name := Id.run do
  let mut seen : NameHashSet := {}
  let mut todo := [thm]
  let mut found := []
  while !todo.isEmpty do
    let n := todo.head!
    todo := todo.tail!
    if seen.contains n then continue
    seen := seen.insert n
    let some ci := if r.fromToolchain env n then r.base.find? n else env.find? n | continue
    if ci matches .axiomInfo _ && !approvedAxioms.contains n then found := n :: found
    todo := ci.getUsedConstantsAsSet.toList ++ todo
  return found.reverse

/-- What theorems rest on outside the toolchain. `closed` is false when a constant is named that their environment does
not have. -/
structure Closure where
  constants : Std.HashMap Name ConstantInfo := {}
  closed : Bool := true

/-- Every constant `roots` depend on outside the toolchain, with whole inductive groups, so `replay` can rebuild their
constructors and recursors. -/
partial def projectClosure (r : Replayer) (env : Environment) (roots : List Name) : Closure := Id.run do
  let mut seen : Closure := {}
  let mut todo := roots
  while !todo.isEmpty do
    let n := todo.head!
    todo := todo.tail!
    if seen.constants.contains n || r.fromToolchain env n then continue
    let some ci := env.find? n
      | seen := { seen with closed := false }
        continue
    seen := { seen with constants := seen.constants.insert n ci }
    let related : List Name := match ci with
      | .inductInfo i => i.all ++ i.ctors ++ i.all.map mkRecName
      | .ctorInfo c => [c.induct]
      | .recInfo r => r.all
      | _ => []
    todo := related ++ ci.getUsedConstantsAsSet.toList ++ todo
  return seen

/-- The part of `c` the kernel has not accepted yet, or `none` when `accepted` cannot stand in for the toolchain
alone: it holds another constant under a name of `c` (two modules may declare the same name), or `c` names a constant
its own environment lacks, which another module may have supplied. -/
private def Closure.remaining? (c : Closure) (accepted : Kernel.Environment) : Option (Std.HashMap Name ConstantInfo) := do
  guard c.closed
  let mut remaining := {}
  for (n, ci) in c.constants do
    match accepted.find? n with
    | none => remaining := remaining.insert n ci
    | some known => guard (known == ci)
  return remaining

/-- Sends `thm` and every non-toolchain constant it depends on through the kernel. Built modules are trusted when
imported, and a module can add a declaration without kernel checking (`debug.skipKernelTC`), so a theorem's stored type
alone proves nothing about its proof.

A constant the kernel already accepted is not sent again. That is sound because `accepted` grows only by environments
`replay` returned, and `replay` returns one only when the kernel accepted every constant in it: a rejected constant is
never there. Every constant `thm` rests on is then either sent now or equal to the accepted one of its name, so the
kernel checks the same terms as it would on the toolchain alone.
Reuse can only accept. Whenever it does not, the whole closure is replayed on the toolchain alone, and that answer is
final. -/
def Replayer.proves (r : Replayer) (env : Environment) (thm : Name) : IO Bool := do
  let closure := projectClosure r env [thm]
  let accepted ← r.accepted.get
  if let some remaining := closure.remaining? accepted then
    try
      r.accepted.set (← accepted.replay remaining)
      return true
    catch _ => pure ()
  try
    discard <| r.base.replay closure.constants
    return true
  catch _ => return false

/-- The toolchain's modules loaded once, for checking any number of modules in one process. -/
structure Session where
  toolchain : ImportState
  replayer : Replayer

private def finalize (state : ImportState) (imports : Array Import) : IO Environment :=
  finalizeImport state imports {} (leakEnv := false) (loadExts := false)

def Session.start : IO Session := withToolchainPath <| withImporting do
  let (_, toolchain) ← (importModulesCore toolchainImports).run
  return { toolchain, replayer := ← Replayer.new (← finalize toolchain toolchainImports) }

/-- An environment for one module alone. It starts from the toolchain's state, never from another project module's, so
a name one module declares is not visible while another is checked, and a project's own `Init`, `Std` or `Lean` cannot
replace the toolchain's. -/
def Session.importModule (s : Session) (module : Name) : IO Environment := do
  if module.isAnonymous then throw (.userError "a module needs a name")
  withImporting do
    let imports : Array Import := #[{ module }]
    let (_, state) ← (importModulesCore imports).run s.toolchain
    finalize state imports

end StatementCheck
