# Changesets

Create a changeset for every user-visible change:

```bash
pnpm changeset
```

Select `patch`, `minor`, or `major` and describe the change. Commit the created
Markdown file with the feature or fix.

The package is now named `@dxgjs/cli` and is configured as a public scoped
package. Publishing remains deliberately absent from the current workflow until
npm Trusted Publishing is configured for the `dxgjs/dxg-cli` repository.
