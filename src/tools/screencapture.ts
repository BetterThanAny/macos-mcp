import { $ } from "bun";
import { z } from "zod";
import { existsSync, statSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { errorContent, runShell, textContent } from "../utils/exec.ts";
import OCR_SOURCE from "../resources/ocr.swift" with { type: "text" };

const CACHE_DIR = path.join(os.homedir(), "Library", "Caches", "macos-mcp");
const OCR_SOURCE_PATH = path.join(CACHE_DIR, "ocr.swift");
const OCR_BIN = path.join(CACHE_DIR, "ocr");

let ensurePromise: Promise<string> | null = null;

async function ensureOcrBin(): Promise<string> {
  if (ensurePromise) return ensurePromise;
  ensurePromise = (async () => {
    await mkdir(CACHE_DIR, { recursive: true });

    let sourceMatches = false;
    if (existsSync(OCR_SOURCE_PATH)) {
      const currentSrc = await Bun.file(OCR_SOURCE_PATH).text();
      sourceMatches = currentSrc === OCR_SOURCE;
    }
    if (!sourceMatches) {
      await writeFile(OCR_SOURCE_PATH, OCR_SOURCE);
    }

    const needCompile = !sourceMatches || !existsSync(OCR_BIN);
    if (needCompile) {
      const build = await runShell($`swiftc -O ${OCR_SOURCE_PATH} -o ${OCR_BIN}`);
      if (build.exitCode !== 0) {
        throw new Error(
          `swiftc failed (exit ${build.exitCode}): ${build.stderr.trim()}`,
        );
      }
    }
    return OCR_BIN;
  })();
  return ensurePromise;
}

const regionSchema = z
  .object({
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  })
  .describe("Rectangle in screen points (x, y from top-left)");

async function capture(
  mode: "fullscreen" | "region",
  region: { x: number; y: number; width: number; height: number } | undefined,
  outputPath: string,
  format: "png" | "jpg" | "tiff",
) {
  if (mode === "region") {
    if (!region) {
      return {
        ok: false as const,
        err: "region mode requires a region {x, y, width, height}",
      };
    }
    const r = `${region.x},${region.y},${region.width},${region.height}`;
    const res = await runShell($`screencapture -x -t ${format} -R ${r} ${outputPath}`);
    if (res.exitCode !== 0) {
      return { ok: false as const, err: `screencapture: ${res.stderr.trim()}` };
    }
  } else {
    const res = await runShell($`screencapture -x -t ${format} ${outputPath}`);
    if (res.exitCode !== 0) {
      return { ok: false as const, err: `screencapture: ${res.stderr.trim()}` };
    }
  }
  if (!existsSync(outputPath)) {
    return {
      ok: false as const,
      err: `screencapture exited 0 but produced no file at ${outputPath}`,
    };
  }
  return { ok: true as const };
}

const SCREEN_RECORDING_HINT =
  "Tip: if captures look blank or only show wallpaper/menu bar, " +
  "grant Screen Recording in System Settings → Privacy & Security → Screen Recording " +
  "for the process launching this MCP server.";

export function registerScreenCaptureTools(server: McpServer) {
  server.registerTool(
    "screencapture",
    {
      title: "Capture Screen",
      description:
        "Capture a screenshot to a PNG/JPG/TIFF file. Supports fullscreen or a specific rectangle. " +
        "Non-interactive only — no mouse picking. " +
        "Requires Screen Recording TCC permission for the parent process.",
      inputSchema: {
        mode: z.enum(["fullscreen", "region"]).default("fullscreen"),
        region: regionSchema.optional(),
        output: z
          .string()
          .optional()
          .describe(
            "Absolute path to save the image. Defaults to /tmp/macos-mcp-<ts>.<ext>",
          ),
        format: z.enum(["png", "jpg", "tiff"]).optional().default("png"),
      },
      annotations: { destructiveHint: true },
    },
    async ({ mode, region, output, format }) => {
      const fmt = format ?? "png";
      const outputPath = output ?? `/tmp/macos-mcp-${Date.now()}.${fmt}`;
      const res = await capture(mode, region, outputPath, fmt);
      if (!res.ok) return errorContent(res.err);
      const size = statSync(outputPath).size;
      return textContent(
        `Saved ${(size / 1024).toFixed(1)} KB to ${outputPath}\n${SCREEN_RECORDING_HINT}`,
      );
    },
  );

  server.registerTool(
    "ocr_image",
    {
      title: "OCR Image",
      description:
        "Run OCR (Apple Vision framework) on an image file. " +
        "Returns recognized text line by line. " +
        "First call compiles the Swift helper to ~/Library/Caches/macos-mcp/ocr (~4 s); subsequent calls run the cached binary (~2 s).",
      inputSchema: {
        path: z
          .string()
          .min(1)
          .describe("Absolute path to an image file (png/jpg/tiff/heic)"),
        languages: z
          .array(z.string())
          .optional()
          .default(["zh-Hans", "en-US"])
          .describe("BCP 47 language tags, e.g. ['en-US', 'ja-JP']"),
      },
    },
    async ({ path: imagePath, languages }) => {
      if (!existsSync(imagePath)) {
        return errorContent(`image not found: ${imagePath}`);
      }
      let bin: string;
      try {
        bin = await ensureOcrBin();
      } catch (e) {
        return errorContent(
          `Failed to compile OCR helper: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
      const langs = languages ?? ["zh-Hans", "en-US"];
      const res = await runShell($`${bin} ${imagePath} ${langs}`);
      if (res.exitCode !== 0) {
        return errorContent(`ocr_image failed: ${res.stderr.trim()}`);
      }
      const text = res.stdout.trimEnd();
      return textContent(text.length === 0 ? "(no text detected)" : text);
    },
  );

  server.registerTool(
    "screenshot_ocr",
    {
      title: "Screenshot + OCR",
      description:
        "Capture the screen and run OCR on it in one call. " +
        "Deletes the intermediate PNG by default (set keep=true to retain). " +
        "Same TCC requirements as screencapture + ocr_image.",
      inputSchema: {
        mode: z.enum(["fullscreen", "region"]).default("fullscreen"),
        region: regionSchema.optional(),
        languages: z
          .array(z.string())
          .optional()
          .default(["zh-Hans", "en-US"]),
        keep: z.boolean().optional().default(false),
      },
    },
    async ({ mode, region, languages, keep }) => {
      const outputPath = `/tmp/macos-mcp-ocr-${Date.now()}.png`;
      const cap = await capture(mode, region, outputPath, "png");
      if (!cap.ok) return errorContent(cap.err);

      let bin: string;
      try {
        bin = await ensureOcrBin();
      } catch (e) {
        if (!keep) await rm(outputPath, { force: true });
        return errorContent(
          `Failed to compile OCR helper: ${e instanceof Error ? e.message : String(e)}`,
        );
      }

      const langs = languages ?? ["zh-Hans", "en-US"];
      const ocrRes = await runShell($`${bin} ${outputPath} ${langs}`);
      if (!keep) await rm(outputPath, { force: true });
      if (ocrRes.exitCode !== 0) {
        return errorContent(`ocr failed: ${ocrRes.stderr.trim()}`);
      }
      const text = ocrRes.stdout.trimEnd();
      const body = text.length === 0 ? "(no text detected)" : text;
      const suffix = keep ? `\n\n(screenshot saved at ${outputPath})` : "";
      return textContent(body + suffix);
    },
  );
}
