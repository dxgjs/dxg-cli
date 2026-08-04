import type { ProjectContext } from "../context/types";

export interface RuntimeEnvironment {
  stdoutIsTTY?: boolean;
}

export function canAnimate(
  silent: boolean,
  environment: RuntimeEnvironment = {},
): boolean {
  return !silent && (environment.stdoutIsTTY ?? process.stdout.isTTY) === true;
}

export function canPrompt(
  context: Pick<ProjectContext, "mode" | "silent">,
  environment: RuntimeEnvironment = {},
): boolean {
  return context.mode !== "dry-run" && canAnimate(context.silent, environment);
}
