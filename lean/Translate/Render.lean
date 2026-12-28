import Ast.Json
import Semantics

/-! Renders the definitions file and the equivalence file for one theorem module, as
`docs/render-rules.md` specifies. Every function here is pure: the output
depends only on the decoded AST and the module name. -/

namespace Translate

open Semantics (BinOp)

open Lean Elab Term in
/-- The words Lean reads as tokens in a file that imports `Semantics`, from Lean's own table as this module compiles. -/
elab "token_words%" : term => do
  let words := (Parser.getTokenTable (← getEnv)).values.filter fun t => t.toList.all fun c => c.isAlphanum || c == '_'
  return toExpr (words.qsort (· < ·)).toList

def tokenWords : List String := token_words%

/-- A tag, a fixed value or a lemma's name as one component of a Lean name: quoted unless it is a plain word that is no
token. The quotes are no part of the name, and no name holds the closing one (S139). -/
def writeName (n : String) : String :=
  let plain := match n.toList with
    | c :: rest => c.isAlpha && rest.all fun c => c.isAlphanum || c == '_'
    | [] => false
  if plain && !tokenWords.contains n then n else s!"«{n}»"

/-- Rendered for a node that no well-typed AST contains. `for` is a keyword, so the text never parses and the
generated module fails to build instead of stating something else. -/
def unrenderable : String := "(no Lean form for this AST node)"

/-- A type whose Lean form is an application, a product or an arrow, so it needs parentheses as an argument. -/
private def compound : Ast.Ty → Bool
  | .array _ | .nullable _ | .result .. | .orderedMap _ | .entry _ | .function .. | .uncons _ | .app .. => true
  | _ => false

partial def renderTy : Ast.Ty → String
  | .int => "Int"
  | .bool => "Bool"
  | .text => "String"
  | .record name | .union name | .brand name | .choice name | .library name | .typeVar name => name
  | .array t => "List " ++ (if compound t then s!"({renderTy t})" else renderTy t)
  | .nullable t => "Option " ++ (if compound t then s!"({renderTy t})" else renderTy t)
  | .result v e =>
    "Except " ++ (if compound e then s!"({renderTy e})" else renderTy e) ++ " " ++
      (if compound v then s!"({renderTy v})" else renderTy v)
  | .orderedMap v => "IntMap " ++ (if compound v then s!"({renderTy v})" else renderTy v)
  | .entry v => "Int × " ++ (if compound v then s!"({renderTy v})" else renderTy v)
  | .uncons t => "Uncons " ++ (if compound t then s!"({renderTy t})" else renderTy t)
  | .app head args => renderTy head ++ String.join (args.map fun t => " " ++ (if compound t then s!"({renderTy t})" else renderTy t))
  -- JavaScript calls a function of no parameters with none; Lean has no such function type.
  | .function [] _ => unrenderable
  | .function ps r =>
    String.join (ps.map fun p => (if p matches .function .. then s!"({renderTy p})" else renderTy p) ++ " → ") ++ renderTy r
  | .literal _ => unrenderable

/-- What a fold, `map`, `filter` or `sortBy` binds its item to: an array's element, or an ordered map's entry. -/
private def elementTy : Ast.Ty → Option Ast.Ty
  | .array t => some t
  | .orderedMap v => some (.entry v)
  | _ => none

/-- `min` and `max` are no infix operator in Lean: `render` writes them as applications. -/
private def symbol : BinOp → String
  | .add => "+" | .sub => "-" | .mul => "*" | .div => "/" | .mod => "%"
  | .lt => "<" | .le => "≤" | .gt => ">" | .ge => "≥" | .eq => "=" | .ne => "≠"
  | .min | .max => unrenderable

private def opName : BinOp → String
  | .add => ".add" | .sub => ".sub" | .mul => ".mul" | .div => ".div" | .mod => ".mod"
  | .lt => ".lt" | .le => ".le" | .gt => ".gt" | .ge => ".ge" | .eq => ".eq" | .ne => ".ne"
  | .min => ".min" | .max => ".max"

private def intLit (n : Int) : String :=
  if n < 0 then s!"(-{n.natAbs})" else toString n

/-- What the renderer knows while it walks a body: the module's types, each function's result and parameter
types, the type of every name in scope, and the fields a match arm has bound. -/
structure Scope where
  types : List Ast.TypeDecl
  results : List (String × Ast.Ty)
  vars : List (String × Ast.Ty)
  params : List (String × List Ast.Ty) := []
  /-- `((x, f), (b, t))`: inside an arm on `x`, `x.f` is the binder `b` of type `t`. -/
  narrowed : List ((String × String) × (String × Ast.Ty)) := []
  /-- The module's lifted lambdas, which a `closure` renders inline as `fun`. -/
  lambdas : List Ast.Function := []
  /-- `(x, text)`: a `let` of a function value is not rendered, and each read of `x` renders `text`. -/
  inlined : List (String × String) := []

/-- A new binding of `x` hides the fields an enclosing arm bound on an `x` from further out. -/
private def Scope.bind (s : Scope) (x : String) (type : Option Ast.Ty) : Scope :=
  let s := { s with narrowed := s.narrowed.filter (·.1.1 != x), inlined := s.inlined.filter (·.1 != x) }
  match type with
  | some t => { s with vars := (x, t) :: s.vars }
  | none => s

private def Scope.inlineAs (s : Scope) (x text : String) : Scope :=
  { s with inlined := (x, text) :: s.inlined }

private def Scope.decl (s : Scope) (name : String) : Option Ast.TypeDecl :=
  s.types.find? (·.name == name)

private def Scope.isUnion (s : Scope) (name : String) : Bool :=
  match s.decl name with
  | some (.union ..) => true
  | _ => false

/-- A union whose variants hold the union itself. -/
private def Scope.recursive (s : Scope) (name : String) : Bool :=
  match s.decl name with
  | some (.union _ _ variants) => Ast.recursiveUnion name variants
  | _ => false

private def Scope.fieldTy (s : Scope) (record name : String) : Option Ast.Ty :=
  match s.decl record with
  | some (.record _ fields) => (fields.find? (·.name == name)).map (·.type)
  | _ => none

/-- A checked brand or `NonZero` is a subtype: Lean reads its number with `.val`. -/
private def Scope.checked (s : Scope) : Ast.Ty → Bool
  | .library "NonZero" => true
  | .brand b => match s.decl b with
    | some (.brand _ _ (some _)) => true
    | _ => false
  | _ => false

private def Scope.castTy (s : Scope) (b : String) : Ast.Ty :=
  if b == "NonZero" && (s.decl b).isNone then .library "NonZero" else .brand b

/-- A name a new binder would hide. -/
private def Scope.taken (s : Scope) (n : String) : Bool :=
  s.vars.any (·.1 == n) || s.results.any (·.1 == n) || s.types.any (·.name == n)

private def Scope.narrow (s : Scope) (x : String) (read : String × String × Ast.Ty) : Scope :=
  let (f, b, t) := read
  let s := s.bind b (some t)
  { s with narrowed := ((x, f), (b, t)) :: s.narrowed }

/-- `if c (cast B p) null` with `B` checked: the brand's constructor, or `nonZero`. Gives `c` and `p`. -/
private def Scope.ctor? (s : Scope) : Ast.Expr → Option (Ast.Expr × Ast.Expr)
  | .ite c (.cast b p) .null => if s.checked (s.castTy b) then some (c, p) else none
  | _ => none

private def Scope.proofName (s : Scope) : String :=
  if s.taken "h" then "h__" else "h"

private def nullOf : Ast.Ty → Ast.Ty
  | .nullable t => .nullable t
  | t => .nullable t

private def tagTerm : Ast.Tag → String
  | .str s => s!".str {s.quote}"
  | .bool b => s!".bool {b}"

private def literalTag : Ast.Expr → Option Ast.Tag
  | .str s _ => some (.str s)
  | .bool b => some (.bool b)
  | _ => none

private def narrowedRead (s : Scope) (r : Ast.Expr) (name : String) : Option (String × Ast.Ty) :=
  match r with
  | .var x => s.narrowed.lookup (x, name)
  | _ => none

/-- Whether `e` reads field `f` of the variable `x` it starts with, not counting a read of an `x` bound inside `e`. -/
private partial def reads (x f : String) : Ast.Expr → Bool
  | .field (.var y) g => y == x && g == f
  | .field r _ | .not r | .cast _ r | .ok r | .err r | .length r | .size r | .entries r | .uncons r => reads x f r
  | .bin _ a b | .and a b | .or a b | .coalesce a b | .divide _ a b | .concat a b | .elementAt a b | .range a b
  | .equals _ _ a b | .mapGet a b | .mapRemove a b => reads x f a || reads x f b
  | .ite c t e | .slice c t e | .mapSet c t e => reads x f c || reads x f t || reads x f e
  | .map xs item body | .filter xs item body | .sortBy xs item body | .every xs item body | .any xs item body =>
    reads x f xs || (item != x && reads x f body)
  | .apply fn args => reads x f fn || args.any (reads x f)
  | .array items => items.any (reads x f)
  -- An update reads every declared field it does not override from its record.
  | .update r _ declared fs => (r == x && declared.contains f && !fs.any (·.1 == f)) || fs.any (reads x f ·.2)
  | .closure .. => false
  | .let_ y _ v body => reads x f v || (y != x && reads x f body)
  | .record _ fs => fs.any (reads x f ·.2)
  | .call _ args => args.any (reads x f)
  | .foldl xs init acc item body => reads x f xs || reads x f init || (acc != x && item != x && reads x f body)
  | .match_ y _ _ arms d => y != x && (arms.any (reads x f ·.2) || d.any (reads x f))
  | .ifNull v t e =>
    reads x f v || reads x f t || ((match v with | .var y => y != x | _ => true) && reads x f e)
  | .matchResult y o e => y != x && (reads x f o || reads x f e)
  | .int _ | .var _ | .bool _ | .str .. | .null | .emptyMap _ => false

private def children : Ast.Expr → List Ast.Expr
  | .int _ | .var _ | .bool _ | .str .. | .null | .emptyMap _ | .closure .. => []
  | .field a _ | .not a | .cast _ a | .ok a | .err a | .length a | .size a | .entries a | .uncons a => [a]
  | .bin _ a b | .and a b | .or a b | .coalesce a b | .divide _ a b | .concat a b | .elementAt a b | .range a b
  | .equals _ _ a b | .mapGet a b | .mapRemove a b | .let_ _ _ a b | .matchResult _ a b
  | .map a _ b | .filter a _ b | .sortBy a _ b | .every a _ b | .any a _ b => [a, b]
  | .ite a b c | .ifNull a b c | .slice a b c | .mapSet a b c | .foldl a b _ _ c => [a, b, c]
  | .record _ fs | .update _ _ _ fs => fs.map (·.2)
  | .call _ args | .array args => args
  | .apply fn args => fn :: args
  | .match_ _ _ _ arms d => arms.map (·.2) ++ d.toList

private partial def subterms (e : Ast.Expr) : List Ast.Expr :=
  e :: (children e).flatMap subterms

/-- The names `e` binds itself, not those bound further inside. -/
private def bound : Ast.Expr → List String
  | .let_ y .. | .map _ y _ | .filter _ y _ | .sortBy _ y _ | .every _ y _ | .any _ y _ => [y]
  | .foldl _ _ acc item _ => [acc, item]
  | _ => []

/-- Whether `e` reads field `f` of `x` where a name bound inside `e` is `f` itself. A function value renders where its name is
read, so what it reads counts as read there. A `let` of that very field hides nothing: the two are the same value. -/
private def hides (x f : String) (e : Ast.Expr) : Bool :=
  (subterms e).any fun
    | .let_ _ (.function ..) value body => reads x f value && (subterms body).any fun inner => (bound inner).contains f
    | .let_ y _ (.field (.var z) g) body => y == f && (z != x || g != f) && reads x f body
    | .let_ y _ _ body | .map _ y body | .filter _ y body | .sortBy _ y body | .every _ y body | .any _ y body =>
      y == f && reads x f body
    | .foldl _ _ acc item body => (acc == f || item == f) && reads x f body
    | _ => false

/-- The name a pattern binds the field `f` of `x` to: its own, unless that is a token, or would hide a name in scope or be
hidden in the arm's `body`. -/
private def Scope.binderFor (s : Scope) (x f : String) (body : Ast.Expr) : String :=
  if s.taken f || tokenWords.contains f || hides x f body then s!"{x}__{f}" else f

/-- One arm of a rendered `match`: its pattern, and its body with the scope the pattern binds. -/
structure Arm where
  pattern : String
  scope : Scope
  body : Ast.Expr

private structure ArmCase where
  ctor : String
  fields : List Ast.Field
  body : Ast.Expr

private def Scope.arm (s : Scope) (x : String) (c : ArmCase) : Arm :=
  let binders := c.fields.map fun f => (f, if reads x f.name c.body then some (s.binderFor x f.name c.body) else none)
  { pattern := c.ctor ++ String.join (binders.map fun (_, b) => " " ++ b.getD "_")
    scope := binders.foldl (fun sc (f, b) => match b with
      | some n => sc.narrow x (f.name, n, f.type)
      | none => sc) s
    body := c.body }

