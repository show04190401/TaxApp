// 画面ごとのスクリーンショット（改善前・改善後の比較用）
// 使い方: node shots.js <variant(before|after)> <app> <outdir> [mobile|pc|both]
const { chromium } = require('playwright');
const fs = require('fs');
const [variant, app, outdir, which = 'both'] = process.argv.slice(2);
const BASE = 'http://127.0.0.1:8765/' + variant + '/' + app + '/index.html';
const KEYS = { sozoku: 'sozoku-drill-v1', shohi: 'shohi-drill-v1', hojin: 'hojin-drill-v1' };

// 学習の記録の見本（決まった乱数で作る。改善前・改善後で同じ中身）
const SEED = (KEY) => {
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const now = Date.now(), DAYMS = 86400000; const st = { v: 2, mistakes: {}, notes: {}, answered: {}, daily: {}, dd: {}, memo: {}, rounds: {}, settings: Object.assign({}, DEFAULT_SETTINGS), missReset: 1, course: {} };
  const dk = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const dev = {}; for (let i = 0; i < 150; i++) { if (rnd() < 0.72) dev[dk(now - i * DAYMS)] = Math.floor(rnd() * 70) + 3; }
  st.dd = { dseed: dev }; for (const k in dev) st.daily[k] = dev[k];
  ['tf', 'mc', 'dict'].forEach(m => (DATA[m] || []).forEach((q, i) => { if (rnd() < 0.45) { const ok = rnd() < 0.7; const at = now - Math.floor(rnd() * 40) * DAYMS; st.answered[q.id] = { r: ok ? 'ok' : 'ng', at, box: ok ? 2 : 0, due: at + (ok ? 7 : 1) * DAYMS }; if (!ok) st.mistakes[q.id] = { n: 1 + Math.floor(rnd() * 3), last: at, resolved: false, prev: { at, pick: 0 } }; } if (rnd() < 0.03) st.notes[q.id] = { memo: '', at: now - i * 1000 }; }));
  Object.keys(PT).forEach((p, i) => { if (rnd() < 0.55) { const n = 1 + Math.floor(rnd() * 3); st.rounds[p] = [...Array(n)].map((_, k) => now - (60 - k * 12 - Math.floor(rnd() * 5)) * DAYMS); } });
  return JSON.stringify(st);
};

async function run(kind) {
  const b = await chromium.launch();
  const ctx = kind === 'mobile'
    ? await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
    : await b.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8765/')) r.continue(); else r.abort(); });
  await p.goto(BASE); await p.waitForTimeout(1500);
  await p.evaluate(([k, src]) => { localStorage.setItem(k, (0, eval)('(' + src + ')')(k)); localStorage.setItem(k + '-dev', 'dshot'); }, [KEYS[app], SEED.toString()]);
  await p.goto(BASE); await p.waitForTimeout(2500);
  const dir = `${outdir}/${kind}`; fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  const shot = async (name) => { n++; await p.waitForTimeout(700); await p.screenshot({ path: `${dir}/${String(n).padStart(2, '0')}-${name}.png` }); };
  const click = async (sel) => { const el = await p.$(sel); if (!el) { errs.push('no ' + sel); return false; } try { await el.click({ timeout: 5000 }); } catch (e) { errs.push('click ' + sel + ': ' + e.message.split('\n')[0]); return false; } await p.waitForTimeout(600); return true; };
  const home = async () => { await p.evaluate(() => { const h = document.querySelector('#homebtn'); if (h && !h.hidden) h.click(); }); await p.waitForTimeout(500); };
  if (await p.$('#lbget')) { await shot('login-bonus'); await p.click('#lbget'); await p.waitForTimeout(800); }
  await shot('home');
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await shot('home-bottom'); await p.evaluate(() => window.scrollTo(0, 0));
  if (await p.$('.modtoday:not(.zero)')) { await click('.modtoday'); await shot('today-review'); await home(); }
  // テキスト → 章 → 暗記
  await click('[data-go="cloze"]'); await shot('text-chapters');
  await click('.menurow[data-ch="1"]'); await shot('cloze-top');
  await p.evaluate(() => { const m = document.querySelector('.memdone'); if (m) m.scrollIntoView({ block: 'center' }); }); await shot('cloze-end');
  await p.evaluate(() => { const b = document.querySelector('.blank'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } }); await shot('cloze-blank-open');
  await home();
  // 問題集
  await click('[data-go="qmenu"]'); await shot('qmenu');
  await click('[data-m="tf"]'); await shot('tf-chapters');
  await click('.menurow[data-ch="1"]'); await shot('tf-list');
  await p.evaluate(() => { const o = document.querySelector('.q .opt'); if (o) { o.scrollIntoView({ block: 'center' }); o.click(); } }); await shot('tf-answered');
  await home(); await click('[data-go="qmenu"]'); await click('[data-m="dict"]'); await click('.menurow[data-ch="1"]');
  await p.evaluate(() => { const t = document.querySelector('.dictbox'); if (t) { t.value = 'テスト入力'; t.dispatchEvent(new Event('input')); } const c = document.querySelector('[data-act="check"]'); if (c) c.click(); }); await shot('dict-checked');
  await home(); await click('[data-go="qmenu"]');
  if (await click('[data-m="kaisei"]')) await shot('kaisei');
  await home(); await click('[data-go="qmenu"]'); await click('[data-m="miss"]'); await shot('miss');
  // 学習
  await home(); await click('[data-go="stats"]'); await shot('stats-rec');
  const tabs = await p.$$('.settabs .settab'); for (let i = 1; i < tabs.length; i++) { const t = (await p.$$('.settabs .settab'))[i]; await t.click({ timeout: 5000 }).catch(e => errs.push('tab')); await p.waitForTimeout(500); await shot('stats-tab' + i); }
  // 設定
  await home(); await click('#gear'); await shot('settings-0');
  const st = await p.$$('.settabs .settab'); for (let i = 1; i < st.length; i++) { const t = (await p.$$('.settabs .settab'))[i]; await t.click({ timeout: 5000 }).catch(e => errs.push('stab')); await p.waitForTimeout(400); await shot('settings-' + i); }
  // コース
  await home(); await click('[data-go="course"]'); await p.waitForTimeout(800); await shot('course-path');
  for (const ct of ['quest', 'ach', 'shop']) { if (await click(`.csnavb[data-ct="${ct}"]`)) await shot('course-' + ct); }
  // 比べ表（相続・消費）
  await home(); await click('[data-go="cloze"]'); if (await click('[data-cmp="1"]')) await shot('cmp');
  fs.writeFileSync(`${dir}/errors.txt`, errs.join('\n'));
  console.log(variant, app, kind, 'shots', n, 'errors', errs.length, errs.slice(0, 5));
  await b.close();
}
(async () => { for (const k of (which === 'both' ? ['mobile', 'pc'] : [which])) await run(k); })();
