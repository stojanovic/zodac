import Semantics.Fuel

/-! The proof steps the fixed tactic needs to look at the goal for. They only choose which existing lemma or case
split to use, and the kernel checks the result like any other proof. -/

namespace Semantics

open Lean Meta Elab Tactic

/-- Runs `t` with Lean's limit of work to itself. `cases p <;> translation_call …` repeats the proof for each case, and
together they pass a limit that each one is well within. What `t` used is not counted afterwards. -/
elab "translation_own_limit" "(" t:tacticSeq ")" : tactic => do
  let start ← IO.getNumHeartbeats
  withCurrHeartbeats (evalTactic t)
  IO.setNumHeartbeats start

/-- A value of an inductive type with several constructors (a union, `T | null`, a `Result`), which has to be taken
apart before a field of its encoding can be read. -/
private def splits (e : Lean.Expr) : MetaM Bool := do
  if e.hasLooseBVars || e.hasExprMVar then return false
  let .const type _ := (← whnf (← inferType e)).getAppFn | return false
  -- Both have two constructors, and the arithmetic and boolean lemmas need them whole.
  if type == ``Int || type == ``Bool then return false
  let .inductInfo info ← getConstInfo type | return false
  return info.ctors.length > 1 && (← whnf e).getAppFn.constName?.all (!info.ctors.contains ·)

private def isOption (e : Lean.Expr) : MetaM Bool := return (← whnf (← inferType e)).isAppOfArity ``Option 1

/-- The first value whose field the goal reads through its encoding, as `x` in `getField (encode x) "kind"`, or
branches on, or the first `T | null` value a call still takes: after a null check the callee's theorem is about the `T` inside. -/
private def readValue? (goal : Lean.Expr) : MetaM (Option Lean.Expr) := do
  let found ← IO.mkRef none
  Meta.forEachExpr' goal fun e => do
    if (← found.get).isSome then return false
    if e.isAppOfArity ``limit 3 then
      let some (_, args) := (e.getArg! 2).listLit? | return true
      for arg in args do
        if arg.isAppOfArity ``Encode.encode 3 && (← found.get).isNone then
          let value := arg.getArg! 2
          if !value.hasLooseBVars && (← isOption value) && (← splits value) then found.set (some value)
      return true
    let operands := if e.isAppOfArity ``getField 2 || e.isAppOfArity ``choose 3 then #[e.getArg! 0]
      else if e.isAppOfArity ``binop 3 then #[e.getArg! 1, e.getArg! 2]
      else #[]
    for operand in operands do
      if operand.isAppOfArity ``Encode.encode 3 then
        let value := operand.getArg! 2
        -- The list itself: the definition matches on it, and `uncons` of a known list computes.
        let x := if value.isAppOfArity ``uncons 2 then value.getArg! 1 else value
        if (← found.get).isNone && (← splits x) then found.set (some x)
    return true
  found.get

