"""Run a packaged executable with fresh, isolated data; never call upstream providers."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("executable", type=Path)
    args = parser.parse_args()
    executable = args.executable.resolve()
    subprocess.run([str(executable), "--help"], check=True, timeout=60)
    subprocess.run([str(executable), "--version"], check=True, timeout=60)
    with tempfile.TemporaryDirectory(prefix="chatgpt2api-smoke-") as temporary:
        home = Path(temporary)
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        environment = dict(os.environ)
        for key in ("CHATGPT2API_AUTH_KEY", "CHATGPT2API_HOME", "STORAGE_BACKEND", "DATABASE_URL", "GIT_REPO_URL", "GIT_TOKEN"):
            environment.pop(key, None)
        if sys.platform == "win32":
            # Prove the default installation works without Git or Python on PATH.
            system_root = Path(os.environ.get("SystemRoot", "C:/Windows"))
            environment["PATH"] = os.pathsep.join([str(system_root / "System32"), str(system_root)])
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with (home / "server.log").open("w", encoding="utf-8") as log:
            process = subprocess.Popen([str(executable), "--no-browser", "--port", str(port), "--data-dir", str(home)], cwd=home, env=environment, stdout=log, stderr=log)
            try:
                deadline = time.monotonic() + 120
                while time.monotonic() < deadline:
                    if process.poll() is not None:
                        raise RuntimeError(f"Packaged server exited: {process.returncode}")
                    try:
                        with opener.open(f"http://127.0.0.1:{port}/", timeout=2) as response:
                            assert response.status == 200
                            html = response.read().decode("utf-8")
                            assert "<html" in html.lower(), "Frontend is missing"
                        break
                    except (OSError, urllib.error.URLError):
                        time.sleep(0.5)
                else:
                    raise TimeoutError("Packaged server did not become ready")
                javascript = re.search(r'src="(/_next/[^\"]+\.js[^\"]*)"', html)
                assert javascript, "Frontend JavaScript reference is missing"
                with opener.open(f"http://127.0.0.1:{port}{javascript.group(1)}", timeout=10) as response:
                    assert response.status == 200
                    assert "javascript" in response.headers.get("Content-Type", ""), "Frontend asset route returned HTML"
                configuration = json.loads((home / "config.json").read_text(encoding="utf-8"))
                key = configuration["auth-key"]
                assert len(key) >= 32, "First-run administrator key was not generated"
                request = urllib.request.Request(f"http://127.0.0.1:{port}/v1/models", headers={"Authorization": f"Bearer {key}"})
                with opener.open(request, timeout=10) as response:
                    assert isinstance(json.load(response)["data"], list)
                try:
                    opener.open(f"http://127.0.0.1:{port}/v1/models", timeout=10)
                except urllib.error.HTTPError as error:
                    assert error.code == 401, f"Unexpected unauthenticated status: {error.code}"
                else:
                    raise AssertionError("Unauthenticated model request was accepted")
                assert (home / "data").is_dir(), "Writable data directory was not created"
                print("Smoke test passed: dashboard, authenticated API, rejected unauthenticated API, isolated data.")
            except Exception:
                log.flush()
                print((home / "server.log").read_text(encoding="utf-8"))
                raise
            finally:
                if sys.platform == "win32" and process.poll() is None:
                    subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
                elif process.poll() is None:
                    process.terminate()
                try:
                    process.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=15)


if __name__ == "__main__":
    main()
