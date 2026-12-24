"""Build one self-contained, silent HTML player from a local cartridge."""

import argparse
import base64
import hashlib
import io
import tarfile
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
URL = "https://registry.npmjs.org/jsnes/-/jsnes-3.1.0.tgz"
SHA256 = "5a7a528ae72130e8034699e6972a55754a869fd64a5b0784ffc0eec13513046b"

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--rom", type=Path, default=HERE.parent / "maze.nes")
parser.add_argument("--glyphs", type=Path, default=HERE.parent / "glyphs.nes")
parser.add_argument("--out", type=Path, default=HERE.parent / "play.html")
parser.add_argument("--jsnes", type=Path, help="local jsnes-3.1.0.tgz for an offline build")
args = parser.parse_args()
rom = args.rom.read_bytes()
if not rom.startswith(b"NES\x1a"):
    parser.error("expected an iNES cartridge")
if args.jsnes:
    package = args.jsnes.read_bytes()
else:
    with urllib.request.urlopen(URL, timeout=30) as response:
        package = response.read()
if hashlib.sha256(package).hexdigest() != SHA256:
    raise ValueError("Unexpected JSNES archive digest")
with tarfile.open(fileobj=io.BytesIO(package), mode="r:gz") as archive:
    license_text = archive.extractfile("package/LICENSE").read().decode()
    script = archive.extractfile("package/dist/jsnes.min.js").read().decode()
html = (HERE / "player.html").read_text()
html = html.replace("@@ROM@@", base64.b64encode(rom).decode())
html = html.replace("@@GLYPHS@@", base64.b64encode(args.glyphs.read_bytes()).decode())
html = html.replace("@@LICENSE@@", license_text).replace("@@JSNES@@", script)
args.out.write_text(html)
print(args.out)
