# Changesets

Create a changeset for every user-visible change:

```bash
pnpm changeset
```

Select `patch`, `minor`, or `major` and describe the change. Commit the created
Markdown file with the feature or fix.

The package is named `@dxgjs/cli` and is configured as a public scoped package.
Publishing runs through npm Trusted Publishing (OIDC) from the release workflow;
see [`docs/RELEASING.md`](../docs/RELEASING.md) for the one-time bootstrap and
the prerelease channel.
