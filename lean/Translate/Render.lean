import Ast.Json

/-! Renders the definitions file and the equivalence file for one theorem module, as
`docs/render-rules.md` specifies. Every function here is pure: the output
depends only on the decoded AST and the module name. -/

namespace Translate

open Semantics (BinOp)

/-- Rendered for a node that no well-typed AST contains. `for` is a keyword, so the text never parses and the
generated module fails to build instead of stating something else. -/
def unrenderable : String := "(no Lean form for this AST node)"

/-- A type whose Lean form is an application or a product, so it needs parentheses as an argument. -/
private def compound : Ast.Ty → Bool
  | .array _ | .nullable _ | .result .. | .orderedMap _ | .entry _ => true
  | _ => false

def renderTy : Ast.Ty → String
  | .int => "Int"
  | .bool => "Bool"
  | .record name | .union name | .brand name | .library name => name
  | .array t => "List " ++ (if compound t then s!"({renderTy t})" else renderTy t)
  | .nullable t => "Option " ++ (if compound t then s!"({renderTy t})" else renderTy t)
  | .result v e =>
    "Except " ++ (if compound e then s!"({renderTy e})" else renderTy e) ++ " " ++
      (if compound v then s!"({renderTy v})" else renderTy v)
  | .orderedMap v => "IntMap " ++ (if compound v then s!"({renderTy v})" else renderTy v)
  | .entry v => "Int × " ++ (if compound v then s!"({renderTy v})" else renderTy v)
  | .literal _ => unrenderable

/-- What a fold, `map`, `filter` or `sortBy` binds its item to: an array's element, or an ordered map's entry. -/
private def elementTy : Ast.Ty → Option Ast.Ty
  | .array t => some t
  | .orderedMap v => some (.entry v)
  | _ => none

private def symbol : BinOp → String
  | .add => "+" | .sub => "-" | .mul => "*" | .div => "/" | .mod => "%"
  | .lt => "<" | .le => "≤" | .gt => ">" | .ge => "≥" | .eq => "=" | .ne => "≠"

private def opName : BinOp → String
  | .add => ".add" | .sub => ".sub" | .mul => ".mul" | .div => ".div" | .mod => ".mod"
  | .lt => ".lt" | .le => ".le" | .gt => ".gt" | .ge => ".ge" | .eq => ".eq" | .ne => ".ne"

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

/-- A new binding of `x` hides the fields an enclosing arm bound on an `x` from further out. -/
private def Scope.bind (s : Scope) (x : String) (type : Option Ast.Ty) : Scope :=
  let s := { s with narrowed := s.narrowed.filter (·.1.1 != x) }
  match type with
  | some t => { s with vars := (x, t) :: s.vars }
  | none => s

private def Scope.decl (s : Scope) (name : String) : Option Ast.TypeDecl :=
  s.types.find? (·.name == name)

private def Scope.isUnion (s : Scope) (name : String) : Bool :=
  match s.decl name with
  | some (.union ..) => true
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

private def Scope.binderFor (s : Scope) (x f : String) : String :=
  if s.taken f then s!"{x}__{f}" else f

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
  | .str s => s!".str \"{s}\""
  | .bool b => s!".bool {b}"

private def literalTag : Ast.Expr → Option Ast.Tag
  | .str s => some (.str s)
  | .bool b => some (.bool b)
  | _ => none

private def narrowedRead (s : Scope) (r : Ast.Expr) (name : String) : Option (String × Ast.Ty) :=
  match r with
  | .var x => s.narrowed.lookup (x, name)
  | _ => none

