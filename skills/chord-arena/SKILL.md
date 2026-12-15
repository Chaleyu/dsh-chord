---
name: chord-arena
description: 并行比较独立方案 / Compare independent proposals
disable-model-invocation: true
---

# chord-arena

Read chord_roles. Select two distinct configured roles with compatible non-writing briefs. If fewer exist, compare alternatives locally. Otherwise start each through subagent_chord in the background with an independent read-only prompt, the same constraints and acceptance criteria. Keep proposals blind to one another. Wait for native completion notifications, do not poll. Compare evidence, complexity, cost, failure modes and reversibility. Resolve disagreements with a small read-only check. Recommend one approach without editing files.

Use the tools with their exposed names (including a dsh_ prefix if present). If Chord tools are unavailable, explain the missing capability and stop. Reply in the user's language.
