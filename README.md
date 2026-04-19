# macos-mcp

Expose native macOS capabilities to LLM agents via the [Model Context Protocol](https://modelcontextprotocol.io).

A single Bun + TypeScript process that wraps battle-tested macOS CLI utilities (`mdfind`, `shortcuts`, `osascript`) and serves them as MCP tools over stdio. No Xcode, no entitlements dance, no native compilation.

## Tools

| Tool | What it does | Backed by |
|------|--------------|-----------|
| `spotlight_search` | Search files & metadata via Spotlight | `mdfind` |
| `shortcuts_list` | List installed user Shortcuts | `shortcuts list` |
| `shortcuts_run` | Run a named Shortcut with stdin input | `shortcuts run` |
| `calendar_list_events` | List events in a time window | JXA → Calendar.app |
| `calendar_create_event` | Create an event in a named calendar | JXA → Calendar.app |
| `reminders_list` | List reminders (incomplete by default) | JXA → Reminders.app |
| `reminders_create` | Create a reminder with optional due date | JXA → Reminders.app |
| `screencapture` | Capture screen (fullscreen / region) to file | `screencapture -x` |
| `ocr_image` | Run Apple Vision OCR on an image file | Swift + `Vision.framework` |
| `screenshot_ocr` | Capture + OCR in one call (auto-cleanup) | screencapture + Vision |
| `browser_tabs_list` | List open tabs across Safari / Chrome / Arc | JXA |
| `mail_search` | Search Mail.app messages by subject | JXA → Mail.app |

More tools (Messages, window/app control, `osascript_run` escape hatch) are on the roadmap — see `PLAN.md`.

### TCC permissions (Calendar / Reminders)

Calendar and Reminders tools go through Apple Events (`osascript -l JavaScript`) and require the **process that launches this MCP server** (Terminal, iTerm, Claude Code, Cursor, etc.) to have **Automation** permission for those apps. On first call you'll either:

- see a permission prompt — click **OK**, or
- get a `-1743` / `-609` "not allowed" error — grant access in **System Settings → Privacy & Security → Automation → [your terminal / Claude Code] → toggle Calendar / Reminders on**, then retry.

Cold-starting `CalendarAgent` can take **tens of seconds to 2+ minutes** on Macs with many calendars. Subsequent calls are fast. Tool calls have built-in timeouts (45 s for Calendar, 20 s for Reminders) so the server never hangs a client.

### Screen Recording permission (screencapture / screenshot_ocr)

`screencapture` needs **Screen Recording** access for the launching process. Without it, captures silently return a blank/wallpaper-only image (no error). Grant it in **System Settings → Privacy & Security → Screen Recording → [your terminal / Claude Code]**.

### Swift helper (OCR)

The OCR tool is backed by a small Swift program (`src/resources/ocr.swift`) that wraps `VNRecognizeTextRequest`. On first call the MCP server compiles it to `.cache/ocr` with `swiftc -O` (~4 s), then reuses the binary (~2 s per OCR). `.cache/` is git-ignored. This keeps the whole project buildable with just the Command Line Tools — no Xcode project, no build system.

## Requirements

- macOS (tested on macOS 26)
- [Bun](https://bun.sh) ≥ 1.3
- Command Line Tools (`xcode-select --install`) — **not** full Xcode

## Install & run

```sh
bun install
bun run src/index.ts    # runs the MCP server on stdio
```

## Connect from Claude Code

Add an entry to `~/.claude.json` under `mcpServers`:

```json
{
  "mcpServers": {
    "macos": {
      "command": "bun",
      "args": ["run", "/absolute/path/to/macos-mcp/src/index.ts"]
    }
  }
}
```

Restart Claude Code, then run `/mcp` to confirm the `macos` server is connected.

## Connect from Cursor / Windsurf / other MCP clients

Any MCP client that speaks stdio transport works the same way — point it at `bun run src/index.ts`.

## Smoke test

```sh
bun run test/smoke.ts
```

Spawns the server as a subprocess, lists tools, and exercises Spotlight, Shortcuts, Calendar, Reminders, screencapture, and OCR. Exits non-zero on any hard failure (TCC-permission gaps surface as warnings).

Environment toggles (used by CI):

- `MACOS_MCP_SKIP_AE=1` — skip Calendar / Reminders tests (Apple Events / Automation TCC required)
- `MACOS_MCP_SKIP_CAPTURE=1` — skip screencapture test (Screen Recording TCC required)

OCR testing uses a `qlmanage` preview of this README as a fixture and doesn't depend on TCC.

## Continuous integration

GitHub Actions runs typecheck + smoke on `macos-latest` with the two skip flags above set. See `.github/workflows/ci.yml`. Local runs exercise the TCC-gated paths as well.

## Interactive inspection

```sh
bun run inspect
```

Launches the [MCP Inspector](https://github.com/modelcontextprotocol/inspector) in a browser to manually call tools and browse responses.

## Development

```sh
bun run dev          # hot-reload on file change
bun run typecheck    # strict TS typecheck
```

## Design notes

- **stdio-only.** No HTTP/SSE server, no auth, no ports. Clients spawn the process directly.
- **Shell via `Bun.$`.** All shell arguments are parameter-interpolated, so no shell injection on user-supplied strings.
- **No-throw shell.** Every command runs under `.quiet().nothrow()` so non-zero exits become tool errors instead of crashing the server.
- **`destructiveHint`** is set on `shortcuts_run`, `calendar_create_event`, and `reminders_create` so MCP clients can surface appropriate confirmation UI.

## License

MIT
