import os
from ctypes import *
from PIL import Image
from pathlib import Path
from collections import Counter
rom=Path('../maze.nes').read_bytes()
lib=CDLL(os.environ.get('NESTOPIA', './usr/lib/x86_64-linux-gnu/libretro/nestopia_libretro.so'))
u=c_uint
p=c_void_p
class Game(Structure):
    _fields_=[('path',c_char_p),('data',c_char_p),('size',c_size_t),('meta',c_char_p)]
refs=[]
def cb(f,ret,*args):
    def register(fun):
        fn=CFUNCTYPE(ret,*args)(fun)
        refs.append(fn)
        getattr(lib,'retro_set_'+f)(fn)
        return fun
    return register
@cb('environment',c_bool,u,p)
def env(cmd,data):
    global fmt
    if cmd==10:
        fmt=cast(data,POINTER(u))[0]
        print('format',fmt)
        return True
    if cmd in (9,31):
        cast(data,POINTER(c_char_p))[0]=b'.'
        return True
    return False
@cb('video_refresh',None,p,u,u,c_size_t)
def vid(data,w,h,pitch):
    global im
    if data:
        im=Image.frombytes('RGB',(w,h),string_at(data,pitch*h),'raw',{1:'BGRX',2:'BGR;16',0:'BGR;15'}[fmt],pitch)
@cb('audio_sample',None,c_int16,c_int16)
def sample(*args): pass
@cb('audio_sample_batch',c_size_t,p,c_size_t)
def audio(data,n): return n
@cb('input_poll',None)
def poll(): pass
@cb('input_state',c_int16,u,u,u,u)
def state(port,dev,idx,key): return int(port==0 and key in buttons)
lib.retro_init()
game=Game(b'maze.nes',rom,len(rom),None)
assert lib.retro_load_game(byref(game))
lib.retro_get_memory_data.restype=POINTER(c_ubyte)
ram=lib.retro_get_memory_data(2)
print('RAM',lib.retro_get_memory_size(2))
def check():
    prev=0
    flips=[]
    for i in range(520):
        global buttons
        buttons=set()
        if 25<=i<36: buttons={8}
        if 40<=i<230: buttons={4}
        if 230<=i<500: buttons={7}
        lib.retro_run()
        if ram[4]!=prev:
            flips.append(i)
            prev=ram[4]
        if i in [1,5,10,20,30,39,55,69,80,100,175,228,255,280,315,350,417,480,519]:
            print(i,ram[:8],ram[23],len(im.getcolors(1000) or []))
            im.resize((512,480),Image.Resampling.NEAREST).save(f'f{i}.png')
    print('flips',flips[:10],Counter(b-a for a,b in zip(flips,flips[1:])))
if __name__=='__main__':check()
