// claude.ai 版（アカウントの記録で同期）の流れ：消した付箋が、起動時の合わせ・保存前の合わせで戻らないか
const { chromium } = require('playwright');
(async()=>{ const b=await chromium.launch(); let fails=0; const ok=(c,m)=>{ console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++; };
 for (const app of ['sozoku','hojin','shohi']) {
  const ctx=await b.newContext();
  await ctx.addInitScript(()=>{ window.__remote=null; window.__saved=null;
    const db={doc:()=>({get:async()=>({exists:!!window.__remote,data:()=>window.__remote}),set:async d=>{ window.__saved=JSON.parse(JSON.stringify(d)); window.__remote=window.__saved; }})};
    window.claude={use:async k=>k==='db'?db:{id:async()=>'u1'}}; });
  const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8765/')?r.continue():r.abort());
  await p.goto(`http://127.0.0.1:8765/after/${app}/index.html`); await p.waitForTimeout(1500);
  const id=await p.evaluate(async()=>{ const id=DATA.tf[0].id, t0=Date.now()-5*DAY; store.notes[id]={memo:'',at:t0}; persist(); await new Promise(r=>setTimeout(r,1200));
    // 別の端末：同じ付箋を持ったまま（アカウントには残っている）
    window.__keep=JSON.parse(JSON.stringify(window.__remote));
    delete store.notes[id]; persist(); await new Promise(r=>setTimeout(r,1500));
    return id; });
  const r1=await p.evaluate(id=>({gone:!store.notes[id], savedDel:!!(window.__saved&&window.__saved.del&&window.__saved.del.t.notes&&window.__saved.del.t.notes[id]), savedNoNote:!(window.__saved&&window.__saved.notes[id])}),id);
  ok(r1.gone&&r1.savedDel&&r1.savedNoNote, app+' deletion saved to account with mark');
  // 別の端末が古い記録（付箋あり・削除の印なし）を書き戻した → 開き直しても戻らない
  await p.evaluate(()=>{ window.__stale=window.__keep; });
  await ctx.addInitScript(()=>{});
  const stale=await p.evaluate(()=>JSON.stringify(window.__keep));
  await p.goto(`http://127.0.0.1:8765/after/${app}/index.html`); await p.evaluate(s=>{ window.__remote=JSON.parse(s); },stale);
  await p.reload(); await p.evaluate(s=>{ window.__remote=JSON.parse(s); },stale);
  await p.waitForTimeout(2500);
  const r2=await p.evaluate(async id=>{ persist(); await new Promise(r=>setTimeout(r,1500)); return {local:!store.notes[id]}; },id);
  ok(r2.local, app+' stale account data does not resurrect note');
  ok(errs.length===0, app+' no errors '+errs.join('|'));
  await ctx.close(); }
 console.log(fails?'FAILED '+fails:'ALL PASS'); await b.close(); })();
