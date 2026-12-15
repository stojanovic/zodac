import Ast.Json

/-! Renders the definitions file and the equivalence file for one theorem module, as
`roadmap/zodac-1a-trust-chain.render-rules.md` specifies. Every function here is pure: the output
depends only on the decoded AST and the module name. -/

namespace Translate

open Semantics (BinOp)

def renderTy : Ast.Ty → String
  | .int => "Int"
  | .record name => name
  | .array t => "List " ++ (match t with
    | .array _ => s!"({renderTy t})"
    | _ => renderTy t)

private def symbol : BinOp → String
  | .add => "+" | .sub => "-" | .mul => "*"
  | .lt => "<" | .le => "≤" | .gt => ">" | .ge => "≥" | .eq => "=" | .ne => "≠"

private def opName : BinOp → String
  | .add => ".add" | .sub => ".sub" | .mul => ".mul"
  | .lt => ".lt" | .le => ".le" | .gt => ".gt" | .ge => ".ge" | .eq => ".eq" | .ne => ".ne"

private def intLit (n : Int) : String :=
  if n < 0 then s!"(-{n.natAbs})" else toString n

/-- Wraps an operand in parentheses unless it is bare (a non-negative literal, variable, field or
record) or already carries its own (a negative literal, an inline `if` or `let`). -/
private def wrap (e : Ast.Expr) (text : String) : String :=
  match e with
  | .bin .. | .call .. | .foldl .. => s!"({text})"
  | _ => text

/-- What the renderer knows while it walks a body: the module's record types, each function's result
type, and the type of every name in scope. -/
structure Scope where
  types : List Ast.TypeDecl
  results : List (String × Ast.Ty)
  vars : List (String × Ast.Ty)

private def Scope.bind (s : Scope) (x : String) : Option Ast.Ty → Scope
  | some t => { s with vars := (x, t) :: s.vars }
  | none => s

private def element : Option Ast.Ty → Option Ast.Ty
  | some (.array t) => some t
  | _ => none

/-- The type of an expression, from the AST's declared types. `none` only for an AST that does not type-check. -/
def typeOf (s : Scope) : Ast.Expr → Option Ast.Ty
  | .int _ => some .int
  | .var x => s.vars.lookup x
  | .bin .add .. | .bin .sub .. | .bin .mul .. => some .int
  | .bin .. => none
  | .ite _ t _ => typeOf s t
  | .let_ x type _ body => typeOf (s.bind x (some type)) body
  | .record type _ => some (.record type)
  | .field r name => match typeOf s r with
    | some (.record t) => (s.types.find? (·.name == t)).bind fun d => (d.fields.find? (·.name == name)).map (·.type)
    | _ => none
  | .call f _ => s.results.lookup f
  | .foldl _ init _ _ _ => typeOf s init

/-- Whether Lean infers the expression's type without an expected type: a variable, a field read or a
call fixes it, and arithmetic, an `if` or a `let` inherits it from any part that does. A literal or a
record literal alone does not: a numeral defaults to `Nat` and `{ ... }` needs a structure name. -/
def anchored : Ast.Expr → Bool
  | .int _ | .record .. => false
  | .var _ | .field .. | .call .. => true
  | .bin _ a b => anchored a || anchored b
  | .ite _ t e => anchored t || anchored e
  | .let_ _ _ _ body => anchored body
  | .foldl _ init _ _ _ => anchored init

/-- Ascribes an expression in a position that gives Lean no expected type, unless it is anchored.
Ascribed text carries its own parentheses. -/
private def ascribe (s : Scope) (e : Ast.Expr) (text : String) : String :=
  if anchored e then text
  else match typeOf s e with
    | some t => s!"({text} : {renderTy t})"
    | none => text

private def isComparison : BinOp → Bool
  | .add | .sub | .mul => false
  | _ => true

