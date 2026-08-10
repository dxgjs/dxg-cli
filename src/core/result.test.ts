import { describe, expect, it } from "vitest";
import type { Operation, Diagnostic, Warning, NextStep, Result } from "./result";
import { ResultRenderer } from "./result";

describe("Result Model", () => {
  it("should create an operation with success status", () => {
    const op: Operation = {
      id: "create-file",
      status: "success",
      message: "Created tailwind.config.js",
      details: { path: "tailwind.config.js" },
      stepName: "install-tailwind"
    };

    expect(op.id).toBe("create-file");
    expect(op.status).toBe("success");
    expect(op.message).toBe("Created tailwind.config.js");
    // Cast details to the expected type for this test
    expect((op.details as { path: string }).path).toBe("tailwind.config.js");
    expect(op.stepName).toBe("install-tailwind");
  });

  it("should create an operation with skipped status", () => {
    const op: Operation = {
      id: "skip-install",
      status: "skipped",
      message: "Skipped package already installed",
      stepName: "install-deps"
    };

    expect(op.status).toBe("skipped");
    expect(op.message).toBe("Skipped package already installed");
  });

  it("should create an operation with failed status", () => {
    const op: Operation = {
      id: "failed-install",
      status: "failed",
      message: "Failed to install package",
      details: { error: "Network timeout" },
      stepName: "install-deps"
    };

    expect(op.status).toBe("failed");
    expect(op.message).toBe("Failed to install package");
    // Cast details to the expected type for this test
    expect((op.details as { error: string }).error).toBe("Network timeout");
  });

  it("should create a diagnostic", () => {
    const diagnostic: Diagnostic = {
      type: "dependency",
      message: "Peer dependency conflict detected",
      details: { package: "tailwindcss", version: "^3.0.0" }
    };

    expect(diagnostic.type).toBe("dependency");
    expect(diagnostic.message).toBe("Peer dependency conflict detected");
    // Cast details to the expected type for this test
    expect((diagnostic.details as { package: string }).package).toBe("tailwindcss");
  });

  it("should create a warning", () => {
    const warning: Warning = {
      code: "PEER_DEPENDENCY_CONFLICT",
      message: "Volume mismatch detected between tailwindcss and postcss"
    };

    expect(warning.code).toBe("PEER_DEPENDENCY_CONFLICT");
    expect(warning.message).toBe("Volume mismatch detected between tailwindcss and postcss");
  });

  it("should create a warning without code", () => {
    const warning: Warning = {
      message: "Consider updating your dependencies"
    };

    expect(warning.message).toBe("Consider updating your dependencies");
    expect(warning.code).toBeUndefined();
  });

  it("should create a next step", () => {
    const step: NextStep = {
      description: "Configure your environment variables",
      command: "dxg configure env"
    };

    expect(step.description).toBe("Configure your environment variables");
    expect(step.command).toBe("dxg configure env");
  });

  it("should create a next step without command", () => {
    const step: NextStep = {
      description: "Review the generated configuration"
    };

    expect(step.description).toBe("Review the generated configuration");
    expect(step.command).toBeUndefined();
  });

  it("should create a complete result", () => {
    const result: Result = {
      operations: [
        {
          id: "create-config",
          status: "success",
          message: "Created tailwind.config.js",
          stepName: "install-tailwind"
        },
        {
          id: "skip-install",
          status: "skipped",
          message: "Skipped postcss already installed",
          stepName: "install-deps"
        }
      ],
      diagnostics: [
        {
          type: "version",
          message: "Using Tailwind CSS v3.0.0",
          details: { version: "3.0.0" }
        }
      ],
      warnings: [
        {
          code: "PEER_DEPENDENCY_CONFLICT",
          message: "Volume mismatch detected between tailwindcss and postcc"
        }
      ],
      nextSteps: [
        {
          description: "Configure your environment variables",
          command: "dxg configure env"
        },
        {
          description: "Review the generated configuration"
        }
      ],
      dryRun: false,
      errors: []
    };

    expect(result.operations).toHaveLength(2);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.nextSteps).toHaveLength(2);
    expect(result.dryRun).toBe(false);
    expect(result.errors).toHaveLength(0);
  });

  it("should create a result with dry-run flag", () => {
    const result: Result = {
      operations: [],
      diagnostics: [],
      warnings: [],
      nextSteps: [],
      dryRun: true,
      errors: []
    };

    expect(result.dryRun).toBe(true);
  });

  it("should create a result with errors", () => {
    const result: Result = {
      operations: [],
      diagnostics: [],
      warnings: [],
      nextSteps: [],
      dryRun: false,
      errors: [
        new Error("Failed to connect to database"),
        { code: "MISSING_DEPENDENCY", message: "PostgreSQL client not found" }
      ]
    };

    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toBeInstanceOf(Error);
    // Check if the second error is the object type (not Error instance)
    if (!(result.errors[1] instanceof Error)) {
      expect((result.errors[1] as { code: string }).code).toBe("MISSING_DEPENDENCY");
    }
  });
});

