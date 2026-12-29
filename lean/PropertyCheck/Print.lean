import PropertyCheck.Assume
import Lean.Elab.Term

/-!
Prints a property for a reader who must not be told what it is meant to say: the statement under a
neutral name, and the definitions it needs. It prints from an environment holding the toolchain and
the property's constants, re-checked by the kernel, and nothing else a project module declared. So
project notation, unexpanders, delaborators and docstrings cannot take part. Lean's own notation is
used, and two things it hides are written out: implicit arguments of project definitions, and
instances other than the ones the toolchain itself would pick.
-/

open Lean Meta

namespace PropertyCheck

/-- `e` without metadata, which can carry options for the printer, and with every parameter explicit and without a
default, so an application of a project constant, a field or a variable never hides an argument. -/
private partial def plain (e : Expr) : Expr := e.replace fun
  | .mdata _ e => some (plain e)
  | .app (.app (.const ``optParam _) t) _ | .app (.app (.const ``autoParam _) t) _ => some (plain t)
  | .forallE n t b _ => some (.forallE n (plain t) (plain b) .default)
  | .lam n t b _ => some (.lam n (plain t) (plain b) .default)
  | _ => none

/-- Adds `n` through the kernel, after everything it depends on, in its `plain` form. -/
private partial def addConstant (closure : Std.HashMap Name ConstantInfo) (n : Name) : StateT NameSet MetaM Unit := do
  let some info := closure[n]? | return
  if (← get).contains n then return
  modify (·.insert n)
  let needs (ci : ConstantInfo) := ci.getUsedConstantsAsSet.toList.forM (addConstant closure)
  match info with
  | .defnInfo d =>
    needs info
    if let some own := (← getEnv).find? n then
      unless own.value?.map plain == some (plain d.value) do throwError "{n} is not the one Lean generates"
    else
      addDecl (.defnDecl { d with type := plain d.type, value := plain d.value })
      -- Another name for a type has the instances of that type, as an `abbrev` does in the source.
      if d.type.isSort then setReducibleAttribute n
  | .thmInfo d => needs info; addDecl (.thmDecl { d with type := plain d.type })
  | .opaqueInfo d => needs info; addDecl (.opaqueDecl { d with type := plain d.type })
  | .axiomInfo d => needs info; addDecl (.axiomDecl { d with type := plain d.type })
  | .ctorInfo d => addConstant closure d.induct
  | .recInfo d => d.all.forM (addConstant closure)
  | .quotInfo _ => return
  | .inductInfo d =>
    if (← getEnv).contains n then return
    d.all.forM fun m => modify (·.insert m)
    let types ← d.all.mapM fun (m : Name) => do
      let some (ConstantInfo.inductInfo i) := closure[m]? | throwError "missing inductive {m}"
      needs (.inductInfo i)
      let ctors ← i.ctors.mapM fun c => do
        let some info := closure[c]? | throwError "missing constructor {c}"
        needs info
        return { name := c, type := plain info.type : Constructor }
      return { name := m, type := plain i.type, ctors : InductiveType }
    addDecl (.inductDecl d.levelParams d.numParams types false)
    -- Lean's own case analysis, so a project definition under that name cannot stand in for it.
    d.all.forM fun m => mkCasesOn m

/-- The field names of a type with one constructor, from its binder names. -/
private def fieldNames (env : Environment) (n : Name) : List Name := Id.run do
  let some (.inductInfo i) := env.find? n | return []
  let [ctor] := i.ctors | return []
  if i.numIndices != 0 then return []
  let some (.ctorInfo info) := env.find? ctor | return []
  return (binderNames info.type).drop i.numParams

/-- Registers `T.f` as field `f` when its body is exactly that projection, so `x.f` and
`{ x with .. }` print as written. -/
private def registerFields (n : Name) : MetaM Unit := do
  let fields := (fieldNames (← getEnv) n).toArray
  if fields.isEmpty then return
  let i ← getConstInfoInduct n
  let ctor := i.ctors.head!
  let mut found : Array StructureFieldInfo := #[]
  for h : idx in *...fields.size do
    let f := fields[idx]
    let some (.defnInfo d) := (← getEnv).find? (n ++ f) | return
    let isProjection ← lambdaTelescope d.value fun xs body =>
      return xs.size == i.numParams + 1 && body == .proj n idx xs.back!
    unless isProjection do return
    found := found.push { fieldName := f, projFn := n ++ f, subobject? := none, binderInfo := .default }
  modifyEnv (registerStructure · { structName := n, fields := found })
  -- Lean makes this one with every structure, and reads `{ x with .. }` through it.
  let made ← getConstInfoCtor ctor
  let flat := mkFlatCtorOfStructCtorName ctor
  unless (← getEnv).contains flat do
    let value ← forallTelescope made.type fun xs _ => mkLambdaFVars xs (mkAppN (mkConst ctor (made.levelParams.map .param)) xs)
    addDecl (.defnDecl (← mkDefinitionValInferringUnsafe flat made.levelParams (made.type.inferImplicit i.numParams true) value .abbrev))
  for h : idx in *...found.size do
    modifyEnv (addProjectionFnInfo · found[idx].projFn ctor i.numParams idx false)

/-- Whether `holds` of the goal, or of every goal left by case analysis on at most `fuel` of its variables. -/
private partial def byCases (holds : MVarId → MetaM Bool) (fuel : Nat) (goal : MVarId) : MetaM Bool := goal.withContext do
  let saved ← saveState
  if ← (try holds goal catch _ => pure false) then return true
  saved.restore
  if fuel == 0 then return false
  for x in ← getLCtx do
    if x.isImplementationDetail then continue
    let ok ← try
        let goals ← goal.cases x.fvarId
        if goals.isEmpty then pure false else goals.allM fun g => byCases holds (fuel - 1) g.mvarId
      catch _ => pure false
    if ok then return true
    saved.restore
  return false

/-- The fields of a constructor application. -/
private def fields? (env : Environment) (e : Expr) : Option (Array Expr) := do
  let .const c _ := e.getAppFn | none
  let some (.ctorInfo ctor) := env.find? c | none
  return e.getAppArgs.extract ctor.numParams e.getAppNumArgs

