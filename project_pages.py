#!/usr/bin/env python3
"""
docs/project/<作品ID>.html を作る。
Discord などは、404 を返すページのサムネを出さない。GitHub Pages では /project/<作品ID> に
<作品ID>.html が使われるので、作品ごとに小さなページを置いておく（人が開いたときの画面は 404.html と同じ）。

  generate_pages.py から: 収録作品の全部（毎日）
  python3 project_pages.py docs : 収録ユーザーと OWNER の新しい作品のうち、まだページがないものを足す（1時間ごと）
"""
import html
import json
import os
import re
import sqlite3
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

SITE_URL = os.environ.get("SITE_URL", "https://0823ils.github.io").rstrip("/")
OWNER = "TWC-ils"   # サイトのアカウント。収録ユーザーの一覧には入っていない


def write(out_dir, pid, title, author):
    e = lambda s: html.escape(str(s), quote=True)
    title = re.sub(r"\s+", " ", title or "").strip()[:100] or "無題"
    img = "https://uploads.scratch.mit.edu/get_image/project/%d_480x360.png" % pid
    listed = os.path.exists(os.path.join(out_dir, "p", "%d.html" % pid))
    d = os.path.join(out_dir, "project")
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "%d.html" % pid), "w", encoding="utf-8") as f:
        f.write(f"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#17955a">
<title>{e(title)}</title>
{'<link rel="canonical" href="%s/p/%d.html">' % (SITE_URL, pid) if listed else '<meta name="robots" content="noindex">'}
<meta property="og:type" content="website">
<meta property="og:site_name" content="scratch-TWC">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="作者: {e(author)}">
<meta property="og:image" content="{img}">
<meta property="og:image:width" content="480">
<meta property="og:image:height" content="360">
<meta name="twitter:card" content="summary_large_image">
<script src="/assets/project.js"></script>
</head>
<body></body>
</html>
""")


def recent(name):
    """そのユーザーの新しい作品。取れなかったら空（次の回でまた試す）"""
    try:
        u = "https://api.scratch.mit.edu/users/%s/projects/?limit=20" % quote(name)
        req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 scratch-TWC"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return [(int(p["id"]), p.get("title") or "", name) for p in json.load(r)]
    except Exception as x:
        print("取れない:", name, x)
        return []


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "docs"
    con = sqlite3.connect("file:%s?mode=ro" % os.path.join(out, "projects.db"), uri=True)
    names = [OWNER] + [n for (n,) in con.execute("SELECT username FROM users") if n]
    n = 0
    with ThreadPoolExecutor(6) as ex:
        for items in ex.map(recent, names):
            for pid, title, author in items:
                if not os.path.exists(os.path.join(out, "project", "%d.html" % pid)):
                    write(out, pid, title, author)
                    n += 1
    print("足したページ:", n)


if __name__ == "__main__":
    main()
