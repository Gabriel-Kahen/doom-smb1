"""Build the public release from a clean copy of the committed sources only."""

import hashlib
import io
import shutil
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipapp import create_archive
from zipfile import ZipFile

repo = Path(__file__).resolve().parents[1]
dest = repo / "dist"
dest.mkdir(exist_ok=True)
source = subprocess.check_output(["git", "archive", "--format=zip", "HEAD"], cwd=repo)
with TemporaryDirectory() as tmp:
    root = Path(tmp)
    with ZipFile(io.BytesIO(source)) as archive:
        for name in archive.namelist():
            if Path(name).suffix.lower() in {".wad", ".nes", ".mmo", ".fm2", ".bin", ".pyz", ".zip"}:
                raise ValueError(f"Unexpected binary in source archive: {name}")
        archive.extractall(root)
    create_archive(root, dest / "build-doom-smb1.pyz",
                   interpreter="/usr/bin/env python3", main="tools.build_launcher:main", compressed=True)
    subprocess.run([sys.executable, "build.py"], cwd=root / "source", check=True)
    subprocess.run([sys.executable, "player/build.py"], cwd=root, check=True)
    for name in ("play.html", "maze.nes", "glyphs.nes"):
        shutil.copyfile(root / name, dest / name)
files = ["play.html", "maze.nes", "glyphs.nes", "build-doom-smb1.pyz"]
with (dest / "SHA256SUMS").open("w") as manifest:
    for name in files:
        print(hashlib.sha256((dest / name).read_bytes()).hexdigest(), name, sep="  ", file=manifest)
