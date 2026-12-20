# Build with: uv run --with pyinstaller==6.22.3 pyinstaller --clean --noconfirm chatgpt2api.spec
from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_submodules, copy_metadata

root = Path(SPECPATH)
if not (root / "web" / "out" / "index.html").is_file():
    raise RuntimeError("Build the frontend first: cd web && npm install && npm run build")

datas = [(str(root / "web" / "out"), "web_dist"), (str(root / "VERSION"), "."), (str(root / "LICENSE"), ".")]
binaries = []
hiddenimports = ["sqlalchemy.dialects.sqlite", "sqlalchemy.dialects.postgresql.psycopg2"]
for package in ("curl_cffi", "tiktoken", "tiktoken_ext", "uvicorn"):
    package_datas, package_binaries, package_imports = collect_all(package)
    datas += package_datas
    binaries += package_binaries
    hiddenimports += package_imports
datas += copy_metadata("curl_cffi")
hiddenimports += collect_submodules("PIL")

a = Analysis([str(root / "cli.py")], pathex=[str(root)], binaries=binaries, datas=datas,
             hiddenimports=hiddenimports, hookspath=[], hooksconfig={}, runtime_hooks=[],
             excludes=["tkinter", "pytest", "IPython"], noarchive=False)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, a.binaries, a.datas, [], name="chatgpt2api", debug=False,
          bootloader_ignore_signals=False, strip=False, upx=False, console=True)
