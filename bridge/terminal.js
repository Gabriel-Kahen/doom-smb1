// The host supplies input samples. Only the emulated 6502 writes the NES display.
const colors = [
  [0x000000,0xe7d5c4,0x525252,0x787878],
  [0x000000,0x401800,0xb15400,0xf7b400],
  [0x000000,0x5f0000,0xbc1900,0xff6d47],
  [0x000000,0x0000b4,0x0040ff,0x3cabff]
].map(p=>p.map(v=>[v>>16,v>>8&255,v&255]));

function cartridge(data) {
  if (!data || data.length!==40976 || data[0]!==78 || data[1]!==69 || data[2]!==83 ||
      data[3]!==26 || data[4]!==2 || data[5]!==1 || (data[6]&253)!==1 || (data[7]&240))
    throw Error("Choose a vertical-mirroring 32K / 8K NROM .nes cartridge.");
  return data;
}

// Use the existing background pattern table. Model each tile by the
// mean luminance of its 16 two-by-two patches, in all four palettes.
function patterns(cart) {
  if(!cart) return null;
  const banks=[];
  for(const palette of colors) {
    const bank=new Float32Array(256*16);
    for(let i=36;i<256;i++) {
      const base=cart.length-4096+16*i;
      for(let y=0;y<8;y++) for(let x=0;x<8;x++) {
        const v=((cart[base+y]>>(7-x))&1)+2*((cart[base+y+8]>>(7-x))&1);
        const [r,g,b]=palette[v];
        bank[i*16+(y>>1)*4+(x>>1)]+=(r*2+g*3+b)/24;
      }
    }
    bank.penalty=new Float32Array(256);
    for(let t=36;t<256;t++){
      for(let i=0;i<16;i++){
        const j=t*16+i;
        if(i%4)bank.penalty[t]+=(bank[j]-bank[j-1])**2;
        if(i>=4)bank.penalty[t]+=(bank[j]-bank[j-4])**2;
      }
    }
    banks.push(bank);
  }
  return banks;
}

function fit(bank,frame,x,y,target,rows) {
  for(let i=0;i<16;i++) {
    const sx=x*10+(i%4)*2.5, sy=(y*4+(i>>2))*rows/96;
    let lum=0;
    for(let v=0;v<2;v++) for(let u=0;u<2;u++) {
      const p=4*((Math.floor(sy)+v)*320+Math.floor(sx)+u);
      lum+=frame[p]*2+frame[p+1]*3+frame[p+2];
    }
    target[i]=Math.max(0,lum/15-18);
  }
  let err=Infinity,index=36;
  for(let t=36;t<256;t++){
    let e=bank.penalty[t]*0.18,bias=0;
    for(let i=0;i<16;i++){
      const d=bank[t*16+i]-target[i];
      bias+=d;
      e+=d*d;
    }
    e+=bias*bias/60;
    if(e<err) {err=e; index=t;}
  }
  return index;
}

