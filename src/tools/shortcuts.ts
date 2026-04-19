import { $ } from "bun";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { errorContent, runShell, textContent } from "../utils/exec.ts";

export function registerShortcutsTools(server: McpServer) {
  server.registerTool(
    "shortcuts_list",
    {
      title: "List Shortcuts",
      description:
        "List all user Shortcuts installed on this Mac (via the `shortcuts` CLI). Use the returned names with shortcuts_run.",
      inputSchema: {
        folder: z
          .string()
          .optional()
          .describe("Filter to a specific Shortcuts folder"),
      },
    },
    async ({ folder }) => {
      const args = folder ? ["--folder-name", folder] : [];
      const res = await runShell($`shortcuts list ${args}`);
      if (res.exitCode !== 0) {
        return errorContent(
          `shortcuts list failed (exit ${res.exitCode}): ${res.stderr.trim()}`,
        );
      }
      const lines = res.stdout
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      return textContent(
        lines.length === 0
          ? "No shortcuts found."
          : `${lines.length} shortcut(s):\n${lines.join("\n")}`,
      );
    },
  );

  server.registerTool(
    "shortcuts_run",
    {
      title: "Run Shortcut",
      description:
        "Run a named macOS Shortcut, optionally piping text input to it and capturing its text output. " +
        "For actions that open apps or modify system state, the user may see a confirmation dialog.",
      inputSchema: {
        name: z.string().min(1).describe("Exact name of the shortcut to run"),
        input: z
          .string()
          .optional()
          .describe("Text input to pipe into the shortcut via stdin"),
      },
      annotations: { destructiveHint: true },
    },
    async ({ name, input }) => {
      const proc = Bun.spawn(["shortcuts", "run", name, "--input-path", "-"], {
        stdin: input !== undefined ? "pipe" : "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
      if (input !== undefined && proc.stdin) {
        proc.stdin.write(input);
        await proc.stdin.end();
      }
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);
      if (exitCode !== 0) {
        return errorContent(
          `shortcuts run "${name}" failed (exit ${exitCode}): ${stderr.trim()}`,
        );
      }
      return textContent(
        stdout.length === 0
          ? `Shortcut "${name}" ran successfully (no output).`
          : stdout,
      );
    },
  );
}
