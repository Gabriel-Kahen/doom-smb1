// Optional browser checks with Playwright. No screenshots or game files are saved.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

async function standalone(page,file){
  await page.goto(pathToFileURL(resolve(file)).href);
  for(const edition of ['Art','Text']){
    assert.equal((await page.textContent('#edition')).trim(),edition);
    assert(await page.evaluate(()=>new Set(pixels).size>=3));
    await page.keyboard.down('x');
    await page.waitForFunction(()=>nes.cpu.mem[26]===2);
    await page.keyboard.up('x');
    await page.keyboard.down('m');
    await page.waitForFunction(()=>nes.cpu.mem[3]===32);
    await page.keyboard.up('m');
    await page.keyboard.down('z');
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction(()=>nes.cpu.mem[1]>112);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('z');
    assert.equal(await page.evaluate(()=>nes.cpu.mem[2]),0);
    await page.click('#edition');
    console.log(edition,'fire, map and strafe passed');
  }
}

async function touch(browser,file){
  for(const [width,height] of [[390,844],[844,390]]){
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,offline:true});
    await page.goto(pathToFileURL(resolve(file)).href);
    const angle=await page.evaluate(()=>nes.cpu.mem[2]);
    await page.locator('[data-key="7"]').tap();
    await page.waitForFunction(start=>playing&&nes.cpu.mem[2]!==start,angle,{timeout:4000});
    await page.locator('[data-key="3"]').tap();
    await page.keyboard.press('p');
    assert.equal(await page.evaluate(()=>playing),false);
    await page.close();
    console.log(width,height,'touch controls passed');
  }
}

async function rate(page,mode){
  await page.selectOption('#rate',mode);
  await page.keyboard.down('ArrowRight');
  const sample=await page.evaluate(async()=>{
    const canvas=$('video').getContext('2d'),put=canvas.putImageData;
    const encoder=term.encoder,encode=encoder.encode;
    let uploads=0;
    const times=[],ticks=new Set();
    canvas.putImageData=function(...args){uploads++;return put.apply(this,args);};
    encoder.encode=function(frame,status){
      ticks.add(status.tic);
      const start=performance.now();
      const result=encode.call(this,frame,status);
      times.push(performance.now()-start);
      return result;
    };
    const start=performance.now(),n=term.updates,t=engine.status().tic;
    await new Promise(r=>setTimeout(r,5000));
    const dt=(performance.now()-start)/1000;
    canvas.putImageData=put;
    encoder.encode=encode;
    return {fps:(term.updates-n)/dt,canvas:uploads/dt,tics:(engine.status().tic-t)/dt,
      unique:ticks.size,frames:times.length,ms:times.sort((a,b)=>a-b)[times.length>>1]};
  });
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('p');
  console.log(mode,sample);
  assert.equal(sample.unique,sample.frames);
  assert(sample.frames>0);
  if(process.env.CHECK_SPEED==='1'){
    const threshold=mode==='ntsc'?28:33;
    assert(sample.fps>threshold&&sample.canvas>threshold&&sample.tics>33);
  }
}

async function episode(page,cart,wad,launcher='bridge/build/play.pyz'){
  const child=spawn('python3',[launcher,'--no-browser','--cart',cart,'--wad',wad],
    {stdio:['ignore','pipe','inherit']});
  const lines=createInterface({input:child.stdout});
  try{
    const [url]=await Promise.race([once(lines,'line'),once(child,'exit').then(()=>{
      throw Error('Launcher exited before serving the player');
    })]);
    await page.goto(url);
    const wait=async()=>{
      await page.waitForFunction(()=>ready||$('error').textContent);
      assert.equal(await page.textContent('#error'),'');
    };
    await wait();
    for(const mode of ['ntsc','sync'])await rate(page,mode);
    await page.click('#reset');
    await wait();
    const state=()=>page.evaluate(()=>engine.status());
    const picture=()=>page.evaluate(()=>$('video').toDataURL());
    const initial=await state(),enhanced=await picture();
    await page.selectOption('#color','standard');
    assert.deepEqual(await state(),initial);
    assert.notEqual(await picture(),enhanced);
    await page.selectOption('#color','enhanced');
    assert.deepEqual(await state(),initial);
    assert.equal(await picture(),enhanced);
    await page.click('#compare');
    assert(await page.isVisible('#source')&&await page.isVisible('#video'));
    await page.click('#output');
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('x');
    await page.waitForFunction(s=>engine.status().ammo<s.ammo&&engine.status().y!==s.y,initial);
    await page.keyboard.up('ArrowUp');
    await page.keyboard.up('x');
    await page.keyboard.press('p');
    await page.click('#direct');
    assert(await page.isVisible('#source')&&await page.isHidden('#video'));
    for(const mode of ['native','quad']){
      await page.selectOption('#mode',mode);
      await wait();
      assert(await page.isHidden('#color')&&await page.isHidden('#rate'));
      assert.equal(await page.evaluate(()=>activeMode),mode);
      assert(await page.isVisible('#video'));
    }
    console.log('Episode 1 palette, controls and mode checks passed');
  }finally{
    lines.close();
    child.kill();
  }
}

(async()=>{
  const [file,wad,launcher]=process.argv.slice(2);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    const page=await browser.newPage({viewport:{width:1300,height:930}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(10000);
    if(wad)await episode(page,file,wad,launcher);
    else{
      await standalone(page,file||'play.html');
      await touch(browser,file||'play.html');
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
