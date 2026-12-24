const $=id=>document.getElementById(id);
const maps=['Hangar','Nuclear Plant','Toxin Refinery','Command Control','Phobos Lab',
  'Central Processing','Computer Station','Phobos Anomaly','Military Base'];
maps.forEach((name,i)=>$('map').add(new Option('E1M'+(i+1)+' · '+name,i+1)));
const files={}, held=new Set(), taps=new Uint8Array(8);
const padKeys=['KeyX','KeyZ','KeyM','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
const src=$('source').getContext('2d',{alpha:false});
let engine,nes,term,running=false,ready=false,activeMode,selectedMap,version=0;
let previous=0, gameTime=0, videoTime=0, metricTime=0, lastCount=0;
function play(value) {
  running=value&&ready;
  previous=performance.now();
  if(activeMode&&nes){metricTime=previous;lastCount=term?term.updates:nes.fpsFrameCount;}
  $('state').textContent=running?'Playing':'Paused';
  $('pause').textContent=running?'Pause':'Play';
  if(!running) {
    held.clear();taps.fill(0);
    if(engine) for(const k of [...engine.pressed.keys()]) engine.key(k,false);
    if(nes) for(let i=0;i<8;i++) nes.buttonUp(1,i);
  }
}
function selectView(direct,compare=false) {
  $('monitor').classList.toggle('compare',compare);
  $('compare').classList.toggle('active',compare);
  $('source').hidden=!direct&&!compare;
  $('video').hidden=direct;
  $('output').classList.toggle('active',!direct&&!compare);
  $('direct').classList.toggle('active',direct);
  $('desc').textContent=compare?'NES output on the left, Doom engine on the right. The NES picture trails by a few video frames.':direct?
    'Original 320 × 200 engine view. Your computer runs Doom using the local WAD. Switch back to see the same live game on the NES.':
    activeMode==='native'?
    'The NES runs a simplified 16 × 16 map in 2 KiB of RAM. Clear three sentries and reach E. Hold M to locate yourself (P) and sentries (X).':
    activeMode==='cart'?
    'Your computer runs Doom. The NES draws with SMB1 background tiles and sprites. Enhanced colors use a custom emulator palette.':
    'Your computer runs Doom. The NES displays the incoming picture using custom four-color tiles at 64 × 48 effective resolution.';
}
function refresh(){
  const s=engine?.status(), mem=nes.cpu.mem;
  const map=s?.map||selectedMap;
  $('episode').textContent='E1M'+map;
  $('name').textContent=maps[map-1]||'Episode 1';
  $('hp').textContent=s?s.health:mem[25];
  $('ammo').textContent=s?(s.ammo<0?'–':s.ammo):'∞';
  $('last').textContent=s?'Armor':'Foes';
  $('armor').textContent=s?s.armor:mem[26];
  if(engine&&!$('source').hidden) src.putImageData(new ImageData(engine.frame().slice(),320,200),0,0);
}
function step(){
  for(let i=0;i<8;i++){
    if(held.has(padKeys[i])||taps[i]) nes.buttonDown(1,i);
    else nes.buttonUp(1,i);
    if(taps[i]) taps[i]--;
  }
  if(term){
    // Only convert the indexed framebuffer when a transfer is about to start.
    if(term.needsSource)term.frame(engine.frame(),engine.status());
    else term.frame();
    for(let i=0;i<8;i++) engine.key(padKeys[i],!!(term.pad&(128>>i)));
  }else nes.frame();
}
function fail(error){
  play(false);ready=false;
  $('state').textContent='Check files';
  $('error').textContent=error.message||String(error);
  $('pause').disabled=true;
}
async function load(showBoot=false) {
  const token=++version;
  play(false);ready=false;
  $('error').textContent='';
  $('pause').disabled=true;
  activeMode=$('mode').value;selectedMap=+$('map').value;
  const native=activeMode==='native';
  $('color').hidden=$('rate').hidden=activeMode!=='cart';
  $('compare').disabled=$('direct').disabled=$('skill').disabled=$('extra').hidden=native;
  try {
    const cart=activeMode!=='quad'?cartridge(files.cart):null;
    if(native&&files.pack?.length!==9*2048) throw Error('Select the native.bin map pack.');
    if(!native&&!files.wad) throw Error('Choose your local doom1.wad.');
    $('state').textContent='Loading';
    engine=null;term=null;nes=makeConsole($('video'));
    $('intro').hidden=true;
    selectView(false);
    if(cart){
      nes.loadROM(cart);
      for(let i=0;i<96;i++) nes.frame();
      $('state').textContent='Cartridge boot';
      if(showBoot) await new Promise(r=>setTimeout(r,1100));
      if(token!==version) return;
    }
    if(native) {
      startRam(nes,files.pack.slice((selectedMap-1)*2048,selectedMap*2048),0x240);
      nes.ppu.clipToTvSize=false;
    } else {
      const e=await DoomEngine.create(wasm,files.wad,selectedMap,+$('skill').value);
      if(token!==version)return;
      engine=e;
      for(let i=0;i<16;i++) engine.tick();
      term=new Terminal(nes,cart,displayROM,program,$('color').value==='enhanced');
    }
    for(let i=0;i<16;i++) step();
    gameTime=videoTime=0;
    lastCount=term?term.updates:nes.fpsFrameCount;
    metricTime=performance.now();
    $('metric').textContent=native?'6502 · RAM only':'NES · 256 × 240';
    $('files').open=false;
    $('pause').disabled=false;
    ready=true;play(false);refresh();
    $('state').textContent='Ready · press a key';
  } catch(error) { if(token===version) fail(error); }
}
function loop(now) {
  requestAnimationFrame(loop);
  if(!running) return;
  const dt=Math.max(0,Math.min(100,now-previous));
  previous=now;
  const hz=activeMode==='cart'&&$('rate').value==='sync'?70:60.0988;
  videoTime+=dt;
  try{
    while(videoTime>=1000/hz) {
      if(engine){
        gameTime+=35/hz;
        if(gameTime>=1){engine.tick();gameTime-=1;}
      }
      step();videoTime-=1000/hz;
    }
    refresh();
    if(now-metricTime>=1000){
      const n=term?term.updates:nes.fpsFrameCount;
      $('metric').textContent=(term?'NES transfers · ':'NES video · ')+((n-lastCount)*1000/(now-metricTime)).toFixed(1)+'/s';
      metricTime=now;lastCount=n;
    }
  } catch(error){fail(error);}
}
function accept(id,bytes,name){
  files[id]=bytes;
  $(id+'Name').textContent=name;
}
for(const id of ['wad','cart','pack']) $(id).onchange=async()=>{
  const file=$(id).files[0];if(!file) return;
  accept(id,new Uint8Array(await file.arrayBuffer()),file.name);
  if(files.wad||files.pack&&files.cart){
    $('mode').value=files.cart?(files.wad?'cart':'native'):'quad';
    load(id==='cart');
  }
};
$('reset').onclick=()=>load(true);
$('mode').onchange=()=>load();
$('rate').onchange=()=>{
  if(term){metricTime=performance.now();lastCount=term.updates;}
};
$('color').onchange=()=>{
  if(!ready||activeMode!=='cart')return;
  // Reboot only the display. The host game keeps its exact position and time.
  try{
    nes=makeConsole($('video'));
    nes.loadROM(files.cart);
    for(let i=0;i<96;i++)nes.frame();
    term=new Terminal(nes,files.cart,displayROM,program,$('color').value==='enhanced');
    for(let i=0;i<16;i++)term.frame(engine.frame(),engine.status());
    previous=metricTime=performance.now();
    lastCount=term.updates;
  }catch(error){fail(error);}
};
$('map').onchange=()=>load();
$('skill').onchange=()=>load();
$('pause').onclick=()=>play(!running);
$('output').onclick=()=>{if(ready){selectView(false);refresh();}};
$('direct').onclick=()=>{if(ready&&engine){selectView(true);refresh();}};
$('monitor').onclick=()=>{if(ready)play(!running);};
$('compare').onclick=()=>{if(ready&&engine){selectView(false,true);refresh();}};
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('monitor').requestFullscreen();
const codes=/^(Arrow(Up|Down|Left|Right)|Enter|Key[WASDXZPMYN]|Digit[1-7]|Space|ShiftLeft|ShiftRight|Escape|Tab|Backspace|Minus|Equal|ControlLeft)$/;
function key(e,down){
  if(!ready||e.metaKey||e.altKey||!codes.test(e.code))return;
  if(e.target.tagName==='SELECT'&&['ArrowUp','ArrowDown'].includes(e.code))return;
  e.preventDefault();
  if(e.repeat)return;
  if(e.code==='KeyP'){if(down)play(!running);return;}
  if(down&&!running)play(true);
  if(down)held.add(e.code);else held.delete(e.code);
  const index=padKeys.indexOf(e.code);
  if(index>=0){if(down)taps[index]=engine?3:8;}
  else if(engine)engine.key(e.code,down);
}
window.addEventListener('keydown',e=>key(e,true));
window.addEventListener('keyup',e=>key(e,false));
window.addEventListener('blur',()=>{if(running)play(false);});
document.querySelectorAll('select,button').forEach(el=>el.addEventListener('change',()=>el.blur()));
requestAnimationFrame(loop);
async function local(){
  if(location.hostname!=='127.0.0.1'||!location.search.includes('local')) return;
  for(const [id,name] of [['wad','doom1.wad'],['cart','SMB1 cartridge'],['pack','native.bin']]){
    const response=await fetch('./'+id,{cache:'no-store'});
    if(!response.ok) throw Error('Local file unavailable. Relaunch the player.');
    accept(id,new Uint8Array(await response.arrayBuffer()),name);
  }
  await load(true);
}
local().catch(fail);
