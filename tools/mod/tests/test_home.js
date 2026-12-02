const { chromium } = require('playwright'); const fs=require('fs');
const SEED=fs.readFileSync(process.argv[2]+'/shots.js','utf8').match(/const SEED = ([\s\S]*?\n};)/)[1].replace(/;$/,'');
(async()=>{ const b=await chromium.launch(); let f=0;
 for (const app of ['sozoku','hojin','shohi']) for (const [w,h] of [[390,844],[375,667],[375,647],[360,640],[320,568],[1366,900]]) {
  const ctx=await b.newContext({viewport:{width:w,height:h},isMobile:w<500,hasTouch:w<500,deviceScaleFactor:1}); const p=await ctx.newPage();
  await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8765/')?r.continue():r.abort());
  await p.goto(`http://127.0.0.1:8765/after/${app}/index.html`); await p.waitForTimeout(1000);
  await p.evaluate(([src,k])=>{ localStorage.setItem(k,(0,eval)('('+src+')')(k)); },[SEED,app+'-drill-v1']);
  await p.reload(); await p.waitForTimeout(1500); for(let i=0;i<5;i++){ await p.evaluate(()=>{ const g=document.querySelector('#lbget'); if(g) g.click(); }); await p.waitForTimeout(500); } await p.evaluate(()=>document.querySelectorAll('.lbwrap').forEach(x=>x.remove())); await p.waitForTimeout(300);
  const r=await p.evaluate(()=>({sh:document.documentElement.scrollHeight, ih:innerHeight, cls:document.querySelector('.homewrap').className, weak:!!document.querySelector('.modweak'), bottom:Math.round(document.querySelector('.homewrap').lastElementChild.getBoundingClientRect().bottom)}));
  const ok=r.sh<=r.ih+1 && r.bottom<=r.ih; if(!ok) f++;
  console.log((ok?'PASS ':'FAIL ')+app+` ${w}x${h} scroll=${r.sh}/${r.ih} last-bottom=${r.bottom} ${r.cls} weak=${r.weak}`);
  if(app==='hojin') await p.screenshot({path:`${process.argv[2]}/shots/home-${w}x${h}.png`});
  await ctx.close(); }
 console.log(f?'FAILED '+f:'ALL PASS'); await b.close(); })();
