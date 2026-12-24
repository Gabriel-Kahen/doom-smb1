# Silent WebAssembly host

This host builds [PureDOOM](https://github.com/Daivuk/PureDOOM/tree/355cfbd16fac119718879239336ee2ea408886bd) for WebAssembly. It runs on the host computer, separate from the NES program. No game assets are included. The only external source fetched is the pinned upstream engine and its notices. Each download is checked against a SHA-256 digest.

## Build and test

Run from this directory with Python 3, Clang with wasm32 support and wasm-ld. The check script uses Node.js 22 or newer.

```sh
python3 build.py
node check.mjs /path/to/doom1.wad
```

The test checks all nine episode-one starts, rendering, shooting, forward movement, turning, the automap and the menu. It expects the original shareware v1.9 IWAD. The loader checks its exact size and SHA-256 using Web Crypto. Open the player from a local file, localhost or HTTPS. Do not serve it from insecure HTTP.

## Interface

Load `engine.js` then call `await DoomEngine.create(wasmBytes, wadBytes, map, skill)`. Map and skill are 1-based. Drive `.tick()` at 35 Hz. The `.frame()` return value is a borrowed RGBA view, 320 × 200 pixels. Call `.slice()` to keep a copy. Pass keyboard codes and press state to `.key(code, down)`. Inspect `.status()` for map, player position in world units, angle in degrees, health, armor, ammo and other state. The platform provides a read-only, in-memory IWAD and no persistent saves. Audio entry points are disabled before startup.

## Source and notices

PureDOOM retains the original id Software copyright. Its upstream [LICENSE](https://github.com/Daivuk/PureDOOM/blob/355cfbd16fac119718879239336ee2ea408886bd/LICENSE) contains GPL version 2. The upstream [README](https://github.com/Daivuk/PureDOOM/blob/355cfbd16fac119718879239336ee2ea408886bd/README.md#doom-license) and source header also carry the historical Doom Source Code License notice. Both texts are preserved locally. These notices do not supply any game data.

The C and JS bridge sources in this directory use GPL-2.0-only. The build generates `engine-source.zip` containing these files, the build script, tests, upstream source and notices, and the modified header used to generate the silent engine. Extract that archive and run the same build command for an offline rebuild. The archive and compiled binary are local artifacts excluded from Git.
