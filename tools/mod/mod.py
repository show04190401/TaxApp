#!/usr/bin/env python3
"""3つの理論アプリ（相続税・法人税・消費税）に、共通部品と個別の直しを流し込む（2026-12-02〜）。

使い方:
    python3 tools/mod/mod.py sozoku  入力.html  出力.html
    python3 tools/mod/mod.py hojin   入力.html  出力.html
    python3 tools/mod/mod.py shohi   入力.html  出力.html

入力は claude.ai の Artifact の HTML（直す前でも、一度流し込んだあとでもよい）。何度かけても同じ結果になる。
出力を claude.ai に公開し、同じ出力から `python3 tools/build.py <app> 出力.html` でオフライン版を作る。

流し込むもの:
  1. 共通の見た目  tools/mod/mod.css  → メインの <style> の終わりの /*MODCSS*/ … /*MODCSS-END*/
  2. 共通の動き    tools/mod/mod.js   → メインの <script> のすぐ後ろの <script> の /*MOD*/ … /*MOD-END*/
     （別の <script> にしてあるので、ここで何かが失敗しても、アプリ本体は今までどおり動く）
  3. 個別の直し    PATCHES（アプリ本体の決まった文字列を書きかえる。済んでいれば飛ばす。見つからなければ止まる）
  4. 法人税の改正点 tools/mod/kai_hojin.json → const KAI=[...]

mod.css の {{名前}} は、APPS の値（税目ごとのアクセントカラーなど）に置きかわる。
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))

# 税目ごとの値（見た目は3本で同じにして、アクセントカラーだけ変える。C3）
APPS = {
    "sozoku": {"name": "相続税", "app": "sozoku-riron", "key": "sozoku-drill-v1",
               "acc": "#1E4A90", "acc2": "#163A75", "soft": "#DCE5F3", "glass": "#1E4A90",
               "hc1": "#3366B8", "hc2": "#1E4A90", "hcsh": "#12305F", "btn": "#2B63C0", "btnsh": "#1A3F7E", "prog": "#3A72CF",
               "dacc": "#8DB2E0", "dacc2": "#A9C6EA", "dsoft": "#1F2D40"},
    "hojin": {"name": "法人税", "app": "hojin-riron", "key": "hojin-drill-v1",
              "acc": "#B5534E", "acc2": "#9C4440", "soft": "#F4DEDB", "glass": "#C36A65",
              "hc1": "#DD9892", "hc2": "#C36A65", "hcsh": "#9C4A46", "btn": "#C9625C", "btnsh": "#9C4440", "prog": "#D9746E",
              "dacc": "#E8A29C", "dacc2": "#F0B9B4", "dsoft": "#3A2527"},
    "shohi": {"name": "消費税", "app": "shohi-riron", "key": "shohi-drill-v1",
              "acc": "#28A000", "acc2": "#1F8A00", "soft": "#D8E7CC", "glass": "#28A000",
              "hc1": "#58CC02", "hc2": "#3FA300", "hcsh": "#2F7A00", "btn": "#58CC02", "btnsh": "#3F9A00", "prog": "#58CC02",
              "dacc": "#8FCB6E", "dacc2": "#A9D98F", "dsoft": "#22331C"},
}
ALL = ("sozoku", "hojin", "shohi")


def P(apps, what, old, new, count=1):
    return {"apps": apps, "what": what, "old": old, "new": new, "count": count}


def load_a7():
    """相続税の記述（A7）は、消費税・法人税の作りを写したもの（tools/mod/a7_sozoku.json）。"""
    return json.load(open(os.path.join(HERE, "a7_sozoku.json"), encoding="utf-8"))


PATCHES = [
    # ── 保存（A1・A2）：起動して記録を読んだ直後に、新しい保存項目（削除の印・暗記の復習）と退避した控えも読み戻す。
    #    元の読み込み（loadInto）は知らない項目を落とすため。共通部品（MOD）より前に保存が走っても消えないよう、ここで戻す
    P(ALL, "MOD0（読み込み直後に新しい保存項目を戻す）",
      "try{ Object.assign(store,loadInto(s)); }catch(e){ rescueRaw(raw); }\n})();",
      "try{ Object.assign(store,loadInto(s)); }catch(e){ rescueRaw(raw); }\n})();\n"
      "/*MOD0*/ try{ const _m0=JSON.parse(localStorage.getItem(KEY)||\"null\"); if(_m0&&typeof _m0===\"object\"&&!Array.isArray(_m0)){ "
      "[\"del\",\"cz\",\"fmt\",\"_rescue\"].forEach(k=>{ if(_m0[k]!==undefined) store[k]=_m0[k]; }); } }catch(e){} /*MOD0-END*/"),
    # B2・B3：ホームに足した部品で画面に収まらなくなったときは、ホームも上下に動かせるようにする（収まるときは今までどおり動かさない）
    P(ALL, "ホームの上下の動き",
      'if(document.querySelector(".homewrap")&&document.documentElement.scrollHeight-window.innerHeight<=140){ e.preventDefault(); return; }',
      'if(document.querySelector(".homewrap:not(.modscroll)")&&document.documentElement.scrollHeight-window.innerHeight<=140){ e.preventDefault(); return; }'),
    # 付箋のメモを書きかえたら、その時刻も新しくする（同期で新しい方のメモが残るように。A1）
    P(ALL, "付箋のメモの時刻",
      'store.notes[id].memo=ed.querySelector("textarea").value.trim();ed.remove();afterNoteChange(id);',
      'store.notes[id].memo=ed.querySelector("textarea").value.trim();store.notes[id].at=Date.now();ed.remove();afterNoteChange(id);'),
    # A6：問題のない形式（法人税の理論個別・理論総合）は、リセットの一覧に出さない
    P(ALL, "A6 リセットの一覧",
      'REC_MODES.map(m=>danger("ans-"+m,',
      'REC_MODES.filter(m=>DATA[m].length).map(m=>danger("ans-"+m,'),
    # A10：GitHub の鍵は fine-grained（github_pat_。Gists だけを読み書きできる鍵）だけを受け付ける。
    #      前から入れてある鍵（ghp_ など）はそのまま使える（入れ直すときだけ github_pat_ にする）
    P(ALL, "A10 GitHub の鍵の形",
      'if(!/^(github_pat_|ghp_|gho_)[A-Za-z0-9_]{20,}$/.test(tk)){ ghsSet("err","鍵の形がちがうようです。github_pat_ で始まる文字を、そのまま貼り付けてください。"); return; }',
      'if(!/^github_pat_[A-Za-z0-9_]{20,}$/.test(tk)){ ghsSet("err",/^(ghp_|gho_)/.test(tk)?"この鍵（ghp_・gho_ で始まる鍵）は使えません。上の手順で、Gists だけを読み書きできる「Fine-grained」の鍵（github_pat_ で始まる文字）を作って貼り付けてください。":"鍵の形がちがうようです。github_pat_ で始まる文字を、そのまま貼り付けてください。"); return; }',
      count=2),
    # A4：問題番号の章が2けた（問題10-1 など）でも読めるようにする（法人税は対応済み）
    P(("sozoku", "shohi"), "A4 問題番号（データ）",
      'const mm=q.s.match(/問題(\\d)-(\\d+)/);', 'const mm=q.s.match(/問題(\\d+)-(\\d+)/);'),
    P(("sozoku", "shohi"), "A4 問題番号（検索）",
      'const pm=raw.match(/^問題\\s*(\\d)\\s*[-－ー―]\\s*(\\d+)$/);', 'const pm=raw.match(/^問題\\s*(\\d+)\\s*[-－ー―]\\s*(\\d+)$/);'),
    P(ALL, "A4 問題番号（検索語の色付け）",
      '/^問題\\s*\\d\\s*[-－ー―]\\s*\\d+$/.test(raw)', '/^問題\\s*\\d+\\s*[-－ー―]\\s*\\d+$/.test(raw)'),
    # A3：法人税に残っていた消費税の「試しに聞く」の文と、相続税の読み（皇位・皇嗣・霊びょう・入漁権。法人税の本文には出てこない）
    P(("hojin",), "A3 試しに聞くの文",
      'const q={id:"sample",title:"",t:"個人事業者のその年の12月31日の属する課税期間の確定申告書の提出期限は、その年の翌年3月31日とする。"};\n  runSegs(speechSegs(q),()=>sampling&&my===speakToken',
      'const q={id:"sample",title:"",t:"内国法人は、各事業年度終了の日の翌日から2月以内に、税務署長に対し、確定申告書を提出しなければならない。"};\n  runSegs(speechSegs(q),()=>sampling&&my===speakToken'),
    P(("hojin",), "A3 読みの表（皇位・皇嗣・霊びょう）",
      'const YOMI=[["皇位","こうい"],["皇嗣","こうし"],["霊びょう","れいびょう"],["他の者","たのシャ"],',
      'const YOMI=[["他の者","たのシャ"],'),
    P(("hojin",), "A3 読みの表（入漁権）",
      '["立木","たちき"],["入漁権","にゅうぎょけん"],["租鉱権","そこうけん"],',
      '["立木","たちき"],["租鉱権","そこうけん"],'),
    # 記述：何も書かずに答え合わせしたときは、差分を全部赤字にせず「（未入力）」と出す（相続税の前の動きにそろえる）
    P(("hojin", "shohi"), "記述の差分（未入力）",
      '<div class="difftext">${charDiff(q.text,rec.text,q)||"（未入力）"}</div>',
      '<div class="difftext">${rec.text&&rec.text.trim()?charDiff(q.text,rec.text,q):"（未入力）"}</div>'),
    # A9：消費税の claude.ai 版の REC は相続税の録音の目録の写しだった（消費税の音声ファイルはない）ので空にする
    P(("shohi",), "A9 消費税の REC", None, "const REC={};"),
    # A7：相続税の読み上げの区切り。録音の音声（claude.ai 版の mp3）を選んだときだけ、その録音の区切り（speechSegsRec）を使う。
    #     端末の声・録音の声（VOICEVOX）は、消費税・法人税の speechSegs と同じ区切り（speechSegsDev）。録音の区切りとハッシュは変えない
    P(("sozoku",), "A7 読み上げの区切り",
      '// 録音（自然な音声）が使えるときはこれまでの区切り、端末の音声で読むときは「、」「。」ごとに間を置く区切り\n'
      'function speechSegs(q){\n  const r=speechSegsRec(q);\n  if(setting("tts")!=="device"&&recOK(r)) return r;\n  return speechSegsDev(q);\n}',
      '// 読み上げの区切り（2026-12-02 A7：3つのアプリで同じ作りに）。\n'
      '// ・端末の声・録音の声（VOICEVOX）：speechSegsDev（消費税・法人税の speechSegs と同じ区切り。「相続時精算課税」の読みだけ相続税の手直し）\n'
      '// ・claude.ai 版の「録音の音声」（mp3）を選んだときだけ、その録音を作ったときの区切り（speechSegsRec）を使う（録音の区切り・ハッシュは変えない）\n'
      'function speechSegs(q){\n  if(setting("tts")==="rec"){ const r=speechSegsRec(q); if(recOK(r)) return r; }\n  return speechSegsDev(q);\n}'),
    P(("sozoku",), "A7 正誤・選択の出典",
      'fb.innerHTML=fbHead(q,ok,pick,ans,k=>q.mode==="mc"?letter(k)+"　"+opts[k]:opts[k])+`${esc(fbBody(q))}`;',
      'fb.innerHTML=fbHead(q,ok,pick,ans,k=>q.mode==="mc"?letter(k)+"　"+opts[k]:opts[k])+`${esc(fbBody(q))}${q.src?`<span class="fbsrc">出典：${esc(q.src)}</span>`:""}`;'),
]


def apply_patch(html, app, p):
    if app not in p["apps"]:
        return html
    old, new, cnt = p["old"], p["new"], p["count"]
    if old is None:  # 1行まるごと置きかえ（A9）
        if "/*VOICE1*/" in html:
            return html  # 復号したオフライン版：REC は録音の声の目録に置きかわっている
        new_html, n = re.subn(r"^const REC=\{.*\};?$", lambda m: new, html, flags=re.M)
        if n != 1:
            sys.exit(f"mod: [{app}] {p['what']} の行が {n} か所でした")
        return new_html
    have_old, have_new = html.count(old), html.count(new)
    if old in new:  # 書き足す形の直し：書き足した後の文字があれば済んでいる
        if have_new >= cnt:
            return html
        if have_old == cnt:
            return html.replace(old, new)
    elif have_old == cnt:
        return html.replace(old, new)
    elif have_old == 0 and have_new >= cnt:
        return html  # 済んでいる
    sys.exit(f"mod: [{app}] {p['what']}：書きかえる前の文字が {have_old} か所（{cnt} か所のはず）、後の文字が {have_new} か所でした。アプリ側が変わったので mod.py を直してください。")


def main_style_end(html):
    """メインの <style>（アプリの見た目）の終わり。絵のまとめ（IMGP）または本体の <div class="wrap"> より前の最後の </style>。"""
    stop = html.find("<!--IMGP-->")
    if stop < 0:
        stop = html.find('<div class="wrap"')
    if stop < 0:
        sys.exit("mod: メインの <style> の終わりが見つかりません")
    i = html.rfind("</style>", 0, stop)
    if i < 0:
        sys.exit("mod: </style> が見つかりません")
    return i


def main_script_end(html):
    """アプリ本体の <script> の終わり（その </script> の直後の位置）。"""
    st = html.find("<!--IMGP-END-->")
    s = html.find("<script>", st if st >= 0 else 0)
    if s < 0:
        sys.exit("mod: 本体の <script> が見つかりません")
    e = html.find("</script>", s)
    body = html[s:e]
    for need in ("const KEY=", "function persist(", "renderChips(); render();"):
        if need not in body:
            sys.exit(f"mod: 本体の <script> に {need} がありません（見つけた場所がちがいます）")
    return e + len("</script>")


def build_css(app):
    css = open(os.path.join(HERE, "mod.css"), encoding="utf-8").read()
    for k, v in APPS[app].items():
        css = css.replace("{{" + k + "}}", v)
    left = re.findall(r"\{\{[a-z0-9]+\}\}", css)
    if left:
        sys.exit(f"mod: mod.css に置きかえていない名前があります: {left}")
    return "/*MODCSS*/\n" + css.rstrip() + "\n/*MODCSS-END*/\n"


def build_js(app):
    js = open(os.path.join(HERE, "mod.js"), encoding="utf-8").read()
    cfg = {k: APPS[app][k] for k in ("name", "app", "key", "acc", "dacc")}
    cfg["id"] = app
    head = "/*MOD*/\n// 共通部品（tools/mod/mod.js を tools/mod/mod.py で流し込んだもの。ここは直接直さず、mod.js を直して流し込み直す）\n"
    return head + "const MOD_CFG=" + json.dumps(cfg, ensure_ascii=False) + ";\n" + js.rstrip() + "\n/*MOD-END*/"


def apply(app, html):
    if f'app:"{APPS[app]["app"]}"' not in html:
        sys.exit(f"mod: これは {APPS[app]['name']} のアプリではないようです")
    patches = list(PATCHES)
    if app == "sozoku":
        for x in load_a7():
            patches.append(P(("sozoku",), x["what"], x["old"], x["new"], x.get("count", 1)))
    for p in patches:
        html = apply_patch(html, app, p)
    if app == "hojin":
        kai = json.load(open(os.path.join(HERE, "kai_hojin.json"), encoding="utf-8"))
        line = "const KAI=" + json.dumps(kai, ensure_ascii=False, separators=(",", ":")) + ";"
        html, n = re.subn(r"^const KAI=\[.*\];?$", lambda m: line, html, flags=re.M)
        if n != 1:
            sys.exit(f"mod: 法人税の const KAI の行が {n} か所でした")
    # 共通の見た目
    css = build_css(app)
    if "/*MODCSS*/" in html:
        html, n = re.subn(r"/\*MODCSS\*/\n.*?/\*MODCSS-END\*/\n", lambda m: css, html, flags=re.S)
        if n != 1:
            sys.exit("mod: /*MODCSS*/ の区間が見つかりません")
    else:
        i = main_style_end(html)
        html = html[:i] + css + html[i:]
    # 共通の動き
    js = build_js(app)
    if "/*MOD*/" in html:
        html, n = re.subn(r"/\*MOD\*/\n.*?/\*MOD-END\*/", lambda m: js, html, flags=re.S)
        if n != 1:
            sys.exit("mod: /*MOD*/ の区間が見つかりません")
    else:
        i = main_script_end(html)
        html = html[:i] + "\n<script>\n" + js + "\n</script>" + html[i:]
    return html


if __name__ == "__main__":
    if len(sys.argv) != 4 or sys.argv[1] not in APPS:
        sys.exit(__doc__)
    app, src, dst = sys.argv[1:]
    out = apply(app, open(src, encoding="utf-8").read())
    open(dst, "w", encoding="utf-8").write(out)
    print(f"{app}: {len(out):,} 字 → {dst}")
