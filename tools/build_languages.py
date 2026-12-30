#!/usr/bin/env python3
"""Build the game pages in other languages, such as /fa/hokm/, from the English page of the same
game and the wording in tools/languages/.

    python3 tools/build_languages.py           # write the pages
    python3 tools/build_languages.py --check   # fail if a page is out of date or a word is missing

For each page it writes
  <lang>/<game>/index.html      the English page with every word replaced
  assets/lang/<lang>.js         what the table says while playing (window.DAT_LANG, see play/text.js)
and it links the pages to each other on the English page (hreflang and a line of links).
Words come from tools/languages/common.txt and <game>.txt; the rules text is <game>.<lang>.html.
A word on the page or in a table script with no translation is an error, never silent English.
"""
from __future__ import annotations

import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORDS = ROOT / "tools" / "languages"
SITE = "https://www.datgamesstudio.com"
LANGS = {  # code: (game, direction, locale for dates, its own name, version of assets/lang/<code>.js)
    "fa": ("hokm", "rtl", "fa-IR-u-nu-latn", "فارسی"),
    "ar": ("estimation", "rtl", "ar-EG-u-nu-latn", "العربية"),
    "bn": ("twenty-nine", "ltr", "bn-BD-u-nu-latn", "বাংলা"),
    "hi": ("callbreak", "ltr", "hi-IN-u-nu-latn", "हिन्दी"),
    "ne": ("callbreak", "ltr", "ne-NP-u-nu-latn", "नेपाली"),
}
GAME_NAME = {"hokm": "Hokm", "estimation": "Estimation", "twenty-nine": "29", "callbreak": "Callbreak"}
MONTHS = {"ne": "जनवरी फेब्रुअरी मार्च अप्रिल मे जुन जुलाई अगस्ट सेप्टेम्बर अक्टोबर नोभेम्बर डिसेम्बर".split()}  # many browsers have no Nepali dates
VERSION = 3  # of assets/lang/*.js; raise it when wording changes
# Said through a variable, so not visible as t("...") in the scripts.
EXTRA = {
    "": ["Get it on Google Play", "Get it on the App Store", "Classic table", "Emerald table", "Sapphire table",
         "Oxblood table", "Onyx table", "Teal table"],
    "estimation": ["Estimate", "Caller", "With", "Risk", "Only winner", "Only loser", "Dash Call", "Super call",
                   "King", "Sub-King", "Sub-Kooz", "Kooz", "Quick Bola", "Classic Bola", "Score sheet", "Game length"],
}
SHARED = ["play/deal.js", "play/table.js", "assets/player.js", "assets/today.js", "assets/stores.js", "assets/support.js"]
ONLY_ELSEWHERE = {"Game mode"}  # said on English-only pages


