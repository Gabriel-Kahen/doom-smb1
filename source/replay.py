import test as t
from PIL import Image
from collections import Counter
frames=[]
flips=[]
r=t.ram
def run(keys,n=1,until=None):
    for _ in range(400 if until else n):
        t.buttons=set(keys)
        f=r[4]
        t.lib.retro_run()
        if r[4]!=f: flips.append(len(frames))
        frames.append(t.im)
        if until and until(): return
    assert not until
def shoot(idx):
    run([],24)
    assert r[7]==idx,(r[:8],idx)
    run([8],until=lambda:r[23])
    run([],22)
    print('hit',idx,r[:8])
run([],12)
shoot(31)
run([4],until=lambda:r[0]==144)
run([7],until=lambda:r[2]==16)
shoot(52)
run([7],until=lambda:r[2]==32)
run([4],until=lambda:r[0]==48)
run([7],until=lambda:r[2]==48)
run([4],until=lambda:r[1]==48)
run([7],until=lambda:r[2]==0)
shoot(11)
run([],20)
run([3],10)
run([],20)
assert r[:3]==[48,112,0] and r[7]==31
print('frames',len(frames),'flips',len(flips), 'average',60.0988*(len(flips)-1)/(flips[-1]-flips[0]),Counter(b-a for a,b in zip(flips,flips[1:])))
imgs=[]
times=[]
for k in range(10,len(frames)):
    dt=10*(round(100*(k+1)/60.0988)-round(100*k/60.0988))
    if k>10 and frames[k].tobytes()==frames[k-1].tobytes():
        times[-1]+=dt
    else:
        imgs.append(frames[k].resize((512,480),Image.Resampling.NEAREST))
        times.append(dt)
imgs[0].save('../replay.gif',save_all=True,append_images=imgs[1:],duration=times,loop=0)
