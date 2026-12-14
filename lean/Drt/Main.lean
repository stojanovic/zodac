import Drt.Eval

/-!
`drt-eval <ast.json>`: reads one request per stdin line and writes one reply line per request,
`{"ok":<value>}` or `{"error":"<message>"}`. Exit 0 at end of input, 2 on a usage or load error.
-/

private partial def serve (m : Ast.Module) (stdin stdout : IO.FS.Stream) : IO Unit := do
  let line ← stdin.getLine
  -- `getLine` returns "" only at end of input; an empty line still carries its newline.
  if line.isEmpty then return
  unless line.toList.all Char.isWhitespace do
    stdout.putStrLn (Drt.answer m line)
    stdout.flush
  serve m stdin stdout

def main (args : List String) : IO UInt32 := do
  let [astPath] := args
    | IO.eprintln "usage: drt-eval <ast.json>"
      IO.eprintln "drt-eval: expected exactly one argument"
      return 2
  match ← (Ast.Module.load astPath).toBaseIO with
  | .error e =>
    IO.eprintln s!"drt-eval: {e}"
    return 2
  | .ok m =>
    serve m (← IO.getStdin) (← IO.getStdout)
    return 0
