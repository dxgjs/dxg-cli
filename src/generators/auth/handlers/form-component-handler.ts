// Task: sign-in / sign-up form component (shadcn/ui based).
//
// The examples flag's own work, so role stays "primary" (its skips are the
// user's requested self-heal and stay visible). Runs always: the "already
// exists" skip carries the file's relative path for the summary, which the
// guard verdict can't express, so apply records it directly.

import path from "node:path";
import { recordOperation } from "../../../core/context/builder";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import type { ProjectContext } from "../../../core/context/types";
import type { GeneratorTask } from "../../../core/task/types";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import { renderAuthTemplate, type AuthPaths } from "./render";

export type AuthFormName = "sign-in-form" | "sign-up-form";

export function formComponentTask(
  paths: AuthPaths,
  formName: AuthFormName,
): GeneratorTask<BetterAuthDetectionResult> {
  return {
    name: formName,
    guard: () => "run",
    async apply(detection, { ctx, reporter }) {
      const present =
        formName === "sign-in-form"
          ? detection.hasSignInForm
          : detection.hasSignUpForm;
      const formPath =
        formName === "sign-in-form"
          ? detection.signInFormPath
          : detection.signUpFormPath;

      if (present) {
        recordOperation(ctx, {
          type: "skip",
          description: `${formName} already exists`,
          filePath: path.relative(ctx.rootPath, formPath),
        });
        return { status: "verified", messages: [] };
      }

      reporter.note(`Creating ${formName}...`);
      const rendered = await renderAuthTemplate(
        ctx,
        paths,
        formTemplatePath(ctx, formName),
      );
      await writeTrackedFile(ctx, formPath, rendered);
      return { status: "applied", messages: [`Created ${formName}`] };
    },
  };
}

/**
 * Resolves the form template path based on project language. JavaScript
 * projects get a hand-authored .jsx.tpl sibling instead of a TypeScript-
 * stripped .tsx.tpl: SWC always compiles JSX down to createElement()/jsx()
 * calls when stripping types from a .tsx source, which is correct for a build
 * step but wrong for source code a developer is meant to read and edit.
 */
function formTemplatePath(ctx: ProjectContext, formName: AuthFormName): string {
  const ext = ctx.language === "typescript" ? "tsx" : "jsx";
  return `auth/${formName}.${ext}.tpl`;
}
