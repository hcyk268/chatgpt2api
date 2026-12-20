# ChatGPT2API CLI

Run the ChatGPT2API dashboard and API without installing Python or cloning the repository.
Requires Node.js 22 or newer. The first run downloads a native executable from
[GitHub Releases](https://github.com/hcyk268/chatgpt2api/releases) and verifies its SHA-256 checksum.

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

Download the native executable directly from GitHub Releases if you prefer to run without Node.js.
Keep this project's MIT license and upstream usage disclaimer in mind; see the repository README.
