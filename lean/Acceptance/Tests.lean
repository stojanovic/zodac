import Translate.Render
import Ast.Json
import StatementCheck.Check
import Acceptance.Refactored.Equiv
import Acceptance.Shapes.Equiv
import Acceptance.Patterns.Equiv
import Acceptance.PatternVariants.Equiv
import Acceptance.Brands.Equiv
import Acceptance.ClosedLimits.Equiv
import Acceptance.NullChecks.Equiv
import Acceptance.TagChecks.Equiv
import Acceptance.TextValues.Equiv
import Acceptance.OrdinaryComparisons.Equiv
import Acceptance.Everyday.Equiv
import Acceptance.PayPeriods.Equiv

/-! Fails the build unless the refactored golden example renders to its committed files, its
equivalence theorems all check, and its property proofs are Golden's with only the module name
changed; and unless the modules of shapes and patterns the fixed tactic once failed on render to their
committed files and all their theorems check. Paths are relative to `lean/`. -/

namespace Acceptance.Tests

open Lean Meta StatementCheck Translate

def firstDiff : Nat → List String → List String → Option String
  | _, [], [] => none
  | n, e :: es, a :: as =>
    if e == a then firstDiff (n + 1) es as else some s!"line {n}: expected {repr e}, got {repr a}"
  | n, es, as => some s!"line {n}: expected {repr es.head?}, got {repr as.head?}"

def mismatch (label expected actual : String) : List String :=
  match firstDiff 1 (expected.splitOn "\n") (actual.splitOn "\n") with
  | some d => [s!"{label} differs at {d}"]
  | none => []

def throwAll (errors : List String) : IO Unit :=
  unless errors.isEmpty do throw (IO.userError (String.intercalate "\n" errors))

private def refactored : IO Ast.Module := Ast.Module.load "Acceptance/Refactored.ast.json"

#eval show IO Unit from do
  let m ← refactored
  let defs ← IO.FS.readFile "Acceptance/Refactored.lean"
  let equiv ← IO.FS.readFile "Acceptance/Refactored/Equiv.lean"
  throwAll (mismatch "Acceptance/Refactored.lean" defs (renderDefs m "Acceptance.Refactored") ++
    mismatch "Acceptance/Refactored/Equiv.lean" equiv (renderEquiv m "Acceptance.Refactored"))

#eval show MetaM Unit from do
  let actual ← checkModule (← refactored) `Acceptance.Refactored `Acceptance.Refactored
  let expected := ["committedSpend", "decideRequest", "decideMonth"].map fun name =>
    ({ name, status := "proven", reasons := [] } : Verdict)
  unless actual == expected do
    throwError "refactored: expected {repr expected}, got {repr actual}"

private def shapes : IO Ast.Module := Ast.Module.load "Acceptance/Shapes.ast.json"

#eval show IO Unit from do
  let m ← shapes
  let defs ← IO.FS.readFile "Acceptance/Shapes.lean"
  let equiv ← IO.FS.readFile "Acceptance/Shapes/Equiv.lean"
  throwAll (mismatch "Acceptance/Shapes.lean" defs (renderDefs m "Acceptance.Shapes") ++
    mismatch "Acceptance/Shapes/Equiv.lean" equiv (renderEquiv m "Acceptance.Shapes"))

#eval show MetaM Unit from do
  let actual ← checkModule (← shapes) `Acceptance.Shapes `Acceptance.Shapes
  let expected := ["litCmp", "foldCmp", "recvIte", "recvLet", "recvFold"].map fun name =>
    ({ name, status := "proven", reasons := [] } : Verdict)
  unless actual == expected do
    throwError "shapes: expected {repr expected}, got {repr actual}"

private def patterns : IO Ast.Module := Ast.Module.load "Acceptance/Patterns.ast.json"

#eval show IO Unit from do
  let m ← patterns
  let defs ← IO.FS.readFile "Acceptance/Patterns.lean"
  let equiv ← IO.FS.readFile "Acceptance/Patterns/Equiv.lean"
  throwAll (mismatch "Acceptance/Patterns.lean" defs (renderDefs m "Acceptance.Patterns") ++
    mismatch "Acceptance/Patterns/Equiv.lean" equiv (renderEquiv m "Acceptance.Patterns"))

#eval show MetaM Unit from do
  let m ← patterns
  let actual ← checkModule m `Acceptance.Patterns `Acceptance.Patterns
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == 29 && actual == expected do
    throwError "patterns: expected 29 proven functions, got {repr (actual.filter (·.status != "proven"))}"