/-- The subject and arms of a `match`, `ifNull` or `matchResult`, in the order Lean needs them: a union's arms in
its declared order, each with its own arm or the default. A choice's values bind no fields, so its default is one `_`
arm: a chain of comparisons would otherwise repeat what follows it once per value. `none` for anything else. -/
private def Scope.arms (s : Scope) : Ast.Expr → Option (String × List Arm)
  | .match_ x u _ arms d => match s.decl u with
    | some (.union _ tag variants) => some (x, variants.filterMap fun fields => do
        let t ← Ast.variantTag tag fields
        let body ← (arms.lookup t).orElse fun _ => d
        pure (s.arm x ⟨"." ++ writeName t.ctorName, fields.filter (·.name != tag), body⟩))
    | some (.choice _ values) => some (x, (values.filterMap fun v => do
        pure (s.arm x ⟨"." ++ writeName v, [], ← arms.lookup (.str v)⟩)) ++ (d.map fun d => ⟨"_", s, d⟩).toList)
    | _ => none
  | .ifNull (.var x) t e =>
    let inner := match s.vars.lookup x with
      | some (.nullable a) => some a
      | _ => none
    some (x, [⟨"none", s, t⟩, ⟨s!"some {x}", s.bind x inner, e⟩])
  | .matchResult x o e => match s.vars.lookup x with
    | some (.result v err) => some (x, [s.arm x ⟨".ok", [⟨"value", v⟩], o⟩, s.arm x ⟨".error", [⟨"error", err⟩], e⟩])
    | _ => none
  -- A field every variant has, read where no `match` has taken the union apart: Lean's type has no such field.
  | e@(.field (.var x) name) => match s.narrowed.lookup (x, name), s.vars.lookup x with
    | none, some (.union u) => match s.decl u with
      -- Without the field in every arm, an arm would be this same read again.
      | some (.union _ tag variants) => if variants.any (!·.any (·.name == name)) then none else some (x, variants.filterMap fun fields => do
          pure (s.arm x ⟨"." ++ writeName (← Ast.variantTag tag fields).ctorName, fields.filter (·.name != tag), e⟩))
      | _ => none
    | _, _ => none
  | _ => none

/-- `let next = uncons(xs)` followed by `ifNull next e c`: a `match` on the list `xs` itself, `[]` for `e` and
`head :: tail` for `c`, where `next.head` and `next.tail` read the binders. Structural recursion on `xs` needs
the list pattern: Lean does not see that `uncons`'s tail is smaller. -/
private def Scope.unconsArms? (s : Scope) : Ast.Expr → Option (Ast.Expr × List Arm)
  | .let_ x (.nullable (.uncons t)) (.uncons xs) (.ifNull (.var y) e c) =>
    if x != y then none
    else
      let part (sc : Scope) (f : String) (type : Ast.Ty) : String × Scope :=
        if reads x f c then
          let b := s.binderFor x f c
          (b, sc.narrow x (f, b, type))
        else ("_", sc)
      let (head, sc) := part s "head" t
      let (tail, sc) := part sc "tail" (.array t)
      some (xs, [⟨"[]", s, e⟩, ⟨s!"{head} :: {tail}", sc, c⟩])
  | _ => none

/-- `f`, when a combinator's callback only applies the function value `f` to its own binders in order: the
callback the frontend binds once (`callback__<N>`), passed as it is. -/
private def eta? (binders : List String) : Ast.Expr → Option Ast.Expr
  | .apply f args =>
    let own (a : Ast.Expr) (b : String) : Bool := match a with
      | .var y => y == b
      | _ => false
    let free := match f with
      | .var y => !binders.contains y
      | .closure _ caps => !caps.any binders.contains
      | _ => false
    if free && args.length == binders.length && (args.zip binders).all fun (a, b) => own a b then some f else none
  | _ => none

/-- The type of an expression, from the AST's declared types. `none` for `null`, `ok`, `err`, a tag string, an empty
array literal, and an AST that does not type-check. -/
partial def typeOf (s : Scope) : Ast.Expr → Option Ast.Ty
  | .int _ | .bin .add .. | .bin .sub .. | .bin .mul .. | .bin .div .. | .bin .mod .. | .bin .min .. | .bin .max ..
  | .length _ | .size _ => some .int
  | .bool _ | .bin .. | .and .. | .or .. | .not _ | .equals .. | .every .. | .any .. => some .bool
  | .var x => s.vars.lookup x
  | .ite _ t .null => (typeOf s t).map nullOf
  | .ite _ .null e => (typeOf s e).map nullOf
  | .ite _ t e => match typeOf s t, typeOf s e with
    | some (.nullable a), _ | _, some (.nullable a) => some (.nullable a)
    | some a, _ | none, some a => some a
    | none, none => none
  | .let_ x type _ body => typeOf (s.bind x (some type)) body
  | .record type _ => some (if s.isUnion type then .union type else .record type)
  | e@(.field r name) => match narrowedRead s r name with
    | some (_, t) => some t
    | none => match typeOf s r, name with
      | some (.union _), _ => match s.arms e with
        | some (_, a :: _) => typeOf a.scope a.body
        | _ => none
      | some (.record t), _ => s.fieldTy t name
      | some (.entry _), "key" => some .int
      | some (.entry v), "value" => some v
      | some (.uncons t), "head" => some t
      | some (.uncons t), "tail" => some (.array t)
      | _, _ => none
  | .call f _ => s.results.lookup f
  | .foldl _ init _ _ _ => typeOf s init
  | .coalesce v f => match typeOf s v with
    | some (.nullable t) => if s.checked t && typeOf s f != some t then some .int else some t
    | _ => none
  | .cast b _ => some (s.castTy b)
  | .divide .. => some (.result .int (.library "DivisionByZero"))
  | e@(.match_ ..) | e@(.ifNull ..) | e@(.matchResult ..) => match s.arms e with
    | some (_, arms) =>
      let types := arms.filterMap fun a => typeOf a.scope a.body
      let type := types.find? (· matches .nullable _) <|> types.head?
      if arms.any (·.body matches .null) then type.map nullOf else type
    | none => none
  | .update _ type _ _ => some (.record type)
  | .apply fn _ => match typeOf s fn with
    | some (.function _ r) => some r
    | _ => none
  | .closure g caps => match s.results.lookup g, s.params.lookup g with
    | some r, some ps => some (.function (ps.drop caps.length) r)
    | _, _ => none
  | .uncons xs => ((typeOf s xs).bind elementTy).map fun t => .nullable (.uncons t)
  | .array (a :: _) => (typeOf s a).map .array
  | .str _ type => type.map .choice
  | .null | .ok _ | .err _ | .array [] => none
  | .map xs item body => (typeOf (s.bind item ((typeOf s xs).bind elementTy)) body).map .array
  | .filter xs .. | .concat xs _ | .slice xs .. | .sortBy xs .. | .mapSet xs .. | .mapRemove xs _ => typeOf s xs
  | .elementAt xs _ => ((typeOf s xs).bind elementTy).map nullOf
  | .range .. => some (.array .int)
  | .emptyMap v => some (.orderedMap v)
  | .mapGet m _ => match typeOf s m with
    | some (.orderedMap v) => some (nullOf v)
    | _ => none
  | .entries m => match typeOf s m with
    | some (.orderedMap v) => some (.array (.entry v))
    | _ => none

/-- The scope inside the callback of a `map`, `filter`, `sortBy` or fold over `xs`, with `item` bound. -/
private def Scope.itemScope (s : Scope) (xs : Ast.Expr) (item : String) : Scope :=
  s.bind item ((typeOf s xs).bind elementTy)

/-- Whether Lean infers the expression's type without an expected type: a variable, a field read, a call or a
boolean fixes it, and arithmetic, an `if` or a `let` inherits it from any part that does. A numeral, `none`, a record
literal and a dot constructor (`.v`, `.ok`, `some ⟨⟩`) do not: a numeral defaults to `Nat` and the rest need a type. -/
def anchored : Ast.Expr → Bool
  | .var _ | .field .. | .call .. | .apply .. | .bool _ | .and .. | .or .. | .not _ | .every .. | .any .. => true
  | .length _ | .size _ | .range .. | .equals .. => true
  | .bin _ a b | .concat a b => anchored a || anchored b
  | .ite _ t e => anchored t || anchored e
  | .let_ _ _ _ body => anchored body
  | .foldl _ init _ _ _ => anchored init
  | .coalesce v _ => anchored v
  | .filter xs .. | .slice xs .. | .sortBy xs .. | .elementAt xs _ | .mapGet xs _ | .mapSet xs .. | .mapRemove xs _
  | .entries xs => anchored xs
  | .map _ _ body => anchored body
  | _ => false

/-- Ascribes an expression in a position that gives Lean no expected type, unless it is anchored.
Ascribed text carries its own parentheses. A union literal names its union instead: `U.v a`. -/
private def ascribe (s : Scope) (e : Ast.Expr) (text : String) : String :=
  if anchored e then text
  else match e, typeOf s e with
    | .record .., some (.union u) => match text.splitOn "." with
      | before :: rest => before ++ u ++ "." ++ ".".intercalate rest
      | [] => text
    | _, some t => s!"({text} : {renderTy t})"
    | _, none => text

/-- Wraps an operand or argument in parentheses unless it is bare (a non-negative literal, variable, field, record or
union value without fields) or already carries its own (a negative literal, an inline `if`, `let` or `match`). -/
private def wrap (s : Scope) (e : Ast.Expr) (text : String) : String :=
  match e with
  | .bin .. | .call .. | .foldl .. | .and .. | .or .. | .not _ | .coalesce .. | .ok _ | .err _ => s!"({text})"
  | .map .. | .filter .. | .concat .. | .elementAt .. | .slice .. | .range .. | .sortBy .. | .equals .. | .mapGet ..
  | .mapSet .. | .mapRemove .. | .apply .. | .every .. | .any .. | .uncons _ => s!"({text})"
  | .record u (_ :: _ :: _) => if s.isUnion u then s!"({text})" else text
  | .cast _ v | .entries v => wrap s v text
  -- A named function is bare; a lifted lambda renders as `fun`, and captures make an application.
  | .closure g caps => if caps.isEmpty && !s.lambdas.any (·.name == g) then text else s!"({text})"
  | .let_ _ (.function ..) _ body => wrap s body text
  | _ => text

/-- The receiver of `.val`, `.tdiv`, `.tmod`, `.getD` or `.length`: bare when it is a variable or a field. -/
private def receiver (s : Scope) (e : Ast.Expr) (text : String) : String :=
  match e with
  | .var _ | .field .. => text
  | .entries m => receiver s m text
  | _ => if anchored e then s!"({text})" else ascribe s e (wrap s e text)

/-- What an expression needs to meet the type its position expects. -/
private inductive Conversion where
  | keep
  | val
  | promote (inner : Ast.Ty)

/-- An `if`, `let` or `match` passes the expected type to its branches rather than converting as a whole. -/
private def Scope.branching (s : Scope) (e : Ast.Expr) : Bool :=
  match e with
  | .let_ .. | .match_ .. | .ifNull .. | .matchResult .. => true
  | .field .. => (s.arms e).isSome
  | .ite .. => (s.ctor? e).isNone
  | _ => false

private def Scope.conversion (s : Scope) (want : Option Ast.Ty) (e : Ast.Expr) : Conversion :=
  if s.branching e then .keep
  else match want, typeOf s e with
    | some .int, some t => if s.checked t then .val else .keep
    | some (.nullable _), some (.nullable _) => .keep
    | some (.nullable inner), some _ => .promote inner
    -- An empty array has no type of its own, and is no `none` either.
    | some (.nullable inner), none => if e matches .array [] then .promote inner else .keep
    | _, _ => .keep

private def level : BinOp → Nat
  | .add | .sub => 1
  | .mul => 2
  | _ => 0

/-- Lean's `+`, `-` and `*` associate to the left, so a left operand at the operator's own precedence needs no
parentheses. -/
private def leansLeft (op : BinOp) : Ast.Expr → Bool
  | .bin inner .. => level op != 0 && level op == level inner
  | _ => false

private def isComparison : BinOp → Bool
  | .add | .sub | .mul => false
  | _ => true

private def statementish : Ast.Expr → Bool
  | .let_ .. | .ite .. | .match_ .. | .ifNull .. | .matchResult .. | .divide .. => true
  | _ => false

/-- Where a statement goes: its indent, and the type Lean expects of it. -/
structure Place where
  indent : Nat
  want : Option Ast.Ty

private def Place.deeper (p : Place) : Place := { p with indent := p.indent + 2 }

private def pad (indent : Nat) : String := "".pushn ' ' indent

/-- A combinator's step: the function value its callback only applies, or a `fun` over its binders and body, with
the type each binder and the body have. -/
inductive Step where
  | value (text : String)
  | lambda (binders : List (String × Option Ast.Ty)) (body : String × Option Ast.Ty)
  deriving Inhabited

