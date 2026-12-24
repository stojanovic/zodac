import PropertyCheck.Freeze

/-!
What a statement assumes: the generated functions that decide when it says anything at all. If `isValid` starts to
return false for every input, a theorem about valid inputs stays proven and its statement does not change, but it no
longer says anything. So these functions are frozen by content, next to a statement that names them only.

The walk follows the statement and every hand-written definition in it, applied to its actual arguments. These count as
premises: the domain of every binder, the condition of an `if`, and what a `match` or a recursion runs on. A claim is a
comparison, or claims joined by `∧` and `∃`. Any other proposition or Boolean (`∨`, a negated `∧`, an equivalence of
anything but single comparisons, a toolchain predicate such as `List.Pairwise`) could hide a premise, so all of it
counts as one.
-/

open Lean Meta

namespace PropertyCheck

/-- The state holds everything premises have reached, with generated functions followed into their bodies. -/
private abbrev PremiseM := ReaderT Scope (StateRefT State MetaM)

private def premise (e : Expr) : PremiseM Unit := do
  let c := (← getLCtx).foldl (fun c x => c.bind x.toExpr) { scope := ← read, params := [] : Ctx }
  let (_, reached) ← (term c e).run (← get)
  set reached

/-- How a term is read: as a proposition or Boolean claimed to hold or to fail, or as a value inside a claim. A
proposition or Boolean read as a value counts as a premise, and so does a test passed as a function: next to another
one it can say that one implies the other, as in `true ∈ [!p, q]` or `[p] ≤ [q]`. -/
private inductive Reading where
  | holds
  | fails
  | value

private def Reading.negate : Reading → Reading
  | .holds => .fails
  | .fails => .holds
  | .value => .value

/-- Toolchain definitions that recurse on one of their arguments. `casesOn` and `recOn` are unfolded to their recursor. -/
private def isRecursion (n : Name) : Bool := ["brecOn", "binductionOn", "fix", "fixF"].contains n.getString!

private def isRecursorAlias (n : Name) : Bool := ["casesOn", "recOn"].contains n.getString!

private def isLiteral (e : Expr) : Bool := e.isConstOf ``Bool.true || e.isConstOf ``Bool.false

/-- Under any name: a definition can call `Bool` something else. -/
private def isTruth (type : Expr) : MetaM Bool := do
  let type ← whnf type
  return type.isProp || type.isConstOf ``Bool

/-- Whether an operator with this instance means what it means in the toolchain. An instance built in place, held in a
variable or made by the project can say that `a ≤ b` when `a` implies `b`. Its types and its decisions of a proposition
cannot. Any constructor counts as building one in place: `s.env` does not know which types are classes. -/
private def isStandard (s : Scope) (inst : Expr) : MetaM Bool := do
  let harmless (type : Expr) : MetaM Bool :=
    forallTelescopeReducing type fun _ result => return result.isSort && !result.isProp || result.isAppOf ``Decidable
  let constants ← inst.getUsedConstants.allM fun n => do
    match s.env.find? n with
    | some (.ctorInfo _) => return false
    | some info => if s.isToolchain n then return true else harmless info.type
    | none => return false
  return constants && (← (collectFVars {} inst).fvarIds.allM fun x => do
    let type ← x.getType
    if ← isProp type <||> harmless type then return true
    -- A class is a structure, and a plain value such as the `n` of `Fin n` rarely is one.
    let .const n _ := (← whnf type).getAppFn | return false
    return !(s.env.find? n matches some (.inductInfo { ctors := [_], .. })))

