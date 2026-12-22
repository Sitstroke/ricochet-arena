"""Build the portable Windows release, excluding user data, local config and test output."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import sys

root = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent / "折返火线-完整版.zip"
required = [
    "README.md", "package.json", "package-lock.json", "tsconfig.json", ".gitignore",
    "启动游戏.cmd", "局域网联机.cmd", "play.html",
    "apps/web/dist/index.html",
    "node_modules/ws/index.js", "node_modules/ws/LICENSE", "node_modules/ws/package.json",
]
items = {root / p for p in required}
for name in ("apps", "packages", "deploy", "tests", "node_modules/ws"):
    folder = root / name
    for p in folder.rglob("*"):
        rel = p.relative_to(folder)
        if not p.is_file() or p.is_symlink() or any(
                n.startswith(".") or n in {"data", "__pycache__", "node_modules"} for n in rel.parts):
            continue
        if p.suffix in {".ts", ".js", ".css", ".mjs", ".html", ".py", ".md"} or p.name in {"package.json", "Caddyfile"}:
            items.add(p)
for p in items:
    if not p.is_file() or not p.resolve().is_relative_to(root):
        raise ValueError(f"Missing or invalid file: {p}")
with ZipFile(output, "w", ZIP_DEFLATED, compresslevel=8) as archive:
    for p in sorted(items):
        archive.write(p, "ricochet-arena/" + p.relative_to(root).as_posix())
with ZipFile(output) as archive:
    if archive.testzip() is not None:
        raise IOError("Corrupt ZIP")
print(f"{output} | {len(items)} files | {output.stat().st_size:,} bytes")
