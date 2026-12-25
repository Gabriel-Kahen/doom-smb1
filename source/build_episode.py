"""Build a private ZIP of nine independent Episode 1 homebrew cartridges."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

from import_map import build


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wad", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    graphics = parser.add_mutually_exclusive_group()
    graphics.add_argument("--glyphs", action="store_true", help="use the original project font")
    graphics.add_argument("--cart", type=Path, help="use the graphics from your standalone SMB1 ROM")
    args = parser.parse_args()
    if args.out.suffix.lower() != ".zip" or args.out.exists():
        parser.error("Choose a new .zip destination.")
    if args.cart:
        cart = args.cart.read_bytes()
        if (len(cart) != 40976 or cart[:6] != b"NES\x1a\x02\x01"
                or cart[6] & 0xfd != 1 or cart[7] & 0xf0):
            parser.error("Expected a vertical-mirroring 32K / 8K NROM iNES file.")

    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        for index in range(1, 10):
            name = f"E1M{index}"
            dest = root / f"{name}.nes"
            build(args.wad, name, dest, args.glyphs or bool(args.cart), bool(args.cart))
            if args.cart:
                # Keep our own program and replace only the two pattern tables.
                rom = dest.read_bytes()
                if len(rom) != len(cart):
                    raise ValueError("Unexpected homebrew cartridge size")
                dest.write_bytes(rom[:-8192] + cart[-8192:])

        with ZipFile(args.out, "x", ZIP_DEFLATED) as archive:
            for path in sorted(root.glob("*.nes")):
                archive.write(path, path.name)
            archive.write(Path(__file__).with_name("IMPORT.md"), "README.md")


if __name__ == "__main__":
    main()