mutual
def inline (s : Scope) : Ast.Expr → String
  | .int n => intLit n
  | .var x => x
  | .bin op a b =>
    -- A comparison passes no type to its operands, so one unanchored side would default to `Nat`.
    let left := wrap a (inline s a)
    let left := if isComparison op && !anchored b then ascribe s a left else left
    s!"{left} {symbol op} {wrap b (inline s b)}"
  | .ite c t e => s!"(if {inline s c} then {inline s t} else {inline s e})"
  | .let_ x type val body => s!"(let {x} : {renderTy type} := {inline s val}; {inline (s.bind x (some type)) body})"
  | .record _ fs => "{ " ++ inlineFields s fs ++ " }"
  | .field r name => s!"{ascribe s r (wrap r (inline s r))}.{name}"
  | .call f args => f ++ inlineArgs s args
  | .foldl xs init acc item body =>
    let inner := (s.bind acc (typeOf s init)).bind item (element (typeOf s xs))
    s!"{wrap xs (inline s xs)}.foldl (fun {acc} {item} => {ascribe inner body (inline inner body)}) " ++
      ascribe s init (wrap init (inline s init))
def inlineFields (s : Scope) : List (String × Ast.Expr) → String
  | [] => ""
  | [(n, e)] => s!"{n} := {inline s e}"
  | (n, e) :: rest => s!"{n} := {inline s e}, " ++ inlineFields s rest
def inlineArgs (s : Scope) : List Ast.Expr → String
  | [] => ""
  | a :: rest => s!" {wrap a (inline s a)}" ++ inlineArgs s rest
end

private def pad (indent : Nat) : String := "".pushn ' ' indent

mutual
def statement (s : Scope) (indent : Nat) : Ast.Expr → String
  | .let_ x type val body =>
    s!"{pad indent}let {x} : {renderTy type} := {inline s val}\n" ++ statement (s.bind x (some type)) indent body
  | .ite c t e => s!"{pad indent}if {inline s c} then\n{statement s (indent + 2) t}\n" ++ elseBranch s indent e
  | e => pad indent ++ inline s e
def elseBranch (s : Scope) (indent : Nat) : Ast.Expr → String
  | .ite c t e => s!"{pad indent}else if {inline s c} then\n{statement s (indent + 2) t}\n" ++ elseBranch s indent e
  | e => s!"{pad indent}else\n" ++ statement s (indent + 2) e
end

open Semantics (Expr)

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
  | .int _ | .var _ => []
  | .bin _ a b => calls a ++ calls b
  | .ite c t e => calls c ++ calls t ++ calls e
  | .let_ _ val body => calls val ++ calls body
  | .record fs => fieldCalls fs
  | .field r _ => calls r
  | .call f args => f :: argCalls args
  | .foldl xs init _ _ body => calls xs ++ calls init ++ calls body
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

private def typeBlock (t : Ast.TypeDecl) : List String :=
  let names := t.fields.map (·.name)
  let encoded (value : String → String) :=
    String.intercalate ", " (names.map fun n => s!"(\"{n}\", encode {value n})")
  let lines := t.fields.map fun f => s!"\n  {f.name} : {renderTy f.type}"
  [s!"structure {t.name} where" ++ String.join lines,
   s!"instance : Encode {t.name} := ⟨fun r => .record [{encoded (s!"r.{·}")}]⟩",
   s!"@[translation_simp ←] theorem {t.name}.encode_mk{binders (t.fields.map fun f => (f.name, f.type))} :\n" ++
     s!"    encode ({t.name}.mk{String.join (names.map (" " ++ ·))}) = .record [{encoded id}] := rfl"] ++
  names.map fun n =>
    s!"@[translation_simp] theorem {t.name}.field_{n} (r : {t.name}) : " ++
      s!"getField (encode r) \"{n}\" = .ok (encode r.{n}) := rfl"

private def params (f : Ast.Function) : List (String × Ast.Ty) :=
  f.params.map fun p => (p.name, p.type)

