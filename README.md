# DXG — Developer Experience Generator

> Framework-aware project automation for modern web applications.

[![CI](https://github.com/dxgjs/dxg-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/dxgjs/dxg-cli/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

DXG helps you add and maintain common project capabilities without manually
repeating setup work. It detects the project, plans the required operations,
installs dependencies, updates files safely, and records what happened.

## What DXG can do

- Detect a Next.js project, its language, router, and package manager.
- Initialize DXG configuration with `dxg init`.
- Add Tailwind CSS with `dxg add tailwind`.
- Add and repair Prisma database setup with `dxg add database`.
- Add Better Auth with `dxg add auth`.
- Initialize shadcn/ui and add components with `dxg add ui`.
- Audit a project with `dxg doctor`.
- Apply supported migrations with `dxg migrate`.
- Preview changes with `--dry-run`.
- Keep output concise, predictable, and CI-friendly.

> **Current scope:** Next.js is the supported framework. Prisma is the
> supported database adapter. Drizzle is exposed as planned work and is not
> ready for production use yet.

## Requirements

- Node.js 20 or newer
- npm, pnpm, yarn, or Bun
- An existing Next.js project

## Installation

Install DXG globally:

```bash
npm install --global @dxgjs/cli
# or
pnpm add --global @dxgjs/cli
```

You can also run it without a global installation:

```bash
npx @dxgjs/cli --help
pnpm dlx @dxgjs/cli --help
```

## Quick start

Run DXG from the root of your Next.js project:

```bash
dxg init
dxg add tailwind
dxg add database --orm prisma --provider postgresql
dxg add auth
dxg add ui --components button,card,dialog
```

Before changing a project, preview the plan:

```bash
dxg add database --dry-run
```

DXG is designed to be idempotent. Running a command again generally detects
existing configuration and repairs or skips it instead of blindly overwriting
your files.

## Commands

| Command | Purpose |
| --- | --- |
| `dxg init` | Create a `dxg.config.ts` or `dxg.config.mjs` file. |
| `dxg add tailwind` | Install and configure Tailwind CSS. |
| `dxg add database` | Install and configure Prisma. |
| `dxg add auth` | Install and configure Better Auth. |
| `dxg add ui` | Initialize shadcn/ui and optionally add components. |
| `dxg doctor` | Check the project for common configuration issues. |
| `dxg migrate` | Apply pending framework/tooling migrations. |
| `dxg --help` | Show all commands and options. |

### Command-specific options

```bash
dxg add tailwind --help
dxg add tailwind --version v4

dxg add database --orm prisma --provider postgresql --seed

dxg add auth --examples --proxy

dxg add ui --components button,card,dialog
```

For `dxg add ui`, component names must contain only lowercase letters, digits,
and dashes.

## Global options and output modes

| Option | Behavior |
| --- | --- |
| `--dry-run` | Preview operations without writing files or installing packages. |
| `--silent` | Suppress user-facing progress output; the exit code still indicates success/failure. |
| `--verbose` | Show detailed operation notes. |
| `--debug` | Show internal diagnostics and stack traces. Opt in explicitly. |
| `--yes` | Accept safe prompts automatically for CI/non-interactive use. |
| `--force` | Explicitly allow destructive overwrite/regeneration operations. |
| `--no-interactive` | Never prompt; fail instead of asking. Implied under CI. |
| `--json` | Emit a single machine-readable JSON result to stdout (implies `--no-interactive`). |

DXG follows the principles of [clig.dev](https://clig.dev/): normal output is
short and actionable, progress is shown only when useful, and diagnostics are
opt-in. Spinners are disabled automatically when output is not connected to a
TTY, so CI logs and pipes remain deterministic.

### CI example

Use `--yes` for safe affirmative prompts and keep `--force` explicit when an
operation may overwrite existing work:

```bash
dxg add database --yes --dry-run
dxg add database --yes
dxg add auth --yes
```

If a command fails, DXG returns a non-zero exit code. In normal mode, errors
explain **what** failed, **why**, and **how to fix it**. Use `--debug` when
reporting a problem. Do not share logs containing credentials or tokens.

### Machine-readable output

Use `--json` to consume results from a script or CI job. It implies
`--no-interactive` and prints a single versioned envelope to stdout:

```bash
dxg add database --json
```

```json
{
  "dxg": 1,
  "command": "add database",
  "ok": true,
  "mode": "live",
  "version": "0.1.0",
  "operations": [
    { "type": "install", "description": "Install Prisma" }
  ],
  "error": null
}
```

On failure, `ok` is `false` and `error` (otherwise `null`) carries a stable
`code`, a `kind` (`user`, `environment`, or `bug`), a `message`, and a `fix`
array. The leading `dxg` field is the envelope schema version — grown additively,
never repurposed. Branch on `error.code` rather than parsing messages; the codes
are part of the CLI contract. Secrets and absolute paths are redacted from every
field.

## Configuration

`dxg init` generates a configuration file. You can also create one manually:

```typescript
import type { DxgConfig } from "@dxgjs/cli";

const config: DxgConfig = {
  paths: {
    root: "src",
    lib: "@/lib",
    components: "@/components",
    hooks: "@/hooks",
    globalCss: "src/app/globals.css",
  },
  generators: {
    tailwind: { version: "v4" },
    database: {
      orm: "prisma",
      provider: "postgresql",
      seed: false,
    },
    auth: {
      provider: "better-auth",
      orm: "prisma",
      examplePages: false,
      routeProtection: false,
    },
    ui: { theme: "default" },
  },
};

export default config;
```

The configuration is loaded from the project root and validated before the
pipeline runs.

## Programmatic API

DXG also exposes its core building blocks for integrations and custom tooling:

```typescript
import { Terminal, terminal } from "@dxgjs/cli";

terminal.configure({ verbose: true });
terminal.info("Starting a custom integration");

const output: string[] = [];
const isolatedTerminal = new Terminal({
  stdout: (message) => output.push(message),
  stderr: (message) => output.push(message),
});
```

The exported `Terminal` supports injectable writers for tests and integrations.
Call `reset()` when reusing an instance across independent runs.

The public package also exports configuration helpers, detectors, the pipeline,
generators, migration utilities, and transformation helpers. See generated
TypeScript declarations in `dist/` after `pnpm build` for the complete API.

## Safety guarantees

- `--dry-run` avoids normal file writes and package installation.
- Destructive regeneration requires `--force` or an explicit interactive choice.
- Absolute paths are compacted in user-facing messages where possible.
- Raw package-manager stderr is not repeated in normal error output.
- Secrets and internal objects are reserved for explicit debug output.
- Operations are tracked so summaries can distinguish created, modified,
  regenerated, installed, skipped, and failed work.

## Development

```bash
git clone https://github.com/dxgjs/dxg-cli.git
cd dxg-cli
pnpm install

pnpm check       # lint, typecheck, unit tests
pnpm test:cli    # build and run CLI black-box tests
pnpm build       # ESM, CJS, and TypeScript declarations
```

### Versioning and releases

DXG uses [Changesets](https://github.com/changesets/changesets) and semantic
versioning. Contributors run `pnpm changeset` for user-visible changes. A
GitHub workflow prepares version pull requests from changes merged into `main`.

The package `@dxgjs/cli` is published to npm as a public scoped package.
Publishing is wired to npm Trusted Publishing from the release workflow once the
organization ownership is verified. Before the first public release, publish a
prerelease and test installation from a clean project.

See the detailed [release process](./docs/RELEASING.md).

The project uses Node.js 20+ and tests on Ubuntu, Windows, and macOS through
GitHub Actions.

## Contributing and security

Please read:

- [Contributing guide](./CONTRIBUTING.md)
- [Changelog](./CHANGELOG.md)
- [Security policy](./SECURITY.md)
- [Issue templates](./.github/ISSUE_TEMPLATE/)

When contributing CLI behavior, preserve the normal/verbose/debug/silent
contract, provide a non-interactive path, and avoid direct `console.*`, `ora`,
or `picocolors` usage outside the terminal boundary.

## License

DXG is distributed under the [MIT License](./LICENSE).
