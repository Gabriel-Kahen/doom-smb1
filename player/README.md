# Offline player

Build both cartridges first. From the repository root, run `python3 player/build.py` and open `play.html` in a browser. The file includes both cartridges, emulator and controls. It works offline from disk or on static hosting with inline scripts allowed.

The builder downloads the [JSNES 3.1.0 package](https://registry.npmjs.org/jsnes/-/jsnes-3.1.0.tgz) and checks its SHA-256 digest. For an offline build, supply the same archive with `--jsnes path/to/jsnes-3.1.0.tgz`. The generated file embeds the unmodified minified JSNES distribution, its copyright notice and Apache 2.0 license. Keep the license comment if minifying or repackaging.

Play starts on the first game input or a click on Play. Use the arrow keys to move and turn, X to shoot, Z with left or right to strafe, M to show the map, Enter to restart and P to pause. On touchscreens use A to fire and B to strafe. The player pauses when the window loses focus.

The Art/Text button switches cartridges and restarts the campaign.
