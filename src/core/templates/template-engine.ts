// Template engine for generating files from templates
// Supports embedded templates and remote registry

import path from "node:path";
import { getFs } from "../../utils/fs";
import { getPackageRoot } from "../../utils/package-root";
import { terminal } from "../terminal";

/**
 * Template variables available during rendering
 */
export interface TemplateVariables {
  /** Project name from package.json */
  projectName: string;
  /** Framework name (next, react, etc.) */
  framework: string;
  /** Language (typescript or javascript) */
  language: string;
  /** Whether the project uses the src/ directory pattern */
  useSrcDir: boolean;
  /** Custom variables passed by the generator */
  [key: string]: unknown;
}

/**
 * A template that can be rendered into a file.
 * Supports embedded string templates and file-based templates.
 */
export interface Template {
  /** Template content (embedded) or path to template file */
  source: string;
  /** Destination path relative to project root */
  destination: string;
  /** Template variables for rendering */
  variables?: Record<string, unknown>;
  /** Whether this is a raw string template (not a file path) */
  inline?: boolean;
}

/**
 * Template engine for rendering and writing files.
 * Handles:
 * - Variable interpolation
 * - Safe file writing (never overwrites user changes if marked)
 * - Formatting preservation
 */
export class TemplateEngine {
  private templatesDir: string;

  constructor(templatesDir?: string) {
    this.templatesDir =
      templatesDir ?? path.resolve(getPackageRoot(), "templates");
  }

  /**
   * Render a single template into a string.
   * Supports {{ variable }} syntax for interpolation.
   */
  render(content: string, variables: TemplateVariables): string {
    // Templates are loaded from real .tpl files with their final,
    // intentional multi-level indentation already in place — not from
    // artificially-indented inline template literals. dedent() strips
    // "common leading whitespace" under the assumption that every line
    // shares one indent level to remove; applied to genuinely nested
    // source code (e.g. a top-level `import` at column 0 next to a
    // nested object property at column 2) it instead shifts nested
    // lines left by that amount, corrupting the output's indentation.
    let result = content;

    // Replace {{ variableName }} with actual values. The variable key is
    // regex-escaped first — keys come from internal callers, but a key
    // containing regex metacharacters (e.g. "foo.bar") would otherwise
    // produce an invalid or over-matching pattern.
    for (const [key, value] of Object.entries(variables)) {
      const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const placeholder = new RegExp(`\\{\\{\\s*${escapedKey}\\s*\\}\\}`, "g");
      result = result.replace(placeholder, String(value));
    }

    return result.trimStart();
  }

  /**
   * Load a template from the embedded templates directory.
   *
   * The path is validated against path traversal: after resolution it must
   * stay inside templatesDir. Without this check a templatePath such as
   * "../../package.json" would read arbitrary files shipped with the CLI.
   */
  async loadTemplate(templatePath: string): Promise<string> {
    const fullPath = path.resolve(this.templatesDir, templatePath);
    const rootWithSep = this.templatesDir.endsWith(path.sep)
      ? this.templatesDir
      : this.templatesDir + path.sep;

    if (fullPath !== this.templatesDir && !fullPath.startsWith(rootWithSep)) {
      throw new Error(
        `Invalid template path (escapes templates directory): ${templatePath}`,
      );
    }

    terminal.debug("Resolved template paths", {
      templatesDir: this.templatesDir,
      fullPath,
    });

    const fs = await getFs();

    if (!(await fs.pathExists(fullPath))) {
      throw new Error(`Template not found: ${templatePath}`);
    }

    return fs.readFile(fullPath, "utf-8");
  }
}
