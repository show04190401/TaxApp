# 理論アプリ（相続税・消費税・法人税）引き継ぎメモ

新しいセッションでこの続きをするときは、これを読めば再開できます。

## 1. いま何があるか

| もの | 置き場所 |
| --- | --- |
| アプリ本体（元のHTML。これが最新で、唯一の正本） | claude.ai の Artifact 2本（下記） |
| オフライン版（ホーム画面に追加して使う版） | GitHub `show04190401/TaxApp` |
| 作り直しの道具 | 同リポジトリ `tools/build.py`, `tools/verify_build.py` |

- 相続税 理論：`https://claude.ai/artifact/VvfoLBSFSnjdFJZFkAKzBS`
- 法人税 理論：`https://claude.ai/artifact/Ut82NoAaph8pmxZ1wWCZJ3`
- 消費税 理論：`https://claude.ai/artifact/LoVqaD5331YC5y7fsZYjLX`
- 3本とも、絵はキャラクターごとのまとめ `img/p-*.js`（3本で同じファイル）として Artifact に置いてある。

リポジトリには**元のHTMLは入っていません**（入っているのは暗号化した `app.bin`）。
元のHTMLは必ず Artifact から取ってください。

## 1b. 共通部品（2026-12-02〜）
- 3本に共通の直し・機能は `tools/mod/` にある。**アプリの HTML を直接直すより、ここを直して流し込む**。
  - `mod.js`（動き）・`mod.css`（見た目。`{{acc}}` などは税目ごとの色）・`mod.py`（流し込み道具と、決まった文字列の個別の直し PATCHES）
  - `kai_hojin.json`（法人税の改正点）、`a7_sozoku.json`（相続税の記述を消費税の作りにそろえる直し）
- 流し込み：`python3 tools/mod/mod.py <app> Artifactから取ったHTML 出力.html`（何度かけても同じ。アプリ側が変わって目印が見つからないと止まる）
- `mod.js` は別の `<script>`（/*MOD*/〜/*MOD-END*/）。本体の関数を包み直している。**丸ごと置きかえているのは persist・speakCard・speakPid**（本体の写し＋直し）なので、本体のこれらを直すときは mod.js も直す。
- 保存の形（fmt 3）：`store.del`（消した印。t＝消した時刻、l＝バックアップから戻した時刻）と `store.cz`（暗記の覚えぐあい）を足した。本体の起動直後の /*MOD0*/ で読み戻す。
- 動作確認の台本は `tools/mod/tests/`（README あり）。

## 2. 新しいセッションでの手順

1. Artifact を `read`（URL を渡す）して、HTMLを手元のファイルに落とす。`img/p-*.js` も `read`（paths）で同じ場所の `img/` に落とす（build に要る）。
2. 共通の直しは `tools/mod/` を直して `mod.py` で流し込む。アプリだけの直しは HTML を直すか、mod.py の PATCHES に足す。
3. Artifact に `url` を付けて publish（同じURLに上書きされる。`url` を付けないと別物ができる。絵のまとめは送らなくても残る）。
4. オフライン版を作り直す：
   ```
   git clone https://github.com/show04190401/TaxApp
   cd TaxApp
   python3 tools/build.py sozoku /path/to/sozoku/index.html   # 同じ場所に img/p-*.js が要る
   python3 tools/build.py hojin  /path/to/hojin/index.html
   python3 tools/build.py shohi  /path/to/shohi/index.html
   python3 tools/verify_build.py <パスワードを書いたファイル>   # 任意。PASS が出れば中身は元に戻る
   git add -A && git commit && git push
   ```
   - 作り直し（build）にパスワードは要りません。`verify_build.py` を走らせるときだけ要ります。
   - パスワードはリポジトリにもこのメモにも書いていません（端末で最初の1回だけ入れるもの）。

## 3. 作業のときの決めごと

