import path from "node:path";
import type { ProjectContext } from "../context/types";
import { recordOperation } from "../context/builder";
import { getFs } from "../../utils/fs";

export interface AddPackageScriptsOptions {
  label: string;
  scripts: Record<string, string>;
}

export async function addPackageScripts(
  context: ProjectContext,
  options: AddPackageScriptsOptions,
): Promise<boolean> {
  const fs = await getFs();
  const packageJsonPath = path.join(context.rootPath, "package.json");
  const packageJson = await fs.readJson(packageJsonPath);
  packageJson.scripts ??= {};

  let modified = false;
  for (const [name, command] of Object.entries(options.scripts)) {
    if (packageJson.scripts[name]) continue;
    packageJson.scripts[name] = command;
    modified = true;
  }

  if (!modified) {
    recordOperation(context, {
      type: "skip",
      description: `${options.label} scripts already configured`,
    });
    return false;
  }

  if (context.mode === "dry-run") {
    recordOperation(context, {
      type: "modify",
      description: `Would add ${options.label} scripts to package.json`,
      filePath: "package.json",
    });
    return true;
  }

  await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 });
  recordOperation(context, {
    type: "modify",
    description: `Added ${options.label} scripts to package.json`,
    filePath: "package.json",
  });
  return true;
}