private def patternVariants : IO Ast.Module := Ast.Module.load "Acceptance/PatternVariants.ast.json"

#eval show IO Unit from do
  let m ← patternVariants
  let defs ← IO.FS.readFile "Acceptance/PatternVariants.lean"
  let equiv ← IO.FS.readFile "Acceptance/PatternVariants/Equiv.lean"
  throwAll (mismatch "Acceptance/PatternVariants.lean" defs (renderDefs m "Acceptance.PatternVariants") ++
    mismatch "Acceptance/PatternVariants/Equiv.lean" equiv (renderEquiv m "Acceptance.PatternVariants"))

#eval show MetaM Unit from do
  let m ← patternVariants
  let actual ← checkModule m `Acceptance.PatternVariants `Acceptance.PatternVariants
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == 46 && actual == expected do
    throwError "patternVariants: expected 46 proven functions, got {repr (actual.filter (·.status != "proven"))}"

private def brands : IO Ast.Module := Ast.Module.load "Acceptance/Brands.ast.json"

#eval show IO Unit from do
  let m ← brands
  let defs ← IO.FS.readFile "Acceptance/Brands.lean"
  let equiv ← IO.FS.readFile "Acceptance/Brands/Equiv.lean"
  throwAll (mismatch "Acceptance/Brands.lean" defs (renderDefs m "Acceptance.Brands") ++
    mismatch "Acceptance/Brands/Equiv.lean" equiv (renderEquiv m "Acceptance.Brands"))

#eval show MetaM Unit from do
  let m ← brands
  let actual ← checkModule m `Acceptance.Brands `Acceptance.Brands
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == 7 && actual == expected do
    throwError "brands: expected 7 proven functions, got {repr (actual.filter (·.status != "proven"))}"

private def closedLimits : IO Ast.Module := Ast.Module.load "Acceptance/ClosedLimits.ast.json"

#eval show IO Unit from do
  let m ← closedLimits
  let defs ← IO.FS.readFile "Acceptance/ClosedLimits.lean"
  let equiv ← IO.FS.readFile "Acceptance/ClosedLimits/Equiv.lean"
  throwAll (mismatch "Acceptance/ClosedLimits.lean" defs (renderDefs m "Acceptance.ClosedLimits") ++
    mismatch "Acceptance/ClosedLimits/Equiv.lean" equiv (renderEquiv m "Acceptance.ClosedLimits"))

#eval show MetaM Unit from do
  let m ← closedLimits
  let actual ← checkModule m `Acceptance.ClosedLimits `Acceptance.ClosedLimits
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == m.functions.length && actual.length > 16 && actual == expected do
    throwError "closedLimits: every function must be proven, got {repr (actual.filter (·.status != "proven"))}"

private def nullChecks : IO Ast.Module := Ast.Module.load "Acceptance/NullChecks.ast.json"

#eval show IO Unit from do
  let m ← nullChecks
  let defs ← IO.FS.readFile "Acceptance/NullChecks.lean"
  let equiv ← IO.FS.readFile "Acceptance/NullChecks/Equiv.lean"
  throwAll (mismatch "Acceptance/NullChecks.lean" defs (renderDefs m "Acceptance.NullChecks") ++
    mismatch "Acceptance/NullChecks/Equiv.lean" equiv (renderEquiv m "Acceptance.NullChecks"))

#eval show MetaM Unit from do
  let m ← nullChecks
  let actual ← checkModule m `Acceptance.NullChecks `Acceptance.NullChecks
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == m.functions.length && actual.length > 30 && actual == expected do
    throwError "nullChecks: every function must be proven, got {repr (actual.filter (·.status != "proven"))}"

private def tagChecks : IO Ast.Module := Ast.Module.load "Acceptance/TagChecks.ast.json"

#eval show IO Unit from do
  let m ← tagChecks
  let defs ← IO.FS.readFile "Acceptance/TagChecks.lean"
  let equiv ← IO.FS.readFile "Acceptance/TagChecks/Equiv.lean"
  throwAll (mismatch "Acceptance/TagChecks.lean" defs (renderDefs m "Acceptance.TagChecks") ++
    mismatch "Acceptance/TagChecks/Equiv.lean" equiv (renderEquiv m "Acceptance.TagChecks"))

#eval show MetaM Unit from do
  let m ← tagChecks
  let actual ← checkModule m `Acceptance.TagChecks `Acceptance.TagChecks
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == m.functions.length && actual.length > 20 && actual == expected do
    throwError "tagChecks: every function must be proven, got {repr (actual.filter (·.status != "proven"))}"

