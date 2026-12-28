import Lean
import PropertyRun.Decode

/-!
Compiles a theorem's own statement into a check that reads JSON arguments, tests the hypotheses and evaluates the
conclusion. Binders, hypotheses and readers all come from the elaborated type; record keys and union tags come from
each type's `Encode` instance, so the JSON read here is the JSON the codec writes.
-/

open Lean Meta

namespace PropertyRun

private def jsonType := mkConst ``Lean.Json
private def stringType := mkConst ``String
private def leavesType := mkApp (mkConst ``List [0]) (mkConst ``Leaf)
private def outcomeType := mkConst ``Outcome
private def readType (t : Expr) : Expr := mkApp (mkConst ``Read) t
private def result (t : Expr) : Expr := mkApp2 (mkConst ``Except [0, 0]) stringType t

structure Shape where
  ctor : Name
  /-- The JSON key and value of the tag; a record has none. -/
  tag : Option (String × Json) := none
  /-- The JSON key and type of each constructor argument, in order. -/
  fields : Array (String × Expr)

private def stringLit (e : Expr) : MetaM String := do
  let .lit (.strVal s) ← whnf e | throwError "expected a literal string, got {e}"
  return s

private partial def listItems (e : Expr) : MetaM (List Expr) := do
  match (← whnf e).getAppFnArgs with
  | (``List.nil, _) => return []
  | (``List.cons, #[_, x, xs]) => return x :: (← listItems xs)
  | _ => throwError "an encoder does not give a literal field list: {e}"

private def tagValue (e : Expr) : MetaM (Option Json) := do
  match (← whnf e).getAppFnArgs with
  | (``Semantics.Value.str, #[s]) => return some (.str (← stringLit s))
  | (``Semantics.Value.bool, #[b]) => return some (.bool ((← whnf b).isConstOf ``Bool.true))
  | _ => return none

/-- The `Encode` instance of `t`. Lean takes the last one declared, so a property file could replace the one its type came
with: the inputs would then be read as other cases than their JSON names, or never as one of them. -/
private def encodeInstance? (t : Expr) : MetaM (Option Expr) := do
  let some inst ← synthInstance? (mkApp (mkConst ``Semantics.Encode) t) | return none
  let env ← getEnv
  let moduleOf (n : Name) := (env.getModuleIdxFor? n).map fun i => env.header.moduleNames[i.toNat]!
  for n in inst.getUsedConstants do
    if (moduleOf n).any (·.getRoot == `Semantics) then continue
    let some info := env.find? n | continue
    let isOwn ← forallTelescopeReducing info.type fun _ result => do
      -- Unfolded, as an alias of the class or of the type can be declared beside the instance.
      let (``Semantics.Encode, #[type]) := (← whnf result).getAppFnArgs | return true
      let some home := (← whnf type).getAppFn.constName? | return false
      return moduleOf home == moduleOf n
    unless isOwn do throwError "the Encode instance {n} is not declared in the module of its type: remove it"
  return some inst

/-- The constructors of a record or union, with the JSON keys its `Encode` instance writes. -/
def shapesOf (t : Expr) : MetaM (List Shape) := do
  let some (.inductInfo info) := (t.getAppFn.constName?).bind (← getEnv).find? | throwError "no JSON form for the type {t}"
  let some inst ← encodeInstance? t | throwError "no Encode instance for the type {t}"
  let shapes ← info.ctors.mapM fun ctor => do
    let make := mkAppN (mkConst ctor t.getAppFn.constLevels!) t.getAppArgs
    forallTelescopeReducing (← inferType make) fun xs _ => do
      let value ← whnf (mkApp3 (mkConst ``Semantics.Encode.encode) t inst (mkAppN make xs))
      let (``Semantics.Value.record, #[items]) := value.getAppFnArgs | throwError "{t} is not encoded as a record"
      let mut tag := none
      let mut keys := #[]
      for item in ← listItems items do
        let (``Prod.mk, #[_, _, k, v]) := (← whnf item).getAppFnArgs | throwError "{t} has an encoded field that is not a pair"
        let key ← stringLit k
        match ← if v.hasFVar then pure none else tagValue v with
        | some j => tag := some (key, j)
        | none => keys := keys.push key
      unless keys.size == xs.size do throwError "{t} encodes {keys.size} fields for {xs.size} constructor arguments"
      let types ← xs.mapM inferType
      if types.any (·.hasFVar) then throwError "{ctor} has a field whose type depends on another field"
      return { ctor, tag, fields := keys.zip types }
  let tags := shapes.filterMap (·.tag)
  for ((_, tag), i) in tags.zipIdx do
    if (tags.take i).any (·.2 == tag) then throwError "two cases of {t} are encoded with the tag {tag.compress}"
  return shapes

/-- The constructors of a fixed text type with the text its `Encode` instance writes for each; none for another type. -/
def textsOf? (t : Expr) : MetaM (Option (List (Name × String))) := do
  let some (.inductInfo info) := (t.getAppFn.constName?).bind (← getEnv).find? | return none
  if info.ctors.isEmpty || info.numIndices > 0 then return none
  for ctor in info.ctors do
    if (← getConstInfoCtor ctor).numFields > 0 then return none
  let some inst ← encodeInstance? t | return none
  let mut texts := []
  for ctor in info.ctors do
    let value := mkAppN (mkConst ctor t.getAppFn.constLevels!) t.getAppArgs
    let (``Semantics.Value.str, #[s]) := (← whnf (mkApp3 (mkConst ``Semantics.Encode.encode) t inst value)).getAppFnArgs | return none
    let .lit (.strVal text) ← whnf s | return none
    if texts.any (·.2 == text) then throwError "two constructors of {t} are encoded as {repr text}"
    texts := texts ++ [(ctor, text)]
  return some texts

/-- `t` with abbreviations unfolded down to a type the readers know. An `IntMap` stays one: its keys must increase. -/
partial def headType (t : Expr) : MetaM Expr := do
  let t ← whnfCore (← instantiateMVars t)
  if t.isAppOf ``Semantics.IntMap then return t
  match ← unfoldDefinition? t with
  | some t' => headType t'
  | none => return t

/-- Whether `null` is a value of `t`. A brand's check leaves no trace in JSON, so it is looked through. -/
private partial def isNullable (t : Expr) : MetaM Bool := do
  let t ← headType t
  if t.isAppOfArity ``Subtype 2 then isNullable t.appFn!.appArg! else return t.isAppOf ``Option

/-- The premise `x ∈ xs → p` directly under the binder of `∀ x`: a bounded quantifier, which is evaluated. -/
def isBounded (t : Expr) : Bool :=
  match t with
  | .forallE _ _ (.forallE _ m _ _) _ => m.isAppOfArity ``Membership.mem 5 && m.appArg! == .bvar 0
  | _ => false

/-! ## Readers -/

structure Built where
  readers : List (Expr × Name) := []
  /-- Each reader's name, type and body. -/
  bodies : List (Name × Expr × Expr) := []
  /-- Each conjunct of the conclusion, in order, as text. -/
  leaves : Array String := #[]
  hypotheses : Array String := #[]
  /-- Decidable instances found only by looking through a `match` or a definition. -/
  derived : Array String := #[]

abbrev BuildM := ReaderT Name (StateRefT Built MetaM)

private def jsonExpr : Json → MetaM Expr
  | .str s => return mkApp (mkConst ``Lean.Json.str) (mkStrLit s)
  | .bool b => return mkApp (mkConst ``Lean.Json.bool) (toExpr b)
  | _ => throwError "a union tag is neither a string nor a boolean"

private def choiceReader (t : Expr) (texts : List (Name × String)) : Expr :=
  texts.foldr (init := mkApp (mkConst ``noVariant) t) fun (ctor, text) next =>
    mkApp4 (mkConst ``readChoice) t (mkStrLit text) (mkAppN (mkConst ctor t.getAppFn.constLevels!) t.getAppArgs) next

mutual
/-- The Lean term of type `Read t`. -/
partial def readerFor (t : Expr) : BuildM Expr := do
  let t ← headType t
  if t.isForall then throwError "a function value cannot be read from JSON: {t}"
  if t.isSort then throwError "a type parameter has no values to draw"
  if t.hasFVar then throwError "a type that depends on another binder cannot be read: {t}"
  match t.getAppFnArgs with
  | (``Int, _) => return mkConst ``readInt
  | (``Nat, _) => return mkConst ``readNat
  | (``Bool, _) => return mkConst ``readBool
  | (``String, _) => return mkConst ``readString
  | (``List, #[a]) => return mkApp2 (mkConst ``readList) a (← readerFor a)
  | (``Option, #[a]) =>
    if ← isNullable a then throwError "`some none` and `none` are one value in JSON, so {t} cannot be read"
    return mkApp2 (mkConst ``readOption) a (← readerFor a)
  | (``Except, #[e, a]) => return mkApp4 (mkConst ``readExcept) e a (← readerFor e) (← readerFor a)
  | (``Semantics.IntMap, #[a]) => return mkApp2 (mkConst ``readMap) a (← readerFor a)
  | (``Prod, #[k, a]) =>
    unless ← isDefEq k (mkConst ``Int) do throwError "a pair is read only as a map entry, not as {t}"
    return mkApp2 (mkConst ``readEntry) a (← readerFor a)
  | (``Subtype, #[a, p]) =>
    let pred ← withLocalDeclD `x a fun x => do
      mkLambdaFVars #[x] (← synthInstance (mkApp (mkConst ``Decidable) (p.beta #[x])))
    return mkApp4 (mkConst ``readSubtype) a p pred (← readerFor a)
  | _ =>
    if let some name := (← get).readers.lookup t then return mkConst name
    let name := (← read) ++ .mkSimple s!"read{(← get).readers.length}"
    -- Registered before the body is built, so a recursive union's reader can name itself.
    modify fun s => { s with readers := (t, name) :: s.readers }
    let body ← match ← textsOf? t with
      | some texts => pure (choiceReader t texts)
      | none => inductiveReader t
    modify fun s => { s with bodies := (name, readType t, body) :: s.bodies }
    return mkConst name

private partial def inductiveReader (t : Expr) : BuildM Expr := do
  let shapes ← shapesOf t
  if let [s] := shapes then if s.tag.isNone then return ← variantReader t s
  shapes.foldrM (init := mkApp (mkConst ``noVariant) t) fun s next => do
    let some (key, value) := s.tag | throwError "{s.ctor} has no tag"
    return mkApp5 (mkConst ``readVariant) t (mkStrLit key) (← jsonExpr value) (← variantReader t s) next

private partial def variantReader (t : Expr) (s : Shape) : BuildM Expr := do
  let keys := (s.tag.map (·.1)).toList ++ s.fields.toList.map (·.1)
  let read ← withLocalDeclD `j jsonType fun j => do
    let rec go (fields : List (String × Expr)) (xs : Array Expr) : BuildM Expr := do
      match fields with
      | [] =>
        let value := mkAppN (mkAppN (mkConst s.ctor t.getAppFn.constLevels!) t.getAppArgs) xs
        return mkApp3 (mkConst ``Except.ok [0, 0]) stringType t value
      | (key, ty) :: rest =>
        let one := mkApp4 (mkConst ``readField) ty (← readerFor ty) (mkStrLit key) j
        let k ← withLocalDeclD (.mkSimple key) ty fun x => do mkLambdaFVars #[x] (← go rest (xs.push x))
        return mkApp4 (mkConst ``andThen) ty t one k
    mkLambdaFVars #[j] (← go s.fields.toList #[])
  return mkApp3 (mkConst ``withKeys) t (← mkListLit stringType (keys.map mkStrLit)) read
end

/-! ## Deciding -/

/-- An instance of `Decidable p`. Where instance search fails on a `match`, the instance is the same `match` over each
arm's instance; where it fails on a definition, the definition is unfolded. -/
partial def decidable (p : Expr) : BuildM Expr := do
  let p ← instantiateMVars p
  if let some inst ← (try synthInstance? (mkApp (mkConst ``Decidable) p) catch _ => pure none) then return inst
  if let .letE _ _ v b _ := p then return ← decidable (b.instantiate1 v)
  if let .forallE n d b _ := p then
    if ← isProp d then
      let inst ← decidable d
      let insts ← withLocalDeclD n d fun h => do mkLambdaFVars #[h] (← decidable (b.instantiate1 h))
      return mkApp4 (mkConst ``forall_prop_decidable) d (.lam n d b .default) inst insts
  if let some app ← matchMatcherApp? p then
    modify fun s => { s with derived := s.derived.push s!"match in {app.matcherName}" }
    return ← overMatch app (mkApp (mkConst ``Decidable) ·) decidable
  match ← unfoldDefinition? p with
  | some q =>
    modify fun s => { s with derived := s.derived.push s!"unfolded {p.getAppFn}" }
    decidable q
  | none => throwError "no Decidable instance for {p}"
where
  /-- The `match` `app` of propositions, with each arm `q` replaced by a term of type `type q`. -/
  overMatch (app : MatcherApp) (type : Expr → Expr) (arm : Expr → BuildM Expr) : BuildM Expr := do
    let motive ← lambdaTelescope app.motive fun xs _ =>
      mkLambdaFVars xs (type { app with discrs := xs }.toExpr)
    let alts ← app.alts.mapM fun alt => lambdaTelescope alt fun xs q => do mkLambdaFVars xs (← arm q)
    return { app with motive, alts }.toExpr

private def text (e : Expr) : MetaM String := return (← ppExpr e).pretty 200

/-- `leaf` for one conjunct. An equation or a comparison can also show its two sides, and an equivalence whether each holds. -/
private def leafFor (p : Expr) : BuildM Expr := do
  let index := (← get).leaves.size
  let shown ← text p
  modify fun s => { s with leaves := s.leaves.push shown }
  let held := mkApp2 (mkConst ``Decidable.decide) p (← decidable p)
  let instance? (t : Expr) : BuildM (Option Expr) := try synthInstance? t catch _ => pure none
  let sidesOf (t a b : Expr) : BuildM Expr := do
    let some inst ← (try encodeInstance? t catch _ => pure none) | return mkStrLit ""
    return mkApp4 (mkConst ``showSides) t inst a b
  let sides ← match p.getAppFnArgs with
    | (``Eq, #[t, a, b]) | (``LE.le, #[t, _, a, b]) | (``LT.lt, #[t, _, a, b])
    | (``GE.ge, #[t, _, a, b]) | (``GT.gt, #[t, _, a, b]) => sidesOf t a b
    | (``Iff, #[a, b]) =>
      match ← instance? (mkApp (mkConst ``Decidable) a), ← instance? (mkApp (mkConst ``Decidable) b) with
      | some da, some db => sidesOf (mkConst ``Bool) (mkApp2 (mkConst ``Decidable.decide) a da) (mkApp2 (mkConst ``Decidable.decide) b db)
      | _, _ => pure (mkStrLit "")
    | _ => pure (mkStrLit "")
  return mkApp3 (mkConst ``leaf) (mkRawNatLit index) held (.lam `_u (mkConst ``Unit) sides .default)

/-- Whether a name's module is the toolchain's. A constant added since the import has no module. -/
def isToolchain (env : Environment) (n : Name) : Bool :=
  (env.getModuleIdxFor? n).any fun i => [`Init, `Std, `Lean].contains env.header.moduleNames[i.toNat]!.getRoot

/-- The conjuncts of a conclusion. A premise inside it guards its conjuncts, so an input that misses the premise does
not count as having tested them. -/
partial def conclusion (p : Expr) : BuildM Expr := do
  let p ← instantiateMVars p
  match p with
  | .letE n t v b _ =>
    withLetDecl n t v fun x => do mkLetFVars #[x] (← conclusion (b.instantiate1 x)) (usedLetOnly := false)
  | .mdata _ e => conclusion e
  | .forallE n d b _ =>
    if isBounded p then return ← eachItem p
    unless ← isProp d do return ← leafFor p
    let inst ← decidable d
    let met ← withLocalDeclD n d fun h => do mkLambdaFVars #[h] (← conclusion (b.instantiate1 h))
    let missed := .lam `h (mkNot d) (← mkListLit (mkConst ``Leaf) []) .default
    return mkApp5 (mkConst ``dite [1]) leavesType d inst met missed
  | _ =>
    if let (``And, #[a, b]) := p.getAppFnArgs then
      return mkApp3 (mkConst ``List.append [0]) (mkConst ``Leaf) (← conclusion a) (← conclusion b)
    if let some app ← matchMatcherApp? p then
      return ← decidable.overMatch app (fun _ => leavesType) conclusion
    -- A premise inside a definition of the project guards its conjuncts too.
    if let some opened ← opened? p then
      let before ← get
      try return ← conclusion opened catch _ => set before
    leafFor p
where
  opened? (p : Expr) : MetaM (Option Expr) := do
    let some n := p.getAppFn.constName? | return none
    if isToolchain (← getEnv) n then return none
    let some q ← delta? p | return none
    return if q.consumeMData.isForall then some q else none
  /-- The conjuncts for each item of the list, so an empty list, or one without an item that meets a premise, does not
  count as having tested them. -/
  eachItem (p : Expr) : BuildM Expr := do
    let .forallE n t (.forallE m mem b _) _ := p | leafFor p
    let (``Membership.mem, #[_, _, _, xs, _]) := mem.getAppFnArgs | leafFor p
    unless (← whnfR (← inferType xs)).isAppOf ``List do return ← leafFor p
    let body ← withLocalDeclD n t fun x => withLocalDeclD m (mem.instantiate1 x) fun h => do
      mkLambdaFVars #[x, h] (← conclusion (b.instantiate #[h, x]))
    let items ← mkAppM ``List.attach #[xs]
    let (``List, #[each]) := (← whnfR (← inferType items)).getAppFnArgs | leafFor p
    let perItem ← withLocalDeclD `item each fun item => do
      mkLambdaFVars #[item] (body.beta #[← mkAppM ``Subtype.val #[item], ← mkAppM ``Subtype.property #[item]])
    mkAppM ``List.flatMap #[perItem, items]

/-- The body of a check: reads each argument, tests each hypothesis, then evaluates the conclusion. -/
private partial def statement (args : Expr) (next : Nat) (t : Expr) : BuildM Expr := do
  match t with
  | .mdata _ e => statement args next e
  | .letE n ty v b _ =>
    withLetDecl n ty v fun x => do
      mkLetFVars #[x] (← statement args next (b.instantiate1 x)) (usedLetOnly := false)
  | .forallE n d b _ =>
    if ← isProp d then
      let index := (← get).hypotheses.size
      let shown ← text d
      modify fun s => { s with hypotheses := s.hypotheses.push shown }
      let inst ← decidable d
      let met ← withLocalDeclD n d fun h => do mkLambdaFVars #[h] (← statement args next (b.instantiate1 h))
      let missed := mkApp3 (mkConst ``Except.ok [0, 0]) stringType outcomeType (mkApp (mkConst ``Outcome.notMet) (mkRawNatLit index))
      return mkApp5 (mkConst ``dite [1]) (result outcomeType) d inst met (.lam `h (mkNot d) missed .default)
    if isBounded t then return ← finish t
    let one := mkApp4 (mkConst ``readArg) d (← readerFor d) args (mkRawNatLit next)
    let k ← withLocalDeclD n d fun x => do mkLambdaFVars #[x] (← statement args (next + 1) (b.instantiate1 x))
    return mkApp4 (mkConst ``andThen) d outcomeType one k
  | _ => finish t
where
  finish (p : Expr) : BuildM Expr := do
    return mkApp3 (mkConst ``Except.ok [0, 0]) stringType outcomeType (mkApp (mkConst ``Outcome.checked) (← conclusion p))

/-- Whether `n` is the number of a constructor as Lean makes it for `deriving DecidableEq`: code that reads the tag, and a
definition that gives the same number for each constructor. A project can write a `T.ctorIdx` of its own. A type with one
constructor can be compiled as its field, whose tag is another one, and Lean makes no such code for it. -/
private def isConstructorIndex (env : Environment) (n : Name) : Bool := Option.isSome do
  let .str t "ctorIdx" := n | none
  let impl ← Compiler.getImplementedBy? env n
  let .inductInfo i ← env.find? t | none
  let .defnInfo d ← env.find? impl | none
  guard (impl == .str n "_impl" && readsTag d.value && i.ctors.length > 1)
  guard ((Compiler.getImplementedBy? env impl).isNone && !isExtern env impl && !isExtern env n)
  guard <| i.ctors.zipIdx.all fun (c, k) => (env.find? c).any fun ctor =>
    Kernel.isDefEq env {} (indexOf ctor (.const n (ctor.levelParams.map .param)) ctor.type 0) (number ctor.type k) matches .ok true
where
  readsTag : Expr → Bool
    | .lam _ _ b _ => readsTag b
    | .app (.app (.const ``getObjTagNat _) _) (.bvar 0) => true
    | _ => false
  /-- `fun fields => index (ctor fields)`, from the type of the constructor. -/
  indexOf (ctor : ConstantInfo) (index : Expr) : Expr → Nat → Expr
    | .forallE x t b _, depth => .lam x t (indexOf ctor index b (depth + 1)) .default
    | result, depth =>
      let made := mkAppN (.const ctor.name (ctor.levelParams.map .param)) ((Array.range depth).map fun j => .bvar (depth - 1 - j))
      .app (mkAppN index result.getAppArgs) made
  number : Expr → Nat → Expr
    | .forallE x t b _, k => .lam x t (number b k) .default
    | _, k => mkRawNatLit k

/-- What makes the compiled code of `n` something other than its definition, which is all a theorem speaks of. -/
private def override? (env : Environment) (n : Name) : Option String :=
  if isConstructorIndex env n then none
  else if (Compiler.getImplementedBy? env n).isSome then some "it has @[implemented_by]"
  else if isExtern env n then some "it has @[extern]"
  else match env.find? n with
    | some (.opaqueInfo _) => some "it is opaque or partial, so no theorem knows its value"
    | _ => none

/-- The readers and the code that shows a value, which a check calls and no statement means. -/
private def isReader (env : Environment) (n : Name) : Bool :=
  (env.getModuleIdxFor? n).any fun i => env.header.moduleNames[i.toNat]! == `PropertyRun.Decode

/-- Every constant outside the toolchain that `roots` reach, with the toolchain constants they name directly. -/
partial def reachable (env : Environment) (roots : NameSet) : NameSet := go roots.toList {}
where
  go (todo : List Name) (seen : NameSet) : NameSet := match todo with
    | [] => seen
    | n :: rest =>
      if seen.contains n then go rest seen
      else
        let next := match env.find? n with
          | some info =>
            -- A theorem's proof is never run.
            if isToolchain env n || isReader env n || info matches .thmInfo _ then [] else info.getUsedConstantsAsSet.toList
          | none => []
        go (next ++ rest) (seen.insert n)

private def standardAxioms : List Name := [``propext, ``Classical.choice, ``Quot.sound]

/-- Fails when evaluating `roots` would run code that differs from the definitions they mean, or that rests on a claim
nobody proved: a `Decidable` instance built on a false lemma gives the wrong answer, also to the kernel. On a mutant that
is every lemma of the property file. A toolchain constant's own override is accepted; one that a project's `@[csimp]`
lemma puts in its place is not. -/
private def checkEvaluation (roots : NameSet) : MetaM Unit := do
  let env ← getEnv
  let replaced := (Compiler.CSimp.ext.getState env).map
  for n in reachable env roots do
    unless isToolchain env n || isReader env n do
      if let some reason := override? env n then throwError "evaluating {n} may not give what it means: {reason}"
      if let some claim := (← collectAxioms n).find? (!standardAxioms.contains ·) then
        throwError "evaluating {n} may not give what it means: it rests on {claim}"
    if let some entry := replaced.find? n then
      unless isToolchain env entry.thmName do throwError "evaluating {n} may not give what it means: {entry.thmName} is @[csimp]"

structure Compiled where
  check : Check
  leaves : Array String
  hypotheses : Array String
  derived : Array String

/-- Compiles the statement `type`. `home` is a name no other check in the environment uses. -/
unsafe def compile (home : Name) (type : Expr) : MetaM Compiled := do
  let args := mkApp (mkConst ``Array [0]) jsonType
  let (body, built) ← (withLocalDeclD `args args fun xs => do mkLambdaFVars #[xs] (← statement xs 0 type)).run home |>.run {}
  let used := built.bodies.foldl (fun s (_, _, e) => s.append e.getUsedConstantsAsSet) (type.getUsedConstantsAsSet.append body.getUsedConstantsAsSet)
  checkEvaluation used
  let check := home ++ `check
  let define (name : Name) (type value : Expr) : DefinitionVal :=
    { name, levelParams := [], type, value, hints := .opaque, safety := .unsafe }
  -- Readers can be mutually recursive, and unsafe definitions may refer to each other without a termination proof.
  let readers := built.bodies.map fun (n, t, v) => define n t v
  unless readers.isEmpty do addAndCompile (.mutualDefnDecl readers)
  addAndCompile (.defnDecl (define check (mkConst ``Check) body))
  let run ← match (← getEnv).evalConst Check (← getOptions) check (checkMeta := false) with
    | .ok f => pure f
    | .error e => throwError e
  return { check := run, leaves := built.leaves, hypotheses := built.hypotheses, derived := built.derived }

end PropertyRun
