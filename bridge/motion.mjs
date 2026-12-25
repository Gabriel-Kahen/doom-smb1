// Pixel and transfer regression check. All game data stays in memory.
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const html=readFileSync(new URL('build/play.html',import.meta.url),'utf8');
const [emu,engineCode,terminal,app]=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
for(const code of [emu,engineCode,terminal,app.split('const $=')[0]])runInThisContext(code);
const cart=cartridge(readFileSync(process.argv[2]));
const wad=readFileSync(process.argv[3]);

// SHA-256 of 181 consecutive frame digests from v0.3.0, including the HUD
// and blanking margins. Each reference frame was held until fully displayed.
const baseline={
  enhanced:'afa3b5c4fed30114d38a86c726a49dd374a0440e502d4ba965f3483c69f86416',
  standard:'b1dcc62711f8575782b09d077451dc36185b9d42c304fa550a89c94701f60e9f'
};
for(const [mode,expected] of Object.entries(baseline)){
  const nes=new jsnes.NES({emulateSound:false,onFrame(buffer){nes.picture=buffer;}});
  nes.loadROM(cart);
  for(let i=0;i<96;i++)nes.frame();
  const display=new Terminal(nes,cart,null,program,mode==='enhanced');
  const game=await DoomEngine.create(wasm,wad,1,3);
  for(let i=0;i<16;i++)game.tick();
  const hash=()=>createHash('sha256').update(new Uint32Array(nes.picture)).digest();
  const still=game.frame(),status=game.status();
  for(let i=0;i<16;i++)display.frame(still,status);

  if(mode==='enhanced'){
    // Freeze the input to isolate the receiver clock from host matching time.
    const encoder=display.encoder, encode=encoder.encode;
    encoder.encode=()=>encoder.packet;
    const paused=hash(),count=display.updates;
    for(let i=1;i<=2400;i++){
      display.frame(still,status);
      assert.equal(display.updates-count,Math.floor(i/2),'Transfer timing at frame '+i);
      assert.deepEqual(hash(),paused,'Unstable picture at frame '+i);
    }
    encoder.encode=encode;
    console.log('2,400 stable NES frames and 1,200 complete transfers');
  }

  const sequence=createHash('sha256');
  for(let j=0;j<=180;j++){
    if(j<180){
      game.key('ArrowUp',j<32);
      game.key('KeyX',j>20&&j<100);
      game.key('ArrowRight',j>=30);
      game.key('KeyM',j===105||j===115);
      game.key('Escape',j===130||j===160);
      game.tick();
    }
    // Sending the next frame displays the previous one. Drain once at the end.
    display.frame(game.frame(),game.status());
    const first=hash();
    display.frame();
    assert.deepEqual(hash(),first,'Tearing at tick '+j);
    sequence.update(first);
  }
  assert.equal(sequence.digest('hex'),expected,mode+' pictures changed');
  console.log(mode,'181 pictures match v0.3.0');
}
