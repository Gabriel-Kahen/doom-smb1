from math import pi, sin
from pathlib import Path
from subprocess import run
import art
art.write()

angles = [round(sin(pi*i/32)*43) & 255 for i in range(80)]
projection = [min(10,round(96/max(d,1))) for d in range(72)]
with open('tables.inc','w') as out:
    for name, values in [('sine',angles), ('projection',projection)]:
        print(name+': .byte '+','.join(map(str,values)),file=out)
run(['ca65','maze.s','-o','maze.o'],check=True)
run(['ld65','-C','layout.cfg','maze.o','-o','../maze.nes','-m','maze.map'],check=True)
