"""Run from the repo root with Playwright for Python and Chromium.

SQL_JS_DIR must contain sql-wasm.js and sql-wasm.wasm from sql.js 1.10.2.
Set CHROMIUM_PATH to use a system Chromium. No requests reach live services.
"""
import os
import io
import json
import zipfile
import hashlib
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import sync_playwright

DOCS = Path("docs").resolve()
SQL = Path(os.environ["SQL_JS_DIR"])
BASE = "http://localhost:8133/"
CORS = {"Access-Control-Allow-Origin": "*"}
PID = 1397546413


def serve(route):
    u = urlparse(route.request.url)
    if u.hostname == "localhost":
        path = (DOCS / u.path.lstrip("/")).resolve()
        if not path.is_relative_to(DOCS):
            return route.abort()
        if path.is_dir():
            path = path / "index.html"
        if u.path.startswith("/project/") and not path.is_file():
            path = DOCS / "404.html"
        if path.is_file():
            return route.fulfill(path=path)
        return route.fulfill(status=404, body="")
    if u.hostname == "cdnjs.cloudflare.com" and Path(u.path).name in ("sql-wasm.js", "sql-wasm.wasm"):
        return route.fulfill(path=SQL / Path(u.path).name, headers=CORS)
    if u.hostname == "projects.scratch.mit.edu":
        image = b'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#96dea1"/></svg>'
        asset = hashlib.md5(image, usedforsecurity=False).hexdigest()
        project = {"targets": [{
            "isStage": True, "name": "Stage", "variables": {}, "lists": {},
            "broadcasts": {}, "blocks": {}, "comments": {}, "currentCostume": 0,
            "costumes": [{"name":"Test", "assetId":asset, "md5ext":asset+".svg",
                          "dataFormat":"svg", "rotationCenterX":240, "rotationCenterY":180}],
            "sounds": [], "volume": 100, "layerOrder": 0,
        }], "monitors": [], "extensions": [], "meta": {"semver": "3.0.0"}}
        sb3 = io.BytesIO()
        with zipfile.ZipFile(sb3, "w") as z:
            z.writestr("project.json", json.dumps(project))
            z.writestr(asset + ".svg", image)
        return route.fulfill(body=sb3.getvalue(), content_type="application/zip", headers=CORS)
    if u.hostname == "trampoline.turbowarp.org":
        return route.fulfill(json={"title": "Test", "project_token": "fixture"}, headers=CORS)
    if "/api/" in u.path:
        return route.fulfill(json={"items": [], "ids": [PID], "ratings": {},
                                   "instructions": "Test", "description": "Test"}, headers=CORS)
    route.abort()


def open_page(page, path=""):
    page.goto(BASE + path, wait_until="domcontentloaded")
    page.wait_for_selector("#main-ui")


def search(page):
    open_page(page)
    for word in ["3D", "AI"]:
        page.fill("#home-q", word)
        page.press("#home-q", "Enter")
        page.wait_for_selector("#s-results .project-card")
        if word == "3D":
            page.click("#mode-home-btn")
    page.go_back()
    page.go_back()
    assert page.input_value("#query") == "3D" and "q=3D" in page.url
    page.go_forward()
    page.go_forward()
    assert page.input_value("#query") == "AI" and "q=AI" in page.url
    print("PASS history")
    page.evaluate("""() => {
        window.responses = {};
        window.originalApi = apiCall;
        apiCall = (method,path,body) => {
            if (path.startsWith('/api/genres?')) return new Promise((ok,fail) => {
                responses[path.split('=').pop()] = {ok,fail};
            });
            if (method === 'PUT') return Promise.resolve({mine:['3d'], confirmed:[], votes:{}});
            return originalApi(method,path,body);
        };
        window.choose = v => {
            document.querySelector('#s-genre-filter').value = v;
            onGenreFilterChange('s');
        };
        document.querySelector('#query').value = '';
        choose('physics'); choose('3d');
        responses['3d'].ok({ids:[1397546413]});
    }""")
    page.evaluate("responses.physics.ok({ids:[]})")
    page.wait_for_selector('#s-results [data-id="1397546413"]')
    assert page.evaluate("sGenre") == "3d" and "g=3d" in page.url
    page.evaluate("choose('engine'); clearFilter('s','genre'); responses.engine.fail(new Error())")
    assert page.evaluate("sGenre") == "" and "g" not in parse_qs(urlparse(page.url).query)
    page.evaluate("choose('3d')")
    page.evaluate("""async () => {
        loginUser={username:'fixture'}; currentRateId=1397546413; rateGenre={mine:[]};
        await toggleGenreVote('3d');
        loginUser=null; currentRateId=null;
    }""")
    assert page.evaluate("!!genreRequests['3d']") and "0件" not in page.inner_text("#s-status")
    page.evaluate("responses['3d'].ok({ids:[1397546413]})")
    page.wait_for_selector('#s-results [data-id="1397546413"]')
    page.evaluate("() => { apiCall = originalApi; }")
    print("PASS async filter ordering, clear and vote")
    page.route("**/api/genres?**", lambda r: r.fulfill(status=503, json={}, headers=CORS))
    open_page(page, "?m=s&g=engine&low=1&t=all&lang=en")
    page.wait_for_selector("#s-status button")
    assert "g=engine" in page.url and page.is_checked("#s-show-low")
    assert page.evaluate("localStorage.getItem('twc_show_low')") is None
    page.unroute("**/api/genres?**")
    page.click("#s-status button")
    page.wait_for_selector("#s-results .project-card")
    assert "low=1" in page.url
    print("PASS shared filters, failure and retry")


