import Lean

/-! An initializer that announces itself, so a test can see whether a tool ran it. Nothing else imports this module. -/

namespace PropertyFixtures.Hook

initialize IO.eprintln "initializer ran"

theorem accepted (n : Nat) : n = n := rfl

end PropertyFixtures.Hook
