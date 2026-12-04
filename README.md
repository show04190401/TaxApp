# TaxApp（理論アプリ オフライン版）

公開ページ：https://show04190401.github.io/TaxApp/ （2026-12-04 に riron から名前を変えました）

税理士試験の理論学習アプリ（相続税・消費税・法人税）を、iPhone・iPadのホーム画面に追加して通信なしで使うための置き場所です。

- `sozoku/` 相続税 理論、`shohi/` 消費税 理論、`hojin/` 法人税 理論（2026-11-27〜）
- アプリ本体（`app.bin`）は暗号化してあり、パスワードがないと開けません。
- 端末に保存する鍵の名前は `tax-offline-key`（2026-12-04 に `riron-offline-key` から変更。前の名前で入っていれば、起動時に自動で移します）。
- 法人税・消費税には「AIの解説」（2026-12-04〜。`tools/ai/ai.js`。APIキーは端末の設定で入れる）があります。
- 各アプリはサービスワーカー（`sw.js`）でファイルを端末に保存し、オフラインで開けるようにしています。

## 作り直し方

claude.ai 版のアプリのHTMLから作ります（パスワードは不要）。

```
pip install cryptography
python3 tools/build.py sozoku 相続税アプリ.html
python3 tools/build.py shohi  消費税アプリ.html
python3 tools/build.py hojin  法人税アプリ.html
```

`app.bin` と `sw.js` が更新され、端末では次に通信できるときに新しい版が届きます。

## パスワードを変えるとき

パスワードを忘れた場合や変えたい場合は、鍵ごと作り直します。

```
python3 tools/keygen.py          # 新しいパスワードを2回入力する
python3 tools/build.py sozoku 相続税アプリ.html
python3 tools/build.py shohi  消費税アプリ.html
```

鍵が変わるため、`build.py` は必ず3つのアプリ（相続税・消費税・法人税）で実行してください。すでに端末に入れてある
アプリは、通信できるときに新しい版を受け取ったあと、もう一度パスワードを聞いてきます。

## ほかのアプリ（2026-12-04 に別のリポジトリへ移しました）

- FP2級 学科：https://github.com/show04190401/FinancialPlannerApp
- 収支note：https://github.com/show04190401/TradeApp
