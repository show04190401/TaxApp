const { chromium } = require('playwright');
(async()=>{ const b=await chromium.launch(); let fails=0; const ok=(c,m)=>{ console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++; };
 for (const app of ['sozoku','hojin','shohi']) { const ctx=await b.newContext(); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8765/')?r.continue():r.abort());
  await p.goto(`http://127.0.0.1:8765/before/${app}/index.html`); await p.waitForTimeout(1500);
  const before=await p.evaluate(()=>{ const t=Date.now(); DATA.tf.slice(0,5).forEach((q,i)=>{ store.answered[q.id]={r:i%2?'ok':'ng',at:t-i*DAY,box:1,due:t+DAY}; store.notes[q.id]={memo:'m'+i,at:t-i}; });
    store.mistakes[DATA.tf[0].id]={n:2,last:t,resolved:false}; const pid=Object.keys(PT)[0]; store.rounds[pid]=[t-3*DAY,t-DAY]; C().xp.dx={'2026-12-01':120}; persist();
    return JSON.stringify({a:store.answered,n:store.notes,m:store.mistakes,r:store.rounds,x:store.course.xp}); });
  await p.goto(`http://127.0.0.1:8765/after/${app}/index.html`); await p.waitForTimeout(2000);
  const after=await p.evaluate(async()=>{ const all=await bkAll(); return {same:JSON.stringify({a:store.answered,n:store.notes,m:store.mistakes,r:store.rounds,x:store.course.xp}), fmt:store.fmt, bk:all.some(r=>r.kind==='fmt'), bkData:(all.find(r=>r.kind==='fmt')||{}).data||''}; });
  ok(after.same===before, app+' records unchanged after upgrade');
  ok(after.fmt===3&&after.bk&&!/"del"/.test(after.bkData)&&/"answered"/.test(after.bkData), app+' pre-migration backup kept in the old format');
  // 新しい版で保存したものを、古い版で開いても読める（戻しても壊れない）
  await p.goto(`http://127.0.0.1:8765/before/${app}/index.html`); await p.waitForTimeout(1500);
  ok(await p.evaluate(b=>JSON.stringify({a:store.answered,n:store.notes,m:store.mistakes,r:store.rounds,x:store.course.xp})===b&&!LOAD_RESCUE,before), app+' old version still reads new data');
  ok(errs.length===0, app+' no errors '+errs.join('|')); await ctx.close(); }
 // FP2級
 { const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8767/')?r.continue():r.abort());
   await p.goto('http://127.0.0.1:8767/fp2/index.html'); await p.waitForTimeout(2000);
   const t=await p.evaluate(()=>document.body.innerText.slice(0,80).replace(/\n/g,' ')); ok(errs.length===0&&t.length>10, 'fp2 starts: '+t+' '+errs.join('|')); }
 console.log(fails?'FAILED '+fails:'ALL PASS'); await b.close(); })();
