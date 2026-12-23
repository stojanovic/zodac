import Lean
import Semantics
import Translate.Render

/-!
Elaborates Lean text on top of an environment that is already loaded, so many mutants share one process and one copy of
the toolchain. Nothing here proves anything: a theorem keeps its statement and loses its proof.
-/

open Lean Elab

namespace PropertyRun

inductive Keep where
  /-- A generated module: only what evaluation needs, so no encoder lemma, no instance proven with one, no `__ast`
  constant and no `table`. -/
  | definitions
  /-- A property file: every theorem's proof is replaced by `sorry` before it is elaborated. -/
  | statements

private def declarationName (stx : Syntax) : Name :=
  (stx.find? (·.isOfKind ``Parser.Command.declId)).elim .anonymous (·[0].getId)

/-- An instance that only the translation proofs use, and that is itself proven with the encoder lemmas. -/
private def isProofInstance (decl : Syntax) : Bool :=
  decl.isOfKind ``Parser.Command.instance &&
    (decl.find? fun s => s.isIdent && [`EncodeNotNull, `EqualsEncode].contains s.getId).isSome

private partial def keep (mode : Keep) (stx : Syntax) : Option Syntax := do
  -- `set_option … in` and `open … in` hold the command they apply to.
  if stx.isOfKind ``Parser.Command.in then return stx.setArg 2 (← keep mode stx[2])
  unless stx.isOfKind ``Parser.Command.declaration do return stx
  let decl := stx[1]
  if decl.isOfKind ``Parser.Command.example then none
  let name := (declarationName stx).toString
  match mode with
  | .definitions =>
    if decl.isOfKind ``Parser.Command.theorem || isProofInstance decl || name.endsWith "__ast" || name == "table" then none
    else stx
  | .statements =>
    unless decl.isOfKind ``Parser.Command.theorem do return stx
    let sorry_ := mkNode ``Parser.Term.sorry #[mkAtom "sorry"]
    let suffixes := mkNode ``Parser.Termination.suffix #[mkNullNode, mkNullNode]
    let value := mkNode ``Parser.Command.declValSimple #[mkAtom ":=", sorry_, suffixes, mkNullNode]
    stx.setArg 1 (decl.setArg 3 value)

private def withoutImports (text : String) : String :=
  "\n".intercalate ((text.splitOn "\n").map fun line => if line.startsWith "import " then "" else line)

def options : Options :=
  ({} : Options) |>.set `linter.all false |>.set `Elab.async false |>.set `warn.sorry false

/-- The environment after the text, or the first error. The import lines are blanked: `env` must already hold them. -/
def elaborate (env : Environment) (label text : String) (mode : Keep) : IO (Except String Environment) := do
  let input := Parser.mkInputContext (withoutImports text) label
  let mut state := Command.mkState env {} options
  let mut parser : Parser.ModuleParserState := {}
  repeat
    let scope := state.scopes.head!
    let context := { env := state.env, options := scope.opts, currNamespace := scope.currNamespace, openDecls := scope.openDecls }
    let (stx, parser', messages) := Parser.parseCommand input context parser state.messages
    let pos := parser.pos
    parser := parser'
    state := { state with messages }
    if Parser.isTerminalCommand stx then break
    let some stx := keep mode stx | continue
    let command : Command.Context :=
      { cmdPos := pos, fileName := label, fileMap := input.fileMap, snap? := none, cancelTk? := none }
    match ← (((Command.elabCommand stx) command).run state).toIO' with
    | .ok (_, next) => state := next
    | .error e => return .error (← e.toMessageData.toString)
    if state.messages.hasErrors then break
  if let some message := state.messages.toList.find? (·.severity == .error) then
    return .error s!"{label}:{message.pos.line}: {← message.data.toString}"
  return .ok state.env

end PropertyRun
