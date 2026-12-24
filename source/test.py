import os
from ctypes import (
    CDLL,
    CFUNCTYPE,
    POINTER,
    Structure,
    byref,
    c_bool,
    c_char_p,
    c_int16,
    c_size_t,
    c_ubyte,
    c_uint,
    c_void_p,
    cast,
    string_at,
)
from PIL import Image
from pathlib import Path

rom = Path(os.getenv("ROM", "../maze.nes")).read_bytes()
lib = CDLL(os.environ.get("NESTOPIA", "./usr/lib/x86_64-linux-gnu/libretro/nestopia_libretro.so"))
u = c_uint
p = c_void_p


class Game(Structure):
    _fields_ = [("path", c_char_p), ("data", c_char_p), ("size", c_size_t), ("meta", c_char_p)]


fmt = 0
refs = []
buttons = set()


def cb(f, ret, *args):
    def register(fun):
        fn = CFUNCTYPE(ret, *args)(fun)
        refs.append(fn)
        getattr(lib, "retro_set_" + f)(fn)
        return fun

    return register


@cb("environment", c_bool, u, p)
def env(cmd, data):
    global fmt
    if cmd == 10:
        fmt = cast(data, POINTER(u))[0]

        return True
    if cmd in (9, 31):
        cast(data, POINTER(c_char_p))[0] = b"."
        return True
    return False


@cb("video_refresh", None, p, u, u, c_size_t)
def vid(data, w, h, pitch):
    global im
    if data:
        im = Image.frombytes(
            "RGB",
            (w, h),
            string_at(data, pitch * h),
            "raw",
            {1: "BGRX", 2: "BGR;16", 0: "BGR;15"}[fmt],
            pitch,
        )


@cb("audio_sample", None, c_int16, c_int16)
def sample(*args):
    pass


@cb("audio_sample_batch", c_size_t, p, c_size_t)
def audio(data, n):
    return n


@cb("input_poll", None)
def poll():
    pass


@cb("input_state", c_int16, u, u, u, u)
def state(port, dev, idx, key):
    return int(port == 0 and key in buttons)


lib.retro_init()
game = Game(b"maze.nes", rom, len(rom), None)
if not lib.retro_load_game(byref(game)):
    raise RuntimeError("Nestopia rejected the cartridge")
lib.retro_get_memory_data.restype = POINTER(c_ubyte)
ram = lib.retro_get_memory_data(2)
assert lib.retro_get_memory_size(2) == 2048


def hold(keys=(), n=20):
    global buttons
    buttons = set(keys)
    for _ in range(n):
        lib.retro_run()


def check():
    hold()
    assert ram[:3] == [48, 112, 0] and ram[25:29] == [6, 3, 1, 0]
    assert len(im.getcolors()) >= 3
    base = im.tobytes()
    hold([2], 12)
    assert base != im.tobytes() and ram[3] == 32
    hold([3])
    hold([1, 7], 20)
    assert ram[0] == 48 and ram[1] > 112 and ram[2] == 0
    hold([3])
    hold([5], 90)
    assert ram[0] == 32 and ram[1] == 112
    hold([3])
    hold([8], 50)
    assert ram[26] == 2 and not ram[256 + 29]
    hold([3])
    hold([4], 80)
    hold([], 850)
    assert ram[25] == 0 and ram[28] == 1
    hold([3])
    assert ram[:3] == [48, 112, 0] and ram[25:29] == [6, 3, 1, 0]
    print("Map, strafe, collision, shooting, death and restart passed")


if __name__ == "__main__":
    check()