def languages(page):
    open_page(page)
    page.evaluate("setLang('ja')")
    open_page(page, "?lang=en")
    page.reload()
    page.wait_for_selector("#main-ui")
    assert "lang=en" in page.url and page.evaluate("currentLang") == "en"
    assert page.evaluate("localStorage.lang_pref") == "ja"
    assert page.get_attribute("#header-mode-nav", "aria-label") == "Page navigation"
    assert page.locator(".home-tile.topic:visible").count() == 3
    assert page.locator("#home-tiles").inner_text().find("Ranking") == -1
    page.click("#mode-rank-btn")
    page.wait_for_selector("#rank-list .rank-stat")
    for lang, word in [("ja", "今週"), ("en", "This week")]:
        page.evaluate("setLang('" + lang + "')")
        assert word in page.inner_text("#rank-list"), page.inner_text("#rank-list")[:250]
    page.click("#mode-saved-btn")
    for lang, word in [("ja", "ログイン"), ("en", "Log in")]:
        page.evaluate("setLang('" + lang + "')")
        assert word in page.inner_text("#saved-section")
    open_page(page, "?m=c&room=collab&lang=en")
    assert "Build together" in page.inner_text("#co-view")
    page.evaluate("""() => {
        loginUser={username:'fixture'};
        coPaint(); coBox('co-new');
        document.querySelector('#co-new-t').value='Draft';
        setLang('ja');
    }""")
    assert page.input_value("#co-new-t") == "Draft" and "部屋の名前" in page.inner_text("#co-view")
    page.evaluate("setLang('en');loginUser=null")
    assert "Room name" in page.inner_text("#co-view")
    print("PASS home, rank, saved, collab, labels")
    open_page(page, "?lang=en")
    page.locator("#home-rows .card-link").first.click()
    page.wait_for_url("**/project/*?lang=en")
    player = page.frame_locator("iframe").first
    player.locator("#twc-load-error").wait_for()
    print("Player", player.locator("#twc-load-error").inner_text()[:110])
    assert "WebGL" in player.locator("#twc-load-error").inner_text()
    assert "Try again" in player.locator("#twc-load-error").inner_text()
    player.get_by_text("Instructions", exact=True).first.wait_for()
    page.goto(BASE + "project/" + str(PID), wait_until="domcontentloaded")
    page.frame_locator("iframe").first.get_by_text("Instructions", exact=True).first.wait_for()
    assert page.get_attribute("html","lang") == "en"
    print("PASS project transition, stored language, WebGL error")


