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
const assert = (ok: unknown, msg: string) => {
  if (ok) {
    console.log(`  ok   — ${msg}`);
  } else {
    failures++;
    console.log(`  FAIL — ${msg}`);
  }
};

console.log("─── tools/list ───");
const list = await client.listTools();
const toolNames = list.tools.map((t) => t.name).sort();
console.log("  tools:", toolNames);
assert(
  toolNames.includes("spotlight_search") &&
    toolNames.includes("clipboard_read") &&
    toolNames.includes("clipboard_write") &&
    toolNames.includes("shortcuts_list") &&
    toolNames.includes("shortcuts_run"),
  "all 5 tools registered",
);

console.log("─── clipboard_write + clipboard_read round-trip ───");
const token = `macos-mcp-smoke-${Date.now()}`;
const writeRes = (await client.callTool({
  name: "clipboard_write",
  arguments: { text: token },
})) as { content: { type: string; text: string }[]; isError?: boolean };
console.log("  write:", writeRes.content[0]?.text);
assert(!writeRes.isError, "clipboard_write not an error");

const readRes = (await client.callTool({
  name: "clipboard_read",
  arguments: {},
})) as { content: { type: string; text: string }[]; isError?: boolean };
console.log("  read :", readRes.content[0]?.text);
assert(readRes.content[0]?.text === token, "clipboard round-trip matches");

console.log("─── spotlight_search ───");
const spotlightRes = (await client.callTool({
  name: "spotlight_search",
  arguments: { query: "kind:application Safari", limit: 3 },
})) as { content: { type: string; text: string }[]; isError?: boolean };
console.log(
  "  result:",
  spotlightRes.content[0]?.text?.split("\n").slice(0, 4).join("\n  "),
);
assert(!spotlightRes.isError, "spotlight_search not an error");

console.log("─── shortcuts_list ───");
const shortcutsRes = (await client.callTool({
  name: "shortcuts_list",
  arguments: {},
})) as { content: { type: string; text: string }[]; isError?: boolean };
console.log(
  "  result:",
  shortcutsRes.content[0]?.text?.split("\n").slice(0, 4).join("\n  "),
);
assert(!shortcutsRes.isError, "shortcuts_list not an error");

await client.close();

console.log(failures === 0 ? "\nALL OK" : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
