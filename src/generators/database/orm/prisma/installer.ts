// Prisma dependency installer

import type { ProjectContext } from "../../../../core/context/types";
import type { DatabaseProvider } from "../../types";
import { installDependencies } from "../../../../installers/dependency-installer";
import { getPrismaProviderDependencies } from "./providers/catalog";
import type { StepReporter } from "../../../../core/pipeline/reporter";

export async function installPrismaDependencies(
  context: ProjectContext,
  provider: DatabaseProvider,
  reporter: StepReporter,
): Promise<void> {
  const { dependencies, devDependencies } =
    getPrismaProviderDependencies(provider);

  const allDeps = [
    ...dependencies.map((d) => ({
      name: d.name,
      version: d.version ?? "latest",
      dev: false,
    })),
    ...devDependencies.map((d) => ({
      name: d.name,
      version: d.version ?? "latest",
      dev: true,
    })),
  ];
  await installDependencies(allDeps, context, reporter);
}
