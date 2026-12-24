"""Run a full imported map through Nestopia using only controller inputs."""

from collections import deque
import test as t

r = t.ram
directions = {1: 0, 16: 16, -1: 32, -16: 48}
frames = 0


def cell():
    return r[0] // 16 + 16 * (r[1] // 16)


def read(c):
    return r[0xF0 + c] if 16 <= c < 240 else 1


def push(keys=(), until=None, n=12):
    global frames
    for _ in range(350 if until else n):
        t.hold(keys, 1)
        frames += 1
        if until and until():
            return
    assert not until, (keys, frames, r[:8], r[24:31])


def path():
    q = deque([(cell(), [])])
    visited = {cell()}
    while q:
        cur, route = q.popleft()
        for d in directions:
            nxt = cur + d
            if nxt in visited:
                continue
            visited.add(nxt)
            tile = read(nxt)
            if tile >= 128 or tile == 4:
                return route + [d]
            if tile == 0:
                q.append((nxt, route + [d]))
    raise AssertionError(("No route", r[:8], r[24:31]))


def play():
    push(n=25)
    assert len(t.im.getcolors()) >= 3
    assert r[26] == 3 and r[27] == 1
    start = r[:3]
    for _ in range(256):
        if r[28]:
            break
        route = path()
        d = route[0]
        angle = directions[d]
        if r[2] != angle:
            push([8, 7 if (angle - r[2]) % 64 <= 32 else 6], lambda: r[2] == angle or r[28])
        push(n=7)
        if read(r[7]) >= 128:
            target = r[7]
            push([8], lambda: read(target) < 128 or r[28])
            continue
        if read(cell() + d) not in (0, 4):
            continue
        coord = 0 if abs(d) == 1 else 1
        goal = r[coord] + (16 if d > 0 else -16)
        push([4], lambda: r[coord] == goal or r[28] or (read(cell() + d) >= 128 and r[coord] % 16 == 8))
    assert r[28] == 2 and r[26] == 0, (r[:8], r[24:31])
    push([3], n=20)
    assert r[28] == 0 and r[26] == 3 and r[:3] == start
    print("Won and restarted in", frames, "frames")


if __name__ == "__main__":
    play()
