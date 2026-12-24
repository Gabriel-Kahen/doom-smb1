from math import pi, sin
from pathlib import Path
from subprocess import run
import art


def tables(imported=False):
    angles = [round(sin(pi * i / 32) * 43) & 255 for i in range(64 if imported else 80)]
    scale = 48 if imported else 96
    projection = [min(10, round(scale / max(d, 1))) for d in range(32 if imported else 72)]
    if imported:
        projection[-1] = 1
    depth = '.segment "DEPTH"\n' if imported else ""
    return (
        "sine: .byte "
        + ",".join(map(str, angles))
        + "\n"
        + depth
        + "projection: .byte "
        + ",".join(map(str, projection))
        + "\n"
    )


if __name__ == "__main__":
    Path("tables.inc").write_text(tables())
    for name, flags in [("maze", []), ("glyphs", ["-D", "GLYPHS"])]:
        art.write(bool(flags))
        run(["ca65", *flags, "maze.s", "-o", name + ".o"], check=True)
        run(
            ["ld65", "-C", "layout.cfg", name + ".o", "-o", "../" + name + ".nes", "-m", name + ".map"],
            check=True,
        )
