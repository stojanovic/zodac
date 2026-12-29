import Drt.Main
import PropertyCheck.Main
import PropertyRun.Main
import StatementCheck.Main
import Translate.Main

/-!
`zodac-lean <command> <argument>...`: everything Zodac runs in Lean, as one program, because each program holds a whole copy
of Lean. A process runs one command, and each command's own file says what it reads and prints.
-/

unsafe def main : List String → IO UInt32
  | "translate" :: args => Translate.main args
  | "check-statements" :: args => StatementCheck.main args
  | "check-properties" :: args => PropertyCheck.main args
  | "drt-eval" :: args => Drt.main args
  | "property-run" :: args => PropertyRun.main args
  | _ => do
    IO.eprintln "usage: zodac-lean translate | check-statements | check-properties | drt-eval | property-run <argument>..."
    return 2
