import type { ExecResult } from "./exec.ts";

export type RunJXAOptions = { timeoutMs?: number };

export async function runJXA(
  script: string,
  opts: RunJXAOptions = {},
): Promise<ExecResult> {
  const proc = Bun.spawn(["osascript", "-l", "JavaScript", "-e", script], {
    stdout: "pipe",
    stderr: "pipe",
  });

  let timedOut = false;
  const timer =
    opts.timeoutMs !== undefined
      ? setTimeout(() => {
          timedOut = true;
          proc.kill("SIGTERM");
          setTimeout(() => proc.kill("SIGKILL"), 500);
        }, opts.timeoutMs)
      : undefined;

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (timer) clearTimeout(timer);

  if (timedOut) {
    return {
      stdout,
      stderr:
        stderr +
        `\n[macos-mcp] osascript killed after ${opts.timeoutMs}ms timeout. ` +
        `Try narrowing the query (smaller time window, specific list/calendar) ` +
        `or verify TCC "Automation" permission is granted for the process running this MCP server.`,
      exitCode: 124,
    };
  }

  return { stdout, stderr, exitCode };
}

export function jxaLit(value: unknown): string {
  return JSON.stringify(value);
}

export function looksLikePermissionError(stderr: string): boolean {
  const s = stderr.toLowerCase();
  return (
    s.includes("not authorized") ||
    s.includes("doesn't have permission") ||
    s.includes("does not have permission") ||
    s.includes("tcc") ||
    s.includes("-1743") ||
    s.includes("not allowed to send apple events")
  );
}
