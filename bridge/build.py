"""Produce a self-contained player without embedding the user's files."""

import argparse
import base64
import hashlib
import io
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import urllib.request

base = Path(__file__).resolve().parent
p = argparse.ArgumentParser()
p.add_argument("--jsnes", type=Path)
p.add_argument("--skip-engine", action="store_true")
p.add_argument("--wad", type=Path, help="also build the nine native RAM modules locally")
a = p.parse_args()
if a.wad:
    a.wad = a.wad.resolve()
if a.jsnes:
    a.jsnes = a.jsnes.resolve()
os.chdir(base)
if not a.skip_engine:
    subprocess.run([sys.executable, "engine/build.py"], check=True)
subprocess.run([sys.executable, "build_display.py"], check=True)
url = "https://registry.npmjs.org/jsnes/-/jsnes-3.1.0.tgz"
blob = a.jsnes.read_bytes() if a.jsnes else urllib.request.urlopen(url, timeout=40).read()
if (
    hashlib.sha256(blob).hexdigest()
    != "5a7a528ae72130e8034699e6972a55754a869fd64a5b0784ffc0eec13513046b"
):
    raise ValueError("Unexpected JSNES archive")
with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
    js = tar.extractfile("package/dist/jsnes.min.js").read().decode()
    license = tar.extractfile("package/LICENSE").read().decode()
ram = bytearray(2048)
cart = Path("build/cart.nes").read_bytes()
# First instruction after SEI and LDX #0 is LDA base,X.
offset = 16 + int.from_bytes(cart[20:22], "little") - 0x8000
assert 16 < offset < 512
ram[512:] = cart[offset : offset + 1536]


def b64(raw):
    return base64.b64encode(raw).decode()


html = Path("screen.html").read_text()
for token, value in dict(
    JSNES=js,
    NOTICE=license,
    ENGINE=Path("engine/engine.js").read_text(),
    TERMINAL=Path("terminal.js").read_text(),
    APP=Path("app.js").read_text(),
    WASM=b64(Path("engine/engine.wasm").read_bytes()),
    ROM=b64(Path("build/display.nes").read_bytes()),
    RAM=b64(ram),
    MATCH=b64(Path("build/match.wasm").read_bytes()),
    COLORS=b64(Path("build/colors.bin").read_bytes()),
    STANDARD=b64(Path("build/standard.bin").read_bytes()),
    PALOFFSET=str(ram.index(Path("build/colors.bin").read_bytes())),
).items():
    html = html.replace("@@" + token + "@@", value)
Path("build/play.html").write_text(html)

# Optionally generate a private 9 x 2048-byte module pack, independent of the HTML.

if a.wad:
    modules = bytearray()
    for i in range(1, 10):
        dest = Path("build") / f"cart-module-{i}.nes"
        subprocess.run(
            [
                sys.executable,
                "../source/import_map.py",
                str(a.wad),
                f"E1M{i}",
                "--out",
                str(dest.resolve()),
                "--cart",
            ],
            check=True,
        )
        rom = dest.read_bytes()
        if rom[0x63:0x66] != bytes([0x4C, 0x40, 2]):
            raise ValueError("Unexpected native bootstrap layout")
        image = bytearray(2048)
        image[224:480] = rom[0x66:0x166]
        image[512:] = rom[0x166:0x766]
        modules.extend(image)
        dest.unlink()
    Path("build/native.bin").write_bytes(modules)
