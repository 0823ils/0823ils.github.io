#!/usr/bin/env python3
"""
projects.db に、作品を見つけやすくするための列を足す（update.yml が、取り込みのあとに実行する）。

  python3 enrich_db.py <projects.db> <scratch_projects.jsonl> <前回の projects.db> <docs/assets>

足す列:
  genres  自動でつけたジャンル（例 ",3d,render,"）。docs/assets/genre-rules.js の言葉で決める
  kw      作品名・使い方・メモに出てきた技術（例 "|パーリンノイズ|Perlin Noise|"）。docs/assets/terms.js の表で決める
  shared  Scratchで公開した日（1970-01-01 からの日数）
  remix   リミックスなら 1
  added   このサイトに収録した日（同じく日数）。この仕組みを入れる前からある作品は 0

説明文そのものは、データベースが大きくなるので入れない。
"""
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import time
import unicodedata
from datetime import datetime, timezone

COLUMNS = {"genres": "TEXT", "kw": "TEXT", "shared": "INTEGER", "remix": "INTEGER DEFAULT 0", "added": "INTEGER DEFAULT 0"}


def nfkc(s):
    return unicodedata.normalize("NFKC", s or "").lower()


def matcher(words):
    """言葉のどれかが出てくるかを調べる正規表現。サイト側（docs/assets/discover.js の dcMatcher）と同じ決まり"""
    parts = []
    for w in words:
        w = nfkc(w)
        if w.isascii():
            body = re.sub(r"(?:\\ |\\-|-)+", r"[\\s_-]*", re.escape(w))
            parts.append(r"(?<![a-z0-9])" + body + r"s?(?![a-z0-9])")
        else:
            parts.append(re.escape(w))
    return re.compile("|".join(parts)) if parts else None


def load_genres(path):
    src = open(path, encoding="utf-8").read()
    data = json.loads(src[src.index("=", src.index("window.TWC_GENRE_RULES")) + 1:].strip().rstrip(";"))
    return {g: (matcher(r["title"]), matcher(r["text"])) for g, r in data.items()}


def load_terms(path):
    """terms.js の表 G を読む。短い英字（IK など）は、説明文では別の意味のことが多いので使わない"""
    src = open(path, encoding="utf-8").read()
    table = src[src.index("var G = [") + len("var G = ["):src.index("\n  ];")]
    out = []
    for line in table.splitlines():
        words = re.findall(r"'((?:[^'\\]|\\.)*)'", line)
        if len(words) >= 2:
            m = matcher([w for w in words if len(w) > (3 if w.isascii() else 1)])
            if m:
                out.append(("|%s|%s|" % (words[0], words[1]), m))
    if not out:
        raise SystemExit("terms.js の表を読めませんでした")
    return out


def day(iso):
    try:
        d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except (AttributeError, TypeError, ValueError):
        return None
    return int(d.timestamp() // 86400)


def load_extra(path):
    """jsonl の、データベースに入っていない項目（同じ作品が2回出たら、先のほう）"""
    out = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                try:
                    p = json.loads(line)
                    out.setdefault(int(p["id"]), (p.get("text") or "", day(p.get("shared")), 1 if p.get("remix") else 0))
                except (ValueError, KeyError, TypeError):
                    continue
    return out


def load_added(path):
    """前回までの収録日。今回の取得で一時的に抜けた作品の分も、gone に残してある"""
    if not os.path.exists(path):
        return None
    # 写しを開く。docs/ の中で直接開くと、SQLite が横に作るファイル（-wal・-shm）まで公開されてしまう
    with tempfile.TemporaryDirectory() as d:
        c = sqlite3.connect(shutil.copy(path, os.path.join(d, "prev.db")))
        try:
            return read_added(c)
        finally:
            c.close()


def read_added(c):
    cols = {r[1] for r in c.execute("PRAGMA table_info(projects)")}
    if not cols:
        return None
    added = dict(c.execute("SELECT id, COALESCE(added, 0) FROM projects" if "added" in cols else "SELECT id, 0 FROM projects"))
    if c.execute("SELECT 1 FROM sqlite_master WHERE name = 'gone'").fetchone():
        for pid, a in c.execute("SELECT id, added FROM gone"):
            added.setdefault(pid, a)
    return added


def enrich(db_path, jsonl, prev, assets, today=None):
    today = int(time.time() // 86400) if today is None else today
    genres = load_genres(os.path.join(assets, "genre-rules.js"))
    terms = load_terms(os.path.join(assets, "terms.js"))
    extra = load_extra(jsonl)
    known = load_added(prev)

    db = sqlite3.connect(db_path)
    have = {r[1] for r in db.execute("PRAGMA table_info(projects)")}
    with db:   # 途中で失敗したら、全部もとに戻す
        for name, kind in COLUMNS.items():
            if name not in have:
                db.execute("ALTER TABLE projects ADD COLUMN %s %s" % (name, kind))
        rows = []
        ids = set()
        for pid, title in db.execute("SELECT id, title FROM projects").fetchall():
            ids.add(pid)
            text, shared, remix = extra.get(pid, ("", None, 0))
            t, x = nfkc(title), nfkc(text)
            g = [k for k, (mt, mx) in genres.items() if (mt and mt.search(t)) or (x and mx and mx.search(x))]
            kw = "".join(label for label, m in terms if m.search(t) or (x and m.search(x)))
            added = known.get(pid, today) if known is not None else 0
            rows.append(("," + ",".join(g) + "," if g else None, kw.replace("||", "|") or None, shared, remix, added, pid))
        db.executemany("UPDATE projects SET genres = ?, kw = ?, shared = ?, remix = ?, added = ? WHERE id = ?", rows)
        db.execute("CREATE TABLE IF NOT EXISTS gone (id INTEGER PRIMARY KEY, added INTEGER)")
        db.execute("DELETE FROM gone")
        db.executemany("INSERT INTO gone VALUES (?, ?)", [(i, a) for i, a in (known or {}).items() if i not in ids])
    n = db.execute("SELECT COUNT(*), COUNT(genres), COUNT(kw), COUNT(shared), SUM(remix), SUM(added = ?) FROM projects", (today,)).fetchone()
    db.close()
    print("作品 %d / ジャンルあり %d / 技術の言葉あり %d / 公開日あり %d / リミックス %d / 今日の収録 %d" % n)


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    enrich(*sys.argv[1:])
