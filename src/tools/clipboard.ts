import { $ } from "bun";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { errorContent, runShell, textContent } from "../utils/exec.ts";

export function registerClipboardTools(server: McpServer) {
  server.registerTool(
    "clipboard_read",
    {
      title: "Read Clipboard",
      description:
        "Read the current contents of the macOS clipboard as plain text (via pbpaste).",
      inputSchema: {},
    },
    async () => {
      const res = await runShell($`pbpaste`);
      if (res.exitCode !== 0) {
        return errorContent(
          `pbpaste failed (exit ${res.exitCode}): ${res.stderr.trim()}`,
        );
      }
      if (res.stdout.length === 0) {
        return textContent("(clipboard is empty)");
      }
      return textContent(res.stdout);
    },
  );

  server.registerTool(
    "clipboard_write",
    {
      title: "Write Clipboard",
      description:
        "Replace the macOS clipboard contents with the given text (via pbcopy). Overwrites whatever is currently there.",
      inputSchema: {
        text: z.string().describe("Text to place on the clipboard"),
      },
      annotations: { destructiveHint: true },
    },
    async ({ text }) => {
      const proc = Bun.spawn(["pbcopy"], { stdin: "pipe" });
      proc.stdin.write(text);
      await proc.stdin.end();
      const exitCode = await proc.exited;
      if (exitCode !== 0) {
        return errorContent(`pbcopy failed (exit ${exitCode})`);
      }
      return textContent(
        `Clipboard updated (${text.length} characters written).`,
      );
    },
  );
}
