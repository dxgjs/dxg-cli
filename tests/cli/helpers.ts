// Shared helpers for CLI black-box tests.
//
// These tests run the *built* binary (bin/index.js) as a child process
// against a throwaway project on disk, asserting only on its stdout/stderr
// and exit code — no internal imports, so they exercise the real CLI
// contract a user would hit.
//
// Every command is combined with --dry-run so the suite stays hermetic:
// the dependency installer and package-manager service short-circuit
// before any network call in dry-run mode (see
// src/installers/dependency-installer.ts and the `mode === "dry-run"`
// guards across the generators). Nothing is installed, nothing is fetched.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, writeFile, mkdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const execFileAsync = promisify(execFile);

export const CLI_PATH = path.resolve("bin/index.js");

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Run the built CLI inside `cwd`. Never throws on a non-zero exit — the
 * exit code is returned so tests can assert on failure paths too.
 */
export async function runCli(
  args: string[],
  cwd: string,
): Promise<RunResult> {
  const env = { ...process.env, FORCE_COLOR: "0" };
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [CLI_PATH, ...args],
      { cwd, env },
    );
    return { stdout, stderr, exitCode: 0 };
  } catch (error) {
    const e = error as {
      stdout?: string;
      stderr?: string;
      code?: number;
    };
    return {
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? "",
      exitCode: typeof e.code === "number" ? e.code : 1,
    };
  }
}

/**
 * Scaffold a minimal Next.js App Router + TypeScript project in a fresh
 * temp directory. Just enough on disk for the detection pipeline to
 * recognize the framework, language, and router. Returns the project
 * root; call `cleanup()` in an afterEach/afterAll to remove it.
 */
