import Translate.Render
import Ast.Json

/-! Fails the build unless `Translate.Render` reproduces the golden files exactly and follows the
render rules the golden example does not reach. Paths are relative to `lean/`. -/

namespace Translate.Tests

open Ast (Expr)

def firstDiff : Nat → List String → List String → Option String
  | _, [], [] => none
  | n, e :: es, a :: as =>
    if e == a then firstDiff (n + 1) es as else some s!"line {n}: expected {repr e}, rendered {repr a}"
  | n, es, as => some s!"line {n}: expected {repr es.head?}, rendered {repr as.head?}"

def mismatch (label expected actual : String) : List String :=
  match firstDiff 1 (expected.splitOn "\n") (actual.splitOn "\n") with
  | some d => [s!"{label} differs at {d}"]
  | none => []

def throwAll (errors : List String) : IO Unit :=
  unless errors.isEmpty do throw (IO.userError (String.intercalate "\n" errors))

#eval show IO Unit from do
  let m ← Ast.Module.load "Golden/Purchase.ast.json"
  let defs ← IO.FS.readFile "Golden/Purchase.lean"
  let equiv ← IO.FS.readFile "Golden/Purchase/Equiv.lean"
  throwAll (mismatch "Golden/Purchase.lean" defs (renderDefs m "Golden.Purchase") ++
    mismatch "Golden/Purchase/Equiv.lean" equiv (renderEquiv m "Golden.Purchase"))

#eval show IO Unit from do
  let m ← Ast.Module.load "Golden/Decision.ast.json"
  let defs ← IO.FS.readFile "Golden/Decision.lean"
  let equiv ← IO.FS.readFile "Golden/Decision/Equiv.lean"
  throwAll (mismatch "Golden/Decision.lean" defs (renderDefs m "Golden.Decision") ++
    mismatch "Golden/Decision/Equiv.lean" equiv (renderEquiv m "Golden.Decision"))

#eval show IO Unit from do
  let m ← Ast.Module.load "Golden/Ledger.ast.json"
  let defs ← IO.FS.readFile "Golden/Ledger.lean"
  let equiv ← IO.FS.readFile "Golden/Ledger/Equiv.lean"
  throwAll (mismatch "Golden/Ledger.lean" defs (renderDefs m "Golden.Ledger") ++
    mismatch "Golden/Ledger/Equiv.lean" equiv (renderEquiv m "Golden.Ledger"))

def v (x : String) : Expr := .var x

def ints (names : List String) : List Ast.Param := names.map (⟨·, .int⟩)

def intFn (name : String) (params : List String) (body : Expr) : Ast.Function :=
  { name, params := ints params, result := .int, body }

def moduleOf (types : List Ast.TypeDecl) (functions : List Ast.Function) : Ast.Module :=
  { version := 2, source := "t.theorem.ts", types, functions }

def missing (out : String) (lines : List String) : List String :=
  let present := out.splitOn "\n"
  (lines.filter (!present.contains ·)).map fun l => s!"missing line {repr l} in:\n{out}"

def g : Ast.Function := intFn "g" ["a", "b"] (.bin .sub (v "a") (v "b"))
def h : Ast.Function := intFn "h" ["a"] (.bin .mul (v "a") (.int 2))

-- Nested arithmetic and comparison operands are parenthesized; bare operands are not.
#eval throwAll <|
  let body := .bin .mul (.bin .add (v "a") (v "b")) (.bin .sub (v "c") (.bin .sub (v "a") (.int 0)))
  let m := moduleOf [] [intFn "f" ["a", "b", "c"] body]
  missing (renderDefs m "T") [
    "  (a + b) * (c - (a - 0))",
    "  body := .bin .mul (.bin .add (.var \"a\") (.var \"b\")) (.bin .sub (.var \"c\") (.bin .sub (.var \"a\") (.int 0)))"]

#eval throwAll <|
  let body := .ite (.bin .le (.bin .add (v "a") (v "b")) (v "c")) (v "a") (v "c")
  missing (renderDefs (moduleOf [] [intFn "f" ["a", "b", "c"] body]) "T") ["  if (a + b) ≤ c then"]

-- An inline `?:` in a record field carries its own parentheses.
#eval throwAll <|
  let r : Ast.TypeDecl := .record "R" [⟨"x", .int⟩, ⟨"y", .int⟩]
  let body := .record "R" [("x", .ite (.bin .lt (v "a") (v "b")) (v "a") (v "b")), ("y", .bin .add (v "a") (v "b"))]
  let m := moduleOf [r] [{ name := "f", params := ints ["a", "b"], result := .record "R", body }]
  missing (renderDefs m "T") [
    "@[translation_def] def f (a : Int) (b : Int) : R :=",
    "  { x := (if a < b then a else b), y := a + b }",
    "  body := .record [(\"x\", .ite (.bin .lt (.var \"a\") (.var \"b\")) (.var \"a\") (.var \"b\")), (\"y\", .bin .add (.var \"a\") (.var \"b\"))]"]

-- A call argument that is a call is parenthesized; callees are listed once, in order of first call.
#eval throwAll <|
  let body := .bin .add (.call "g" [v "a", v "a"]) (.call "h" [.call "g" [v "a", .int 1]])
  let m := moduleOf [] [g, h, intFn "f" ["a"] body]
  missing (renderDefs m "T") [
    "  (g a a) + (h (g a 1))",
    "  body := .bin .add (.call \"g\" [.var \"a\", .var \"a\"]) (.call \"h\" [.call \"g\" [.var \"a\", .int 1]])",
    "def table__g : Calls := extend noCalls g__ast",
    "def table__h : Calls := extend table__g h__ast",
    "def table__f : Calls := extend table__h f__ast"] ++
  missing (renderEquiv m "T") [
    "  translation_equiv [table__g, g__ast, g]",
    -- f's call to g passes h's call table, so the proof needs h's skip lemma, emitted after h's theorem.
    "  translation_equiv [table__f, f__ast, f, g__correct, h__correct, table__h__skip]",
    "theorem table__h__skip (fn : String) (args : List Value) (other : (fn == \"h\") = false) :",
    "    table__h fn args = table__g fn args := by",
    "  simp [table__h, extend, h__ast, other]"]

