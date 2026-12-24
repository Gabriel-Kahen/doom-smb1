# NES 2K Raycaster

## Episode 1 with a local cartridge

[Build the Episode 1 player](bridge/README.md) with a local Doom shareware 1.9 IWAD and a standalone SMB1 cartridge image. Choose between the original Doom engine running on your computer with a live emulated NES display and a [simplified 16×16 version](source/IMPORT.md) running entirely in NES CPU RAM after startup. The player uses an emulator debugger handoff. The [SMB1 ACE status report](SMB1-ACE-status.md) covers the separate credits replay and native game tests. Controller-only startup and real hardware are unverified. The public repository includes no IWAD, SMB1 ROM, converted maps or private launcher.

The [v0.4.0 display](bridge/README.md#display-protocol) draws a new picture with the cartridge's existing tiles and sprites every two emulated frames. The default is about 30 FPS. Doom sync runs the emulator at 70 Hz for 35 FPS while keeping gameplay at normal speed. Switch between enhanced colors and the standard JSNES palette while playing. A [reproducible comparison](bridge/README.md#verification) measures how closely the emulated output matches the source game.

## Standalone target range · v0.1.0

A first-person shooter for the NTSC NES. Clear three decks, destroy nine sentries and reach the exit. The renderer, game logic, active map and lookup tables run in 2 KiB of CPU RAM.

**[Download the offline player](https://github.com/Gabriel-Kahen/nes-2k-raycaster/releases/download/v0.1.0/play.html)** · [NES cartridges](https://github.com/Gabriel-Kahen/nes-2k-raycaster/releases/tag/v0.1.0)

Save `play.html` and open it locally. Press an arrow key or X to begin. The Art/Text button switches cartridges and starts a new game. Both are silent.

| Art · original tiles | Text · 36 characters and a space |
|---|---|
| ![First deck in Art](replay.gif) | ![First deck in Text](glyphs.gif) |

## Controls

| Action | NES | Browser |
|---|---|---|
| Move forward or backward | Up / Down | ↑ / ↓ |
| Turn | Left / Right | ← / → |
| Strafe | B + Left / Right | Z + ← / → |
| Fire | A | X |
| Hold for live map | Select | M |
| Restart campaign | Start | Enter |
| Pause player | | P |

You start facing east. Hold fire for repeated shots. Each sentry takes two hits. Stay clear of its cell as it advances. You have six health points per deck. The north-up map shows **P** for player, **X** for sentries and **E** for the exit. Once all three sentries are down, walk east through the gate in the southeast corner.

## Original standalone constraints

[Christian Sparks' Pong demo](https://x.com/csparks1919/status/2136194787359469905) inspired the experiment. The constraint is severe because the original game cartridge supplies read-only graphics and no extra work RAM.

These are standalone NROM-256 cartridges with original art. A 76-byte startup routine copies the game into RAM. After startup, the CPU runs the game from RAM and the PPU reads fixed graphics from CHR ROM. The Text build targets [the digit and alphabet order used by SMB1](https://forums.nesdev.org/viewtopic.php?t=25573) in the second pattern table, using tile indices 0–36 and an independently drawn font. It tests whether the game remains playable with that limited vocabulary.

The two v0.1.0 cartridges run independently of SMB1. The newer Episode 1 player tests the original cartridge graphics separately. The engine uses a flat grid, fixed-height walls and a single hitscan weapon. It contains no Doom code, levels or graphics.

## Memory and rendering

| Reserved CPU RAM | Art | Text |
|---|---:|---:|
| State, HUD and eight-column buffer, $0000–$00DF | 224 B | 224 B |
| Active map and math tables, $0100–$01D7 | 216 B | 216 B |
| Stack reservation, $01E0–$01FF | 32 B | 32 B |
| Game core including three compressed maps, from $0200 | 1,521 B | 1,485 B |
| **Total budgeted** | **1,993 B** | **1,957 B** |
| Unassigned space across separate ranges | 55 B | 91 B |

The 40 KiB cartridge image also holds the fixed graphics, startup routine, vectors and padding. The RAM budget excludes the NES's separate video memory. See [layout.cfg](source/layout.cfg) for the link-time limits.

The renderer casts 32 rays in 8.8 fixed point. It writes eight 20-tile columns to the hidden nametable per upload, then flips after four groups. The last sentry seen pursues one cell at a time. More than one can appear, but only one advances per AI tick. Sentries can look stretched at point-blank range. A view update can take more than four video frames.

## Build and verify

Install Python 3 and cc65 with `ca65` and `ld65` on PATH. Build from the repository root.

```sh
(cd source && python3 build.py)
python3 player/build.py
```

The first command creates `maze.nes` and `glyphs.nes`. The optional [player builder](player/) downloads a pinned JSNES package or accepts a local archive. No network connection is needed to play.

For the tests, install Pillow and set NESTOPIA to the path of the Nestopia libretro shared library. Run from the repository root.

```sh
set -e
cd source
for name in maze glyphs; do
    export ROM="../$name.nes"
    python3 test.py
    python3 replay.py
done
```

The tests exercise map display, strafing, collision, shots, death and restart. The replay driver reads emulated RAM to choose directions and supplies controller inputs only. It clears all three decks, checks the win state and records the first deck as a GIF. The Text run also checks that sampled HUD and column buffers stay within the 37 allowed indices.

| Nestopia 1.53.0, Linux | Video frames to victory | View flips | Updates per emulated second |
|---|---:|---:|---:|
| Art | 2,921 | 658 | 13.55 |
| Text | 2,875 | 654 | 13.69 |

Rates use the intervals between the first and last flips. Different input timing or emulator builds can change the route and totals.
