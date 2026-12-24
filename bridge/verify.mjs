// Offline integration check. Load the same emulator and bridge used in the player.
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import assert from 'node:assert/strict';
const local=name=>readFileSync(new URL(name,import.meta.url));
const html=local('build/play.html').toString();
const [emu,engineCode,terminal,app]=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
for (const code of [emu,engineCode,terminal,app.split('const $=')[0]]) runInThisContext(code);
const cart=cartridge(readFileSync(process.argv[2]));
const wad=readFileSync(process.argv[3]);
const pack=local('build/native.bin');
assert.equal(pack.length,2048*9);

function boot(){
  const nes=new jsnes.NES({emulateSound:false,onFrame(buffer){nes.picture=buffer;}});
  nes.loadROM(cart);
  for(let i=0;i<96;i++) nes.frame();
  assert(new Set(nes.picture).size>=4);
  return nes;
}
function verifyCartridge(nes){
  assert(nes.cpu.REG_PC>=0x200 && nes.cpu.REG_PC<0x800);
  assert(nes.cpu.mem.subarray(0x8000).every((value,i)=>cart[16+i]===value));
  assert(nes.ppu.vramMem.slice(0,8192).every((value,i)=>cart[32784+i]===value));
}

function win(nes){
  const r=nes.cpu.mem;
  const cell=()=>Math.floor(r[0]/16)+16*Math.floor(r[1]/16);
  const read=i=>i<16||i>=240?1:r[240+i];
  function push(keys=[],until=null,n=12) {
    for(let i=0;i<8;i++) keys.includes(i)?nes.buttonDown(1,i):nes.buttonUp(1,i);
    for(let count=0;count<(until?350:n);count++){
      nes.frame();
      if(until?.())return;
    }
    assert(!until,'navigation timed out');
  }
  function step(){
    const queue=[[cell(),0]], visited=new Set([cell()]);
    for(const [cur,first] of queue) for(const d of [1,16,-1,-16]){
      const next=cur+d;
      if(visited.has(next)) continue;
      visited.add(next);
      if(read(next)>=128||read(next)===4)return first||d;
      if(!read(next))queue.push([next,first||d]);
    }
    throw Error('No path to objective');
  }
  push([],null,25);
  assert.equal(r[26],3);
  assert(new Set(nes.picture).size>=3);
  const start=r.slice(0,3);
  for(let i=0;i<256&&!r[28];i++){
    const d=step(),angle=[1,16,-1,-16].indexOf(d)*16;
    if(r[2]!==angle)push([0,(angle-r[2]+64)%64<=32?7:6],()=>r[2]===angle||r[28]);
    push([],null,7);
    const target=r[7];
    if(read(target)>=128){push([0],()=>read(target)<128||r[28]); continue;}
    if(![0,4].includes(read(cell()+d)))continue;
    const axis=Math.abs(d)===1?0:1,goal=r[axis]+Math.sign(d)*16;
    push([4],()=>r[axis]===goal||r[28]||(read(cell()+d)>=128&&r[axis]%16===8));
  }
  assert.equal(r[28],2);
  assert.equal(r[26],0);
  push([3],null,20);
  assert.equal(r[28],0);
  assert.deepEqual(r.slice(0,3),start);
}

for(let map=1;map<=9;map++){
  const nes=boot();
  const game=await DoomEngine.create(wasm,wad,map,3);
  const display=new Terminal(nes,cart,null,program);
  const before=game.status();
  assert.equal(before.map,map);
  nes.buttonDown(1,0);nes.buttonDown(1,4);
  let lastUpdate;
  let firstHalf;
  for(let i=0;i<90;i++){
    const prior=display.updates;
    if(display.needsSource)display.frame(game.frame(),game.status());
    else display.frame();
    if(i>=6){
      // Each picture must survive both scanouts intact, even during motion.
      if(i%2===0){
        assert(!nes.skipPresent);
        firstHalf=nes.picture.slice();
      }else{
        assert(nes.skipPresent);
        assert.deepEqual(nes.picture,firstHalf);
      }
    }
    if(display.updates!==prior){
      if(lastUpdate!==undefined)assert.equal(i-lastUpdate,2);
      lastUpdate=i;
    }
    game.key('KeyX',!!(display.pad&128));
    game.key('ArrowUp',!!(display.pad&8));
    if(Math.floor((i+1)*35/60)>Math.floor(i*35/60))game.tick();
  }
  assert.equal(display.updates,43);
  // Hold the engine still for a complete transfer and an OAM page flip.
  for(let i=0;i<12;i++)display.frame(game.frame(),game.status());
  const {oam,sprites}=display.encoder;
  assert(sprites>0&&sprites<=64);
  assert.deepEqual(Array.from(nes.ppu.spriteMem),Array.from(oam));
  const rowCount=new Uint8Array(24);
  for(let i=0;i<sprites;i++){
    const row=(oam[4*i]-31)/8;
    assert(Number.isInteger(row)&&row>=0&&row<24);
    assert(++rowCount[row]<=8);
  }
  assert(oam.slice(sprites*4).every((v,i)=>v===(i%4===0?255:0)));
  assert(new Set(nes.picture).size>=3);
  const after=game.status();
  assert(after.ammo<before.ammo);
  assert(before.x!==after.x||before.y!==after.y);
  verifyCartridge(nes);
  const cpu=boot();
  startRam(cpu,pack.subarray(2048*(map-1),2048*map),0x240);
  win(cpu);
  verifyCartridge(cpu);
  console.log('E1M'+map,sprites,'sprites, move/fire, native victory and restart, PRG/CHR unchanged');
}