/-- Case-splits the first value the goal reads a field of. Fails when there is none. -/
elab "translation_split_read" : tactic => withMainContext do
  let some x ← readValue? (← instantiateMVars (← getMainTarget)) | throwError "no field read needs a case split"
  let stx ← Term.exprToSyntax x
  evalTactic (← `(tactic| cases h__read : $stx:term))

private def isBool (e : Lean.Expr) : MetaM Bool := return (← whnf (← inferType e)).isConstOf ``Bool

/-- Every way to give each `T | null` binder of a call's theorem a plain `T` or `null`. The theorem as it is comes with
them only when it takes a boolean, which the caller's goal holds by its value. -/
private partial def callForms (proof : Lean.Expr) : MetaM (Array Lean.Expr) := do
  -- An induction hypothesis is typed by a motive applied to its case, which only reducing shows.
  forallTelescopeReducing (← inferType proof) fun xs body => do
    let some (_, call, _) := body.eq? | return #[]
    unless call.isAppOfArity ``limit 3 do return #[]
    let some (_, args) := (call.getArg! 2).listLit? | return #[]
    let encoded := args.filterMap fun arg => if arg.isAppOfArity ``Encode.encode 3 then some (arg.getArg! 2) else none
    let nullable ← xs.filterM fun x => pure (encoded.contains x) <&&> isOption x
    -- A theorem per combination: past three parameters they would cost every proof more than they are worth.
    if nullable.size > 3 then return #[]
    let takesBool ← encoded.anyM isBool
    let rec go (i : Nat) (binders values : Array Lean.Expr) (changed : Bool) : MetaM (Array Lean.Expr) := do
      if h : i < xs.size then
        let x := xs[i]
        let type := (← inferType x).replaceFVars (xs.extract 0 i) values
        let keep ← withLocalDecl (← x.fvarId!.getUserName) (← x.fvarId!.getBinderInfo) type fun y =>
          go (i + 1) (binders.push y) (values.push y) changed
        unless nullable.contains x do return keep
        let inner := (← whnf type).appArg!
        let null ← go (i + 1) binders (values.push (← mkAppOptM ``Option.none #[inner])) true
        let plain ← withLocalDeclD (← x.fvarId!.getUserName) inner fun y => do
          go (i + 1) (binders.push y) (values.push (← mkAppM ``Option.some #[y])) true
        return keep ++ null ++ plain
      else if changed then return #[← mkLambdaFVars binders (mkAppN proof values)]
      else return #[]
    go 0 #[] #[] takesBool

/-- Adds, for the theorem of every call the proof may use, the forms a caller's goal can hold that the theorem alone does
not match: a plain `T` and `null` where it takes a `T | null`, and a boolean by its value. -/
elab "translation_calls" "[" ts:Lean.Parser.Tactic.simpLemma,* "]" : tactic => withMainContext do
  let mut calls := #[]
  for t in ts.getElems do
    let name := t.raw[2]
    if t.raw[1].isNone && name.isIdent then
      if let some (.const c us) ← Term.resolveId? name then
        if ← isProp (← inferType (.const c us)) then calls := calls.push (.const c us)
  for h in ← getLCtx do
    if !h.isImplementationDetail && (← isProp h.type) then calls := calls.push h.toExpr
  for call in calls do
    for proof in ← callForms call do
      let goal ← getMainGoal
      let (h, goal) ← (← goal.assert `call (← inferType proof) proof).intro1
      replaceMainGoal [goal]
      goal.withContext do
        let h := mkIdent (← h.getUserName)
        evalTactic (← `(tactic| simp only [Semantics.encode_some, Semantics.encode_none, Semantics.encode_subtype, Semantics.encode_bool] at $h:ident))

/-- A fold whose start is a bare `[]`, `null` or a record of them, which carries no type to match an `encode` with. -/
theorem foldValues_encode_start {α β : Type} [Encode α] [Encode β] (f : Value → Value → Result) (g : β → α → β)
    (xs : List α) (b : β) (start : Value) (hs : start = encode b)
    (h : ∀ b a, f (encode b) (encode a) = .ok (encode (g b a))) :
    foldValues f (encode xs) start = .ok (encode (xs.foldl g b)) := by
  subst hs; exact foldValues_encode f g h xs b

/-- Every `List.foldl g b xs` in the goal: the definition's own folds, whose types the evaluated ones lost. -/
private def leanFolds (goal : Lean.Expr) : MetaM (Array Lean.Expr) := do
  let found ← IO.mkRef #[]
  Meta.forEachExpr' goal fun e => do
    if e.isAppOfArity ``List.foldl 5 && !e.hasLooseBVars && !e.hasExprMVar then found.modify (·.push e)
    return true
  found.get

/-- Rewrites one evaluated fold with an untyped start by the first of the definition's folds over the same list whose
step `t` proves to agree. With `using g`, the step is `g`, as the translator rendered it, and only the start is taken from
the definition's fold. -/
elab "translation_fold_start" "(" t:tactic ")" step:(" using " term)? : tactic => withMainContext do
  for fold in ← leanFolds (← instantiateMVars (← getMainTarget)) do
    let args := fold.getAppArgs
    let [g, b, xs] ← [args[2]!, args[3]!, args[4]!].mapM (Term.exprToSyntax ·) | continue
    let g := (step.map fun s => (⟨s.raw[1]⟩ : Term)).getD g
    let saved ← saveState
    try
      evalTactic (← `(tactic| (rw [Semantics.foldValues_encode_start _ $g $xs $b _ (by rfl) ?_]; rotate_right; focus ($t; done))))
      return
    catch _ => saved.restore
  throwError "no fold starts from an untyped value"

mutual

