# Review and Fix Report

## Changes
- Hardened screenshot output path handling by checking the realpath of the parent directory against allowed temp roots, blocking temp-directory symlink escapes.
- Reset OCR `ensurePromise` after compile failures so later calls in the same process can retry.
- Changed calendar event filtering to interval overlap semantics so events spanning the query window are included.

## Verification
- `bun run typecheck` passed.
- Worker smoke test `MACOS_MCP_SKIP_AE=1 MACOS_MCP_SKIP_CAPTURE=1 bun run smoke` passed.
- `git diff --check` passed.

## Remaining
- Full macOS Calendar and screenshot runtime behavior still depends on local TCC permissions and was not exercised interactively.
