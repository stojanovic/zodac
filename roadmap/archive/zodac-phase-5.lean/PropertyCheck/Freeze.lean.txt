import StatementCheck.Replay

/-!
The frozen description of a business property: a canonical text of the elaborated statement and of
everything it means, down to the toolchain. Built from kernel terms only, so notation, comments,
attributes and binder names have no part in it. The caller hashes the text.

- A toolchain constant is written by name.
- A function of a checked module is written by name and type. It must be one of the AST's functions
  and be declared in that AST's module, so no hand-written definition can pass as one.
- Every other constant is written by content, transitively, under its name.
- A proof inside a term is written `_`: the kernel holds any two proofs of one proposition equal,
  and the surrounding term fixes the proposition.

No name can be read as anything else. Every parenthesis opens with a keyword, a bound variable is `#` and a number, and
a string literal is `(str ..)`, so a bare or quoted word is always a constant.
-/

open Lean Meta

namespace PropertyCheck

structure Scope where
  env : Environment
  replayer : StatementCheck.Replayer
  /-- Each AST function's constant, with the module it must be declared in. -/
  generated : Std.HashMap Name Name
  /-- Generated functions to write by content all the same. -/
  expand : Name → Bool := fun _ => false

def Scope.moduleOf (s : Scope) (n : Name) : Option Name :=
  (s.env.getModuleIdxFor? n).map fun i => s.env.header.moduleNames[i.toNat]!

def Scope.isToolchain (s : Scope) (n : Name) : Bool := s.replayer.fromToolchain s.env n

def Scope.isGenerated (s : Scope) (n : Name) : Bool :=
  match s.generated[n]? with
  | some m => s.moduleOf n == some m
  | none => false

structure Item where
  kind : String
  name : Name
  text : String

structure State where
  seen : NameSet := {}
  items : Array Item := #[]

abbrev FreezeM := StateT State MetaM

private def plain (s : String) : Bool :=
  !s.isEmpty && s.all fun c => c.isAlphanum && c.toNat < 128 || c == '_' || c == '\''

/-- Unambiguous: a string part that is not a plain identifier, or that reads as a number or a proof, is quoted. -/
def nameText : Name → String
  | .anonymous => "[anonymous]"
  | .str p s =>
    let part := if plain s && !s.front.isDigit && s != "_" then s else (Json.str s).compress
    if p.isAnonymous then part else nameText p ++ "." ++ part
  | .num p n => nameText p ++ "." ++ toString n

private def levelText (params : List Name) (l : Level) : String := go l.normalize
where
  go : Level → String
    | .zero => "0"
    | .succ l => s!"(succ {go l})"
    | .max a b => s!"(max {go a} {go b})"
    | .imax a b => s!"(imax {go a} {go b})"
    | .param n => match params.idxOf? n with
      | some i => s!"u{i}"
      | none => s!"(param {nameText n})"
    | .mvar _ => "(mvar)"

/-- Compiler-made helpers whose number or owner depends on what else the file holds, so their name
says nothing: they are written in place. A person's definition with such a name is written in place
too, so the choice cannot hide content. -/
def writtenInPlace : Name → Bool
  | .str _ s => s == "_unary" || s == "_mutual" || s == "_f" || numbered "match_" s || numbered "_sparseCasesOn_" s
  | _ => false
where
  numbered (start s : String) : Bool := s.startsWith start && (s.drop start.length).all Char.isDigit

structure Ctx where
  scope : Scope
  params : List Name
  vars : FVarIdMap Nat := {}
  depth : Nat := 0

def Ctx.bind (c : Ctx) (x : Expr) : Ctx := { c with vars := c.vars.insert x.fvarId! c.depth, depth := c.depth + 1 }

mutual

