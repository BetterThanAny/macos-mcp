import type { $ } from "bun";

export type ExecResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
};

export async function runShell(
  cmd: ReturnType<typeof $>,
): Promise<ExecResult> {
  const result = await cmd.quiet().nothrow();
  return {
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
    exitCode: result.exitCode,
  };
}

export function textContent(text: string) {
  return {
    content: [{ type: "text" as const, text }],
  };
}

export function errorContent(text: string) {
  return {
    content: [{ type: "text" as const, text }],
    isError: true,
  };
}
