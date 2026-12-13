# The scoped checks used by implementer agents during an /agent-plan run.
# They are the ONLY verification commands those agents can run: parallel
# implementers share one working tree, so a repo-wide `pnpm test` or `pnpm lint`
# would show them each other's half-finished work. Repo-wide checks belong to
# the gate agent at wave boundaries and at the end of the run.
#
#   make step-test FILES="packages/codec/src/codec.ts lean/Semantics/Eval.lean"
#   make step-test FILES="..." DRY_RUN=1    # print the resolved runs only
#   make step-check FILES="<every file the step created or modified>"   # oxfmt + oxlint + tsc + lake + word blocklist, for exactly those files

.PHONY: step-test step-check

step-test:
	@if [ -z "$(FILES)" ]; then \
		echo 'Usage: make step-test FILES="packages/codec/src/codec.ts lean/Semantics/Eval.lean"'; \
		exit 2; \
	fi
	@node .claude/scripts/resolve-step-test.mjs $(if $(DRY_RUN),--dry-run) $(FILES)

step-check:
	@if [ -z "$(FILES)" ]; then \
		echo 'Usage: make step-check FILES="packages/codec/src/codec.ts packages/codec/tests/codec.test.ts"'; \
		exit 2; \
	fi
	@node .claude/scripts/step-check.mjs $(FILES)
