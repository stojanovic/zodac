import PropertyCheck.Assume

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

private def explicit : Expr → Expr
  | .forallE n t b _ => .forallE n t (explicit b) .default
  | e => e

/-- Adds `n` through the kernel, after everything it depends on. A definition's parameters are all made
explicit, so an application never hides an argument. -/
private partial def addConstant (closure : Std.HashMap Name ConstantInfo) (n : Name) : StateT NameSet MetaM Unit := do
  let some info := closure[n]? | return
  if (← get).contains n then return
  modify (·.insert n)
  let needs (ci : ConstantInfo) := ci.getUsedConstantsAsSet.toList.forM (addConstant closure)
  match info with
  | .defnInfo d =>
    needs info
    if let some own := (← getEnv).find? n then
      unless own.value? == some d.value do throwError "{n} is not the one Lean generates"
    else addDecl (.defnDecl { d with type := explicit d.type })
  | .thmInfo d => needs info; addDecl (.thmDecl d)
  | .opaqueInfo d => needs info; addDecl (.opaqueDecl d)
  | .axiomInfo d => needs info; addDecl (.axiomDecl d)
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
        return { name := c, type := info.type : Constructor }
      return { name := m, type := i.type, ctors : InductiveType }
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

/-- Registers a matcher so it prints as `match`, only when it behaves as the printed match reads: its type gives the
patterns, and the value each pattern describes must choose that alternative or an earlier one. The type lets a value
choose only an alternative whose pattern it fits, so together these say that the first one that fits is chosen, and
nothing is left to check of the last. -/
private def registerMatcher (n : Name) : MetaM Bool := do
  let some (.defnInfo d) := (← getEnv).find? n | return false
  let info? ← forallTelescope d.type fun xs result => do
    let some m := xs.idxOf? result.getAppFn | return none
    let numDiscrs := result.getAppNumArgs
    let discrs := xs.extract (m + 1) (m + 1 + numDiscrs)
    if result.getAppArgs != discrs then return none
    let alts := xs.extract (m + 1 + numDiscrs) xs.size
    let mut altInfos := #[]
    for h : idx in *...alts.size do
      let fields? ← forallTelescope (← inferType alts[idx]) fun ys r => do
        if r.getAppFn != xs[m]! || r.getAppNumArgs != numDiscrs then return none
        let thunk ← if ys.size == 1 && !r.containsFVar ys[0]!.fvarId! then
          pure ((← inferType ys[0]!).isConstOf ``Unit) else pure false
        let ys' := if thunk then #[mkConst ``Unit.unit] else ys
        let call := mkAppN (mkConst n (d.levelParams.map .param)) (xs.extract 0 (m + 1) ++ r.getAppArgs ++ alts)
        unless idx + 1 == alts.size do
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
    let uElimPos? ← forallTelescope (← inferType xs[m]!) fun _ s =>
      return match s with | .sort (.param u) => d.levelParams.idxOf? u | _ => none
    return some { numParams := m, numDiscrs, altInfos, uElimPos?, discrInfos := .replicate numDiscrs {}, overlaps := {} : MatcherInfo }
  let some info := info? | return false
  Match.addMatcherInfo n info
  return true

/-- `e` with every compiler-made helper that does not print as a `match` replaced by its content. The freeze writes
these in place, so a name alone would point at a definition the reader is never shown. -/
private partial def written (env : Environment) (e : Expr) : Expr := e.replace fun e => do
  let .const n us := e.getAppFn | none
  guard (writtenInPlace n && (Match.Extension.getMatcherInfo? env n).isNone)
  let some (.defnInfo d) := env.find? n | none
  return written env ((d.value.instantiateLevelParams d.levelParams us).beta e.getAppArgs)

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

/-- Each instance argument the toolchain alone would not have picked. `Decidable` is left out: any two
of its instances for one proposition agree. -/
private partial def instanceNotes (e : Expr) : StateT (Array String) MetaM Unit := do
  match e with
  | .mdata _ e | .proj _ _ e => instanceNotes e
  | .lam n t b i | .forallE n t b i =>
    instanceNotes t
    withLocalDecl n i t fun x => instanceNotes (b.instantiate1 x)
  | .letE n t v b _ =>
    instanceNotes t; instanceNotes v
    withLetDecl n t v fun x => instanceNotes (b.instantiate1 x)
  | .app .. =>
    if ← isProof e then return
    let fn := e.getAppFn
    let args := e.getAppArgs
    let infos := (← getFunInfoNArgs fn args.size).paramInfo
    for h : i in *...args.size do
      let arg := args[i]
      if (infos[i]?.any (·.isInstImplicit)) then
        let type ← inferType arg
        if type.isAppOf ``Decidable || arg.isFVar then continue
        let usual ← try
            match ← synthInstance? type with
            | some inst => withNewMCtxDepth (isDefEq inst arg)
            | none => pure false
          catch _ => pure false
        unless usual do
          let note := s!"{← ppExpr type} is not the standard one here: {← ppExpr arg}"
          modify fun notes => if notes.contains note then notes else notes.push note
      else instanceNotes arg
    instanceNotes fn
  | _ => return