/-- `(fun a b => body)`, or with `typed` `(fun (a : A) (b : B) => (body : R))`, which elaborates where nothing gives
Lean those types: `none` when one is unknown. -/
def Step.text (typed : Bool) : Step → Option String
  | .value text => some text
  | .lambda binders (body, result) =>
    if typed then do
      let names ← binders.mapM fun (n, t) => t.map fun t => s!"({n} : {renderTy t})"
      let r ← result
      pure s!"(fun {" ".intercalate names} => ({body} : {renderTy r}))"
    else some s!"(fun {" ".intercalate (binders.map (·.1))} => {body})"

private def matchesInside (s : Scope) (e : Ast.Expr) : Bool :=
  (subterms e).any fun
    | .and a b | .or a b => s.branching a || s.branching b
    | .not a => s.branching a
    | _ => false

/-- Whether `e` reads a field that every variant has of a union no `match` in it has taken apart, which is a `match` of
its own in Lean. -/
private partial def readsShared (s : Scope) (e : Ast.Expr) : Bool :=
  match e with
  | .field (.var _) _ => (s.arms e).isSome
  | .match_ x .. => (children e).any (readsShared { s with vars := s.vars.filter (·.1 != x) })
  | _ => (children e).any (readsShared s)

/-- Whether Lean reads the expression as a `Prop` where nothing asks for a `Bool`. -/
private partial def readsAsProp (s : Scope) (e : Ast.Expr) : Bool :=
  match e with
  | .bin op .. => isComparison op
  | .ite _ a b => readsAsProp s a || readsAsProp s b
  | .let_ _ _ _ body => readsAsProp s body
  | .match_ .. | .ifNull .. | .matchResult .. => (s.arms e).any (·.2.any fun a => readsAsProp a.scope a.body)
  | _ => false

/-- Whether a callback builds a record from a comparison with a number, as `(n) => ({ hit: n < 5n })`. -/
private def comparesInRecord (e : Ast.Expr) : Bool :=
  let body := match e with
    | .foldl _ _ _ _ body | .map _ _ body => subterms body
    | _ => []
  body.any fun
    | .record _ fs => (fs.flatMap fun (_, value) => subterms value).any fun
      | .bin op a b => isComparison op && !(anchored a && anchored b)
      | _ => false
    | _ => false

mutual
/-- An expression where Lean expects `want`: a checked value reads `.val` where an `Int` is expected, and a `T`
becomes `some` where a `T | null` is. -/
partial def inline (s : Scope) (want : Option Ast.Ty) (e : Ast.Expr) : String :=
  match s.conversion want e with
  | .val => receiver s e (render s none e) ++ ".val"
  | .promote inner => "some " ++ argument s (some inner) e
  | .keep => render s want e

/-- An expression in call-argument position. -/
partial def argument (s : Scope) (want : Option Ast.Ty) (e : Ast.Expr) : String :=
  match s.conversion want e with
  | .val => inline s want e
  | .promote _ => s!"({inline s want e})"
  | .keep => wrap s e (inline s want e)

/-- An operand of `bin`, `cmp` or `divide`: a checked value reads its number. -/
partial def operand (s : Scope) (e : Ast.Expr) : String :=
  argument s (some .int) e

/-- A side of `concat`. Lean reads the items written out on one side without the type of the other: a comparison is then a
`Prop`, and where nothing expects the whole list a union's case is unknown and a number a `Nat`. So such items get their
type, and so does the callback of a `map` to booleans. -/
partial def appended (s : Scope) (want : Option Ast.Ty) (sides : Ast.Expr × Ast.Expr) (e : Ast.Expr) : String :=
  let (a, b) := sides
  -- A list that a fold starts from `[]` has no type here, and an item that reads as a `Prop` says which one it is.
  let type := want <|> typeOf s (if a matches .array _ then b else a) <|>
    match e with
    | .array items => if items.any (readsAsProp s) then some (.array .bool) else none
    | _ => none
  match e, type with
  | .array items, some type =>
    if items.any (readsAsProp s) || (want.isNone && !items.all anchored) then s!"({inline s (some type) e} : {renderTy type})"
    else argument s want e
  | .map xs item body, _ => argument s (if readsAsProp (s.itemScope xs item) body then none else want) e
  | _, _ => argument s want e

partial def dividend (s : Scope) (e : Ast.Expr) : String :=
  if (typeOf s e).any s.checked then inline s (some .int) e else receiver s e (inline s none e)

partial def logical (s : Scope) (e : Ast.Expr) : String :=
  match e with
  | .not _ => inline s none e
  | _ => wrap s e (inline s none e)

/-- The condition of a checked brand as a proposition, which is how the statement checker builds the predicate of its
subtype. `&&` would make it a `Bool` that Lean coerces, and that is another predicate. -/
partial def proposition (s : Scope) : Ast.Expr → String
  | .and a b => s!"{junct s a} ∧ {junct s b}"
  | .or a b => s!"{junct s a} ∨ {junct s b}"
  | .not a => "¬" ++ wrap s a (proposition s a)
  | e => inline s none e

partial def junct (s : Scope) : Ast.Expr → String
  | e@(.not _) => proposition s e
  | e => wrap s e (proposition s e)

partial def render (s : Scope) (want : Option Ast.Ty) : Ast.Expr → String
  | .int n => intLit n
  | .bool b => toString b
  | .null => "none"
  | .var x => (s.inlined.lookup x).getD x
  | .bin .min a b => s!"min {operand s a} {operand s b}"
  | .bin .max a b => s!"max {operand s a} {operand s b}"
  | .bin .div a b => s!"{dividend s a}.tdiv {operand s b}"
  | .bin .mod a b => s!"{dividend s a}.tmod {operand s b}"
  | .bin op a b =>
    let left := if leansLeft op a then inline s (some .int) a else operand s a
    -- A comparison passes no type to its operands, so one unanchored side would default to `Nat`.
    let unanchored := isComparison op && !anchored b && !(typeOf s a).any s.checked
    -- Lean puts off the `match` that such a read is, and with it the type of everything it is compared with.
    let left := if isComparison op && (readsShared s a || readsShared s b) then
        s!"({left} : {renderTy (match typeOf s a with | some .bool => .bool | some t@(.choice _) => t | some .text => .text | _ => .int)})"
      else if unanchored then ascribe s a left else left
    s!"{left} {symbol op} {operand s b}"
  | .and a b => s!"{logical s a} && {logical s b}"
  | .or a b => s!"{logical s a} || {logical s b}"
  | .not a => "!" ++ wrap s a (inline s none a)
  | e@(.ite c t f) => match s.ctor? e with
    | some (c, p) => s!"(if {s.proofName} : {proposition s c} then some ⟨{inline s (some .int) p}, {s.proofName}⟩ else none)"
    | none => s!"(if {inline s none c} then {inline s want t} else {inline s want f})"
  | e@(.let_ x type v body) => match s.unconsArms? e, type with
    | some (xs, arms), _ =>
      s!"(match {inline s none xs} with" ++ String.join (arms.map fun a => s!" | {a.pattern} => {inline a.scope want a.body}") ++ ")"
    | none, .function .. => inline ((s.bind x (some type)).inlineAs x (argument s none v)) want body
    | none, _ => s!"(let {x} : {renderTy type} := {inline s (some type) v}; {inline (s.bind x (some type)) want body})"
  | .record u fs =>
    if s.isUnion u then variant s u fs
    else "{ " ++ ", ".intercalate (fs.map fun (n, e) => s!"{writeName n} := {inline s (s.fieldTy u n) e}") ++ " }"
  | e@(.field r name) => match narrowedRead s r name, s.arms e with
    | some (b, _), _ => b
    | none, some (x, arms) =>
      s!"(match {x} with" ++ String.join (arms.map fun a => s!" | {a.pattern} => {inline a.scope want a.body}") ++ ")"
    | none, none =>
      let base := ascribe s r (wrap s r (inline s none r))
      match typeOf s r, name with
      | some (.entry _), "key" => base ++ ".1"
      | some (.entry _), "value" => base ++ ".2"
      | some (.entry _), _ => unrenderable
      | _, _ => s!"{base}.{writeName name}"
  | .call f args =>
    let wants := ((s.params.lookup f).getD []).map some ++ List.replicate args.length none
    f ++ String.join ((args.zip wants).map fun (a, w) => " " ++ argument s w a)
  | e@(.foldl xs init ..) =>
    s!"{wrap s xs (inline s none xs)}.foldl {stepText s e} " ++ ascribe s init (wrap s init (inline s none init))
  | e@(.map xs item body) =>
    s!"{wrap s xs (inline s none xs)}.map {stepText s e (isLoose := want.isNone && readsAsProp (s.itemScope xs item) body)}"
  | e@(.filter xs ..) => s!"{wrap s xs (inline s none xs)}.filter {stepText s e}"
  | e@(.every xs ..) => s!"{wrap s xs (inline s none xs)}.all {stepText s e}"
  | e@(.any xs ..) => s!"{wrap s xs (inline s none xs)}.any {stepText s e}"
  | e@(.sortBy xs ..) => s!"sortBy {argument s none xs} {stepText s e}"
  | .concat a b => s!"{appended s want (a, b) a} ++ {appended s want (a, b) b}"
  | .length xs | .size xs => s!"({receiver s xs (inline s none xs)}.length : Int)"
  | .elementAt xs i => s!"elementAt {argument s none xs} {argument s (some .int) i}"
  | .slice xs a b => s!"slice {argument s none xs} {argument s (some .int) a} {argument s (some .int) b}"
  | .range a b => s!"range {argument s (some .int) a} {argument s (some .int) b}"
  | .equals type _ a b =>
    -- `!`, `&&` and `||` bind looser than `=`, and `=` does not chain.
    let side (e : Ast.Expr) := match e with
      | .bin .. | .and .. | .or .. | .not _ => s!"({inline s (some type) e})"
      | _ => inline s (some type) e
    let left := if anchored a || anchored b then side a else s!"({side a} : {renderTy type})"
    s!"Decidable.decide ({left} = {side b})"
  | .emptyMap _ => "IntMap.empty"
  | .mapGet m k => s!"IntMap.get {argument s none m} {argument s (some .int) k}"
  | .mapSet m k value =>
    let valueTy := match typeOf s m with
      | some (.orderedMap v) => some v
      | _ => none
    s!"IntMap.set {argument s none m} {argument s (some .int) k} {argument s valueTy value}"
  | .mapRemove m k => s!"IntMap.remove {argument s none m} {argument s (some .int) k}"
  | .entries m => inline s none m
  | .coalesce v f =>
    let inner := match typeOf s v with
      | some (.nullable t) => some t
      | _ => none
    let value := receiver s v (inline s none v)
    -- The fallback of a checked value can be a plain number, and then so is the result.
    match inner, typeOf s (.coalesce v f) with
    | some t, some .int => if s.checked t then s!"({value}.map (·.val)).getD {argument s (some .int) f}" else s!"{value}.getD {argument s inner f}"
    | _, _ => s!"{value}.getD {argument s inner f}"
  | .cast b v => match s.decl b with
    | some (.brand _ base none) => inline s (some base) v
    | _ => unrenderable
  | .ok v => ".ok " ++ argument s (match want with | some (.result t _) => some t | _ => none) v
  | .err e => ".error " ++ argument s (match want with | some (.result _ t) => some t | _ => none) e
  | .divide op a b =>
    s!"(if {render s none (.bin .eq b (.int 0))} then .error .divisionByZero else .ok ({render s none (.bin op a b)}))"
  | .update r type _ fs =>
    if fs.isEmpty then r
    else "{ " ++ r ++ " with " ++ ", ".intercalate (fs.map fun (n, e) => s!"{writeName n} := {inline s (s.fieldTy type n) e}") ++ " }"
  | .array items =>
    let element := match want with
      | some (.array t) => some t
      | _ => none
    "[" ++ ", ".intercalate (items.map (inline s element)) ++ "]"
  | .closure g caps => match s.lambdas.find? (·.name == g) with
    | some lam =>
      let inner : Scope := { s with vars := (lam.params.map fun p => (p.name, p.type)).reverse, narrowed := [], inlined := [] }
      s!"fun {" ".intercalate ((lam.params.drop caps.length).map (·.name))} => {inline inner (some lam.result) lam.body}"
    | none => g ++ String.join (caps.map (" " ++ ·))
  | .apply fn args =>
    let wants := match typeOf s fn with
      | some (.function ps _) => ps.map some
      | _ => []
    wrap s fn (inline s none fn) ++
      String.join ((args.zip (wants ++ List.replicate args.length none)).map fun (a, w) => " " ++ argument s w a)
  | .uncons xs => s!"uncons {argument s none xs}"
  | .str v (some _) => "." ++ writeName v
  | .str _ none => unrenderable
  | e => match s.arms e with
    | some (x, arms) =>
      s!"(match {x} with" ++ String.join (arms.map fun a => s!" | {a.pattern} => {inline a.scope want a.body}") ++ ")"
    | none => unrenderable

