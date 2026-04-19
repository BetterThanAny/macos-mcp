#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerSpotlightTools } from "./tools/spotlight.ts";
import { registerClipboardTools } from "./tools/clipboard.ts";
import { registerShortcutsTools } from "./tools/shortcuts.ts";

const server = new McpServer(
  {
    name: "macos-mcp",
    version: "0.1.0",
  },
  {
    capabilities: { tools: {} },
    instructions:
      "Native macOS capabilities exposed as MCP tools. " +
      "Covers Spotlight file search, clipboard read/write, and Shortcuts execution. " +
      "Some tools (clipboard_write, shortcuts_run) modify system state.",
  },
);

registerSpotlightTools(server);
registerClipboardTools(server);
registerShortcutsTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
