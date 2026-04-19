#!/usr/bin/env bun
import { $ } from "bun";
import { existsSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const skipCapture = process.env.MACOS_MCP_SKIP_CAPTURE === "1";
const skipAE = process.env.MACOS_MCP_SKIP_AE === "1";
const binary = process.env.MACOS_MCP_BINARY;

const transport = new StdioClientTransport(
  binary
    ? { command: binary, args: [] }
    : { command: "bun", args: ["run", "src/index.ts"] },
);
console.log(
  binary
    ? `\n[smoke] exercising compiled binary: ${binary}\n`
    : `\n[smoke] exercising TS source via 'bun run'\n`,
);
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
  "browser_tabs_list",
  "calendar_create_event",
  "calendar_list_events",
  "mail_search",
  "ocr_image",
  "reminders_create",
  "reminders_list",
  "screencapture",
  "screenshot_ocr",
  "shortcuts_list",
  "shortcuts_run",
  "spotlight_search",
];
assert(
  expected.every((n) => toolNames.includes(n)),
  `all ${expected.length} tools registered`,
);
assert(
  !toolNames.some((n) => n.startsWith("clipboard_")),
  "no clipboard tools registered",
);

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

if (skipAE) {
  console.log("─── calendar / reminders / browser_tabs_list / mail_search: SKIPPED (MACOS_MCP_SKIP_AE=1) ───");
} else {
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

  console.log("─── browser_tabs_list (warn-only) ───");
  const browserRes = await callWithTimeout(
    "browser_tabs_list",
    { browser: "all" },
    35000,
  );
  if ("timedOut" in browserRes) {
    warnings++;
    console.log("  warn — browser_tabs_list timed out");
  } else {
    const text = browserRes.content[0]?.text ?? "";
    console.log("  result:", text.split("\n").slice(0, 4).join("\n  "));
    assertOrPermission(
      !browserRes.isError,
      text,
      "browser_tabs_list callable",
    );
  }

  console.log("─── mail_search (warn-only) ───");
  const mailRes = await callWithTimeout(
    "mail_search",
    { query: "macos-mcp-smoke-nonexistent-subject", limit: 1 },
    50000,
  );
  if ("timedOut" in mailRes) {
    warnings++;
    console.log(
      "  warn — mail_search timed out (large mailbox or TCC not granted)",
    );
  } else {
    const text = mailRes.content[0]?.text ?? "";
    console.log("  result:", text.split("\n").slice(0, 2).join("\n  "));
    assertOrPermission(
      !mailRes.isError,
      text,
      "mail_search callable",
    );
  }
}

console.log("─── ocr_image (qlmanage fixture from README) ───");
const fixturePath = "/tmp/macos-mcp-smoke-README.png";
await rm(fixturePath, { force: true });
await $`qlmanage -t -s 1400 -o /tmp ${import.meta.dir}/../README.md`
  .quiet()
  .nothrow();
const produced = "/tmp/README.md.png";
if (existsSync(produced)) {
  await $`mv ${produced} ${fixturePath}`.quiet().nothrow();
}
if (existsSync(fixturePath)) {
  const ocrRes = (await client.callTool(
    { name: "ocr_image", arguments: { path: fixturePath } },
    undefined,
    { timeout: 60000 },
  )) as ToolCall;
  const text = ocrRes.content[0]?.text ?? "";
  console.log(
    "  result:",
    text.split("\n").slice(0, 3).join("\n  ") + (text.length > 200 ? "\n  ..." : ""),
  );
  assert(!ocrRes.isError, "ocr_image not an error");
  assert(
    /macos|mcp|spotlight|tool/i.test(text),
    "OCR output mentions known keyword from README fixture",
  );
  await rm(fixturePath, { force: true });
} else {
  warnings++;
  console.log("  warn — qlmanage failed to generate fixture; skipping OCR assertion");
}

console.log("─── screencapture output safety (regression) ───");
const unsafeRes = (await client.callTool({
  name: "screencapture",
  arguments: {
    mode: "fullscreen",
    output: `${process.env.HOME}/Documents/macos-mcp-should-never-land-here.png`,
  },
})) as ToolCall;
assert(unsafeRes.isError === true, "screencapture rejects output outside /tmp");
assert(
  /Refusing to write|restricted/i.test(unsafeRes.content[0]?.text ?? ""),
  "rejection message mentions restriction",
);
const overwritePath = "/tmp/macos-mcp-smoke-overwrite-fixture.png";
await rm(overwritePath, { force: true });
await $`printf %s dummy > ${overwritePath}`.quiet().nothrow();
const overwriteRes = (await client.callTool({
  name: "screencapture",
  arguments: { mode: "fullscreen", output: overwritePath },
})) as ToolCall;
assert(overwriteRes.isError === true, "screencapture refuses to overwrite existing files");
assert(
  /overwrite/i.test(overwriteRes.content[0]?.text ?? ""),
  "rejection message mentions overwrite",
);
await rm(overwritePath, { force: true });

console.log("─── ocr_image size limit (regression) ───");
const bigPath = "/tmp/macos-mcp-smoke-big.png";
await rm(bigPath, { force: true });
await $`dd if=/dev/zero of=${bigPath} bs=1m count=55`.quiet().nothrow();
const bigRes = (await client.callTool({
  name: "ocr_image",
  arguments: { path: bigPath },
})) as ToolCall;
assert(bigRes.isError === true, "ocr_image rejects > 50 MB files");
assert(
  /too large/i.test(bigRes.content[0]?.text ?? ""),
  "rejection message mentions size limit",
);
await rm(bigPath, { force: true });

if (skipCapture) {
  console.log("─── screencapture: SKIPPED (MACOS_MCP_SKIP_CAPTURE=1) ───");
} else {
  console.log("─── screencapture fullscreen (warn-only) ───");
  const shotPath = `/tmp/macos-mcp-smoke-shot-${Date.now()}.png`;
  const shotRes = (await client.callTool({
    name: "screencapture",
    arguments: { mode: "fullscreen", output: shotPath },
  })) as ToolCall;
  if (shotRes.isError) {
    warnings++;
    console.log(
      "  warn — screencapture failed (Screen Recording permission?):",
      shotRes.content[0]?.text,
    );
  } else if (existsSync(shotPath)) {
    const bytes = statSync(shotPath).size;
    console.log(`  result: ${(bytes / 1024).toFixed(1)} KB at ${shotPath}`);
    if (bytes <= 1024) {
      warnings++;
      console.log("  warn — screenshot < 1 KB (likely Screen Recording TCC not granted)");
    } else {
      console.log("  ok   — screenshot is non-trivial");
    }
    await rm(shotPath, { force: true });
  } else {
    failures++;
    console.log("  FAIL — screencapture reported success but no file produced");
  }
}

await client.close();

const suffix = warnings > 0 ? ` (${warnings} warning(s))` : "";
console.log(failures === 0 ? `\nALL OK${suffix}` : `\n${failures} FAILURE(S)${suffix}`);
process.exit(failures === 0 ? 0 : 1);
