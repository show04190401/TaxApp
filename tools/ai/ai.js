/* ════════════════════════════════════════════════════════════════════
   理論アプリ AI解説（法人税・消費税のオフライン版。2026-12-04〜）
   ・起動画面（index.html）が、アプリ本体（app.bin を開いたもの）のあとに読み込む。本体の関数を包み直して、
     問題カードに「AIの解説」を、設定に「AI解説」の欄を足す。ここで失敗しても本体は動く。
   ・Claude API を端末から直接呼ぶ。APIキーは設定で入れ、この端末の localStorage（tax-ai-key）にだけ置く
     （リポジトリにもアプリ本体にも入れない）。
   ・お金の守り：
       1) 本当の歯止めは Claude Console の側。Maxプランの月のクレジットだけの組織なら、使い切ると API が
          「credit balance is too low」で止まり、請求は起きない（クレジットの購入・自動チャージをしない限り）。
       2) アプリの側でも、月の上限（標準 $90。法人税・消費税の合計）を超えそうなら呼ばない。
       3) 一度作った解説はこの端末に控え（IndexedDB）、もう一度開くときは API を呼ばない。
   ════════════════════════════════════════════════════════════════════ */
(function(){
"use strict";
const AI=window.TAXAI={v:"2026-12-04",err:[]};
const T=(name,fn)=>{ try{ return fn(); }catch(e){ AI.err.push(name+": "+(e&&e.message)); try{ console.warn("AI "+name,e); }catch(_){} } };
if(typeof card!=="function"||typeof render!=="function"||typeof state!=="object") return;

const APP=(window.MOD&&MOD.cfg&&MOD.cfg.app)||(/\/(hojin|shohi|sozoku)\//.exec(location.pathname)||[])[1]||"";
const NAME=(window.MOD&&MOD.cfg&&MOD.cfg.name)||({hojin:"法人税",shohi:"消費税",sozoku:"相続税"})[APP]||"";
const LAW=NAME+"法";

/* ── 端末に置くもの（同じ github.io の中の3本で共通） ── */
const K_KEY="tax-ai-key", K_CONF="tax-ai-conf", K_USE="tax-ai-usage";
const MODELS={
  sonnet:{id:"claude-sonnet-5-5",label:"くわしい（Sonnet 5.5）",inp:2,out:10},     // 1M トークンあたりのドル（2026-12 時点）
  haiku:{id:"claude-haiku-5-5",label:"速い・安い（Haiku 5.5）",inp:0.10,out:0.50},
};
const CAPS=[10,30,50,90];
const MAXTOK=1600;
const ls={ get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }, set(k,v){ try{ localStorage.setItem(k,v); return true; }catch(e){ return false; } }, del(k){ try{ localStorage.removeItem(k); }catch(e){} } };
function conf(){ let c={}; try{ c=JSON.parse(ls.get(K_CONF)||"{}")||{}; }catch(e){} if(!MODELS[c.model]) c.model="sonnet"; if(!CAPS.includes(+c.cap)) c.cap=90; return c; }
function setConf(p){ ls.set(K_CONF,JSON.stringify(Object.assign(conf(),p))); }
function apiKey(){ return (ls.get(K_KEY)||"").trim(); }
const monthKey=()=>{ const d=new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"); };
function usage(){ let u=null; try{ u=JSON.parse(ls.get(K_USE)||"null"); }catch(e){} if(!u||u.m!==monthKey()) u={m:monthKey(),usd:0,n:0}; return u; }
function addUsage(usd){ const u=usage(); u.usd=Math.round((u.usd+usd)*1e6)/1e6; u.n++; ls.set(K_USE,JSON.stringify(u)); return u; }
const costOf=(m,i,o)=>(i*m.inp+o*m.out)/1e6;
const usd=x=>x>0&&x<0.01?"$0.01未満":"$"+x.toFixed(2);
const yen=x=>{ const y=x*150; return y<1?"1円未満":"約"+Math.round(y)+"円"; };

/* ── 解説の控え（IndexedDB。使えない端末では、開いているあいだだけ覚える） ── */
const MEM=new Map();
let dbp=null;
function db(){ if(dbp) return dbp;
  dbp=new Promise(res=>{ try{ const r=indexedDB.open("tax-ai",1); r.onupgradeneeded=()=>r.result.createObjectStore("ex"); r.onsuccess=()=>res(r.result); r.onerror=()=>res(null); }catch(e){ res(null); } });
  return dbp; }
async function cacheGet(k){ if(MEM.has(k)) return MEM.get(k); const d=await db(); if(!d) return null;
  return new Promise(res=>{ try{ const r=d.transaction("ex").objectStore("ex").get(k); r.onsuccess=()=>res(r.result||null); r.onerror=()=>res(null); }catch(e){ res(null); } }); }
async function cachePut(k,v){ MEM.set(k,v); const d=await db(); if(!d) return;
  try{ d.transaction("ex","readwrite").objectStore("ex").put(v,k); }catch(e){} }
async function cacheClear(){ MEM.clear(); const d=await db(); if(!d) return;
  await new Promise(res=>{ try{ const t=d.transaction("ex","readwrite"); t.objectStore("ex").clear(); t.oncomplete=res; t.onerror=res; }catch(e){ res(); } }); }

/* ── 問題の中身を、AI に渡す文にする ── */
const S=(x,n)=>{ x=String(x==null?"":x); return x.length>n?x.slice(0,n)+"…":x; };
function plain(q){ const o={};
  for(const k of Object.keys(q||{})){ if(k==="id"||k.startsWith("_")) continue; const v=q[k];
    if(v==null||typeof v==="function") continue;
    if(typeof v==="object"){ try{ const j=JSON.stringify(v); if(j.length<=3000) o[k]=v; }catch(e){} } else o[k]=v; }
  return o; }
function modeLabel(m){ try{ if(typeof MODE_LABEL!=="undefined"&&MODE_LABEL[m]) return MODE_LABEL[m]; }catch(e){} return ({tf:"正誤",mc:"選択",cloze:"暗記（穴埋め）",dict:"記述"})[m]||m||""; }
function ptOf(p){ try{ return (typeof PT!=="undefined"&&PT[p])||""; }catch(e){ return ""; } }
function fb(q){ try{ return typeof fbBody==="function"?String(fbBody(q)||""):""; }catch(e){ return ""; } }
function contextOf(q,el){
  const L=[];
  L.push(`形式：${modeLabel(q.mode)}`);
  if(q.pid) L.push(`規定：問題${q.pid}　${ptOf(q.pid)}`);
  if(q.mode==="cloze"&&q.pid){
    let qs=[]; try{ qs=DATA.cloze.filter(x=>x.pid===q.pid); }catch(e){}
    L.push("この規定の本文（アプリのデータ。空欄の記号が入っていることがあります）：");
    L.push(S(qs.map(x=>JSON.stringify(plain(x))).join("\n"),9000));
  } else {
    L.push("問題のデータ（アプリの内部の形式）："+S(JSON.stringify(plain(q)),5000));
    const f=fb(q); if(f) L.push("アプリにある解説："+S(f,2500));
    if(q.mode==="tf") L.push("（正誤の問題では a が true なら「正しい（○）」、false なら「誤り（×）」が正解です）");
  }
  if(el){ const cl=el.cloneNode(true); cl.querySelectorAll(".aiw,button,svg").forEach(x=>x.remove());
    const t=S((cl.textContent||"").replace(/\n{3,}/g,"\n\n").trim(),2500); if(t) L.push("画面に出ている内容："+t); }
  return L.join("\n");
}
const SYS=()=>`あなたは税理士試験の「${LAW}」の理論を教える、経験ゆたかな講師です。受験生が学習アプリで解いている問題や、暗記している規定（理論）について解説します。
決まりごと：
・やさしい日本語の、ですます調で書きます。専門用語は使ってよいですが、初めて出るところで短く言いかえます。
・形は次のとおりです（見出しは【】で書き、Markdown の # や ** は使いません。箇条書きは「・」で始めます）。
  【ひとことで】1〜2文で、何を定めた規定か・この問題の答えとその決め手。
  【ポイント】大事な要件・数字・例外を、箇条書きで3〜5つ。
  【なぜそうなっているか】制度の趣旨・理由を短く。
  【まちがえやすい点】似た規定との違い、ひっかけになりやすいところ。
  【覚え方のコツ】理論暗記の実戦的なコツを1〜2つ。
・全体で 700〜1100字くらいにします。
・条文・通達の番号は、確かなときだけ書きます。あやふやなら番号は書かずに内容で説明します。
・税制改正で変わった点があれば短く触れます。アプリの問題文や答えが、今の法令と合っていないと思われるときは、そのことをはっきり書きます。
・問題の文をそのまま長く書き写さないでください。`;

/* ── Claude API を呼ぶ（流しながら受け取る） ── */
class AiErr extends Error{ constructor(kind,msg){ super(msg||kind); this.kind=kind; } }
async function callClaude(messages,onText){
  const key=apiKey(); if(!key) throw new AiErr("nokey");
  if(navigator.onLine===false) throw new AiErr("offline");
  const c=conf(), m=MODELS[c.model];
  const inEst=Math.ceil(JSON.stringify(messages).length*1.1+SYS().length);   // 日本語は1文字1トークン前後。多めに見る
  const worst=costOf(m,inEst,MAXTOK), u=usage();
  if(u.usd+worst>c.cap) throw new AiErr("cap");
  let res;
  try{
    res=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{
      "content-type":"application/json","x-api-key":key,"anthropic-version":"2023-06-01",
      "anthropic-dangerous-direct-browser-access":"true"},
      body:JSON.stringify({model:m.id,max_tokens:MAXTOK,stream:true,system:SYS(),messages})});
  }catch(e){ throw new AiErr("net"); }
  if(!res.ok){
    let body=""; try{ body=await res.text(); }catch(e){}
    let msg=""; try{ msg=(JSON.parse(body).error||{}).message||""; }catch(e){ msg=body; }
    if(/credit balance/i.test(msg)) throw new AiErr("credit");
    if(res.status===401||res.status===403) throw new AiErr("auth",msg);
    if(res.status===429) throw new AiErr("rate",msg);
    if(res.status===529||res.status>=500) throw new AiErr("busy",msg);
    throw new AiErr("http",res.status+" "+msg);
  }
  let text="", inT=0, outT=0, stop="";
  const rd=res.body.getReader(), dec=new TextDecoder(); let buf="";
  const handle=line=>{ if(!line.startsWith("data:")) return; let ev; try{ ev=JSON.parse(line.slice(5).trim()); }catch(e){ return; }
    if(ev.type==="message_start"&&ev.message&&ev.message.usage){ inT=+ev.message.usage.input_tokens||0; outT=+ev.message.usage.output_tokens||0; }
    else if(ev.type==="content_block_delta"&&ev.delta&&ev.delta.type==="text_delta"){ text+=ev.delta.text; onText&&onText(text); }
    else if(ev.type==="message_delta"){ if(ev.usage&&ev.usage.output_tokens!=null) outT=+ev.usage.output_tokens; if(ev.delta&&ev.delta.stop_reason) stop=ev.delta.stop_reason; }
    else if(ev.type==="error"){ const em=(ev.error&&ev.error.message)||""; throw new AiErr(/credit balance/i.test(em)?"credit":/overload/i.test(em)?"busy":"http",em); } };
  try{
    for(;;){ const {done,value}=await rd.read(); if(done) break; buf+=dec.decode(value,{stream:true});
      let i; while((i=buf.indexOf("\n"))>=0){ const ln=buf.slice(0,i).replace(/\r$/,""); buf=buf.slice(i+1); handle(ln); } }
    if(buf) handle(buf.trim());
  }catch(e){ if(e instanceof AiErr) throw e; throw new AiErr("net"); }
  finally{ if(inT||outT) addUsage(costOf(m,inT,outT)); }
  return {text,cost:costOf(m,inT,outT),model:c.model,stop};
}
function errText(e){
  const k=e&&e.kind;
  if(k==="nokey") return "AI解説を使うには、設定 →「AI解説」で APIキーを入れてください。";
  if(k==="offline") return "いまは通信できません。AI解説は通信できるときに使えます（一度作った解説は、通信がなくても見られます）。";
  if(k==="cap") return `今月のAI解説が、アプリで決めた上限（${usd(conf().cap)}）に近づいたので止めています。来月になると使えます（設定 →「AI解説」で上限を変えられます）。`;
  if(k==="credit") return "今月のAPIクレジットを使い切ったため、次の補充まで使えません。追加の請求はありません。";
  if(k==="auth") return "APIキーが使えませんでした。設定 →「AI解説」で、Claude Console で作ったキーを入れ直してください。";
  if(k==="rate") return "続けて使いすぎたため、少し待ってからもう一度押してください。";
  if(k==="busy") return "AIが混み合っています。少し待ってからもう一度押してください。";
  if(k==="net") return "通信が途中で切れました。もう一度押してください。";
  return "うまくいきませんでした（"+S(e&&e.message,120)+"）。";
}

/* ── 解説の表示（【見出し】と「・」の箇条書きだけを形にする） ── */
const E=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function fmt(t){
  return E(t.replace(/\*\*(.+?)\*\*/g,"$1").replace(/^#+\s*/gm,"")).split("\n").map(l=>{
    const h=/^\s*【([^】]{1,30})】\s*(.*)$/.exec(l);
    if(h) return `<span class="ai-h">${h[1]}</span>`+(h[2]?`<span class="ai-p">${h[2]}</span>`:"");
    if(/^\s*[・\-•]\s*/.test(l)) return `<span class="ai-li">${l.replace(/^\s*[・\-•]\s*/,"")}</span>`;
    return l.trim()?`<span class="ai-p">${l}</span>`:"";
  }).join("");
}

/* ── 問題カードの「AIの解説」 ── */
const ICO='<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16" fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9z"/></svg>';
function keyOf(q){ return APP+"|"+(q.mode==="cloze"&&q.pid?"pid:"+q.pid:q.id)+"|"+conf().model; }
function aiBox(q,el){
  const w=document.createElement("div"); w.className="aiw"; w.dataset.aiq=q.id;
  const what=q.mode==="cloze"&&q.pid?`問題${q.pid}の規定`:"問題";
  w.innerHTML=`<button type="button" class="ai-go">${ICO}<span>AIの解説</span></button><div class="ai-out" hidden aria-live="polite"></div>`;
  const go=w.querySelector(".ai-go"), out=w.querySelector(".ai-out");
  let busy=false;
  const foot=(r,cached)=>`<div class="ai-f"><span class="ai-meta">${cached?"控えから表示（料金はかかっていません）":`${MODELS[r.model]?MODELS[r.model].label.replace(/（.*/,""):""}・${yen(r.cost)}`}</span><span class="ai-acts"><button type="button" class="ai-b" data-a="again">別の説明</button><button type="button" class="ai-b" data-a="ask">質問する</button><button type="button" class="ai-b" data-a="close">閉じる</button></span></div><form class="ai-ask" hidden><textarea rows="2" maxlength="400" placeholder="${E(what==="問題"?"この問題":what)}について聞きたいこと（例：○○との違いは？）"></textarea><button type="submit" class="ai-b pri">送る</button></form><div class="ai-qa"></div>`;
  function bind(r){
    out.querySelectorAll("[data-a]").forEach(b=>b.onclick=()=>{ const a=b.dataset.a;
      if(a==="close"){ out.hidden=true; go.hidden=false; go.setAttribute("aria-expanded","false"); }
      else if(a==="again") run(true);
      else if(a==="ask"){ const f=out.querySelector(".ai-ask"); f.hidden=!f.hidden; if(!f.hidden) f.querySelector("textarea").focus(); } });
    const f=out.querySelector(".ai-ask");
    f.onsubmit=async ev=>{ ev.preventDefault(); const ta=f.querySelector("textarea"), qtext=ta.value.trim(); if(!qtext||busy) return;
      busy=true; const qa=out.querySelector(".ai-qa"); const item=document.createElement("div"); item.className="ai-qi";
      item.innerHTML=`<div class="ai-you">${E(qtext)}</div><div class="ai-ans"><span class="ai-wait">考えています…</span></div>`; qa.appendChild(item);
      const ans=item.querySelector(".ai-ans"); ta.value="";
      try{ const r2=await callClaude([{role:"user",content:`以下の${what}について解説しました。\n\n${contextOf(q,el)}\n\n【あなたの解説】\n${r.text}`},{role:"assistant",content:"はい。続けてご質問をどうぞ。"},{role:"user",content:qtext+"\n\n（質問への答えは、見出しなしで 300〜600字くらいで、要点から書いてください）"}],t=>{ ans.innerHTML=fmt(t); });
        ans.innerHTML=fmt(r2.text)+`<div class="ai-meta">${yen(r2.cost)}</div>`; }
      catch(e){ ans.innerHTML=`<span class="ai-err">${E(errText(e))}</span>`; }
      finally{ busy=false; paintUse(); } };
  }
  async function run(fresh){
    if(busy) return; busy=true; go.hidden=true; go.setAttribute("aria-expanded","true"); out.hidden=false;
    const k=keyOf(q);
    try{
      if(!fresh){ const c=await cacheGet(k); if(c&&c.text){ out.innerHTML=`<div class="ai-t">${fmt(c.text)}</div>`+foot(c,true); bind(c); return; } }
      out.innerHTML=`<div class="ai-t"><span class="ai-wait">AIが解説を書いています…</span></div>`;
      const t=out.querySelector(".ai-t");
      const r=await callClaude([{role:"user",content:`以下の${what}を解説してください。\n\n${contextOf(q,el)}`+(fresh?"\n\n（前とは別の角度・別の例えで説明してください）":"")}],s=>{ t.innerHTML=fmt(s); });
      if(r.stop==="max_tokens") r.text+="\n（長くなったため、ここで切れています）";
      out.innerHTML=`<div class="ai-t">${fmt(r.text)}</div>`+foot(r,false); bind(r);
      cachePut(k,{text:r.text,model:r.model,cost:r.cost,at:Date.now()});
    }catch(e){
      out.innerHTML=`<div class="ai-t"><span class="ai-err">${E(errText(e))}</span></div><div class="ai-f"><span></span><span class="ai-acts">${e.kind==="nokey"||e.kind==="auth"||e.kind==="cap"?'<button type="button" class="ai-b" data-a="set">設定を開く</button>':""}<button type="button" class="ai-b" data-a="close">閉じる</button></span></div>`;
      out.querySelectorAll("[data-a]").forEach(b=>b.onclick=()=>{ if(b.dataset.a==="set") openSettings(); else { out.hidden=true; go.hidden=false; } });
    }finally{ busy=false; paintUse(); }
  }
  go.onclick=()=>run(false);
  return w;
}
function openSettings(){ T("openSettings",()=>{
  const b=[...document.querySelectorAll("button,a")].find(x=>/設定/.test((x.getAttribute("aria-label")||"")+(x.title||"")+(x.textContent||"").trim().slice(0,4)));
  if(b) b.click(); else { try{ toast("右上の「設定」→「AI解説」で設定してください"); }catch(e){} return; }
  setTimeout(()=>{ const s=document.getElementById("ai-set"); if(s) s.scrollIntoView({behavior:"smooth",block:"start"}); },300); }); }
function wantBox(q,ctx){
  if(!q||!q.id) return false;
  if(q.mode!=="cloze") return true;
  // 暗記：規定の最後のカードにだけ出す（規定ごとにまとめて解説する）
  if(ctx===""&&state.memLast instanceof Set) return state.memLast.has(q.id);
  if(ctx==="r|"&&Array.isArray(state.review)){ const ids=state.review, i=ids.indexOf(q.id);
    return i>=0&&!ids.slice(i+1).some(id=>{ const x=typeof byId==="function"&&byId(id); return x&&x.mode==="cloze"&&x.pid===q.pid; }); }
  return true;
}
T("card",()=>{
  const _card=card;
  card=function(q,no,ctx){ const el=_card.apply(this,arguments);
    T("box",()=>{ if(el&&el.appendChild&&wantBox(q,ctx)) el.appendChild(aiBox(q,el)); });
    return el; };
});

/* ── 設定の「AI解説」 ── */
function paintUse(){ const u=usage(), c=conf(); document.querySelectorAll(".ai-use").forEach(x=>{ x.textContent=`今月（${u.m.replace("-","年")}月）：${usd(u.usd)}（${u.n}回）／ アプリの上限 ${usd(c.cap)}`; }); }
function settingsHtml(){
  const k=apiKey(), c=conf();
  const seg=(name,cur,items)=>`<div class="ai-seg" role="group">${items.map(([v,l])=>`<button type="button" class="ai-sb" data-ak="${name}" data-av="${v}" aria-pressed="${String(cur)===String(v)}">${l}</button>`).join("")}</div>`;
  return `<section class="settings ai-set" id="ai-set"><h2>AI解説</h2>
  <p class="ai-sd">問題カードの「AIの解説」を押すと、Claude（AI）がその問題・規定を解説します。Maxプランに付いている毎月のAPIクレジットを使います。</p>
  <div class="ai-row"><div class="ai-st">APIキー</div><div class="ai-sd">${k?`入っています（…${E(k.slice(-4))}）`:"まだ入っていません。Claude Console（platform.claude.com）の「API Keys」で、クレジットをリンクした組織のキーを作って貼り付けます。"}</div>
    <form class="ai-keyf"><input type="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="sk-ant-…" aria-label="APIキー"><button type="submit" class="ai-b pri">${k?"入れ直す":"保存"}</button>${k?'<button type="button" class="ai-b" data-act="delkey">消す</button>':""}</form>
    <p class="ai-msg" role="status"></p></div>
  <div class="ai-row"><div class="ai-st">AIの種類</div><div class="ai-sd">ふだんは「くわしい」がおすすめです（1回 約2円）。「速い・安い」は1回 1円未満です。</div>${seg("model",c.model,Object.entries(MODELS).map(([v,m])=>[v,m.label]))}</div>
  <div class="ai-row"><div class="ai-st">月の上限（アプリの側）</div><div class="ai-sd">今月この端末で使った額がこれに近づくと、AI解説を止めます（法人税・消費税の合計。毎月1日に0に戻ります）。<br><span class="ai-use"></span></div>${seg("cap",c.cap,CAPS.map(v=>[v,"$"+v]))}</div>
  <div class="ai-row"><div class="ai-st">請求について</div><div class="ai-sd">月のクレジットを使い切ると、APIは次の補充まで止まるだけで、請求は起きません。ただし Claude Console でクレジットを買ったり「自動チャージ（Auto-reload）」をオンにしたりすると、そちらから払われるので、オフのままにしてください。</div></div>
  <div class="ai-row"><div class="ai-st">解説の控え</div><div class="ai-sd">一度作った解説はこの端末に控え、もう一度開くときは料金がかかりません。</div><div class="ai-seg"><button type="button" class="ai-sb" data-act="clear">控えを消す</button></div></div>
  </section>`;
}
function bindSettings(sec){
  paintUse();
  const msg=sec.querySelector(".ai-msg");
  sec.querySelector(".ai-keyf").onsubmit=async ev=>{ ev.preventDefault();
    const inp=sec.querySelector(".ai-keyf input"), v=inp.value.trim();
    if(!/^sk-ant-[A-Za-z0-9_\-]{20,}$/.test(v)){ msg.textContent="「sk-ant-」で始まるキーを貼り付けてください。"; return; }
    msg.textContent="確かめています…";
    try{
      const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"content-type":"application/json","x-api-key":v,"anthropic-version":"2023-06-01","anthropic-dangerous-direct-browser-access":"true"},
        body:JSON.stringify({model:MODELS.haiku.id,max_tokens:1,messages:[{role:"user",content:"ok"}]})});
      let em=""; if(!r.ok){ try{ em=(JSON.parse(await r.text()).error||{}).message||""; }catch(e){} }
      if(r.ok||/credit balance/i.test(em)){
        ls.set(K_KEY,v); inp.value="";
        if(r.ok) try{ const j=await r.json(); if(j.usage) addUsage(costOf(MODELS.haiku,j.usage.input_tokens||0,j.usage.output_tokens||0)); }catch(e){}
        rerenderSet(r.ok?"保存しました。問題カードの「AIの解説」から使えます。":"保存しました（いまはクレジットが残っていないため、補充されてから使えます）。");
      } else if(r.status===401||r.status===403) msg.textContent="このキーは使えませんでした。コピーし直して貼り付けてください。";
      else { ls.set(K_KEY,v); inp.value=""; rerenderSet("保存しました（確かめのときに "+r.status+" が返りました。使えないときは入れ直してください）。"); }
    }catch(e){ msg.textContent="通信できなかったため確かめられませんでした。通信できるときにもう一度保存してください。"; } };
  sec.querySelectorAll("[data-ak]").forEach(b=>b.onclick=()=>{ const k=b.dataset.ak; setConf({[k]:k==="cap"?+b.dataset.av:b.dataset.av});
    sec.querySelectorAll(`[data-ak="${k}"]`).forEach(x=>x.setAttribute("aria-pressed",x===b)); paintUse(); });
  sec.querySelectorAll("[data-act]").forEach(b=>b.onclick=async()=>{
    if(b.dataset.act==="delkey"){ ls.del(K_KEY); rerenderSet("キーを消しました。"); }
    else if(b.dataset.act==="clear"){ await cacheClear(); try{ toast("AI解説の控えを消しました"); }catch(e){} } });
}
function rerenderSet(m){ const old=document.getElementById("ai-set"); if(!old) return; const d=document.createElement("div"); d.innerHTML=settingsHtml(); const sec=d.firstElementChild; old.replaceWith(sec); bindSettings(sec); const g=sec.querySelector(".ai-msg"); if(g) g.textContent=m||""; }
T("settings",()=>{
  if(typeof renderSettings!=="function") return;
  const _rs=renderSettings;
  renderSettings=function(list){ const r=_rs.apply(this,arguments);
    T("settingsAI",()=>{ const host=list&&list.querySelectorAll?list:document.getElementById("list"); if(!host||host.querySelector("#ai-set")) return;
      const secs=host.querySelectorAll("section.settings"), d=document.createElement("div"); d.innerHTML=settingsHtml(); const sec=d.firstElementChild;
      if(secs.length) secs[0].after(sec); else host.appendChild(sec);
      bindSettings(sec); });
    return r; };
});

