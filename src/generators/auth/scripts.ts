// Better Auth package.json scripts

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import { resolvePaths, stripAtPrefix } from "../../core/path-resolver";
import { addPackageScripts } from "../../core/package-json/scripts";

export async function addAuthScripts(context: ProjectContext): Promise<void> {
  const pm = context.packageManager.name;
  const pmService = new PackageManagerService();

  // Resolve project paths dynamically
  const paths = await resolvePaths(context);
  const ext = context.language === "typescript" ? "ts" : "js";
  const configPath =
    "./" + path.posix.join(".", stripAtPrefix(paths.libAlias), `auth.${ext}`);

  // Build scripts with dynamic config path
  const AUTH_SCRIPTS: Record<string, string> = {
    "auth:generate": `auth@latest generate --config ${configPath} --output ./prisma/new-schema.prisma --yes`,
    "auth:migrate": "auth@latest migrate",
    "auth:secret": "auth@latest secret",
    "auth:info": "auth@latest info",
  };

  const scripts = Object.fromEntries(
    Object.entries(AUTH_SCRIPTS).map(([name, command]) => {
      const args = pmService.buildExecuteArgs(command.split(" "), pm);
      return [name, args.join(" ")];
    }),
  );
  await addPackageScripts(context, { label: "Better Auth", scripts });
}
