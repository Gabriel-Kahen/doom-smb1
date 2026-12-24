"""Assemble two identical terminal protocols with different pattern banks."""

from pathlib import Path
from subprocess import run
import os

os.chdir(Path(__file__).resolve().parent)
Path("build").mkdir(exist_ok=True)
# Each 8x8 hardware tile is a 2x2 grid of four-color pixels.
Path("build/quads.chr").write_bytes(
    bytes(
        sum((((n >> (2 * ((y // 4) * 2 + x // 4))) >> bit) & 1) << (7 - x) for x in range(8))
        for n in range(256)
        for bit in (0, 1)
        for y in range(8)
    )
)
for name, flags in [("display", []), ("cart", ["-D", "CART"])]:
    run(["ca65", *flags, "display.s", "-o", "build/display.o"], check=True)
    run(
        [
            "ld65",
            "-C",
            "../source/layout.cfg",
            "build/display.o",
            "-m",
            f"build/{name}.map",
            "-o",
            f"build/{name}.nes",
        ],
        check=True,
    )
