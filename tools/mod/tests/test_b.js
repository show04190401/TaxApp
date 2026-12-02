// A3〜A10・B4〜B6・C1 の動きを確かめる（読み上げは、すぐ読み終わる偽物に置きかえる）
const { chromium } = require('playwright');
const app = process.argv[2] || 'shohi';
const URL = `http://127.0.0.1:8765/after/${app}/index.html`;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + app + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    window.__spoken = [];
    const ss = window.speechSynthesis;
    ss.speak = function (u) { window.__spoken.push(u.text); setTimeout(() => { try { u.onstart && u.onstart(); u.onend && u.onend(); } catch (e) {} }, 2); };
    ss.cancel = function () {};
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:8765/') ? r.continue() : r.abort());
  await p.goto(URL); await p.waitForTimeout(1500);
  await p.evaluate(() => { const g = document.querySelector('#lbget'); if (g) g.click(); });
  // A3（法人税）
  if (app === 'hojin') {
    const r = await p.evaluate(() => ({ sample: /内国法人は、各事業年度終了の日/.test(sampleSpeak.toString()), yomi: !/皇位|皇嗣|霊びょう|入漁権/.test(normSpeech.toString() + fixReading.toString()) }));
    ok(r.sample, 'A3 sample sentence is corporate tax'); ok(r.yomi, 'A3 inheritance-tax readings removed');
  }
  // A5
  ok(await p.evaluate(() => { const e = new Error('app'); e.app = 'hojin-riron'; const m = backupError(e); const e2 = new Error('app'); e2.app = 'fp2-gakka'; return (MOD.cfg.app === 'hojin-riron' ? /このアプリの記録ではない/.test(m) : /法人税のアプリ/.test(m)) && /FP2級/.test(backupError(e2)); }), 'A5 backupError names the app');
  // A6（法人税：理論個別・理論総合をリセットに出さない）
  const a6 = await p.evaluate(() => { openMode('settings'); const t = document.getElementById('list').textContent; return { kob: /理論個別をリセット/.test(t), sog: /理論総合をリセット/.test(t), hasKob: DATA.kob ? DATA.kob.length : 0 }; });
  ok(a6.hasKob ? a6.kob : !a6.kob, 'A6 reset rows follow data');
  // A9（消費税）
  if (app === 'shohi') ok(await p.evaluate(() => Object.keys(REC).length === 0), 'A9 REC is empty');
  // A7（相続税）
  if (app === 'sozoku') ok(await p.evaluate(() => typeof renderOps === 'function' && typeof diffBreaks === 'function' && typeof ptsBox === 'function' && typeof diffHtml === 'undefined'), 'A7 dictation uses diffBreaks/renderOps/ptsBox');
  // 記述の答え合わせ（差分の表示まで）
  ok(await p.evaluate(() => { setNav('home'); openMode('dict'); openChapter(1); const c = document.querySelector('.q[data-id^="dict:"]'); if (!c) return false; c.querySelector('textarea').value = 'テスト'; c.querySelector('[data-act="check"]').click(); return !!c.querySelector('.difftext'); }), 'dict check renders diff');
  // A8：連続再生で次の規定へ
  const a8 = await p.evaluate(async () => {
    store.settings = touchSettings({ autoNext: 'on', tts: 'device' }); persist();
    const pids = [...new Set(DATA.cloze.map(q => q.pid).filter(Boolean))].sort(csPidCmp);
    const pid = pids[0]; setNav('home'); openMode('cloze'); openChapter(+pid.split('-')[0]); state.sec = pid; render();
    for (let i = 0; i < 30 && document.querySelector('#list .lazymark'); i++) { document.querySelector('#list .lazymark').scrollIntoView(); await new Promise(r => setTimeout(r, 120)); }
    const cards = [...document.querySelectorAll('.q[data-id^="cloze:"]')]; const last = cards[cards.length - 1];
    window.__spoken = []; speakCard(last, byId(last.dataset.id));
    for (let i = 0; i < 60 && state.sec === pid; i++) await new Promise(r => setTimeout(r, 500));
    const sec = state.sec; const nq = DATA.cloze.find(q => q.pid === sec); stopSpeak();
    return { from: pid, to: sec, speaking: window.__spoken.length > 0 && !!nq };
  });
  ok(a8.to !== a8.from && a8.speaking, `A8 autoNext moved ${a8.from} -> ${a8.to}`);
  // B5：操作帯
  const b5 = await p.evaluate(() => { const band = document.getElementById('modband'); if (!band || band.hidden) return { band: false };
    const s0 = state.sec; band.querySelector('[data-band="show"]').click(); const open = [...document.querySelectorAll('#list .blank')].every(x => x.classList.contains('open'));
    band.querySelector('[data-band="hide"]').click(); const hid = [...document.querySelectorAll('#list .blank')].every(x => !x.classList.contains('open'));
    band.querySelector('[data-band="next"]').click(); const s1 = state.sec; band.querySelector('[data-band="prev"]').click();
    return { band: true, open, hid, next: s1 !== s0, back: state.sec === s0 }; });
  for (const k in b5) ok(b5[k], 'B5 ' + k);
  // B5：左へスワイプで次の規定
  const s0 = await p.evaluate(() => state.sec);
  const box = await p.evaluate(() => { const r = document.querySelector('#list .qtext').getBoundingClientRect(); return { x: r.left + r.width * 0.8, y: r.top + 20 }; });
  await p.evaluate(({ x, y }) => { const t = document.querySelector('#list .qtext'); const mk = (cx) => new Touch({ identifier: 1, target: t, clientX: cx, clientY: y });
    t.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(x)], changedTouches: [mk(x)] }));
    t.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(x - 160)] })); }, box);
  ok(await p.evaluate(s => state.sec !== s, s0), 'B5 swipe left goes to next provision');
  // B6：穴埋めの押せる範囲
  ok(await p.evaluate(() => { const bl = document.querySelector('#list .qtext .blank'); return bl && parseFloat(getComputedStyle(bl, '::after').height) >= 44; }), 'B6 blank hit area >= 44px');
  // B4：正誤の聞き流し
  const b4 = await p.evaluate(async () => { setNav('home'); openMode('tf'); openChapter(1); const btn = document.getElementById('mod-listen'); if (!btn) return { btn: false };
    store.settings = touchSettings({ listenGap: 1 }); window.__spoken = []; btn.click(); for (let i = 0; i < 60 && !/第2問/.test(window.__spoken.join("|")); i++) await new Promise(r => setTimeout(r, 500)); const n = window.__spoken.length, said = window.__spoken.join('|'); const on = MOD.listen && state.speakingId; stopSpeak();
    return { btn: true, spoke: n > 3, answer: /正解は/.test(said), moved: /第2問/.test(said) }; });
  for (const k in b4) ok(b4[k], 'B4 ' + k);
  ok(await p.evaluate(() => { const ms = navigator.mediaSession; return !!(ms && ms.metadata && /理論/.test(ms.metadata.artist)); }), 'B4 MediaSession metadata set');
  // A10：知らせが画面の半分で折れない
  const a10 = await p.evaluate(async () => { toast('解決済みにしました（問題1-1〔1〕）。このあとも続けて答えられます'); await new Promise(r => setTimeout(r, 400)); const t = document.getElementById('toast'); const r = t.getBoundingClientRect(); return { w: r.width, vw: innerWidth, h: r.height }; });
  ok(a10.w > a10.vw * 0.6 && a10.h < 70, `A10 toast width ${Math.round(a10.w)}/${a10.vw} height ${Math.round(a10.h)}`);
  // C1：学習カレンダーと見込み
  const c1 = await p.evaluate(() => { setNav('home'); openMode('stats'); state.progTab = 1; render(); return { cal: document.querySelectorAll('.modcal .mc-c').length, fc: !!document.querySelector('.modfc') }; });
  ok(c1.cal > 100, 'C1 calendar cells ' + c1.cal); ok(c1.fc, 'C1 forecast shown');
  // 比べ表のヒント（相続・消費）
  if (app !== 'hojin') ok(await p.evaluate(async () => { setNav('home'); openMode('cmp'); await new Promise(r => setTimeout(r, 300)); return !!document.querySelector('.modcmp .mc-hint'); }), 'A10 compare table hint');
  ok(await p.evaluate(() => MOD.err.length === 0), 'MOD.err empty ' + await p.evaluate(() => MOD.err.join(' | ')));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? `FAILED ${fails}` : 'ALL PASS');
})();
