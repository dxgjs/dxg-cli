// Better Auth detector
//
// Single source of truth for Better Auth detection. Before this file
// existed, this logic was implemented independently in three places
// (core/analyzer/project-analyzer.ts, generators/auth/better-auth-generator.ts,
// doctor/checks/auth.ts), each with slightly different coverage and no
// guarantee they'd stay in sync — see AUDIT_RAPPORT.md section 4.2.
//
// All three now import from here. This mirrors the existing pattern for
// every other domain (detectTailwind, detectShadcn, detectPrisma), which
// already had one canonical detector reused everywhere.
//
// Paths below vary by context.language ("ts"/"tsx" for TypeScript
// projects, "js"/"jsx" for JavaScript). These same paths are reused by
// better-auth-generator.ts for writing files, not just detection — see
// that file's loadAndRenderTemplate()/getFormTemplatePath() for how the
// written content itself is made JS-safe (SWC type stripping for plain
// .ts templates, hand-authored .jsx.tpl siblings for JSX templates,
// since SWC cannot strip types from TSX without also compiling the JSX
// away).

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import type { StepReporter } from "../../core/pipeline/reporter";
import { getFs } from "../../utils/fs";
import { resolvePaths } from "../../core/path-resolver";
import { resolveProxyFileName } from "../../generators/auth/conventions";

export interface BetterAuthDetectionResult {
  /** Roll-up: base auth is fully wired (deps + config + client + api route). */
  configured: boolean;
  hasDependencies: boolean;
  /** Installed version string from package.json, or null if not installed. */
  installedVersion: string | null;
  hasAuthConfig: boolean;
  hasAuthClient: boolean;
  hasApiRoute: boolean;
  hasEnvTemplate: boolean;
  /** .env.example exists AND already contains both required Better Auth vars. */
  envTemplateComplete: boolean;
  hasSignInForm: boolean;
  hasSignUpForm: boolean;
  authConfigPath: string;
  authClientPath: string;
  routePath: string;
  envPath: string;
  signInFormPath: string;
  signUpFormPath: string;
  // Route protection
  hasProxyFile: boolean;
  hasAuthRoutes: boolean;
  hasGenerateRoutes: boolean;
  hasGeneratedRoutes: boolean;
  hasRoutesGenerateScript: boolean;
  proxyFileName: string;
  proxyFilePath: string;
  authRoutesPath: string;
  generateRoutesPath: string;
  generatedRoutesPath: string;
}

export async function detectBetterAuth(
  context: ProjectContext,
  reporter?: StepReporter,
): Promise<BetterAuthDetectionResult> {
  const fs = await getFs();
  const paths = await resolvePaths(context);

  const packageJsonPath = path.join(context.rootPath, "package.json");
  const packageJson = (await fs.pathExists(packageJsonPath))
    ? await fs.readJson(packageJsonPath)
    : {};
  const installedDeps = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  };

  const hasDependencies = "better-auth" in installedDeps;
  const installedVersion = hasDependencies
    ? String(installedDeps["better-auth"]).replace(/^[\^~]/, "")
    : null;

  const ext = context.language === "typescript" ? "ts" : "js";
  const componentExt = context.language === "typescript" ? "tsx" : "jsx";

  const authConfigPath = path.join(paths.lib, `auth.${ext}`);
  const hasAuthConfig = await fs.pathExists(authConfigPath);

  const authClientPath = path.join(paths.lib, `auth-client.${ext}`);
  const hasAuthClient = await fs.pathExists(authClientPath);

  const routePath = path.join(paths.apiDir, "auth", "[...all]", `route.${ext}`);
  const hasApiRoute = await fs.pathExists(routePath);

  // Roll-up: configured when the base artifacts (deps, config, client, route) exist.
  const configured = hasDependencies && hasAuthConfig && hasAuthClient && hasApiRoute;

  const envPath = path.join(context.rootPath, ".env.example");
  const hasEnvTemplate = await fs.pathExists(envPath);

  let envTemplateComplete = false;
  if (hasEnvTemplate) {
    const envContent = await fs.readFile(envPath, "utf-8");
    envTemplateComplete =
      envContent.includes("BETTER_AUTH_SECRET") &&
      envContent.includes("BETTER_AUTH_URL");
  }

  const signInFormPath = path.join(
    paths.components,
    "auth",
    `sign-in-form.${componentExt}`,
  );
  const hasSignInForm = await fs.pathExists(signInFormPath);

  const signUpFormPath = path.join(
    paths.components,
    "auth",
    `sign-up-form.${componentExt}`,
  );
  const hasSignUpForm = await fs.pathExists(signUpFormPath);

  // Route protection detection
  const proxyFileName = resolveProxyFileName(context, reporter);
  const proxyFilePath = path.join(paths.rootDir, proxyFileName);
  const hasProxyFile = await fs.pathExists(proxyFilePath);

  const authRoutesPath = path.join(paths.lib, `auth-routes.${ext}`);
  const hasAuthRoutes = await fs.pathExists(authRoutesPath);

  const generateRoutesPath = path.join(paths.lib, `generate-routes.${ext}`);
  const hasGenerateRoutes = await fs.pathExists(generateRoutesPath);

  const generatedRoutesPath = path.join(paths.lib, `generated-routes.${ext}`);
  const hasGeneratedRoutes = await fs.pathExists(generatedRoutesPath);

  const hasRoutesGenerateScript =
    packageJson.scripts?.["routes:generate"] !== undefined;

  return {
    configured,
    hasDependencies,
    installedVersion,
    hasAuthConfig,
    hasAuthClient,
    hasApiRoute,
    hasEnvTemplate,
    envTemplateComplete,
    hasSignInForm,
    hasSignUpForm,
    authConfigPath,
    authClientPath,
    routePath,
    envPath,
    signInFormPath,
    signUpFormPath,
    hasProxyFile,
    hasAuthRoutes,
    hasGenerateRoutes,
    hasGeneratedRoutes,
    hasRoutesGenerateScript,
    proxyFileName,
    proxyFilePath,
    authRoutesPath,
    generateRoutesPath,
    generatedRoutesPath,
  };
}
