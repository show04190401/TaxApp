(function(){
"use strict";
/* ════════════════════════════════════════════════════════════════════
   理論アプリ 共通部品（相続税・法人税・消費税。2026-12-02〜）
   ・アプリ本体のあとに読み込まれ、本体の関数を包み直して動きを足す。
   ・ここで失敗しても本体は動く（別の <script>）。部品ごとに try で囲み、失敗は MOD.err に残す。
   ・本体の関数を丸ごと置きかえているもの：persist・speakCard・speakPid（中身は本体の写し＋直し）。
     本体のこれらを直すときは、mod.js の写しも直すこと。
   ════════════════════════════════════════════════════════════════════ */
const CFG=MOD_CFG;
const MOD=window.MOD={v:"2026-12-02",cfg:CFG,err:[]};
const T=(name,fn)=>{ try{ return fn(); }catch(e){ MOD.err.push(name+": "+(e&&e.message)); try{ console.warn("MOD "+name,e); }catch(_){} } };
const isObj=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const opt=(k,d)=>{ const v=setting(k); return v===undefined||v===null||v===""?d:v; };
const rerender=()=>{ const y=window.scrollY; render(); window.scrollTo(0,y); };
const dShort=t=>{ const d=new Date(t); return (d.getMonth()+1)+"/"+d.getDate(); };
const listen={on:false,i:0,qs:[]};   // 正誤の聞き流し（B4）の状態
const daysFrom=t=>Math.round((new Date(new Date(t).toDateString())-new Date(new Date().toDateString()))/DAY);

/* ══════════ A1：消した記録が同期で戻らないようにする（削除の印） ══════════
   今までの合わせ方（mergeMap・mergeRounds）は「両方にあるものを全部残す」ため、
   付箋を外す・暗記の回数を取り消す・リセット・間違いの記録を消す、をしても、ほかの端末や控えから戻ってきた。
   そこで、消した時刻を store.del に残し、合わせたあとに「消した時刻より前に書かれた記録」を消す。
     store.del.t[種類][キー]＝消した時刻（"*"＝その種類を全部、"tf:*"＝その形式を全部）
     store.del.l[種類][キー]＝戻した時刻（バックアップから戻したもの。消した時刻より新しければ残す）
   暗記の回数（rounds）は「規定|記録した時刻」を1つずつのキーにする。
   消した印は400日で捨てる（それより長く同期していない端末の記録は、戻ってくることがある）。 */
const FMT=3;                                   // 保存形式の版（del・cz を足した版）
const TF={notes:"at",answered:"at",mistakes:"last",cz:"at"};
const KEEP=400*DAY;
function delObj(){ if(!isObj(store.del)) store.del={}; const d=store.del; if(!isObj(d.t)) d.t={}; if(!isObj(d.l)) d.l={}; return d; }
// 読み込んだ記録の中の名前は、そのまま入れ物の名前に使わない（__proto__ などで Object を書きかえられないように）。
// 時刻は、この端末の今より1日以上先のもの（時計のずれ・壊れたデータ）は今の時刻に縮める（記録が消え続けないように）
const BADK=new Set(["__proto__","constructor","prototype"]);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function delMerge(a,b){
  const o={t:{},l:{}}, lim=Date.now()+DAY;
  [a,b].forEach(x=>{ if(!isObj(x)) return; ["t","l"].forEach(z=>{ const s=x[z]; if(!isObj(s)) return;
    for(const c of Object.keys(s)){ if(BADK.has(c)) continue; const m=s[c]; if(!isObj(m)) continue; const om=own(o[z],c)?o[z][c]:(o[z][c]={});
      for(const k of Object.keys(m)){ if(BADK.has(k)) continue; let v=+m[k]; if(!(isFinite(v)&&v>0)) continue; if(v>lim) v=Date.now(); if(v>(own(om,k)?om[k]:0)) om[k]=v; } } }); });
  return o;
}
function keysNow(){
  const o={}; for(const c in TF) o[c]=new Set(Object.keys(isObj(store[c])?store[c]:{}));
  const r=new Set(), R=isObj(store.rounds)?store.rounds:{};
  for(const p in R) (Array.isArray(R[p])?R[p]:[]).forEach(t=>r.add(p+"|"+t));
  o.rounds=r; return o;
}
let BASE=null, WIPE="";
// 前に見たときにあって、今はない記録 ＝ この端末で消した記録。消した時刻を残す
function track(){
  const cur=keysNow(); if(!BASE){ BASE=cur; return 0; }
  const d=delObj(), now=Date.now(); let n=0;
  for(const c in cur){ const gone=[]; BASE[c].forEach(k=>{ if(!cur[c].has(k)) gone.push(k); }); if(!gone.length) continue;
    const tm=d.t[c]||(d.t[c]={}); gone.forEach(k=>{ tm[k]=now; n++; }); }
  if(WIPE){ const w=WIPE; WIPE=""; const tm=c=>d.t[c]||(d.t[c]={});
    // 設定の「リセット」「全て消す」は、ほかの端末にしかない記録もまとめて消す
    if(w==="del-miss") tm("mistakes")["*"]=now;
    else if(w==="del-notes") tm("notes")["*"]=now;
    else if(w==="del-ans-all") tm("answered")["*"]=now;
    else if(/^del-ans-[a-z]+$/.test(w)) tm("answered")[w.slice(8)+":*"]=now; }
  BASE=cur; return n;
}
function delTs(tm,k){ if(!tm) return 0; const i=k.indexOf(":"); return Math.max(+tm[k]||0,+tm["*"]||0,i>0?(+tm[k.slice(0,i)+":*"]||0):0); }
// 消した時刻より前に書かれた記録を消す（入れ物は同じものを使い続ける）
function prune(){
  const d=delObj(); let n=0;
  for(const c in TF){ const m=store[c], tm=d.t[c]; if(!isObj(m)||!tm) continue; const lm=d.l[c]||{};
    for(const k of Object.keys(m)){ const del=delTs(tm,k); if(!del) continue; const r=m[k];
      const add=Math.max(+(r&&r[TF[c]])||0,+lm[k]||0); if(del>=add){ delete m[k]; n++; } } }
  const tr=d.t.rounds, R=store.rounds;
  if(tr&&isObj(R)){ const lr=d.l.rounds||{};
    for(const p of Object.keys(R)){ const a=R[p]; if(!Array.isArray(a)) continue;
      const b=a.filter(t=>{ const k=p+"|"+t, del=+tr[k]||0; return !(del&&del>=Math.max(+t||0,+lr[k]||0)); });
      if(b.length!==a.length){ n+=a.length-b.length; R[p]=b; } } }
  return n;
}
function sweep(){ const d=delObj(), lim=Date.now()-KEEP;
  ["t","l"].forEach(z=>{ for(const c of Object.keys(d[z])){ const m=d[z][c]; if(!isObj(m)){ delete d[z][c]; continue; } for(const k of Object.keys(m)) if(!(+m[k]>lim)) delete m[k]; } }); }
function czClean(x){ const o={}; if(!isObj(x)) return o; for(const p of Object.keys(x)){ if(BADK.has(p)) continue; const r=x[p]; if(isObj(r)&&+r.at>0) o[p]={at:+r.at,box:Math.max(0,Math.min(9,+r.box||0)),due:+r.due||0,g:["ok","amb","ng"].includes(r.g)?r.g:"ok",n:+r.n||1}; } return o; }

T("A1",()=>{
  // 保存形式を変える前の控え（変える前の形のまま。IndexedDB の控えに入れる。使えない端末では localStorage に）
  const _exportObj=exportObj;
  if((+store.fmt||0)<FMT){
    let data=null; try{ data=JSON.stringify(Object.assign(_exportObj(),{at:new Date().toISOString()})); }catch(e){}
    if(data){ const at=Date.now();
      bkPut({id:"fmt3-"+at,kind:"fmt",reason:"fmt3",at,data}).catch(()=>{ try{ if(!localStorage.getItem(KEY+"-pre3")) localStorage.setItem(KEY+"-pre3",data); }catch(e){} }); }
    store.fmt=FMT;
  }
  try{ SNAP_REASON.fmt3="新しい保存形式にする直前"; }catch(e){}
  delObj(); store.cz=czClean(store.cz); sweep();
  const fixed=prune(); BASE=keysNow();
  // 書き出し・同期・控えに、削除の印と暗記の復習（cz）も入れる
  exportObj=function(){ const o=_exportObj(); o.del=store.del||{}; o.cz=store.cz||{}; o.fmt=store.fmt||FMT; return o; };
  // 読み込むとき：相手の削除の印と暗記の復習を、この端末に合わせる（元の loadInto は知らない項目を落とすため）
  const _loadInto=loadInto;
  loadInto=function(s,isImport){ const out=_loadInto(s,isImport);
    T("loadInto",()=>{ if(!isObj(s)) return; if(isObj(s.del)) store.del=delMerge(store.del,s.del);
      const cz=czClean(s.cz); out.cz=cz; if(Object.keys(cz).length) store.cz=mergeMap(cz,isObj(store.cz)?store.cz:{},"at"); });
    return out; };
  // 合わせるとき：合わせる前に、この端末で消したものを記録 → 合わせる → 消した印より古い記録を消す
  const _mergeRecords=mergeRecords;
  mergeRecords=function(d){ T("track",track); _mergeRecords(d);
    T("merge",()=>{ if(d&&isObj(d.cz)) store.cz=mergeMap(d.cz,isObj(store.cz)?store.cz:{},"at"); prune(); BASE=keysNow(); }); };
  // 設定のリセット・全て消すは、消す直前に snapshot("del-…") を呼ぶ。それを目印に「まとめて消した」印を付ける
  const _snapshot=snapshot;
  snapshot=function(reason){ if(typeof reason==="string"&&/^del-/.test(reason)) WIPE=reason; return _snapshot(reason); };
  // バックアップから戻すときは、戻す記録に「戻した時刻」を付ける（消した印より新しいので残る。ほかの端末でも戻る）
  const _restoreFrom=restoreFrom;
  restoreFrom=function(o,box){ T("revive",()=>{ const d=delObj(), now=Date.now()+1, mk=k=>BYID[k]?k:(MIG[k]||k);   // +1：同じミリ秒に消した印より必ず後にする
      for(const c in TF){ const m=isObj(o&&o[c])?o[c]:{}; const lm=d.l[c]||(d.l[c]={}); for(const k in m) lm[mk(k)]=now; }
      const R=isObj(o&&o.rounds)?o.rounds:{}, lr=d.l.rounds||(d.l.rounds={}); for(const p in R) (Array.isArray(R[p])?R[p]:[]).forEach(t=>{ lr[p+"|"+t]=now; }); });
    return _restoreFrom(o,box); };
  if(fixed) setTimeout(()=>T("rerender",()=>{ counts(); rerender(); }),0);
});

/* ══════════ A2：保存データが読めなかったときに、そのあいだの記録が消えないようにする ══════════
   今まで：読めなかったデータを別名で退避できない（容量不足）うえに IndexedDB も使えない端末では、
   SAVE_BLOCKED が戻らず、開き直すとそのあいだの記録が消えた。
   これから：もう一度退避を試し、だめなら読めなかったデータを今の記録の中（store._rescue）にしまって保存を再開する。 */
let RESCUE_RAW=null;
function rescueTick(){
  if(!SAVE_BLOCKED||RESCUE_RAW==null) return;
  const at=Date.now();
  try{ localStorage.setItem(KEY+"-rescue-"+at,RESCUE_RAW); LOAD_RESCUE=KEY+"-rescue-"+at; SAVE_BLOCKED=false; RESCUE_RAW=null; return; }catch(e){}
  if(MOD.rescueTry) return; MOD.rescueTry=true;
  const raw=RESCUE_RAW;
  bkPut({id:"rescue-"+at+"-m",kind:"rescue",reason:"rescue",at,data:raw}).then(()=>{ SAVE_BLOCKED=false; RESCUE_RAW=null; persist(); },()=>{
    store._rescue={at,raw}; RESCUE_RAW=null; SAVE_BLOCKED=false; persist();
    setTimeout(()=>toast("読めなかった保存データを、記録の中に控えました（設定→記録の管理で写せます）。"),0); });
}
T("A2",()=>{
  if(SAVE_BLOCKED){ try{ RESCUE_RAW=localStorage.getItem(KEY); }catch(e){} }
  // 前に記録の中へしまった控えは、IndexedDB が使えるようになっていたら、そちらへ移す
  if(isObj(store._rescue)&&typeof store._rescue.raw==="string"){ const r=store._rescue, at=+r.at||Date.now();
    bkPut({id:"rescue-"+at+"-e",kind:"rescue",reason:"rescue",at,data:r.raw}).then(()=>{ if(store._rescue===r){ delete store._rescue; persist(); } }).catch(()=>{}); }
});

/* ══════════ 保存（persist）：本体の写し＋削除の印・暗記の復習・A2 ══════════ */
function accountObj(){ return {mistakes:store.mistakes,notes:store.notes,answered:store.answered,daily:store.daily,dd:store.dd||{},memo:store.memo,rounds:store.rounds,settings:store.settings,settingsAt:store.settingsAt||0,missReset:store.missReset,orphans:store.orphans||{},course:store.course||{},v:2,del:store.del||{},cz:store.cz||{},fmt:store.fmt||FMT}; }
T("persist",()=>{
  persist=function(){
    T("track",()=>{ track(); if(prune()) BASE=keysNow(); });
    T("rescue",rescueTick);
    if(!SAVE_BLOCKED){
      try{ localStorage.setItem(KEY,JSON.stringify(store)); lastSavedAt=Date.now(); saveWarned=false; }
      catch(e){ if(!saveWarned){ saveWarned=true; snapshot("savefail"); setTimeout(()=>toast("この端末に記録を保存できませんでした（空き容量不足など）。設定→記録で「ファイルに保存」をしておいてください。"),0); } }
    }
    if(!dbRef) return;
    clearTimeout(saveTimer);
    saveTimer=setTimeout(async()=>{
      /*ACS1W*/ try{ if(typeof acsPull==="function"&&await acsPull()) acsSaveLocal(); }catch(e){}
      try{ await dbRef.set(accountObj()); setSync(""); }
      catch(e){ setSync("アカウントへの保存に失敗しました。この端末には保存しています"); }
    },700);
  };
  if(SAVE_BLOCKED) rescueTick();
  persist();   // 新しい保存形式（fmt・del・cz）を書いておく
});

/* ══════════ A5：読み込んだ記録が、3つのアプリのどれのものかを知らせる ══════════ */
T("A5",()=>{
  const NAMES={"sozoku-riron":"相続税","shohi-riron":"消費税","hojin-riron":"法人税","fp2-gakka":"FP2級"};
  const _be=backupError;
  backupError=function(e){ if(e&&e.message==="app"){ const n=NAMES[e.app];
      return n&&e.app!==CFG.app?`これは${n}のアプリの記録です。${n}のアプリで読み込んでください。`:"このアプリの記録ではないため読み込めません。"; }
    return _be(e); };
});

/* ══════════ 規定の並び・移動（A8・B5 で使う） ══════════ */
let PIDS=null;
function pidList(){ if(!PIDS) PIDS=[...new Set(DATA.cloze.map(q=>q.pid).filter(Boolean))].sort(csPidCmp); return PIDS; }
function adjPid(pid,dir){ const ps=pidList(), i=ps.indexOf(pid); return i<0?null:(ps[i+dir]||null); }
function goPid(pid){
  const q0=DATA.cloze.find(q=>q.pid===pid); if(!q0) return false;
  state.mode="cloze"; state.ch=q0.c; state.sec=pid; state.optOrder={}; state.keep=new Set();
  renderChips(); render(); window.scrollTo({top:0}); return true;
}

/* ══════════ B4：ロック画面の操作（MediaSession）と、通勤モード ══════════ */
const media=(()=>{
  const ms=("mediaSession" in navigator)?navigator.mediaSession:null;
  let cur=null, ka=null;
  function keep(on){
    // 通勤モード：端末の声で読むあいだ、無音を鳴らしておき、ロック画面に操作を出す（録音の声は音声そのものが出す）
    try{
      if(on&&opt("commute","off")==="on"&&cur&&(cur.kind==="tf"||setting("tts")==="device")){
        if(!ka){ ka=new Audio(REC_SILENT); ka.loop=true; ka.preload="auto"; ka.setAttribute("playsinline",""); }
        const p=ka.play(); if(p&&p.catch) p.catch(()=>{});
      } else if(ka&&!ka.paused) ka.pause();
    }catch(e){}
  }
  function set(c){ cur=c;
    if(ms) try{
      const title=c.kind==="tf"?`正誤 ${c.s||""}`:c.pid?`問題${c.pid}　${PT[c.pid]||""}`:"読み上げ";
      ms.metadata=new MediaMetadata({title,artist:CFG.name+" 理論",album:c.kind==="tf"?"聞き流し":"暗記"});
      ms.playbackState="playing";
    }catch(e){}
    keep(true); }
  function idle(){ if(ms) try{ ms.playbackState="paused"; }catch(e){} keep(false); }
  function resume(){ if(!cur) return;
    if(cur.kind==="tf") return listenGo(listen.i);
    if(cur.kind==="pid") return speakPid(cur.pid);
    const el=document.querySelector(`.q[data-id="${cur.qid}"]`), q=byId(cur.qid); if(el&&q) speakCard(el,q); }
  function skip(dir){ if(!cur) return;
    if(cur.kind==="tf") return listenGo(listen.i+dir);
    if(cur.kind==="pid"){ const p=adjPid(cur.pid,dir); if(p){ if(state.nav==="list"&&state.mode==="cloze"&&state.sec===cur.pid) goPid(p); speakPid(p); } return; }
    const cards=[...document.querySelectorAll('.q[data-id^="cloze:"]')], i=cards.findIndex(c=>c.dataset.id===cur.qid), nx=cards[i+dir];
    if(nx){ nx.scrollIntoView({behavior:"smooth",block:"start"}); speakCard(nx,byId(nx.dataset.id)); return; }
    const q=byId(cur.qid), p=q&&adjPid(q.pid,dir);
    if(p&&state.nav==="list"&&state.mode==="cloze"&&!state.query){ goPid(p); setTimeout(()=>{ const c=document.querySelector('.q[data-id^="cloze:"][data-ctx=""]'); if(c) speakCard(c,byId(c.dataset.id)); },400); } }
  if(ms){ const h=(a,f)=>{ try{ ms.setActionHandler(a,f); }catch(e){} };
    h("play",()=>resume()); h("pause",()=>stopSpeak()); h("stop",()=>stopSpeak());
    h("nexttrack",()=>skip(1)); h("previoustrack",()=>skip(-1)); }
  return {set,idle,skip,resume,get:()=>cur};
})();
MOD.media=media;

/* ══════════ A8：連続再生で、規定の終わりから次の規定へ進む ══════════
   今まで：画面に次の暗記カードがないと止まった（暗記は1つの規定だけを出すので、毎回止まっていた）。 */
function nextCard(q,my,tries){
  const cards=[...document.querySelectorAll('.q[data-id^="cloze:"]')];
  const idx=cards.findIndex(c=>c.dataset.id===q.id), nx=idx>=0?cards[idx+1]:null;
  if(nx){ nx.scrollIntoView({behavior:"smooth",block:"start"}); setTimeout(()=>{ if(my===speakToken) speakCard(nx,byId(nx.dataset.id)); },900); return true; }
  // 一覧の続きがまだ描かれていないときは、描かせてからもう一度さがす
  const mark=document.querySelector("#list .lazymark");
  if(mark&&!(tries>2)){ mark.scrollIntoView({block:"end"}); setTimeout(()=>{ if(my===speakToken&&!nextCard(q,my,(tries||0)+1)) media.idle(); },600); return true; }
  if(state.nav!=="list"||state.mode!=="cloze"||state.query||!q.pid) return false;   // 検索の結果を読んでいるときは、次の規定へは進まない
  const np=adjPid(q.pid,1);
  if(!np){ toast("最後の規定まで読みました"); return false; }
  setTimeout(()=>{ if(my!==speakToken) return; goPid(np); toast(`問題${np}　${PT[np]||""}`);
    setTimeout(()=>{ if(my!==speakToken) return; const c=document.querySelector('.q[data-id^="cloze:"][data-ctx=""]'); if(c) speakCard(c,byId(c.dataset.id)); },500); },700);
  return true;
}
T("speak",()=>{
  // 本体の speakCard の写し（連続再生の続きを nextCard に、ロック画面の表示を足した）
  speakCard=function(el,q,from){
    if(!TTS_OK) return;
    stopSpeak();
    const my=++speakToken;
    state.speakingId=q.id; setSpeakBtn(q.id,true);
    media.set({kind:"card",qid:q.id,pid:q.pid});
    let segs=speechSegs(q);
    if(from&&from.line!=null){ let k=segs.findIndex(s=>s.blk!=null&&s.blk>=from.line); if(k<0) k=0; segs=segs.slice(k); }
    runSegs(segs,()=>my===speakToken,(err)=>{
      if(my!==speakToken) return;
      setSpeakBtn(q.id,false); state.speakingId=null;
      if(!err&&setting("autoNext")==="on"&&nextCard(q,my)) return;
      media.idle();
    });
  };
  // 本体の speakPid の写し（連続再生がオンなら、読み終わったら次の規定をまとめて読む）
  speakPid=function(pid){
    if(!TTS_OK) return;
    stopSpeak();
    const my=++speakToken;
    state.speakingPid=pid; setPidBtn(pid,true);
    media.set({kind:"pid",pid});
    const [a,b]=pid.split("-");
    const qs=DATA.cloze.filter(q=>q.pid===pid);
    const segs=[{text:`問題${a}の${b}。${normSpeech((PT[pid]||"").replace(/（/g,"、").replace(/）/g,""))}。`,kind:"title",pause:1000,pitch:1.06,rk:"pid:"+pid,ri:0}];
    qs.forEach(q=>{ const ss=speechSegs(q); ss.forEach(x=>x.qid=q.id); if(ss.length) ss[ss.length-1].pause=Math.max(ss[ss.length-1].pause,1000); segs.push(...ss); });
    let cur=null;
    runSegs(segs,()=>my===speakToken,(err)=>{
      if(my!==speakToken) return;
      setPidBtn(pid,false); state.speakingPid=null;
      document.querySelectorAll(".q.speaking").forEach(e=>e.classList.remove("speaking"));
      if(!err&&setting("autoNext")==="on"){ const np=adjPid(pid,1);
        if(np){ setTimeout(()=>{ if(my!==speakToken) return; if(state.nav==="list"&&state.mode==="cloze"&&state.sec===pid) goPid(np); speakPid(np); },900); return; }
        toast("最後の規定まで読みました"); }
      media.idle();
    },seg=>{
      if(seg.qid&&seg.qid!==cur){
        cur=seg.qid;
        document.querySelectorAll(".q.speaking").forEach(e=>e.classList.remove("speaking"));
        const el=document.querySelector(`.q[data-id="${seg.qid}"][data-ctx=""]`);
        if(el){ el.classList.add("speaking"); el.scrollIntoView({behavior:"smooth",block:"center"}); }
      }
    });
  };
  const _stop=stopSpeak;
  stopSpeak=function(){ const was=listen.on; listen.on=false; _stop(); if(was){ document.querySelectorAll(".q.speaking").forEach(e=>e.classList.remove("speaking")); paintListenBtn(); } media.idle(); };
});

/* ══════════ B4：正誤の聞き流し（問題 → 間 → 答え） ══════════ */
// 一覧に出ている問題だけを読む（回答済みを隠しているときは、隠れている問題は読まない）
function listenQs(){ return (state.order.tf||[]).map(i=>DATA.tf[i]).filter(q=>q&&inScope(q)&&(visibleInList(q)||(state.keep&&state.keep.has(q.id)))); }
function paintListenBtn(){ const b=document.getElementById("mod-listen"); if(b){ b.textContent=listen.on?"■ 聞き流しを止める":"▶ 聞き流す"; b.setAttribute("aria-pressed",listen.on); } }
function listenStart(){
  if(!TTS_OK) return;
  if(listen.on){ stopSpeak(); return; }
  const qs=listenQs(); if(!qs.length){ toast("聞き流す問題がありません"); return; }
  let i=0; const vis=[...document.querySelectorAll('#list .q[data-id^="tf:"]')].find(e=>e.getBoundingClientRect().bottom>100);
  if(vis){ const k=qs.findIndex(q=>q.id===vis.dataset.id); if(k>=0) i=k; }
  listen.qs=qs; listenGo(i);
}
function listenGo(i){
  const qs=listen.qs; if(!qs.length) return;
  if(i<0) i=0;
  if(i>=qs.length){ stopSpeak(); toast("最後の問題まで聞きました"); return; }
  stopSpeak();
  const my=++speakToken; listen.on=true; listen.i=i;
  const q=qs[i];
  state.speakingId=q.id; setSpeakBtn(q.id,true);   // 読み上げの帯（速さ・停止）を出す
  media.set({kind:"tf",i,s:q.s,pid:q.pid});
  paintListenBtn();
  document.querySelectorAll(".q.speaking").forEach(e=>e.classList.remove("speaking"));
  const el=document.querySelector(`#list .q[data-id="${q.id}"]`);
  if(el){ el.classList.add("speaking"); el.scrollIntoView({behavior:"smooth",block:"center"}); }
  const gap=Math.max(1,+opt("listenGap",3))*1000;
  const qsegs=speechSegs({id:"",title:"",t:`第${i+1}問。`+String(q.q||"").replace(/^【[^】]*】\s*/,"")});
  const body=String(fbBody(q)||"").trim();
  const asegs=speechSegs({id:"",title:"",t:"正解は、"+(q.a?"まる":"ばつ")+"。"+body});
  if(qsegs.length) qsegs[qsegs.length-1].gap=gap;
  runSegs(qsegs.concat(asegs),()=>my===speakToken&&listen.on,(err)=>{
    if(my!==speakToken) return;
    if(err){ stopSpeak(); return; }
    setTimeout(()=>{ if(my===speakToken&&listen.on) listenGo(i+1); },1200);
  },null,true);
}
MOD.listen=listenStart;

/* ══════════ B1：暗記にも間隔反復（覚えた／あやしい／忘れた） ══════════
   規定ごとに store.cz[規定]={at,box,due,g,n}。間隔は設定の「復習の間隔」と同じ（標準 1・3・7・30日）。
   覚えた：1段上げる（今日の暗記の記録がなければ、1回分も記録する）。あやしい：1段下げて明日。忘れた：最初に戻して4時間後。 */
const CZ_LAB={ok:"覚えた",amb:"あやしい",ng:"忘れた"};
function czIv(){ return SRS[setting("srs")]||SRS.std; }
function czNote(pid){ const a=(store.cz||{})[pid];
  if(!a) return "押すと、この規定を次に復習する日が決まります。";
  if(isDue(a)) return `今日が復習の日です（前回：${CZ_LAB[a.g]||""}）`;
  const n=daysFrom(a.due); return `次の復習：${dShort(a.due)}（${n<=0?"今日":n===1?"明日":`${n}日後`}）　前回：${CZ_LAB[a.g]||""}`; }
function czGrade(pid,g){
  if(!isObj(store.cz)) store.cz={};
  const now=Date.now(), a=store.cz[pid], iv=czIv();
  let box=a?(+a.box||0):-1, due;
  if(g==="ok"){ box=Math.min(box+1,iv.length-1); due=now+iv[Math.max(0,box)]*DAY; }
  else if(g==="amb"){ box=Math.max(0,box-1); due=now+iv[0]*DAY; }
  else { box=0; due=now+4*3600*1000; }
  store.cz[pid]={at:now,box,due,g,n:((a&&+a.n)||0)+1};
  let added=0;
  if(g==="ok"){ const R=store.rounds||(store.rounds={}), ds=R[pid]||[], max=typeof MEM_ROUNDS==="number"?MEM_ROUNDS:5;
    const today=ds.length&&new Date(ds[ds.length-1]).toDateString()===new Date().toDateString();
    if(!today&&ds.length<max){ R[pid]=ds.concat(now); added=ds.length+1; } }
  persist(); counts();
  document.querySelectorAll(`[data-memdone="${pid}"]`).forEach(x=>T("paintMemDone",()=>paintMemDone(x,pid)));
  document.querySelectorAll(`.modsrs[data-czp="${pid}"]`).forEach(paintSrs);
  toast(`問題${pid}：${CZ_LAB[g]}。${g==="ng"?"4時間後に":"次は "+dShort(due)+" に"}復習します`+(added?`（${added}回目を記録しました）`:""));
}
function paintSrs(w){ const pid=w.dataset.czp, a=(store.cz||{})[pid];
  w.querySelectorAll("[data-cz]").forEach(b=>b.setAttribute("aria-pressed",!!(a&&a.g===b.dataset.cz&&daysFrom(a.at)===0)));
  const n=w.querySelector(".ms-n"); if(n) n.textContent=czNote(pid);
  w.classList.toggle("due",isDue(a)); }
function srsRow(pid){
  const w=document.createElement("div"); w.className="modsrs"; w.dataset.czp=pid;
  w.innerHTML=`<div class="ms-h"><b>覚えぐあい</b><span class="ms-n"></span></div><div class="ms-b" role="group" aria-label="問題${pid}の覚えぐあい">${["ok","amb","ng"].map(g=>`<button type="button" class="ms-g ${g}" data-cz="${g}" aria-pressed="false">${CZ_LAB[g]}</button>`).join("")}</div>`;
  w.querySelectorAll("[data-cz]").forEach(b=>b.onclick=()=>czGrade(pid,b.dataset.cz));
  paintSrs(w); return w;
}
T("B1",()=>{
  const _card=card;
  card=function(q,no,ctx){ const el=_card(q,no,ctx);
    T("card",()=>{ if(q.mode!=="cloze"||!q.pid) return;
      let last=false;
      if(ctx==="") last=!!(state.memLast&&state.memLast.has(q.id));
      else if(ctx==="r|"&&Array.isArray(state.review)){ const ids=state.review, i=ids.indexOf(q.id);
        last=i>=0&&!ids.slice(i+1).some(id=>{ const x=byId(id); return x&&x.mode==="cloze"&&x.pid===q.pid; });
        if(last) el.appendChild(memDoneRow(q.pid)); }
      if(last) el.appendChild(srsRow(q.pid)); });
    return el; };
  // 暗記の規定の番号（1-1 など）に、今日が復習の日の印を付ける
  const _rs=renderSecs;
  renderSecs=function(){ _rs.apply(this,arguments);
    T("secs",()=>{ if(state.mode!=="cloze") return; const cz=store.cz||{};
      document.querySelectorAll("#secs .chip.sec").forEach(b=>{ const k=b.textContent.trim(); if(isDue(cz[k])){ b.classList.add("msdue"); b.setAttribute("aria-label",k+"（今日が復習の日）"); } }); }); };
});

/* ══════════ B2・B3：ホームの「今日の復習」と「苦手な規定」 ══════════ */
const DUE_ORDER=["tf","mc","dict","kob","sog"];
function dueList(){
  const by={}, ids=[];
  DUE_ORDER.filter(m=>DATA[m]&&REC_MODES.includes(m)).forEach(m=>{
    const qs=DATA[m].filter(q=>isDue(store.answered[q.id])).sort((x,y)=>(store.answered[x.id].due||0)-(store.answered[y.id].due||0));
    if(qs.length){ by[m]=qs.length; qs.forEach(q=>ids.push(q.id)); } });
  const cz=store.cz||{}; const pids=Object.keys(cz).filter(p=>isDue(cz[p])&&DATA.cloze.some(q=>q.pid===p)).sort(csPidCmp);
  pids.forEach(p=>DATA.cloze.filter(q=>q.pid===p).forEach(q=>ids.push(q.id)));
  return {ids,by,pids};
}
function startToday(){
  const d=dueList(); if(!d.ids.length){ toast("今日の復習はありません"); return; }
  const MAX=80; const ids=d.ids.slice(0,MAX);
  stopSpeak(); stopSample(); state.ret2=null; state.missFilter="open";
  ids.forEach(id=>{ delete state.ans["r|"+id]; });
  setNav("list","miss"); state.modRet="home"; state.review=ids; render(); window.scrollTo({top:0});
  if(d.ids.length>MAX) toast(`今日の復習 ${d.ids.length}問のうち、先の${MAX}問を出しました`);
}
function weakList(){
  const by={};
  REC_MODES.filter(m=>m!=="sog").forEach(m=>(DATA[m]||[]).forEach(q=>{ const p=q.pid||secOf(q), r=store.answered[q.id]; if(!p||!r||!PT[p]) return;
    const o=by[p]||(by[p]={a:0,ok:0}); o.a++; if(r.r==="ok") o.ok++; }));
  Object.entries(store.cz||{}).forEach(([p,c])=>{ if(!PT[p]||!c) return; const o=by[p]||(by[p]={a:0,ok:0}); o.a++; if(c.g==="ok") o.ok++; });
  return Object.entries(by).filter(([,o])=>o.a>=2&&o.ok/o.a<0.8).map(([p,o])=>({p,acc:o.ok/o.a,a:o.a}))
    .sort((x,y)=>x.acc-y.acc||y.a-x.a||csPidCmp(x.p,y.p)).slice(0,5);
}
function openWeak(p){ stopSpeak(); stopSample(); state.ret2=null; state.mode="cloze"; state.ch=0; state.sec=""; state.nav="list"; state.modRet="home"; setQuery("問題"+p); }
// ホームは上下に動かさない（2026-12-02 ユーザー「ホーム画面ではスクロールしたくない」）。
// 足した部品で画面に収まらないときは、絵や余白を段階的に小さくして（mt1→mt6）、1画面に収める
function homeFit(){ const w=document.querySelector(".homewrap"); if(!w) return;
  const over=()=>document.documentElement.scrollHeight>window.innerHeight+1;
  const L=["mt1","mt2","mt3","mt4","mt5","mt6"];   // mt6：それでも収まらない小さな画面では、苦手な規定を出さない（学習 → 仕上がり の「苦手な順」で見られる） w.classList.remove(...L);
  for(const c of L){ if(!over()) break; w.classList.add(c); } }
["resize","orientationchange"].forEach(t=>window.addEventListener(t,()=>setTimeout(homeFit,120)));
const ICO_DUE='<svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v4h-4"/><path d="M12 8v4l2.5 2"/></svg>';
T("B2",()=>{
  const _rh=renderHome;
  renderHome=function(list){ _rh(list);
    T("home",()=>{ const wrap=list.querySelector(".homewrap"); if(!wrap) return;
      const d=dueList(), n=d.ids.length;
      const parts=DUE_ORDER.filter(m=>d.by[m]).map(m=>`${MODE_LABEL[m]} ${d.by[m]}`); if(d.pids.length) parts.push(`暗記 ${d.pids.length}規定`);
      const b=document.createElement("button"); b.type="button"; b.className="modtoday"+(n?"":" zero");
      b.innerHTML=`<span class="mt-i">${ICO_DUE}</span><span class="mt-b"><span class="mt-t">今日の復習</span><span class="mt-s">${n?esc(parts.join("・")):"今日の復習はありません。新しい問題に進めます。"}</span></span><span class="mt-n">${n?n+"問":"0"}</span>`;
      if(n) b.onclick=startToday; else b.setAttribute("aria-disabled","true");
      const hc=wrap.querySelector(".hcourse"); if(hc) hc.after(b); else wrap.prepend(b);
      const wk=weakList();
      if(wk.length){
        const s=document.createElement("section"); s.className="modweak"; s.setAttribute("aria-label","苦手な規定");
        // 1画面に収めるため、規定の番号と正答率だけを横に並べる（名前は押したときの画面と、読み上げのラベルで分かる）
        s.innerHTML=`<h3>苦手な規定<small>正答率の低い順</small></h3><div class="mw-chips">`+wk.map(w=>{ const a=Math.round(w.acc*100); return `<button type="button" class="mw-c" data-wp="${esc(w.p)}" title="${esc(PT[w.p]||"")}" aria-label="問題${esc(w.p)} ${esc(PT[w.p]||"")}（正答率${a}％）"><span class="mw-p">${esc(w.p)}</span><span class="mw-a">${a}%</span></button>`; }).join("")+`</div>`;
        s.querySelectorAll("[data-wp]").forEach(x=>x.onclick=()=>openWeak(x.dataset.wp));
        wrap.appendChild(s);
      }
      // ホームは、画面に収まるときは動かさない作り。足した分で収まらなくなったら、動かせるようにする
      requestAnimationFrame(homeFit);
    }); };
  // ホーム・苦手な規定から開いた画面は、戻るでホームへ帰る
  const _nb=navBack;
  navBack=function(){ if(state.modRet==="home"&&state.nav==="list"){ state.modRet=null; stopSpeak(); stopSample(); navDir="back"; state.ch=0; state.sec=""; setNav("home"); return; } return _nb.apply(this,arguments); };
  const _sn=setNav;
  setNav=function(nav,mode){ if(nav!=="list") state.modRet=null; return _sn.apply(this,arguments); };
});

/* ══════════ B5：画面の下の大きい操作帯（前へ・隠す・表示・次へ）と、左右のスワイプ ══════════ */
const ICO_L='<svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
const ICO_R='<svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
function bandOn(){ return state.nav==="list"&&state.mode==="cloze"&&!!state.sec&&!state.query; }
function paintBand(){
  let b=document.getElementById("modband"); const on=bandOn();
  document.body.classList.toggle("modband-on",on);
  if(!on){ if(b) b.hidden=true; return; }
  if(!b){ b=document.createElement("nav"); b.id="modband"; b.className="modband"; b.setAttribute("aria-label","暗記の操作"); document.body.appendChild(b);
    b.addEventListener("click",e=>{ const x=e.target.closest("[data-band]"); if(x&&!x.disabled) bandAct(x.dataset.band); }); }
  const prev=adjPid(state.sec,-1), next=adjPid(state.sec,1);
  b.innerHTML=`<button type="button" class="mb-b mb-prev" data-band="prev"${prev?` aria-label="前の規定（問題${prev}）"`:" disabled"}>${ICO_L}前へ</button><button type="button" class="mb-b" data-band="hide">隠す</button><button type="button" class="mb-b" data-band="show">表示</button><button type="button" class="mb-b mb-next" data-band="next"${next?` aria-label="次の規定（問題${next}）"`:" disabled"}>次へ${ICO_R}</button>`;
  b.hidden=false;
}
function bandAct(a){
  if(a==="prev"||a==="next"){ const p=adjPid(state.sec,a==="next"?1:-1); if(!p) return; stopSpeak(); goPid(p); toast(`問題${p}　${PT[p]||""}`); return; }
  const open=a==="show";
  document.querySelectorAll('#list .q[data-id^="cloze:"]').forEach(el=>{
    el.querySelectorAll(".blank").forEach(x=>x.classList.toggle("open",open));
    el.querySelectorAll('.lvbtn[aria-pressed="true"]').forEach(x=>x.classList.toggle("opened",open)); });
}
T("B5",()=>{
  const _render=render;
  render=function(){ const r=_render.apply(this,arguments); T("band",paintBand); T("listenBtn",paintListenBtn); return r; };
  let sw=null;
  document.addEventListener("touchstart",e=>{
    sw=null; if(!bandOn()||e.touches.length!==1) return;
    const t=e.target; if(!t.closest||!t.closest("#list")||t.closest("textarea,input,select,button,a,summary,.pn-tw,.cmpwrap,.tablewrap,table")) return;
    const p=e.touches[0]; sw={x:p.clientX,y:p.clientY,t:Date.now()}; },{passive:true});
  document.addEventListener("touchend",e=>{
    if(!sw) return; const p=e.changedTouches[0], dx=p.clientX-sw.x, dy=p.clientY-sw.y, dt=Date.now()-sw.t; sw=null;
    if(dt>800||Math.abs(dx)<70||Math.abs(dy)>Math.abs(dx)*0.6) return;
    try{ if(String(window.getSelection&&window.getSelection()||"")) return; }catch(_){}
    bandAct(dx<0?"next":"prev"); },{passive:true});
  // パソコン：← → で前後の規定へ
  document.addEventListener("keydown",e=>{ if(!bandOn()||e.altKey||e.ctrlKey||e.metaKey) return; const t=e.target;
    if(t&&t.closest&&t.closest("textarea,input,select,[contenteditable]")) return;
    if(e.key==="ArrowRight"){ e.preventDefault(); bandAct("next"); } else if(e.key==="ArrowLeft"){ e.preventDefault(); bandAct("prev"); } });
});

/* ══════════ 道具の帯：正誤の「聞き流す」 ══════════ */
T("tools",()=>{
  const _rt=renderTools;
  renderTools=function(){ _rt.apply(this,arguments);
    T("toolsListen",()=>{ if(!TTS_OK||state.nav!=="list"||state.mode!=="tf"||state.query) return; const t=$("#tools"); if(!t) return;
      const b=document.createElement("button"); b.className="btn"; b.id="mod-listen"; b.type="button"; b.onclick=listenStart; t.appendChild(b); paintListenBtn(); }); };
});

/* ══════════ 設定：通勤モード・聞き流しの間・読めなかったデータ ══════════ */
T("settings",()=>{
  const _rs=renderSettings;
  renderSettings=function(list){ _rs.apply(this,arguments);
    T("settingsRows",()=>{
      const secs=[...list.querySelectorAll("section.settings")], find=t=>secs.find(s=>((s.querySelector("h2")||{}).textContent||"")===t);
      const seg=(k,d,ch)=>`<div class="seg" role="group">${ch.map(([v,l])=>`<button class="lvbtn" data-modk="${k}" data-modv="${v}" aria-pressed="${String(opt(k,d))===String(v)}">${l}</button>`).join("")}</div>`;
      const row=(t,d,c)=>`<div class="setrow"><div><div class="st">${t}</div><div class="sd">${d}</div></div>${c}</div>`;
      const m=find("読み上げ・効果音");
      if(m&&TTS_OK) m.insertAdjacentHTML("beforeend",
        row("通勤モード","オンにすると、端末の声で読み上げているあいだ、ロック画面やイヤホンのボタンで「再生・止める・次へ・前へ」を使えます（無音の音声を鳴らしておく方法です。録音の声は、オフでもロック画面に出ます）。",seg("commute","off",[["off","オフ"],["on","オン"]]))+
        row("正誤の聞き流しの間","正誤の問題を「問題 → 間 → 答え」で読み上げるときの、考える時間です（正誤の問題の一覧の上にある「聞き流す」から始めます）。",seg("listenGap",3,[[2,"2秒"],[3,"3秒"],[5,"5秒"],[8,"8秒"]])));
      // 前から入れてある ghp_・gho_ の鍵は使えるが、Gists だけの fine-grained の鍵に入れ直すようすすめる（A10）
      const g=list.querySelector("section.ghs"), gc=typeof ghsConf==="function"&&ghsConf();
      if(g&&gc&&/^(ghp_|gho_)/.test(gc.token||"")) g.insertAdjacentHTML("beforeend",`<p class="modwarn">いまの鍵は、ほかの権限も持てる古い形の鍵（ghp_・gho_）です。Gists だけを読み書きできる「Fine-grained」の鍵（github_pat_）を作って入れ直すと安全です（GitHub で今の鍵を消してから、同期の鍵が使えないと出たら入れ直してください）。</p>`);
      const c=find("記録の管理");
      if(c&&isObj(store._rescue)&&typeof store._rescue.raw==="string"){
        c.insertAdjacentHTML("beforeend",row("読めなかった保存データ",`${dShort(store._rescue.at)} に読めなかった保存データを、記録の中に控えています（約${Math.max(1,Math.round(store._rescue.raw.length/1024))}KB）。コピーしてメモ帳などに保管し、作った人に見せると戻せることがあります。`,`<div class="seg"><button class="btn" id="mod-rescue-copy">コピー</button></div>`));
        const b=c.querySelector("#mod-rescue-copy"); if(b) b.onclick=()=>copyText(store._rescue.raw).then(ok=>toast(ok?"コピーしました":"コピーできませんでした"));
      }
      list.querySelectorAll("[data-modk]").forEach(b=>b.onclick=()=>{ const k=b.dataset.modk; let v=b.dataset.modv; if(k==="listenGap") v=+v;
        store.settings=touchSettings({[k]:v}); persist(); list.querySelectorAll(`[data-modk="${k}"]`).forEach(x=>x.setAttribute("aria-pressed",x===b)); if(k==="commute"&&v==="off") T("ka",()=>media.idle()); });
    }); };
});

/* ══════════ C1：学習カレンダーと、試験日までの到達見込み（学習 → 学習） ══════════ */
function dayKeyOf(t){ return todayKey(t); }
function calData(){
  const map={}, daily=store.daily||{};
  for(const k in daily){ const v=+daily[k]||0; if(v>0) (map[k]||(map[k]={a:0,r:0})).a+=v; }
  const R=store.rounds||{}; for(const p in R) (R[p]||[]).forEach(t=>{ const k=dayKeyOf(t); (map[k]||(map[k]={a:0,r:0})).r++; });
  return map;
}
function calHtml(){
  const wide=window.matchMedia&&matchMedia("(min-width:700px)").matches, W=wide?30:18;
  const map=calData(), today=new Date(); today.setHours(0,0,0,0);
  const dow=(today.getDay()+6)%7;                     // 月曜はじまり
  const start=new Date(today); start.setDate(start.getDate()-dow-(W-1)*7);
  const lv=x=>{ const s=x?x.a+x.r*5:0; return s<=0?0:s<10?1:s<30?2:s<60?3:4; };
  let cells="", months="", lastM=-1, sum=0, act=0;
  for(let w=0;w<W;w++){
    const wd=new Date(start); wd.setDate(start.getDate()+w*7);
    const m=wd.getMonth(); if(m!==lastM&&wd.getDate()<=7){ months+=`<span style="grid-column:${w+1}">${m+1}月</span>`; lastM=m; } else if(lastM<0) lastM=m;
    for(let d=0;d<7;d++){
      const x=new Date(start); x.setDate(start.getDate()+w*7+d);
      if(x>today){ cells+=`<span class="mc-c fut"></span>`; continue; }
      const k=dayKeyOf(x), v=map[k], l=lv(v); if(v){ sum+=v.a; if(l) act++; }
      const t=`${x.getMonth()+1}/${x.getDate()}：${v?`回答 ${v.a}問${v.r?`・暗記 ${v.r}規定`:""}`:"記録なし"}`;
      cells+=`<span class="mc-c l${l}${+x===+today?" today":""}" title="${t}" aria-label="${t}"></span>`;
    }
  }
  return `<div class="modcal" style="--w:${W}"><div class="mc-wd" aria-hidden="true"><span>月</span><span></span><span>水</span><span></span><span>金</span><span></span><span></span></div>
    <div class="mc-main"><div class="mc-m" aria-hidden="true">${months}</div><div class="mc-g" role="img" aria-label="直近${W}週の学習量。学習した日 ${act}日・回答 ${sum}問">${cells}</div>
    <div class="mc-leg" aria-hidden="true">少<span class="mc-c l0"></span><span class="mc-c l1"></span><span class="mc-c l2"></span><span class="mc-c l3"></span><span class="mc-c l4"></span>多</div></div></div>
    <p class="legend2">直近${W}週で学習した日は ${act}日です。色の濃さは、その日の回答数と暗記の記録（1規定＝5問分）の合計です。</p>`;
}
function forecastHtml(){
  const days=daysToExam(); if(days===null||days<0) return "";
  const pids=Object.keys(PT), P=pids.length, R=store.rounds||{}, now=Date.now(), W=14;
  const rTot=pids.reduce((s,p)=>s+(R[p]||[]).length,0), done1=pids.filter(p=>(R[p]||[]).length>0).length;
  const rRecent=pids.reduce((s,p)=>s+(R[p]||[]).filter(t=>now-t<W*DAY).length,0), paceR=rRecent/W;
  const QM=REC_MODES.filter(m=>m!=="sog"&&DATA[m].length), qTot=QM.reduce((s,m)=>s+DATA[m].length,0), qDone=QM.reduce((s,m)=>s+DATA[m].filter(q=>store.answered[q.id]).length,0);
  let aRecent=0; for(let i=0;i<W;i++){ const d=new Date(); d.setDate(d.getDate()-i); aRecent+=+((store.daily||{})[todayKey(d)])||0; } const paceA=aRecent/W;
  const ex=setting("examDate"), exS=ex?ex.replace(/^(\d+)-0?(\d+)-0?(\d+)$/,"$1年$2月$3日"):"";
  const f1=x=>(Math.round(x*10)/10).toFixed(1);
  const dateIn=n=>{ const d=new Date(); d.setDate(d.getDate()+Math.ceil(n)); return `${d.getMonth()+1}月${d.getDate()}日ごろ`; };
  const row=(h,b)=>`<div class="fc-r"><b>${h}</b><span>${b}</span></div>`;
  let mem, que;
  if(paceR>0){ const proj=rTot+paceR*days, turns=proj/P;
    mem=`直近${W}日は1日あたり ${f1(paceR)}規定のペースです。このまま続けると、試験日までに全${P}規定で 約${f1(turns)}回転分になります。`
      +(done1<P?` 1回転目が全部終わるのは ${dateIn((P-done1)/paceR)}の見込みです。`:"")
      +(turns<3?` 3回転するには、1日あたり 約${f1(Math.max(0,3*P-rTot)/Math.max(1,days))}規定が目安です。`:""); }
  else mem=`直近${W}日に暗記の記録がないため、見込みを出せません。いま ${done1}/${P}規定を1回転以上しています。`;
  if(paceA>0){ const rest=qTot-qDone;
    que=`直近${W}日は1日あたり ${f1(paceA)}問を解いています。`+(rest>0?` まだ解いていない ${rest}問は、このペースだと ${dateIn(rest/paceA)}に解き終わる見込みです（復習の分も含めた回答数で見ています）。`:" すべての問題を1回以上解きました。"); }
  else que=`直近${W}日に回答の記録がないため、見込みを出せません。いま ${qDone}/${qTot}問を解いています。`;
  return `<div class="modfc"><p class="fc-h">試験日（${esc(exS)}）まで あと${days}日</p>${row("暗記",mem)}${row("問題",que)}</div>`;
}
T("C1",()=>{
  const _rp=renderProgress;
  renderProgress=function(list){ _rp.apply(this,arguments);
    T("calendar",()=>{ const secP=[...list.querySelectorAll("section.settings")].find(s=>((s.querySelector("h2")||{}).textContent||"")==="学習"); if(!secP) return;
      const tiles=secP.querySelector(".tiles"), fc=forecastHtml(); const html=`<div class="st2">学習カレンダー</div>${calHtml()}${fc?`<div class="st2">試験日までの見込み</div>${fc}`:""}`;
      if(tiles) tiles.insertAdjacentHTML("afterend",html); else secP.insertAdjacentHTML("beforeend",html); }); };
});

/* ══════════ A10：比べ表は横に動かせることを、表の右端の影と一言で知らせる ══════════ */
T("A10cmp",()=>{
  const _rc=renderCmp;
  renderCmp=function(list){ _rc.apply(this,arguments);
    T("cmpHint",()=>list.querySelectorAll(".cmpwrap").forEach(w=>{
      const box=document.createElement("div"); box.className="modcmp"; w.before(box); box.appendChild(w);
      const fade=document.createElement("div"); fade.className="mc-fade"; fade.setAttribute("aria-hidden","true"); box.appendChild(fade);
      const hint=document.createElement("div"); hint.className="mc-hint"; hint.setAttribute("aria-hidden","true"); hint.textContent="横に動かせます"; box.appendChild(hint);
      const upd=()=>{ const more=w.scrollWidth-w.clientWidth-w.scrollLeft>4; box.classList.toggle("more",more); if(w.scrollLeft>8) box.classList.add("moved"); };
      w.addEventListener("scroll",upd,{passive:true}); requestAnimationFrame(upd); })); };
});

/* 最初の画面を、足した部品つきで描き直す */
T("first",()=>{ renderChips(); rerender(); });
})();