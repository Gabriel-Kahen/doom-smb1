"""Compile a local Episode 1 launcher from the public source zipapp."""

import argparse
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wad", type=Path, default=Path.home() / "Downloads/doom1.wad")
    parser.add_argument("--out", type=Path, default=Path("Play-Doom-SMB1.pyz"))
    args = parser.parse_args()
    if args.out.exists() or args.out.suffix != ".pyz":
        parser.error("Choose a new .pyz output file.")
    if not args.wad.is_file():
        parser.error("Supply Doom shareware 1.9 with --wad /path/to/doom1.wad")
    for tool in ("ca65", "ld65", "clang", "wasm-ld"):
        if not shutil.which(tool):
            parser.error(f"Missing {tool}. Install cc65, Clang with wasm32 support and LLD.")
    with TemporaryDirectory() as tmp:
        with ZipFile(sys.argv[0]) as archive:
            archive.extractall(tmp)
        root = Path(tmp) / "bridge"
        subprocess.run([sys.executable, "build.py", "--wad", args.wad.resolve()], cwd=root, check=True)
        subprocess.run([sys.executable, "package.py"], cwd=root, check=True)
        with (root / "build/play.pyz").open("rb") as src, args.out.open("xb") as dst:
            shutil.copyfileobj(src, dst)
    print(f"Created {args.out}. Keep this file private. It contains converted maps.")


if __name__ == "__main__":
    main()
