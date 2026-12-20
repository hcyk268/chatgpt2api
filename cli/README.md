# ChatGPT2API CLI

Run the ChatGPT2API dashboard and API without installing Python or cloning the repository.
Requires Node.js 22 or newer. The first run downloads a native executable from
[GitHub Releases](https://github.com/hcyk268/chatgpt2api/releases) and verifies its SHA-256 checksum.

On Android/Termux ARM64, follow the experimental `@termux` setup below. The stable `latest`
version (`1.8.1`) does not support Android.

```sh
npx @videoveo3pro/chatgpt2api
```

Or install once:

```sh
npm install -g @videoveo3pro/chatgpt2api
chatgpt2api
```

The dashboard opens at `http://127.0.0.1:3000`.
The first run generates an administrator key in `config.json` (`auth-key`); use it to sign in.
Data is stored in `%APPDATA%/chatgpt2api` on Windows and `~/.chatgpt2api` on macOS/Linux.
Upgrades reuse this data directory. Uninstalling the npm package leaves user data intact.

```sh
chatgpt2api --port 8080
chatgpt2api --no-browser
chatgpt2api --data-dir /path/to/chatgpt2api-home
chatgpt2api --host 0.0.0.0
chatgpt2api --help
```

`CHATGPT2API_HOME` overrides the default data directory. `--data-dir` takes precedence.
`CHATGPT2API_AUTH_KEY` can override the administrator key.
The default server listens only on `127.0.0.1`; set `--host` explicitly for network access.

Supported native releases: Windows x64, Linux x64/arm64 (glibc), macOS x64/arm64.
Windows ARM and Alpine/musl users should use the source or Docker installation.
Git storage requires Git installed separately. External proxy services remain separate services.

### Termux ARM64 (experimental)

Android's native runtime is different from Linux/glibc. The stable `1.8.1` launcher cannot run
directly in Termux. The `termux` prerelease starts the existing Linux ARM64 backend inside an
Ubuntu container managed by [proot-distro](https://github.com/termux/proot-distro), without root.

Install the environment once in Termux (additional disk space/downloads required):

```sh
pkg install proot-distro
proot-distro install ubuntu
```

With proot-distro 5 or newer, `proot-distro install ubuntu:24.04` pins the Ubuntu version.
If Ubuntu is already installed, keep it; the launcher checks for glibc 2.35 or newer.

Then, from Termux:

```sh
npx @videoveo3pro/chatgpt2api@termux --no-browser
```

Open `http://127.0.0.1:3000` in the Android browser. The launcher never installs or replaces a
container automatically. It stores configuration in `~/.chatgpt2api/config.json` and data under
`~/.chatgpt2api/data`, even when started from `/sdcard`. Read `auth-key` in that config to sign in.
Use `--data-dir` or `CHATGPT2API_HOME` to override this path. `CHATGPT2API_PROOT_DISTRO` selects
an existing Ubuntu/Debian container (default `ubuntu`). Executables stay in Termux private home.
Ubuntu 22.04 or newer / Debian 12 or newer are required; Alpine/musl is not compatible.

This bridge is experimental: Linux ARM64/proot integration tests do not replace testing on an
actual Android device. The `termux` npm tag is separate from `latest` during device testing.

Download the native executable directly from GitHub Releases if you prefer to run without Node.js.
Keep this project's MIT license and upstream usage disclaimer in mind; see the repository README.
