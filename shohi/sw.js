// オフライン用：アプリのファイルを端末に保存し、通信がなくても開けるようにする
const VERSION="20261204-ca9faa174a";
const PREFIX="riron-shohi-";
const CACHE=PREFIX+VERSION;
const VCACHE=PREFIX+"voice";  // 録音の声（版が変わっても残す。古いファイルはアプリの側で消す）
const CTL=PREFIX+"ctl";      // 「新しい版を受け取る」の合図（go）と、合図を待つ版になった印（gate）
const FILES=["./","index.html","app.bin","key.json","manifest.webmanifest","icon3-180.png","icon3-192.png","icon3-512.png","ai.js"];
// 2026-12-01 ユーザーの要望「新しい版は Wi-Fi のときだけ」：iPhone・iPad では Wi-Fi か携帯回線かを見分けられないので、
// すでに入っている版があるときは、設定の「新しい版を確認する」を押したとき（15分以内の合図）だけ受け取る。
// はじめて入れるとき・合図を待たない前の版からの切りかえ（gate の印がない）は、今までどおり受け取る。
self.addEventListener("install",e=>{
  e.waitUntil((async()=>{
    const ks=await caches.keys();
    const old=ks.some(k=>k.startsWith(PREFIX)&&k!==CACHE&&k!==VCACHE&&k!==CTL);
    const ctl=await caches.open(CTL);
    if(old&&await ctl.match("gate")){
      const m=await ctl.match("go"), t=m?Number(await m.text()):0;
      if(!(t>0&&Date.now()-t<15*60*1000)) throw new Error("wait");
    }
    try{ const c=await caches.open(CACHE); await c.addAll(FILES.map(f=>new Request(f,{cache:"reload"}))); }
    catch(err){ await caches.delete(CACHE); throw err; }
    await ctl.delete("go"); await ctl.put("gate",new Response("1"));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(PREFIX)&&k!==CACHE&&k!==VCACHE&&k!==CTL).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",e=>{
  const r=e.request;
  if(r.method!=="GET") return;
  const u=new URL(r.url);
  if(u.origin!==location.origin) return;
  if(r.mode==="navigate"){
    e.respondWith(caches.open(CACHE).then(c=>c.match("./")).then(m=>m||fetch(r)).catch(()=>fetch(r)));
    return;
  }
  if(u.pathname.includes("/voice/")){
    e.respondWith(caches.open(VCACHE).then(c=>c.match(r,{ignoreSearch:true}).then(m=>m||fetch(r).then(res=>{ if(res.ok) c.put(r,res.clone()); return res; }))));
    return;
  }
  e.respondWith(caches.open(CACHE).then(c=>c.match(r,{ignoreSearch:true})).then(m=>m||fetch(r)));
});
