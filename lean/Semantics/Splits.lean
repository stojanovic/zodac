import Semantics.Fuel

/-! Two proof steps the fixed tactic needs to look at the goal for. Both only choose which existing lemma or case
split to use, and the kernel checks the result like any other proof. -/

namespace Semantics

open Lean Meta Elab Tactic

/-- A value of an inductive type with several constructors (a union, `T | null`, a `Result`), which has to be taken
apart before a field of its encoding can be read. -/
private def splits (e : Lean.Expr) : MetaM Bool := do
  if e.hasLooseBVars || e.hasExprMVar then return false
  let .const type _ := (← whnf (← inferType e)).getAppFn | return false
  -- Both have two constructors, and the arithmetic and boolean lemmas need them whole.
  if type == ``Int || type == ``Bool then return false
  let .inductInfo info ← getConstInfo type | return false
  return info.ctors.length > 1 && (← whnf e).getAppFn.constName?.all (!info.ctors.contains ·)

/-- The first value whose field the goal reads through its encoding, as `x` in `getField (encode x) "kind"`. -/
private def readValue? (goal : Lean.Expr) : MetaM (Option Lean.Expr) := do
  let found ← IO.mkRef none
  Meta.forEachExpr' goal fun e => do
    if (← found.get).isSome then return false
    let operands := if e.isAppOfArity ``getField 2 then #[e.getArg! 0] else if e.isAppOfArity ``binop 3 then #[e.getArg! 1, e.getArg! 2] else #[]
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
step `t` proves to agree. -/
elab "translation_fold_start" "(" t:tactic ")" : tactic => withMainContext do
  for fold in ← leanFolds (← instantiateMVars (← getMainTarget)) do
    let args := fold.getAppArgs
    let [g, b, xs] ← [args[2]!, args[3]!, args[4]!].mapM (Term.exprToSyntax ·) | continue
    let saved ← saveState
    try
      evalTactic (← `(tactic| (rw [Semantics.foldValues_encode_start _ $g $xs $b _ (by rfl) ?_]; rotate_right; focus ($t; done))))
      return
    catch _ => saved.restore
  throwError "no fold starts from an untyped value"

end Semantics
