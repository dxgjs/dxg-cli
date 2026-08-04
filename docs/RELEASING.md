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

## How publishing works

`.github/workflows/release.yml` runs on every push to `main`:

- With unconsumed changesets it opens/updates a **`chore: prepare release`**
  pull request that bumps the version and rewrites the changelog.
- Once that PR is merged (a push to `main` with no changesets left) the same
  job runs `pnpm release:publish` (`changeset publish`), which publishes to npm
  and pushes the git tag.

Authentication uses **npm Trusted Publishing (OIDC)** — the workflow requests an
`id-token` and npm mints a short-lived credential for that specific workflow
run. There is **no `NPM_TOKEN` secret**, and npm attaches a provenance
attestation automatically (no `--provenance` flag needed). The workflow upgrades
npm to the latest release first because OIDC publishing needs the npm client
`>= 11.5.1`, which `setup-node` does not yet ship.

## One-time activation (outward-facing — do this manually)

These steps require account/registry access and are intentionally left to a
human:

1. Create/transfer the GitHub repository as `dxgjs/dxg-cli`.
2. **First publish is a bootstrap.** Trusted Publishing can only be configured
   on a package that already exists, so the very first `@dxgjs/cli` version must
   be published manually from a clean checkout:

   ```bash
   pnpm release:check          # check + test:cli + npm pack --dry-run
   npm publish --access public # requires npm login / a granular token
   ```

3. On npmjs.com open the package **Settings → Trusted Publisher → GitHub
   Actions → Set up connection** and fill in (fields are **case-sensitive**):
   - Organization / user: `dxgjs`
   - Repository: `dxg-cli`
   - Workflow filename: `release.yml`
   - Environment: leave blank (the workflow does not use one)

   A mismatch here surfaces as a `404` on publish — npm could not match the
   run to the trusted-publisher record.

4. From then on, merging a release PR publishes automatically; the manual token
   is no longer needed and can be revoked.

## Prerelease channel

To ship early builds under the `next` dist-tag without touching `latest`, use
the Changesets prerelease mode:

```bash
pnpm changeset pre enter next   # enter prerelease mode (creates .changeset/pre.json)
pnpm changeset                  # describe changes as usual
git commit -am "chore: enter prerelease"
git push
```

While `pre.json` is committed, the release workflow versions and publishes
`x.y.z-next.N` builds tagged `next` on npm, so consumers opt in with
`pnpm add @dxgjs/cli@next`. Verify installation in a clean project, then leave
the channel to resume stable releases:

```bash
pnpm changeset pre exit
git commit -am "chore: exit prerelease"
git push
```

The version displayed by `dxg --version` is injected from `package.json` during
the build, so it must not be updated manually elsewhere.
