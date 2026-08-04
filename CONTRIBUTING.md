# Contributing to DXG

Thanks for helping improve DXG. The project targets safe, predictable CLI
automation for real user projects.

## Development

Use Node.js 20 or newer and pnpm:

```bash
pnpm install
pnpm check
pnpm build
```

## CLI rules

- Keep normal output short and actionable.
- Use `terminal` or `StepReporter`; do not add direct `console.*`, `ora`, or
  `picocolors` calls in application modules.
- Preserve `--dry-run`, `--silent`, `--verbose`, `--debug`, `--yes`,
  `--no-interactive`, and `--json`.
- Keep the `--json` envelope and error `code`s stable; grow them additively.
- Never print secrets, raw external stderr, or absolute user paths by default.
- Errors should explain what failed, why, and how the user can recover.
- Interactive behavior must have a safe non-interactive path for CI.

## Pull requests

Explain user-visible behavior, include tests for regressions, and mention any
destructive or overwrite behavior. Keep changes focused and update the
changelog for release-relevant changes.

For every user-visible change, run `pnpm changeset`, choose the semantic version
impact, and commit the generated file. The automation prepares version pull
requests; publishing to npm runs through Trusted Publishing once ownership is
verified.

See [`docs/RELEASING.md`](./docs/RELEASING.md) for the release process and the
checklist to activate npm publishing.
