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

- macOS 14+ (tested on macOS 26, arm64)
- Command Line Tools (`xcode-select --install`) — provides `swiftc` for Vision OCR and `osascript` (built-in). **Not** full Xcode.
- **Bun** ≥ 1.3 — only if you run from source. The compiled binary includes its own Bun runtime.

## Install — three ways

### A. Single binary (recommended for end users)

Download the binary **and its `.sha256` checksum** from GitHub Releases, verify, then put on your `$PATH`:

```sh
# Download both artifacts
curl -L -o macos-mcp       https://github.com/BetterThanAny/macos-mcp/releases/latest/download/macos-mcp
curl -L -o macos-mcp.sha256 https://github.com/BetterThanAny/macos-mcp/releases/latest/download/macos-mcp.sha256

# Verify the checksum — must print "macos-mcp: OK"
shasum -a 256 -c macos-mcp.sha256

# Install
chmod +x macos-mcp
mv macos-mcp /usr/local/bin/macos-mcp
```

**Always verify the checksum before running**: the binary isn't code-signed with an Apple Developer ID, so macOS Gatekeeper can't attest provenance for you. A tampered binary could do anything your user account can — the checksum is the only integrity guarantee.

The binary is ~62 MB (Bun runtime + TS + inlined Swift OCR source). No Bun install needed. First OCR call will compile the embedded Swift source once into `~/Library/Caches/macos-mcp/ocr` (~4 s).

### B. From source via Bun

```sh
git clone https://github.com/BetterThanAny/macos-mcp
cd macos-mcp
bun install
bun run src/index.ts    # stdio MCP server
```

### C. Build the binary yourself

```sh
bun install
bun run build           # writes dist/macos-mcp
./dist/macos-mcp        # run it
```

## Connect from Claude Code

Use the built-in CLI — safer than hand-editing JSON:

```sh
# Binary install:
claude mcp add --scope user macos /usr/local/bin/macos-mcp

# From source:
claude mcp add --scope user macos bun run /absolute/path/to/macos-mcp/src/index.ts
```

Check with `claude mcp list` (should show `✓ Connected`) and `/mcp` inside any Claude Code session.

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

## Uninstall (clean removal)

This project writes to exactly two places on your machine. To remove everything:

```sh
# 1. Unregister from Claude Code (if you added it there)
claude mcp remove --scope user macos

# 2. Delete the compiled Swift helper cache
rm -rf ~/Library/Caches/macos-mcp

# 3. Delete the binary or the source checkout
rm -f /usr/local/bin/macos-mcp              # if you installed the binary
rm -rf /path/to/macos-mcp                   # if you cloned from source

# 4. (Optional) revoke the TCC permissions this server asked for
#    System Settings → Privacy & Security →
#      Automation  → uncheck Calendar / Reminders / Mail / Safari / Chrome for your launching app
#      Screen Recording → uncheck your launching app
```

That's everything. No entries in `~/.config`, no launch daemons, no plists, no network callbacks. Ephemeral screenshots land in `/tmp/macos-mcp-*.png` and are auto-deleted on reboot (and by `screenshot_ocr` by default).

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
