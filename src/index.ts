#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerSpotlightTools } from "./tools/spotlight.ts";
import { registerShortcutsTools } from "./tools/shortcuts.ts";
import { registerCalendarTools } from "./tools/calendar.ts";
import { registerRemindersTools } from "./tools/reminders.ts";
import { registerScreenCaptureTools } from "./tools/screencapture.ts";
import { registerBrowserTools } from "./tools/browser.ts";
import { registerMailTools } from "./tools/mail.ts";

const server = new McpServer(
  {
    name: "macos-mcp",
    version: "0.1.0",
  },
  {
    capabilities: { tools: {} },
    instructions:
      "Native macOS capabilities exposed as MCP tools. " +
      "Covers Spotlight file search, Shortcuts, Calendar, Reminders, screencapture, and Vision OCR. " +
      "Destructive tools (shortcuts_run, calendar_create_event, reminders_create, screencapture) modify state. " +
      "Calendar/Reminders trigger a TCC Automation prompt; screencapture requires Screen Recording permission.",
  },
);

registerSpotlightTools(server);
registerShortcutsTools(server);
registerCalendarTools(server);
registerRemindersTools(server);
registerScreenCaptureTools(server);
registerBrowserTools(server);
registerMailTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
