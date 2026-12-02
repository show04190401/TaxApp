const { chromium } = require('playwright');
(async()=>{ const b=await chromium.launch(); let f=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)f++;};
 for (const app of ['sozoku','hojin','shohi']) { const p=await b.newPage(); await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8765/')?r.continue():r.abort());
  await p.goto(`http://127.0.0.1:8765/after/${app}/index.html`); await p.waitForTimeout(1300);
  const r=await p.evaluate(()=>{ openMode('dict'); openChapter(1); const c=document.querySelector('.q[data-id^="dict:"]'); c.querySelector('[data-act="check"]').click(); const empty=/（未入力）/.test(c.querySelector('.difftext').textContent);
    localStorage.setItem('riron-ghsync',JSON.stringify({token:'ghp_'+'x'.repeat(30)})); setNav('home'); openMode('settings'); const warn=!!document.querySelector('.ghs .modwarn'); localStorage.removeItem('riron-ghsync');
    setNav('home'); openMode('tf'); openChapter(1); const qs=MOD.listen&&state.order.tf.map(i=>DATA.tf[i]).filter(q=>inScope(q)&&visibleInList(q)).length; return {empty,warn}; });
  ok(r.empty, app+' empty dictation shows （未入力）'); ok(r.warn, app+' old token notice'); await p.close(); }
 console.log(f?'FAILED':'ALL PASS'); await b.close(); })();
