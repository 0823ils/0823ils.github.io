"""enrich_db.py の確認。リポジトリの一番上で python3 tests/enrich_test.py"""
import json
import os
import sqlite3
import sys
import tempfile

sys.path.insert(0, os.getcwd())
import enrich_db

PROJECTS = [
    (1, "3D Engine v2", {"shared": "2024-01-02T03:04:05.000Z", "text": "Uses Perlin noise"}),
    (2, "Rain and Mike's trail", {"text": "music by someone, I like it"}),      # ai / IK に当てない
    (3, "水の呼吸 remix", {"remix": True}),
    (4, "ポリゴン描画", {"text": "パーリンノイズで地形"}),
]


def build(path, rows):
    c = sqlite3.connect(path)
    c.execute("CREATE TABLE projects (id INTEGER PRIMARY KEY, title TEXT)")
    c.executemany("INSERT INTO projects VALUES (?, ?)", [(r[0], r[1]) for r in rows])
    c.commit()
    c.close()


def read(path):
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    return {r["id"]: dict(r) for r in c.execute("SELECT * FROM projects")}


with tempfile.TemporaryDirectory() as d:
    j = os.path.join(d, "p.jsonl")
    with open(j, "w", encoding="utf-8") as f:
        f.write("broken line\n")
        for pid, title, more in PROJECTS:
            f.write(json.dumps({"id": pid, "title": title, **more}) + "\n")
    a, b, c, e = (os.path.join(d, x + ".db") for x in "abce")
    # 列がない前回のデータ: もとからある作品は 0、新しい作品は今日
    build(a, PROJECTS[:2])
    build(b, PROJECTS[:3])
    enrich_db.enrich(b, j, a, "docs/assets", today=100)
    r = read(b)
    assert r[1]["genres"] == ",3d,engine,algorithm,", r[1]   # algorithm は説明文の Perlin noise から
    assert "パーリンノイズ" in r[1]["kw"] and "3D Engine" in r[1]["kw"] and r[1]["shared"] == 19724, r[1]
    assert r[2]["genres"] is None and r[2]["kw"] is None and r[2]["shared"] is None, r[2]
    assert [r[i]["added"] for i in (1, 2, 3)] == [0, 0, 100] and r[3]["remix"] == 1
    # 3 が一時的に抜けて、また戻っても、収録日は変わらない
    build(c, PROJECTS[:2])
    enrich_db.enrich(c, j, b, "docs/assets", today=101)
    build(e, PROJECTS)
    enrich_db.enrich(e, j, c, "docs/assets", today=102)
    r = read(e)
    assert r[3]["added"] == 100 and r[4]["added"] == 102, r
    assert r[4]["genres"] == ",3d,render,algorithm," and "地形生成" not in (r[4]["kw"] or ""), r[4]
print("PASS enrich_db")
