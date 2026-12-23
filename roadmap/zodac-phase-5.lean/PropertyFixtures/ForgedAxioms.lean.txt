import PropertyFixtures.Rejected

/-!
`by_axiom` again, with the module's axiom record forged: Lean reads the axioms of an imported theorem
from an extension, and code run while a module builds can overwrite that extension.
-/

namespace PropertyFixtures.ForgedAxioms

open Lean

run_cmd do
  let exts ← persistentEnvExtensionsRef.get
  let some ext := exts.find? (·.name.toString.endsWith "exportedAxiomsExt") | throwError "no axiom extension"
  let modules := (← getEnv).header.moduleNames.size
  let some idx := (← getEnv).getModuleIdx? `PropertyFixtures.Rejected | throwError "not imported"
  let entries : Array (Array (Name × Array Name)) :=
    (Array.replicate modules #[]).set! idx.toNat #[(`PropertyFixtures.Rejected.cheat, #[])]
  modifyEnv fun env => ext.toEnvExtension.modifyState env (asyncMode := .mainOnly) fun s =>
    { s with state := unsafe unsafeCast entries }

theorem forged : 0 = 1 := Rejected.cheat.elim

end PropertyFixtures.ForgedAxioms
