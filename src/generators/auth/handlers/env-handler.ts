// Handler for .env.example generation and updates
import path from "node:path";
import { AuthHandler, type HandlerContext } from "./base";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";

export class EnvHandler extends AuthHandler {
  constructor(deps: HandlerContext) {
    super(deps);
  }

  async execute(): Promise<string | null> {
    const fs = await getFs();
    const envPath = path.join(this.ctx.rootPath, ".env.example");
    const newVars = await this.getEnvVars();

    if (!(await fs.pathExists(envPath))) {
      this.reporter.note("Creating missing environment template...");
      await this.createFile(envPath, newVars.join("\n") + "\n");
      return "Created .env.example";
    }

    const existingContent = await fs.readFile(envPath, "utf-8");
    const missingVars = newVars.filter((v) => {
      const varName = v.split("=")[0].replace("# ", "").trim();
      return varName && !existingContent.includes(varName);
    });

    if (missingVars.length === 0) {
      recordOperation(this.ctx, {
        type: "skip",
        description: ".env.example already configured",
      });
      return null;
    }

    if (this.ctx.mode === "dry-run") {
      recordOperation(this.ctx, {
        type: "modify",
        description: `Would add ${missingVars.length} variable(s) to .env.example`,
        filePath: ".env.example",
      });
      return null;
    }

    const updatedContent =
      existingContent.trimEnd() + "\n\n" + missingVars.join("\n") + "\n";
    await fs.writeFile(envPath, updatedContent, "utf-8");
    recordOperation(this.ctx, {
      type: "modify",
      description: `Added ${missingVars.length} variable(s) to .env.example`,
      filePath: ".env.example",
    });
    return `Updated .env.example`;
  }

  private async getEnvVars(): Promise<string[]> {
    return [
      "# Auth",
      `BETTER_AUTH_SECRET="${await this.generateSecureSecret()}"`,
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

  private async generateSecureSecret(): Promise<string> {
    const { randomBytes } = await import("crypto");
    return randomBytes(32).toString("base64url");
  }

  async getEnvContent(): Promise<string> {
    const vars = await this.getEnvVars();
    return vars.join("\n") + "\n";
  }
}