/-- The step of a fold, `map`, `filter`, `every`, `some` or `sortBy`, as the definition renders it. A fold's and a
`map`'s body is an ascription position; a `sortBy` key is expected as `Int`. -/
partial def step (s : Scope) : Ast.Expr → Option Step
  | .foldl xs init acc item body =>
    let types := [(acc, typeOf s init), (item, (typeOf s xs).bind elementTy)]
    let inner := (s.bind acc (typeOf s init)).bind item ((typeOf s xs).bind elementTy)
    some (match eta? [acc, item] body with
      | some f => .value (argument s none f)
      | none => .lambda types (ascribe inner body (inline inner none body), typeOf s init))
  | .map xs item body =>
    let inner := s.itemScope xs item
    some (match eta? [item] body with
      | some f => .value (argument s none f)
      | none =>
        let type := typeOf inner body
        -- Nothing gives the body a type before Lean reads it, and a number that is to become a `T | null` has no other way to.
        let want := type.filter fun | .nullable _ => true | _ => false
        .lambda [(item, (typeOf s xs).bind elementTy)] (ascribe inner body (inline inner want body), type))
  | .filter xs item body | .every xs item body | .any xs item body => some (itemStep s xs (item, body, .bool))
  | .sortBy xs item key => some (itemStep s xs (item, key, .int))
  | _ => none

/-- A one-binder step over `xs` whose body has a fixed type: its item, its body, and that type, which the body is
rendered at (so a checked `sortBy` key reads its number). -/
partial def itemStep (s : Scope) (xs : Ast.Expr) (callback : String × Ast.Expr × Ast.Ty) : Step :=
  let (item, body, result) := callback
  match eta? [item] body with
  | some f => .value (argument s none f)
  | none => .lambda [(item, (typeOf s xs).bind elementTy)] (inline (s.itemScope xs item) (some result) body, some result)

partial def stepReadsShared (s : Scope) (e : Ast.Expr) : Bool :=
  match e, step s e with
  | .foldl _ _ _ _ body, some (.lambda binders _) | .map _ _ body, some (.lambda binders _) | .filter _ _ body, some (.lambda binders _)
  | .every _ _ body, some (.lambda binders _) | .any _ _ body, some (.lambda binders _) | .sortBy _ _ body, some (.lambda binders _) =>
    readsShared (binders.foldl (fun s (x, type) => s.bind x type) s) body
  | _, _ => false

/-- With `isLoose`, nothing tells Lean the type of the callback's result, and it would take another one. -/
partial def stepText (s : Scope) (e : Ast.Expr) (isLoose : Bool := false) : String :=
  let found := step s e
  -- Lean puts off an inline `match` inside `&&`, `||` or `!`, and a record it does not know the type of yet, and without the
  -- binders' types it takes the numbers after it for `Nat`.
  let typed := if isLoose || stepReadsShared s e || matchesInside s e || comparesInRecord e then found.bind (·.text true) else none
  ((typed <|> found.bind (·.text false))).getD unrenderable

/-- A union value: `.v a1 a2`, its non-tag field values in the variant's declared order. -/
partial def variant (s : Scope) (u : String) (fs : List (String × Ast.Expr)) : String :=
  match s.decl u with
  | some (.union _ tag variants) =>
    match (fs.lookup tag).bind literalTag with
    | some t => match variants.find? (Ast.variantTag tag · == some t) with
      | some fields =>
        if fs.map (·.1) != fields.map (·.name) then unrenderable
        else "." ++ writeName t.ctorName ++ String.join ((fields.filter (·.name != tag)).map fun f =>
          match fs.lookup f.name with
          | some value => " " ++ argument s (some f.type) value
          | none => " " ++ unrenderable)
      | none => unrenderable
    | none => unrenderable
  | _ => unrenderable

partial def statement (s : Scope) (p : Place) (e : Ast.Expr) : String :=
  let line := pad p.indent
  match s.ctor? e with
  | some (c, v) =>
    let h := s.proofName
    s!"{line}if {h} : {proposition s c} then\n{pad (p.indent + 2)}some ⟨{inline s (some .int) v}, {h}⟩\n" ++
      s!"{line}else\n{pad (p.indent + 2)}none"
  | none => match e with
    | .let_ x type v body => match s.unconsArms? e, type with
      | some (xs, arms), _ => s!"{line}match {inline s none xs} with" ++ String.join (arms.map fun a => "\n" ++ armLine p a)
      | none, .function .. => statement ((s.bind x (some type)).inlineAs x (argument s none v)) p body
      | none, _ =>
        s!"{line}let {x} : {renderTy type} := {inline s (some type) v}\n" ++ statement (s.bind x (some type)) p body
    | .ite c t f => s!"{line}if {inline s none c} then\n{statement s p.deeper t}\n" ++ elseBranch s p f
    | .divide op a b =>
      s!"{line}if {render s none (.bin .eq b (.int 0))} then\n{pad (p.indent + 2)}.error .divisionByZero\n" ++
        s!"{line}else\n{pad (p.indent + 2)}.ok ({render s none (.bin op a b)})"
    | .match_ .. | .ifNull .. | .matchResult .. => match s.arms e with
      | some (x, arms) => s!"{line}match {x} with" ++ String.join (arms.map fun a => "\n" ++ armLine p a)
      | none => line ++ unrenderable
    | _ => line ++ inline s p.want e

partial def elseBranch (s : Scope) (p : Place) (e : Ast.Expr) : String :=
  match e, s.ctor? e with
  | .ite c t f, none => s!"{pad p.indent}else if {inline s none c} then\n{statement s p.deeper t}\n" ++ elseBranch s p f
  | _, _ => s!"{pad p.indent}else\n" ++ statement s p.deeper e

partial def armLine (p : Place) (a : Arm) : String :=
  let head := s!"{pad p.indent}| {a.pattern} =>"
  if statementish a.body then head ++ "\n" ++ statement a.scope p.deeper a.body
  else s!"{head} {inline a.scope p.want a.body}"
end

open Semantics (Expr Shape)

mutual
def shapeTerm : Shape → String
  | .scalar => ".scalar"
  | .record fs => s!".record [{shapeFields fs}]"
  | .array s => s!".array {shapeArg s}"
  | .nullable s => s!".nullable {shapeArg s}"
  | .union tag vs => s!".union \"{tag}\" [{shapeVariants vs}]"
def shapeArg : Shape → String
  | .scalar => ".scalar"
  | s => s!"({shapeTerm s})"
def shapeFields : List (String × Shape) → String
  | [] => ""
  | [(n, s)] => s!"(\"{n}\", {shapeTerm s})"
  | (n, s) :: rest => s!"(\"{n}\", {shapeTerm s}), " ++ shapeFields rest
def shapeVariants : List (Semantics.Value × List (String × Shape)) → String
  | [] => ""
  | [(v, fs)] => s!"({valueTag v}, [{shapeFields fs}])"
  | (v, fs) :: rest => s!"({valueTag v}, [{shapeFields fs}]), " ++ shapeVariants rest
def valueTag : Semantics.Value → String
  | .str s => s!".str {s.quote}"
  | .bool b => s!".bool {b}"
  | _ => "(no Lean form for this AST node)"
end

mutual
def term : Expr → String
  | .int n => s!".int {intLit n}"
  | .var x => s!".var \"{x}\""
  | .bin op a b => s!".bin {opName op} ({term a}) ({term b})"
  | .ite c t e => s!".ite ({term c}) ({term t}) ({term e})"
  | .let_ x val body => s!".let_ \"{x}\" ({term val}) ({term body})"
  | .record fs => s!".record [{termFields fs}]"
  | .field r name => s!".field ({term r}) \"{name}\""
  | .call f args => s!".call \"{f}\" [{termArgs args}]"
  | .foldl xs init acc item body => s!".foldl ({term xs}) ({term init}) \"{acc}\" \"{item}\" ({term body})"
  -- `nameTexts` writes the name of a constant after `»`.
  | .str s => s!".str {if s.startsWith "»" then (s.drop 1).toString else s.quote}"
  | .null => ".null"
  | .bool b => s!".bool {b}"
  | .and a b => s!".and ({term a}) ({term b})"
  | .or a b => s!".or ({term a}) ({term b})"
  | .not a => s!".not ({term a})"
  | .map xs item body => s!".map ({term xs}) \"{item}\" ({term body})"
  | .filter xs item body => s!".filter ({term xs}) \"{item}\" ({term body})"
  | .concat a b => s!".concat ({term a}) ({term b})"
  | .length xs => s!".length ({term xs})"
  | .elementAt xs i => s!".elementAt ({term xs}) ({term i})"
  | .slice xs s e => s!".slice ({term xs}) ({term s}) ({term e})"
  | .range s e => s!".range ({term s}) ({term e})"
  | .sortBy xs item key => s!".sortBy ({term xs}) \"{item}\" ({term key})"
  | .equals s a b => s!".equals {shapeArg s} ({term a}) ({term b})"
  | .emptyMap => ".emptyMap"
  | .mapGet m k => s!".mapGet ({term m}) ({term k})"
  | .mapSet m k v => s!".mapSet ({term m}) ({term k}) ({term v})"
  | .mapRemove m k => s!".mapRemove ({term m}) ({term k})"
  | .closure f caps => s!".closure \"{f}\" [{", ".intercalate (caps.map fun c => s!"\"{c}\"")}]"
  | .apply fn args => s!".apply ({term fn}) [{termArgs args}]"
  | .every xs item body => s!".every ({term xs}) \"{item}\" ({term body})"
  | .any xs item body => s!".any ({term xs}) \"{item}\" ({term body})"
  | .uncons xs => s!".uncons ({term xs})"
  | .array items => s!".array [{termArgs items}]"
def termFields : List (String × Expr) → String
  | [] => ""
  | [(n, e)] => s!"(\"{n}\", {term e})"
  | (n, e) :: rest => s!"(\"{n}\", {term e}), " ++ termFields rest
def termArgs : List Expr → String
  | [] => ""
  | [a] => term a
  | a :: rest => term a ++ ", " ++ termArgs rest
end

mutual
/-- Every function a body calls or takes as a value, in pre-order, left to right, repeats included. -/
def bodyCalls : Expr → List String
  | .int _ | .var _ | .str _ | .null | .bool _ => []
  | .bin _ a b | .and a b | .or a b => bodyCalls a ++ bodyCalls b
  | .not a => bodyCalls a
  | .ite c t e => bodyCalls c ++ bodyCalls t ++ bodyCalls e
  | .let_ _ val body => bodyCalls val ++ bodyCalls body
  | .record fs => fieldCalls fs
  | .field r _ => bodyCalls r
  | .call f args => f :: argCalls args
  | .foldl xs init _ _ body => bodyCalls xs ++ bodyCalls init ++ bodyCalls body
  | .map a _ b | .filter a _ b | .sortBy a _ b | .every a _ b | .any a _ b | .concat a b | .elementAt a b
  | .range a b | .equals _ a b | .mapGet a b | .mapRemove a b => bodyCalls a ++ bodyCalls b
  | .length a | .uncons a => bodyCalls a
  | .slice a b c | .mapSet a b c => bodyCalls a ++ bodyCalls b ++ bodyCalls c
  | .apply fn args => bodyCalls fn ++ argCalls args
  | .array items => argCalls items
  | .closure f _ => [f]
  | .emptyMap => []
def fieldCalls : List (String × Expr) → List String
  | [] => []
  | (_, e) :: rest => bodyCalls e ++ fieldCalls rest
def argCalls : List Expr → List String
  | [] => []
  | a :: rest => bodyCalls a ++ argCalls rest
end

def callees (body : Expr) : List String :=
  (bodyCalls body).foldl (fun seen f => if seen.contains f then seen else seen ++ [f]) []

private def binders (named : List (String × Ast.Ty)) : String :=
  String.join (named.map fun (n, t) => s!" ({n} : {renderTy t})")

private def quoted (names : List String) : String :=
  String.intercalate ", " (names.map fun n => s!"\"{n}\"")

/-- A constructor as its type declares it. A theorem named `T.encode__v` reads every name inside `T` first, so one that
equals a name the generated text uses is `protected`: it is then reached only as `T.v` or `.v`. -/
private def declaredCtor (types : List Ast.TypeDecl) (n : String) : String :=
  let used := ["encode", "rfl", "Value", "Int", "Bool", "String", "List", "Option", "Except", "IntMap", "Uncons", "NonZero",
    "DivisionByZero"] ++ types.map (·.name)
  if used.contains n then s!"protected {writeName n}" else writeName n

/-- The lemma of the encoding of a type's constructor `c`. -/
private def encodeLemma (type c : String) : String := s!"{type}.{writeName ("encode__" ++ c)}"

/-- The constant that holds a fixed value's text. -/
private def textName (type v : String) : String := s!"{type}.{writeName ("text__" ++ v)}"