class Encoder {
  constructor(cart) {
    this.banks=patterns(cart);
    this.target=new Float32Array(16);
    this.packet=new Uint8Array(848);
    this.rgb=new Uint8Array(64*48*3);
    this.block=new Uint8Array(4);
    this.best=new Uint8Array(4);
  }
  encode(frame,status) {
    // Area filter the 320x200 source to 64x48 samples before color fitting.
    const rows=this.banks&&status?.state===0&&!status.menu?168:200;
    const rgb=this.rgb, out=this.packet;
    for(let y=0,d=0;y<48;y++) {
      const y0=Math.floor(y*rows/48), y1=Math.floor((y+1)*rows/48);
      for(let x=0;x<64;x++) {
        let r=0,g=0,b=0;
        for(let j=y0;j<y1;j++) {
          let i=(j*320+x*5)*4;
          for(let k=0;k<5;k++,i+=4) {r+=frame[i];g+=frame[i+1];b+=frame[i+2];}
        }
        const factor=1.23/((y1-y0)*5);
        rgb[d++]=Math.min(255,r*factor);
        rgb[d++]=Math.min(255,g*factor);
        rgb[d++]=Math.min(255,b*factor);
      }
    }
    out.fill(0);
    // A small local contrast boost preserves edges lost to downsampling.
    const blurred=rgb.slice();
    for(let i=0;i<rgb.length;i++){
      const lo=(blurred[i-3]??rgb[i])+(blurred[i+3]??rgb[i])+(blurred[i-192]??rgb[i])+(blurred[i+192]??rgb[i]);
      rgb[i]=Math.max(0,Math.min(255,1.1*rgb[i]+0.88*(rgb[i]-lo/4)));
    }
    for(let by=0;by<12;by++) for(let bx=0;bx<16;bx++) {
      let bestLoss=Infinity, bestPal=0;
      for(let pal=0;pal<4;pal++) {
        let loss=0;
        this.block.fill(0);
        for(let y=0;y<4;y++) for(let x=0;x<4;x++) {
          const i=((by*4+y)*64+bx*4+x)*3;
          let min=Infinity, index=0;
          for(let c=0;c<4;c++) {
            const col=colors[pal][c];
            const err=2*(rgb[i]-col[0])**2+3*(rgb[i+1]-col[1])**2+(rgb[i+2]-col[2])**2;
            if(err<min) {min=err;index=c;}
          }
          loss+=min;
          this.block[(y>>1)*2+(x>>1)]|=index<<((y&1)*4+(x&1)*2);
        }
        if(pal!==0) loss=loss*1.25+34000; if(pal===3) loss*=0.82;
        if(loss<bestLoss) {bestLoss=loss;bestPal=pal;this.best.set(this.block);}
      }
      const attr=(by>>1)*8+(bx>>1);
      out[Math.floor(attr/12)*212+192+attr%12]|=bestPal<<((by&1)*4+(bx&1)*2);
      const dst=Math.floor(by/3)*212+by%3*64+bx*2;
      for(let i=0;i<4;i++) out[dst+(i>>1)*32+(i&1)]=this.banks?
        fit(this.banks[bestPal],frame,bx*2+(i&1),by*2+(i>>1),this.target,rows):this.best[i];
    }
    if(status){
      const n=v=>v<0?"INF":String(v).padStart(3,"0");
      const text=("  HP "+n(status.health)+"   AMMO "+n(status.ammo)+"   ARM "+n(status.armor)).padEnd(32);
      for(let i=0;i<32;i++) out[(i>>3)*212+204+(i&7)]=parseInt(text[i],36)>=0?parseInt(text[i],36):36;
    }
    return out;
  }
}

function makeConsole(canvas) {
  const ctx=canvas.getContext('2d',{alpha:false});
  const image=ctx.createImageData(256,240), pixels=new Uint32Array(image.data.buffer);
  const nes=new jsnes.NES({emulateSound:false,onFrame(buffer){
    for(let i=0;i<pixels.length;i++) pixels[i]=buffer[i]|0xff000000;
    ctx.putImageData(image,0,0);
  }});
  return nes;
}

// Emulator-debug handoff. Preserve the loaded cartridge, its mapper and both
// graphics banks. No program ROM changes and no attempt at a TAS startup.
function startRam(nes, image, entry=0x200) {
  if(image.length!==2048) throw Error('Invalid RAM image');
  nes.mmap.regWrite(0x2000,0);
  nes.mmap.regWrite(0x2001,0);
  nes.cpu.mem.set(image);
  nes.cpu.REG_PC=entry;
  nes.cpu.REG_SP=0xff;
  nes.cpu.needNmi=nes.cpu.prevNeedNmi=nes.cpu.forcedNmi=false;
  nes.cpu.resetPending=false;
}

class Terminal {
  constructor(nes, cart, displayROM, code) {
    this.nes=nes;
    this.encoder=new Encoder(cart);
    this.bit=0;
    this.updates=0;
    this.pad=0;
    if(cart) startRam(nes,code);
    else nes.loadROM(displayROM);
    nes.ppu.clipToTvSize=false;
    const mapper=nes.mmap, read1=mapper.joy1Read.bind(mapper);
    mapper.joy1Read=()=>{
      const value=read1();
      this.pad=((this.pad<<1)|(value&1))&255;
      return value;
    };
    mapper.joy2Read=()=>{
      if(this.bit===0) this.encoder.encode(this.source,this.status);
      const pos=this.bit++, value=this.encoder.packet[pos>>3]>>(7-(pos&7));
      if(this.bit===848*8) {this.bit=0;this.updates++;}
      return value&1;
    };
  }
  frame(source,status) {this.status=status;this.source=source;this.nes.frame();}
}
