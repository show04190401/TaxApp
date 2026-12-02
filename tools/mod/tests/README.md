# 共通部品の動作確認（Playwright）

1. 作業フォルダに、直す前（before）と直した後（after）の HTML を置く：
   `<作業>/before/<app>/index.html`（Artifact のまま）、`<作業>/after/<app>/index.html`（mod.py の出力）。
   どちらも同じ場所に `img/`（Artifact の img/p-*.js）を置く。
2. `<作業>` で `python3 -m http.server 8765 --bind 127.0.0.1` を動かす（test_upgrade.js の FP2 の確認は、リポジトリの
   根元で 8767 番も使う）。
3. `node test_a1.js <app>`（削除の印・退避・暗記の復習）、`node test_b.js <app>`（A3〜A10・B4〜B6・C1）、
   `node test_acct.js`（claude.ai 版のアカウント同期）、`node test_upgrade.js`（今の版からの移行・FP2級の起動）、`node test_home.js <作業>`（ホームがどの画面の大きさでも1画面に収まるか。shots.js を同じ場所に置く）、
   `node test_fix.js`、`node shots.js <before|after> <app> <出力> [mobile|pc|both]`（画面ごとのスクリーンショット）。

読み上げは、すぐ読み終わる偽物に置きかえて確かめている（音は出ない）。実機の音・ロック画面の操作は iPhone で確かめる。