/-- Whether the type of a result is printed with it, as for a number, a cast and a structure, or is that of a program. -/
private def showsResultType (env : Environment) (fn : Expr) : Bool :=
  [``OfNat.ofNat, ``Nat.cast, ``Int.cast, ``Pure.pure].any fn.isConstOf ||
    match fn.constName?.bind env.find? with
    | some (.ctorInfo c) => isStructure env c.induct
    | _ => false

/-- The arguments of a toolchain function that its printed form hides and nothing printed gives away: an implicit one
that only the type of a proof mentions, as `p` in `Classical.choose h`, or only the type of the result, as the modulus in
`Fin.castLE h i`. A type of the second kind matters only where a value is found by it, by an instance or by
`Classical.choice`: the empty list is the same for all. -/
private def hiddenArguments (fn : Expr) (args : Array Expr) : MetaM (Array Expr) := do
  let info ← getFunInfoNArgs fn args.size
  let mut hidden := #[]
  for h : i in *...args.size do
    let some param := info.paramInfo[i]? | continue
    if !(param.isImplicit || param.isStrictImplicit) || (← isProof args[i]) then continue
    let users := (Array.range args.size).filter fun j => info.paramInfo[j]?.any (·.backDeps.contains i)
    let isShown (j : Nat) : MetaM Bool := return !(info.paramInfo[j]?.any (·.isInstImplicit)) && !(← isProof args[j]!)
    if ← users.anyM isShown then continue
    if info.resultDeps.contains i then
      -- An `outParam` follows from the arguments the instance is found by.
      if showsResultType (← getEnv) fn || (domain (← inferType fn) i).any (·.isAppOf ``outParam) then continue
      -- An `Option` that a program runs in does not choose a value.
      if ← if ← isType args[i] then pure users.isEmpty else isTypeFormer args[i] then continue
    else if users.any fun j => info.paramInfo[j]?.any (·.isInstImplicit) then continue
    hidden := hidden.push args[i]
  return hidden
where
  domain : Expr → Nat → Option Expr
    | .forallE _ t _ _, 0 => some t
    | .forallE _ _ b _, i + 1 => domain b i
    | _, _ => none

