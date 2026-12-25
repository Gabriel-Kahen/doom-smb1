# Doom SMB1

**Play Doom Episode 1 through the tiles and sprites of Super Mario Bros.** Your computer runs Doom from your local shareware WAD. A 1,003-byte program on the emulated NES draws the picture using the graphics already on your SMB1 cartridge. The cartridge stays unchanged.

[Download v0.4.1](https://github.com/Gabriel-Kahen/doom-smb1/releases/tag/v0.4.1) · [Build from source](bridge/README.md) · [Rendering benchmarks](bridge/README.md#verification) · [SMB1 startup status](SMB1-ACE-status.md)

## Choose what to play

| Mode | What you get | Where the game runs |
|---|---|---|
| **Doom · SMB1 tiles** | All nine original Episode 1 maps, with the NES display and a toggle for the original engine view | PureDOOM on your computer, display on JSNES |
| **Doom · custom tiles** | The same game through a purpose-built 64 × 48 display | PureDOOM on your computer, display on JSNES |
| **NES only** | Nine separately playable 16 × 16 adaptations with three sentries and an exit each | The raycaster and game state fit in 2 KiB of NES CPU RAM |
| **[Target range](source/RANGE.md)** | Three original homebrew decks with two graphics options, playable without any Doom or SMB1 files | NES or the offline browser player |

## Start Episode 1

Download [build-doom-smb1.pyz](https://github.com/Gabriel-Kahen/doom-smb1/releases/download/v0.4.1/build-doom-smb1.pyz). The builder needs Python 3.10+, cc65 (`ca65` and `ld65`), Clang with WebAssembly support, and `wasm-ld`. It downloads pinned engine and emulator dependencies on the build machine. The resulting player runs offline.

Supply your own **Doom shareware 1.9** `doom1.wad` and **standalone NTSC SMB1** cartridge in iNES format (40,976 bytes). From the directory containing the builder, run

```sh
export WAD="/path/to/doom1.wad"
export CART="/path/to/your-cartridge.nes"
python3 build-doom-smb1.pyz --wad "$WAD"
python3 Play-Doom-SMB1.pyz --wad "$WAD" --cart "$CART"
```

Keep the generated `Play-Doom-SMB1.pyz` private. It contains converted level data. The launcher opens a local browser tab and shuts down its temporary loopback server after the files load. Run the last command again to reopen it.

Press an arrow key or **X** to start. Choose **Side by side** to see the NES output and the source frame together. Changing color or speed keeps your position. Changing mode, map or difficulty starts a new session. The player is silent and has no persistent saves.

| Action | Keys |
|---|---|
| Move and turn | Arrow keys |
| Strafe | Z + ← or → |
| Fire / map / pause | X / M / P |
| Use / run / choose weapon in Doom | Space / Shift / 1–7 |
| Restart a reduced NES map | Enter |

## How the display works

The [matcher](bridge/match.c) chooses background tiles and colors together, then uses up to 64 sprites to recover details. The [6502 receiver](bridge/display.s) assembles each picture on a hidden page and flips it into view after two emulated video frames.

- **NTSC** delivers about 30 pictures per second at normal emulation speed.
- **Doom sync** runs JSNES at 70 Hz to display 35 pictures per second. Doom still advances at 35 ticks per second.
- **Enhanced colors** uses a custom emulator palette for dark rooms. **Standard NES colors** keeps the stock JSNES palette.

Across 45 scenes, the faster receiver delivered **358 pictures in 720 NES frames**, up from 179, with identical output pixels for each palette. [Reproduce the comparison](bridge/README.md#verification).

## Does it boot through SMB1?

The browser starts SMB1, then uses the emulator debugger to hand control to the NES program. The full game also needs a continuous display stream from the host. The [credits replay and native game tests](SMB1-ACE-status.md) passed separately in Mesen. A controller-only launch of the raycaster from SMB1 and operation on a physical NES remain unverified.

[Christian Sparks’ Pong demo](https://x.com/csparks1919/status/2136194787359469905) inspired this project. For a standalone cartridge that boots directly, [build the reduced maps](source/IMPORT.md#build-all-nine-maps) from your WAD.

## Try the standalone target range

Download [play.html](https://github.com/Gabriel-Kahen/doom-smb1/releases/download/v0.4.1/play.html) and open it locally, or use the [Art](https://github.com/Gabriel-Kahen/doom-smb1/releases/download/v0.4.1/maze.nes) and [Text](https://github.com/Gabriel-Kahen/doom-smb1/releases/download/v0.4.1/glyphs.nes) cartridges. These previews show the original homebrew range.

| Art | Text |
|---|---|
| ![First deck with industrial tiles](replay.gif) | ![First deck with 36 characters and a space](glyphs.gif) |

[Target range controls and memory budget](source/RANGE.md) · [Mesen checks](source/IMPORT.md#standalone-mesen-check) · [Browser tests and release tools](tools/README.md)
