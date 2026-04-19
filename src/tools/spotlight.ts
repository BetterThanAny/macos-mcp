import { $ } from "bun";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { errorContent, runShell, textContent } from "../utils/exec.ts";

export function registerSpotlightTools(server: McpServer) {
  server.registerTool(
    "spotlight_search",
    {
      title: "Spotlight Search",
      description:
        "Search files and documents on macOS using Spotlight (mdfind). " +
        "Supports free-text queries or Spotlight metadata queries. " +
        "Examples: 'annual report 2025', 'kind:pdf tax', \"kMDItemKind == 'PDF' && kMDItemFSContentChangeDate > $time.this_month\".",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .describe("Search query — free text or Spotlight metadata query"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .default(25)
          .describe("Max number of results to return"),
        onlyIn: z
          .string()
          .optional()
          .describe("Restrict search to this directory path"),
        literal: z
          .boolean()
          .optional()
          .default(false)
          .describe("Treat query as a literal Spotlight metadata expression"),
      },
    },
    async ({ query, limit, onlyIn, literal }) => {
      const args: string[] = [];
      if (onlyIn) args.push("-onlyin", onlyIn);
      if (literal) args.push("-literal");
      args.push(query);

      const res = await runShell($`mdfind ${args}`);
      if (res.exitCode !== 0) {
        return errorContent(
          `mdfind failed (exit ${res.exitCode}): ${res.stderr.trim()}`,
        );
      }

      const lines = res.stdout
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const truncated = lines.slice(0, limit);
      const header =
        lines.length > truncated.length
          ? `Found ${lines.length} results (showing first ${truncated.length}):\n`
          : `Found ${lines.length} results:\n`;
      return textContent(
        truncated.length === 0
          ? "No results found."
          : header + truncated.join("\n"),
      );
    },
  );
}
