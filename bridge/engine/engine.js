// SPDX-License-Identifier: GPL-2.0-only
class DoomEngine {
  static async create(wasmBytes, wadBytes, map=1, skill=3) {
    if (!Number.isInteger(map) || map<1 || map>9 || !Number.isInteger(skill) || skill<1 || skill>5)
      throw new RangeError('Expected map 1–9 and skill 1–5.');
    const data = wadBytes instanceof Uint8Array ? wadBytes : new Uint8Array(wadBytes);
    const sha = '1d7d43be501e67d927e415e0b8f3e29c3bf33075e859721816f652a526cac771';
    const hash = data.length===4196020 && new Uint8Array(await crypto.subtle.digest('SHA-256',data));
    if (!hash || hash.some((v,i)=>v!==parseInt(sha.slice(i*2,i*2+2),16)))
      throw new Error('Choose the unmodified Doom shareware v1.9 doom1.wad (4,196,020 bytes).');
    let log='';
    const {instance} = await WebAssembly.instantiate(wasmBytes, {host:{
      print(ptr) {
        const mem = new Uint8Array(instance.exports.memory.buffer);
        const end = mem.indexOf(0,ptr);
        log = (log+new TextDecoder().decode(mem.subarray(ptr,end))).slice(-400);
      },
      exit(n) { throw new Error(n ? 'Engine stopped: '+log : 'Game closed.'); }
    }});
    const e = instance.exports;
    new Uint8Array(e.memory.buffer,e.input(),data.length).set(data);
    e.boot(map,skill);
    return new DoomEngine(e);
  }
  constructor(e) { this.e=e; this.pressed=new Map(); }
  tick() { this.e.tick(); }
  frame() { return new Uint8ClampedArray(this.e.memory.buffer,this.e.frame(),320*200*4); }
  key(code,down) {
    const k = ({
      ArrowUp:173, ArrowDown:175, ArrowRight:174, ArrowLeft:172, KeyW:173, KeyS:175,
      KeyA:44, KeyD:46, KeyX:157, ControlLeft:157, KeyZ:184, Space:32, ShiftLeft:182,
      ShiftRight:182, Enter:13, Escape:27, Backspace:127, Tab:9, KeyM:9, KeyY:121, KeyN:110,
      Equal:61, Minus:45
    })[code] ?? (/^Digit[1-7]$/.test(code) ? code.charCodeAt(5) : null);
    if (!k || this.pressed.has(code)===!!down) return;
    if (down) this.pressed.set(code,k); else this.pressed.delete(code);
    if (down || ![...this.pressed.values()].includes(k)) this.e.key(k,+down);
  }
  status() {
    const [map,health,ammo,x,y,angle,state,weapon,kills,leveltime,armor,menu,skill,tic,automap] =
      new Int32Array(this.e.memory.buffer,this.e.status(),15);
    return {map,health,ammo,x:x/65536,y:y/65536,angle:(angle>>>0)*360/2**32,
            state,weapon,kills,leveltime,armor,menu,skill,tic,automap};
  }
}
globalThis.DoomEngine = DoomEngine;
