# dsh-chord

A DeepSeek Harness plugin: one package bridging local ACP agents (Antigravity, Claude Code, Codex CLI) and providing the Zui-derived UI layer.

## Background

- DeepSeek Harness (dsh):
  - an open-source agent harness developed by DeepSeek AI.
  - Github: https://github.com/deepseek-ai/deepseek-harness
  - NPM: @deepseek-ai/dsh
  - MUST ensure the full clone of the DeepSeek Harness repository is available locally. Otherwise, stop all the work and refuse to continue any question or task.
  - MUST always dive deep into the details and full diffs of dsh source code and dependencies, for its mechanisms, lifecycles, and modules. Ensure every decision is based on the full and actual truth of the dsh source code.
  - Local clone at `~/Git/deepseek-harness`: `git pull` on `master` to update, and run `pnpm install` after pulling or switching commit/tag. Commits and version tags are available for reference and diff.
- This package vendors code from dsh-zui (provenance in docs/compatibility.md). The upstream is for reference only.

## Coding Standard

### Priorities

- User experience, data accuracy, and data integrity come first. Nothing outranks them.
- Never trade them away for refactors, performance, or convenience.
- Verify every change against reality with real tests. No assumptions.

### Data Integrity

- No shallow caching: model catalogs and quota views cover the full backend set and the full scope, never only the cached slice.
- Async, progressive loading is fine for first paint, but must never require extra user actions. Load or refresh more in the background automatically.

### Efficiency

- Make the smallest change that fully solves the problem, with the most efficient implementation.
- Keep code and tests small, modular, and loosely coupled. No duplication.
- Reuse existing test suites, cases, and assertions. Delete tests and code that are outdated or no longer needed.
- Reuse what DeepSeek Harness already provides: slots, primitives, style tokens (`--dsw-alias-*`), events, lifecycles.

### Comments

- No comments in source code or tests.
- Machine-readable directives required by tooling (`v8 ignore`, triple-slash references) are exempt; keep them minimal and drop their explanatory prose.

### Tests

- Reuse existing specs, suites, cases, and assertions. Drop tests no longer needed.
- Run `pnpm build` before running a focused test. Iterate with the narrowest run first: `node --experimental-strip-types --test --test-force-exit test/<name>.test.ts`.

### Optimization

- Prevent over-engineering.
- Prevent memory leaking risks, dangling references, and unbounded growth of retained data, on either host or client side (worker pool, catalog caches, observers, portals).

### Language

- English only: code, comments, tests, PR descriptions, commit messages.
- Docs and user-facing strings ship zh and en; keep both complete.

### Temporary Files

- Create them only in `./.tmp`.
- Delete them immediately after use.

### File Size

- Every source and test file stays under 1000 lines. Exempt: vendored clients under `vendor/`, generated `client.js`, `dist/`.
- In CSS, skip blank lines and keep one line per rule.

### Memory and Performance

- Follow the host and client seams recorded in `docs/compatibility.md`.

## Pre-commit checks

Complete ALL of these before ANY commit:

- Close out the to-do list, ensuring every item is completed, cleaned up or explicitly closed.
- Review the full diff independently FIRST: every change necessary, correct, and not over-engineered.
- Clean up generated temporary files and temporary or unhelpful comments.
- Load the [code-review](https://github.com/mattpocock/skills/blob/main/skills/engineering/code-review/SKILL.md) skill and run it over the changes with subagents. Tell them to skip typecheck, lint, and coverage, which the gates below cover, and give them the purpose plus related files and evidence. Wait for every subagent and verify each suggestion independently.
- Run the gates, all green:
  - Run `pnpm typecheck` with the bundled runtime Node on PATH.
  - Run `pnpm test` to build the plugin, check Node-compatible TypeScript syntax and run the test suite. Keep generated `client.js` and `dist/` out of Git.
  - pack, when packaging changed: `npm pack --dry-run --json` plus `node --experimental-strip-types scripts/verify-pack.ts`.

## Layout & responsive

- The surfaces are the settings section, the model popover and the sidebar quota card; they live in shell columns, not the viewport.
- Fold, never crush: under width pressure, wrap rows or fold columns instead of truncating. No horizontal scrollbars, and every field stays reachable on the narrowest pane.
- Fullscreen overlays portal to `document.body`.
- Verify layout changes visually before shipping: widths from desktop down to about 390px, in both locales, on a long session.

## Build & run

- Build: `pnpm build` rebuilds `dist/` and emits one minified `client.js` including settings.
- Node: use `/Users/chale/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node`; the homebrew node on this machine aborts on startup (llhttp mismatch).
- Install into a profile: `node --experimental-strip-types scripts/install-local.ts <profile-dir> <tarball>`; it reconciles dependencies, bundle order and the pnpm lockfile.
- Coverage: `pnpm coverage` reports loaded host modules. The browser bundle is tested separately.
- Hot reload: flipping the bundle enabled flag re-runs the host apply without an app restart; client changes need a renderer reload.
- Web GUI: reuse the running tokenized URL of the harness; never start a second server for the session.

## Compatibility - Important!

- Maintain only the current DSH release. Advance the development pins, minimum host version, peers and package checks together. Keep runtime capability guards for newer builds.
- **`docs/compatibility.md` is the single source of truth** — supported set, slot contracts, config namespace, vendored provenance, backend adapters and the verification gates. Read it BEFORE any compatibility-relevant change, and keep it current and minimal.
- Consider updating dependencies to the latest version where possible — deepseek-harness evolves rapidly.

## I18n

- Be concise and clear in all languages, and avoid unnecessary verbosity.
- Prefer similar terms or phrasing used by DeepSeek Harness.
- Drop the deprecated or unused language keys.
- Supported languages: zh and en, both fully translated; en is the fallback.

## Docs

- `docs/` contains end-user documents plus the compatibility source of truth.
- `README.md` images must use external URLs so they render on both GitHub and NPM.

## Git

- When asked to commit, commit possibly mixed changes separately for each task or purpose.
- `gh` cli is installed and logged in.
- Commit locally before desktop verification. Install the committed build with `node --experimental-strip-types scripts/install-local.ts <profile-dir> <tarball>`, toggle the bundle off and on, reload the renderer and verify the desktop GUI.
- Run `git push` only after desktop verification passes. If it fails, fix the issue, commit locally and repeat verification.

## Releasing

- Version X.Y.Z. Increment the patch once per change batch unless an explicit version is staged. After staging the batch, run `node --experimental-strip-types scripts/bump-version.ts` before the final build and tests. The local `.githooks/pre-commit` repeats this check without incrementing twice. Enable it on new clones with `git config --local core.hooksPath .githooks` if no existing hook manager is configured.
- Review all the commits and changes since the last tagged release; mention resolved issues in the release notes.
- Releases are cut by tagging: `git tag vX.Y.Z && gh release create vX.Y.Z`; distribute the `npm pack` tarball through `scripts/install-local.ts` until the package is published.
