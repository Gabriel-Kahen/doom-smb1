from math import pi, sin
from pathlib import Path
from subprocess import run

# Self-contained patterns. Each digit names a palette entry.
patterns = [
    ['00000000'] * 8,
    ['11111111','12222221','12111111','12111111','12111111','12111111','11111111','00000000'],
    ['22222221','21111111','21111111','11111111','22212222','11112111','11112111','11111111'],
    ['03333330','33111133','31133113','31300313','31300313','31133113','33111133','03333330'],
    ['10001000','00000000','00100010','00000000'] * 2,
    ['00000000','00000000','00000000','00000000','00020000','00000000','02000200','00020000'],
    ['30000003','03000030','00300300','00033000','00033000','00300300','03000030','30000003']
]
tiles = bytes(sum(((int(v) >> bit) & 1) << (7-i) for i,v in enumerate(row))
              for tile in patterns for bit in (0,1) for row in tile)
Path('tiles.bin').write_bytes(tiles)
angles = [sin(pi*i/32) for i in range(96)]
tables = dict(sineLo=[round(s*1024) for s in angles[:80]],
              sineHi=[round(s*1024)>>8 for s in angles[:80]],
              shift=[round(s*1024/24) for s in angles],
              projection=[min(10,round(96/max(d,1))) for d in range(72)])
with open('tables.inc','w') as out:
    for name, values in tables.items():
        print(name+': .byte '+','.join(str(n & 255) for n in values), file=out)
run(['ca65','maze.s','-o','maze.o'],check=True)
run(['ld65','-C','layout.cfg','maze.o','-o','../maze.nes','-m','maze.map'],check=True)
