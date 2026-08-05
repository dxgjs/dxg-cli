// Better Auth component scaffold registry.
//
// Each scaffold is a data entry: template(s), destination resolver, and optional
// dependencies. Adding a new component/folder is now a registry entry, not a new
// handler AND not new detection fields. Scaffolds are fully autonomous — they
// compute their own paths and the handler checks existence directly.

import path from "node:path";
import type { ComponentScaffold, SingleFileScaffold } from "./types";

/**
 * All available Better Auth component scaffolds. The generator selects which
 * ones to apply based on flags (--examples, --proxy, or custom future flags).
 */
export const BETTER_AUTH_SCAFFOLDS: Record<string, ComponentScaffold> = {
  "sign-in-form": {
    type: "single-file",
    name: "sign-in-form",
    templatePath: "auth/sign-in-form.tsx.tpl",
    destinationPath: (paths, ctx) =>
      path.join(
        paths.components,
        "auth",
        `sign-in-form.${ctx.language === "typescript" ? "tsx" : "jsx"}`,
      ),
    shadcnRequirements: [
      "button",
      "input",
      "label",
      "card",
      "alert",
      "separator",
    ],
  } satisfies SingleFileScaffold,

  "sign-up-form": {
    type: "single-file",
    name: "sign-up-form",
    templatePath: "auth/sign-up-form.tsx.tpl",
    destinationPath: (paths, ctx) =>
      path.join(
        paths.components,
        "auth",
        `sign-up-form.${ctx.language === "typescript" ? "tsx" : "jsx"}`,
      ),
    shadcnRequirements: [
      "button",
      "input",
      "label",
      "card",
      "alert",
      "separator",
    ],
  } satisfies SingleFileScaffold,

  // Future scaffolds (example):
  // "profile-card": { type: "single-file", ... },
  // "dashboard": { type: "directory", templates: [...], ... },
};
