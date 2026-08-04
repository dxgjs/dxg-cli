import type { ProjectContext } from "../context/types";

export interface RuntimeEnvironment {
  stdoutIsTTY?: boolean;
  /** Whether we're running under a CI provider. Defaults to env detection. */
  isCI?: boolean;
}

/**
 * Detect a continuous-integration environment from the usual signals.
 *
 * Most CI providers set `CI=true`; a few set only their own marker
 * (GitHub Actions, GitLab, etc.). We treat any of them as CI so that
 * animated output is disabled even when the provider hands us a TTY —
 * spinners in CI logs render as unreadable escape-sequence spam.
 */
export function isCIEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.CI !== undefined && env.CI !== "" && env.CI !== "false" && env.CI !== "0") {
    return true;
  }
  return [
    "GITHUB_ACTIONS",
    "GITLAB_CI",
    "CIRCLECI",
    "TRAVIS",
    "BUILDKITE",
    "TEAMCITY_VERSION",
  ].some((key) => env[key] !== undefined && env[key] !== "");
}

export function canAnimate(
  silent: boolean,
  environment: RuntimeEnvironment = {},
): boolean {
  if (silent) return false;
  // Animation belongs on an interactive terminal only. Under CI — even a
  // CI that reports a TTY — keep output plain and deterministic.
  if (environment.isCI ?? isCIEnvironment()) return false;
  return (environment.stdoutIsTTY ?? process.stdout.isTTY) === true;
}

export function canPrompt(
  context: Pick<ProjectContext, "mode" | "silent"> & {
    noInteractive?: boolean;
  },
  environment: RuntimeEnvironment = {},
): boolean {
  if (context.noInteractive === true) return false;
  return context.mode !== "dry-run" && canAnimate(context.silent, environment);
}
