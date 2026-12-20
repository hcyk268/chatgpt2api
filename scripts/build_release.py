"""Build one native executable and its checksum using the current OS/architecture."""
from __future__ import annotations

import hashlib
from pathlib import Path
import platform
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    operating_system = {"Windows": "win32", "Linux": "linux", "Darwin": "darwin"}[platform.system()]
    architecture = {"AMD64": "x64", "x86_64": "x64", "aarch64": "arm64", "arm64": "arm64"}[platform.machine()]
    suffix = ".exe" if operating_system == "win32" else ""
    subprocess.run([sys.executable, "-m", "PyInstaller", "--clean", "--noconfirm", "chatgpt2api.spec"], cwd=ROOT, check=True)
    output = ROOT / "dist" / "release"
    output.mkdir(parents=True, exist_ok=True)
    target = output / f"chatgpt2api-{operating_system}-{architecture}{suffix}"
    shutil.copy2(ROOT / "dist" / f"chatgpt2api{suffix}", target)
    with target.open("rb") as handle:
        checksum = hashlib.file_digest(handle, "sha256").hexdigest()
    (output / f"{target.name}.sha256").write_text(f"{checksum}  {target.name}\n", encoding="utf-8")
    print(f"Release executable: {target}", flush=True)


if __name__ == "__main__":
    main()
