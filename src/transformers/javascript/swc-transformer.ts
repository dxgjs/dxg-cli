// SWC-based transformer for JavaScript/TypeScript compilation
// Used for fast bulk transformations and TSX → JSX compilation

import { transform, type Options as SwcOptions } from "@swc/core";
import type { ProjectContext } from "../../core/context/types";
import type { Transformer, TransformResult } from "../types";

export interface SwcTransformOptions {
  /** Target ECMAScript version */
  target?: string;
  /** Strip TypeScript types */
  stripTypes?: boolean;
  /** JSX transform mode */
  jsx?: "react" | "preserve";
  /** Custom SWC options to merge */
  overrides?: Partial<SwcOptions>;
}

const DEFAULT_SWC_OPTIONS: SwcOptions = {
  jsc: {
    parser: {
      syntax: "typescript",
      tsx: true,
      decorators: false,
      dynamicImport: true,
    },
    target: "es2022",
  },
  module: {
    type: "es6",
  },
  sourceMaps: false,
};

export class SwcTransformer implements Transformer {
  readonly name = "swc-transformer";

  canHandle(filePath: string): boolean {
    return /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/.test(filePath);
  }

  async transform(
    sourceCode: string,
    _context: ProjectContext,
    options?: Record<string, unknown>,
  ): Promise<TransformResult> {
    const opts = options as SwcTransformOptions | undefined;

    const swcOptions: SwcOptions = {
      ...DEFAULT_SWC_OPTIONS,
      ...opts?.overrides,
    };

    // Adjust parser based on file extension if needed
    if (opts?.jsx === "react") {
      swcOptions.jsc = {
        ...swcOptions.jsc,
        transform: {
          react: {
            runtime: "automatic",
            development: false,
            refresh: false,
          },
        },
      };
    }

    if (opts?.stripTypes) {
      // Keep the parser but only emit JavaScript
      swcOptions.jsc = {
        ...swcOptions.jsc,
        parser: {
          syntax: "typescript",
          tsx: true,
        },
      };
      // No target change needed - SWC strips types by default for TS input
    }

    try {
      const result = await transform(sourceCode, swcOptions);

      return {
        changed: result.code !== sourceCode,
        code: result.code,
        changes: result.code !== sourceCode ? ["Compiled with SWC"] : [],
      };
    } catch (error) {
      throw new Error(
        `SWC transformation failed: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }
}
