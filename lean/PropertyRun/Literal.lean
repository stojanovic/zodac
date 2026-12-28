import PropertyRun.Compile

/-!
The alternative to `compile`: an input becomes a literal Lean term, and the statement at that term is decided by the
kernel. Far too slow for random testing, but it needs no compiler, so it can confirm one counterexample independently.
-/

open Lean Meta

namespace PropertyRun

private def intLit (n : Int) : Expr :=
  if n < 0 then mkApp (mkConst ``Int.negSucc) (mkRawNatLit (-n - 1).toNat) else mkApp (mkConst ``Int.ofNat) (mkRawNatLit n.toNat)

/-- The literal term of type `t` that `readerFor` would read from the same JSON. -/
partial def literal (t : Expr) (j : Json) : MetaM Expr := do
  let t ← headType t
  match t.getAppFnArgs with
  | (``Int, _) => return intLit (← ofExcept (readInt j))
  | (``Nat, _) => return mkRawNatLit (← ofExcept (readNat j))
  | (``Bool, _) => return toExpr (← ofExcept (readBool j))
  | (``String, _) => return toExpr (← ofExcept (readString j))
  | (``List, #[a]) => mkListLit a (← (← ofExcept j.getArr?).toList.mapM (literal a))
  | (``Semantics.IntMap, #[a]) => literal (mkApp (mkConst ``List [0]) (mkApp2 (mkConst ``Prod [0, 0]) (mkConst ``Int) a)) j
  | (``Option, #[a]) => if j.isNull then return mkApp (mkConst ``Option.none [0]) a else return mkApp2 (mkConst ``Option.some [0]) a (← literal a j)
  | (``Prod, #[k, a]) =>
    return mkApp4 (mkConst ``Prod.mk [0, 0]) k a (← literal k (← field "key")) (← literal a (← field "value"))
  | (``Subtype, #[a, p]) =>
    let x ← literal a j
    let holds := p.beta #[x]
    let proof := mkApp3 (mkConst ``of_decide_eq_true) holds (← synthInstance (mkApp (mkConst ``Decidable) holds)) (← mkEqRefl (mkConst ``Bool.true))
    return mkApp4 (mkConst ``Subtype.mk [1]) a p x proof
  | (``Except, #[e, a]) =>
    if ← ofExcept (readBool (← field "ok")) then return mkApp3 (mkConst ``Except.ok [0, 0]) e a (← literal a (← field "value"))
    return mkApp3 (mkConst ``Except.error [0, 0]) e a (← literal e (← field "error"))
  | _ =>
    if let some texts ← textsOf? t then
      if let some (ctor, _) := texts.find? fun (_, text) => j == .str text then
        return mkAppN (mkConst ctor t.getAppFn.constLevels!) t.getAppArgs
    else for s in ← shapesOf t do
      if let some (key, value) := s.tag then
        unless (← field key) == value do continue
      let args ← s.fields.mapM fun (key, ty) => do literal ty (← field key)
      return mkAppN (mkAppN (mkConst s.ctor t.getAppFn.constLevels!) t.getAppArgs) args
    throwError "no variant of {t} matches {j.compress}"
where
  field (key : String) : MetaM Json := ofExcept (j.getObjVal? key)

/-- The statement at one input, and its `Decidable` instance. -/
partial def instantiated (type : Expr) (input : Array Json) : MetaM (Expr × Expr) := do
  let p ← go type input.toList
  let (inst, _) ← ((decidable p).run `literal).run {}
  return (p, inst)
where
  /-- A hypothesis takes no argument, so one between two binders stays in the statement. -/
  go (p : Expr) (rest : List Json) : MetaM Expr := do
    let j :: later := rest | return p
    match p with
    | .mdata _ e => go e rest
    | .letE _ _ v b _ => go (b.instantiate1 v) rest
    | .forallE n d b _ =>
      if ← isProp d then withLocalDeclD n d fun h => do mkForallFVars #[h] (← go (b.instantiate1 h) rest)
      else go (b.instantiate1 (← literal d j)) later
    | _ => throwError "more arguments than binders"

/-- Whether the statement holds at one input, decided by kernel reduction alone. -/
def kernelDecides (type : Expr) (input : Array Json) : MetaM (Option Bool) := do
  let (p, inst) ← instantiated type input
  let value ← ofExceptKernelException (Kernel.whnf (← getEnv) {} (mkApp2 (mkConst ``Decidable.decide) p inst))
  return if value.isConstOf ``Bool.true then some true else if value.isConstOf ``Bool.false then some false else none

end PropertyRun