private def printOptions : Options :=
  let on (o : Options) (n : Name) := o.setBool n true
  let o := [`pp.funBinderTypes, `pp.piBinderTypes, `pp.letVarTypes, `pp.numericTypes, `pp.coercions.types,
    `pp.structureInstanceTypes, `pp.deepTerms].foldl on {}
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

private def printItem (sources : Sources) (item : Item) : StateT (Array String) MetaM String := do
  let n := item.name
  let name := toString (← ppExpr (mkConst n ((← getConstInfo n).levelParams.map .param)))
  match ← getConstInfo n with
  | .inductInfo i =>
    let ctors ← i.ctors.mapM fun c => do
      let info ← getConstInfoCtor c
      forallTelescope info.type fun xs _ => do
        let fields := xs.extract i.numParams xs.size
        if isStructure (← getEnv) n then
          return String.join (← fields.mapM fun x => return s!"\n  {← ppExpr x} : {← ppExpr (← inferType x)}").toList
        return s!"\n  | {c.componentsRev.head!}{← binders fields}"
    let keyword := if isStructure (← getEnv) n then "structure" else "inductive"
    return s!"{keyword} {name}{← signature i.type fun _ _ => pure ""} where{String.join ctors}"
  | .defnInfo d =>
    if item.kind == "generated" then
      return s!"def {name}{← signature d.type fun _ _ => pure ""}"
    let body? ← sourceBody sources n d
    let recursive := (sources.body n).isSome
    if recursive && body?.isNone then
      modify (·.push s!"{name} is recursive and is shown in compiled form")
    let body := body?.getD (written (← getEnv) d.value)
    let ((), notes) ← (instanceNotes body).run #[]
    modify (· ++ notes.map fun note => s!"in {name}: {note}")
    return s!"def {name}{← signature d.type fun xs _ => return s!" :=\n  {indent (toString (← ppExpr (body.beta xs)))}"}"
  | info =>
    modify (·.push s!"{name} has no definition to read: it is an {item.kind}")
    return s!"{item.kind} {name}{← signature info.type fun _ _ => pure ""}"

/-- The namespaces to leave off names. Lean still writes a name in full where the short one is ambiguous. -/
private def openNamespaces (items : Array Item) (thm : Name) : List OpenDecl :=
  let spaces := items.filterMap fun i => if i.kind == "inductive" || i.kind == "generated" || i.kind == "def" then some i.name.getPrefix else none
  (spaces.push thm.getPrefix).toList.eraseDups.filter (!·.isAnonymous) |>.map (.simple · [])

structure Printer where
  /-- The toolchain with its notation, and nothing else. -/
  toolchain : Environment
  replayer : StatementCheck.Replayer
  /-- The untrusted environment, read only for the constants of the property itself. -/
  env : Environment

def printProperty (p : Printer) (d : Description) (thm : Name) (label : String) : IO (String × Array String) := do
  let body (n : Name) := match p.env.find? (n ++ `_unsafe_rec) with
    | some (.defnInfo d) => some d.value
    | _ => none
  let sources : Sources := { body, listed := .ofList (d.items.toList.map (·.name)) }
  let act : MetaM (String × Array String) := do
    let types := (StatementCheck.projectClosure p.replayer p.env [thm]).constants.keys
    let projections := types.flatMap fun n => (fieldNames p.env n).map (n ++ ·)
    let constants := (StatementCheck.projectClosure p.replayer p.env (thm :: projections)).constants
    let closure := constants.keys
    discard <| (closure.forM (addConstant constants)).run {}
    closure.forM registerFields
    let mut notes := #[]
    for n in closure do
      if let .str _ s := n then
        if s.startsWith "match_" && (s.drop 6).all Char.isDigit then
          unless ← registerMatcher n do notes := notes.push s!"{n} does not behave as an ordinary match"
    let known ← getEnv
    let listed := d.items.filter fun i => !known.isProjectionFn i.name && !isCasesOnRecursor known i.name
    let (texts, itemNotes) ← (listed.mapM fun i => return (i.kind, ← printItem sources i)).run #[]
    let type := written known (← getConstInfo thm).type
    let ((), statementNotes) ← (instanceNotes type).run #[]
    notes := notes ++ itemNotes ++ statementNotes.map fun note => s!"in {label}: {note}"
    let section_ (title : String) (keep : String → Bool) :=
      let kept := texts.filterMap fun (k, t) => if keep k then some t else none
      if kept.isEmpty then [] else [s!"{title}\n\n{"\n\n".intercalate kept.toList}"]
    let statement := s!"theorem {label}{← statementText type}"
    let parts := section_ "TYPES" (· == "inductive") ++ section_ "FUNCTIONS (signatures only)" (· == "generated")
      ++ section_ "DEFINITIONS" (fun k => k != "inductive" && k != "generated") ++ [s!"PROPERTY\n\n{statement}"]
    let text := "\n\n".intercalate parts ++ "\n"
    let odd := (text.toList.filter fun c => c.toNat ≥ 128 && !"≤≥≠∀∃∧∨¬→↔↑∈∉×⟨⟩⋯λ∘∣∅∪∩⊆₁₂₃αβ▸✝∑←".contains c).eraseDups
    let codes := odd.map fun c => "U+" ++ String.ofList (Nat.toDigits 16 c.toNat)
    unless odd.isEmpty do notes := notes.push s!"unexpected characters: {", ".intercalate codes}"
    if text.contains '«' then notes := notes.push "a name is written in quotes, so it may imitate other syntax"
    return (text, notes)
  let ctx : Core.Context := {
    fileName := "<property>", fileMap := default, options := printOptions, maxHeartbeats := 0
    openDecls := openNamespaces d.items thm }
  let ((text, notes), _, _) ← act.toIO ctx { env := p.toolchain }
  return (text, notes)

end PropertyCheck
