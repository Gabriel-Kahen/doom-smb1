#!/usr/bin/env bash
# Open a local NES game, then play its existing Mesen 2 movie.
set -eu
if [[ $# != 2 || ! -f "$1" || ! -f "$2" || "$2" != *.mmo ]]; then
    echo "Usage: $0 game.nes movie.mmo" >&2
    exit 2
fi
mesen=${MESEN:-Mesen}
log=$(mktemp)
trap 'rm -f "$log"' EXIT
"$mesen" --enableStdout --doNotSaveSettings "$(realpath "$1")" >"$log" &
pid=$!
# Mesen loads the game asynchronously. A movie sent before then may be ignored.
for ((n=0; n<100; n++)); do
    if ! kill -0 "$pid" 2>/dev/null; then
        cat "$log" >&2
        echo "Start with Mesen closed and single-instance mode enabled." >&2
        exit 1
    fi
    if grep -q 'controllers connected' "$log"; then
        sleep 1
        "$mesen" "$(realpath "$2")"
        wait "$pid"
        exit $?
    fi
    sleep 0.1
done
echo "Mesen did not report a loaded game. Check the ROM and emulator settings." >&2
exit 1
