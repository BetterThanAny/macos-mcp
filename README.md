# macos-mcp

Expose native macOS capabilities to LLM agents via the [Model Context Protocol](https://modelcontextprotocol.io).

A single Bun + TypeScript process that wraps battle-tested macOS CLI utilities (`mdfind`, `pbpaste`, `pbcopy`, `shortcuts`) and serves them as MCP tools over stdio. No Xcode, no entitlements dance, no native compilation.

## Tools

| Tool | What it does | Backed by |
|------|--------------|-----------|
| `spotlight_search` | Search files & metadata via Spotlight | `mdfind` |
| `clipboard_read` | Read clipboard text | `pbpaste` |
| `clipboard_write` | Replace clipboard text | `pbcopy` |
| `shortcuts_list` | List installed user Shortcuts | `shortcuts list` |
| `shortcuts_run` | Run a named Shortcut with stdin input | `shortcuts run` |

More tools (Calendar, Reminders, Messages, screencapture, window/app control, Live Text OCR) are on the roadmap — see `PLAN.md`.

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

Spawns the server as a subprocess, lists tools, and round-trips the clipboard, Spotlight, and Shortcuts tools. Exits non-zero on any failure.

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
- **`destructiveHint`** is set on `clipboard_write` and `shortcuts_run` so MCP clients can surface appropriate confirmation UI.

## License

MIT
