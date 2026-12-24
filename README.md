# NES RAM raycaster

Open maze.nes in an NTSC NES emulator. Use the D-pad to move forward, back and turn. Aim at the orange wall panels and press A to shoot. Hit all three, then press Start to reset. This is a silent, original demonstration with no end screen.

## What the test establishes

The cold start in the NROM-256 cartridge copies the core to RAM. The raycaster then runs from RAM, including its 8 by 8 map and lookup tables. The 32 by 20 tile viewport is drawn in four groups of eight columns into the hidden nametable. Seven fixed 8 by 8 patterns come from the demo's own CHR ROM. It uses vertical mirroring and no cartridge work RAM.

| Allocation | Bytes |
|---|---:|
| Core at $0200 through $068D | 1166 |
| Variables at $00 through $18 | 25 |
| Column data at $40 through $DF | 160 |
| Entire stack page reserved | 256 |
| Total including stack reservation | 1607 |

The demo does not load through Super Mario Bros. Its reset code and seven graphics patterns are specific to this standalone cartridge. Another cartridge would need suitable existing patterns and a way to start the core. No Doom engine, levels or art are included.

## Rebuild and verify

From the source directory, run `python3 build.py` with ca65 and ld65 from cc65 on PATH. It writes ../maze.nes and a local maze.map. For optional headless tests install Pillow and set the NESTOPIA environment variable to the path of the Nestopia libretro core. Run `python3 test.py` for the collision and rotation trace and `python3 replay.py` for the three targets and restart. The second command writes ../replay.gif.

In Nestopia 1.53.0 on Linux the three-target run took 748 emulated frames including reset. There were 172 screen flips. Intervals ranged from four to six video frames, averaging 13.94 view updates per emulated second. The GIF omits ten initial boot frames. No real console test was performed.