describe("ResultRenderer", () => {
  it("should convert a result to JSON envelope", () => {
    const result: Result = {
      operations: [
        {
          id: "create-file",
          status: "success",
          message: "Created tailwind.config.js",
          stepName: "install-tailwind"
        }
      ],
      diagnostics: [],
      warnings: [],
      nextSteps: [],
      dryRun: false,
      errors: []
    };

    const envelope = ResultRenderer.toJsonEnvelope(result, "add tailwind", "1.0.0");

    expect(envelope.dxg).toBe(1);
    expect(envelope.command).toBe("add tailwind");
    expect(envelope.ok).toBe(true);
    expect(envelope.mode).toBe("live");
    expect(envelope.version).toBe("1.0.0");
    expect(envelope.operations).toHaveLength(1);
    expect(envelope.operations[0]).toHaveProperty("type", "create");
    expect(envelope.operations[0]).toHaveProperty("description", "Created tailwind.config.js");
    expect(envelope.operations[0]).toHaveProperty("step", "install-tailwind");
    expect(envelope.error).toBeNull();
  });

  it("should convert a result with errors to JSON envelope", () => {
    const result: Result = {
      operations: [],
      diagnostics: [],
      warnings: [],
      nextSteps: [],
      dryRun: false,
      errors: [new Error("Database connection failed")]
    };

    const envelope = ResultRenderer.toJsonEnvelope(result, "add database", "1.0.0");

    expect(envelope.ok).toBe(false);
    expect(envelope.error).not.toBeNull();
    expect(envelope.error?.code).toBe("RESULT_ERROR");
    expect(envelope.error?.kind).toBe("user");
    expect(envelope.error?.message).toContain("Encountered 1 error");
  });

  it("should convert a dry-run result to JSON envelope", () => {
    const result: Result = {
      operations: [],
      diagnostics: [],
      warnings: [],
      nextSteps: [],
      dryRun: true,
      errors: []
    };

    const envelope = ResultRenderer.toJsonEnvelope(result, "add tailwind", "1.0.0");

    expect(envelope.mode).toBe("dry-run");
  });

  it("should convert a result to human-readable string", () => {
    const result: Result = {
      operations: [
        {
          id: "create-config",
          status: "success",
          message: "Created tailwind.config.js",
          stepName: "install-tailwind"
        },
        {
          id: "skip-deps",
          status: "skipped",
          message: "Skipped dependencies already installed",
          stepName: "install-deps"
        }
      ],
      diagnostics: [],
      warnings: [
        {
          code: "PEER_WARNING",
          message: "Peer warning"
        }
      ],
      nextSteps: [
        {
          description: "Start the development server",
          command: "dxg dev"
        }
      ],
      dryRun: false,
      errors: []
    };

    const output = ResultRenderer.toHumanString(result);

    expect(output).toContain("Operations:");
    expect(output).toContain("  ✔ Created tailwind.config.js");
    expect(output).toContain("  ○ Skipped dependencies already installed");
    expect(output).toContain("Warnings:");
    expect(output).toContain("  ⚠ Peer warning");
    expect(output).toContain("Next steps:");
    expect(output).toContain("  1. Start the development server");
    expect(output).toContain("     Run: dxg dev");
  });

  it("should convert a dry-run result to human-readable string", () => {
    const result: Result = {
      operations: [],
      diagnostics: [],
      warnings: [],
      nextSteps: [],
      dryRun: true,
      errors: []
    };

    const output = ResultRenderer.toHumanString(result);

    expect(output).toContain("  ⚠ This was a dry-run - no changes were made");
  });

  it("should handle empty result gracefully", () => {
    const result: Result = {
      operations: [],
      diagnostics: [],
      warnings: [],
      nextSteps: [],
      dryRun: false,
      errors: []
    };

    const output = ResultRenderer.toHumanString(result);
    expect(output).toBe("");
  });
});