/* ── 見た目 ── */
T("css",()=>{ const st=document.createElement("style"); st.id="ai-css"; st.textContent=`
.aiw [hidden],.ai-set [hidden]{display:none!important}
.aiw{margin-top:12px;border-top:1px dashed var(--line,#ccc);padding-top:10px}
.ai-go{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:13.5px;font-weight:700;color:var(--accent,#B5534E);background:var(--accent-soft,transparent);border:1px solid color-mix(in srgb,var(--accent,#B5534E) 35%,transparent);border-radius:999px;padding:7px 14px;min-height:36px;cursor:pointer}
.ai-go:active{transform:translateY(1px)}
.ai-out{background:var(--surface-2,var(--bg,#f6f3ee));border:1px solid var(--line,#ddd);border-radius:12px;padding:12px 14px;font-size:14.5px;line-height:1.8;color:var(--ink,#222)}
.ai-t{display:grid;gap:2px}
.ai-h{display:block;font-weight:800;color:var(--accent,#B5534E);margin-top:8px;font-size:13.5px;letter-spacing:.03em}
.ai-h:first-child{margin-top:0}
.ai-p{display:block}
.ai-li{display:block;padding-left:1.1em;text-indent:-1.1em}
.ai-li::before{content:"・"}
.ai-wait{color:var(--muted,#777);animation:aiw 1.4s ease-in-out infinite}
@keyframes aiw{50%{opacity:.45}}
@media (prefers-reduced-motion: reduce){.ai-wait{animation:none}}
.ai-err{color:var(--bad,#A4531D);font-weight:700}
.ai-f{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px solid var(--line,#ddd)}
.ai-meta{font-size:11.5px;color:var(--muted,#777)}
.ai-acts{display:flex;gap:6px;flex-wrap:wrap}
.ai-b{font:inherit;font-size:12.5px;font-weight:700;border:1px solid var(--line,#ccc);background:var(--surface,#fff);color:var(--ink,#222);border-radius:8px;padding:6px 10px;min-height:32px;cursor:pointer}
.ai-b.pri{background:var(--accent,#B5534E);color:var(--on-accent,#fff);border-color:transparent}
.ai-ask{display:flex;gap:6px;margin-top:8px;align-items:flex-end}
.ai-ask textarea{flex:1;font:inherit;font-size:16px;line-height:1.5;color:var(--ink,#222);background:var(--surface,#fff);border:1px solid var(--line,#ccc);border-radius:8px;padding:6px 8px;resize:vertical;min-height:44px}
.ai-qi{margin-top:10px}
.ai-you{font-weight:700;font-size:13.5px;background:var(--surface,#fff);border-radius:8px;padding:6px 10px;margin-bottom:4px}
.ai-ans{font-size:14px}
.ai-set h2{margin-bottom:4px}
.ai-set .ai-row{padding:10px 0;border-top:1px solid var(--line,#ddd)}
.ai-st{font-weight:700;font-size:14.5px}
.ai-sd{font-size:13px;color:var(--muted,#666);line-height:1.65;margin:2px 0 6px}
p.ai-sd{margin:4px 0 8px}
.ai-use{color:var(--ink,#222);font-weight:700}
.ai-keyf{display:flex;gap:6px;flex-wrap:wrap}
.ai-keyf input{flex:1 1 180px;min-width:0;font:inherit;font-size:16px;color:var(--ink,#222);background:var(--surface-2,var(--bg,#f6f3ee));border:1px solid var(--line,#ccc);border-radius:8px;padding:8px 10px}
.ai-msg{font-size:12.5px;color:var(--accent,#B5534E);min-height:1em;margin:6px 0 0}
.ai-seg{display:flex;gap:6px;flex-wrap:wrap}
.ai-sb{font:inherit;font-size:13px;font-weight:700;border:1px solid var(--line,#ccc);background:var(--surface,#fff);color:var(--ink,#222);border-radius:999px;padding:6px 12px;min-height:34px;cursor:pointer}
.ai-sb[aria-pressed="true"]{background:var(--accent,#B5534E);color:var(--on-accent,#fff);border-color:transparent}
`; document.head.appendChild(st); });

/* 足した部品つきで描き直す */
T("first",()=>{ const y=window.scrollY; render(); window.scrollTo(0,y); });
AI.callClaude=callClaude; AI.usage=usage; AI.conf=conf;
})();
