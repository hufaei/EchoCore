# Releasing `@jltnoorg/echocore`

**Status:** `@jltnoorg/echocore@0.1.0` was published manually on 2026-11-25. The trusted-publisher setup and token lockdown below remain owner steps.

The core is published to the public npm registry by [`.github/workflows/publish.yml`](../.github/workflows/publish.yml) when a tag `core-v<version>` is pushed. The workflow uses [npm trusted publishing](https://docs.npmjs.com/trusted-publishers) (OIDC), so no npm token is stored in the repository, and npm attaches provenance automatically. The apps in this repository are private and are never published; they use the core from the workspace.

## One-time setup (owner)

The owner already has the `jltnoorg` npm scope with two-factor authentication enabled.

1. **Create the GitHub environment.** In the repository settings, add an environment named `npm`. Optionally add yourself as a required reviewer, so every release waits for your approval.
2. **Publish the first version by hand.** A trusted publisher can only be added to a package that already exists.
   1. Set `version` in `packages/core/package.json` (for example `0.1.0`), commit, and merge to `main`.
   2. On `main`, run `pnpm install`, `pnpm check`, then from `packages/core`: `npm publish --access public`. `prepack` builds `dist` first. npm asks for your 2FA code.
   3. Check the result: `npm view @jltnoorg/echocore`.
3. **Add the trusted publisher.** On npmjs.com, open the package, then Settings, Trusted publishing, and choose GitHub Actions:
   - Organization or user: `hufaei`
   - Repository: `EchoCore`
   - Workflow filename: `publish.yml`
   - Environment name: `npm`
   - Allowed actions: allow `npm publish` (the workflow publishes directly, not through staged publishing). Configurations created after September 3, 2026 allow only `npm stage publish` by default, so tick this.
4. **Complete the first CI publish within 2 days.** A new trusted-publisher configuration expires if it has no successful publish within 2 days. Do one release with the steps below (a patch version is fine).
5. **Lock down tokens.** In the package's Settings, Publishing access, choose "Require two-factor authentication and disallow tokens". Trusted publishing keeps working, because it does not use tokens.

## Each release

1. Bump `version` in `packages/core/package.json` following semantic versioning. Use release versions only (no `-beta.1` suffix): the workflow publishes under the `latest` dist-tag. A breaking change to the public API or the `.echocore.json` format also updates the `core-sdk` spec (R10.4) and is noted for `echocore-map-scout`.
2. Merge the change to `main` through a pull request, so CI runs.
3. Tag the merge commit and push the tag:

   ```sh
   git tag core-v0.1.1
   git push origin core-v0.1.1
   ```

4. The workflow installs, typechecks, tests, builds, checks that the tag matches the package version, and publishes. If the `npm` environment has required reviewers, approve the run in the Actions tab.

## When the workflow fails

- **Tag and version differ:** the job stops before publishing. Delete the tag (`git push origin :refs/tags/core-v0.1.1`), fix the version or the tag, and push again.
- **`ENEEDAUTH` or a 404 at the publish step:** the trusted publisher is missing or does not match. Check that the repository, the workflow filename (`publish.yml`), and the environment (`npm`) match exactly; all fields are case-sensitive. Before the one-time setup is done, the publish step always fails this way.
- **Version already exists:** npm never accepts the same version twice. Bump the version and tag again.
