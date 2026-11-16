---
inclusion: always
---

# Testing

- Vitest, always run once (`--run`). Property-based tests use fast-check.
- Apply the `jl-test-philosophy` skill: every test must buy confidence in a behavior, risk, or contract. No tests for trivial getters and no snapshots of large objects.
- Tests live in each package's `test/` directory. `*.test.ts` holds example-based tests; `*.property.test.ts` holds property tests.

## Property-based testing

- Every correctness property in a spec's design gets exactly one property test. Tag it with a comment naming the spec and the property, for example `// core-sdk Property 3: pan sign matches relative bearing`.
- Generators produce valid domain values only (finite coordinates inside scene bounds, non-degenerate walls), unless the property is about rejecting invalid input.
- Use the fast-check default of 100 runs unless the design states otherwise. When a property fails, record the seed and counterexample in the report, and add the counterexample as a fixed regression example once the bug is fixed.
- Never weaken a property to make it pass. If a property looks wrong, stop and raise it with the owner.

## What to test where

- Core pure modules: property tests for invariants, example tests for representative scenes and edge cases.
- Core adapters (Web Audio, Canvas): test the pure mapping they consume. Do not build large browser-API mocks. Browser behavior is checked manually with a short checklist in the relevant spec.
- Apps: test app rules (noise meter, wraith pursuit, CSV parsing, threshold detection) as pure functions. UI wiring is verified manually.
