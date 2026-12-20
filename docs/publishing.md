# Publishing the standalone app and npm CLI

The Python backend stays in Python. Next.js exports static frontend assets, PyInstaller bundles
both into a native executable, and the npm CLI downloads the executable matching the user's platform.
Only explicitly listed frontend assets, VERSION and LICENSE are bundled; local config.json, accounts,
images and other user data are never release inputs.

## Build locally

```sh
cd web
npm install --package-lock=false
npm run build
cd ..
uv sync --frozen
uv run --with pyinstaller==6.22.3 python scripts/build_release.py
uv run python scripts/smoke_release.py dist/release/chatgpt2api-win32-x64.exe
```

Replace the executable name for Linux/macOS. Build each platform on its native OS/architecture.
The smoke test creates temporary data and checks the dashboard and authenticated API without
contacting upstream providers. Native output is under `dist/release/` (ignored by Git).

## Publish native releases

1. Keep `VERSION` equal to `cli/package.json`'s `chatgpt2api.runtimeVersion` (or its package version when omitted). Update CLI documentation if changing its npm name.
2. Commit the release changes and push a tag matching VERSION, for example `v1.8.1`.
3. The **Build standalone release** workflow builds five native executables, smoke tests each,
   and publishes a GitHub Release with `SHA256SUMS` only when every build passes.
4. For build-only validation, run the workflow manually on a branch; this uploads Actions artifacts
   without publishing a release.

## First npm publication

The unscoped `chatgpt2api` name is already registered. Use a scope owned by the publishing npm account.
The package name is `@videoveo3pro/chatgpt2api`, matching the publishing npm account.

```sh
npm login
cd cli
npm test
npm pack --dry-run
npm publish --access public
```

Publish only after all native release assets are available; the launcher uses the backend runtime's matching tag.
Launcher-only updates may use a newer npm package version and set `chatgpt2api.runtimeVersion` to an
existing backend release, without rebuilding identical executables. The experimental Termux launcher
uses `publishConfig.tag=termux` and must be published with `npm publish --access public --tag termux`.
Do not move the stable `latest` tag until real Android device testing succeeds.
The package whitelist excludes development tests, local data, credentials, and backend source files.
Keep `cli/LICENSE` identical to the repository LICENSE.

## Subsequent npm publications with Trusted Publishing

After the first publication, open the package settings on npmjs.com and add a GitHub Actions trusted
publisher for owner `hcyk268`, repository `chatgpt2api`, workflow `npm-publish.yml` (no environment).
Then run **Publish npm CLI** on the release commit. It verifies every native asset exists and publishes
using OIDC/provenance without a stored npm token. Bump the version for every new publication.

## Installation

```sh
npx @videoveo3pro/chatgpt2api
# or
npm install -g @videoveo3pro/chatgpt2api
chatgpt2api
```

Native binaries also run directly without Node or Python. Windows may show SmartScreen for unsigned
executables, and macOS may require explicit approval for an unsigned downloaded executable.
Signing/notarization can be added once signing credentials are available.