private def definition (m : Ast.Module) (f : Ast.Function) : String :=
  let scope : Scope := { types := m.types, results := m.functions.map fun g => (g.name, g.result), vars := (params f).reverse }
  s!"@[translation_def] def {f.name}{binders (params f)} : {renderTy f.result} :=\n" ++ statement scope 2 f.body

private def astAndTable (prev : String) (f : Ast.Function) : List String :=
  [s!"def {f.name}_ast : FunDecl where\n  name := \"{f.name}\"\n" ++
     s!"  params := [{quoted (f.params.map (·.name))}]\n  body := {term f.body.erase}",
   s!"def table_{f.name} : Calls := extend {prev} {f.name}_ast"]

private def tables (functions : List Ast.Function) : List String :=
  let prevs := "noCalls" :: functions.map (s!"table_{·.name}")
  (prevs.zip functions).flatMap fun (prev, f) => astAndTable prev f

/-- The functions a call from `f` to `g` passes on its way down the call tables: those defined after
`g` and before `f`. The proof needs each one's skip lemma. -/
private def passed (functions : List Ast.Function) (f : Ast.Function) : List String :=
  let names := functions.map (·.name)
  let index (n : String) := names.idxOf n
  let gs := callees f.body.erase
  -- Source order: h is passed when some callee comes before it and f comes after it.
  names.filter fun h => index h < index f.name && gs.any (index · < index h)

/-- `table_h` answers every name other than `h` the way the table before it does. -/
private def skipLemma (prev : String) (h : String) : String :=
  s!"theorem table_{h}_skip (fn : String) (args : List Value) (other : (fn == \"{h}\") = false) :\n" ++
    s!"    table_{h} fn args = {prev} fn args := by\n" ++
    s!"  simp [table_{h}, extend, {h}_ast, other]"

private def equivalence (functions : List Ast.Function) (f : Ast.Function) : String :=
  let names := f.params.map (·.name)
  let args := String.intercalate ", " (names.map (s!"encode {·}"))
  let applied := if names.isEmpty then f.name else s!"({f.name}{String.join (names.map (" " ++ ·))})"
  let lemmas := [s!"table_{f.name}", s!"{f.name}_ast", f.name] ++ (callees f.body.erase).map (s!"{·}_correct") ++
    (passed functions f).map (s!"table_{·}_skip")
  s!"theorem {f.name}_correct{binders (params f)} :\n" ++
    s!"    table_{f.name} \"{f.name}\" [{args}] = .ok (encode {applied}) := by\n" ++
    s!"  translation_equiv [{String.intercalate ", " lemmas}]"

/-- Each function's theorem, followed by its skip lemma when a later call passes it. -/
private def equivalences (functions : List Ast.Function) : List String :=
  let needed := functions.flatMap (passed functions)
  let prevs := "noCalls" :: functions.map (s!"table_{·.name}")
  (prevs.zip functions).flatMap fun (prev, f) =>
    [equivalence functions f] ++ (if needed.contains f.name then [skipLemma prev f.name] else [])

/-- `Golden.Purchase` becomes `Golden/Purchase`. The CLI's `modulePath` (packages/cli/src/lake.ts) follows the same rule. -/
def modulePath (moduleName : String) : String := moduleName.replace "." "/"

private def file (moduleName : String) (imported : String) (decls : List String) : String :=
  let header := s!"-- Generated from {modulePath moduleName}.ast.json by `lake exe translate`. Do not edit."
  let blocks := [s!"{header}\nimport {imported}", s!"namespace {moduleName}", "open Semantics"] ++ decls
  String.intercalate "\n\n" (blocks ++ [s!"end {moduleName}"]) ++ "\n"

def renderDefs (m : Ast.Module) (moduleName : String) : String :=
  file moduleName "Semantics"
    (m.types.flatMap typeBlock ++ m.functions.map (definition m) ++ tables m.functions)

def renderEquiv (m : Ast.Module) (moduleName : String) : String :=
  file moduleName moduleName (equivalences m.functions)

end Translate
