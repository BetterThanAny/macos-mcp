#!/usr/bin/env bun
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: "bun",
  args: ["run", "src/index.ts"],
});
const client = new Client({ name: "smoke", version: "0.1.0" });
await client.connect(transport);

let failures = 0;
let warnings = 0;
const assert = (ok: unknown, msg: string) => {
  if (ok) {
    console.log(`  ok   — ${msg}`);
  } else {
    failures++;
    console.log(`  FAIL — ${msg}`);
  }
};
const assertOrPermission = (
  ok: unknown,
  text: string | undefined,
  msg: string,
) => {
  if (ok) {
    console.log(`  ok   — ${msg}`);
    return;
  }
  if (text && /grant .* access|not authorized|permission/i.test(text)) {
    warnings++;
    console.log(`  warn — ${msg} (TCC permission not granted; first-run expected)`);
    return;
  }
  failures++;
  console.log(`  FAIL — ${msg}`);
};

type ToolCall = { content: { type: string; text: string }[]; isError?: boolean };

console.log("─── tools/list ───");
const list = await client.listTools();
const toolNames = list.tools.map((t) => t.name).sort();
console.log("  tools:", toolNames);
const expected = [
  "calendar_create_event",
  "calendar_list_events",
  "clipboard_read",
  "clipboard_write",
  "reminders_create",
  "reminders_list",
  "shortcuts_list",
  "shortcuts_run",
  "spotlight_search",
];
assert(
  expected.every((n) => toolNames.includes(n)),
  `all ${expected.length} tools registered`,
);

console.log("─── clipboard_write + clipboard_read round-trip ───");
const token = `macos-mcp-smoke-${Date.now()}`;
const writeRes = (await client.callTool({
  name: "clipboard_write",
  arguments: { text: token },
})) as ToolCall;
console.log("  write:", writeRes.content[0]?.text);
assert(!writeRes.isError, "clipboard_write not an error");

const readRes = (await client.callTool({
  name: "clipboard_read",
  arguments: {},
})) as ToolCall;
console.log("  read :", readRes.content[0]?.text);
assert(readRes.content[0]?.text === token, "clipboard round-trip matches");

console.log("─── spotlight_search ───");
const spotlightRes = (await client.callTool({
  name: "spotlight_search",
  arguments: { query: "kind:application Safari", limit: 3 },
})) as ToolCall;
console.log(
  "  result:",
  spotlightRes.content[0]?.text?.split("\n").slice(0, 4).join("\n  "),
);
assert(!spotlightRes.isError, "spotlight_search not an error");

console.log("─── shortcuts_list ───");
const shortcutsRes = (await client.callTool({
  name: "shortcuts_list",
  arguments: {},
})) as ToolCall;
console.log(
  "  result:",
  shortcutsRes.content[0]?.text?.split("\n").slice(0, 4).join("\n  "),
);
assert(!shortcutsRes.isError, "shortcuts_list not an error");

async function callWithTimeout(
  name: string,
  args: Record<string, unknown>,
  timeoutMs: number,
): Promise<ToolCall | { timedOut: true }> {
  return Promise.race<ToolCall | { timedOut: true }>([
    client.callTool({ name, arguments: args }, undefined, {
      timeout: timeoutMs,
    }) as Promise<ToolCall>,
    new Promise((resolve) =>
      setTimeout(() => resolve({ timedOut: true }), timeoutMs + 2000),
    ),
  ]).catch(() => ({ timedOut: true }) as const);
}

console.log("─── calendar_list_events (next 1h, warn-only) ───");
const calRes = await callWithTimeout(
  "calendar_list_events",
  {
    from: new Date().toISOString(),
    to: new Date(Date.now() + 3600 * 1000).toISOString(),
    limit: 3,
  },
  50000,
);
if ("timedOut" in calRes) {
  warnings++;
  console.log(
    "  warn — calendar_list_events timed out (macOS CalendarAgent cold start; expected on first run)",
  );
} else {
  console.log(
    "  result:",
    calRes.content[0]?.text?.split("\n").slice(0, 3).join("\n  "),
  );
  assertOrPermission(
    !calRes.isError,
    calRes.content[0]?.text,
    "calendar_list_events callable",
  );
}

console.log("─── reminders_list (warn-only) ───");
const remRes = await callWithTimeout("reminders_list", { limit: 5 }, 25000);
if ("timedOut" in remRes) {
  warnings++;
  console.log("  warn — reminders_list timed out");
} else {
  console.log(
    "  result:",
    remRes.content[0]?.text?.split("\n").slice(0, 3).join("\n  "),
  );
  assertOrPermission(
    !remRes.isError,
    remRes.content[0]?.text,
    "reminders_list callable",
  );
}

await client.close();

const suffix = warnings > 0 ? ` (${warnings} warning(s))` : "";
console.log(failures === 0 ? `\nALL OK${suffix}` : `\n${failures} FAILURE(S)${suffix}`);
process.exit(failures === 0 ? 0 : 1);
