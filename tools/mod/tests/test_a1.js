// A1（削除の印）・A2（退避）・B1（暗記の復習）の動きを確かめる
const { chromium } = require('playwright');
const app = process.argv[2] || 'shohi';
const URL = `http://127.0.0.1:8765/after/${app}/index.html`;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  // ── 1. 削除の印 ──
  {
    const p = await (await b.newContext()).newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:8765/') ? r.continue() : r.abort());
    await p.goto(URL); await p.waitForTimeout(1500);
    const r = await p.evaluate(async () => {
      const out = {}; const ids = DATA.tf.slice(0, 6).map(q => q.id); const pid = Object.keys(PT)[0];
      const t0 = Date.now() - 10 * DAY;
      ids.forEach((id, i) => { store.notes[id] = { memo: '', at: t0 + i }; });
      ids.forEach((id, i) => { store.answered[id] = { r: 'ok', at: t0 + i, box: 1, due: t0 + 3 * DAY }; });
      store.rounds[pid] = [t0, t0 + DAY];
      persist();
      // 付箋を1枚外す
      delete store.notes[ids[0]]; persist();
      out.tomb = !!(store.del.t.notes && store.del.t.notes[ids[0]]);
      // ほかの端末（古い記録）を合わせても戻らない
      const remote = { app: exportObj().app, v: 2, notes: { [ids[0]]: { memo: 'old', at: t0 } }, answered: {}, mistakes: {}, memo: {}, rounds: { [pid]: [t0, t0 + DAY] }, dd: {}, daily: {} };
      mergeInPlace(loadInto(remote, true)); persist();
      out.noteStaysDeleted = !store.notes[ids[0]];
      // 消したあとにほかの端末で貼り直した付箋（新しい時刻）は残る
      const remote2 = Object.assign({}, remote, { notes: { [ids[0]]: { memo: 're', at: Date.now() + 5 } } });
      mergeInPlace(loadInto(remote2, true)); persist();
      out.newerNoteReturns = !!store.notes[ids[0]] && store.notes[ids[0]].memo === 're';
      // 暗記の回数の取り消し（2回目）→ 合わせても戻らない
      store.rounds[pid] = store.rounds[pid].slice(0, -1); persist();
      mergeInPlace(loadInto(remote, true)); persist();
      out.roundStaysRemoved = store.rounds[pid].length === 1;
      // 付箋を全て外す（設定のリセットと同じ流れ）→ ほかの端末にしかない古い付箋も消える
      snapshot('del-notes'); store.notes = {}; persist();
      out.wipeMark = !!store.del.t.notes['*'];
      const remote3 = Object.assign({}, remote, { notes: { [ids[3]]: { memo: '', at: t0 }, [ids[4]]: { memo: 'after', at: Date.now() + 10 } }, rounds: {} });
      mergeInPlace(loadInto(remote3, true)); persist();
      out.wipeOld = !store.notes[ids[3]]; out.wipeKeepsNewer = !!store.notes[ids[4]];
      // 正誤だけのリセット → 「tf:*」の印
      snapshot('del-ans-tf'); DATA.tf.forEach(q => { delete store.answered[q.id]; }); persist();
      out.modeWipe = !!store.del.t.answered['tf:*'];
      mergeInPlace(loadInto(Object.assign({}, remote, { answered: { [ids[1]]: { r: 'ng', at: t0, box: 0, due: t0 } }, rounds: {} }), true)); persist();
      out.ansStaysReset = !store.answered[ids[1]];
      // バックアップから戻す → 消した付箋も戻る（戻した時刻のほうが新しい）
      const snap = { app: exportObj().app, v: 2, notes: { [ids[2]]: { memo: 'snap', at: t0 } }, answered: {}, mistakes: {}, memo: {}, rounds: {}, dd: {}, daily: {} };
      restoreFrom(snap);
      out.restoreRevives = !!store.notes[ids[2]];
      // 書き出しに削除の印と暗記の復習が入る
      const ex = exportObj(); out.exportHasDel = !!ex.del && !!ex.cz && ex.fmt === 3;
      // 保存したものに入っている
      const saved = JSON.parse(localStorage.getItem(KEY)); out.savedHasDel = !!saved.del && saved.fmt === 3;
      // 移行前の控え
      const all = await bkAll(); out.fmtBackup = all.some(r => r.kind === 'fmt' && r.reason === 'fmt3');
      return out;
    });
    for (const k in r) ok(r[k], 'A1 ' + k);
    // 開き直しても、古い「覚えた」記録から暗記の回数が戻らない
    const pidMemo = await p.evaluate(() => { const q = DATA.cloze[0]; store.memo[q.id] = { at: Date.now() - 20 * DAY }; store.rounds[q.pid] = [store.memo[q.id].at]; persist(); store.rounds[q.pid] = []; persist(); return q.pid; });
    await p.reload(); await p.waitForTimeout(1500);
    ok(await p.evaluate(pid => ((store.rounds || {})[pid] || []).length === 0, pidMemo), 'A1 memoDoesNotResurrectRound');
    ok(errs.length === 0, 'A1 no page errors ' + errs.join(' | '));
  }
  // ── 2. 退避（IndexedDB なし・別名に保存できない端末で、読めないデータがあるとき） ──
  {
    const ctx = await b.newContext();
    await ctx.addInitScript(() => {
      try { Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }); } catch (e) {}
      const o = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (String(k).includes('-rescue-')) throw new DOMException('quota', 'QuotaExceededError'); return o.call(this, k, v); };
    });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:8765/') ? r.continue() : r.abort());
    await p.goto(URL); await p.waitForTimeout(800);
    await p.evaluate(() => { localStorage.setItem(KEY, '{"broken":'); });
    await p.reload(); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => { const id = DATA.tf[0].id; schedule(id, true); persist(); return { blocked: SAVE_BLOCKED, id }; });
    ok(!r.blocked, 'A2 save unblocked');
    await p.reload(); await p.waitForTimeout(1500);
    const r2 = await p.evaluate((id) => ({ kept: !!store.answered[id], raw: store._rescue && store._rescue.raw }), r.id);
    ok(r2.kept, 'A2 answer kept after reload');
    ok(r2.raw === '{"broken":', 'A2 broken data preserved inside store');
    ok(errs.length === 0, 'A2 no page errors ' + errs.join(' | '));
  }
  // ── 3. 暗記の復習（B1）と今日の復習（B2） ──
  {
    const p = await (await b.newContext()).newPage();
    await p.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:8765/') ? r.continue() : r.abort());
    await p.goto(URL); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => { const q = DATA.cloze.find(x => x.pid); const pid = q.pid;
      document.querySelector('[data-go="cloze"]').click(); openChapter(q.c); state.sec = pid; render();
      const row = document.querySelector(`.modsrs[data-czp="${pid}"]`); if (!row) return { row: false };
      row.querySelector('[data-cz="ng"]').click();
      const ng = store.cz[pid]; const before = (store.rounds[pid] || []).length;
      row.querySelector('[data-cz="ok"]').click();
      const okr = store.cz[pid];
      store.cz[pid].due = Date.now() - 1000; persist();
      setNav('home'); const btn = document.querySelector('.modtoday'); const txt = btn && btn.textContent;
      btn && btn.click();
      return { row: true, ng: ng.g === 'ng' && ng.due > Date.now(), okBox: okr.g === 'ok', roundAdded: (store.rounds[pid] || []).length === before + 1, home: !!txt && /暗記 1規定/.test(txt), reviewOpen: state.mode === 'miss' && Array.isArray(state.review) && state.review.some(id => byId(id).pid === pid) };
    });
    for (const k in r) ok(r[k], 'B1/B2 ' + k);
  }
  await b.close();
  console.log(fails ? `FAILED ${fails}` : 'ALL PASS');
})();