private def textValues : IO Ast.Module := Ast.Module.load "Acceptance/TextValues.ast.json"

#eval show IO Unit from do
  let m ← textValues
  let defs ← IO.FS.readFile "Acceptance/TextValues.lean"
  let equiv ← IO.FS.readFile "Acceptance/TextValues/Equiv.lean"
  throwAll (mismatch "Acceptance/TextValues.lean" defs (renderDefs m "Acceptance.TextValues") ++
    mismatch "Acceptance/TextValues/Equiv.lean" equiv (renderEquiv m "Acceptance.TextValues"))

#eval show MetaM Unit from do
  let m ← textValues
  let actual ← checkModule m `Acceptance.TextValues `Acceptance.TextValues
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == m.functions.length && actual.length > 70 && actual == expected do
    throwError "textValues: every function must be proven, got {repr (actual.filter (·.status != "proven"))}"

private def ordinaryComparisons : IO Ast.Module := Ast.Module.load "Acceptance/OrdinaryComparisons.ast.json"

#eval show IO Unit from do
  let m ← ordinaryComparisons
  let defs ← IO.FS.readFile "Acceptance/OrdinaryComparisons.lean"
  let equiv ← IO.FS.readFile "Acceptance/OrdinaryComparisons/Equiv.lean"
  throwAll (mismatch "Acceptance/OrdinaryComparisons.lean" defs (renderDefs m "Acceptance.OrdinaryComparisons") ++
    mismatch "Acceptance/OrdinaryComparisons/Equiv.lean" equiv (renderEquiv m "Acceptance.OrdinaryComparisons"))

#eval show MetaM Unit from do
  let m ← ordinaryComparisons
  let actual ← checkModule m `Acceptance.OrdinaryComparisons `Acceptance.OrdinaryComparisons
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == m.functions.length && actual.length > 25 && actual == expected do
    throwError "ordinaryComparisons: every function must be proven, got {repr (actual.filter (·.status != "proven"))}"

#eval show MetaM Unit from do
  let m ← Ast.Module.load "Acceptance/Everyday.ast.json"
  let defs ← IO.FS.readFile "Acceptance/Everyday.lean"
  let equiv ← IO.FS.readFile "Acceptance/Everyday/Equiv.lean"
  throwAll (mismatch "Acceptance/Everyday.lean" defs (renderDefs m "Acceptance.Everyday") ++
    mismatch "Acceptance/Everyday/Equiv.lean" equiv (renderEquiv m "Acceptance.Everyday"))
  let actual ← checkModule m `Acceptance.Everyday `Acceptance.Everyday
  let expected := m.functions.map fun f => ({ name := f.name, status := "proven", reasons := [] } : Verdict)
  unless actual.length == 8 && actual == expected do
    throwError "everyday: every function must be proven, got {repr (actual.filter (·.status != "proven"))}"

-- Two imports neither of which imports the other: the module's table joins them, and the checker expects just that table.
#eval show MetaM Unit from do
  let m ← Ast.Module.load "Acceptance/PayPeriods.ast.json"
  let check (imports : List Ast.Import) := checkModule { m with imports } `Acceptance.PayPeriods `Acceptance.PayPeriods
  unless m.imports.map (fun i => (i.module, i.joined)) == [("Zodac.Calendar", true), ("Acceptance.PayRules", false)] do
    throwError "payPeriods: the calendar must be joined to the rules, got {repr (m.imports.map (·.module))}"
  unless (← check m.imports).all (·.status == "proven") do throwError "payPeriods: every function must be proven"
  let refused (what : String) (imports : List Ast.Import) : MetaM Unit := do
    unless (← check imports).all (·.status != "proven") do throwError "payPeriods: {what} must be refused"
  refused "an import that is not joined" (m.imports.map ({ · with joined := false }))
  refused "the imports in the other order" m.imports.reverse
  refused "a missing import" (m.imports.drop 1)

private def renamed (line : String) : String :=
  match line with
  | "import Golden.Purchase" => "import Acceptance.Refactored"
  | "namespace Golden.Purchase" => "namespace Acceptance.Refactored"
  | "end Golden.Purchase" => "end Acceptance.Refactored"
  | l => l

#eval show IO Unit from do
  let golden ← IO.FS.readFile "Golden/Purchase/Properties.lean"
  let properties ← IO.FS.readFile "Acceptance/Refactored/Properties.lean"
  let expected := String.intercalate "\n" ((golden.splitOn "\n").map renamed)
  throwAll (mismatch "Acceptance/Refactored/Properties.lean" expected properties)

end Acceptance.Tests
