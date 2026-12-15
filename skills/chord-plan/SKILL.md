---
name: chord-plan
description: 只做方案与验收设计 / Plan without implementation
disable-model-invocation: true
---

# chord-plan

Inspect the request and relevant interfaces without changing files. State the current behavior with paths, desired outcome and uncertainties. Compare the simplest two viable designs against the same constraints. Recommend one, split it into independently verifiable steps with acceptance checks and rollback points. Consult chord_roles for role assignments. End with the proposed plan, without implementation or delegation.

Use the tools with their exposed names (including a dsh_ prefix if present). If Chord tools are unavailable, explain the missing capability and stop. Reply in the user's language.
