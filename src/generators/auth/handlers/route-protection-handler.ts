// Handler for route protection (proxy + auth-routes + scanner) generation.
import path from "node:path";
import { AuthHandler, type HandlerContext } from "./base";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";
import { PackageManagerService } from "../../../services/package-manager/package-manager-service";
import type { PackageManager } from "../../../services/package-manager/types";
import { resolveProxyFunctionName } from "../conventions";
import { CliError } from "../../../core/errors";
import { installDependencies } from "../../../installers/dependency-installer";

export class RouteProtectionHandler extends AuthHandler {
  constructor(deps: HandlerContext) {
    super(deps);
  }

  async execute(): Promise<string | null> {
    return this.generateRouteProtectionFiles();
  }

  private async generateRouteProtectionFiles(): Promise<string | null> {
    const proxyFunctionName = resolveProxyFunctionName(this.ctx);

    const appDirRelative = path.relative(this.ctx.rootPath, this.paths.appDir);
    const outputDirRelative = path.relative(this.ctx.rootPath, this.paths.lib);

    // Track whether we actually wrote any artifact this run. Each file is
    // guarded by its own detection flag (mirroring every other auth handler)
    // so that a repeat `dxg add auth --proxy` on a configured project skips
    // silently instead of re-narrating "Creating ..." and overwriting files.
    let created = false;

    // 1. Proxy/middleware file
    if (this.detection.hasProxyFile) {
      recordOperation(this.ctx, {
        type: "skip",
        description: `${path.basename(this.detection.proxyFilePath)} already exists`,
      });
    } else {
      this.reporter.note(
        `Creating ${path.basename(this.detection.proxyFilePath)}...`,
      );
      await this.createFile(
        this.detection.proxyFilePath,
        await this.loadAndRenderTemplate("auth/proxy.ts.tpl", {
          proxyFunctionName,
          appDirRelative,
          outputDirRelative,
        }),
      );
      created = true;
    }

    // 2. Auth routes constants
    if (this.detection.hasAuthRoutes) {
      recordOperation(this.ctx, {
        type: "skip",
        description: `${path.basename(this.detection.authRoutesPath)} already exists`,
      });
    } else {
      this.reporter.note(
        `Creating ${path.basename(this.detection.authRoutesPath)}...`,
      );
      await this.createFile(
        this.detection.authRoutesPath,
        await this.loadAndRenderTemplate("auth/auth-routes.ts.tpl"),
      );
      created = true;
    }

    // 3. Route scanner script
    if (this.detection.hasGenerateRoutes) {
      recordOperation(this.ctx, {
        type: "skip",
        description: `${path.basename(this.detection.generateRoutesPath)} already exists`,
      });
    } else {
      this.reporter.note(
        `Creating ${path.basename(this.detection.generateRoutesPath)}...`,
      );
      await this.createFile(
        this.detection.generateRoutesPath,
        await this.loadAndRenderTemplate("auth/generate-routes.ts.tpl", {
          appDirRelative,
          outputDirRelative,
        }),
      );
      created = true;
    }

    // 4. Add package.json scripts
    await this.addRouteProtectionScripts();

    // 5. Run the scanner once to produce generated-routes.ts — only when we
    // just created an artifact. On a repeat `--proxy` where everything was
    // already present, generated-routes.ts is already up to date and a
    // re-scan would be redundant work + noise.
    if (!created) {
      recordOperation(this.ctx, {
        type: "skip",
        description: "Route protection already configured",
      });
      return null;
    }

    if (this.ctx.mode !== "dry-run") {
      this.reporter.note("Running initial route scan...");
      try {
        const relativePath = path.relative(
          this.ctx.rootPath,
          this.detection.generateRoutesPath,
        );
        const safeRelativePath = this.assertSafeRelativePath(relativePath);
        const pmService = new PackageManagerService();
        await pmService.execute(["tsx", safeRelativePath], {
          cwd: this.ctx.rootPath,
          packageManager: this.ctx.packageManager.name,
          // tsx was just installed as a devDependency above — run the local
          // binary instead of a dlx/npx registry fetch.
          local: true,
        });
        recordOperation(this.ctx, {
          type: "create",
          description: "Ran initial route scan (generated-routes.ts)",
        });
      } catch {
        this.reporter.warn(
          "Initial route scan failed. Run `npm run routes:generate` manually.",
        );
      }
    }

    return "Route protection configured";
  }