/-- `e` with `go` applied to each expression right inside it. -/
private def mapChildren (go : Ast.Expr → Ast.Expr) (e : Ast.Expr) : Ast.Expr :=
  let fields (fs : List (String × Ast.Expr)) := fs.map fun (n, e) => (n, go e)
  match e with
  | .match_ x u tag arms d => .match_ x u tag (arms.map fun (t, body) => (t, go body)) (d.map go)
  | .int _ | .var _ | .bool _ | .str .. | .null | .emptyMap _ | .closure .. => e
  | .field a n => .field (go a) n
  | .not a => .not (go a)
  | .cast b a => .cast b (go a)
  | .ok a => .ok (go a)
  | .err a => .err (go a)
  | .length a => .length (go a)
  | .size a => .size (go a)
  | .entries a => .entries (go a)
  | .uncons a => .uncons (go a)
  | .bin op a b => .bin op (go a) (go b)
  | .and a b => .and (go a) (go b)
  | .or a b => .or (go a) (go b)
  | .coalesce a b => .coalesce (go a) (go b)
  | .divide op a b => .divide op (go a) (go b)
  | .concat a b => .concat (go a) (go b)
  | .elementAt a b => .elementAt (go a) (go b)
  | .range a b => .range (go a) (go b)
  | .equals t s a b => .equals t s (go a) (go b)
  | .mapGet a b => .mapGet (go a) (go b)
  | .mapRemove a b => .mapRemove (go a) (go b)
  | .let_ x t a b => .let_ x t (go a) (go b)
  | .matchResult x a b => .matchResult x (go a) (go b)
  | .map a x b => .map (go a) x (go b)
  | .filter a x b => .filter (go a) x (go b)
  | .sortBy a x b => .sortBy (go a) x (go b)
  | .every a x b => .every (go a) x (go b)
  | .any a x b => .any (go a) x (go b)
  | .ite a b c => .ite (go a) (go b) (go c)
  | .ifNull a b c => .ifNull (go a) (go b) (go c)
  | .slice a b c => .slice (go a) (go b) (go c)
  | .mapSet a b c => .mapSet (go a) (go b) (go c)
  | .foldl a b x y c => .foldl (go a) (go b) x y (go c)
  | .record t fs => .record t (fields fs)
  | .update r t declared fs => .update r t declared (fields fs)
  | .call f args => .call f (args.map go)
  | .array args => .array (args.map go)
  | .apply f args => .apply (go f) (args.map go)

/-- Each fixed value's text as the name of its constant, which `term` writes in place of the string: `»` starts it, which no
tag or fixed value holds (S139). Two types can have a value with one text, and a proof reads from the constant which of
them `eval` returned. The constant is that text to the kernel, so the statement checker compares the same function. -/
private partial def nameTexts : Ast.Expr → Ast.Expr
  | .str v (some c) => .str ("»" ++ textName c v) (some c)
  | .match_ x u none arms d => .match_ x u none (arms.map fun
      | (.str v, body) => (.str ("»" ++ textName u v), nameTexts body)
      | (t, body) => (t, nameTexts body)) (d.map nameTexts)
  | e => mapChildren nameTexts e

/-- The name `on` as it holds the variant `tag`, one of `variants`. -/
private structure Held where
  on : String
  tag : Ast.Tag
  variants : List (Ast.Tag × List Ast.Field)

private def Held.fields (h : Held) : List Ast.Field := (h.variants.lookup h.tag).getD []

/-- The fields a default can read: those of one type in every variant without an arm. -/
private def Held.shared (h : Held) (arms : List (Ast.Tag × Ast.Expr)) : List String :=
  let others := h.variants.filter fun (t, _) => (arms.lookup t).isNone
  (h.fields.filter fun f => others.all fun (_, fs) => fs.any fun g => g.name == f.name && g.type == f.type).map (·.name)

mutual
/-- Whether `e` reads a field of the held name that is not one of `known`. -/
private partial def Held.misreads (h : Held) (known : List String) : Ast.Expr → Bool
  | .field (.var y) f => y == h.on && !known.contains f
  | e@(.match_ y _ (some _) arms d) => if y == h.on then h.misreadsMatch arms d else (children e).any (h.misreads known)
  | e => (children e).any (h.misreads known)

/-- The same for a `match` on the held name: an arm knows its own variant's fields, and the default those it shares. -/
private partial def Held.misreadsMatch (h : Held) (arms : List (Ast.Tag × Ast.Expr)) (d : Option Ast.Expr) : Bool :=
  match arms.lookup h.tag with
  | some body => h.misreads (h.fields.map (·.name)) body
  | none => d.any (h.misreads (h.shared arms))
end

/-- `e` as its definition is rendered. Inside an arm of a `match` on `x`, a second `match` on `x` has one arm that applies.
When another arm reads a field its variant lacks or has with another type, which TypeScript allows once that variant is ruled
out, there is no Lean form for that arm, and the one that applies stands for the whole. `known` holds the variant of each
name. -/
private partial def settle (types : List Ast.TypeDecl) (e : Ast.Expr) (known : List (String × Ast.Tag) := []) : Ast.Expr :=
  let go (e : Ast.Expr) := settle types e known
  let under (names : List String) (e : Ast.Expr) := settle types e (known.filter (!names.contains ·.1))
  match e with
  | .match_ x u (some tag) arms d => match types.find? (·.name == u) with
    | some (.union _ _ variants) =>
      let variants := variants.filterMap fun fields => (Ast.variantTag tag fields).map (·, fields)
      let bodyOf (t : Ast.Tag) := (arms.lookup t).orElse fun _ => d
      match (known.lookup x).bind bodyOf, variants.any fun (t, _) => (Held.mk x t variants).misreadsMatch arms d with
      | some body, true => go body
      | _, _ => .match_ x u (some tag) (variants.filterMap fun (t, _) => (bodyOf t).map fun b => (t, settle types b ((x, t) :: known))) none
    | _ => mapChildren go e
  | .let_ x t v body => .let_ x t (go v) (under [x] body)
  | .map xs x body => .map (go xs) x (under [x] body)
  | .filter xs x body => .filter (go xs) x (under [x] body)
  | .sortBy xs x body => .sortBy (go xs) x (under [x] body)
  | .every xs x body => .every (go xs) x (under [x] body)
  | .any xs x body => .any (go xs) x (under [x] body)
  | .foldl xs init acc x body => .foldl (go xs) (go init) acc x (under [acc, x] body)
  | e => mapChildren go e

private def choiceBlock (types : List Ast.TypeDecl) (name : String) (values : List String) : List String :=
  [s!"inductive {name} where" ++ String.join (values.map fun v => s!"\n  | {declaredCtor types v}") ++ "\n  deriving DecidableEq",
   s!"instance : Encode {name} := ⟨fun" ++ String.join (values.map fun v => s!"\n  | .{writeName v} => .str {v.quote}") ++ "⟩"] ++
  values.flatMap (fun v => [s!"def {textName name v} : String := {v.quote}",
    s!"@[translation_simp] theorem {encodeLemma name v} : Value.str {textName name v} = encode {name}.{writeName v} := rfl"]) ++
  [s!"instance : EncodeNotNull {name} := ⟨fun a => by cases a <;> nofun⟩",
   s!"instance : EqualsEncode {name} .scalar :=\n" ++
     s!"  .ofValues [{", ".intercalate (values.map fun v => "." ++ writeName v)}] fun a => by cases a <;> exact ⟨rfl, rfl⟩"]

private def unionBlock (types : List Ast.TypeDecl) (name tag : String) (variants : List (List Ast.Field)) : List String :=
  let recursive := Ast.recursiveUnion name variants
  -- `self` names the encoder a recursive union's own fields go through: an instance cannot use itself.
  let record (self : String) (fields : List Ast.Field) : String :=
    let entries := fields.map fun f =>
      if f.name == tag then
        match f.type with
        | .literal t => s!"(\"{f.name}\", {tagTerm t})"
        | _ => unrenderable
      else if f.type == .union name then s!"(\"{f.name}\", {self} {writeName f.name})"
      else s!"(\"{f.name}\", encode {writeName f.name})"
    s!".record [{", ".intercalate entries}]"
  let cases := variants.map fun fields =>
    ((Ast.variantTag tag fields).elim unrenderable Ast.Tag.ctorName, fields.filter (·.name != tag), fields)
  let names (args : List Ast.Field) := String.join (args.map (" " ++ writeName ·.name))
  let typed (args : List Ast.Field) := binders (args.map fun f => (writeName f.name, f.type))
  let arms (self : String) :=
    String.join (cases.map fun (c, args, fields) => s!"\n  | .{writeName c}{names args} => {record self fields}")
  let encoder :=
    if recursive then
      let encoder := s!"{name}.{Ast.encoderSuffix}"
      [s!"def {encoder} : {name} → Value" ++ arms encoder, s!"instance : Encode {name} := ⟨{encoder}⟩"]
    else [s!"instance : Encode {name} := ⟨fun" ++ arms "encode" ++ "⟩"]
  [s!"inductive {name} where" ++ String.join (cases.map fun (c, args, _) => s!"\n  | {declaredCtor types c}{typed args}") ++
     "\n  deriving DecidableEq"] ++ encoder ++
  cases.map fun (c, args, fields) =>
    let applied := if args.isEmpty then s!"{name}.{writeName c}" else s!"({name}.{writeName c}{names args})"
    s!"@[translation_simp] theorem {encodeLemma name c}{typed args} :\n    encode {applied} = {record "encode" fields} := rfl"

/-- Every expression in the module: its function bodies and its brand predicates, and everything inside them. -/
private def moduleExprs (m : Ast.Module) : List Ast.Expr :=
  (m.functions.map (·.body) ++ m.types.filterMap fun
    | .brand _ _ (some (_, p)) => some p
    | _ => none).flatMap subterms

private def declTypes : Ast.TypeDecl → List Ast.Ty
  | .record _ fs => fs.map (·.type)
  | .union _ _ vs => vs.flatMap (·.map (·.type))
  | .brand _ base _ => [base]
  | .choice .. => []
  | .generic _ d => declTypes d

private def nullableNames : Ast.Ty → List String
  | .nullable (.record n) | .nullable (.union n) => [n]
  | .nullable t | .array t | .orderedMap t | .entry t => nullableNames t
  | .result v e => nullableNames v ++ nullableNames e
  | _ => []

/-- The records and unions some type in the module holds as `T | null`: a field's, a parameter's, a result's, a
`let`'s, or an `emptyMap`'s value type. -/
private def notNullNames (m : Ast.Module) : List String :=
  let held := m.types.flatMap declTypes ++ m.functions.flatMap (fun f => f.result :: f.params.map (·.type)) ++
    (moduleExprs m).filterMap fun
      | .let_ _ t _ _ | .emptyMap t => some t
      | _ => none
  held.flatMap nullableNames

private def namedIn : Ast.Ty → List String
  | .record n | .union n => [n]
  | .array t | .nullable t | .orderedMap t | .entry t => namedIn t
  | .result v e => namedIn v ++ namedIn e
  | _ => []

/-- The records and unions the type of some `equals` reaches through fields, elements and parts. Each round adds a
declared name or changes nothing, so one round per declaration reaches them all. -/
private def comparedNames (m : Ast.Module) : List String :=
  let start := (moduleExprs m).flatMap fun
    | .equals t .. => namedIn t
    | _ => []
  let step (seen : List String) (_ : Nat) : List String :=
    (seen ++ (m.types.filter (seen.contains ·.name)).flatMap fun d => (declTypes d).flatMap namedIn).eraseDups
  (List.range m.types.length).foldl step start

/-- `EncodeNotNull` and `EqualsEncode` for the record or union `decl` when the module needs them. `lemmas` are
its encode lemmas, which unfold a value of it to its record. -/
private def instances (m : Ast.Module) (decl : Ast.TypeDecl) (lemmas : String) : List String :=
  let name := decl.name
  let ty : Ast.Ty := match decl with
    | .union .. => .union name
    | _ => .record name
  let shape := match Ast.shapeOf m.types ty with
    | .ok s => shapeArg s
    | .error _ => unrenderable
  (if (notNullNames m).contains name then
    [s!"instance : EncodeNotNull {name} := ⟨fun r => by cases r <;> simp [{lemmas}]⟩"] else []) ++
  (if (comparedNames m).contains name then
    [s!"instance : EqualsEncode {name} {shape} :=\n" ++
      s!"  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, {lemmas}]⟩"] else [])

/-- Whether `type` is the record `<fn>__loop<N>` the frontend writes for a loop in `fn`. -/
private def loopOf (fn type : String) : Bool :=
  match type.splitOn (fn ++ "__loop") with
  | ["", n] => !n.isEmpty && n.toList.all Char.isDigit
  | _ => false