- 3つのアプリ（相続税・法人税・消費税）は**同じ直しを3本に入れる**（tools/mod/ を使う）。
- 直したら publish の前に、headless Chromium（Playwright、`/opt/pw-browsers/chromium`）で
  位置や高さを実際に測って確かめる。見た目の話は目で見て確かめる。
- `build.py` は、アプリ側の目印が見つからないと止まる（`must_sub`）。
  アプリ側で該当箇所を書き換えたときは `build.py` も直す。
- 文章の表現は、ですます調・やさしい日本語。
- 教材（大原の理論テキスト等）の本文をアプリに貼り付けることはしない。

## 4. いまの画面の形（2026-10-17 時点）

- ホーム：まん中に「テキスト」「問題集」、下に「学習」、右上に「設定」。
- 上の帯：戻る / 🏠（最初の画面へ）／タイトル／🔍（検索。押したときだけ検索欄が出る）／設定。
  ホーム画面のタイトルは「2027年　○○税法　試験まであと○日」、それ以外は「○○税法」だけ。
- 問題集：記述・選択・正誤・復習・付箋。選択と正誤だけ、いちばん上に「ランダム」。
- 暗記（テキスト）：章を開くと目次（1-1, 1-2…）が出て、選んだ規定だけを出す。
- 問題カード：いちばん上の行の左に★、右に再生・付箋・メモ。問題番号はその下の行。

## FP2級アプリ・収支note（2026-12-04 に別のリポジトリへ移した）
- FP2級 学科：`show04190401/FinancialPlannerApp`（旧 strawberry。手順はそのリポジトリの CLAUDE.md）
- 収支note：`show04190401/TradeApp`
- 動画（推理ミステリーのショート）：`show04190401/FoxMovie`

## 鍵の保存名（2026-12-04〜）
- 端末に保存するパスワードの鍵は localStorage `tax-offline-key`（前は `riron-offline-key`）。起動画面（build.py の LOADER）が前の名前を見つけたら移して消す。
- ほかの `riron-` で始まる内部の名前（キャッシュ名・`riron-upd`・`riron-ghsync` など）はそのまま。

## 録音の声（VOICEVOX、2026-11-27〜）
- オフライン版だけ。設定 → 音声 →「読み上げの声」で「端末の音声」「No.1（女性）＝VOICEVOX:No.7」「No.2（男性）＝VOICEVOX:青山龍星」「No.3（女性）＝VOICEVOX:冥鳴ひまり」を選べる（2026-11-28 時点：法人税・消費税は No.1〜3、相続税も No.1〜3）。暗記の本文・規定の名前・「試しに聞く」をその声で読む（ほかの形式と、あとから文を直した問題は端末の声）。
- 作り方・作り直し方は `tools/voice/README.md`。目録は `tools/voices/<app>.json`、音声は `<app>/voice/<声>/*.bin`（暗号化）。
- `build.py` は目録があれば自動で声を入れる（`voice_patch`。アプリ側の目印：`const REC=…` の行、`recBlob` の fetch の行、`const secM=sec("読み上げ・効果音",`）。
- claude.ai 版の HTML（約10MB）を取り出せない作業環境では、`app.bin` を復号した HTML を `build.py` に渡してもよい（「オフライン版」の行があれば、声だけ入れ直す）。
- **文を直したら**、その問題だけ音声を作り直す（`segs.js` → `gen.py` → `export.py`。作り終えた問題は飛ばすので速い）。作り直さなくても壊れず、その問題が端末の声になるだけ。
- 読み間違いの手直しは `tools/voice/yomi.py`、声の調子の手直しは `tools/voice/tune.py`（No.1 は「等」の抑揚をつなげ、抑揚0.85・文末へ少し下げる＝ユーザーが選んだ「おだやか」な読み方）。どちらも変えた問題だけ作り直しになる。
- 3つのアプリの「読み上げ中の帯を3秒でしまう」「端末の声の種類を消す」は、アプリ側（claude.ai 版にも入れ済み）。元は `tools/patches/`。

