# Tests and packaging

Run from the repository root. The [Episode 1 build](../bridge/README.md#build-privately) and the [standalone range](../source/RANGE.md#build-and-verify) have separate players.

## Browser checks

Use Node 22+ and Playwright. Install Chromium with Playwright or set `CHROMIUM` to an existing Chrome or Chromium executable. Run after building the relevant player.

```sh
npm install --no-save --package-lock=false playwright@1.66.1
npx playwright install chromium
node tools/browser.cjs play.html
node tools/browser.cjs "$CART" "$WAD" bridge/build/play.pyz
```

The range test exercises both cartridges, strafing, shooting, map display and two mobile layouts. The Episode 1 test starts the private loopback launcher, checks color changes and player state, fires and moves, and switches display modes. It samples each speed setting for five seconds. Set `CHECK_SPEED=1` to require over 28 FPS in NTSC and over 33 FPS in Doom sync. The default reports timing without depending on the test machine’s speed.

## Existing Mesen movies

On Linux with Mesen 2.1.1, complete first-run setup, close Mesen and leave single-instance mode enabled. Set `MESEN` to the emulator executable if it is outside PATH. The optional [movie helper](play_movie.sh) accepts an existing local NES game and its matching Mesen movie. It waits for the game to load before asking Mesen to play the movie. It does not create or edit inputs. No movies or emulator binaries are bundled.

```sh
bash tools/play_movie.sh /path/to/game.nes /path/to/recording.mmo
```

## Public release

Run `python3 tools/release.py` in a Git checkout with cc65 and Python installed. It builds from the committed HEAD in a temporary directory. Only the following outputs in `dist/` belong in a release.

| File | Contents |
|---|---|
| `build-doom-smb1.pyz` | Project source and a [local launcher builder](build_launcher.py). The builder fetches and verifies the pinned dependencies when run. |
| `play.html` | Offline browser version of the original homebrew range |
| `maze.nes`, `glyphs.nes` | Both homebrew range cartridges |
| `SHA256SUMS` | Checksums of the four downloads |

Verify with `(cd dist && sha256sum -c SHA256SUMS)`. Never upload the generated private launcher, game data, converted maps or files from the local bridge build directory.
