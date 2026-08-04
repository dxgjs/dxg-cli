# Changelog

All notable changes to this project will be documented here.

## Unreleased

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