private def typeBlock (m : Ast.Module) : Ast.TypeDecl → List String
  | decl@(.record name fields) =>
    let names := fields.map (·.name)
    let encoded (value : String → String) :=
      String.intercalate ", " (names.map fun n => s!"(\"{n}\", encode {value (writeName n)})")
    let lines := fields.map fun f => s!"\n  {writeName f.name} : {renderTy f.type}"
    -- Tagged, a loop record's fold-back would compete with every record whose fields have the same names and types.
    let tag := if m.functions.any (loopOf ·.name name) then "" else "@[translation_simp ←] "
    [s!"structure {name} where" ++ String.join lines ++ "\n  deriving DecidableEq",
     s!"instance : Encode {name} := ⟨fun r => .record [{encoded (s!"r.{·}")}]⟩",
     s!"{tag}theorem {name}.encode__mk{binders (fields.map fun f => (writeName f.name, f.type))} :\n" ++
       s!"    encode ({name}.mk{String.join (names.map (" " ++ writeName ·))}) = .record [{encoded id}] := rfl"] ++
    names.map (fun n =>
      s!"@[translation_simp] theorem {name}.field__{n} (r : {name}) : " ++
        s!"getField (encode r) \"{n}\" = .ok (encode r.{writeName n}) := rfl") ++
    instances m decl s!"{name}.encode__mk"
  | .brand name base (some (param, predicate)) =>
    let scope : Scope := { types := m.types, results := [], vars := [(param, base)] }
    ["abbrev " ++ name ++ " := { " ++ param ++ " : " ++ renderTy base ++ " // " ++ proposition scope predicate ++ " }"]
  | .brand name base none => [s!"abbrev {name} := {renderTy base}"]
  | decl@(.union name tag variants) =>
    let lemmas := variants.map fun fields =>
      (Ast.variantTag tag fields).elim unrenderable fun t => encodeLemma name t.ctorName
    unionBlock (m.imports.flatMap (·.types) ++ m.types) name tag variants ++ instances m decl (", ".intercalate lemmas)
  | .choice name values => choiceBlock (m.imports.flatMap (·.types) ++ m.types) name values
  | .generic .. => [unrenderable]

private def params (f : Ast.Function) : List (String × Ast.Ty) :=
  f.params.map fun p => (p.name, p.type)

private def isFunction : Ast.Ty → Bool
  | .function .. => true
  | _ => false

/-- Every function the module can call, its imports' first, as signatures. -/
private def signatures (m : Ast.Module) : List Ast.Signature :=
  m.imports.flatMap (·.functions) ++
    m.functions.map fun f => { name := f.name, params := f.params, result := f.result, typeParams := f.typeParams }

private def signature? (m : Ast.Module) (g : String) : Option Ast.Signature :=
  (signatures m).find? (·.name == g)

/-- A caller may pass it a lambda that only the caller's table holds. -/
private def higherOrder (g : Ast.Signature) : Bool :=
  g.params.any (isFunction ·.type)

private def importOf? (m : Ast.Module) (g : String) : Option Ast.Import :=
  m.imports.find? (·.functions.any (·.name == g))

private def scopeOf (m : Ast.Module) (f : Ast.Function) : Scope :=
  let types := m.imports.flatMap (·.types) ++ m.types
  { types
    results := (signatures m).map fun g => (g.name, g.result)
    params := (signatures m).map fun g => (g.name, g.params.map (·.type))
    vars := (params f).reverse
    lambdas := (m.functions.filter (·.lifted.isSome)).map fun f => { f with body := settle types f.body } }

/-- `{T : Type}` per type parameter and, with `encode`, the `[Encode T]` a statement over `encode` needs. -/
private def typeBinders (typeParams : List String) (encode : Bool) : String :=
  String.join (typeParams.map fun t => " {" ++ t ++ " : Type}" ++ (if encode then s!" [Encode {t}]" else ""))

private def countdown (f : Ast.Function) : Bool :=
  f.recursion.any (·.kind == .countdown)

private def definition (m : Ast.Module) (f : Ast.Function) : String :=
  let selfCalls := ((subterms f.body).filter fun | .call g _ => g == f.name | _ => false).length
  let termination := match f.recursion with
    | some r => if r.kind == .countdown then s!"\ntermination_by {r.param}.toNat\ndecreasing_by {if selfCalls > 1 then "all_goals " else ""}omega" else ""
    | none => ""
  s!"@[translation_def] def {f.name}{typeBinders f.typeParams false}{binders (params f)} : {renderTy f.result} :=\n" ++
    statement (scopeOf m f) ⟨2, some f.result⟩ (settle (scopeOf m f).types f.body) ++ termination

private def astDecl (f : Ast.Function) : String :=
  s!"def {f.name}__ast : FunDecl where\n  name := \"{f.name}\"\n" ++
    s!"  params := [{quoted (f.params.map (·.name))}]\n  body := {term (nameTexts f.body).erase}"

/-- The module's call table: the last import's table, those of the imports it does not hold, then the module's functions in
source order. A module without functions still has one, so a module importing it can extend it. -/
private def tableDecl (m : Ast.Module) : List String :=
  let own := s!"[{", ".intercalate (m.functions.map (s!"{·.name}__ast"))}]"
  match m.imports.getLast? with
  | none => [s!"/-- Every function of this module. -/\ndef table : Table := {own}"]
  | some i =>
    let joined := (m.imports.filter (·.joined)).map (s!"{·.module}.table ++ ")
    let rest := if joined.isEmpty then own else s!"({String.join joined}{own})"
    [s!"def table : Table := {i.module}.table ++ {rest}"]

/-- A value of one of these types encodes each case differently, so the proof takes the cases one at a time. -/
private def caseSplit : Ast.Ty → Bool
  | .union _ | .nullable _ | .result .. => true
  | _ => false

/-- A loop record's untagged fold-back, one per loop of `f` in loop order, and the value type of each `emptyMap`
in `f`, which `eval`'s `.array []` does not carry. -/
private def hints (m : Ast.Module) (f : Ast.Function) : List String :=
  let loops := m.types.filterMap fun
    | .record n _ => if loopOf f.name n then some s!"← {n}.encode__mk" else none
    | _ => none
  let maps := (subterms f.body).filterMap fun
    | .emptyMap v => some v
    | _ => none
  loops ++ maps.eraseDups.map (s!"Semantics.encode_emptyMap (V := {renderTy ·})")

private partial def tyNames : Ast.Ty → List String
  | .record n | .union n | .brand n | .choice n => [n]
  | .array t | .nullable t | .orderedMap t | .entry t | .uncons t => tyNames t
  | .result v e => tyNames v ++ tyNames e
  | .function ps r => ps.flatMap tyNames ++ tyNames r
  | .app h args => tyNames h ++ args.flatMap tyNames
  | .int | .bool | .text | .library _ | .literal _ | .typeVar _ => []

/-- The imports the module names a type or function of, and the last import, whose table the module's extends. -/
private def usedImports (m : Ast.Module) : List Ast.Import :=
  let named := m.types.flatMap (fun d => (declTypes d).flatMap tyNames) ++
    m.functions.flatMap (fun f => (f.result :: f.params.map (·.type)).flatMap tyNames) ++
    (moduleExprs m).flatMap fun
      | .call g _ | .closure g _ => [g]
      | .record t _ | .update _ t _ _ | .cast t _ | .match_ _ t _ _ _ => [t]
      | .let_ _ t _ _ | .emptyMap t | .equals t .. => tyNames t
      | .str _ (some t) => [t]
      | _ => []
  let last := m.imports.getLast?.map (·.module)
  m.imports.filter fun i =>
    last == some i.module || i.types.any (named.contains ·.name) || i.functions.any (named.contains ·.name)

private def endsAsAnother (imports : List Ast.Import) (i : Ast.Import) : Bool :=
  let ending (each : Ast.Import) := (each.module.splitOn ".").getLast?
  imports.any fun other => other.module != i.module && ending other == ending i

/-- The last part of the import's name, or all of it where two imports end the same. -/
private def extendsName (imports : List Ast.Import) (i : Ast.Import) : String :=
  let parts := i.module.splitOn "."
  s!"table__extends__{if endsAsAnother imports i then "_".intercalate parts else parts.getLastD i.module}"

/-- `X.table.Extends table` for every import `X`, called or not: the last import's by `Table.extends_append`, a joined one's
by looking up each of its functions, any other's through the last import's own lemma for `X`. Every module states them all,
so that lemma exists whatever the last import calls. Where two imports end the same, that lemma can have the short name in
the last import and the whole name here, so `X` is looked up too. -/
private def extendsLemmas (m : Ast.Module) : List String :=
  let nameOf := extendsName m.imports
  match m.imports.getLast? with
  | some last =>
    s!"theorem {nameOf last} : {last.module}.table.Extends table := Table.extends_append _ _" ::
      (m.imports.filter (·.module != last.module)).map fun i =>
        s!"theorem {nameOf i} : {i.module}.table.Extends table :=\n" ++
          if i.joined || endsAsAnother m.imports i then "  Table.extends_of rfl" else
          s!"  fun f d h => {nameOf last} f d ({last.module}.{nameOf i} f d h)"
  | none => []

private def applyTo (g : String) (args : List String) : String :=
  if args.isEmpty then g else s!"({g}{String.join (args.map (" " ++ ·))})"

/-- `n`, or `n__<i>` for the first `i` that `taken` does not hold. -/
private def fresh (taken : List String) (n : String) : String :=
  if !taken.contains n then n
  else (((List.range (taken.length + 1)).map fun i => s!"{n}__{i}").find? (!taken.contains ·)).getD n

/-- The names a statement adds, by what they are for: none is a parameter's, and no two are the same. -/
private def addedNames (ps : List Ast.Param) : List (String × String) :=
  let fns := (ps.filter (isFunction ·.type)).map (·.name)
  let wanted := [("t", "t"), ("ht", "ht")] ++ fns.map (fun n => (s!"value {n}", s!"{n}v")) ++ fns.map fun n => (s!"hypothesis {n}", s!"h{n}")
  wanted.foldl (fun found (purpose, n) => found ++ [(purpose, fresh (ps.map (·.name) ++ found.map (·.2)) n)]) []

private def addedName (ps : List Ast.Param) (purpose : String) : String := ((addedNames ps).lookup purpose).getD purpose
private def valueName (ps : List Ast.Param) (p : Ast.Param) : String := addedName ps s!"value {p.name}"
private def hypName (ps : List Ast.Param) (p : Ast.Param) : String := addedName ps s!"hypothesis {p.name}"

/-- A statement's arguments (`encode p`, or the value `pv` for a function-typed `p`) and the definition applied to
the parameters. -/
private def callOf (name : String) (ps : List Ast.Param) : String × String :=
  (", ".intercalate (ps.map fun p => if isFunction p.type then valueName ps p else s!"encode {p.name}"),
   applyTo name (ps.map (·.name)))

/-- The arguments of a `__limit` statement in the form `simp` gives a caller's goal: a checked value by its number, a
boolean by its value. -/
private def limitArgs (types : List Ast.TypeDecl) (ps : List Ast.Param) : String :=
  let isChecked : Ast.Ty → Bool
    | .library "NonZero" => true
    | .brand b => match types.find? (·.name == b) with
      | some (.brand _ _ (some _)) => true
      | _ => false
    | _ => false
  ", ".intercalate (ps.map fun p =>
    if isFunction p.type then valueName ps p
    else if isChecked p.type then s!"encode {p.name}.val"
    else if p.type == .bool then s!".bool {p.name}"
    else s!"encode {p.name}")

private def importedLemma (m : Ast.Module) (i : Ast.Import) (g : Ast.Signature) : String :=
  let (_, applied) := callOf g.name g.params
  let args := limitArgs (m.imports.flatMap (·.types) ++ m.types) g.params
  let typed := typeBinders g.typeParams true ++ binders (g.params.map fun p => (p.name, p.type))
  s!"theorem {g.name}__imported{typed} :\n" ++
    s!"    limit table \"{g.name}\" [{args}] = .ok (encode {applied}) :=\n" ++
    s!"  limit_extend {extendsName m.imports i} {applyTo s!"{i.module}.{g.name}__limit" (g.params.map (·.name))}"

/-- Each imported function the module calls, restated at the module's table, in import order. One with a
function-typed parameter is used through its `__within` instead, and one returning a function gets none. -/
private def importedLemmas (m : Ast.Module) : List String :=
  let called := m.functions.flatMap (bodyCalls ·.body.erase)
  let lemmas := m.imports.flatMap fun i =>
    (i.functions.filter fun g => called.contains g.name && !higherOrder g && !isFunction g.result).map (importedLemma m i)
  match lemmas with
  | first :: rest =>
    ("/-- Each imported function this module calls, carried into this module's table without re-proof. -/\n" ++ first) :: rest
  | [] => []

/-- The lemmas the proof of `self` rewrites a use of `g` with. -/
private def lemmaFor (m : Ast.Module) (self g : String) : List String :=
  match signature? m g with
  | some sig =>
    if g == self || higherOrder sig then []
    else if isFunction sig.result then [s!"{g}__returns", s!"{g}__applies"]
    else if (importOf? m g).isSome then [s!"{g}__imported"]
    else [s!"{g}__limit"]
  | none => [s!"{g}__limit"]

/-- `f`'s AST, its definition unless it is well-founded (then `rw` unfolds it once per case), the lemmas of each
function it uses in order of first use, and the hints. -/
private def lemmaList (m : Ast.Module) (f : Ast.Function) : List String :=
  [s!"{f.name}__ast"] ++ (if countdown f then [] else [f.name]) ++ (callees f.body.erase).flatMap (lemmaFor m f.name) ++
    hints m f