## 2026-12-02 の改善（A・B・C）で足したもの
- 削除の印（A1）・退避（A2）・連続再生で次の規定へ（A8）・知らせの幅（A10）・比べ表の横スクロールの印（A10）
- 暗記の覚えぐあい（覚えた／あやしい／忘れた。B1）、ホームの「今日の復習」（B2）と「苦手な規定」（B3）
- 通勤モード（ロック画面の操作）と正誤の聞き流し（B4）、暗記の下の操作帯とスワイプ（B5）、穴埋めの押せる範囲（B6）
- 学習 → 学習 に、学習カレンダーと試験日までの見込み（C1）。色は3本同じ作りで、税目の色だけ違う（C3）
- 法人税の改正点（KAI）4件。**令和9年度税制改正大綱（12月中旬）が出たら、3本の KAI を確かめ直す。**
- GitHub の鍵は、新しく入れるときは github_pat_（fine-grained・Gists だけ）だけを受け付ける。
- AI の声（C2）は試作だけ。全部の生成は、ユーザーが聞き比べて決めてから。

## 2026-12-02 別のセッションで入れたもの（HTML の中に入っている。Artifact が正本なので、取り直せば入っている）
- 空欄の問題：「次の…」「次に掲げる…」を指す文には、そのあとの箇条書き（または「次の算式」の式）を問題の下に出す（目印 `/*BLK5F*/`〜`/*BLK5F-END*/`・`/*BLK5P*/`・`/*BLK5S*/`・`/*BLK5H*/`・CSS `/*BLK5CSS*/`）。中身が見つからない文・答えに「次」が入る文は問題にしない。
- デイリークエスト「8問連続で正解する」は、レッスンをまたいで数える（`/*CB2*/ csRunAdd`。数はその日・その端末の localStorage `<KEY>-crun` だけ。まちがえると0）。
- オフライン版：同期（Gist）と新しい版の受け取りは、ボタンを押したときだけ通信する（ghs.js・build.py の `UPD_JS` と sw.js の install。iPhone では Wi-Fi か見分けられないため）。

## AI解説（2026-12-04〜。法人税・消費税のオフライン版だけ）
- 部品は `tools/ai/ai.js`（1つだけ直す）。`build.py` が `<app>/ai.js` に写し、起動画面（LOADER）がアプリ本体のあと（最後の `</body>` の前）で読み込む。対象は APPS の `"ai": True`（hojin・shohi）。
- 本体（app.bin）は変えないので、ai.js だけ直したときは `python3 tools/build.py --shell hojin`（shohi も）で起動用ファイル・ai.js・sw.js だけ作り直せる（パスワードも Artifact も要らない）。
- 問題カードの下に「AIの解説」（暗記は規定の最後のカードにだけ。規定ごとにまとめて解説）。別の説明・質問する。Claude API を端末から直接呼ぶ（`anthropic-dangerous-direct-browser-access`）。
- APIキーは設定 →「AI解説」で入れ、localStorage `tax-ai-key` にだけ置く（リポジトリには絶対に入れない）。種類・上限は `tax-ai-conf`、今月の使用額は `tax-ai-usage`（3本・同じ github.io で共通）。解説の控えは IndexedDB `tax-ai`。
- 請求の守り：Maxプランの月のAPIクレジット（$100）だけの組織なら、使い切ると API が止まるだけで請求は起きない（クレジットの購入・自動チャージをしないこと）。アプリの側でも月の上限（標準 $90）を超えそうなら呼ばない。
- 料金の表（MODELS）：Sonnet 5.5 = $2/$10、Haiku 5.5 = $0.10/$0.50（1M トークンあたり、2026-12 時点）。値段が変わったら直す。
- 動作確認は、模擬の本体＋API の偽物で行った（実機の本体では、iPhone で「新しい版を確認する」→ 問題カードで確かめる）。
