---
inclusion: always
---

# Project conventions

## Language

- Everything written into this repository is English: code, identifiers, comments, commit messages, branch names, docs, specs, steering, agent and hook files, test names, UI copy, and error messages.
- Chat with the project owner is in Simplified Chinese. Questions, summaries, and status reports in chat are Chinese; anything saved to a file is English.
- Sub-agent briefs and sub-agent reports are English.
- Exception: vendored third-party skills under `.kiro/skills/` keep their upstream text, which may contain non-English examples.

## Code

- Make the smallest change that fully solves the task (the `jl-ponytail` skill). Never trade away safety, accessibility, error handling, or agreed boundaries to save lines.
- Named exports only. One concept per module.
- Pure functions for math. No hidden global state in the core.
- Units are explicit in names or TSDoc: meters, seconds, radians, linear gain. Never mix degrees and radians in one API.
- Imported `.echocore.json`, CSV, and SVG are untrusted input. Validate at the boundary, report invalid data in plain language, never `eval`, and never inject imported text as HTML.
- Comments explain why, not what. Every public core API has TSDoc.

## Git

- Conventional Commits in English: `feat(core): ...`, `fix(echo-crypt): ...`, `test(core): ...`, `docs: ...`.
- `main` stays green: typecheck and tests pass before merge.

## Documentation

Use the `jl-doc-steward` skill to create or sync README, ADRs, and architecture docs. Docs describe what the code does today.
