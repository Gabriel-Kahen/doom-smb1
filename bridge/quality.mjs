// Compare emitted NES frames with the same paused game scenes on any player build.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInThisContext} from 'node:vm';
const html=readFileSync(process.argv[4] || new URL('build/play.html',import.meta.url),'utf8');
const [emu,engineCode,terminal,app]=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
for(const code of [emu,engineCode,terminal,app.split('const $=')[0]]) runInThisContext(code);
const cart=cartridge(readFileSync(process.argv[2]));
const wad=readFileSync(process.argv[3]);
const nes=new jsnes.NES({emulateSound:false,onFrame(buffer){nes.picture=buffer;}});
nes.loadROM(cart);
for(let i=0;i<96;i++)nes.frame();
const display=new Terminal(nes,cart,null,program,process.argv[5]!=='standard');

// Bilinear resize of the unmodified 320x168 viewport, excluding both HUDs.
function squaredError(source,picture) {
  let sum=0;
  for(let y=0;y<192;y++)for(let x=0;x<256;x++) {
    const u=(x+.5)*320/256-.5,v=Math.max(0,Math.min(167,(y+.5)*168/192-.5));
    const i=Math.floor(u),j=Math.floor(v),dx=u-i,dy=v-j;
    const pixel=picture[(y+32)*256+x];
    for(let c=0;c<3;c++){
      const a=4*(j*320+i)+c,b=a+1280;
      const value=(source[a]*(1-dx)+source[a+4]*dx)*(1-dy)
                 +(source[b]*(1-dx)+source[b+4]*dx)*dy;
      sum+=(value-((pixel>>(8*c))&255))**2;
    }
  }
  return sum;
}
// Compare this digest between builds to detect any changed output pixel.
const pictures=createHash('sha256');
let error=0,samples=0;
const times=[];
for(let map=1;map<=9;map++){
  const game=await DoomEngine.create(wasm,wad,map,3);
  for(let k=0;k<5;k++){
    game.key('ArrowUp',k===1||k===3);
    game.key('KeyX',k===2||k===3);
    game.key('ArrowRight',k===4);
    for(let i=0;i<(k?34:16);i++)game.tick();
    const frame=game.frame(),status=game.status();
    for(let i=0;i<16;i++)display.frame(frame,status);
    pictures.update(new Uint32Array(nes.picture));
    error+=squaredError(frame,nes.picture);
    samples++;
    for(let i=0;i<3;i++){
      const start=performance.now();
      display.encoder.encode(frame,status);
      times.push(performance.now()-start);
    }
  }
}
times.sort((a,b)=>a-b);
console.log({samples,frameHash:pictures.digest("hex"),rmse:Math.sqrt(error/(samples*256*192*3)),medianMs:times[times.length>>1],
  transfers:display.updates,videoFrames:samples*16});
