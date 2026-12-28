import PropertyRun.Compile

/-!
Describes a theorem's binders and hypotheses as JSON for the input generator. Types use the AST's type JSON, plus
`{"kind": "nat"}`; terms use the AST's expression JSON. A generator that misreads any of it only lowers coverage, since
the compiled check decides whether an input meets the hypotheses.
-/

open Lean Meta

namespace PropertyRun

abbrev DescribeM := StateRefT (List (Expr × String × Json)) MetaM

private def kind (k : String) (rest : List (String × Json) := []) : Json := Json.mkObj (("kind", .str k) :: rest)

private def other (e : Expr) : MetaM Json := return kind "other" [("text", .str ((← ppExpr e).pretty 200))]

private def comparisons : List (Name × String) :=
  [(``LE.le, "le"), (``LT.lt, "lt"), (``GE.ge, "ge"), (``GT.gt, "gt")]

private def arithmetic : List (Name × String) :=
  [(``HAdd.hAdd, "add"), (``HSub.hSub, "sub"), (``HMul.hMul, "mul"), (``Min.min, "min"), (``Max.max, "max")]

private def isFalse (j : Json) : Bool := j == kind "bool" [("value", .bool false)]
private def isTrue (j : Json) : Bool := j == kind "bool" [("value", .bool true)]

/-- The text of a constructor of a fixed text type. -/
private def choiceText? (e : Expr) : MetaM (Option String) := do
  let some (.ctorInfo ctor) := (e.getAppFn.constName?).bind (← getEnv).find? | return none
  if ctor.numFields > 0 then return none
  return (← textsOf? (← inferType e)).bind (·.lookup ctor.name)

