# Changelog

All notable changes to this project will be documented here.

## 0.1.0

First public release.

- Added a stable error taxonomy: every `CliError` now carries a `code`, a
  `kind` (user/environment/bug), a recovery `fix`, and a deterministic exit
  code, and all throw sites are tagged with stable codes.
- Redacted secrets and stripped absolute user paths at the terminal boundary,
  with full redaction of captured external output on the error path.
- Added the `--json` flag (implies non-interactive) emitting a single versioned
  result envelope with the operations performed, the run mode, and typed errors.
- Suppressed animated output under CI and non-TTY pipes, and made scoped output
  configuration exception-safe via `terminal.withConfiguration()`.
- Wired npm publishing through Trusted Publishing (OIDC) with automatic
  provenance and no long-lived token; documented the bootstrap and prerelease
  channel.
- Added release-readiness guidance, CI, contribution templates, and security
  expectations.
- Added the CI-friendly `--yes` option for safe affirmative prompts.
- Continued centralization of terminal output and deterministic non-TTY output.
- Added Changesets-based version preparation. npm publishing remains disabled
  until the definitive package scope is owned and configured.
- Removed unused plugin-registry scaffolding and planner helpers that were not
  connected to the CLI or public API.
- Centralized prompt/spinner TTY decisions in `core/runtime` and renamed the
  template engine folder from `core/engine` to `core/templates`.
- Moved Tailwind and shadcn detection from generator folders into the shared
  `detectors/features` layer.
- Extracted the Prisma provider catalog from client generation and moved the
  Prisma detector into `detectors/features`.
- Moved Better Auth detection into `detectors/features` and isolated its
  Next.js proxy/middleware conventions.
- Centralized idempotent `package.json` script updates used by Prisma and Better
  Auth.
- Finalized the DXG identity: public package `@dxgjs/cli`, CLI command `dxg`,
  and repository `dxgjs/dxg-cli`.
