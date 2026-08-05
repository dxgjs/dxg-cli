// TypeScript type-stripping transformer for templates.
//
// Converts .tsx → .jsx and .ts → .js while preserving JSX syntax and
// formatting. Based on shadcn-ui's approach: uses Babel's
// @babel/plugin-transform-typescript (which ONLY strips types, doesn't compile
// JSX) + recast for format-preserving print.
//
// This is specifically for TEMPLATE rendering, not bulk project transformation
// (see src/transformers/transformation-pipeline.ts for that). Templates are
// single-file, already-rendered strings that need type-stripping before writing
// to a JavaScript project.

import { transformFromAstSync } from "@babel/core";
import { parse, type ParserOptions, type ParserPlugin } from "@babel/parser";
import transformTypescript from "@babel/plugin-transform-typescript";
import * as recast from "recast";

/**
 * Babel parser options for TS/TSX templates. Babel 8 enables most ECMAScript
 * proposals by default (class fields, optional chaining, top-level await, etc.),
 * so only the two non-default syntaxes our templates use need to be requested:
 * `typescript` (type-stripping target) and `jsx`.
 */
const PARSE_OPTIONS: ParserOptions = {
  sourceType: "module",
  allowImportExportEverywhere: true,
  allowReturnOutsideFunction: true,
  startLine: 1,
  tokens: true,
  plugins: ["typescript", "jsx"] as ParserPlugin[],
};

/**
 * Strip TypeScript types from source code while preserving JSX syntax and
 * formatting. Returns plain JavaScript/JSX that can be written to a .js/.jsx file.
 *
 * @param sourceCode — TypeScript/TSX source code
 * @returns JavaScript/JSX code with types removed
 * @throws Error if parsing or transformation fails
 *
 * @example
 * const tsx = 'const foo: string = <div>Hello</div>';
 * const jsx = stripTypeScript(tsx);
 * // Result: 'const foo = <div>Hello</div>'
 */
export function stripTypeScript(sourceCode: string): string {
  // Parse the source into an AST using recast (which preserves formatting metadata)
  const ast = recast.parse(sourceCode, {
    parser: {
      parse: (code: string) => parse(code, PARSE_OPTIONS),
    },
  });

  // Transform the AST to strip TypeScript-specific syntax. The
  // transformTypescript plugin removes type annotations, interfaces, enums,
  // and other TS-only constructs. It does NOT compile JSX — that's the key
  // difference from SWC, which couples type-stripping with JSX compilation.
  const result = transformFromAstSync(ast, sourceCode, {
    cloneInputAst: false,
    code: false, // We only need the AST, recast will print it
    ast: true,
    plugins: [transformTypescript],
    configFile: false, // Don't load user's babel.config.js
  });

  if (!result?.ast) {
    throw new Error(
      "Failed to strip TypeScript types: Babel transformation returned no AST",
    );
  }

  // Print the transformed AST back to code. recast preserves the original
  // formatting style (indentation, line breaks, etc.) rather than reformatting
  // everything, making the output more readable and closer to the original.
  return recast.print(result.ast).code;
}