/-- The canonical text of `e`; the state collects every definition it needs. -/
partial def term (c : Ctx) (e : Expr) : FreezeM String := do
  match e with
  | .mdata _ e => return ← term c e
  | .sort l => return s!"(sort {levelText c.params l})"
  | .lit (.natVal n) => return toString n
  | .lit (.strVal s) => return s!"(str {(Json.str s).compress})"
  | .forallE n t b i => return ← binder "forall" c n t b i
  | _ => pure ()
  if ← isProof e then return "_"
  match e with
  | .fvar id => match c.vars.get? id with
    | some i => return s!"#{i}"
    | none => throwError "free variable in a frozen term"
  | .const n ls => constant c n ls
  | .app .. =>
    let args ← e.getAppArgs.mapM (term c)
    return s!"(app {← term c e.getAppFn} {" ".intercalate args.toList})"
  | .lam n t b i => binder "fun" c n t b i
  | .letE n t v b _ =>
    let head := s!"(let {← term c t} {← term c v}"
    withLetDecl n t v fun x => return s!"{head} {← term (c.bind x) (b.instantiate1 x)})"
  | .proj s i b =>
    visit c.scope s
    return s!"(proj {nameText s} {i} {← term c b})"
  | _ => throwError "unexpected term in a frozen statement: {e}"

private partial def binder (kind : String) (c : Ctx) (n : Name) (t b : Expr) (i : BinderInfo) : FreezeM String := do
  let type ← term c t
  withLocalDecl n i t fun x => return s!"({kind} {type} {← term (c.bind x) (b.instantiate1 x)})"

private partial def constant (c : Ctx) (n : Name) (ls : List Level) : FreezeM String := do
  if writtenInPlace n && !c.scope.isToolchain n && !c.scope.isGenerated n then
    if let some (.defnInfo d) := c.scope.env.find? n then
      if d.safety == .safe then
        return s!"(inline {← term c (d.value.instantiateLevelParams d.levelParams ls)})"
  visit c.scope n
  if ls.isEmpty then return nameText n
  return s!"{nameText n}.\{{",".intercalate (ls.map (levelText c.params))}}"

/-- Adds the item for `n`, and through it everything `n` means. -/
partial def visit (s : Scope) (n : Name) : FreezeM Unit := do
  if (← get).seen.contains n || s.isToolchain n then return
  modify fun st => { st with seen := st.seen.insert n }
  let some info := s.env.find? n | throwError "missing constant {n}"
  let c : Ctx := { scope := s, params := info.levelParams }
  let levels := info.levelParams.length
  let add (kind : String) (parts : List String) : FreezeM Unit :=
    let text := s!"({kind} {nameText n} {levels} {" ".intercalate parts})"
    modify fun st => { st with items := st.items.push { kind, name := n, text } }
  if s.isGenerated n && !s.expand n then return ← add "generated" [← term c info.type]
  match info with
  | .defnInfo d =>
    let kind := match d.safety with | .safe => "def" | .unsafe => "unsafe-def" | .partial => "partial-def"
    add kind [← term c d.type, ← term c d.value]
  | .opaqueInfo d => add "opaque" [← term c d.type, ← term c d.value]
  | .axiomInfo d => add "axiom" [← term c d.type]
  | .thmInfo d => add "theorem" [← term c d.type]
  | .quotInfo _ => add "quot" []
  | .ctorInfo d => visit s d.induct
  | .recInfo d => d.all.forM (visit s)
  | .inductInfo d =>
    let ctors ← d.ctors.mapM fun ctor => do
      let ctorInfo ← getConstInfoCtor ctor
      let names := (binderNames ctorInfo.type).map nameText
      return s!"({nameText ctor} [{" ".intercalate names}] {← term { c with params := ctorInfo.levelParams } ctorInfo.type})"
    add "inductive" ([toString d.numParams, ← term c d.type] ++ ctors)
    d.all.forM (visit s)

/-- A constructor's binder names are its fields' names, which a reader relies on. -/
partial def binderNames : Expr → List Name
  | .forallE n _ b _ => n.eraseMacroScopes :: binderNames b
  | _ => []

end

def sorted (items : Array Item) : Array Item := items.qsort fun a b => nameText a.name < nameText b.name

end PropertyCheck
