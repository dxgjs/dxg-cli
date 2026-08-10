/**
 * Result model - separates "what happened" from "how it is displayed"
 * This model captures the outcome of operations for rendering by the terminal layer
 */

import { terminalSymbols } from "./terminal/symbols";

export interface Operation {
  /** Unique identifier for the operation */
  id: string;
  /** Status of the operation */
  status: 'success' | 'skipped' | 'failed';
  /** Human-readable message describing what happened */
  message?: string;
  /** Additional details about the operation */
  details?: unknown;
  /** Which pipeline step produced this operation */
  stepName?: string;
}

export interface Diagnostic {
  /** Type/category of the diagnostic */
  type: string;
  /** Human-readable message */
  message: string;
  /** Additional details */
  details?: unknown;
}

export interface Warning {
  /** Machine-readable error code */
  code?: string;
  /** Human-readable message */
  message: string;
}

export interface NextStep {
  /** Description of what the user should do next */
  description: string;
  /** Optional command to run */
  command?: string;
}

export interface Result {
  /** List of operations performed */
  operations: Operation[];
  /** Diagnostics from the execution */
  diagnostics: Diagnostic[];
  /** Warnings encountered */
  warnings: Warning[];
  /** Suggested next steps for the user */
  nextSteps: NextStep[];
  /** Whether this was a dry-run execution */
  dryRun: boolean;
  /** Any errors that occurred */
  errors: (Error | { code: string; message: string })[];
}

/**
 * Simple renderer that converts a Result to terminal output and JSON
 * This is a proof of concept - actual rendering will be handled by the terminal layer
 */
export class ResultRenderer {
  /**
   * Convert a Result to a JSON envelope (compatible with existing json-output.ts)
   */
  static toJsonEnvelope(result: Result, command: string, version: string): {
    dxg: number;
    command: string;
    ok: boolean;
    mode: "live" | "dry-run";
    version: string;
    operations: Array<{
      type: string;
      description: string;
      step?: string;
    }>;
    error: {
      code: string;
      kind: string;
      message: string;
      fix: string[];
    } | null;
  } {
    return {
      dxg: 1,
      command,
      ok: result.errors.length === 0,
      mode: result.dryRun ? "dry-run" : "live",
      version,
      operations: result.operations.map(op => ({
        type: op.status === 'failed' ? 'error' : op.status === 'skipped' ? 'skip' : 'create', // Simplified mapping
        description: op.message || op.id,
        ...(op.stepName ? { step: op.stepName } : {})
      })),
      error: result.errors.length > 0
        ? {
            code: "RESULT_ERROR",
            kind: "user",
            message: `Encountered ${result.errors.length} error(s)`,
            fix: ["Check the error details for more information"]
          }
        : null
    };
  }

  /**
   * Convert a Result to a human-readable string for terminal output
   */
  static toHumanString(result: Result): string {
    const lines: string[] = [];

    if (result.operations.length > 0) {
      lines.push("Operations:");
      for (const op of result.operations) {
        const statusSymbol = op.status === 'success' ? terminalSymbols.success
                          : op.status === 'skipped' ? '○'
                          : terminalSymbols.error;
        lines.push(`  ${statusSymbol} ${op.message || op.id}`);
        if (op.details) {
          lines.push(`    Details: ${JSON.stringify(op.details)}`);
        }
      }
    }

    if (result.warnings.length > 0) {
      lines.push("");
      lines.push("Warnings:");
      for (const warning of result.warnings) {
        lines.push(`  ${terminalSymbols.warning} ${warning.message}`);
      }
    }

    if (result.nextSteps.length > 0) {
      lines.push("");
      lines.push("Next steps:");
      for (const [index, step] of result.nextSteps.entries()) {
        lines.push(`  ${index + 1}. ${step.description}`);
        if (step.command) {
          lines.push(`     Run: ${step.command}`);
        }
      }
    }

    if (result.dryRun) {
      lines.push("");
      lines.push(`  ${terminalSymbols.warning} This was a dry-run - no changes were made`);
    }

    return lines.join('\n');
  }
}