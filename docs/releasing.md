# Releasing

Pushing a `v*` tag runs `.github/workflows/release.yml`. It builds macOS (universal), Windows (installer and portable zip) and Linux (`.deb`, AppImage) bundles and attaches them to a **draft** release.

1. Bump the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Push a `v*` tag.
3. When the workflow finishes, fill in **What's new** at the top of the draft.
4. Publish the draft. Until then the README's download button, the version badge and the in-app updater still point at the previous release.

## Repository secrets

| Secret | Used for |
|---|---|
| `VITE_SUPABASE_URL` | Baked into the frontend for vault sharing |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Same |
| `TAURI_SIGNING_PRIVATE_KEY` | Signs updater artifacts |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Password for that key |
| `RELEASE_TOKEN` | Fine-grained PAT with Contents: read and write, used to create the release |

The workflow's config check says `RELEASE_TOKEN` is optional, but the build step passes only that secret as `GITHUB_TOKEN`, so set it.

## Code signing

The updater signature is not an OS code signature. The workflow has no Apple or Windows certificate, so macOS and Windows warn on first launch (see the README).
