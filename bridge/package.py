"""Build a local Linux launcher with the homebrew modules and engine sources."""

import io
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from zipapp import create_archive
import os

os.chdir(Path(__file__).resolve().parent)
archive = io.BytesIO()
with ZipFile(archive, "w", ZIP_DEFLATED) as z:
    z.write("launch.py", "__main__.py")
    for file in ("play.html", "native.bin"):
        z.write("build/" + file, file)
    for file in (
        "display.s",
        "match.c",
        "app.js",
        "screen.html",
        "terminal.js",
        "build.py",
        "build_display.py",
        "package.py",
    ):
        z.write(file, "source/" + file)
    for file in ("art.py", "build.py", "import_map.py", "maze.s", "layout.cfg"):
        z.write("../source/" + file, "source/native/" + file)
    z.write("engine/engine-source.zip", "source/engine-source.zip")
archive.seek(0)
create_archive(archive, "build/play.pyz", interpreter="/usr/bin/env python3")
