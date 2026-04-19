#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerSpotlightTools } from "./tools/spotlight.ts";
import { registerClipboardTools } from "./tools/clipboard.ts";
import { registerShortcutsTools } from "./tools/shortcuts.ts";
import { registerCalendarTools } from "./tools/calendar.ts";
import { registerRemindersTools } from "./tools/reminders.ts";

const server = new McpServer(
  {
    name: "macos-mcp",
    version: "0.1.0",
  },
  {
    capabilities: { tools: {} },
    instructions:
      "Native macOS capabilities exposed as MCP tools. " +
      "Covers Spotlight file search, clipboard read/write, Shortcuts execution, Calendar, and Reminders. " +
      "Destructive tools (clipboard_write, shortcuts_run, calendar_create_event, reminders_create) modify system state. " +
      "Calendar and Reminders tools trigger a TCC permission prompt on first use.",
  },
);

registerSpotlightTools(server);
registerClipboardTools(server);
registerShortcutsTools(server);
registerCalendarTools(server);
registerRemindersTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
