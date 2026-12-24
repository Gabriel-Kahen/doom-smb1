"""Assemble the cartridge and quad receivers and compile the host matcher."""

from pathlib import Path
from subprocess import run
import os

os.chdir(Path(__file__).resolve().parent)
Path("build").mkdir(exist_ok=True)
# Keep the matching engine and the 6502 palette in sync.
sprites = "0f100f00 0f072710 0f062616 0f091a20"
for name, background in [
    ("colors", "0f10002d 0f00070c 0f071727 0f010706"),
    ("standard", "0f10002d 0f00070c 0f070017 0f010706"),
]:
    Path(f"build/{name}.bin").write_bytes(bytes.fromhex(background + sprites))
run(
    [
        "clang", "--target=wasm32", "-std=c11", "-O3", "-msimd128", "-ffreestanding",
        "-fno-builtin", "-nostdlib", "-Wl,--no-entry", "-Wl,--strip-all", "match.c",
        "-o", "build/match.wasm",
    ],
    check=True,
)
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