/-- Whether `e` reads field `f` of the variable `x` it starts with, not counting a read of an `x` bound inside `e`. -/
private partial def reads (x f : String) : Ast.Expr → Bool
  | .field (.var y) g => y == x && g == f
  | .field r _ | .not r | .cast _ r | .ok r | .err r | .length r | .size r | .entries r => reads x f r
  | .bin _ a b | .and a b | .or a b | .coalesce a b | .divide _ a b | .concat a b | .elementAt a b | .range a b
  | .equals _ _ a b | .mapGet a b | .mapRemove a b => reads x f a || reads x f b
  | .ite c t e | .slice c t e | .mapSet c t e => reads x f c || reads x f t || reads x f e
  | .map xs item body | .filter xs item body | .sortBy xs item body => reads x f xs || (item != x && reads x f body)
  | .let_ y _ v body => reads x f v || (y != x && reads x f body)
  | .record _ fs => fs.any (reads x f ·.2)
  | .call _ args => args.any (reads x f)
  | .foldl xs init acc item body => reads x f xs || reads x f init || (acc != x && item != x && reads x f body)
  | .match_ y _ _ arms d => y != x && (arms.any (reads x f ·.2) || d.any (reads x f))
  | .ifNull v t e =>
    reads x f v || reads x f t || ((match v with | .var y => y != x | _ => true) && reads x f e)
  | .matchResult y o e => y != x && (reads x f o || reads x f e)
  | .int _ | .var _ | .bool _ | .str _ | .null | .emptyMap _ => false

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
  let binders := c.fields.map fun f => (f, if reads x f.name c.body then some (s.binderFor x f.name) else none)
  { pattern := c.ctor ++ String.join (binders.map fun (_, b) => " " ++ b.getD "_")
    scope := binders.foldl (fun sc (f, b) => match b with
      | some n => sc.narrow x (f.name, n, f.type)
      | none => sc) s
    body := c.body }

/-- The subject and arms of a `match`, `ifNull` or `matchResult`, in the order Lean needs them: a union's arms in
its declared order, each with its own arm or the default. `none` for anything else. -/
private def Scope.arms (s : Scope) : Ast.Expr → Option (String × List Arm)
  | .match_ x u _ arms d => match s.decl u with
    | some (.union _ tag variants) => some (x, variants.filterMap fun fields => do
        let t ← Ast.variantTag tag fields
        let body ← (arms.lookup t).orElse fun _ => d
        pure (s.arm x ⟨"." ++ t.ctorName, fields.filter (·.name != tag), body⟩))
    | _ => none
  | .ifNull (.var x) t e =>
    let inner := match s.vars.lookup x with
      | some (.nullable a) => some a
      | _ => none
    some (x, [⟨"none", s, t⟩, ⟨s!"some {x}", s.bind x inner, e⟩])
  | .matchResult x o e => match s.vars.lookup x with
    | some (.result v err) => some (x, [s.arm x ⟨".ok", [⟨"value", v⟩], o⟩, s.arm x ⟨".error", [⟨"error", err⟩], e⟩])
    | _ => none
  | _ => none

/-- The type of an expression, from the AST's declared types. `none` for `null`, `ok`, `err`, a tag string, and an
AST that does not type-check. -/
partial def typeOf (s : Scope) : Ast.Expr → Option Ast.Ty
  | .int _ | .bin .add .. | .bin .sub .. | .bin .mul .. | .bin .div .. | .bin .mod .. | .length _ | .size _ => some .int
  | .bool _ | .bin .. | .and .. | .or .. | .not _ | .equals .. => some .bool
  | .var x => s.vars.lookup x
  | .ite _ t .null => (typeOf s t).map nullOf
  | .ite _ .null e => (typeOf s e).map nullOf
  | .ite _ t e => match typeOf s t, typeOf s e with
    | some (.nullable a), _ | _, some (.nullable a) => some (.nullable a)
    | some a, _ | none, some a => some a
    | none, none => none
  | .let_ x type _ body => typeOf (s.bind x (some type)) body
  | .record type _ => some (if s.isUnion type then .union type else .record type)
  | .field r name => match narrowedRead s r name with
    | some (_, t) => some t
    | none => match typeOf s r, name with
      | some (.record t), _ => s.fieldTy t name
      | some (.entry _), "key" => some .int
      | some (.entry v), "value" => some v
      | _, _ => none
  | .call f _ => s.results.lookup f
  | .foldl _ init _ _ _ => typeOf s init
  | .coalesce v _ => match typeOf s v with
    | some (.nullable t) => some t
    | _ => none
  | .cast b _ => some (s.castTy b)
  | .divide .. => some (.result .int (.library "DivisionByZero"))
  | e@(.match_ ..) | e@(.ifNull ..) | e@(.matchResult ..) => match s.arms e with
    | some (_, a :: _) => typeOf a.scope a.body
    | _ => none
  | .str _ | .null | .ok _ | .err _ => none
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
  | .var _ | .field .. | .call .. | .bool _ | .and .. | .or .. | .not _ => true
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
  | .mapSet .. | .mapRemove .. => s!"({text})"
  | .record u (_ :: _ :: _) => if s.isUnion u then s!"({text})" else text
  | .cast _ v | .entries v => wrap s v text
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
  | .ite .. => (s.ctor? e).isNone
  | _ => false