-- A function whose callees are all adjacent gets no skip lemma, which keeps the golden files unchanged.
#eval throwAll <|
  let m := moduleOf [] [g, intFn "f" ["a"] (.call "g" [v "a", v "a"])]
  if (renderEquiv m "T").contains "_skip" then [s!"unexpected skip lemma in:\n{renderEquiv m "T"}"] else []

-- A negative literal renders `(-k)` inline and `.int (-k)` in the AST term.
#eval throwAll <|
  let m := moduleOf [] [intFn "f" ["a"] (.bin .add (v "a") (.int (-5))), intFn "k" [] (.int (-12))]
  missing (renderDefs m "T") [
    "  a + (-5)",
    "  body := .bin .add (.var \"a\") (.int (-5))",
    "  (-12)",
    "  body := .int (-12)"]

-- A function with no parameters has no binders.
#eval throwAll <|
  let m := moduleOf [] [intFn "f" [] (.int 7)]
  missing (renderDefs m "T") ["@[translation_def] def f : Int :=", "  7", "  params := []"] ++
  missing (renderEquiv m "T") [
    "theorem f__correct :",
    "    table__f \"f\" [] = .ok (encode f) := by",
    "  translation_equiv [table__f, f__ast, f]"]

-- An array of arrays parenthesizes its element type, at any depth.
#eval throwAll <|
  let grid : Ast.TypeDecl := .record "Grid" [⟨"rows", .array (.array .int)⟩]
  let f : Ast.Function := {
    name := "f"
    params := [⟨"g", .record "Grid"⟩, ⟨"xs", .array .int⟩]
    result := .array (.array .int)
    body := .field (v "g") "rows" }
  let c : Ast.Function := { name := "c", params := [⟨"t", .array (.array (.array .int))⟩], result := .int, body := .int 0 }
  let m := moduleOf [grid] [f, c]
  missing (renderDefs m "T") [
    "  rows : List (List Int)",
    "@[translation_simp ←] theorem Grid.encode__mk (rows : List (List Int)) :",
    "@[translation_def] def f (g : Grid) (xs : List Int) : List (List Int) :=",
    "@[translation_def] def c (t : List (List (List Int))) : Int :="] ++
  missing (renderEquiv m "T") ["theorem f__correct (g : Grid) (xs : List Int) :"]

-- Inline `let`, folds with compound operands, and statement-position nesting.
#eval throwAll <|
  let fold := .foldl (v "xs") (.bin .add (v "a") (.int 1)) "acc" "x" (.bin .add (v "acc") (v "x"))
  let body := .ite (.bin .eq (v "a") (.int 0))
    (.let_ "y" .int (.int 1) (.bin .add (.let_ "z" .int (v "y") (v "z")) fold))
    (.ite (.bin .ne (v "a") (.int 1)) (.int 2) (.let_ "w" (.array (.array .int)) (v "a") (.int 3)))
  let m := moduleOf [] [{ name := "f", params := [⟨"a", .int⟩, ⟨"xs", .array .int⟩], result := .int, body }]
  missing (renderDefs m "T") [
    "  if a = 0 then",
    "    let y : Int := 1",
    "    (let z : Int := y; z) + (xs.foldl (fun acc x => acc + x) (a + 1))",
    "  else if a ≠ 1 then",
    "    2",
    "  else",
    "    let w : List (List Int) := a",
    "    3",
    "  body := .ite (.bin .eq (.var \"a\") (.int 0)) (.let_ \"y\" (.int 1) (.bin .add (.let_ \"z\" (.var \"y\") (.var \"z\")) " ++
      "(.foldl (.var \"xs\") (.bin .add (.var \"a\") (.int 1)) \"acc\" \"x\" (.bin .add (.var \"acc\") (.var \"x\"))))) " ++
      "(.ite (.bin .ne (.var \"a\") (.int 1)) (.int 2) (.let_ \"w\" (.var \"a\") (.int 3)))"]

private def recordR : Ast.TypeDecl := .record "R" [⟨"x", .int⟩]

private def rOf (e : Expr) : Expr := .record "R" [("x", e)]

-- A fold's init and body and a field's record have no expected type, so they are ascribed exactly once.
#eval throwAll <|
  let fold := .foldl (v "xs") (rOf (.int 0)) "acc" "i" (rOf (.bin .add (.field (v "acc") "x") (v "i")))
  let m := moduleOf [recordR] [
    { name := "f", params := [⟨"xs", .array .int⟩], result := .record "R", body := fold },
    intFn "k" [] (.field (rOf (.int 1)) "x"),
    intFn "n" ["a"] (.field (.field (.record "S" [("r", rOf (v "a"))]) "r") "x")]
  missing (renderDefs m "T") [
    "  xs.foldl (fun acc i => ({ x := acc.x + i } : R)) ({ x := 0 } : R)",
    "  ({ x := 1 } : R).x",
    "  ({ r := { x := a } } : S).r.x",
    "  body := .foldl (.var \"xs\") (.record [(\"x\", .int 0)]) \"acc\" \"i\" " ++
      "(.record [(\"x\", .bin .add (.field (.var \"acc\") \"x\") (.var \"i\"))])",
    "  body := .field (.record [(\"x\", .int 1)]) \"x\""]