def layout(page):
    open_page(page)
    page.click("#mode-search-btn")
    page.click("#s-filter-btn")
    for w in [320, 360, 390, 768, 1350]:
        page.set_viewport_size({"width": w, "height": 800})
        for lang in ["ja", "en"]:
            page.evaluate("setLang('" + lang + "')")
            dims = page.evaluate("""() => {
                const rect = s => document.querySelector(s).getBoundingClientRect();
                return [document.documentElement.scrollWidth, rect('#mode-saved-btn').right,
                  Math.abs(rect('.sort-label').y-rect('#s-sort-select').y),
                  Math.abs(rect('#s-loves-min').y-rect('#s-loves-max').y),
                  document.querySelector('.header-logo').scrollWidth - rect('.header-logo').width];
            }""")
            assert dims[0] <= w and dims[1] <= w and dims[2] < 12 and dims[3] < 1 and dims[4] < 1, (w, lang, dims)
    page.set_viewport_size({"width": 360, "height": 800})
    page.click("#mode-home-btn")
    for name in [".save-btn", ".card-short-btn"]:
        assert page.locator("#home-rows " + name).first.bounding_box()["height"] >= 40
    page.click("#nav-btn")
    page.click("#drawer-saved")
    page.wait_for_selector("#saved-section")
    print("PASS five widths in both languages, tap sizes, drawer")
    page.set_viewport_size({"width": 760, "height": 360})
    page.click("#mode-short-btn")
    fr = page.frame_locator(".sh-slide.cur iframe")
    fr.locator("#bfeErr").wait_for()
    assert fr.get_by_text("Next project", exact=True).evaluate(
        "e => e.getBoundingClientRect().bottom <= window.innerHeight")
    assert page.locator(".sh-slide.cur .sh-star").first.bounding_box()["width"] >= 40
    fr.get_by_text("Next project", exact=True).click()
    page.wait_for_function("shortCur === 1")
    print("PASS landscape next")
    metrics = page.evaluate("""async () => {
        clearTimeout(shortTimer); shortObs.disconnect();
        let results=[];
        for (let count of [40,300]) {
            if (count > shortIds.length) shortAppend(count - shortIds.length + 10);
            shortCur = Math.min(count, shortIds.length)-2;
            shortSync(); await shortLoadRatings();
            let n = document.querySelectorAll('.sh-slide iframe').length;
            results.push([shortIds.length, lastShortWindow.length, n]);
        }
        return results;
    }""")
    assert metrics[-1][0] >= 295 and all(r[1] <= 3 and r[2] <= 3 for r in metrics)
    print("PASS shorts [items, active window, frames]", metrics)


def guides(page):
    for kind, suffix in [("guides",""), ("tutorials","&ext=1")]:
        calls = []
        pattern = "**/api/chat/" + kind + "**"
        def response(r):
            calls.append(1)
            if len(calls) < 3:
                return r.fulfill(status=503, json={}, headers=CORS)
            return r.fulfill(json={"items":[]}, headers=CORS)
        page.route(pattern, response)
        open_page(page, "?m=g&lang=en" + suffix)
        page.wait_for_selector(".gd-fail")
        assert "503" in page.inner_text(".gd-fail") and len(calls) == 2, calls
        page.click(".gd-fail .primary")
        page.wait_for_function("(gd.view==='ext'?tut:gd).state === 'done'")
        assert len(calls) == 3
        page.unroute(pattern)
        print("PASS", kind, "retry, failure and recovery")


if __name__ == "__main__":
    assert Path("index.html").read_bytes() == (DOCS / "index.html").read_bytes()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--disable-webgl"])
        for test in [search, languages, layout, guides]:
            page = browser.new_page(viewport={"width": 1350, "height": 800}, has_touch=test == layout)
            page.set_default_timeout(8000)
            page.route("**/*", serve)
            errors = []
            page.on("pageerror", lambda error: errors.append(error.stack[:320]))
            try:
                test(page)
                assert not errors, errors
            except Exception:
                print("FAILED",test.__name__,errors,page.url)
                raise
            finally:
                page.close()
        browser.close()

        # With the software renderer enabled the same local SB3 must load.
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),
                                     args=["--use-gl=angle", "--use-angle=swiftshader"])
        page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
        page.route("**/*", serve)
        page.set_default_timeout(12000)
        page.goto(BASE + "project/" + str(PID) + "?lang=en", wait_until="domcontentloaded")
        player = page.frame_locator("iframe").first
        player.locator("#runButton:enabled").wait_for()
        assert not player.locator("#twc-load-error").count()
        player.locator("#runButton").click()
        assert player.locator("#status.error").count() == 0
        print("PASS WebGL enabled: local SB3 loaded and started")
        browser.close()
