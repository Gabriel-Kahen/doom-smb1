from math import pi, sin
from pathlib import Path
from subprocess import run
import art

angles = [round(sin(pi * i / 32) * 43) & 255 for i in range(80)]
projection = [min(10, round(96 / max(d, 1))) for d in range(72)]
with open("tables.inc", "w") as out:
    for name, values in [("sine", angles), ("projection", projection)]:
        print(name + ": .byte " + ",".join(map(str, values)), file=out)

for name, flags in [("maze", []), ("glyphs", ["-D", "GLYPHS"])]:
    art.write(bool(flags))
    run(["ca65", *flags, "maze.s", "-o", name + ".o"], check=True)
    run(
        ["ld65", "-C", "layout.cfg", name + ".o", "-o", "../" + name + ".nes", "-m", name + ".map"],
        check=True,
    )