/-- Whether `e` is a number as the toolchain reads it, so `0` is 0 and `-1` is -1. -/
private def isNumber (e : Expr) : MetaM Bool := do
  let usual (type inst : Expr) : MetaM Bool := do
    let some own ← withLCtx (← getLCtx) #[] (synthInstance? type) | return false
    withNewMCtxDepth (isDefEq own inst)
  let isNatural (e : Expr) : MetaM Bool := match e.getAppFnArgs with
    | (``OfNat.ofNat, #[t, n@(.lit _), inst]) => return !t.hasFVar && (← usual (mkApp2 (mkConst ``OfNat [← getDecLevel t]) t n) inst)
    | _ => return false
  match e.getAppFnArgs with
  | (``Neg.neg, #[t, inst, n]) => return (← isNatural n) && (← usual (mkApp (mkConst ``Neg [← getDecLevel t]) t) inst)
  | _ => isNatural e

/-- Whether `e` is a pattern a reader can take as printed: constructors, numbers and texts around the variables `ys`, so
its value fixes each of them. Anything else can print like one of these: another variable, which binds nothing, the name
of a definition, which reads as a variable, or a number that its instance makes another one. -/
private partial def isPattern (ys : Array Expr) (e : Expr) : MetaM Bool := do
  if ys.contains e || e matches .lit _ then return true
  if ← isProof e then return true
  if ← isNumber e then return true
  match e.getAppFnArgs with
  -- `x@p`, where `x` is a variable that a proof says is `p`.
  | (``namedPattern, #[_, x, p, _]) => return ys.contains x && (← isPattern ys p)
  | (``Char.ofNat, #[.lit _]) => return true
  | _ =>
    let some fields := fields? (← getEnv) e | return false
    unless (← hiddenArguments e.getAppFn e.getAppArgs).isEmpty do return false
    fields.allM (isPattern ys)

private partial def binds (env : Environment) (e y : Expr) : Bool :=
  e == y || match e.getAppFnArgs with
    | (``namedPattern, #[_, x, p, _]) => x == y || binds env p y
    | _ => (fields? env e).any (·.any (binds env · y))

/-- Registers a matcher so it prints as `match`, only when it behaves as the printed match reads: its type gives the
patterns, and the value each pattern describes must choose that alternative or an earlier one. A result of the unknown
type `motive ..` can only come from an alternative whose pattern the value fits, so together these say that the first
one that fits is chosen, and of the last only its pattern is left to check. Two things could still make or change such a
result: `Classical.choice`, and a parameter or value that works on every type of the universe of `motive ..`. A matcher
with one of them is not registered. -/
private def registerMatcher (n : Name) : MetaM Bool := do
  let some (.defnInfo d) := (← getEnv).find? n | return false
  if (← collectAxioms n).contains ``Classical.choice then return false
  let info? ← forallTelescope d.type fun xs result => do
    let some m := xs.idxOf? result.getAppFn | return none
    let numDiscrs := result.getAppNumArgs
    let discrs := xs.extract (m + 1) (m + 1 + numDiscrs)
    if result.getAppArgs != discrs then return none
    let level ← forallTelescope (← inferType xs[m]!) fun _ s => return s.sortLevel!
    let uElimPos? ← match level with
      | .param u =>
        let apart ← (xs.eraseIdx! m).allM fun x => return !(collectLevelParams {} (← inferType x)).params.contains u
        unless apart do return none
        pure (d.levelParams.idxOf? u)
      | .zero => pure none
      | _ => return none
    let alts := xs.extract (m + 1 + numDiscrs) xs.size
    let mut altInfos := #[]
    for h : idx in *...alts.size do
      let fields? ← forallTelescope (← inferType alts[idx]) fun ys r => do
        if r.getAppFn != xs[m]! || r.getAppNumArgs != numDiscrs then return none
        let thunk ← if ys.size == 1 && !r.containsFVar ys[0]!.fvarId! then
          pure ((← inferType ys[0]!).isConstOf ``Unit) else pure false
        let ys' := if thunk then #[mkConst ``Unit.unit] else ys
        let call := mkAppN (mkConst n (d.levelParams.map .param)) (xs.extract 0 (m + 1) ++ r.getAppArgs ++ alts)
        unless ← r.getAppArgs.allM (isPattern ys) do return none
        if idx + 1 == alts.size then
          let env ← getEnv
          unless thunk || (← ys.allM fun y => return r.getAppArgs.any (binds env · y) || (← isProof y)) do return none
        else
          let goal ← mkFreshExprMVar (← mkEq call (mkAppN alts[idx]! ys'))
          let chosen ← byCases (goal := goal.mvarId!) (fuel := 2) fun goal => goal.withContext do
            let some (_, call, _) := (← instantiateMVars (← goal.getType)).eq? | return false
            if (alts.extract 0 idx).contains (← whnf call).getAppFn then return true
            goal.refl
            return true
          unless chosen do return none
        return some { numFields := if thunk then 0 else ys.size, numOverlaps := 0, hasUnitThunk := thunk : Match.AltParamInfo }
      let some a := fields? | return none
      altInfos := altInfos.push a
    return some { numParams := m, numDiscrs, altInfos, uElimPos?, discrInfos := .replicate numDiscrs {}, overlaps := {} : MatcherInfo }
  let some info := info? | return false
  Match.addMatcherInfo n info
  return true

/-- `e` with every compiler-made helper that does not print as a `match` replaced by its content. The freeze writes
these in place, so a name alone would point at a definition the reader is never shown. -/
private partial def written (env : Environment) (e : Expr) : Expr := e.replace fun e => do
  let .const n us := e.getAppFn | none
  guard (writtenInPlace n)
  -- A matcher without all of its arguments prints as a name too.
  if (Match.Extension.getMatcherInfo? env n).any (·.arity ≤ e.getAppNumArgs) then
    return mkAppN e.getAppFn (e.getAppArgs.map (written env))
  let some (.defnInfo d) := env.find? n | none
  return written env ((d.value.instantiateLevelParams d.levelParams us).beta e.getAppArgs)

/-- `e` with the universe levels of the project's constants shown, where they have any: a definition can mean something
else at another level. -/
private def withLevels (env : Environment) (e : Expr) : Expr := e.replace fun
  | e@(.const n us) =>
    if us.isEmpty || (env.getModuleIdxFor? n).isSome || env.isProjectionFn n || (Match.Extension.getMatcherInfo? env n).isSome then none
    else some (.mdata (KVMap.empty.setBool `pp.universes true) e)
  | _ => none

/-- A call `f xs` of well-founded recursion, unfolded to its fixed point. -/
private structure FixedPoint where
  /-- The fixed point as a function of the recursion's argument. -/
  fix : Expr
  /-- The recursion's argument, then any further ones. -/
  args : Array Expr
  /-- `F x (fun y _ => fix y)`, with those further arguments. -/
  step : Expr

private partial def fixedPoint? (call : Expr) : MetaM (Option FixedPoint) := do
  match call.getAppFn with
  | .const ``WellFounded.fix _ => law ``WellFounded.fix_eq 3
  | .const ``WellFounded.Nat.fix _ => law ``WellFounded.Nat.fix_eq 2
  | .const .. => do
    let some next ← delta? call | return none
    fixedPoint? next.headBeta
  | _ => return none
where
  /-- `name` takes `implicit` arguments, then the reason for termination, the functional and the point. -/
  law (name : Name) (implicit : Nat) : MetaM (Option FixedPoint) := do
    let args := call.getAppArgs
    let some (_, _, step) := (← inferType (← mkAppM name (args.extract implicit (implicit + 3)))).eq? | return none
    let rest := args.extract (implicit + 2) args.size
    return some {
      fix := mkAppN call.getAppFn (args.extract 0 (implicit + 2)), args := rest
      step := mkAppN (← instantiateMVars step) (rest.extract 1 rest.size) }

/-- Whether `body` is one step of the well-founded recursion `f xs`. It must also be one when the recursive calls are
those of an unknown function: `f x = f x` holds of every `f`, and only calls the recursion itself makes, on smaller
arguments, let the equation say which function `f` is. -/
private def oneStep (f : Expr) (xs : Array Expr) (body : Expr) : MetaM Bool := do
  let some point ← fixedPoint? (mkAppN f xs) | return false
  let same (a b : Expr) : MetaM Bool := return Kernel.isDefEq (← getEnv) (← getLCtx) a b matches .ok true
  unless ← same point.step body do return false
  withLocalDeclD `unknown (← inferType point.fix) fun unknown => do
    let calls ← mkLambdaFVars xs (mkAppN unknown point.args)
    let abstracted := body.replace fun e => if e == f then some calls else none
    -- The step applies the fixed point as a term of its own, so it is found as written.
    let step := point.step.replace fun e => if e == point.fix then some unknown else none
    same step abstracted

/-- Whether `part` was taken out of the constructor application `whole`. -/
private partial def isPartOf (part whole : Expr) : MetaM Bool := do
  let some (ctor, args) ← constructorApp'? whole | return false
  (args.extract ctor.numParams args.size).anyM fun arg => do
    if arg == part then return true else isPartOf part arg

/-- Whether every use of `f` in `e` is a call whose argument at `position` is a part of `whole`. -/
private def callsOnPart (f e : Expr) (position : Nat) (whole : Expr) : MetaM Bool := do
  let bad ← IO.mkRef false
  discard <| Meta.transform e (pre := fun e => do
    let e ← whnfCore e
    unless e.getAppFn == f do return .continue e
    let ok ← match e.getAppArgs[position]? with
      | some arg => isPartOf arg whole
      | none => pure false
    unless ok do bad.set true
    -- Without its head, so that only the arguments are left to visit.
    return .continue (mkAppN (mkConst ``Unit.unit) e.getAppArgs))
  return !(← bad.get)

/-- The project's constants that `e` needs, transitively. Only the toolchain's constants belong to a module here. -/
private partial def projectConstants (env : Environment) (e : Expr) : NameSet := go {} e
where
  go (found : NameSet) (e : Expr) : NameSet := e.getUsedConstantsAsSet.toList.foldl (init := found) fun found n =>
    if found.contains n || (env.getModuleIdxFor? n).isSome then found
    else match env.find? n with
      | some info => info.getUsedConstantsAsSet.toList.foldl (fun found n => go found (.const n [])) (found.insert n)
      | none => found

structure Sources where
  /-- The source's own body of a recursive definition. -/
  body : Name → Option Expr
  /-- The names of the frozen items. -/
  listed : NameSet
  /-- Where printed text is read again: see `readingEnvironment`. -/
  reader : Environment

/-- Whether the reader is shown what `n` means: it is an item, part of one, or written in place out of such names. A
constant that only a proof mentions is not. -/
private partial def Sources.shows (s : Sources) (env : Environment) (n : Name) : Bool :=
  s.listed.contains n || (env.getModuleIdxFor? n).isSome || match env.find? n with
    | some (.ctorInfo c) => s.listed.contains c.induct
    | some (.recInfo r) => r.all.all s.listed.contains
    | some (.thmInfo _) => true
    | some (.defnInfo d) => writtenInPlace n && d.value.getUsedConstants.all (s.shows env)
    | _ => false

/-- A recursive definition is stored in compiled form. Lean also leaves the source's own equation in
`<f>._unsafe_rec`, which nothing checks. It is used only when `f` is proved equal to it, and when its recursive calls
are on smaller arguments: only then is `f` the one function the equation holds for. It may name nothing the reader is
not shown, and nothing the compiled form does not need, or two definitions could each be shown as the other. A call at
other universe levels is of another function, and levels are not printed. -/
private def sourceBody (sources : Sources) (n : Name) (d : DefinitionVal) : MetaM (Option Expr) := do
  let some source := sources.body n | return none
  let body := source.replace fun e => if e.isConstOf (n ++ `_unsafe_rec) then some (.const n e.constLevels!) else none
  let env ← getEnv
  let needed := projectConstants env d.value
  unless body.getUsedConstants.all fun c => c == n || (env.getModuleIdxFor? c).isSome || needed.contains c && sources.shows env c do
    return none
  let f := .const n (d.levelParams.map .param)
  if (body.find? fun e => e.isConstOf n && e != f).isSome then return none
  let holds ← forallTelescope d.type fun xs _ => do
    if ← (try oneStep f xs (body.beta xs) catch _ => pure false) then return true
    (List.range (max 1 xs.size)).anyM fun position => do
      let goal ← mkFreshExprMVar (← mkEq (mkAppN f xs) (body.beta xs))
      -- By computation in each case, where the recursive calls must be on a part of the argument at `position`.
      byCases (goal := goal.mvarId!) (fuel := 3) fun goal => goal.withContext do
        unless ← smaller f position goal do return false
        goal.refl
        return true
  return if holds then some body else none
where
  smaller (f : Expr) (position : Nat) (goal : MVarId) : MetaM Bool := do
    let some (_, call, body) := (← instantiateMVars (← goal.getType)).eq? | return false
    callsOnPart f body position (call.getAppArgs[position]?.getD call)

/-- Whether `arg` is the instance a reader expects of an operator of this `type`: the toolchain's, or where it has none,
as for an unknown type, one built from instances in scope that have no rival. -/
private def isUsualInstance (type arg : Expr) : MetaM Bool := do
  -- Equality itself, however it is decided.
  if type.isAppOf ``BEq && arg.isAppOf ``instBEqOfDecidableEq then return true
  let isArg (inst? : Option Expr) : MetaM Bool := match inst? with
    | some inst => withNewMCtxDepth (isDefEq inst arg)
    | none => return false
  let toolchains ← withLCtx (← getLCtx) #[] (synthInstance? type)
  if toolchains.isSome then return ← isArg toolchains
  unless ← isArg (← synthInstance? type) do return false
  (collectFVars {} arg).fvarIds.allM fun x => do
    let own ← x.getType
    if (← isClass? own).isNone then return true
    return (← (← getLCtx).getFVars.filterM fun y => do withNewMCtxDepth (isDefEq (← inferType y) own)).size == 1

/-- The names an alternative gives to the variables of its pattern. -/
private def patternNames (app : MatcherApp) (type : Expr) : MetaM (Array Name) := do
  let written := (app.alts.zip app.altNumParams).flatMap fun (alt, n) => ((lambdaNames alt).take n).toArray
  forallTelescope type fun xs _ => do
    let first := app.params.size + 1 + app.discrs.size
    -- An alternative that is not written as a function takes its names from the matcher.
    let own ← ((xs.extract first xs.size).zip app.alts).flatMapM fun (x, alt) => do
      let names := binderNames (← inferType x)
      return if alt.isLambda then #[] else names.toArray
    return written ++ own
where
  lambdaNames : Expr → List Name
    | .lam n _ b _ => n :: lambdaNames b
    | _ => []

/-- The fields of a constructor as they are printed, each with the type it belongs to. One without a name is `arg1`, `arg2`, .. -/
private def constructorFields (ctor : ConstructorVal) : List (Name × Expr) :=
  (go 1 ctor.type).drop ctor.numParams
where
  go (i : Nat) : Expr → List (Name × Expr)
    | .forallE n t b _ => (if n.hasMacroScopes then .mkSimple s!"arg{i}" else n, t) :: go (i + 1) b
    | _ => []

/-- The names a reader takes for fields of a constructor. What a structure extends is one field to Lean, `toBase`, and to a
reader the fields of `Base`. -/
private partial def readableFields (env : Environment) (ctor : ConstructorVal) : List Name :=
  (constructorFields ctor).flatMap fun (field, type) => field :: Id.run do
    let .const base _ := type.getAppFn | return []
    let .str _ s := base | return []
    unless field == .mkSimple s!"to{s}" do return []
    let some (.inductInfo { ctors := [c], .. }) := env.find? base | return []
    let some (.ctorInfo parent) := env.find? c | return []
    return readableFields env parent

/-- Each variable of a pattern that has the name of another field than the one it stands in, at any depth: in
`| ⟨some last, x@first⟩ => ..` for the fields `first` and `last`, every use of `first` in the alternative is the other field.
`above` holds the field at each constructor around `e`, the nearest one first, with all fields of that constructor. A variable
named after the field it is directly in says what it is. -/
private partial def misnamed (env : Environment) (names : Array (Expr × Name)) (above : List (Name × List Name)) (e : Expr) : Array String :=
  match names.find? (·.1 == e), above with
  | some (_, name), (own, _) :: _ =>
    if name == own then #[] else
      match above.find? fun (field, all) => name != field && all.contains name with
      | some (field, _) => #[s!"a pattern gives the field {field} the name {name}, which is another field"]
      | none => #[]
  | some _, [] => #[]
  | none, _ => match e.getAppFnArgs with
    | (``namedPattern, #[_, x, p, _]) => misnamed env names above x ++ misnamed env names above p
    | _ => Id.run do
      let .const c _ := e.getAppFn | return #[]
      let some (.ctorInfo ctor) := env.find? c | return #[]
      let all := readableFields env ctor
      let args := (e.getAppArgs.extract ctor.numParams e.getAppNumArgs).toList
      return ((constructorFields ctor).zip args).toArray.flatMap fun ((field, _), arg) => misnamed env names ((field, all) :: above) arg

/-- What the patterns of a `match`, or of a case analysis written out, call after another field. A variable that the alternative
does not use misleads nobody. -/
private def swappedFields (app : MatcherApp) (type : Expr) : MetaM (Array String) := do
  forallTelescope type fun xs _ => do
    let first := app.params.size + 1 + app.discrs.size
    ((xs.extract first xs.size).zip app.alts).flatMapM fun (x, alt) => do
      forallTelescope (← inferType x) fun ys result => do
        let names ← ys.mapIdxM fun i y => return (y, (← name? alt i).getD (← y.fvarId!.getUserName).eraseMacroScopes)
        let names := names.filter fun (_, name) => !name.isAnonymous
        return result.getAppArgs.flatMap (misnamed (← getEnv) names [])
where
  /-- What `alt` calls its variable `i`: anonymous when it does not use it, and `none` when it does not say. -/
  name? : Expr → Nat → MetaM (Option Name)
    | .lam n _ b _, 0 => return some (if b.hasLooseBVar 0 then n.eraseMacroScopes else .anonymous)
    | .lam _ _ b _, i + 1 => name? b i
    | _, _ => return none

private def isCaseName (n : Name) : MetaM Bool := do
  let env ← getEnv
  return (← resolveGlobalName n.eraseMacroScopes).any fun (c, rest) => rest.isEmpty && env.find? c matches some (.ctorInfo _)

/-- Each instance argument that is not the usual one, and each argument that does not show. `Decidable` is left out: any
two of its instances for one proposition agree. -/
private partial def instanceNotes (e : Expr) : StateT (Array String) MetaM Unit := do
  let add (note : String) := modify fun notes => if notes.contains note then notes else notes.push note
  match e with
  | .mdata _ e | .proj _ _ e => instanceNotes e
  | .lam n t b i | .forallE n t b i =>
    named n; instanceNotes t
    withLocalDecl n i t fun x => instanceNotes (b.instantiate1 x)
  | .letE n t v b _ =>
    named n; instanceNotes t; instanceNotes v
    withLetDecl n t v fun x => instanceNotes (b.instantiate1 x)
  | .app .. =>
    if (← isProof e) || (← whnfR (← inferType e)).isAppOf ``Decidable then return
    if let some app ← matchMatcherApp? e (alsoCasesOn := true) then
      for note in ← swappedFields app (← inferType e.getAppFn) do add note
    if let some app ← matchMatcherApp? e then
      for n in ← patternNames app (← inferType e.getAppFn) do
        if ← isCaseName n then
          add s!"{n.eraseMacroScopes} is a variable that fits every value, not the case {n.eraseMacroScopes}"
    let fn := e.getAppFn
    let args := e.getAppArgs
    let infos := (← getFunInfoNArgs fn args.size).paramInfo
    for h : i in *...args.size do
      let arg := args[i]
      if (infos[i]?.any (·.isInstImplicit)) then
        let type ← inferType arg
        if ← forallTelescopeReducing type fun _ result => return result.isAppOf ``Decidable then continue
        unless ← (try isUsualInstance type arg catch _ => pure false) do
          add s!"{← ppExpr type} is not the standard one here: {← ppExpr arg}"
      else instanceNotes arg
    for arg in ← hiddenArguments fn args do
      add s!"an argument of {← ppExpr fn} is not shown: {← ppExpr arg}"
    instanceNotes fn
  | .const n _ =>
    if [`Lean, `Std.Do, `Std.WP, `Std.Internal].any (·.isPrefixOf n) then
      if ((← getEnv).getModuleIdxFor? n).isSome then add s!"{n} is internal to Lean, and its printed form can leave out what it holds"
  | _ => return
where
  named (n : Name) : StateT (Array String) MetaM Unit := do
    let n := n.eraseMacroScopes
    unless n.isAtomic do
      let note := s!"a variable is called {n}, which reads as a field"
      modify fun notes => if notes.contains note then notes else notes.push note

private def printOptions : Options :=
  let on (o : Options) (n : Name) := o.setBool n true
  let o := [`pp.funBinderTypes, `pp.piBinderTypes, `pp.letVarTypes, `pp.numericTypes, `pp.coercions.types,
    `pp.structureInstanceTypes, `pp.structureInstances.defaults, `pp.deepTerms].foldl on {}
  let o := (o.setBool `pp.fieldNotation.generalized false).setBool `pp.unicode.fun false
  (o.set `pp.maxSteps (1000000 : Nat)).set `format.width (110 : Nat)

private def indent (s : String) : String := s.replace "\n" "\n  "

private def binders (xs : Array Expr) : MetaM String := do
  let parts ← xs.mapM fun x => return s!" ({← ppExpr x} : {← ppExpr (← inferType x)})"
  return String.join parts.toList

/-- Parameters the source left unnamed are called `arg1`, `arg2`, .. -/
private def withNames (xs : Array Expr) (k : MetaM α) : MetaM α := do
  let mut lctx ← getLCtx
  for x in xs, i in [1 : xs.size + 1] do
    if (← x.fvarId!.getUserName).hasMacroScopes then lctx := lctx.setUserName x.fvarId! (.mkSimple s!"arg{i}")
  withLCtx lctx (← getLocalInstances) k

private def signature (type : Expr) (k : Array Expr → Expr → MetaM String) : MetaM String :=
  forallTelescope type fun xs result => withNames xs do return s!"{← binders xs} : {← ppExpr result}{← k xs result}"

private def statementText (type : Expr) : MetaM String :=
  forallTelescope type fun xs result => withNames xs do
    let lines ← xs.mapM fun x => return s!"\n    ({← ppExpr x} : {← ppExpr (← inferType x)})"
    return s!"{String.join lines.toList} :\n  {indent (toString (← ppExpr result))}"

/-- What `e` is printed as, after its notes are taken. -/
private def readable (name : String) (e : Expr) : StateT (Array String) MetaM Expr := do
  let e := written (← getEnv) e
  let ((), notes) ← (instanceNotes e).run #[]
  for note in notes do
    let note := s!"in {name}: {note}"
    modify fun all => if all.contains note then all else all.push note
  return withLevels (← getEnv) e

/-- Whether a definition of this type decides a proposition. -/
private def decides (type : Expr) : MetaM Bool :=
  forallTelescopeReducing type fun _ result => return result.isAppOf ``Decidable

/-- The printing environment with the project's ways to decide a proposition, which printed text does not name. Whichever
one is found, it decides the same proposition. -/
private def readingEnvironment (closure : List Name) : MetaM Environment := withoutModifyingEnv do
  for n in closure do
    if let some (.defnInfo d) := (← getEnv).find? n then
      if ← decides d.type then addInstance n .global 1000
  getEnv

/-- What goes wrong when Lean reads `text`, the printed form of `e`, again. Printing can lose what a term says in more
ways than can be listed, and this finds the ones a reader would be misled by: the text then stands for another term. -/
private def misreading? (reader : Environment) (text : String) (e : Expr) : MetaM (Option String) := do
  let unread := some "in a form that Lean cannot read"
  -- A proof prints as `⋯`. Which one it is does not matter, so any is taken.
  let text := text.replace "⋯" "_"
  let .ok stx := Parser.runParserCategory reader `term text | return unread
  let read : MetaM (Option String) := do
    let made ← Elab.Term.TermElabM.run' (ctx := { errToSorry := false }) do
      let made ← Elab.Term.elabTerm stx none
      Elab.Term.synthesizeSyntheticMVarsNoPostponing
      instantiateMVars made
    -- What Lean could not work out is not in the text either.
    let isShown ← (← getMVars made).allM fun m => do isProof (.mvar m)
    if !isShown || made.hasSorry || (← Core.getMessageLog).hasErrors then return unread
    let isSame ← withNewMCtxDepth (allowLevelAssignments := true) <| withTransparency .all <| isDefEq made e
    return if isSame then none else some "in a form that Lean does not read as the same"
  withoutModifyingState <| withEnv reader do
    Core.resetMessageLog
    withTheReader Core.Context ({ · with fileMap := text.toFileMap, maxHeartbeats := 200000 * 1000 }) <| withCurrHeartbeats <|
      tryCatchRuntimeEx read fun _ => return unread

/-- Notes when the text `print` makes of the variables and the rest of `e`, a type or a function, does not read as `e`. -/
private def checkReading (sources : Sources) (what : String) (e : Expr) (print : MetaM String) : StateT (Array String) MetaM Unit := do
  if let some problem ← misreading? sources.reader (← print) e then modify (·.push s!"{what} is printed {problem}")

private def readType (sources : Sources) (what : String) (type : Expr) : StateT (Array String) MetaM Unit :=
  checkReading sources what type <| forallTelescope type fun xs result => withNames xs do
    let bound ← binders xs
    return s!"{if xs.isEmpty then "" else s!"∀{bound}, "}{← ppExpr result}"

private def printItem (sources : Sources) (item : Item) : StateT (Array String) MetaM String := do
  let n := item.name
  let info ← getConstInfo n
  let name := toString (← ppExpr (withLevels (← getEnv) (mkConst n (info.levelParams.map .param))))
  let type ← readable name info.type
  readType sources s!"the type of {name}" type
  match info with
  | .inductInfo i =>
    let ctorTypes ← i.ctors.mapM fun c => do readable name (← getConstInfoCtor c).type
    for (c, type) in i.ctors.zip ctorTypes do
      readType sources (if isStructure (← getEnv) n then s!"a field of {name}" else s!"the case {c.componentsRev.head!} of {name}") type
      if c.getPrefix != n then modify (·.push s!"the case {c} is not named after its type {name}")
    let isRecord := isStructure (← getEnv) n
    let body (xs : Array Expr) : MetaM String := do
      -- The parameters are the header's own, as a constructor may name them differently.
      let ctors ← (i.ctors.zip ctorTypes).mapM fun (c, type) => do
        let params := xs.extract 0 i.numParams
        forallTelescope (← instantiateForall type params) fun fields result => withNames (params ++ fields) do
          if isRecord then
            return String.join (← fields.mapM fun x => return s!"\n  {← ppExpr x} : {← ppExpr (← inferType x)}").toList
          let made := s!"\n  | {c.componentsRev.head!}{← binders fields}"
          -- Which members of a family it proves is only in its result.
          if i.numIndices == 0 then return made else return s!"{made} : {← ppExpr result}"
      return s!" where{String.join ctors}"
    let text ← signature type fun xs _ => body xs
    -- What was read again has the constructor's own names for the parameters, so the names here can clash where those do not.
    if text.contains '✝' then
      modify (·.push s!"{name} has a value marked ✝, which is not the one of that name beside it")
    return s!"{if isRecord then "structure" else "inductive"} {name}{text}"
  | .defnInfo d =>
    if item.kind == "generated" then
      return s!"def {name}{← signature type fun _ _ => pure ""}"
    let body? ← sourceBody sources n d
    let recursive := (sources.body n).isSome
    if recursive && body?.isNone then
      modify (·.push s!"{name} is recursive and is shown in compiled form")
    let body ← readable name (body?.getD d.value)
    -- What decides a proposition is right whatever it does: its type says which proposition.
    unless ← decides d.type do checkReading sources name body <| forallTelescope type fun xs result => withNames xs do
      let bound ← binders xs
      return s!"{if xs.isEmpty then "" else s!"fun{bound} => "}(({← ppExpr (body.beta xs)}) : {← ppExpr result})"
    return s!"def {name}{← signature type fun xs _ => return s!" :=\n  {indent (toString (← ppExpr (body.beta xs)))}"}"
  | _ =>
    modify (·.push s!"{name} has no definition to read: it is an {item.kind}")
    return s!"{item.kind} {name}{← signature type fun _ _ => pure ""}"

/-- The namespaces to leave off names. Lean still writes a name in full where the short one is ambiguous. -/
private def openNamespaces (items : Array Item) (thm : Name) : List OpenDecl :=
  let spaces := items.filterMap fun i => if i.kind == "inductive" || i.kind == "generated" || i.kind == "def" then some i.name.getPrefix else none
  (spaces.push thm.getPrefix).toList.eraseDups.filter (!·.isAnonymous) |>.map (.simple · [])

/-- Whether `c` is a constructor without arguments whose own name a reader can take as a text. -/
private def isTextValue (env : Environment) (c : Name) : Bool := Id.run do
  let .str _ n := c | return false
  let some (ConstantInfo.ctorInfo i) := env.find? c | return false
  return i.numParams + i.numFields == 0 && n.toList.all fun c => 32 ≤ c.toNat && c.toNat ≤ 126

/-- Whether one of `names`, or a variable that `terms` bind, holds one of `marks` in the name itself. Lean cannot put such
a name in quotes and prints it as it is, so it can read as any text. -/
private def isNamedWith (marks : String) (names : List Name) (terms : List Expr) : Bool :=
  let holds (n : Name) := n.eraseMacroScopes.components.any fun part => (part.toString (escape := false)).toList.any marks.toList.contains
  names.any holds || terms.any fun e => (e.find? fun
    | .lam n .. | .forallE n .. | .letE n .. => holds n
    | _ => false).isSome

/-- Each name in quotes in `text`, between what stands before and after it, or `none` when the quotes do not pair up. -/
private def quotes (text : String) : Option (List (String × String × String)) := do
  let before :: rest := text.splitOn "«" | none
  guard !(before.contains '»')
  go before rest
where
  go (before : String) : List String → Option (List (String × String × String))
    | [] => some []
    | part :: rest => do
      let [n, after] := part.splitOn "»" | none
      return (before, n, after) :: (← go after rest)

/-- Whether the name in quotes `n` is one of `values`, as `T.«n»` or in the list of the cases `own` of a type. The name is
resolved, as a definition or a case with arguments can have the same last part. -/
private def isExplained (values own : List Name) : String × String × String → MetaM Bool
  | (before, n, after) => do
    if before.endsWith "\n  | " && (after.isEmpty || after.startsWith "\n") then return own.any (·.getString! == n)
    let '.' :: start := before.toList.reverse | return false
    if after.toList.head?.any fun c => c == '.' || isIdRest c then return false
    let type := (String.ofList (start.takeWhile fun c => c == '.' || isIdRest c).reverse).toName
    if type.isAnonymous then return false
    let [(c, [])] ← resolveGlobalName (.str type n) | return false
    return values.contains c

/-- The fields a reader can be told about when their names are in quotes: those of the types `made` from the TypeScript whose
names are plain words, which Lean quotes as it keeps them for itself. `names` are all constants and universes the property
rests on, and `terms` everything of them that may be printed with its variables. A word that anything else there has in its
name, a variable or a function of Lean's own included, is left out: a reader could take one for the other. -/
private def quotableFields (env : Environment) (made names : List Name) (terms : List Expr) : List String :=
  let isWord (s : String) := s.toList.head?.any Char.isAlpha && s.toList.all fun c => c.isAlphanum || c == '_'
  let fieldsOf (t : Name) : List Name := match env.find? t with
    | some (.inductInfo i) => i.ctors.flatMap fun c => match env.find? c with
      | some (.ctorInfo info) => (binderNames info.type).drop i.numParams
      | _ => []
    | _ => []
  let fields := made.flatMap fun t => (fieldsOf t).map (t, ·)
  let reads := fields.filterMap fun (t, f) => if env.isProjectionFn (t ++ f) then some (t ++ f) else none
  let words := (fields.map (·.2.toString (escape := false))).filter isWord |>.eraseDups
  let names := names ++ terms.flatMap (·.getUsedConstants.toList)
  words.filter fun w =>
    let has (n : Name) := n.eraseMacroScopes.components.contains (.mkSimple w)
    !names.any (fun n => has n && !reads.contains n) && !terms.any fun e => (e.find? fun
      | .lam n .. | .forallE n .. | .letE n .. => has n
      | _ => false).isSome

/-- Whether a name between `before` and `after` stands where only a field can: declared in a type, given a value in a record,
or read after a dot. A `match` can call its variables what a type calls its fields, and in a pattern none of these fits. -/
private def isFieldPlace (inType : Bool) : String × String × String → Bool
  | (before, _, after) =>
    let start := before.trimAsciiEnd.toString
    if inType then after.startsWith " :" && (before.endsWith "\n  " || before.endsWith "(")
    else (after.startsWith " :=" && (start.endsWith "{" || start.endsWith "," || start.endsWith " with")) ||
      (before.endsWith "." && !after.toList.head?.any fun c => c == '.' || isIdRest c)

/-- A printed text, with what it says of a type made from the TypeScript: whether it is one, and its cases that are texts. -/
private structure Shown where
  text : String
  isType : Bool := false
  cases : List Name := []

/-- What the names in quotes in `texts` are, a line each: first the values, then the `fields`. There is no line at all when
any other name is in quotes: it may imitate other syntax. -/
private def quotedNames (fields : List String) (texts : List Shown) : MetaM (List String × List String) := do
  let values := texts.flatMap (·.cases)
  let mut found := []
  for shown in texts do
    let some names := quotes shown.text | return ([], [])
    unless ← names.allM fun name =>
        return (fields.contains name.2.1 && isFieldPlace shown.isType name) || (← isExplained values shown.cases name) do
      return ([], [])
    found := found ++ names.map (·.2.1)
  let lines (names : List String) (what : String) := (names.filter found.contains).eraseDups.map fun n =>
    s!"  «{n}» is the {what} {(Json.str n).compress}"
  return (lines (values.map (·.getString!) |>.filter (!fields.contains ·)) "text", lines fields "field")

private def imitationNote : String := "a name is written in quotes, so it may imitate other syntax"

structure Printer where
  /-- The toolchain with its notation, and nothing else. -/
  toolchain : Environment
  replayer : StatementCheck.Replayer
  /-- The untrusted environment, read only for the constants of the property itself. -/
  env : Environment
  /-- The modules made from the TypeScript. Only there is the name of a case known to be its text: a type written by hand
  can encode a case as any other text. -/
  generated : List Name

def printProperty (p : Printer) (d : Description) (thm : Name) (label : String) : IO (String × Array String) := do
  let body (n : Name) := match p.env.find? (n ++ `_unsafe_rec) with
    | some (.defnInfo d) => some (plain d.value)
    | _ => none
  let act : MetaM (String × Array String) := do
    let types := (StatementCheck.projectClosure p.replayer p.env [thm]).constants.keys
    let projections := types.flatMap fun n => (fieldNames p.env n).map (n ++ ·)
    let constants := (StatementCheck.projectClosure p.replayer p.env (thm :: projections)).constants
    let closure := constants.keys
    for i in d.items do
      if i.name.components.contains (.mkSimple "_@") then
        let shown := (privateToUserName i.name).eraseMacroScopes
        throwError "the name {shown} was made by a macro, and another definition can print as the same name: write the definition without the macro"
    -- Both would print as the same name, and Lean cannot hold two private constants that differ in their module alone.
    let mut named : NameSet := {}
    for n in closure do
      let shown := privateToUserName n
      if named.contains shown then
        throwError "two definitions are called {shown}: rename one, so that a reader can tell them apart"
      named := named.insert shown
    discard <| (closure.forM (addConstant constants)).run {}
    closure.forM registerFields
    let mut notes := #[]
    for n in closure do
      if let .str _ s := n then
        if s.startsWith "match_" && (s.drop 6).all Char.isDigit then
          unless ← registerMatcher n do notes := notes.push s!"{n} does not behave as an ordinary match"
    let known ← getEnv
    let sources : Sources := { body, listed := .ofList (d.items.toList.map (·.name)), reader := ← readingEnvironment closure }
    let listed := d.items.filter fun i => !known.isProjectionFn i.name && !isCasesOnRecursor known i.name
    let (texts, itemNotes) ← (listed.mapM fun i => return (i.kind, ← printItem sources i)).run #[]
    let (type, statementNotes) ← StateT.run (s := #[]) do
      let type ← readable label (← getConstInfo thm).type
      readType sources label type
      return type
    notes := notes ++ itemNotes ++ statementNotes
    let section_ (title : String) (keep : String → Bool) :=
      let kept := texts.filterMap fun (k, t) => if keep k then some t else none
      if kept.isEmpty then [] else [s!"{title}\n\n{"\n\n".intercalate kept.toList}"]
    let statement := s!"theorem {label}{← statementText type}"
    let parts := section_ "TYPES" (· == "inductive") ++ section_ "FUNCTIONS (signatures only)" (· == "generated")
      ++ section_ "DEFINITIONS" (fun k => k != "inductive" && k != "generated") ++ [s!"PROPERTY\n\n{statement}"]
    let text := "\n\n".intercalate parts ++ "\n"
    let isGenerated (n : Name) := (p.env.getModuleIdxFor? n).any fun i => p.generated.contains p.env.header.moduleNames[i.toNat]!
    let casesOf (i : Item) : List Name := match known.find? i.name with
      | some (.inductInfo t) => if isGenerated i.name then t.ctors.filter (isTextValue known) else []
      | _ => []
    let shown : List Shown := (listed.zip texts).toList.map fun (i, kind, text) =>
      { text, isType := kind == "inductive" && isGenerated i.name, cases := casesOf i }
    let termsOf : Name × ConstantInfo → List Expr := fun (n, info) => info.type :: ((body n).toList ++ match info with
      | .defnInfo d => [d.value]
      | _ => [])
    let terms := constants.toList.flatMap termsOf
    -- Of what is made from the TypeScript, only the signatures of functions are printed with variables, beside the types. What
    -- Lean makes for a `match` is printed only as that `match`, with the variables of its cases.
    let isShown (n : Name) := listed.any (fun i => i.name == n && i.kind != "inductive") ||
      !(isGenerated n || (Match.Extension.getMatcherInfo? known n).isSome)
    let names := closure ++ constants.values.flatMap (·.levelParams)
    let fields := quotableFields known (closure.filter isGenerated) names ((constants.toList.filter (isShown ·.1)).flatMap termsOf)
    if isNamedWith "✝" names terms then notes := notes.push "a name holds ✝, so it is printed without quotes and may imitate other syntax"
    let (inValues, inFields) ← if isNamedWith "«»" names terms then pure ([], []) else quotedNames fields (shown ++ [{ text := statement }])
    let explained := [("VALUES IN QUOTES", inValues), ("FIELDS IN QUOTES", inFields)].filter (!·.2.isEmpty)
    let usual := "≤≥≠∀∃∧∨¬→↔↑∈∉×⟨⟩⋯λ∘∣∅∪∩⊆₁₂₃αβ▸✝∑←" ++ if explained.isEmpty then "" else "«»"
    let odd := (text.toList.filter fun c => c.toNat ≥ 128 && !usual.contains c).eraseDups
    let codes := odd.map fun c => "U+" ++ String.ofList (Nat.toDigits 16 c.toNat)
    unless odd.isEmpty do notes := notes.push s!"unexpected characters: {", ".intercalate codes}"
    unless explained.isEmpty do
      let sections := explained.map fun (title, lines) => s!"{title}\n\n{"\n".intercalate lines}\n\n"
      return (String.join sections ++ text, notes)
    if text.contains '«' then notes := notes.push imitationNote
    return (text, notes)
  let print (openDecls : List OpenDecl) : IO (String × Array String) := do
    let ctx : Core.Context := {
      fileName := "<property>", fileMap := default, options := printOptions, maxHeartbeats := 0, openDecls }
    return (← act.toIO ctx { env := p.toolchain }).1
  let spaces := openNamespaces d.items thm
  let usual ← print spaces
  -- With a note besides the two on quotes nothing can be approved, and a variable named like a case gets its note only here.
  if !usual.2.contains imitationNote || usual.2.size != 2 then return usual
  -- A `match` on a type leaves the type off its cases, and a name in quotes alone could be a variable. So they are
  -- written in full where that leaves no name in quotes without an explanation.
  let isType (n : Name) := d.items.any fun i => i.kind == "inductive" && i.name == n
  let full ← print <| spaces.filter fun | .simple n _ => !isType n | _ => true
  return if full.2.contains imitationNote then usual else full

end PropertyCheck
