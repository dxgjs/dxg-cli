// Task: .env.example generation and top-up.
//
// Always runs (guard "run"): deciding "already configured" requires reading the
// existing file and diffing the required variables. When nothing is missing the
// task records a skip — runTasks' ambient scope classifies it.

import path from "node:path";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import type { GeneratorTask } from "../../../core/task/types";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";

export function envTask(): GeneratorTask<BetterAuthDetectionResult> {
  return {
    name: "env",
    guard: () => "run",
    async apply(_detection, { ctx, reporter }) {
      const fs = await getFs();
      const envPath = path.join(ctx.rootPath, ".env.example");
      const newVars = await getEnvVars();

      if (!(await fs.pathExists(envPath))) {
        reporter.note("Creating missing environment template...");
        await writeTrackedFile(ctx, envPath, newVars.join("\n") + "\n");
        return { status: "applied", messages: ["Created .env.example"] };
      }

      const existingContent = await fs.readFile(envPath, "utf-8");
      const missingVars = newVars.filter((v) => {
        const varName = v.split("=")[0].replace("# ", "").trim();
        return varName && !existingContent.includes(varName);
      });

      if (missingVars.length === 0) {
        recordOperation(ctx, {
          type: "skip",
          description: ".env.example already configured",
        });
        return { status: "verified", messages: [] };
      }

      if (ctx.mode === "dry-run") {
        recordOperation(ctx, {
          type: "modify",
          description: `Would add ${missingVars.length} variable(s) to .env.example`,
          filePath: ".env.example",
        });
        return { status: "skipped-dry-run", messages: [] };
      }

      const updatedContent =
        existingContent.trimEnd() + "\n\n" + missingVars.join("\n") + "\n";
      await fs.writeFile(envPath, updatedContent, "utf-8");
      recordOperation(ctx, {
        type: "modify",
        description: `Added ${missingVars.length} variable(s) to .env.example`,
        filePath: ".env.example",
      });
      return { status: "applied", messages: ["Updated .env.example"] };
    },
  };
}

async function getEnvVars(): Promise<string[]> {
  return [
    "# Auth",
    `BETTER_AUTH_SECRET="${await generateSecureSecret()}"`,
    `BETTER_AUTH_URL="http://localhost:3000"`,
    "",
    "# Database (uncomment if using Prisma)",
    '# DATABASE_URL="postgresql://user:password@localhost:5432/mydb"',
    "",
    "# Social Providers (uncomment as needed)",
    "# GITHUB_CLIENT_ID=",
    "# GITHUB_CLIENT_SECRET=",
    "# GOOGLE_CLIENT_ID=",
    "# GOOGLE_CLIENT_SECRET=",
  ];
}

async function generateSecureSecret(): Promise<string> {
  const { randomBytes } = await import("crypto");
  return randomBytes(32).toString("base64url");
}
