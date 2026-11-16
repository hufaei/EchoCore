---
inclusion: always
---

# Development workflow

1. **Spec first.** Non-trivial work starts from a spec in `.kiro/specs/<name>/` (requirements, design with correctness properties, tasks). A change to the core's public API or to the `.echocore.json` format updates the `core-sdk` spec first.
2. **Plan and dispatch.** The `dev-planner` agent turns spec tasks into self-contained briefs and dispatches them. It never writes code.
3. **Implement.** An implementer sub-agent completes one task per brief.
4. **Test.** The `test-writer` agent designs and writes tests with `jl-test-philosophy`. Core invariants get property tests.
5. **Review.** The `reviewer` agent reviews every task diff for functional bugs, minimal implementation (`jl-ponytail`), and test value (`jl-test-philosophy`). Blocking findings go back to step 3.
6. **Finish.** When every task has passed review, typecheck and tests are green, and docs are in sync, finish the branch with `jl-finishing-a-development-branch`.

## Definition of done for a task

- The task's acceptance criteria are met.
- `pnpm typecheck` and `pnpm test` pass.
- The reviewer verdict is approve, or the owner explicitly accepts the remaining findings.
- New public core API has TSDoc and matches the spec.
