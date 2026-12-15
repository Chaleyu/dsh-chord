---
name: chord-review
description: 审查当前改动与测试缺口 / Review changes and missing tests
disable-model-invocation: true
---

# chord-review

Stay read-only. Inspect the working tree including staged and untracked files, or the specific change the user names. Review the full scope against the requested behavior. Read chord_roles and, if a non-writing review role exists, use subagent_chord for an independent second pass. Verify each candidate issue locally. Report only actionable findings by severity with locations, reproduction and impact. If none remain, state the untested risks. Do not apply fixes.

Use the tools with their exposed names (including a dsh_ prefix if present). If Chord tools are unavailable, explain the missing capability and stop. Reply in the user's language.
