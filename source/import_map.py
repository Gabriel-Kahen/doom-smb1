"""Make a private, coarse 16 by 16 cartridge from a classic local WAD map."""

import argparse
from collections import deque
from heapq import heappop, heappush
from pathlib import Path
from struct import iter_unpack, unpack
from subprocess import run
from tempfile import TemporaryDirectory
import os

import art
from build import tables

HERE = Path(__file__).resolve().parent
MONSTERS = {7, 9, 16, 58, 3001, 3002, 3003, 3004, 3005, 3006}
INTERIOR = {16 * y + x for y in range(1, 15) for x in range(1, 15)}


def read_map(f, name):
    magic, count, offset = unpack("<4sII", f.read(12))
    size = os.fstat(f.fileno()).st_size
    if magic not in (b"IWAD", b"PWAD") or count > 65536 or offset + count * 16 > size:
        raise ValueError("Invalid WAD directory")
    f.seek(offset)
    directory = list(iter_unpack("<II8s", f.read(16 * count)))
    i = next((i for i, (_, _, n) in enumerate(directory) if n.rstrip(b"\0") == name.encode()), None)
    if i is None:
        raise ValueError(f"No {name} map in WAD")

    def records(index, expected, fmt):
        off, length, tag = directory[i + index]
        if tag.rstrip(b"\0") != expected or length > 4_000_000 or off + length > size:
            raise ValueError("Expected classic Doom map format")
        f.seek(off)
        return list(iter_unpack("<" + fmt, f.read(length)))

    things = records(1, b"THINGS", "hhHHH")
    lines = records(2, b"LINEDEFS", "7H")
    sides = records(3, b"SIDEDEFS", "28xH")
    vertices = records(4, b"VERTEXES", "hh")
    sectors = records(8, b"SECTORS", "22xH2x")
    start = next((x, y, a) for x, y, a, t, _ in things if t == 1)
    monsters = [
        (x, y) for x, y, _, t, flags in things if t in MONSTERS and flags & 2 and not flags & 16
    ]
    walls, exits, final = [], [], []
    for a, b, _, action, _, right, left in lines:
        p, q = vertices[a], vertices[b]
        if left == 65535:
            walls.append((p, q))
        if action in (11, 52):
            exits.append(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2))
        if sectors[sides[right][0]][0] == 11:
            final.append(p)
    if not exits and final:
        exits.append(tuple(sum(axis) / len(axis) for axis in zip(*final)))
    if not exits or not walls or len(monsters) < 3:
        raise ValueError("Map needs an exit, a closed outline and three medium-skill enemies")
    return walls, start, exits[0], monsters


def connected(start, floor):
    reached = {start}
    queue = deque(reached)
    while queue:
        node = queue.popleft()
        for d in (-16, -1, 1, 16):
            n = node + d
            if n in floor and n not in reached:
                reached.add(n)
                queue.append(n)
    return reached


def raster(walls, start, end, monsters):
    # Parity fill of single-sided outlines. Preserve narrow routes by connecting
    # islands through the highest-coverage neighboring cells first.
    xs, ys = zip(*(point for wall in walls for point in wall))
    xmin, ymax = min(xs), max(ys)
    dx, dy = (max(xs) - xmin) / 14, (ymax - min(ys)) / 14

    def pos(p):
        return 1 + (p[0] - xmin) / dx, 1 + (ymax - p[1]) / dy

    def nearest(p, cells):
        x, y = pos(p)
        return min(cells, key=lambda c: (((c % 16 + 0.5) - x) ** 2 + ((c // 16 + 0.5) - y) ** 2, c))

    coverage = {c: 0 for c in INTERIOR}
    samples = 8
    for sy in range(14 * samples):
        y = ymax - (sy + 0.5) * dy / samples
        crossings = sorted(
            (ax + (bx - ax) * (y - ay) / (by - ay) - xmin) / dx
            for (ax, ay), (bx, by) in walls
            if (ay > y) != (by > y)
        )
        for a, b in zip(crossings[::2], crossings[1::2]):
            for sx in range(round(a * samples), round(b * samples)):
                coverage[(sy // samples + 1) * 16 + sx // samples + 1] += 1
    spawn = nearest(start, INTERIOR)
    floor = {c for c, area in coverage.items() if area >= 20} | {spawn}
    if len(floor) < 4:
        raise ValueError("Map too small for three sentries")
    while True:
        reached = connected(spawn, floor)
        if reached == floor:
            break
        frontier = [(0, c, []) for c in sorted(reached)]
        visited = set()
        while frontier:
            cost, c, route = heappop(frontier)
            if c in visited:
                continue
            visited.add(c)
            if c in floor - reached:
                floor.update(route)
                break
            for d in (-16, -1, 1, 16):
                n = c + d
                if n in INTERIOR and n not in visited:
                    heappush(frontier, (cost + 65 - coverage[n], n, route + [n]))

    # Place the gate in an adjoining wall so it never splits the playable area.
    possible = {c + d for c in floor for d in (-16, -1, 1, 16)} - floor
    gate = nearest(end, {c for c in possible if 16 <= c < 240})

    def distance(a, b):
        return abs(a % 16 - b % 16) + abs(a // 16 - b // 16)

    guards = []
    candidates = {nearest(m, floor - {spawn}) for m in monsters}
    for _ in range(3):
        choices = candidates - set(guards) or floor - {spawn, *guards}
        guards.append(max(choices, key=lambda c: (min(distance(c, g) for g in [spawn, *guards]), -c)))
    grid = bytes(int(c not in floor) for c in range(16, 240))
    return grid, dict(
        spawnX=16 * (spawn % 16) + 8,
        spawnY=16 * (spawn // 16) + 8,
        spawnAngle=round(-start[2] * 64 / 360) % 64,
        gate=gate,
        guard0=guards[0],
        guard1=guards[1],
        guard2=guards[2],
    )


def build(wad, name, out, glyphs=False, cart=False):
    with wad.open("rb") as f:
        grid, params = raster(*read_map(f, name))
    if cart:
        params["mapDigit"] = int(name[-1])
    out = out.resolve()
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "grid.bin").write_bytes(grid)
        (root / "import.inc").write_text("".join(f"{k}={v}\n" for k, v in params.items()))
        (root / "tables.inc").write_text(tables(imported=True))
        art.write(glyphs, root / "tiles.bin")
        flags = ["-D", "GLYPHS"] if glyphs else []
        (root / "maze.s").write_bytes((HERE / "maze.s").read_bytes())
        if cart:
            flags += ["-D", "NROM_TILES"]
        run(["ca65", "-D", "IMPORTED", *flags, "maze.s", "-o", "maze.o"], cwd=root, check=True)
        run(["ld65", "-C", str(HERE / "layout.cfg"), "maze.o", "-o", "map.nes"], cwd=root, check=True)
        out.write_bytes((root / "map.nes").read_bytes())
    print(f"{name}: {grid.count(0)} floor cells, 3 sentries, one exit → {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wad", type=Path)
    parser.add_argument("map", type=str.upper)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--glyphs", action="store_true")
    parser.add_argument(
        "--cart", action="store_true", help="Use SMB1 tile indices for the private RAM pack"
    )
    args = parser.parse_args()
    if args.out.suffix.lower() != ".nes" or args.out.resolve() == args.wad.resolve():
        parser.error("Use a separate .nes destination")
    build(args.wad, args.map, args.out, args.glyphs or args.cart, args.cart)