/-- The `x : type` that `v` encodes, when `v` is an encoding that lost its type: `simp` writes a boolean, a `null` and a
union's case out, and the record or list around them then matches no `encode`. -/
private partial def decoded? (type v : Lean.Expr) : MetaM (Option Lean.Expr) := do
  let v ← instantiateMVars v
  if v.hasExprMVar then return none
  if v.isAppOfArity ``Encode.encode 3 then
    if ← isDefEq (v.getArg! 0) type then return some (v.getArg! 2)
  let type ← whnf type
  match type.getAppFnArgs, v.getAppFnArgs with
  | (``Int, _), (``Value.int, #[n]) => return some n
  | (``Bool, _), (``Value.bool, #[b]) => return some b
  | (``String, _), (``Value.str, #[s]) => return some s
  | (``Option, #[a]), (``Value.null, _) => return some (← mkAppOptM ``Option.none #[a])
  | (``Option, #[a]), _ => (← decoded? a v).mapM fun x => mkAppM ``Option.some #[x]
  | (``List, #[a]), (``Value.array, #[items]) =>
    let some (_, items) := items.listLit? | return none
    let mut values := []
    for item in items do
      let some x ← decoded? a item | return none
      values := values ++ [x]
    return some (← mkListLit a values)
  | (``Int, _), _ | (``Bool, _), _ | (``String, _), _ | (``List, _), _ => return none
  | (n, params), _ =>
    let some (.inductInfo info) := (← getEnv).find? n | return none
    for ctor in info.ctors do
      let saved ← saveState
      let made := mkAppN (mkConst ctor type.getAppFn.constLevels!) params
      let (fields, _, _) ← forallMetaTelescopeReducing (← inferType made)
      let x := mkAppN made fields
      if ← (do isEncoding (← whnf (← mkAppM ``Encode.encode #[x])) v) <&&> fields.allM fun f => return !(← instantiateMVars f).hasExprMVar then
        return some (← instantiateMVars x)
      saved.restore
    return none

/-- Whether `v` is `encoded`, the encoding of a constructor, for some values of its fields, which it then assigns. -/
private partial def isEncoding (encoded v : Lean.Expr) : MetaM Bool := do
  match encoded.getAppFnArgs, v.getAppFnArgs with
  | (``Value.record, #[wanted]), (``Value.record, #[given]) =>
    let (some wanted, some given) := (← pairs? wanted, ← pairs? given) | return false
    if wanted.length != given.length then return false
    (wanted.zip given).allM fun ((key, field), (key', value)) => do
      unless ← isDefEq key key' do return false
      if field.isAppOfArity ``Encode.encode 3 then
        let hole ← whnf (field.getArg! 2)
        if hole.isMVar then
          let some x ← decoded? (field.getArg! 0) value | return false
          return ← isDefEq hole x
      isDefEq field value
  | _, _ => if encoded.hasExprMVar then return false else isDefEq encoded v

private partial def pairs? (items : Lean.Expr) : MetaM (Option (List (Lean.Expr × Lean.Expr))) := do
  match (← whnf items).getAppFnArgs with
  | (``List.nil, _) => return some []
  | (``List.cons, #[_, item, rest]) =>
    let (``Prod.mk, #[_, _, key, value]) := (← whnf item).getAppFnArgs | return none
    return (← pairs? rest).map ((key, value) :: ·)
  | _ => return none

end

/-- `e`, which joins the lists `a` and `b`, as one written-out list, when both are. In `[null, n]` the second item has the
type of a number and the first has none, so neither gives the type of the list. -/
private def written? (e a b : Lean.Expr) : MetaM (Option Simp.Result) := do
  let itemsOf (v : Lean.Expr) : MetaM (Option (List Lean.Expr)) := do
    if v.isAppOfArity ``Value.array 1 then return (v.getArg! 0).listLit?.map (·.2)
    if v.isAppOfArity ``Encode.encode 3 then
      let some (_, xs) := (v.getArg! 2).listLit? | return none
      return some (← xs.mapM fun x => mkAppM ``Encode.encode #[x])
    return none
  let some xs ← itemsOf a | return none
  let some ys ← itemsOf b | return none
  let list ← mkAppM ``Value.array #[← mkListLit (mkConst ``Value) (xs ++ ys)]
  let expr ← mkAppOptM ``Except.ok #[mkConst ``String, none, list]
  return some { expr, proof? := some (← mkExpectedTypeHint (← mkEqRefl expr) (← mkEq e expr)) }

@[translation_simp] theorem Value.concat_written (xs ys : List Value) : concatValues (.array xs) (.array ys) = .ok (.array (xs ++ ys)) := rfl

/-- `[...xs, x]` and `[x, ...ys]` where the written-out items lost their type: the other list still has it. -/
simproc [translation_simp] Value.appendedItems (concatValues _ _) := fun e => withDefault do
  let_expr concatValues a b := e | return .continue
  let listOf? (v : Lean.Expr) : MetaM (Option Lean.Expr) := do
    unless v.isAppOfArity ``Encode.encode 3 do return none
    let type := v.getArg! 0
    return if (← whnfR type).isAppOfArity ``List 1 then some type else none
  let sides ← match ← listOf? a, ← listOf? b with
    | some type, none => if b.isAppOf ``Value.array then pure ((← decoded? type b).map (a.getArg! 2, ·)) else pure none
    | none, some type => if a.isAppOf ``Value.array then pure ((← decoded? type a).map (·, b.getArg! 2)) else pure none
    | _, _ => pure none
  let some (xs, ys) := sides | return (← written? e a b).elim .continue .visit
  let proof ← mkAppM ``concatValues_encode #[xs, ys]
  let some (_, _, result) := (← inferType proof).eq? | return .continue
  return .visit { expr := result, proof? := some (← mkExpectedTypeHint proof (← mkEq e result)) }

/-- Rewrites with the theorem `proof` of a callee the first call in the goal whose arguments lost their types. -/
private def rewriteCall (goal : MVarId) (proof : Lean.Expr) : MetaM (Option MVarId) := goal.withContext do
  let target ← instantiateMVars (← goal.getType)
  let calls ← IO.mkRef #[]
  Meta.forEachExpr' target fun e => do
    if e.isAppOfArity ``limit 3 && !e.hasLooseBVars && !e.hasExprMVar then calls.modify (·.push e)
    return true
  for call in ← calls.get do
    let some (_, given) := (call.getArg! 2).listLit? | continue
    let saved ← saveState
    let (xs, _, type) ← forallMetaTelescopeReducing (← inferType proof)
    if let some (_, callee, result) := type.eq? then
      if (← takes callee call given) && (← xs.allM fun x => return !(← instantiateMVars x).hasExprMVar) then
        let proof ← instantiateMVars (mkAppN proof xs)
        let r ← goal.rewrite target (← mkExpectedTypeHint proof (← mkEq call (← instantiateMVars result)))
        return some (← goal.replaceTargetEq r.eNew r.eqProof)
    saved.restore
  return none
where
  /-- Whether `callee`, the call a theorem is about, is `call` for some values, which it then assigns. -/
  takes (callee call : Lean.Expr) (given : List Lean.Expr) : MetaM Bool := do
    unless callee.isAppOfArity ``limit 3 do return false
    let some (_, wanted) := (callee.getArg! 2).listLit? | return false
    unless wanted.length == given.length && (← isDefEq (callee.getArg! 0) (call.getArg! 0)) do return false
    unless ← isDefEq (callee.getArg! 1) (call.getArg! 1) do return false
    (wanted.zip given).allM fun (w, v) => do
      unless w.isAppOfArity ``Encode.encode 3 do return ← isDefEq w v
      let some x ← decoded? (← instantiateMVars (w.getArg! 0)) v | return false
      isDefEq (w.getArg! 2) x

/-- Rewrites a call whose arguments were written out by a case split, as a union passed on whole after a test of its tag,
which the callee's theorem alone does not match any more. Fails when there is none. -/
elab "translation_decode_call" "[" ts:Lean.Parser.Tactic.simpLemma,* "]" : tactic => withMainContext do
  let mut proofs := #[]
  for t in ts.getElems do
    let name := t.raw[2]
    if t.raw[1].isNone && name.isIdent then
      if let some (.const c us) ← Term.resolveId? name then
        if ← isProp (← inferType (.const c us)) then proofs := proofs.push (Lean.Expr.const c us)
  for h in ← getLCtx do
    if !h.isImplementationDetail && (← isProp h.type) then proofs := proofs.push h.toExpr
  for proof in proofs do
    if let some goal ← rewriteCall (← getMainGoal) proof then
      replaceMainGoal [goal]
      return
  throwError "no call has arguments that lost their types"

end Semantics