def words(game: str, lang: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for name in ("common", game):
        columns: list[str] = []
        for n, line in enumerate((WORDS / f"{name}.txt").read_text().splitlines(), 1):
            if not line.strip() or line.startswith("#"):
                continue
            cells = [c.strip() for c in line.split(" | ")]
            if not columns:
                columns = cells
                continue
            if len(cells) != len(columns) or not all(cells):
                raise SystemExit(f"{name}.txt line {n}: expected {len(columns)} parts, found {len(cells)}")
            text = cells[columns.index(lang)]
            if not cells[0].startswith("@") and sorted(re.findall(r"\{\w+\}", cells[0])) != sorted(set(re.findall(r"\{\w+\}", text))) \
                    and set(re.findall(r"\{\w+\}", cells[0])) != set(re.findall(r"\{\w+\}", text)):
                raise SystemExit(f"{name}.txt line {n}: the words in braces differ")
            out[cells[0]] = text
    return out


def said(source: str) -> list[str]:
    """Every English string inside a t(...) or say(...) call, conditions included."""
    out = []
    for m in re.finditer(r"(?<![\w.$])(?:t|say)\(", source):
        i, depth, before = m.end(), 1, ""
        while depth and i < len(source):
            c = source[i]
            if c in "\"`":
                j = i + 1
                while source[j] != c:
                    j += 2 if source[j] == "\\" else 1
                compared = before.rstrip().endswith(("===", "!==")) or source[j + 1:].lstrip().startswith("===")
                in_list = depth == 2 and before.rstrip().endswith(("[", ",")) and "[" in before
                if c == '"' and not compared and (depth == 1 or in_list):
                    out.append(source[i + 1:j])
                i, before = j + 1, before + "_"
                continue
            depth += (c in "([{") - (c in ")]}")
            before += c
            i += 1
    return list(dict.fromkeys(out))


def script_words(game: str) -> list[str]:
    files = [f"play/{game}/app.js", f"play/{game}/deal.js", *SHARED]
    found = [w for f in files for w in said((ROOT / f).read_text())]
    return list(dict.fromkeys(w for w in found + EXTRA[""] + EXTRA.get(game, []) if w not in ONLY_ELSEWHERE))


def one(pattern: str, new: str, page: str) -> str:
    page, n = re.subn(pattern, lambda _: new, page, flags=re.S)
    if n != 1:
        raise SystemExit(f"expected one match, found {n}: {pattern[:70]}")
    return page


def translate(body: str, w: dict[str, str], missing: set[str]) -> str:
    def look(text: str) -> str:
        key = html.unescape(text)
        if key.startswith("@@") or not re.search(r"[A-Za-z]", key) or key in ("Google Play", "App Store", "iPhone", "DAT Games", "DAT Games Studio", "Facebook", "Instagram", "D"):
            return w.get(key) and html.escape(w[key], quote=False) or text
        if key not in w:
            missing.add(key)
            return text
        return html.escape(w[key], quote=False)

    def node(m: re.Match) -> str:
        text = m.group(1)
        lead, core, tail = re.match(r"(\s*(?:[^\w\s]\s)?)(.*?)(\s*)$", text, re.S).groups()
        return f">{lead}{look(core)}{tail}<" if core else m.group(0)

    parts = re.split(r"(<svg.*?</svg>|<!--.*?-->)", body, flags=re.S)
    for i in range(0, len(parts), 2):
        parts[i] = re.sub(r">([^<>]+)(?=<)", lambda m: node(m)[:-1], parts[i])
        parts[i] = re.sub(r'(aria-label|alt|data-reason)="([^"]+)"', lambda m: f'{m.group(1)}="{look(m.group(2)).replace(chr(34), "&quot;")}"', parts[i])
    return "".join(parts)


def alternates(game: str) -> str:
    links = [("en", f"/play/{game}/"), *[(code, f"/{code}/{game}/") for code, v in LANGS.items() if v[0] == game], ("x-default", f"/play/{game}/")]
    return "".join(f'    <link rel="alternate" hreflang="{code}" href="{SITE}{url}">\n' for code, url in links)


def other_languages(game: str, lang: str) -> str:
    links = [(code, v[3], f"/{code}/{game}/") for code, v in LANGS.items() if v[0] == game and code != lang]
    if lang != "en":
        links.insert(0, ("en", "English", f"/play/{game}/"))
    return '<p class="lang-alt">' + " ".join(f'<a href="{url}" hreflang="{code}" lang="{code}">{name}</a>' for code, name, url in links) + "</p>"


def english(game: str) -> str:
    """The English page, with links to its other languages."""
    page = (ROOT / "play" / game / "index.html").read_text()
    page = re.sub(r'    <link rel="alternate" hreflang=[^\n]*\n', "", page)
    page = one(r'(?<=\n)    <meta name="theme-color"', alternates(game) + '    <meta name="theme-color"', page)
    page = re.sub(r'\s*<p class="lang-alt">.*?</p>', "", page, flags=re.S)
    return one(r"\n          </article>", f"\n            {other_languages(game, 'en')}\n          </article>", page)


def build(lang: str) -> dict[Path, str]:
    game, direction, locale, _ = LANGS[lang]
    w = words(game, lang)
    name, url = w[GAME_NAME[game]], f"{SITE}/{lang}/{game}/"
    page = english(game)
    missing = {k for k in script_words(game) if k not in w}

    page = one(r'<html lang="en">', f'<html lang="{lang}" dir="{direction}">', page)
    page = one(r"<title>.*?</title>", f"<title>{html.escape(w['@title'])} | DAT Games</title>", page)
    page = one(r'<meta name="description" content=".*?">', f'<meta name="description" content="{html.escape(w["@description"])}">', page)
    page = one(r'<link rel="canonical" href=".*?">', f'<link rel="canonical" href="{url}">', page)
    page = one(r'<meta property="og:title" content=".*?">', f'<meta property="og:title" content="{html.escape(w["@title"])}">', page)
    page = one(r'<meta property="og:description" content=".*?">', f'<meta property="og:description" content="{html.escape(w["@description"])}">', page)
    page = one(r'<meta property="og:url" content=".*?">', f'<meta property="og:url" content="{url}">', page)
    page = one(r'<meta name="apple-mobile-web-app-title" content=".*?">', f'<meta name="apple-mobile-web-app-title" content="{name}">', page)
    page = one(r'(?=    <script defer src="/assets/analytics\.js)', f'    <script defer src="/assets/lang/{lang}.js?v={VERSION}"></script>\n', page)
    page = re.sub(r'    <script defer src="/assets/daily-teaser\.js[^\n]*\n', "", page)
    page = one(r'(?<=<link rel="stylesheet" href="/play/table\.css\?v=3">)', '\n    <link rel="stylesheet" href="/play/languages.css?v=1">', page)
    data = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', page, re.S).group(1))
    data.update(name=name, url=url, description=w["@description"], inLanguage=lang)
    page = one(r'<script type="application/ld\+json">.*?</script>', f'<script type="application/ld+json">{json.dumps(data, ensure_ascii=False, separators=(",", ":"))}</script>', page)

    head, tag, body = re.split(r"(<body[^>]*>)", page)
    body = re.sub(r'\s*<div class="play-daily">.*?</a>\s*</div>', "", body, flags=re.S)
    body = re.sub(r'New<span class="wide-only"> (match|game)</span>', r"New \1", body)
    body = body.replace("utm_medium=web_game&amp;", f"utm_medium=web_game&amp;utm_term={lang}&amp;").replace("?ct=web_game_", f"?ct=web_game_{lang}_")
    body = body.replace(f"/play/qr/{game}.svg", f"/play/qr/{lang}-{game}.svg")
    # Text with markup inside comes whole from the wording files.
    kept = {"@@LEGEND@@": f'<p class="legend">{w["@legend"]}</p>',
            "@@RULES@@": "<article>\n" + "".join(f"            {line}\n" for line in (WORDS / f"{game}.{lang}.html").read_text().strip().splitlines())
            + f"            {other_languages(game, lang)}\n          </article>"}
    body = one(r'<p class="legend">.*?</p>', "@@LEGEND@@", body)
    body = one(r"<article>.*?</article>", "@@RULES@@", body)
    body = translate(body, w, missing)
    for mark, text in kept.items():
        body = body.replace(mark, text)
    if missing:
        raise SystemExit(f"{lang}: no translation for\n  " + "\n  ".join(sorted(missing)))

    strings = {k: w[k] for k in script_words(game) if w[k] != k}
    script = {"code": lang, "dir": direction, "locale": locale, "game": name, **({"months": MONTHS[lang]} if lang in MONTHS else {}), "strings": strings}
    js = (f"// Built by tools/build_languages.py from tools/languages/. Edit the wording there.\n"
          f"window.DAT_LANG = {json.dumps(script, ensure_ascii=False, indent=1)};\n")
    return {ROOT / lang / game / "index.html": head + tag + body, ROOT / "assets" / "lang" / f"{lang}.js": js}


def main() -> None:
    files: dict[Path, str] = {}
    for game in dict.fromkeys(v[0] for v in LANGS.values()):
        files[ROOT / "play" / game / "index.html"] = english(game)
    for lang in LANGS:
        files.update(build(lang))
    old = [p for p, text in files.items() if not p.exists() or p.read_text() != text]
    if "--check" in sys.argv:
        if old:
            raise SystemExit("Out of date, run tools/build_languages.py: " + ", ".join(str(p.relative_to(ROOT)) for p in old))
        return
    for p in old:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(files[p])
    print(f"{len(files)} files, {len(old)} changed")


if __name__ == "__main__":
    main()
