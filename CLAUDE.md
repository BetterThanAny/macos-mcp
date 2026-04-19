# CLAUDE.md — macos-mcp

This is an MCP server that bridges macOS CLI utilities to LLM agents. Bun + TypeScript.

## Project-specific rules

### Architecture
- **One MCP server, stdio-only.** No HTTP. Clients spawn it as a subprocess.
- **Tools live under `src/tools/<group>.ts`** and are registered via a `registerXxxTools(server)` function called from `src/index.ts`. New tool groups follow this pattern.
- **Shell via `Bun.$`.** Always parameter-interpolate user input (`$\`cmd ${arg}\``) — never string-concatenate. Interpolation is safe against shell injection.
- **Never let the shell throw.** Wrap every shell call in `runShell($\`...\`)` from `src/utils/exec.ts` — it sets `.quiet().nothrow()` and normalises the result.
- **Tool results**: use `textContent(...)` for success and `errorContent(...)` for errors. Both live in `src/utils/exec.ts`.
- **Destructive tools** (anything that modifies filesystem, Calendar, Reminders, Shortcuts, Messages) MUST set `annotations: { destructiveHint: true }` in `registerTool`.

### API
- Use `server.registerTool(name, config, cb)` — **not** the deprecated `server.tool(...)`.
- `inputSchema` is a Zod **raw shape** (object of Zod schemas), not a `z.object(...)`.
- Tool names are `snake_case`, grouped by prefix: `spotlight_*`, `shortcuts_*`, `calendar_*`, `reminders_*`, ...

### Swift helpers
- Put stand-alone Swift sources under `src/resources/*.swift`.
- **Import them as text via Bun**: `import SRC from "../resources/x.swift" with { type: "text" };`. The ambient type declaration lives in `src/resources/assets.d.ts`. This is what makes `bun build --compile` self-contained — the Swift source is bundled into the binary.
- Prefer compiled binaries (`swiftc -O`) over `swift <file>` at runtime — 5× faster (2 s vs 10 s).
- Cache compiled binaries in **`~/Library/Caches/macos-mcp/`**, not a project-local path — npm-global installs live in read-only dirs. Pattern: diff source content, recompile if changed (`ensureOcrBin` in `src/tools/screencapture.ts` is the reference).
- Binaries are arm64 / x86_64 specific; don't ship them. The source is what's shipped, recompiled on first use.

### JXA / AppleScript tools
- Prefer **JXA** (`osascript -l JavaScript`) over AppleScript — JS string interpolation is easier to make safe.
- Use `runJXA(script, { timeoutMs })` from `src/utils/applescript.ts`. **Always set a timeout** for anything going through Apple Events — `CalendarAgent` cold-start can exceed 60 s.
- Never concat user input into JXA scripts. Use `jxaLit(value)` to embed strings/numbers/booleans — it goes through `JSON.stringify` which is safe against JS injection.
- Call `looksLikePermissionError(stderr)` on non-zero exit and append the permission hint (see `calendar.ts` / `reminders.ts` for the pattern).
- Timeouts kill the `osascript` child via SIGTERM then SIGKILL — server stays responsive even if an agent wedges.

### Testing
- After adding/changing a tool, update `test/smoke.ts` and run `bun run test/smoke.ts` — must exit 0.
- Run `bunx tsc --noEmit` before declaring anything done.
- For new system-permission tools (TCC-gated: Messages, Mail, Calendar, Reminders, Contacts, Screen Recording), document the first-run authorization flow in the README.

### What NOT to do here
- Don't add Express / HTTP / SSE transports — stdio only.
- Don't depend on native npm modules or Node-gyp — Bun + shell only.
- Don't shell out via `exec`/`child_process` — always `Bun.$` or `Bun.spawn`.
- **Do not** introduce Xcode projects, `.xcodeproj`, or anything requiring an Xcode build. Stand-alone Swift scripts runnable via `swift <file>` or `swiftc -O <file> -o bin` (Command Line Tools only) **are allowed** for APIs unavailable to shell / osascript (e.g. Vision OCR). See `src/resources/ocr.swift` for the pattern: argv-driven, single file, no external deps, compiled lazily to `.cache/` on first use.

## Bun tips (kept from `bun init`)

- Use `bun <file>` instead of `node <file>`.
- Use `bun test` instead of jest/vitest.
- Use `bun install` / `bun add` instead of npm/yarn/pnpm.
- Use `bunx <pkg>` instead of `npx`.
- `Bun.$` for shell, `Bun.spawn` for piped processes.
- `bun:sqlite` if we ever need local persistence.
- Bun auto-loads `.env`, don't use `dotenv`.

## Handy commands

```sh
bun run src/index.ts       # run the MCP server on stdio (for manual piping)
bun run test/smoke.ts      # end-to-end test of all tools
bun run inspect            # open MCP Inspector in a browser
bunx tsc --noEmit          # strict typecheck
```
