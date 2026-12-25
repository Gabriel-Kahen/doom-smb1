# Local WAD floor plans on a 2 KiB NES

Each build converts **one** map from your own local classic WAD into a playable 16 by 16 approximation. The NES runs the project's original raycaster, sentries and weapon logic. All game state lives on the emulated console once the cartridge starts. There is no host simulation or frame streaming in this mode.

## Build and play

Use Python 3 with cc65's `ca65` and `ld65` on PATH. From the repository root, supply the WAD path and a separate destination for each cartridge.

```sh
cd source
python3 import_map.py /path/to/doom1.wad E1M1 --out /tmp/art.nes
python3 import_map.py /path/to/doom1.wad E1M1 --glyphs --out /tmp/text.nes
```

Choose E1M1 through E1M9. Keep the generated cartridges local because they contain converted geometry. The importer reads only the directory and relevant map records. The conversion includes no WAD artwork, music or sound.

Open a cartridge in an NTSC NES emulator. Move and turn with the D-pad. Hold B and press left or right to strafe. Hold A to fire. Hold Select to see the north-up map, where P marks the player, X a sentry and E the gate. Defeat three sentries and walk into the gate. Start restarts the same map.

## Build all nine maps

Run from the repository root. Use a fresh ZIP filename for each build. The default uses the project’s original art. Add `--glyphs` for the font version or `--cart` to read the two graphics tables from your own standalone SMB1 cartridge.

```sh
python3 source/build_episode.py "$WAD" --out episode-art.zip
python3 source/build_episode.py "$WAD" --glyphs --out episode-text.zip
python3 source/build_episode.py "$WAD" --cart "$CART" --out episode-private.zip
```

Extract the ZIP and open any of E1M1.nes through E1M9.nes in Mesen. These homebrew cartridges start directly. The SMB1 program is absent. Keep the files local because they contain converted map data and, with `--cart`, your cartridge graphics.

## What changes

- The importer fits the bounding box of the single-sided walls to a 14 by 14 interior and samples each cell at 64 points. It fills cells with at least 20 inside samples. It joins disconnected regions along low-cost paths that favor cells with higher coverage. Small passages may merge, disappear or move.
- The player starts in the nearest cell to the original start with the facing angle rounded to one of 64 directions. Three sentries start at spaced-out cells selected from medium-difficulty enemy positions. The gate goes in the nearest available wall to the regular exit or end-damage sector.
- Every cell has a single floor height. Doors, moving sectors, key requirements, teleports, secret exits, pickups, original enemies and episode progression are omitted. Each cartridge plays independently.

## Runtime budget

| CPU RAM reservation | Art | Text |
|---|---:|---:|
| Variables, HUD and column buffer | 224 B | 224 B |
| Projection table | 32 B | 32 B |
| Grid, with top and bottom walls implicit | 224 B | 224 B |
| Stack allowance | 32 B | 32 B |
| Code, trigonometry and constants | 1,533 B | 1,503 B |
| **Total** | **2,045 B** | **2,015 B** |

The 86-byte cold start runs from PRG ROM. The game then runs from internal RAM and uses fixed CHR graphics. The alternate Text build uses indices 0 through 36 in the second pattern table. Both cartridges are standalone NROM-256 images.

## Verification

Install Pillow and set `NESTOPIA` to the Nestopia libretro core. Run from `source/`.

```sh
ROM=/tmp/art.nes python3 check_import.py
ROM=/tmp/text.nes python3 check_import.py
```

The driver reads RAM to navigate and supplies only controller inputs. It asserts victory, zero remaining enemies and successful restart. Both builds passed on all nine Episode 1 maps with the local version 1.9 shareware WAD under Nestopia 1.53.0 on Linux. Geometric fidelity and physical hardware remain unverified.

The [Episode 1 player](../bridge/README.md) also uses a cartridge-specific variation of the Text build. It maps tile numbers to the already loaded background bank, displays the actual map digit, and reserves two additional bytes. The builder extracts its RAM sections locally. The intermediate layout does not contain the SMB1 graphics.

## Standalone Mesen check

[Mesen 2.1.1](https://github.com/SourMesen/Mesen2/releases/tag/2.1.1) includes a [headless test runner](https://github.com/SourMesen/Mesen2/blob/2.1.1/UI/Utilities/TestRunner.cs). After first-run setup, test the standalone cartridge built above from the repository root.

```sh
Mesen --testrunner --enableStdout --timeout=60 --nes.port1.type=NesController source/check_mesen.lua /tmp/art.nes
```

The test reads the raycaster's game state, finds routes to the three sentries and the exit, then drives the first controller. It checks victory and verifies that Start restores the spawn position, facing and enemy count. It never writes game memory. A successful run prints `Won and restarted` and exits with status zero.

This checks the simplified game after a normal homebrew cartridge boot. It does not run SMB1, test the Pong TAS startup or exercise the host Doom display stream.

On Linux, all nine private standalone builds with local cartridge graphics passed in Mesen 2.1.1. The ordinary E1M1 Art build also passed. On our test machine the Linux binary needed the system C++ runtime preloaded to avoid a startup `std::bad_cast`.