export async function scaffoldNextProject(): Promise<{
  dir: string;
  cleanup: () => Promise<void>;
}> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dxg-cli-"));

  await writeFile(
    path.join(dir, "package.json"),
    JSON.stringify(
      {
        name: "temp-app",
        version: "0.0.0",
        private: true,
        dependencies: { next: "15.0.0", react: "19.0.0" },
      },
      null,
      2,
    ),
    "utf-8",
  );

  await writeFile(
    path.join(dir, "next.config.mjs"),
    "export default {};\n",
    "utf-8",
  );

  await writeFile(
    path.join(dir, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { jsx: "preserve" } }, null, 2),
    "utf-8",
  );

  // app/ marks the App Router; a page anchors it as a real route tree.
  await mkdir(path.join(dir, "app"), { recursive: true });
  await writeFile(
    path.join(dir, "app", "page.tsx"),
    "export default function Page() {\n  return null;\n}\n",
    "utf-8",
  );

  return {
    dir,
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

/**
 * Extend a scaffolded project with a fully-configured Prisma (PostgreSQL)
 * setup: provider deps + devDeps in package.json, a schema with a postgresql
 * datasource, a lib/prisma.ts client, and the four db:* scripts. Enough for
 * detectPrisma to report `isConfigured`, so a follow-up `add database` finds
 * the base already present. Mirrors what an earlier `dxg add database` leaves.
 */
export async function configurePrisma(dir: string): Promise<void> {
  const pkgPath = path.join(dir, "package.json");
  const pkg = JSON.parse(await readFile(pkgPath, "utf-8"));
  pkg.dependencies = {
    ...pkg.dependencies,
    "@prisma/client": "^6.0.0",
    "@prisma/adapter-pg": "^6.0.0",
    pg: "^8.0.0",
    dotenv: "^16.0.0",
  };
  pkg.devDependencies = {
    ...pkg.devDependencies,
    prisma: "^6.0.0",
    "@types/node": "^22.0.0",
    "@types/pg": "^8.0.0",
  };
  pkg.scripts = {
    ...pkg.scripts,
    "db:generate": "prisma generate",
    "db:push": "prisma db push",
    "db:seed": "prisma db seed",
    "db:studio": "prisma studio",
  };
  await writeFile(pkgPath, JSON.stringify(pkg, null, 2), "utf-8");

  await mkdir(path.join(dir, "lib"), { recursive: true });
  await writeFile(
    path.join(dir, "lib", "prisma.ts"),
    "export const prisma = {};\n",
    "utf-8",
  );

  await mkdir(path.join(dir, "prisma"), { recursive: true });
  await writeFile(
    path.join(dir, "prisma", "schema.prisma"),
    'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n' +
      'generator client {\n  provider = "prisma-client-js"\n}\n',
    "utf-8",
  );
}

/**
 * Give a scaffolded project an App Router layout that imports a global
 * stylesheet, plus the stylesheet itself. Tailwind detection keys off the
 * layout (router type) and the CSS file, so this is the baseline a real Next
 * project ships with — without it, `add tailwind` would also have to *create*
 * globals.css, which muddies the operation sequence under test.
 */
export async function addGlobalCss(
  dir: string,
  cssContent: string,
): Promise<void> {
  await writeFile(
    path.join(dir, "app", "layout.tsx"),
    "import './globals.css';\n" +
      "export default function Layout({ children }: { children: React.ReactNode }) {\n" +
      "  return children;\n}\n",
    "utf-8",
  );
  await writeFile(path.join(dir, "app", "globals.css"), cssContent, "utf-8");
}

/**
 * Mark a scaffolded project as already having shadcn/ui initialized by writing
 * a minimal components.json at the root — the sole file detectShadcn keys off.
 * Mirrors what an earlier `dxg add ui` leaves, so a follow-up run is a repair.
 */
export async function configureShadcn(dir: string): Promise<void> {
  await writeFile(
    path.join(dir, "components.json"),
    JSON.stringify(
      { style: "default", aliases: { ui: "@/components/ui" } },
      null,
      2,
    ),
    "utf-8",
  );
}

/**
 * Extend a scaffolded project with a fully-configured Tailwind v4 (CSS-first)
 * setup: v4 deps, a postcss.config.mjs referencing @tailwindcss/postcss, and a
 * globals.css that already imports tailwindcss + tw-animate-css. Mirrors what
 * an earlier `dxg add tailwind` (v4) leaves, so a follow-up run is a repair.
 */
export async function configureTailwindV4(dir: string): Promise<void> {
  const pkgPath = path.join(dir, "package.json");
  const pkg = JSON.parse(await readFile(pkgPath, "utf-8"));
  pkg.devDependencies = {
    ...pkg.devDependencies,
    tailwindcss: "^4.0.0",
    "@tailwindcss/postcss": "^4.0.0",
  };
  pkg.dependencies = { ...pkg.dependencies, "tw-animate-css": "^1.0.0" };
  await writeFile(pkgPath, JSON.stringify(pkg, null, 2), "utf-8");

  await writeFile(
    path.join(dir, "postcss.config.mjs"),
    "export default { plugins: { '@tailwindcss/postcss': {} } };\n",
    "utf-8",
  );
  await addGlobalCss(
    dir,
    '@import "tailwindcss";\n@import "tw-animate-css";\nbody {}\n',
  );
}

/**
 * Extend a scaffolded project with a fully-configured Tailwind v3 (config-file)
 * setup: v3 deps, tailwind.config.js with Next content paths, postcss.config.js,
 * and a globals.css carrying the @tailwind directives. Mirrors what an earlier
 * `dxg add tailwind --version v3` leaves.
 */
export async function configureTailwindV3(dir: string): Promise<void> {
  const pkgPath = path.join(dir, "package.json");
  const pkg = JSON.parse(await readFile(pkgPath, "utf-8"));
  pkg.devDependencies = {
    ...pkg.devDependencies,
    tailwindcss: "^3.0.0",
    postcss: "^8.0.0",
    autoprefixer: "^10.0.0",
  };
  pkg.dependencies = { ...pkg.dependencies, "tailwindcss-animate": "^1.0.0" };
  await writeFile(pkgPath, JSON.stringify(pkg, null, 2), "utf-8");

  await writeFile(
    path.join(dir, "tailwind.config.js"),
    "module.exports = { content: ['./app/**/*.{ts,tsx}'] };\n",
    "utf-8",
  );
  await writeFile(
    path.join(dir, "postcss.config.js"),
    "module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } };\n",
    "utf-8",
  );
  await addGlobalCss(
    dir,
    "@tailwind base;\n@tailwind components;\n@tailwind utilities;\nbody {}\n",
  );
}