  private async addRouteProtectionScripts(): Promise<void> {
    const fs = await getFs();
    const packageJsonPath = path.join(this.ctx.rootPath, "package.json");
    let packageJson = await fs.readJson(packageJsonPath);

    // Re-read after installDependencies or tsx entry could be overwritten
    if (!packageJson.devDependencies?.tsx && !packageJson.dependencies?.tsx) {
      await installDependencies(
        [{ name: "tsx", version: "latest", dev: true }],
        this.ctx,
        this.reporter,
      );
      packageJson = await fs.readJson(packageJsonPath);
    }

    const generateRoutesRel = path.relative(
      this.ctx.rootPath,
      this.detection.generateRoutesPath,
    );

    const pm = this.ctx.packageManager.name;
    const runner =
      pm === "bun" ? "bun run" : pm === "yarn" ? "yarn" : `${pm} run`;
    const routesGenerateScript = this.buildScannerCommand(
      generateRoutesRel,
      pm,
    );

    let modified = false;
    packageJson.scripts ??= {};

    if (!packageJson.scripts["routes:generate"]) {
      packageJson.scripts["routes:generate"] = routesGenerateScript;
      modified = true;
    }

    this.wireLifecycleScript(
      packageJson.scripts,
      "dev",
      `routes:generate`,
      runner,
      () => (modified = true),
    );
    this.wireLifecycleScript(
      packageJson.scripts,
      "build",
      `routes:generate`,
      runner,
      () => (modified = true),
    );

    if (modified) {
      if (this.ctx.mode === "dry-run") {
        recordOperation(this.ctx, {
          type: "modify",
          description: "Would add route protection scripts to package.json",
          filePath: "package.json",
        });
        return;
      }

      await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 });
      recordOperation(this.ctx, {
        type: "modify",
        description: "Added route protection scripts to package.json",
        filePath: "package.json",
      });
    } else {
      recordOperation(this.ctx, {
        type: "skip",
        description: "Route protection scripts already configured",
      });
    }
  }

  /** Wire a pre<script> hook using the package-manager-specific runner. */
  private wireLifecycleScript(
    scripts: Record<string, string>,
    target: string,
    subCommand: string,
    runner: string,
    markModified: () => void,
  ): void {
    const hook = `pre${target}`;
    const command = `${runner} ${subCommand}`;
    if (scripts[target] && !scripts[hook]) {
      scripts[hook] = command;
      markModified();
    }
  }

  /** Build the scanner command using the package-manager execute convention. */
  private buildScannerCommand(
    relativePath: string,
    pm: PackageManager,
  ): string {
    const safeRel = this.assertSafeRelativePath(relativePath);
    // tsx is installed as a project devDependency (see addRouteProtectionScripts),
    // so the persisted script runs the local binary — pnpm exec / yarn / bunx /
    // npx — rather than re-resolving it via dlx on every dev/build.
    return new PackageManagerService()
      .buildLocalExecuteArgs(["tsx", safeRel], pm)
      .join(" ");
  }

  /**
   * Validates that a path relative to the project root is safe to pass to a
   * child process: no absolute paths, no parent-directory escapes, and no
   * characters with shell meaning.
   */
  private assertSafeRelativePath(relativePath: string): string {
    if (
      path.isAbsolute(relativePath) ||
      relativePath.split(/[/\\]/).includes("..") ||
      /[;&|"'`$<>]/.test(relativePath)
    ) {
      throw new CliError(
        `Refusing to execute script outside the project root: "${relativePath}"`,
        { code: "UNSAFE_PATH" },
      );
    }
    return relativePath;
  }
}