/-- A fold's, `map`'s, `filter`'s, `sortBy`'s, `every`'s or `some`'s array (and a fold's `init`), and its callback's
binders and body. -/
private def combinatorParts : Ast.Expr → Option (List Ast.Expr × List String × Ast.Expr)
  | .foldl xs init acc item body => some ([xs, init], [acc, item], body)
  | .map xs item body | .filter xs item body | .sortBy xs item body | .every xs item body | .any xs item body =>
    some ([xs], [item], body)
  | _ => none

private def combinator (e : Ast.Expr) : Bool := (combinatorParts e).isSome

/-- Whether `e` reads one of `names` from outside `e`: a `let` or a callback inside it can give the name another value. -/
private partial def mentions (names : List String) (e : Ast.Expr) : Bool :=
  let outside (binders : List String) := names.filter (!binders.contains ·)
  match combinatorParts e, e with
  | some (args, binders, body), _ => args.any (mentions names) || mentions (outside binders) body
  | none, .let_ x _ v body => mentions names v || mentions (outside [x]) body
  | none, _ =>
    (children e).any (mentions names) || match e with
      | .var x | .update x .. | .match_ x .. | .matchResult x .. => names.contains x
      | .closure _ caps => caps.any names.contains
      | _ => false

/-- For each call of a function with a function-typed parameter: its `__within` at this module's table, given the
Lean function each function-typed argument renders as. `absent` are the names a null check found to be null, which no
pattern binds, with the text of their values. -/
private def callHints (m : Ast.Module) (f : Ast.Function) (absent : List (String × String)) : List String :=
  let scope := scopeOf m f
  let given (a : Ast.Expr) (text : String) : String :=
    match absent.filter fun (x, _) => mentions [x] a with
    | [] => text
    | read => "(" ++ String.join (read.map fun (x, value) => s!"let {x} := {value}; ") ++ text ++ ")"
  let hint (g : String) (args : List Ast.Expr) : Option String := do
    let sig ← signature? m g
    guard (higherOrder sig)
    let extended := match importOf? m g with
      | some i => extendsName m.imports i
      | none => "(fun _ _ h => h)"
    let fns := (sig.params.zip args).filterMap fun (p, a) => if isFunction p.type then some (given a (argument scope none a)) else none
    pure (s!"{g}__within table {extended}" ++ String.join (sig.params.map fun _ => " _") ++ String.join (fns.map (" " ++ ·)))
  ((subterms f.body).filterMap fun
    | .call g args => hint g args
    | _ => none).eraseDups

/-- A combinator outside any callback, and the scope its step renders in. -/
private structure Site where
  scope : Scope
  expr : Ast.Expr

/-- Every combinator of `e` outside any callback. `none` when a proof hint could not name one's step: it sits in a
match arm, its callback holds another combinator, or its callback reads a name in `bound` (one the body binds, or a
parameter the proof's case split or induction replaces). -/
private partial def sites (s : Scope) (bound : List String) (e : Ast.Expr) : Option (List Site) := do
  match combinatorParts e, s.unconsArms? e, e with
  | some (args, binders, body), _, _ =>
    guard (!(subterms body).any combinator && !mentions (bound.filter (!binders.contains ·)) body)
    pure ((← args.mapM (sites s bound)).flatten ++ [⟨s, e⟩])
  | none, some _, _ | none, none, .match_ .. | none, none, .ifNull .. | none, none, .matchResult .. =>
    guard (!(subterms e).any combinator)
    pure []
  | none, none, .let_ x type v body =>
    -- A function value renders inline, so its name hides nothing unless its value reads a hidden name.
    let (inner, hides) := match type with
      | .function .. => ((s.bind x (some type)).inlineAs x (argument s none v), mentions bound v)
      | _ => (s.bind x (some type), true)
    pure ((← sites s bound v) ++ (← sites inner (if hides then x :: bound else bound) body))
  | none, none, _ => pure (← (children e).mapM (sites s bound)).flatten

/-- The combinators of an evaluated body outside any callback, as terms, in the order `rw` reaches them: each after
the combinators in its own arguments, left to right. -/
private partial def rewriteOrder : Expr → List String
  | e@(.foldl xs init ..) => rewriteOrder xs ++ rewriteOrder init ++ [term e]
  | e@(.map xs ..) | e@(.filter xs ..) | e@(.sortBy xs ..) | e@(.every xs ..) | e@(.any xs ..) =>
    rewriteOrder xs ++ [term e]
  | .int _ | .var _ | .str _ | .null | .bool _ | .emptyMap | .closure .. => []
  | .not a | .length a | .uncons a | .field a _ => rewriteOrder a
  | .bin _ a b | .and a b | .or a b | .concat a b | .elementAt a b | .range a b | .equals _ a b | .mapGet a b
  | .mapRemove a b | .let_ _ a b => rewriteOrder a ++ rewriteOrder b
  | .ite a b c | .slice a b c | .mapSet a b c => rewriteOrder a ++ rewriteOrder b ++ rewriteOrder c
  | .record fs => fs.flatMap (rewriteOrder ·.2)
  | .call _ args | .array args => args.flatMap rewriteOrder
  | .apply fn args => rewriteOrder fn ++ args.flatMap rewriteOrder

/-- The position of a combinator's lemma in the order `translation_hint` tries them. -/
private def lemmaRank : Ast.Expr → Nat
  | .foldl .. => 0 | .map .. => 1 | .filter .. => 2 | .sortBy .. => 3 | .every .. => 4 | _ => 5

/-- Whether a hint for a combinator of rank `hinted` also fits the step type of the earlier-tried lemma of rank
`other` (any one-binder step fits `map`'s, and a boolean one `filter`'s and `every`'s), so that lemma would rewrite a later combinator of rank
`other` over the same element type with the wrong step. -/
private def shadows (other hinted : Nat) : Bool :=
  [(1, 2), (1, 3), (1, 4), (1, 5), (2, 4), (2, 5), (4, 5)].contains (other, hinted)

private def Site.element (st : Site) : Option Ast.Ty :=
  match combinatorParts st.expr with
  | some (xs :: _, _, _) => (typeOf st.scope xs).bind elementTy
  | _ => none

private def Site.sameElement (st o : Site) : Bool :=
  match st.element, o.element with
  | some a, some b => a == b
  | _, _ => true

/-- Whether some hint could be taken by a lemma tried before its own. -/
private def ambiguous : List Site → Bool
  | [] => false
  | st :: rest => rest.any (fun o => shadows (lemmaRank o.expr) (lemmaRank st.expr) && st.sameElement o) || ambiguous rest

/-- Whether `e` branches on whether a value it holds is null, `let v = …; if (v === null)`, or on a union's tag. A `??`
needs no split, so it gets no hint. -/
private def branches (e : Ast.Expr) : Bool :=
  (subterms e).any fun
    | .ifNull .. | .match_ .. => true
    | _ => false

/-- What a body evaluates to past its `let`s, a final variable read as the value its `let` binds: the goal the proof
reaches once `simp` has substituted them, as in a loop's `let total = fold(…); total`. -/
private partial def finalValue (bindings : List (String × Ast.Expr)) : Ast.Expr → Ast.Expr
  | .let_ x _ v body => finalValue ((x, v) :: bindings) body
  | .var x => (bindings.lookup x).getD (.var x)
  | e => e

/-- The `steps` hints of `f`'s proof: one Lean step per combinator outside any callback, in the order `rw` reaches
them, when a callback branches on a value it computes and its combinator is not the whole result. Only the whole
result's lemma is applied with its step known; any other leaves the step for `rfl` to infer before the branch is
split. Empty when a step cannot be named in the theorem (`replaced` are the parameters the proof's case split or
induction replaces) or a hint could reach the wrong combinator: the proof is then the one without hints. -/
private def stepHints (m : Ast.Module) (f : Ast.Function) (replaced : List String) : List String :=
  let found := ((sites (scopeOf m f) replaced f.body).getD []).map fun st => (term st.expr.erase, st)
  match (rewriteOrder f.body.erase).eraseDups.mapM (found.lookup ·) with
  | some (ordered@(_ :: _)) =>
    let splits := ordered.any fun st => (combinatorParts st.expr).any (branches ·.2.2) || stepReadsShared st.scope (settle st.scope.types st.expr)
    let whole := ordered.length == 1 && ordered.any (term ·.expr.erase == term (finalValue [] f.body).erase)
    if !splits || whole || ambiguous ordered then []
    else (ordered.mapM fun st => (step st.scope (settle st.scope.types st.expr)).bind (·.text true)).getD []
  | _ => []

/-- Names for the arguments of a function value: `x`, or `x1 … xn`, none of them in `taken`. -/
private def boundNames (taken : List String) (count : Nat) : List String :=
  if count == 1 then [fresh taken "x"] else (List.range count).map fun i => fresh taken s!"x{i + 1}"

private def forallOf (names : List String) (types : List Ast.Ty) : String :=
  match names, types with
  | [n], [t] => s!"∀ {n} : {renderTy t},"
  | _, _ => "∀" ++ String.join ((names.zip types).map fun (n, t) => s!" ({n} : {renderTy t})") ++ ","

/-- How the proof of `f` starts: the induction of a recursion, the case splits, and the parameters either replaces. -/
private structure ProofStart where
  induction : String
  splits : String
  replaced : List String

private def proofStart (m : Ast.Module) (f : Ast.Function) : ProofStart :=
  let scope := scopeOf m f
  let names := f.params.map (·.name)
  -- A recursive union is inducted on, or passed whole. A callee's theorem takes a parameter passed whole as it is, and a
  -- split would put a constructor in its place.
  let splitting (p : Ast.Param) : Bool :=
    let recursiveUnion := match p.type with
      | .union u => scope.recursive u
      | _ => false
    let passedWhole := (subterms f.body).any fun
      | .call g args => g != f.name && args.any fun
        | .var x => x == p.name
        | _ => false
      | _ => false
    -- A split nothing reads only repeats the whole proof, which can take it over Lean's limit.
    let isUsed := (subterms f.body).any fun
      | .var x | .match_ x .. | .update x .. => x == p.name
      | _ => false
    caseSplit p.type && isUsed && !recursiveUnion && !passedWhole && f.recursion.all (·.param != p.name)
  -- A case of `fun_induction` has taken apart what the definition matches on, and the name is gone there.
  let split (n : String) : String := if countdown f then s!"(try cases {n}) <;> " else s!"cases {n} <;> "
  let splits := String.join ((f.params.filter splitting).map (split ·.name))
  let selfCalls : List (List Ast.Expr) := (subterms f.body).filterMap fun
    | .call g args => if g == f.name then some args else none
    | _ => none
  let passes (p : String) : Option Ast.Expr → Bool
    | some (.var y) => y == p
    | _ => false
  let keeps (i : Nat) (p : String) : Bool := selfCalls.all fun args => passes p args[i]?
  let moved := ((f.params.zip (List.range f.params.length)).filter fun (p, i) =>
    f.recursion.all (·.param != p.name) && !keeps i p.name).map fun (p, _) => p.name
  let induction := match f.recursion with
    | some r => match r.kind with
      -- It unfolds the definition once per case, and leaves out the parameters every self call passes on.
      | .countdown => s!"fun_induction {f.name}{String.join (names.map (" " ++ ·))} <;> (try simp +zetaDelta only at *) <;>\n    "
      | _ => s!"induction {r.param}" ++ (if moved.isEmpty then "" else s!" generalizing {" ".intercalate moved}") ++ " <;> "
    | none => ""
  let replaced := (f.params.filter splitting).map (·.name) ++ (if f.recursion.isSome then names else [])
  { induction, splits, replaced }

/-- A null check outside any callback: the name it tests, the value a `const` gave that name (none for a parameter), and
the body as it is on each side of the check. -/
private structure NullCheck where
  name : String
  value : Option Ast.Expr
  absent : Ast.Expr
  present : Ast.Expr

private def NullCheck.within (c : NullCheck) (rebuild : Ast.Expr → Ast.Expr) : NullCheck :=
  { c with absent := rebuild c.absent, present := rebuild c.present }

/-- What the names in scope are: the parameters, the values the body's `const`s name in terms of them, and the names whose
value the theorem cannot write down. -/
private structure Known where
  params : List String
  values : List (String × Ast.Expr) := []
  bound : List String := []

private def Known.name (k : Known) (x : String) (v : Ast.Expr) : Known :=
  -- The two sides of an `uncons` are the cases of its list, so its check is passed over.
  let nameable := !(v matches .uncons _) && !mentions k.bound v && (subterms v).all (!combinator ·)
  { k with values := if nameable then (x, v) :: k.values else k.values, bound := x :: k.bound }

/-- The first null check of a body whose value the theorem can name. -/
private partial def firstNullCheck (k : Known) : Ast.Expr → Option NullCheck
  | .ifNull (.var x) a p => match k.values.lookup x with
    | some v => some ⟨x, some v, a, p⟩
    | none => if k.params.contains x && !k.bound.contains x then some ⟨x, none, a, p⟩ else none
  | .let_ x t v body => (firstNullCheck (k.name x v) body).map (·.within (.let_ x t v ·))
  | .ite c t e =>
    (firstNullCheck k e).map (·.within (.ite c t ·)) <|> (firstNullCheck k t).map (·.within (.ite c · e))
  | _ => none

/-- Whether a call's theorem has to see a checked value as the `T` inside: one stated with a function value names what the
function closes over, and a generic one would take the `T | null` itself for its `T`. -/
private def needsNullChecks (m : Ast.Module) (e : Ast.Expr) : Bool :=
  (subterms e).any fun
    | .call g _ => (signature? m g).any fun sig => higherOrder sig || sig.params.any fun p => (p.type matches .typeVar _)
    | _ => false

/-- The proof of a body: one `translation_call`, or one for each side of its null checks where a call needs them. -/
private partial def proofOf (m : Ast.Module) (f : Ast.Function) (replaced : List String) (indent : Nat)
    (absent : List (String × String) := []) : String :=
  let params := (f.params.map (·.name)).filter (!replaced.contains ·)
  let check := if f.recursion.isSome || !needsNullChecks m f.body then none else firstNullCheck { params } f.body
  match check with
  | some c =>
    let value := c.value.map (inline (scopeOf m f) none)
    let subject := (value.map (s!"h__{c.name} : " ++ ·)).getD c.name
    let null := (c.name, value.getD s!"(none : {((f.params.find? (·.name == c.name)).map (renderTy ·.type)).getD "_"})")
    let side (pattern : String) (body : Ast.Expr) (absent : List (String × String)) : String :=
      s!"\n{pad indent}| {pattern} =>\n{pad (indent + 2)}" ++
        proofOf m { f with body } (c.name :: replaced) (indent + 2) absent
    s!"cases {subject} with" ++ side "none" c.absent (null :: absent) ++ side s!"some {c.name}" c.present absent
  | none =>
    -- `calls` and `steps` are two forms of `translation_call`; a proof takes one of them.
    let callLine := match callHints m f absent, stepHints m f replaced with
      | [], [] => ""
      | [], hs => s!"\n{pad (indent + (if countdown f then 4 else 2))}steps [{", ".intercalate hs}]"
      | hs, _ => s!"\n{pad (indent + 2)}calls [{", ".intercalate hs}]"
    s!"translation_call {f.name}__ast [{", ".intercalate (lemmaList m f)}]{callLine}"

/-- `f__limit`, the call under `limit table` proven by the fixed tactic, and `f__correct`, the statement the checker
reads, from it. A structural recursion inducts on its parameter first, generalizing every other parameter a self
call changes; a countdown inducts with the definition's own induction principle. -/
private def proven (m : Ast.Module) (f : Ast.Function) : List String :=
  let scope := scopeOf m f
  let (args, applied) := callOf f.name f.params
  let names := f.params.map (·.name)
  let { induction, splits, replaced } := proofStart m f
  let doc := if countdown f then "/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/\n" else ""
  let typed := typeBinders f.typeParams true ++ binders (params f)
  let limit := doc ++ s!"theorem {f.name}__limit{typed} :\n" ++
    s!"    limit table \"{f.name}\" [{limitArgs scope.types f.params}] = .ok (encode {applied}) := by\n" ++
    s!"  {induction}{splits}{proofOf m f replaced 2}"
  let correct := s!"theorem {f.name}__correct{typed} :\n" ++
    s!"    Returns table \"{f.name}\" [{args}] (encode {applied}) :=\n" ++
    s!"  limit_ok.mp {applyTo s!"{f.name}__limit" names}"
  [limit, correct]

/-- A function with function-typed parameters. `f__within` holds at every table extending the module's, since the
function value a caller passes may be a lambda only the caller's table holds; `f__limit` and `f__correct` restate it
at the module's own table. Each function-typed `p` is stated by its value `pv`, the Lean function `p` it stands
for, and the hypothesis `hp` that `pv` applies as `p`. -/
private def within (m : Ast.Module) (f : Ast.Function) : List String :=
  let (args, applied) := callOf f.name f.params
  let limited := limitArgs (scopeOf m f).types f.params
  let fns := f.params.filter (isFunction ·.type)
  let value := valueName f.params
  let hypothesis := hypName f.params
  let (t, ht) := (addedName f.params "t", addedName f.params "ht")
  let start := proofStart m f
  let values := f.params.map fun p => if isFunction p.type then value p else p.name
  let valueBinders := String.join (f.params.map fun p =>
    if isFunction p.type then s!" ({value p} : Value)" else s!" ({p.name} : {renderTy p.type})")
  let fnBinders := " ".intercalate (fns.map fun p => s!"({p.name} : {renderTy p.type})")
  let bound (p : Ast.Param) : List String × List Ast.Ty := match p.type with
    | .function ps _ => (boundNames (f.params.map (·.name)) ps.length, ps)
    | _ => ([], [])
  let hyp (holds : String → String → String) (p : Ast.Param) : String :=
    let (bs, ps) := bound p
    let applied := s!"{value p} [{", ".intercalate (bs.map (s!"encode {·}"))}]"
    s!"({hypothesis p} : {forallOf bs ps} {holds applied (applyTo p.name bs)})"
  let atTable (t : String) : String :=
    " ".intercalate (fns.map (hyp fun value call => s!"applyValue (limit {t}) {value} = .ok (encode {call})"))
  -- The statement checker binds the parts of one parameter together, before the next parameter.
  let checkedBinders := String.join (f.params.map fun p =>
    if isFunction p.type then
      s!" ({value p} : Value) ({p.name} : {renderTy p.type})\n    {hyp (fun value call => s!"Applies table {value} (encode {call})") p}"
    else s!" ({p.name} : {renderTy p.type})")
  let lifts := fns.map fun p =>
    let bs := " ".intercalate (bound p).1
    s!"fun {bs} => limit_apply.mpr ({hypothesis p} {bs})"
  let liftArgs := match lifts.reverse with
    | last :: earlier => earlier.reverse.map (s!"({·})") ++ [last]
    | [] => []
  let typed := typeBinders f.typeParams true ++ valueBinders
  let fnNames := fns.map (·.name)
  ["/-- Exported with a function-typed parameter: stated over every table extending this module's, because the\n" ++
     "function value a caller passes may be a lambda that exists only in the caller's table. -/\n" ++
     s!"theorem {f.name}__within ({t} : Table) ({ht} : table.Extends {t}){typed}\n" ++
     s!"    {fnBinders} {atTable t} :\n" ++
     s!"    limit {t} \"{f.name}\" [{limited}] = .ok (encode {applied}) := by\n" ++
     (if f.recursion.isSome then
       s!"  {start.induction}{start.splits}(\n    apply limit_call {f.name}__ast ({ht} _ _ rfl) rfl\n" ++
         s!"    translation_equiv [{", ".intercalate (lemmaList m f)}])"
     else
       s!"  apply limit_call {f.name}__ast ({ht} _ _ rfl) rfl\n" ++
         s!"  translation_equiv [{", ".intercalate (lemmaList m f)}]"),
   s!"theorem {f.name}__limit{typed} {fnBinders}\n" ++
     s!"    {atTable "table"} :\n" ++
     s!"    limit table \"{f.name}\" [{limited}] = .ok (encode {applied}) :=\n" ++
     s!"  {f.name}__within table (fun _ _ h => h) {" ".intercalate (values ++ fnNames ++ fns.map hypothesis)}",
   s!"theorem {f.name}__correct{typeBinders f.typeParams true}{checkedBinders} :\n" ++
     s!"    Returns table \"{f.name}\" [{args}] (encode {applied}) :=\n" ++
     s!"  limit_ok.mp ({f.name}__limit {" ".intercalate (values ++ fnNames ++ liftArgs)})"]

/-- A function that returns a function value: the value it returns applies as the definition does. `f__returns`
and `f__applies` name that value with `resultOf`, so a caller's proof rewrites with them. -/
private def returning (m : Ast.Module) (f : Ast.Function) : List String :=
  match f.result with
  | .function ps _ =>
    let (args, _) := callOf f.name f.params
    let names := f.params.map (·.name)
    let lifted (g : String) : Bool := m.functions.any fun l => l.name == g && l.lifted.isSome
    let closed := (subterms f.body).filterMap fun
      | .closure g _ => some g
      | _ => none
    let direct := (subterms f.body).filterMap fun
      | .call g _ => some g
      | _ => none
    let own : List String := match f.body with
      | .closure g caps => match m.functions.find? (fun (l : Ast.Function) => l.name == g && l.lifted.isSome) with
        | some lam => (lam.params.drop caps.length).map fun (p : Ast.Param) => p.name
        | none => []
      | _ => []
    let bs := if own.length == ps.length then own.map (fresh names) else boundNames names ps.length
    let quantified := forallOf bs ps
    let encoded := ", ".intercalate (bs.map (s!"encode {·}"))
    let result := applyTo f.name (names ++ bs)
    let typed := typeBinders f.typeParams true ++ binders (params f)
    let limitOf := s!"{f.name}__limit" ++ String.join (names.map (" " ++ ·))
    -- Evaluating the body builds the closure without running it.
    let evaluated := [s!"{f.name}__ast"] ++
      ((callees f.body.erase).filter fun g => direct.contains g || !closed.contains g).flatMap (lemmaFor m f.name) ++ hints m f
    let unfolded := ["translation_simp", f.name] ++ closed.eraseDups.flatMap fun g =>
      if lifted g then [g, s!"{g}__limit"] else lemmaFor m f.name g
    let call := s!"\"{f.name}\" [{limitArgs (scopeOf m f).types f.params}]"
    let bsText := " ".intercalate bs
    [s!"theorem {f.name}__limit{typed} :\n" ++
       s!"    ∃ v, limit table {call} = .ok v ∧\n" ++
       s!"      {quantified} applyValue (limit table) v [{encoded}] = .ok (encode {result}) := by\n" ++
       "  apply Exists.intro\n  constructor\n" ++
       s!"  · translation_call {f.name}__ast [{", ".intercalate evaluated}]\n" ++
       s!"  · intro {bsText}\n" ++
       s!"    simp [{", ".intercalate unfolded}]",
     s!"theorem {f.name}__correct{typed} :\n" ++
       s!"    ∃ v, Returns table \"{f.name}\" [{args}] v ∧\n" ++
       s!"      {quantified} Applies table v [{encoded}] (encode {result}) := by\n" ++
       s!"  obtain ⟨v, hv, hap⟩ := {limitOf}\n" ++
       s!"  exact ⟨v, limit_ok.mp hv, fun {bsText} => limit_apply.mp (hap {bsText})⟩",
     s!"theorem {f.name}__returns{typed} :\n" ++
       s!"    limit table {call} = .ok (resultOf table {call}) := by\n" ++
       s!"  obtain ⟨v, hv, _⟩ := {limitOf}\n" ++
       "  rw [resultOf_eq hv]; exact hv",
     s!"theorem {f.name}__applies{typed}{binders (bs.zip ps)} :\n" ++
       s!"    applyValue (limit table) (resultOf table {call}) [{encoded}] = .ok (encode {result}) := by\n" ++
       s!"  obtain ⟨v, hv, hap⟩ := {limitOf}\n" ++
       s!"  rw [resultOf_eq hv]; exact hap {bsText}"]
  | _ => []

private def equivalence (m : Ast.Module) (f : Ast.Function) : List String :=
  if f.params.any (isFunction ·.type) then within m f
  else if isFunction f.result then returning m f
  else proven m f

/-- `Golden.Purchase` becomes `Golden/Purchase`. The CLI's `modulePath` (packages/cli/src/lake.ts) follows the same rule. -/
def modulePath (moduleName : String) : String := moduleName.replace "." "/"

/-- What a generated file imports and opens after its header line. -/
private structure Header where
  imports : List String
  opens : List String

private def file (moduleName : String) (h : Header) (decls : List String) : String :=
  let header := s!"-- Generated from {modulePath moduleName}.ast.json by `lake exe translate`. Do not edit."
  let blocks := [header ++ String.join (h.imports.map ("\nimport " ++ ·)), s!"namespace {moduleName}",
    "\n".intercalate (h.opens.map ("open " ++ ·))] ++ decls
  String.intercalate "\n\n" (blocks ++ [s!"end {moduleName}"]) ++ "\n"

def renderDefs (m : Ast.Module) (moduleName : String) : String :=
  let used := (usedImports m).map (·.module)
  file moduleName ⟨"Semantics" :: used, "Semantics" :: used⟩
    (m.types.flatMap (typeBlock m) ++ m.functions.map (definition m) ++ m.functions.map astDecl ++ tableDecl m)

def renderEquiv (m : Ast.Module) (moduleName : String) : String :=
  let used := (usedImports m).map (·.module)
  file moduleName ⟨moduleName :: used.map (· ++ ".Equiv"), "Semantics" :: used⟩
    (extendsLemmas m ++ importedLemmas m ++ m.functions.flatMap (equivalence m))

/-- One function's generated text, for hashing on its own: its definition with its `__ast`, and the statement of its
`__correct` theorem without the proof. -/
structure FunctionText where
  name : String
  definition : String
  statement : String

/-- Fails instead of returning a function without a statement: a hash of nothing would match any theorem. -/
def functionTexts (m : Ast.Module) : Except String (List FunctionText) :=
  m.functions.mapM fun f => do
    let some correct := (equivalence m f).find? (·.startsWith s!"theorem {f.name}__correct")
      | throw s!"{f.name} has no theorem {f.name}__correct"
    let statement :: _ :: _ := correct.splitOn " :=" | throw s!"{f.name}__correct has no proof"
    return { name := f.name, definition := s!"{definition m f}\n\n{astDecl f}", statement }

end Translate