/-- A term or a proposition. `Option.some` and `Subtype.val` leave no trace, as neither does in the codec's JSON. -/
partial def termJson (e : Expr) : MetaM Json := do
  let e ← instantiateMVars e
  if let some n := e.int? then return kind "int" [("value", .str (toString n))]
  match e with
  | .fvar id => return kind "var" [("name", .str (toString (← id.getUserName).eraseMacroScopes))]
  | .mdata _ e => return ← termJson e
  | .lit (.strVal s) => return kind "str" [("value", .str s)]
  | _ => pure ()
  if let some text ← choiceText? e then return kind "str" [("value", .str text)]
  let binary (k : String) (op : Option String) (a b : Expr) : MetaM Json := do
    let op := op.toList.map fun o => ("op", Json.str o)
    return kind k (op ++ [("left", ← termJson a), ("right", ← termJson b)])
  match e.getAppFnArgs with
  | (``Option.some, #[_, x]) => termJson x
  | (``Option.none, _) => return kind "null"
  | (``Except.ok, #[_, _, x]) => return kind "ok" [("value", ← termJson x)]
  | (``Except.error, #[_, _, x]) => return kind "err" [("error", ← termJson x)]
  | (``Subtype.val, #[_, _, x]) => termJson x
  | (``Bool.true, _) => return kind "bool" [("value", .bool true)]
  | (``Bool.false, _) => return kind "bool" [("value", .bool false)]
  | (``Decidable.decide, #[p, _]) => termJson p
  | (``Int.tdiv, #[a, b]) => binary "bin" (some "div") a b
  | (``Int.tmod, #[a, b]) => binary "bin" (some "mod") a b
  | (``And, #[a, b]) | (``and, #[a, b]) => binary "and" none a b
  | (``Or, #[a, b]) | (``or, #[a, b]) => binary "or" none a b
  | (``Not, #[a]) | (``not, #[a]) => return kind "not" [("operand", ← termJson a)]
  | (``List.Perm, #[_, a, b]) => binary "perm" none a b
  | (``Eq, #[_, a, b]) =>
    let (l, r) := (← termJson a, ← termJson b)
    if isTrue r then return l
    if isFalse r && !(l.getObjValAs? String "kind" matches .ok "field" | .ok "var") then return kind "not" [("operand", l)]
    return kind "cmp" [("op", .str "eq"), ("left", l), ("right", r)]
  | (``Ne, #[_, a, b]) => binary "cmp" (some "ne") a b
  | (f, args) =>
    if args.size ≥ 4 then
      if let some op := comparisons.lookup f then return ← binary "cmp" (some op) args[2]! args[3]!
    if args.size ≥ 4 then
      if let some op := arithmetic.lookup f then
        return ← binary "bin" (some op) args[args.size - 2]! args[args.size - 1]!
    if isBounded e then
      let .forallE n t (.forallE _ m b _) _ := e | return ← other e
      return ← withLocalDeclD n t fun x => do
        let xs := (m.instantiate1 x).getAppArgs[3]!
        return kind "every" [("array", ← termJson xs), ("item", .str (toString n)), ("body", ← termJson ((b.lowerLooseBVars 1 1).instantiate1 x))]
    if let some info ← getProjectionFnInfo? f then
      if args.size == info.numParams + 1 then
        return kind "field" [("record", ← termJson args.back!), ("name", .str f.getString!)]
    if args.all (·.isFVar) && !args.isEmpty && !f.isAnonymous then
      return kind "call" [("fn", .str (toString f)), ("args", .arr (← args.mapM termJson))]
    other e

private def declare (t : Expr) (name : String) (decl : DescribeM Json) : DescribeM Unit := do
  if (← get).any (·.1 == t) then return
  modify (· ++ [(t, name, .null)])
  let j ← decl
  modify (·.map fun (t', n, old) => (t', n, if t' == t then j else old))

partial def typeJson (t : Expr) : DescribeM Json := do
  let t ← headType t
  match t.getAppFnArgs with
  | (``Int, _) => return kind "int"
  | (``Nat, _) => return kind "nat"
  | (``Bool, _) => return kind "bool"
  | (``String, _) => return kind "text"
  | (``List, #[a]) => return kind "array" [("element", ← typeJson a)]
  | (``Option, #[a]) => return kind "nullable" [("inner", ← typeJson a)]
  | (``Except, #[e, a]) => return kind "result" [("value", ← typeJson a), ("error", ← typeJson e)]
  | (``Semantics.IntMap, #[a]) => return kind "orderedMap" [("value", ← typeJson a)]
  | (``Prod, #[_, a]) => return kind "entry" [("value", ← typeJson a)]
  | (``Subtype, #[a, p]) =>
    let known ← get
    let name := match known.find? (·.1 == t) with
      | some (_, n, _) => n
      | none => s!"Subtype{known.length}"
    declare t name do
      let base ← typeJson a
      let predicate ← withLocalDeclD `x a fun x => do termJson (p.beta #[x])
      return kind "brand" [("name", .str name), ("base", base), ("check", Json.mkObj [("param", .str "x"), ("predicate", predicate)])]
    return kind "brand" [("name", .str name)]
  | _ =>
    let texts ← textsOf? t
    let shapes ← if texts.isSome then pure [] else shapesOf t
    let base := toString t.getAppFn.constName!
    let known ← get
    -- Each instance of a generic type has fields of its own, so it is declared under a name of its own.
    let name := match known.find? (·.1 == t) with
      | some (_, n, _) => n
      | none => if known.any (·.2.1 == base) then s!"{base}#{known.length}" else base
    if let some texts := texts then
      declare t name do return kind "choice" [("name", .str name), ("values", toJson (texts.map (·.2)))]
      return kind "choice" [("name", .str name)]
    let field (f : String × Expr) : DescribeM Json := return Json.mkObj [("name", .str f.1), ("type", ← typeJson f.2)]
    let isUnion := shapes.any (·.tag.isSome)
    declare t name do
      if !isUnion then
        return kind "record" [("name", .str name), ("fields", .arr (← (shapes.flatMap (·.fields.toList)).toArray.mapM field))]
      let variants ← shapes.mapM fun s => do
        let tag := s.tag.toList.map fun (k, v) => Json.mkObj [("name", .str k), ("type", kind "literal" [("value", v)])]
        return Json.mkObj [("fields", .arr (tag.toArray ++ (← s.fields.mapM field)))]
      let key := (shapes.findSome? (·.tag)).elim "" (·.1)
      return kind "union" [("name", .str name), ("tag", .str key), ("variants", .arr variants.toArray)]
    return kind (if isUnion then "union" else "record") [("name", .str name)]

/-- The binders and hypotheses of a statement, in the order `compile` numbers them. -/
partial def describe (type : Expr) : MetaM Json := do
  let rec go (t : Expr) (binders hyps : Array Json) : DescribeM Json := do
    match t with
    | .mdata _ e => go e binders hyps
    | .forallE n d b _ =>
      let isHypothesis ← isProp d
      if !isHypothesis && isBounded t then return done binders hyps
      withLocalDeclD n d fun x => do
        if isHypothesis then go (b.instantiate1 x) binders (hyps.push (← termJson d))
        else
          let binder := Json.mkObj [("name", .str (toString n.eraseMacroScopes)), ("type", ← typeJson d)]
          go (b.instantiate1 x) (binders.push binder) hyps
    | _ => return done binders hyps
  let (j, types) ← (go type #[] #[]).run []
  return j.mergeObj (Json.mkObj [("types", .arr (types.map (·.2.2)).toArray)])
where
  done (binders hyps : Array Json) : Json := Json.mkObj [("binders", .arr binders), ("hypotheses", .arr hyps)]

end PropertyRun