-- Where Lean knows the type (a definition's result, an `if` branch, a typed `let`, a call argument) the literal stays bare.
#eval throwAll <|
  let g : Ast.Function := { name := "g", params := [⟨"r", .record "R"⟩], result := .int, body := .field (v "r") "x" }
  let branches := .ite (.bin .lt (v "a") (.int 0)) (rOf (v "a")) (rOf (.int 0))
  let m := moduleOf [recordR] [g,
    { name := "f", params := ints ["a"], result := .record "R", body := branches },
    { name := "p", params := ints ["a"], result := .record "R",
      body := .let_ "q" (.record "R") (.ite (.bin .lt (v "a") (.int 0)) (rOf (v "a")) (rOf (.int 0))) (v "q") },
    intFn "c" ["a"] (.bin .add (.call "g" [rOf (v "a")]) (.let_ "s" (.record "R") (rOf (.int 2)) (.field (v "s") "x")))]
  let defs := renderDefs m "T"
  missing defs [
    "  if a < 0 then",
    "    { x := a }",
    "  else",
    "    { x := 0 }",
    "  let q : R := (if a < 0 then { x := a } else { x := 0 })",
    "  (g { x := a }) + (let s : R := { x := 2 }; s.x)"] ++
  (if defs.contains "} : R)" then [s!"unexpected ascription in:\n{defs}"] else [])

-- An expression whose type Lean cannot infer is ascribed with its type from the AST: a comparison with no
-- variable, field or call on either side (a numeral alone defaults to `Nat`), a fold over a literal `init`,
-- and an `if`, `let` or fold that yields the record a field is read from.
#eval throwAll <|
  let lit := .ite (.bin .lt (.bin .sub (.int 1) (.int 2)) (.int 0)) (v "a") (.int 0)
  let fold := .ite (.bin .lt (.foldl (v "xs") (.int 0) "acc" "i" (.bin .sub (v "acc") (.int 1))) (.int 0)) (.int 1) (.int 0)
  let viaIf := .field (.ite (.bin .lt (v "a") (.int 0)) (rOf (.int 1)) (rOf (.int 2))) "x"
  let viaLet := .field (.let_ "y" .int (v "a") (rOf (v "y"))) "x"
  let typedSide := .ite (.bin .lt (.bin .sub (.int 1) (.int 2)) (v "a")) (.int 1) (.int 0)
  let m := moduleOf [recordR] [intFn "lit" ["a"] lit,
    { name := "fold", params := [⟨"xs", .array .int⟩], result := .int, body := fold },
    intFn "viaIf" ["a"] viaIf, intFn "viaLet" ["a"] viaLet, intFn "typedSide" ["a"] typedSide]
  let defs := renderDefs m "T"
  missing defs [
    "  if ((1 - 2) : Int) < 0 then",
    "  if ((xs.foldl (fun acc i => acc - 1) (0 : Int)) : Int) < 0 then",
    "  ((if a < 0 then { x := 1 } else { x := 2 }) : R).x",
    "  ((let y : Int := a; { x := y }) : R).x",
    "  if (1 - 2) < a then"]

-- Only translated definitions carry the attribute: never an AST constant, a call table or an encoder.
#eval throwAll <|
  let defs := renderDefs (moduleOf [recordR] [g, h]) "T"
  let lines := defs.splitOn "\n"
  let untagged := lines.filter fun l => l.startsWith "def " &&
    !(l.endsWith "_ast : FunDecl where" || l.startsWith "def table_")
  missing defs [
    "@[translation_def] def g (a : Int) (b : Int) : Int :=",
    "@[translation_def] def h (a : Int) : Int :=",
    "def g__ast : FunDecl where",
    "def table__g : Calls := extend noCalls g__ast",
    "instance : Encode R := ⟨fun r => .record [(\"x\", encode r.x)]⟩"] ++
  (if (lines.filter (·.startsWith "@[translation_def]")).length == 2 && untagged.isEmpty then []
    else [s!"attribute misplaced in:\n{defs}"])

-- Rendering is a pure function of the AST and module name: `source` never reaches the output.
#eval throwAll <|
  let m := moduleOf [] [g, h]
  let elsewhere := { m with source := "somewhere/else.theorem.ts" }
  let defs := renderDefs m "A.B"
  let equiv := renderEquiv m "A.B"
  mismatch "defs" defs (renderDefs elsewhere "A.B") ++ mismatch "equiv" equiv (renderEquiv elsewhere "A.B") ++
  missing defs ["-- Generated from A/B.ast.json by `lake exe translate`. Do not edit.", "namespace A.B", "end A.B"] ++
  missing equiv ["import A.B", "namespace A.B"] ++
  (if defs.endsWith "end A.B\n" && equiv.endsWith "end A.B\n" then [] else ["missing final newline"])

-- An empty module still renders a well-formed file with one blank line between blocks.
#eval throwAll <|
  mismatch "empty defs"
    "-- Generated from E.ast.json by `lake exe translate`. Do not edit.\nimport Semantics\n\nnamespace E\n\nopen Semantics\n\nend E\n"
    (renderDefs (moduleOf [] []) "E")

private def flag : Ast.TypeDecl := .union "Flag" "on"
  [[⟨"on", .literal (.bool true)⟩, ⟨"level", .int⟩], [⟨"on", .literal (.bool false)⟩]]

private def shape : Ast.TypeDecl := .union "Shape" "kind"
  [[⟨"kind", .literal (.str "circle")⟩, ⟨"r", .int⟩],
   [⟨"kind", .literal (.str "square")⟩, ⟨"side", .int⟩],
   [⟨"kind", .literal (.str "dot")⟩, ⟨"x", .int⟩]]

private def pos : Ast.TypeDecl := .brand "Pos" .int (some ("n", .bin .gt (v "n") (.int 0)))

private def ref : Ast.TypeDecl := .brand "Ref" .int none

private def nullableInt : Ast.Ty := .nullable .int

-- A nullable, result or array inside another type is parenthesized. Union, nullable and result parameters are
-- case-split before `translation_equiv`, in parameter order; an array parameter is not.
#eval throwAll <|
  let f : Ast.Function := {
    name := "f"
    params := [⟨"a", .array nullableInt⟩, ⟨"b", .nullable (.array .int)⟩,
      ⟨"c", .result (.array .int) (.library "DivisionByZero")⟩, ⟨"d", .bool⟩, ⟨"e", .library "NonZero"⟩]
    result := .nullable (.result .int .bool)
    body := .null }
  let m := moduleOf [] [f]
  missing (renderDefs m "T") [
    "@[translation_def] def f (a : List (Option Int)) (b : Option (List Int)) " ++
      "(c : Except DivisionByZero (List Int)) (d : Bool) (e : NonZero) : Option (Except Bool Int) :=",
    "  none",
    "  body := .null"] ++
  missing (renderEquiv m "T") ["  cases b <;> cases c <;> translation_equiv [table__f, f__ast, f]"]

-- A boolean tag renders `true__` / `false__`; a variant with no other field has no binders and no parentheses.
-- A match arm reads the narrowed field through its binder, and the AST term is the erased `if` chain.
#eval throwAll <|
  let levelOf : Ast.Function := {
    name := "levelOf", params := [⟨"f", .union "Flag"⟩], result := .int
    body := .match_ "f" "Flag" "on" [(.bool true, .field (v "f") "level")] (some (.int 0)) }
  let mk : Ast.Function := {
    name := "mk", params := ints ["a"], result := .union "Flag"
    body := .ite (.bin .gt (v "a") (.int 0)) (.record "Flag" [("on", .bool true), ("level", v "a")])
      (.record "Flag" [("on", .bool false)]) }
  let m := moduleOf [flag] [levelOf, mk]
  missing (renderDefs m "T") [
    "inductive Flag where",
    "  | true__ (level : Int)",
    "  | false__",
    "instance : Encode Flag := ⟨fun",
    "  | .true__ level => .record [(\"on\", .bool true), (\"level\", encode level)]",
    "  | .false__ => .record [(\"on\", .bool false)]⟩",
    "@[translation_simp] theorem Flag.encode__true__ (level : Int) :",
    "    encode (Flag.true__ level) = .record [(\"on\", .bool true), (\"level\", encode level)] := rfl",
    "@[translation_simp] theorem Flag.encode__false__ :",
    "    encode Flag.false__ = .record [(\"on\", .bool false)] := rfl",
    "  match f with",
    "  | .true__ level => level",
    "  | .false__ => 0",
    "  body := .ite (.bin .eq (.field (.var \"f\") \"on\") (.bool true)) (.field (.var \"f\") \"level\") (.int 0)",
    "  if a > 0 then",
    "    .true__ a",
    "  else",
    "    .false__",
    "  body := .ite (.bin .gt (.var \"a\") (.int 0)) (.record [(\"on\", .bool true), (\"level\", .var \"a\")]) " ++
      "(.record [(\"on\", .bool false)])"] ++
  missing (renderEquiv m "T") [
    "  cases f <;> translation_equiv [table__levelOf, levelOf__ast, levelOf]",
    "  translation_equiv [table__mk, mk__ast, mk]"]

-- A match arm binds a field by its own name, `on_f` when that name is already in scope, and `_` when the arm does
-- not read it. Arms follow the union's order, the default fills a variant without an arm, and a `let` body starts
-- on its own line.
#eval throwAll <|
  let area : Ast.Function := {
    name := "area", params := [⟨"r", .int⟩, ⟨"s", .union "Shape"⟩], result := .int
    body := .match_ "s" "Shape" "kind"
      [(.str "square", .let_ "y" .int (.field (v "s") "side") (.bin .mul (v "y") (v "y"))),
       (.str "circle", .bin .add (.field (v "s") "r") (v "r"))]
      (some (.int 0)) }
  let m := moduleOf [shape] [area]
  let defs := renderDefs m "T"
  missing defs [
    "  match s with",
    "  | .circle s__r => s__r + r",
    "  | .square side =>",
    "    let y : Int := side",
    "    y * y",
    "  | .dot _ => 0"] ++
  (if (defs.splitOn "| .circle").length == 3 then [] else [s!"arms out of union order in:\n{defs}"])

-- Checked and unchecked brands. A checked value reads `.val` as an operand, as a divide operand and where an `Int`
-- is expected; the receiver of `.val` and `.tdiv` is wrapped unless it is a variable or a field.
#eval throwAll <|
  let best : Ast.Function := { name := "best", params := [⟨"p", .brand "Pos"⟩], result := .brand "Pos", body := v "p" }
  let vals : Ast.Function := {
    name := "vals", params := [⟨"p", .brand "Pos"⟩, ⟨"k", .library "NonZero"⟩], result := .int
    body := .bin .add (.bin .add (v "p") (.call "twice" [v "p"]))
      (.bin .mul (.call "best" [v "p"]) (.bin .div (.int 7) (v "k"))) }
  let rem : Ast.Function := {
    name := "rem", params := [⟨"a", .int⟩, ⟨"p", .brand "Pos"⟩], result := .result .int (.library "DivisionByZero")
    body := .divide .mod (.bin .add (v "a") (.int 1)) (v "p") }
  let m := moduleOf [pos, ref] [intFn "twice" ["a"] (.bin .mul (v "a") (.int 2)), best, vals, rem]
  missing (renderDefs m "T") [
    "abbrev Pos := { n : Int // n > 0 }",
    "abbrev Ref := Int",
    "  p.val + (twice p.val) + ((best p).val * ((7 : Int).tdiv k.val))",
    "  if p.val = 0 then",
    "    .error .divisionByZero",
    "  else",
    "    .ok ((a + 1).tmod p.val)",
    "  body := .ite (.bin .eq (.var \"p\") (.int 0)) (.record [(\"ok\", .bool false), (\"error\", .record " ++
      "[(\"kind\", .str \"divisionByZero\")])]) (.record [(\"ok\", .bool true), (\"value\", .bin .mod " ++
      "(.bin .add (.var \"a\") (.int 1)) (.var \"p\"))])"]

-- A checked constructor renders `if h :`, in statement position and inline (as `nonZero` does), with a fresh proof
-- name when `h` is taken. Inline `divide`, and an unchecked cast is its value.
#eval throwAll <|
  let ctor (name x : String) : Ast.Function := {
    name, params := ints [x], result := .nullable (.brand "Pos")
    body := .ite (.bin .gt (v x) (.int 0)) (.cast "Pos" (v x)) .null }
  let inl : Ast.Function := {
    name := "inl", params := ints ["a", "b"], result := .int
    body := .let_ "d" (.nullable (.library "NonZero")) (.ite (.bin .ne (v "a") (.int 0)) (.cast "NonZero" (v "a")) .null)
      (.let_ "q" (.result .int (.library "DivisionByZero")) (.divide .div (v "a") (v "b"))
        (.let_ "i" (.brand "Ref") (.cast "Ref" (v "b")) (.bin .add (v "i") (.int 1)))) }
  let m := moduleOf [pos, ref] [ctor "pos" "n", ctor "posH" "h", inl]
  missing (renderDefs m "T") [
    "  if h : n > 0 then",
    "    some ⟨n, h⟩",
    "  else",
    "    none",
    "  if h__ : h > 0 then",
    "    some ⟨h, h__⟩",
    "  let d : Option NonZero := (if h : a ≠ 0 then some ⟨a, h⟩ else none)",
    "  let q : Except DivisionByZero Int := (if b = 0 then .error .divisionByZero else .ok (a.tdiv b))",
    "  let i : Ref := b",
    "  i + 1",
    "  body := .ite (.bin .gt (.var \"n\") (.int 0)) (.var \"n\") (.null)"]

private def box : Ast.TypeDecl := .record "Box" [⟨"o", nullableInt⟩]

-- A `T` meets `T | null` as `some`: a result, an `if` branch, a typed `let`, a call argument, a record field. A
-- value already nullable stays bare, and a checked value expected as `Int | null` reads `.val` first.
#eval throwAll <|
  let takes : Ast.Function := { name := "takes", params := [⟨"o", nullableInt⟩], result := .int, body := .int 0 }
  let m := moduleOf [pos, box] [takes,
    { name := "res", params := ints ["a", "b"], result := nullableInt, body := .bin .add (v "a") (v "b") },
    { name := "branch", params := ints ["c"], result := nullableInt, body := .ite (.bin .gt (v "c") (.int 0)) (v "c") .null },
    { name := "typed", params := ints ["d"], result := .int, body := .let_ "y" nullableInt (v "d") (.call "takes" [v "y"]) },
    { name := "arg", params := ints ["e"], result := .int, body := .call "takes" [v "e"] },
    { name := "inField", params := ints ["g"], result := .record "Box", body := .record "Box" [("o", v "g")] },
    { name := "unwrapped", params := [⟨"p", .brand "Pos"⟩], result := nullableInt, body := v "p" },
    { name := "already", params := [⟨"o", nullableInt⟩], result := nullableInt, body := v "o" }]
  missing (renderDefs m "T") [
    "  some (a + b)",
    "    some c",
    "    none",
    "  let y : Option Int := some d",
    "  takes y",
    "  takes (some e)",
    "  { o := some g }",
    "  some p.val",
    "  o"]

-- `ifNull`, `coalesce`, `matchResult` (with a taken binder name and an unused one), `ok`, `err`, and the inline form
-- of a match where Lean needs an expression.
#eval throwAll <|
  let o : Ast.Function := { name := "o", params := ints ["a"], result := nullableInt, body := v "a" }
  let m := moduleOf [] [o,
    { name := "ifn", params := [⟨"x", nullableInt⟩], result := .int,
      body := .ifNull (v "x") (.int 0) (.let_ "y" .int (.bin .add (v "x") (.int 1)) (v "y")) },
    { name := "co", params := [⟨"x", nullableInt⟩, ⟨"a", .int⟩], result := .int,
      body := .bin .add (.coalesce (v "x") (.bin .add (v "a") (.int 1))) (.coalesce (.call "o" [v "a"]) (.int 0)) },
    { name := "mr", params := [⟨"value", .int⟩, ⟨"r", .result .int .bool⟩], result := .int,
      body := .matchResult "r" (.bin .add (.field (v "r") "value") (v "value")) (.int 0) },
    { name := "wrapOk", params := ints ["a"], result := .result nullableInt .bool, body := .ok (v "a") },
    { name := "wrapErr", params := [], result := .result .int .bool, body := .err (.bool true) },
    { name := "inl", params := [⟨"x", nullableInt⟩], result := .int,
      body := .let_ "z" .int (.ifNull (v "x") (.int 0) (v "x")) (v "z") }]
  missing (renderDefs m "T") [
    "  match x with",
    "  | none => 0",
    "  | some x =>",
    "    let y : Int := x + 1",
    "    y",
    "  (x.getD (a + 1)) + ((o a).getD 0)",
    "  body := .bin .add (.ite (.bin .eq (.var \"x\") (.null)) (.bin .add (.var \"a\") (.int 1)) (.var \"x\")) " ++
      "(.ite (.bin .eq (.call \"o\" [.var \"a\"]) (.null)) (.int 0) (.call \"o\" [.var \"a\"]))",
    "  match r with",
    "  | .ok r__value => r__value + value",
    "  | .error _ => 0",
    "  body := .ite (.field (.var \"r\") \"ok\") (.bin .add (.field (.var \"r\") \"value\") (.var \"value\")) (.int 0)",
    "  .ok (some a)",
    "  body := .record [(\"ok\", .bool true), (\"value\", .var \"a\")]",
    "  .error true",
    "  let z : Int := (match x with | none => 0 | some x => x)"] ++
  missing (renderEquiv m "T") ["  cases r <;> translation_equiv [table__mr, mr__ast, mr]"]

-- Booleans: `&&`, `||` and `!` with their operands wrapped as for `bin`, except a `!` operand of `&&` or `||`.
-- An arithmetic chain leans left, so a left operand at the same precedence needs no parentheses.
#eval throwAll <|
  let p := v "p"
  let q := v "q"
  let logic := .or (.and p (.not q)) (.and (.not (.bin .eq p q)) (.not (.or (.bin .ne p (.bool false)) (.bool true))))
  let chain := .bin .add (.bin .sub (.bin .add (v "a") (v "b")) (v "c")) (.bin .mul (.bin .mul (v "a") (v "b")) (.bin .sub (v "b") (v "c")))
  let m := moduleOf [] [{ name := "logic", params := [⟨"p", .bool⟩, ⟨"q", .bool⟩], result := .bool, body := logic },
    intFn "chain" ["a", "b", "c"] chain]
  missing (renderDefs m "T") [
    "  (p && !q) || (!(p = q) && !((p ≠ false) || true))",
    "  body := .or (.and (.var \"p\") (.not (.var \"q\"))) (.and (.not (.bin .eq (.var \"p\") (.var \"q\"))) " ++
      "(.not (.or (.bin .ne (.var \"p\") (.bool false)) (.bool true))))",
    "  a + b - c + (a * b * (b - c))"]

-- A union literal where Lean has no expected type names its union.
#eval throwAll <|
  let fold := .foldl (v "xs") (.record "Flag" [("on", .bool true), ("level", .int 0)]) "acc" "x" (.record "Flag" [("on", .bool false)])
  let m := moduleOf [flag] [{ name := "fl", params := [⟨"xs", .array .int⟩], result := .union "Flag", body := fold }]
  missing (renderDefs m "T") ["  xs.foldl (fun acc x => Flag.false__) (Flag.true__ 0)"]

-- An AST that no well-typed module produces renders text that cannot parse, so the generated module fails to build
-- rather than state something else.
#eval throwAll <|
  let cases : List (String × Ast.Module) := [
    ("checked cast outside its constructor",
      moduleOf [pos] [{ name := "f", params := ints ["a"], result := .brand "Pos", body := .cast "Pos" (v "a") }]),
    ("literal type", moduleOf [] [{ name := "f", params := [⟨"a", .literal (.str "x")⟩], result := .int, body := .int 0 }]),
    ("string outside a tag", moduleOf [] [intFn "f" [] (.str "x")]),
    ("union literal with a key its variant lacks", moduleOf [flag]
      [{ name := "f", params := [], result := .union "Flag", body := .record "Flag" [("on", .bool false), ("level", .int 1)] }]),
    ("match on an undeclared union", moduleOf [] [intFn "f" ["a"] (.match_ "a" "Nope" "kind" [] (some (.int 0)))]),
    ("union tag that is not a literal", moduleOf [.union "U" "kind" [[⟨"kind", .int⟩]]] []),
    ("entry field other than key or value",
      moduleOf [] [{ name := "f", params := [⟨"e", .entry .int⟩], result := .int, body := .field (v "e") "other" }])]
  cases.filterMap fun (label, m) =>
    if (renderDefs m "T").contains unrenderable then none else some s!"{label}: rendered without {repr unrenderable}"

-- An ordered map is `IntMap v` and an entry `Int × v`; each is parenthesized inside another type, and parenthesizes
-- a compound value type.
#eval throwAll <|
  let f : Ast.Function := {
    name := "f"
    params := [⟨"m", .orderedMap .int⟩, ⟨"es", .array (.entry .int)⟩, ⟨"o", .nullable (.orderedMap .int)⟩,
      ⟨"n", .orderedMap (.array .int)⟩]
    result := .entry (.array .int)
    body := .null }
  missing (renderDefs (moduleOf [] [f]) "T") [
    "@[translation_def] def f (m : IntMap Int) (es : List (Int × Int)) (o : Option (IntMap Int)) " ++
      "(n : IntMap (List Int)) : Int × (List Int) :="]

private def ints2 : List Ast.Param := [⟨"xs", .array .int⟩, ⟨"ys", .array .int⟩]

-- List forms: a method's receiver is wrapped as a fold's array, a function's arguments as call arguments, `length`
-- carries its own parentheses, and `map`'s body is ascribed when it is not anchored. A `sortBy` key and an index read
-- a checked value's number. `equals` is `Decidable.decide (l = r)`: its left side is ascribed when neither side is anchored, and
-- a side of type `T` meets a `T | null` comparison as `some`.
#eval throwAll <|
  let ints1 : Ast.Ty := .array .int
  let g : Ast.Function := { name := "g", params := [⟨"xs", ints1⟩], result := ints1, body := v "xs" }
  let lists := .concat (.concat (v "xs") (v "ys"))
    (.map (.filter (v "xs") "x" (.bin .gt (v "x") (.int 0))) "x" (.bin .add (v "x") (.int 1)))
  let m := moduleOf [pos] [g,
    { name := "lists", params := ints2, result := ints1, body := lists },
    { name := "ones", params := ints2, result := ints1, body := .map (v "xs") "x" (.int 1) },
    { name := "picks", params := ints2 ++ ints ["i"], result := ints1
      body := .slice (v "xs") (.bin .add (v "i") (.int 1)) (.length (.call "g" [v "xs"])) },
    { name := "at", params := ints ["i"], result := nullableInt
      body := .elementAt (.range (.int (-1)) (v "i")) (.bin .sub (v "i") (.int 1)) },
    { name := "sorted", params := [⟨"ps", .array (.brand "Pos")⟩], result := .array (.brand "Pos")
      body := .sortBy (v "ps") "p" (v "p") },
    { name := "same", params := ints2, result := .bool
      body := .equals ints1 (.array .scalar) (.call "g" [v "xs"]) (v "ys") },
    { name := "lit", params := [], result := .bool, body := .equals .int .scalar (.int 1) (.bin .add (.int 1) (.int 1)) },
    { name := "opt", params := [⟨"a", .int⟩, ⟨"o", nullableInt⟩], result := .bool
      body := .equals nullableInt (.nullable .scalar) (v "a") (v "o") },
    { name := "flip", params := [⟨"p", .bool⟩, ⟨"q", .bool⟩], result := .bool
      body := .equals .bool .scalar (.not (v "p")) (.and (v "p") (v "q")) }]
  missing (renderDefs m "T") [
    "  (xs ++ ys) ++ ((xs.filter (fun x => x > 0)).map (fun x => x + 1))",
    "  body := .concat (.concat (.var \"xs\") (.var \"ys\")) (.map (.filter (.var \"xs\") \"x\" " ++
      "(.bin .gt (.var \"x\") (.int 0))) \"x\" (.bin .add (.var \"x\") (.int 1)))",
    "  xs.map (fun x => (1 : Int))",
    "  slice xs (i + 1) ((g xs).length : Int)",
    "  body := .slice (.var \"xs\") (.bin .add (.var \"i\") (.int 1)) (.length (.call \"g\" [.var \"xs\"]))",
    "  elementAt (range (-1) i) (i - 1)",
    "  body := .elementAt (.range (.int (-1)) (.var \"i\")) (.bin .sub (.var \"i\") (.int 1))",
    "  sortBy ps (fun p => p.val)",
    "  body := .sortBy (.var \"ps\") \"p\" (.var \"p\")",
    "  Decidable.decide (g xs = ys)",
    "  body := .equals (.array .scalar) (.call \"g\" [.var \"xs\"]) (.var \"ys\")",
    "  Decidable.decide ((1 : Int) = (1 + 1))",
    "  Decidable.decide (some a = o)",
    "  Decidable.decide ((!p) = (p && q))",
    "  body := .equals (.nullable .scalar) (.var \"a\") (.var \"o\")"] ++
  missing (renderEquiv m "T") [
    "  translation_equiv [table__picks, picks__ast, picks, g__correct, table__lists__skip, table__ones__skip]",
    "  translation_equiv [table__same, same__ast, same, g__correct, table__lists__skip, table__ones__skip, " ++
      "table__picks__skip, table__at__skip, table__sorted__skip]"]

-- Map forms: `emptyMap` is ascribed where Lean has no expected type, `get`, `set` and `remove` take call arguments,
-- `size` reads the map's length, `entries` is the map itself, and an entry's `key` and `value` are `.1` and `.2`. A
-- function with `emptyMap` names its value type for the proof, once per type, last.
#eval throwAll <|
  let tally := .foldl (v "xs") (.emptyMap .int) "acc" "x"
    (.mapSet (v "acc") (v "x") (.bin .add (.coalesce (.mapGet (v "acc") (v "x")) (.int 0)) (.int 1)))
  let biggest := .foldl (.entries (.mapRemove (v "m") (v "k"))) (.int 0) "best" "e"
    (.ite (.bin .gt (.field (v "e") "value") (v "best")) (.field (v "e") "key") (v "best"))
  let two := .let_ "a" (.orderedMap .int) (.emptyMap .int)
    (.let_ "b" (.orderedMap .bool) (.emptyMap .bool) (.let_ "c" (.orderedMap .int) (.emptyMap .int) (.int 0)))
  let m := moduleOf [] [
    { name := "tally", params := [⟨"xs", .array .int⟩], result := .orderedMap .int, body := tally },
    { name := "biggest", params := [⟨"m", .orderedMap .int⟩, ⟨"k", .int⟩], result := .int, body := biggest },
    { name := "empty", params := [⟨"m", .orderedMap .int⟩], result := .bool,
      body := .bin .eq (.size (.mapSet (v "m") (.int 1) (.int 2))) (.int 0) },
    intFn "two" [] two]
  missing (renderDefs m "T") [
    "  xs.foldl (fun acc x => IntMap.set acc x (((IntMap.get acc x).getD 0) + 1)) (IntMap.empty : IntMap Int)",
    "  body := .foldl (.var \"xs\") (.emptyMap) \"acc\" \"x\" (.mapSet (.var \"acc\") (.var \"x\") (.bin .add " ++
      "(.ite (.bin .eq (.mapGet (.var \"acc\") (.var \"x\")) (.null)) (.int 0) (.mapGet (.var \"acc\") (.var \"x\"))) (.int 1)))",
    "  (IntMap.remove m k).foldl (fun best e => (if e.2 > best then e.1 else best)) (0 : Int)",
    "  body := .foldl (.mapRemove (.var \"m\") (.var \"k\")) (.int 0) \"best\" \"e\" (.ite (.bin .gt " ++
      "(.field (.var \"e\") \"value\") (.var \"best\")) (.field (.var \"e\") \"key\") (.var \"best\"))",
    "  ((IntMap.set m 1 2).length : Int) = 0",
    "  body := .bin .eq (.length (.mapSet (.var \"m\") (.int 1) (.int 2))) (.int 0)",
    "  let a : IntMap Int := IntMap.empty"] ++
  missing (renderEquiv m "T") [
    "  translation_equiv [table__tally, tally__ast, tally, Semantics.encode_emptyMap (V := Int)]",
    "  translation_equiv [table__biggest, biggest__ast, biggest]",
    "  translation_equiv [table__two, two__ast, two, Semantics.encode_emptyMap (V := Int), " ++
      "Semantics.encode_emptyMap (V := Bool)]"]

private def item : Ast.TypeDecl := .record "Item" [⟨"flag", .union "Flag"⟩, ⟨"n", .int⟩]

-- A record or union held as `T | null` anywhere gets `EncodeNotNull`, and one an `equals` type reaches gets
-- `EqualsEncode` last in its block. A union's instances name each constructor's lemma. A loop record's `encode__mk`
-- carries no attribute and its function's proof rewrites with it; a name that only looks like a loop record keeps it.
#eval throwAll <|
  let opt : Ast.TypeDecl := .record "Opt" [⟨"o", .nullable (.record "Item")⟩]
  let loop : Ast.TypeDecl := .record "loopy__loop1" [⟨"a__loop1", .int⟩]
  let notLoops : List Ast.TypeDecl :=
    [.record "other__loop1" [⟨"a", .int⟩], .record "loopy__loopx" [⟨"a", .int⟩], .record "loopy__loop" [⟨"a", .int⟩]]
  let items : Ast.Ty := .array (.record "Item")
  let eqShape := match Ast.shapeOf [flag, item] items with
    | .ok s => s
    | .error _ => .scalar
  let loopy := .let_ "s" (.record "loopy__loop1")
    (.foldl (v "xs") (.record "loopy__loop1" [("a__loop1", .int 0)]) "s" "x"
      (.record "loopy__loop1" [("a__loop1", .bin .add (.field (v "s") "a__loop1") (v "x"))]))
    (.field (v "s") "a__loop1")
  let m := moduleOf ([flag, item, opt, loop] ++ notLoops) [
    { name := "eq", params := [⟨"a", items⟩, ⟨"b", items⟩], result := .bool, body := .equals items eqShape (v "a") (v "b") },
    { name := "held", params := [], result := .int, body := .let_ "f" (.nullable (.union "Flag")) .null (.int 0) },
    { name := "loopy", params := [⟨"xs", .array .int⟩], result := .int, body := loopy }]
  let defs := renderDefs m "T"
  let flagShape := ".union \"on\" [(.bool true, [(\"level\", .scalar)]), (.bool false, [])]"
  missing defs [
    "instance : EncodeNotNull Flag := ⟨fun r => by cases r <;> simp [Flag.encode__true__, Flag.encode__false__]⟩",
    s!"instance : EqualsEncode Flag ({flagShape}) :=",
    "  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, Flag.encode__true__, Flag.encode__false__]⟩",
    s!"instance : EqualsEncode Item (.record [(\"flag\", {flagShape}), (\"n\", .scalar)]) :=",
    "  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, Item.encode__mk]⟩",
    "theorem loopy__loop1.encode__mk (a__loop1 : Int) :",
    "@[translation_simp] theorem loopy__loop1.field__a__loop1 (r : loopy__loop1) : " ++
      "getField (encode r) \"a__loop1\" = .ok (encode r.a__loop1) := rfl",
    "@[translation_simp ←] theorem other__loop1.encode__mk (a : Int) :",
    "@[translation_simp ←] theorem loopy__loopx.encode__mk (a : Int) :",
    "@[translation_simp ←] theorem loopy__loop.encode__mk (a : Int) :",
    "  let s : loopy__loop1 := xs.foldl (fun s x => ({ a__loop1 := s.a__loop1 + x } : loopy__loop1)) " ++
      "({ a__loop1 := 0 } : loopy__loop1)"] ++
  (if defs.contains ("getField (encode r) \"n\" = .ok (encode r.n) := rfl\n\ninstance : EncodeNotNull Item := " ++
      "⟨fun r => by cases r <;> simp [Item.encode__mk]⟩\n\ninstance : EqualsEncode Item") then []
    else [s!"Item's instances missing or out of order in:\n{defs}"]) ++
  (if defs.contains "EncodeNotNull Opt" || defs.contains "EqualsEncode Opt" || defs.contains "EqualsEncode loopy"
    then [s!"instance for a type that is neither nullable nor compared in:\n{defs}"] else []) ++
  missing (renderEquiv m "T") ["  translation_equiv [table__loopy, loopy__ast, loopy, ← loopy__loop1.encode__mk]"]

-- A match arm binds a field read inside a collection form's body or argument; an item named like the subject hides it.
#eval throwAll <|
  let byShape (arm : Expr) : Ast.Function := {
    name := "f", params := [⟨"xs", .array .int⟩, ⟨"s", .union "Shape"⟩], result := .array .int
    body := .match_ "s" "Shape" "kind"
      [(.str "circle", arm),
       (.str "square", .slice (v "xs") (.field (v "s") "side") (.length (v "xs"))),
       (.str "dot", .sortBy (v "xs") "y" (.bin .add (v "y") (.field (v "s") "x")))] none }
  missing (renderDefs (moduleOf [shape] [byShape (.map (v "xs") "x" (.bin .mul (v "x") (.field (v "s") "r")))]) "T") [
    "  | .circle r => xs.map (fun x => x * r)",
    "  | .square side => slice xs side (xs.length : Int)",
    "  | .dot x => sortBy xs (fun y => y + x)"] ++
  missing (renderDefs (moduleOf [shape] [byShape (.filter (v "xs") "s" (.field (v "s") "r"))]) "T") [
    "  | .circle _ => xs.filter (fun s => s.r)"]

end Translate.Tests