/-- A single comparison or call. Between two of these an equivalence is a claim about both; `(p ∧ q) ↔ p` is not one,
since it says `p → q`. -/
private partial def isAtom (s : Scope) (e : Expr) : MetaM Bool := do
  match e.getAppFnArgs with
  | (``Eq, #[t, a, b]) => return !(← isTruth t) || isLiteral b && (← isAtom s a) || isLiteral a && (← isAtom s b)
  | (``LE.le, #[t, i, _, _]) | (``LT.lt, #[t, i, _, _]) | (``GE.ge, #[t, i, _, _]) | (``GT.gt, #[t, i, _, _]) =>
    return !(← isTruth t) && (← isStandard s i)
  | (``Decidable.decide, #[p, _]) => isAtom s p
  | (n, _) => return e.getAppFn.isFVar || isLiteral e || s.isGenerated n

private partial def withoutMData (e : Expr) : Expr := e.replace fun
  | .mdata _ e => some (withoutMData e)
  | _ => none

mutual

private partial def walk (r : Reading) (e : Expr) : PremiseM Unit := do
  if e.isHeadBetaTarget then return ← walk r e.headBeta
  match e with
  | .forallE n d b i =>
    premise d
    withLocalDecl n i d fun x => walk r (b.instantiate1 x)
  | .lam n d b i =>
    premise d
    withLocalDecl n i d fun x => walk r (b.instantiate1 x)
  | .letE _ _ v b _ => walk r (b.instantiate1 v)
  | .proj _ _ x => walk .value x
  | .const .. | .app .. =>
    if ← isProof e then return
    if r matches .value then
      if ← forallTelescopeReducing (← inferType e) fun _ result => isTruth result then
        return ← unless isLiteral e do premise e
    application r e
  | _ => return

private partial def application (r : Reading) (e : Expr) : PremiseM Unit := do
  let s ← read
  let args := e.getAppArgs
  let .const n us := e.getAppFn | variableHead r e.getAppFn args
  match n, args with
  | ``Decidable.decide, #[p, _] => walk r p
  | ``Not, #[p] | ``not, #[p] => walk r.negate p
  | ``And, #[p, q] | ``and, #[p, q] => if r matches .holds then do walk r p; walk r q else premise e
  | ``Or, #[p, q] | ``or, #[p, q] => if r matches .fails then do walk r p; walk r q else premise e
  | ``Iff, #[p, q] => do if (← isAtom s p) && (← isAtom s q) then walk r p; walk r q else premise e
  | ``Exists, #[d, p] => if r matches .holds then do premise d; walk r p else premise e
  | ``Eq, #[t, a, b] => equation r t a b
  | ``Ne, #[t, a, b] => equation r.negate t a b
  | ``BEq.beq, #[t, i, a, b] => do if ← isStandard s i then equation r t a b else premise e
  | ``LE.le, #[t, i, a, b] | ``LT.lt, #[t, i, a, b] | ``GE.ge, #[t, i, a, b] | ``GT.gt, #[t, i, a, b] =>
    if (← isTruth t) || !(← isStandard s i) then premise e else do walk .value a; walk .value b
  | ``Membership.mem, #[_, _, i, a, b] => do if ← isStandard s i then walk .value a; walk .value b else premise e
  | ``List.Perm, #[_, a, b] => do walk .value a; walk .value b
  | _, _ =>
    if s.isGenerated n then
      args.forM (walk .value)
    else if n == ``ite || n == ``dite || n == ``cond then
      if let some c := args[1]? then premise c
      let branches := if n == ``cond then 2 else 3
      (args.extract branches (branches + 2)).forM (walk r)
      (args.extract (branches + 2) args.size).forM (decider r)
    else if s.isToolchain n && isRecursion n then
      args.forM (decider r)
    else if let some (.recInfo i) := s.env.find? n then
      -- Parameters, motives and branches, then the indices and the value the recursor runs on, then further arguments.
      (args.extract 0 i.getFirstIndexIdx).forM (walk r)
      (args.extract i.getFirstIndexIdx (i.getMajorIdx + 1)).forM premise
      (args.extract (i.getMajorIdx + 1) args.size).forM (decider r)
    else if !s.isToolchain n || writtenInPlace n || isRecursorAlias n then
      match s.env.find? n with
      | some (.defnInfo d) => walk r ((withoutMData (d.value.instantiateLevelParams d.levelParams us)).beta args)
      | some (.ctorInfo _) => args.forM (walk .value)
      | _ => premise e
    else if r matches .value && !(← isTruth (← inferType e)) then
      args.forM (walk .value)
    else unless args.isEmpty do premise e

/-- `a = b`. A Boolean compared with a literal is itself claimed to hold or fail; other truths are claimed equivalent. -/
private partial def equation (r : Reading) (t a b : Expr) : PremiseM Unit := do
  let s ← read
  let against (x literal : Expr) : Option (Reading × Expr) :=
    if isLiteral literal then some (if literal.isConstOf ``Bool.true then r else r.negate, x) else none
  if let some (r, x) := against a b <|> against b a then walk r x
  else if ← isTruth t then
    if (← isAtom s a) && (← isAtom s b) then walk r a; walk r b else premise a; premise b
  else walk .value a; walk .value b

/-- An argument whose value a branch may be chosen by. A function is followed instead: it is a branch itself. -/
private partial def decider (r : Reading) (a : Expr) : PremiseM Unit := do
  if ← isProof a then return
  if (← whnf (← inferType a)).isForall then walk r a else premise a

/-- A variable, a projection or a `let` in function position. Nothing is known of a proposition a variable builds. -/
private partial def variableHead (r : Reading) (fn : Expr) (args : Array Expr) : PremiseM Unit := do
  if let .letE _ _ v b _ := fn then walk r (mkAppN (b.instantiate1 v) args)
  else if r matches .value && !(← isTruth (← inferType (mkAppN fn args))) then do walk .value fn; args.forM (walk .value)
  else premise (mkAppN fn args)

end

/-- The generated functions a statement assumes, each with its own content: its body, the types and hand-written
definitions it uses, and the signatures of the generated functions it calls. Those are assumed too, so a change to any
of them shows under its own name. -/
def assumptions (s : Scope) (type : Expr) : MetaM (Array (Name × String)) := do
  let ((), reached) ← ((walk .holds (withoutMData type)).run { s with expand := fun _ => true }).run {}
  ((sorted reached.items).filter (s.isGenerated ·.name)).mapM fun item => do
    let (_, own) ← (visit { s with expand := (· == item.name) } item.name).run {}
    return (item.name, "\n".intercalate ((sorted own.items).toList.map (·.text)))

structure Description where
  /-- The canonical text of the statement alone. -/
  statement : String
  /-- Everything else the statement means, sorted by name. -/
  items : Array Item
  assumed : Array (Name × String)

/-- The text to hash. The first line versions this format. -/
def Description.text (d : Description) : String :=
  "\n".intercalate ("property-freeze 1" :: s!"(statement {d.statement})" :: d.items.toList.map (·.text)) ++ "\n"

def describe (s : Scope) (thm : Name) : MetaM Description := do
  let info ← getConstInfo thm
  let (statement, state) ← (term { scope := s, params := info.levelParams } info.type).run {}
  return {
    statement := s!"{info.levelParams.length} {statement}", items := sorted state.items
    assumed := ← assumptions s info.type }

end PropertyCheck
