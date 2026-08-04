# Release process

DXG prepares versions with Changesets. The package is `@dxgjs/cli`, published to
npm as a public scoped package.

## During development

For every user-visible change:

```bash
pnpm changeset
```

Choose the semantic version impact and commit the generated changeset with the
code. Merges to `main` update a release preparation pull request.

## Naming

The identity is finalized:

- npm package: `@dxgjs/cli`
- CLI command: `dxg`
- GitHub repository: `dxgjs/dxg-cli`

The scope already carries the brand, so the package name must stay `@dxgjs/cli`
— never repeat the brand in the package name, and never reintroduce the former
temporary scope. The repository name (`dxg-cli`) and the package name (`cli`
under the `@dxgjs` scope) are deliberately different; keep them distinct.

## Activating npm publication

1. `package.json` has `private: false`.
2. Changesets `access` is set to `public`.
3. Configure npm Trusted Publishing for `.github/workflows/release.yml`.
4. Add a publish command to the release action only after ownership is proven.
5. Run `pnpm release:check` and inspect `npm pack --dry-run`.
6. Publish a prerelease first and test installation in a clean project.

The version displayed by `dxg --version` is injected from `package.json` during
the build, so it must not be updated manually elsewhere.