private def Scope.conversion (s : Scope) (want : Option Ast.Ty) (e : Ast.Expr) : Conversion :=
  if s.branching e then .keep
  else match want, typeOf s e with
    | some .int, some t => if s.checked t then .val else .keep
    | some (.nullable _), some (.nullable _) => .keep
    | some (.nullable inner), some _ => .promote inner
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

partial def dividend (s : Scope) (e : Ast.Expr) : String :=
  if (typeOf s e).any s.checked then inline s (some .int) e else receiver s e (inline s none e)

partial def logical (s : Scope) (e : Ast.Expr) : String :=
  match e with
  | .not _ => inline s none e
  | _ => wrap s e (inline s none e)

partial def render (s : Scope) (want : Option Ast.Ty) : Ast.Expr → String
  | .int n => intLit n
  | .bool b => toString b
  | .null => "none"
  | .var x => x
  | .bin .div a b => s!"{dividend s a}.tdiv {operand s b}"
  | .bin .mod a b => s!"{dividend s a}.tmod {operand s b}"
  | .bin op a b =>
    let left := if leansLeft op a then inline s (some .int) a else operand s a
    -- A comparison passes no type to its operands, so one unanchored side would default to `Nat`.
    let unanchored := isComparison op && !anchored b && !(typeOf s a).any s.checked
    s!"{if unanchored then ascribe s a left else left} {symbol op} {operand s b}"
  | .and a b => s!"{logical s a} && {logical s b}"
  | .or a b => s!"{logical s a} || {logical s b}"
  | .not a => "!" ++ wrap s a (inline s none a)
  | e@(.ite c t f) => match s.ctor? e with
    | some (c, p) => s!"(if {s.proofName} : {inline s none c} then some ⟨{inline s (some .int) p}, {s.proofName}⟩ else none)"
    | none => s!"(if {inline s none c} then {inline s want t} else {inline s want f})"
  | .let_ x type v body =>
    s!"(let {x} : {renderTy type} := {inline s (some type) v}; {inline (s.bind x (some type)) want body})"
  | .record u fs =>
    if s.isUnion u then variant s u fs
    else "{ " ++ ", ".intercalate (fs.map fun (n, e) => s!"{n} := {inline s (s.fieldTy u n) e}") ++ " }"
  | .field r name => match narrowedRead s r name with
    | some (b, _) => b
    | none =>
      let base := ascribe s r (wrap s r (inline s none r))
      match typeOf s r, name with
      | some (.entry _), "key" => base ++ ".1"
      | some (.entry _), "value" => base ++ ".2"
      | some (.entry _), _ => unrenderable
      | _, _ => s!"{base}.{name}"
  | .call f args =>
    let wants := ((s.params.lookup f).getD []).map some ++ List.replicate args.length none
    f ++ String.join ((args.zip wants).map fun (a, w) => " " ++ argument s w a)
  | .foldl xs init acc item body =>
    let inner := (s.bind acc (typeOf s init)).bind item ((typeOf s xs).bind elementTy)
    s!"{wrap s xs (inline s none xs)}.foldl (fun {acc} {item} => {ascribe inner body (inline inner none body)}) " ++
      ascribe s init (wrap s init (inline s none init))
  | .map xs item body =>
    let inner := s.itemScope xs item
    s!"{wrap s xs (inline s none xs)}.map (fun {item} => {ascribe inner body (inline inner none body)})"
  | .filter xs item body =>
    s!"{wrap s xs (inline s none xs)}.filter (fun {item} => {inline (s.itemScope xs item) none body})"
  | .sortBy xs item key =>
    s!"sortBy {argument s none xs} (fun {item} => {inline (s.itemScope xs item) (some .int) key})"
  | .concat a b => s!"{argument s none a} ++ {argument s none b}"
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
    s!"{receiver s v (inline s none v)}.getD {argument s inner f}"
  | .cast b v => match s.decl b with
    | some (.brand _ base none) => inline s (some base) v
    | _ => unrenderable
  | .ok v => ".ok " ++ argument s (match want with | some (.result t _) => some t | _ => none) v
  | .err e => ".error " ++ argument s (match want with | some (.result _ t) => some t | _ => none) e
  | .divide op a b =>
    s!"(if {render s none (.bin .eq b (.int 0))} then .error .divisionByZero else .ok ({render s none (.bin op a b)}))"
  | .str _ => unrenderable
  | e => match s.arms e with
    | some (x, arms) =>
      s!"(match {x} with" ++ String.join (arms.map fun a => s!" | {a.pattern} => {inline a.scope want a.body}") ++ ")"
    | none => unrenderable

