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

// The matcher evaluates the colors the console actually produces. The
// host sends hardware indices only, including each sprite's flip flags.
class CartEncoder {
  constructor(nes,cart,enhanced) {
    this.packet=new Uint8Array(1104);
    const m=this.m=new WebAssembly.Instance(new WebAssembly.Module(matcher)).exports;
    const view=(p,n)=>new Uint8Array(m.memory.buffer,p,n);
    view(m.graphics(),8192).set(cart.subarray(-8192));
    const profile={
      0x0f:0x040405,0x00:0x4c4a48,0x10:0xcfc6bc,0x2d:0x79746b,
      0x07:0x2b2622,0x0c:0x151619,0x17:0x6d513c,0x27:0xd4914b,
      0x06:0x520e07,0x16:0xb42212,0x26:0xf34b22,0x01:0x121367,
      0x09:0x1b4c15,0x1a:0x57a62b,0x20:0xfafafa
    };
    if(enhanced) for(const [index,c] of Object.entries(profile))
      nes.ppu.palTable.curTable[index]=(c>>16)|(c&65280)|((c&255)<<16);
    const palette=new Uint32Array(m.memory.buffer,m.swatches(),32);
    palette.set(Array.from(enhanced?swatches:standard,x=>nes.ppu.palTable.getEntry(x)));
    m.init(+enhanced);
    this.frame=view(m.source(),320*200*4);
    this.ids=view(m.tiles(),768);
    this.attributes=view(m.attributes(),48);
    this.oam=view(m.sprites(),256);
  }

  encode(frame,status) {
    this.frame.set(frame);
    this.sprites=this.m.render(status?.state===0&&!status.menu?168:200);
    const out=this.packet;
    for(let b=0;b<2;b++){
      const pos=b*552;
      out.set(this.ids.subarray(384*b,384*b+384),pos);
      out.set(this.attributes.subarray(24*b,24*b+24),pos+384);
      out.set(this.oam.subarray(128*b,128*b+128),pos+424);
    }
    const n=v=>v<0?"INF":String(v).padStart(3,"0");
    const hud=("  HP "+n(status.health)+"   AMMO "+n(status.ammo)+"   ARM "+n(status.armor)).padEnd(32);
    for(let i=0;i<32;i++)out[(i>>4)*552+408+(i&15)]=hud[i]===" "?36:parseInt(hud[i],36);
    return out;
  }
}

class QuadEncoder {
  constructor() {
    this.packet=new Uint8Array(848);
    this.rgb=new Uint8Array(64*48*3);
    this.block=new Uint8Array(4);
    this.best=new Uint8Array(4);
  }
  encode(frame,status) {
    // Area filter the 320x200 source to 64x48 samples before color fitting.
    const rows=200;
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
      for(let i=0;i<4;i++) out[dst+(i>>1)*32+(i&1)]=this.best[i];
    }
    return out;
  }
}

function makeConsole(canvas) {
  const ctx=canvas.getContext('2d',{alpha:false});
  const image=ctx.createImageData(256,240), pixels=new Uint32Array(image.data.buffer);
  const nes=new jsnes.NES({emulateSound:false,onFrame(buffer){
    if(nes.skipPresent)return;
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
  constructor(nes, cart, displayROM, code, enhanced=true) {
    this.nes=nes;
    this.cartMode=!!cart;
    this.encoder=cart?new CartEncoder(nes,cart,enhanced):new QuadEncoder();
    this.clock=0;
    this.updates=0;
    this.pad=0;
    if(cart) {
      const image=code.slice();
      if(!enhanced) image.set(standard,palOffset);
      startRam(nes,image);
    } else nes.loadROM(displayROM);
    nes.ppu.clipToTvSize=false;
    const mapper=nes.mmap, read1=mapper.joy1Read.bind(mapper);
    mapper.joy1Read=()=>{
      const value=read1();
      this.pad=((this.pad<<1)|(value&1))&255;
      return value;
    };
    // Cartridge mode sends bits 7/6/3, then 5/2, 4/1 and finally bit 0.
    // The quad receiver still samples a single bit on each read.
    const shift=cart?2:3, reads=1<<shift;
    const lines=new Uint8Array(256*reads);
    for(let b=0;b<256;b++){
      if(cart){
        lines[b*4]=(b>>3)&0x19;
        lines[b*4+1]=(b>>2)&0x09;
        lines[b*4+2]=(b>>1)&0x09;
        lines[b*4+3]=b&1;
      }else{
        for(let i=0;i<8;i++)lines[b*8+i]=(b>>(7-i))&1;
      }
    }
    const packet=this.encoder.packet;
    mapper.joy2Read=()=>{
      if(this.clock===0)this.encoder.encode(this.source,this.status);
      const pos=this.clock++, value=packet[pos>>shift];
      if(this.clock===packet.length*reads){this.clock=0;this.updates++;}
      return lines[value*reads+(pos&(reads-1))];
    };
  }
  get needsSource(){return !this.cartMode||this.clock===0;}
  frame(source,status) {
    this.status=status;
    this.source=source;
    // The second half of a transfer scans out the same picture as the first.
    // Always run the PPU. Only the redundant canvas upload can be skipped.
    this.nes.skipPresent=!this.needsSource;
    this.nes.frame();
  }
}
