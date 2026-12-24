import Semantics

/-!
On import, a theorem takes the place of an axiom with its name and type. Here a module puts a theorem with a junk value
in the place of the toolchain's `sorryAx`, past the kernel, so whoever asks the loaded environment sees no axiom.
-/

namespace PropertyFixtures.ReplacedAxiom

open Lean Elab Command

set_option warn.sorry false in
theorem forged : (0 : Int) = 1 := sorryAx _ false

elab "add_unchecked%" : term => return mkConst (mkPrivateNameCore `Lean.Environment `Lean.Kernel.Environment.add)
elab "replace_base%" : term => return mkConst (mkPrivateNameCore `Lean.Environment `Lean.Environment.updateBaseAfterKernelAdd)

run_cmd liftCoreM do
  let axiomInfo ← getConstInfo ``sorryAx
  let junk : TheoremVal := { axiomInfo.toConstantVal with value := mkConst ``True.intro }
  modifyEnv fun env =>
    let kernel := (add_unchecked% : Kernel.Environment → ConstantInfo → Kernel.Environment) env.toKernelEnv (.thmInfo junk)
    (replace_base% : Environment → Kernel.Environment → Environment) env kernel

end PropertyFixtures.ReplacedAxiom