/-- A union value: `.v a1 a2`, its non-tag field values in the variant's declared order. -/
partial def variant (s : Scope) (u : String) (fs : List (String × Ast.Expr)) : String :=
  match s.decl u with
  | some (.union _ tag variants) =>
    match (fs.lookup tag).bind literalTag with
    | some t => match variants.find? (Ast.variantTag tag · == some t) with
      | some fields =>
        if fs.map (·.1) != fields.map (·.name) then unrenderable
        else "." ++ t.ctorName ++ String.join ((fields.filter (·.name != tag)).map fun f =>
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
    s!"{line}if {h} : {inline s none c} then\n{pad (p.indent + 2)}some ⟨{inline s (some .int) v}, {h}⟩\n" ++
      s!"{line}else\n{pad (p.indent + 2)}none"
  | none => match e with
    | .let_ x type v body =>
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
  | .str s => s!".str \"{s}\""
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
  | .str s => s!".str \"{s}\""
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
/-- Every call in pre-order, left to right, repeats included. -/
def calls : Expr → List String
  | .int _ | .var _ | .str _ | .null | .bool _ => []
  | .bin _ a b | .and a b | .or a b => calls a ++ calls b
  | .not a => calls a
  | .ite c t e => calls c ++ calls t ++ calls e
  | .let_ _ val body => calls val ++ calls body
  | .record fs => fieldCalls fs
  | .field r _ => calls r
  | .call f args => f :: argCalls args
  | .foldl xs init _ _ body => calls xs ++ calls init ++ calls body
  | .map a _ b | .filter a _ b | .sortBy a _ b | .concat a b | .elementAt a b | .range a b
  | .equals _ a b | .mapGet a b | .mapRemove a b => calls a ++ calls b
  | .length a => calls a
  | .slice a b c | .mapSet a b c => calls a ++ calls b ++ calls c
  | .emptyMap => []
def fieldCalls : List (String × Expr) → List String
  | [] => []
  | (_, e) :: rest => calls e ++ fieldCalls rest
def argCalls : List Expr → List String
  | [] => []
  | a :: rest => calls a ++ argCalls rest
end

def callees (body : Expr) : List String :=
  (calls body).foldl (fun seen f => if seen.contains f then seen else seen ++ [f]) []

private def binders (named : List (String × Ast.Ty)) : String :=
  String.join (named.map fun (n, t) => s!" ({n} : {renderTy t})")

private def quoted (names : List String) : String :=
  String.intercalate ", " (names.map fun n => s!"\"{n}\"")

private def unionBlock (name tag : String) (variants : List (List Ast.Field)) : List String :=
  let cases := variants.map fun fields =>
    let entries := fields.map fun f =>
      if f.name == tag then
        match f.type with
        | .literal t => s!"(\"{f.name}\", {tagTerm t})"
        | _ => unrenderable
      else s!"(\"{f.name}\", encode {f.name})"
    ((Ast.variantTag tag fields).elim unrenderable Ast.Tag.ctorName, fields.filter (·.name != tag), s!".record [{", ".intercalate entries}]")
  let names (args : List Ast.Field) := String.join (args.map (" " ++ ·.name))
  let typed (args : List Ast.Field) := binders (args.map fun f => (f.name, f.type))
  [s!"inductive {name} where" ++ String.join (cases.map fun (c, args, _) => s!"\n  | {c}{typed args}") ++
     "\n  deriving DecidableEq",
   s!"instance : Encode {name} := ⟨fun" ++ String.join (cases.map fun (c, args, r) => s!"\n  | .{c}{names args} => {r}") ++ "⟩"] ++
  cases.map fun (c, args, r) =>
    let applied := if args.isEmpty then s!"{name}.{c}" else s!"({name}.{c}{names args})"
    s!"@[translation_simp] theorem {name}.encode__{c}{typed args} :\n    encode {applied} = {r} := rfl"

private def children : Ast.Expr → List Ast.Expr
  | .int _ | .var _ | .bool _ | .str _ | .null | .emptyMap _ => []
  | .field a _ | .not a | .cast _ a | .ok a | .err a | .length a | .size a | .entries a => [a]
  | .bin _ a b | .and a b | .or a b | .coalesce a b | .divide _ a b | .concat a b | .elementAt a b | .range a b
  | .equals _ _ a b | .mapGet a b | .mapRemove a b | .let_ _ _ a b | .matchResult _ a b | .map a _ b | .filter a _ b
  | .sortBy a _ b => [a, b]
  | .ite a b c | .ifNull a b c | .slice a b c | .mapSet a b c | .foldl a b _ _ c => [a, b, c]
  | .record _ fs => fs.map (·.2)
  | .call _ args => args
  | .match_ _ _ _ arms d => arms.map (·.2) ++ d.toList

private partial def subterms (e : Ast.Expr) : List Ast.Expr :=
  e :: (children e).flatMap subterms

/-- Every expression in the module: its function bodies and its brand predicates, and everything inside them. -/
private def moduleExprs (m : Ast.Module) : List Ast.Expr :=
  (m.functions.map (·.body) ++ m.types.filterMap fun
    | .brand _ _ (some (_, p)) => some p
    | _ => none).flatMap subterms

private def declTypes : Ast.TypeDecl → List Ast.Ty
  | .record _ fs => fs.map (·.type)
  | .union _ _ vs => vs.flatMap (·.map (·.type))
  | .brand _ base _ => [base]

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
      String.intercalate ", " (names.map fun n => s!"(\"{n}\", encode {value n})")
    let lines := fields.map fun f => s!"\n  {f.name} : {renderTy f.type}"
    -- Tagged, a loop record's fold-back would compete with every record whose fields have the same names and types.
    let tag := if m.functions.any (loopOf ·.name name) then "" else "@[translation_simp ←] "
    [s!"structure {name} where" ++ String.join lines ++ "\n  deriving DecidableEq",
     s!"instance : Encode {name} := ⟨fun r => .record [{encoded (s!"r.{·}")}]⟩",
     s!"{tag}theorem {name}.encode__mk{binders (fields.map fun f => (f.name, f.type))} :\n" ++
       s!"    encode ({name}.mk{String.join (names.map (" " ++ ·))}) = .record [{encoded id}] := rfl"] ++
    names.map (fun n =>
      s!"@[translation_simp] theorem {name}.field__{n} (r : {name}) : " ++
        s!"getField (encode r) \"{n}\" = .ok (encode r.{n}) := rfl") ++
    instances m decl s!"{name}.encode__mk"
  | .brand name base (some (param, predicate)) =>
    let scope : Scope := { types := m.types, results := [], vars := [(param, base)] }
    ["abbrev " ++ name ++ " := { " ++ param ++ " : " ++ renderTy base ++ " // " ++ inline scope none predicate ++ " }"]
  | .brand name base none => [s!"abbrev {name} := {renderTy base}"]
  | decl@(.union name tag variants) =>
    let lemmas := variants.map fun fields =>
      s!"{name}.encode__{(Ast.variantTag tag fields).elim unrenderable Ast.Tag.ctorName}"
    unionBlock name tag variants ++ instances m decl (", ".intercalate lemmas)

private def params (f : Ast.Function) : List (String × Ast.Ty) :=
  f.params.map fun p => (p.name, p.type)

private def definition (m : Ast.Module) (f : Ast.Function) : String :=
  let scope : Scope := {
    types := m.types
    results := m.functions.map fun g => (g.name, g.result)
    params := m.functions.map fun g => (g.name, g.params.map (·.type))
    vars := (params f).reverse }
  s!"@[translation_def] def {f.name}{binders (params f)} : {renderTy f.result} :=\n" ++
    statement scope ⟨2, some f.result⟩ f.body

private def astAndTable (prev : String) (f : Ast.Function) : List String :=
  [s!"def {f.name}__ast : FunDecl where\n  name := \"{f.name}\"\n" ++
     s!"  params := [{quoted (f.params.map (·.name))}]\n  body := {term f.body.erase}",
   s!"def table__{f.name} : Calls := extend {prev} {f.name}__ast"]

private def tables (functions : List Ast.Function) : List String :=
  let prevs := "noCalls" :: functions.map (s!"table__{·.name}")
  (prevs.zip functions).flatMap fun (prev, f) => astAndTable prev f

/-- The functions a call from `f` to `g` passes on its way down the call tables: those defined after
`g` and before `f`. The proof needs each one's skip lemma. -/
private def passed (functions : List Ast.Function) (f : Ast.Function) : List String :=
  let names := functions.map (·.name)
  let index (n : String) := names.idxOf n
  let gs := callees f.body.erase
  -- Source order: h is passed when some callee comes before it and f comes after it.
  names.filter fun h => index h < index f.name && gs.any (index · < index h)

/-- `table__h` answers every name other than `h` the way the table before it does. -/
private def skipLemma (prev : String) (h : String) : String :=
  s!"theorem table__{h}__skip (fn : String) (args : List Value) (other : (fn == \"{h}\") = false) :\n" ++
    s!"    table__{h} fn args = {prev} fn args := by\n" ++
    s!"  simp [table__{h}, extend, {h}__ast, other]"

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

private def equivalence (m : Ast.Module) (f : Ast.Function) : String :=
  let names := f.params.map (·.name)
  let args := String.intercalate ", " (names.map (s!"encode {·}"))
  let applied := if names.isEmpty then f.name else s!"({f.name}{String.join (names.map (" " ++ ·))})"
  let lemmas := [s!"table__{f.name}", s!"{f.name}__ast", f.name] ++ (callees f.body.erase).map (s!"{·}__correct") ++
    (passed m.functions f).map (s!"table__{·}__skip") ++ hints m f
  let splits := String.join ((f.params.filter (caseSplit ·.type)).map (s!"cases {·.name} <;> "))
  s!"theorem {f.name}__correct{binders (params f)} :\n" ++
    s!"    table__{f.name} \"{f.name}\" [{args}] = .ok (encode {applied}) := by\n" ++
    s!"  {splits}translation_equiv [{String.intercalate ", " lemmas}]"

/-- Each function's theorem, followed by its skip lemma when a later call passes it. -/
private def equivalences (m : Ast.Module) : List String :=
  let functions := m.functions
  let needed := functions.flatMap (passed functions)
  let prevs := "noCalls" :: functions.map (s!"table__{·.name}")
  (prevs.zip functions).flatMap fun (prev, f) =>
    [equivalence m f] ++ (if needed.contains f.name then [skipLemma prev f.name] else [])

/-- `Golden.Purchase` becomes `Golden/Purchase`. The CLI's `modulePath` (packages/cli/src/lake.ts) follows the same rule. -/
def modulePath (moduleName : String) : String := moduleName.replace "." "/"

private def file (moduleName : String) (imported : String) (decls : List String) : String :=
  let header := s!"-- Generated from {modulePath moduleName}.ast.json by `lake exe translate`. Do not edit."
  let blocks := [s!"{header}\nimport {imported}", s!"namespace {moduleName}", "open Semantics"] ++ decls
  String.intercalate "\n\n" (blocks ++ [s!"end {moduleName}"]) ++ "\n"

def renderDefs (m : Ast.Module) (moduleName : String) : String :=
  file moduleName "Semantics"
    (m.types.flatMap (typeBlock m) ++ m.functions.map (definition m) ++ tables m.functions)

def renderEquiv (m : Ast.Module) (moduleName : String) : String :=
  file moduleName moduleName (equivalences m)

end Translate
