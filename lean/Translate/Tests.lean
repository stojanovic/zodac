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
  let r : Ast.TypeDecl := { name := "R", fields := [⟨"x", .int⟩, ⟨"y", .int⟩] }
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
    "def table_g : Calls := extend noCalls g_ast",
    "def table_h : Calls := extend table_g h_ast",
    "def table_f : Calls := extend table_h f_ast"] ++
  missing (renderEquiv m "T") [
    "  translation_equiv [table_g, g_ast, g]",
    -- f's call to g passes h's call table, so the proof needs h's skip lemma, emitted after h's theorem.
    "  translation_equiv [table_f, f_ast, f, g_correct, h_correct, table_h_skip]",
    "theorem table_h_skip (fn : String) (args : List Value) (other : (fn == \"h\") = false) :",
    "    table_h fn args = table_g fn args := by",
    "  simp [table_h, extend, h_ast, other]"]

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
    "theorem f_correct :",
    "    table_f \"f\" [] = .ok (encode f) := by",
    "  translation_equiv [table_f, f_ast, f]"]

-- An array of arrays parenthesizes its element type, at any depth.
#eval throwAll <|
  let grid : Ast.TypeDecl := { name := "Grid", fields := [⟨"rows", .array (.array .int)⟩] }
  let f : Ast.Function := {
    name := "f"
    params := [⟨"g", .record "Grid"⟩, ⟨"xs", .array .int⟩]
    result := .array (.array .int)
    body := .field (v "g") "rows" }
  let c : Ast.Function := { name := "c", params := [⟨"t", .array (.array (.array .int))⟩], result := .int, body := .int 0 }
  let m := moduleOf [grid] [f, c]
  missing (renderDefs m "T") [
    "  rows : List (List Int)",
    "@[translation_simp ←] theorem Grid.encode_mk (rows : List (List Int)) :",
    "@[translation_def] def f (g : Grid) (xs : List Int) : List (List Int) :=",
    "@[translation_def] def c (t : List (List (List Int))) : Int :="] ++
  missing (renderEquiv m "T") ["theorem f_correct (g : Grid) (xs : List Int) :"]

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

private def recordR : Ast.TypeDecl := { name := "R", fields := [⟨"x", .int⟩] }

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
    "def g_ast : FunDecl where",
    "def table_g : Calls := extend noCalls g_ast",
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

end Translate.Tests
