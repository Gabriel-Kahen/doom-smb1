"""Controller-only full run. Reads RAM to navigate, never changes game memory."""

from collections import Counter, deque
import os
from PIL import Image
import test as t

r = t.ram
deltas = {1: 0, 8: 16, -1: 32, -8: 48}
frames = []
flips = []
ticks = 0


def run(keys=(), count=1, until=None):
    global ticks
    for _ in range(500 if until else count):
        t.buttons = set(keys)
        front = r[4]
        t.lib.retro_run()
        if "glyphs" in os.getenv("ROM", "") and ticks > 10:
            assert max(r[40:61] + r[64:224]) <= 36
        if front != r[4]:
            flips.append(ticks)
        if r[27] == 1 and ticks >= 10:
            if frames and frames[-1][0].tobytes() == t.im.tobytes():
                frames[-1][1] += 1
            else:
                frames.append([t.im, 1])
        ticks += 1
        if until and until():
            return
    assert not until, (keys, r[:8], r[24:31])


def path():
    start = r[0] // 32 + 8 * (r[1] // 32)
    queue = deque([(start, [])])
    visited = {start}
    while queue:
        pos, steps = queue.popleft()
        for delta in deltas:
            dest = pos + delta
            if dest in visited:
                continue
            visited.add(dest)
            kind = r[256 + dest]
            if kind >= 128 or kind == 4:
                return steps + [delta], dest
            if kind == 0:
                queue.append((dest, steps + [delta]))
    raise AssertionError("unreachable exit or sentry")


def face(angle):
    if r[2] != angle:
        run([7 if (angle - r[2]) % 64 <= 32 else 6], until=lambda: r[2] == angle)


def play():
    run(count=24)
    for _ in range(150):
        if r[28]:
            break
        steps, dest = path()
        delta = steps[0]
        deck = r[27]
        face(deltas[delta])
        if all(x == delta for x in steps) and r[256 + dest] >= 128:
            run(count=8)
            if r[7] != dest or r[256 + dest] < 128:
                continue
            run([8], until=lambda: r[256 + dest] < 128 or r[28])
            print("combat", deck, dest, "left", r[26], "health", r[25])
            run(count=8)
        else:
            p = 0 if abs(delta) == 1 else 1
            target = r[p] + (32 if delta > 0 else -32)

            def arrived():
                cell = r[0] // 32 + 8 * (r[1] // 32)
                blocked = r[256 + cell + delta] >= 128 and r[p] % 32 == 16
                return r[p] == target or r[27] != deck or r[28] or blocked

            run([4], until=arrived)
            if deck != r[27]:
                print("entered", r[27])
    assert r[27] == 3 and r[28] == 2 and not r[26], (r[:8], r[24:31])
    print(
        "frames",
        ticks,
        "flips",
        len(flips),
        "fps",
        60.0988 * (len(flips) - 1) / (flips[-1] - flips[0]),
        Counter(b - a for a, b in zip(flips, flips[1:])),
    )


def save():
    imgs = []
    times = []
    elapsed = 0
    for im, n in frames:
        imgs.append(im.resize((512, 480), Image.Resampling.NEAREST))
        times.append(10 * (round(100 * (elapsed + n) / 60.0988) - round(100 * elapsed / 60.0988)))
        elapsed += n
    name = "glyphs" if "glyphs" in os.getenv("ROM", "") else "replay"
    imgs[0].save("../" + name + ".gif", save_all=True, append_images=imgs[1:], duration=times, loop=0)


if __name__ == "__main__":
    play()
    save()
