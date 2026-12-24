# Episode 1 on an emulated NES

This is an emulator experiment with two distinct places to run the game.

| Mode | Game logic | What the NES does |
|---|---|---|
| Doom · SMB1 tiles | [PureDOOM](engine/) on the host, reading the original IWAD | A 503-byte 6502 receiver draws incoming images with the loaded cartridge's existing background tiles. |
| Doom · custom tiles | Same host engine and IWAD | An independent NROM display cartridge uses four-color 2×2 blocks, for 64×48 effective pixels. |
| NES only | Original 6502 raycaster on the emulated NES | Runs an independently selectable [16×16 approximation](../source/IMPORT.md) of each floor plan. No host game or picture stream. |

**Boot boundary.** In both SMB1 modes JSNES runs the cartridge for 96 video frames. The player then uses emulator debugger access to initialize CPU RAM, set the stack and program counter and start the selected program. SMB1 stays mapped. Its original code stops executing. This does not reproduce the controller-only startup of the Pong TAS. No physical NES or controller device has been tested.

## Build privately

Use Python 3.10+, ca65 and ld65 from cc65, Clang with WebAssembly support, wasm-ld and Node 22+ for verification. Supply your own unmodified Doom shareware 1.9 IWAD and standalone 40,976-byte NTSC SMB1 iNES file. A multi-game cartridge has a different layout. Run from the repository root.

```sh
export WAD="/path/to/doom1.wad"
export CART="/path/to/your-cartridge.nes"
python3 bridge/build.py --wad "$WAD"
python3 bridge/package.py
python3 bridge/build/play.pyz --wad "$WAD" --cart "$CART"
```

The build checks pinned downloads of [JSNES 3.1.0](https://github.com/bfirsh/jsnes) and the [engine sources](engine/README.md). Pass a local npm archive with `--jsnes` if desired. The generated launcher includes the converted maps and the host engine with its source archive. **Keep that launcher and the build directory private.** Neither original input file is bundled. To use the default paths, leave the files in Downloads as `doom1.wad` and `Super Mario Bros. (Japan, USA).nes`.

The launcher opens a browser and serves four specific resources on a random loopback URL. It closes the listener once the browser has read all four or 90 seconds have passed. Relaunch to reopen the page. Alternatively, open `bridge/build/play.html` locally and select the files yourself, including `bridge/build/native.bin` for the native mode. Browser execution requires WebAssembly and Web Crypto. No sound or persistent saves.

## Play

Press an arrow key or X to start. Move and turn with arrows, hold Z and turn to strafe, X to fire, M for the map, P to pause. The host engine also accepts WASD, Shift to run, Space to use a door or switch, digits 1–7 to select weapons and Escape for its menu. Switch between NES output and the direct engine view, or compare them side by side, without restarting the host game. Changing mode, map or skill starts a new session.

In the native version, use the map to find P (player), X (three sentries) and E (gate). Clear the sentries and move into the gate to win. Enter restarts the current map. Each map is a separate RAM image. This mode uses fixed SMB1 tile indices for surfaces, the gun, sentries and lettering. The CPU RAM reservation is 2,017 bytes including a 32-byte stack allowance. Fine geometry, height changes, original actors, doors and progression are absent.

## Display protocol

The 35 Hz host game is independent of the NES refresh rate. The encoder fits one of four palettes to each group of four tiles. In cartridge mode it estimates luminance in 16 patches per tile to choose a close match from existing patterns. It substitutes a text status bar for the regular HUD during play. Fine details and dark surfaces can be hard to distinguish.

The 6502 polls controller one for input. The host observes those samples for the pad controls and also handles extended keyboard commands. An emulated custom peripheral on port two returns a byte per latch, most significant bit first. This is much faster than a frame-based controller movie. A picture takes four 212-byte packets. Each contains 192 tile IDs, 12 attribute bytes and 8 status characters. The receiver buffers one packet in zero page, waits for vertical blanking, writes the hidden nametable and flips pages after four packets. Only the emulated CPU writes the NES picture. The direct view uses a separate canvas.

## Verification

```sh
node bridge/engine/check.mjs "$WAD"
node bridge/verify.mjs "$CART" "$WAD"
```

The engine check covers rendering, movement, firing, rotation, automap and menu on E1M1 through E1M9. The integration check runs the same JSNES and engine code as the player. With the tested inputs, each map delivered 21 complete transfers in the first 90 NES frames including initialization. The test observes player movement and ammo consumption and checks all PRG and CHR bytes. It then boots a fresh cartridge, starts the native version, drives it to victory using controller inputs, restarts and compares the cartridge again. This tests the beginnings of the actual Doom maps and full runs of the reduced maps.
