"""Desktop/server CLI. Import the application only after selecting its data directory."""
from __future__ import annotations

import argparse
import json
import multiprocessing
import os
from pathlib import Path
import secrets
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser


def app_version() -> str:
    return Path(__file__).with_name("VERSION").read_text(encoding="utf-8").strip()


def default_home() -> Path:
    if os.environ.get("CHATGPT2API_HOME"):
        return Path(os.environ["CHATGPT2API_HOME"]).expanduser()
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA") or Path.home()) / "chatgpt2api"
    return Path.home() / ".chatgpt2api"


def initialize_home(home: Path) -> bool:
    """Create a fresh configuration exclusively; never copy the developer's config."""
    home.mkdir(parents=True, exist_ok=True)
    config_file = home / "config.json"
    try:
        descriptor = os.open(config_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return False
    with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
        json.dump({"auth-key": os.environ.get("CHATGPT2API_AUTH_KEY") or secrets.token_urlsafe(32)}, handle, indent=2)
        handle.write("\n")
    return True


def open_when_ready(url: str, server: object) -> None:
    deadline = time.monotonic() + 60
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    while time.monotonic() < deadline and not server.should_exit:
        if server.started:
            try:
                with opener.open(url, timeout=1) as response:
                    if response.status == 200:
                        webbrowser.open(url)
                        return
            except (OSError, urllib.error.URLError):
                pass
        time.sleep(0.2)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="chatgpt2api", description="Start ChatGPT2API and its web dashboard.")
    parser.add_argument("--version", action="version", version=app_version())
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=3000, help="HTTP port (default: 3000)")
    parser.add_argument("--data-dir", type=Path, default=default_home(), help="Directory containing config.json and data/")
    parser.add_argument("--no-browser", action="store_true", help="Do not open the dashboard automatically")
    args = parser.parse_args(argv)
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")

    home = args.data_dir.expanduser().resolve()
    os.environ["CHATGPT2API_HOME"] = str(home)
    created = initialize_home(home)
    print(f"ChatGPT2API {app_version()}", flush=True)
    print(f"Data directory: {home}", flush=True)
    if created:
        print(f"Created administrator key in {home / 'config.json'} (auth-key). Use it to sign in.", flush=True)

    import uvicorn
    from api import create_app

    server = uvicorn.Server(uvicorn.Config(create_app(), host=args.host, port=args.port, access_log=False, log_level="info"))
    browser_host = "127.0.0.1" if args.host in {"0.0.0.0", "::"} else args.host
    if ":" in browser_host:
        browser_host = f"[{browser_host}]"
    url = f"http://{browser_host}:{args.port}/"
    print(f"Dashboard: {url}", flush=True)
    if not args.no_browser:
        threading.Thread(target=open_when_ready, args=(url, server), daemon=True).start()
    server.run()
    return 0 if server.started else 1


if __name__ == "__main__":
    multiprocessing.freeze_support()
    raise SystemExit(main())
