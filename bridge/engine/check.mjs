// Run with a local shareware 1.9 IWAD. Does not extract or write any game data.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import "./engine.js";

const wasm = readFileSync(new URL("engine.wasm", import.meta.url));
const wad = readFileSync(process.argv[2]);
assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(wasm))
  .map(i=>i.module+"."+i.name).sort(), ["host.exit","host.print"]);
await assert.rejects(DoomEngine.create(wasm, new Uint8Array(48)), /v1.9/);
for (let map=1; map<=9; map++) {
  const engine = await DoomEngine.create(wasm,wad,map,3);
  const before=engine.status();
  assert.equal(before.map,map);
  assert.equal(before.skill,3);
  assert.equal(before.state,0);
  assert.equal(before.health,100);
  const frame=engine.frame().slice();
  assert.equal(frame.length,320*200*4);
  assert.equal(frame[3],255);
  assert(new Set(frame).size>12);
  const hold = (keys,tics) => {
    for (const code of keys) engine.key(code,true);
    for (let i=0;i<tics;i++) engine.tick();
    for (const code of keys) engine.key(code,false);
    engine.tick();
  };
  hold(["KeyX"],35);
  assert(engine.status().ammo<before.ammo);
  hold(["KeyW"],35);
  const after=engine.status();
  assert.equal(after.tic-before.tic,72);
  assert(after.x!==before.x || after.y!==before.y);
  assert.notDeepEqual(frame,engine.frame());
  hold(["ArrowLeft"],10);
  assert.notEqual(engine.status().angle,after.angle);
  hold(["KeyM"],1);
  assert.equal(engine.status().automap,1);
  hold(["KeyM"],1);
  assert.equal(engine.status().automap,0);
  hold(["Escape"],1);
  assert.equal(engine.status().menu,1);
  hold(["Escape"],1);
  assert.equal(engine.status().menu,0);
  console.log("E1M"+map,"passed");
}
