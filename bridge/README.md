# Doom SMB1 · Episode 1 player

This is an emulator experiment with two distinct places to run the game.

| Mode | Game logic | What the NES does |
|---|---|---|
| Doom · SMB1 tiles | [PureDOOM](engine/) on the host, reading the original IWAD | A 1,003-byte 6502 receiver draws incoming images with the loaded cartridge's background tiles and sprites. |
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

The launcher opens a browser and serves four specific resources on a random loopback URL. It closes the listener once the browser has read all four or 90 seconds have passed. Relaunch to reopen the page. Alternatively, open `bridge/build/play.html` locally and select the files yourself, including `bridge/build/native.bin` for the native mode. Browser execution requires WebAssembly with SIMD and Web Crypto. No sound or persistent saves.

## Play

Press an arrow key or X to start. Move and turn with arrows, hold Z and turn to strafe, X to fire, M for the map, P to pause. The host engine also accepts WASD, Shift to run, Space to use a door or switch, digits 1–7 to select weapons and Escape for its menu. Switch between NES output and the direct engine view, or compare them side by side, without restarting the host game. Changing mode, map or skill starts a new session.

In SMB1 display mode, **Enhanced colors** uses a fixed custom RGB lookup table in JSNES to provide more shades for dark interiors. Choose **Standard NES colors** to keep the emulator's stock color table. Switching colors restarts the display while preserving the host game.

The **NTSC** setting runs JSNES at about 60.1 video frames per second for roughly 30 complete pictures per second. **Doom sync** clocks JSNES at 70 Hz so each 35 Hz game tick gets its own picture. Both settings preserve game speed and you can switch mid-level. The counter tracks transfers. Browser load and your monitor refresh rate can affect what you see.

In the native version, use the map to find P (player), X (three sentries) and E (gate). Clear the sentries and move into the gate to win. Enter restarts the current map. Each map is a separate RAM image. This mode uses fixed SMB1 tile indices for surfaces, the gun, sentries and lettering. The CPU RAM reservation is 2,017 bytes including a 32-byte stack allowance. Fine geometry, height changes, original actors, doors and progression are absent.

## Display protocol

The 35 Hz host game is independent of the NES refresh rate. During play, the [host matcher](match.c) resamples the 320×168 view to 256×192, boosts local contrast and replaces the original HUD with a separate text bar. For each 16×16 region it scores four palette choices along with the best background tile for each quadrant. The score combines brightness, color and a penalty for noisy patterns. Letters and digits are reserved for the HUD.

The matcher then searches the 160 worst-fitting cells for improvements using the other pattern table, four sprite palettes and both flip flags. It selects at most 64 sprites, with a limit of eight per aligned row. Both color modes use the same unchanged cartridge graphics. Thin lines, small enemies and distant pickups can still be hard to see.

The matcher evaluates the four tiles in a palette group together using WebAssembly SIMD. Sprite scores reuse sums for repeated two- and four-pixel patterns across all 1,024 orientations. Both optimizations retain the original tie-breaking order.

The 6502 polls controller one for input. The host observes those samples and handles extended keyboard commands. An emulated custom peripheral on port two uses D0, D3 and D4. Each read advances the peripheral. Four reads assemble one byte. A standard controller or a frame-based movie cannot supply this stream.

| Per picture | Background IDs | Attributes | HUD | Sprite data | Total bytes |
|---|---:|---:|---:|---:|---:|
| First half | 384 | 24 | 16 | 128 | 552 |
| Second half | 384 | 24 | 16 | 128 | 552 |

The receiver extends blanking into the empty top border, restoring rendering on scanline 16. The viewport begins on line 32 as before. Each half updates the hidden nametable. The second also transfers the sprite list from $0700 by DMA and flips the page. The emulator still renders every scanout. The browser skips the duplicate canvas upload. Timing is specific to the tested JSNES configuration. Changes to polling or instruction counts need another timing check.

Only the emulated CPU writes the NES picture. The direct view uses a separate canvas. The custom-tile mode retains its own four 212-byte packets and background-only display.

## Verification

```sh
node bridge/engine/check.mjs "$WAD"
node bridge/verify.mjs "$CART" "$WAD"
node bridge/motion.mjs "$CART" "$WAD"
node bridge/quality.mjs "$CART" "$WAD"
node bridge/quality.mjs "$CART" "$WAD" bridge/build/play.html standard
```

The engine check covers rendering, movement, firing, rotation, automap and menu on E1M1 through E1M9. The integration check runs the same JSNES and engine code as the player. It checks movement, ammo consumption, two-frame transfer cadence, identical scanouts within each pair during movement, sprite limits, sprite memory and every PRG and CHR byte. It also boots a fresh cartridge, starts the native version, drives it to victory using controller inputs, restarts and compares the cartridge again. This tests the beginnings of the actual Doom maps and full runs of the reduced maps.

The motion check holds one picture for 2,400 emulated frames and checks for 1,200 uninterrupted transfers after warmup. It then compares 181 pictures per palette against the v0.3.0 reference for the tested cartridge. The sequence covers movement, firing, turning, automap and menus. [Browser checks](../tools/README.md) measure live canvas updates separately.

The quality check samples five scenes on each of the nine maps using fixed movement, fire and turn inputs. Each scene stays still for 16 NES frames so the receiver can finish. The reference is the original game viewport resized with bilinear interpolation. RGB root mean square error is measured across the 45 rendered viewports, excluding the HUD, in channel values from 0 to 255. Lower is better. The test measures still images and emulated transfer cadence. It does not measure motion clarity, game latency or physical hardware.

| Player | RGB error | Transfers in 720 NES frames |
|---|---:|---:|
| v0.2.0 | 45.22 | 179 |
| v0.3.0 standard | 30.40 | 179 |
| v0.3.0 enhanced | 18.91 | 179 |
| v0.4.0 standard | 30.40 | 358 |
| v0.4.0 enhanced | 18.91 | 358 |

To check an earlier build, pass its local play.html as the third argument to quality.mjs. Compare frameHash across builds to check all 45 full NES frames including the HUD. The hashes matched between v0.3.0 and v0.4.0 for each palette. On the test machine the enhanced matcher took about 2.8 ms per picture at the median, down from 5.7 ms. The reported time depends on the machine.
