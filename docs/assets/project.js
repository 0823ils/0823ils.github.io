/* /project/<作品ID> の画面（中で BoostFrog を開く）。404.html と docs/project/*.html の両方が読む。
   docs/project/ には、Discord などに貼ったときサムネを出すためのページがある（project_pages.py が作る） */
try{var t=localStorage.getItem('twc_theme')||'light';document.documentElement.setAttribute('data-theme',t==='dark'||t==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');if(document.documentElement.getAttribute('data-theme')==='dark')document.querySelector('meta[name=theme-color]').content='#123b27'}catch(e){}
(function () { var s = document.createElement('style'); s.textContent = `
html{background:#edf4f0}html[data-theme="dark"]{background:#0f1613}
body{margin:0;font-family:sans-serif;background:#edf4f0;color:#111}
html[data-theme="dark"] body{background:#0f1613;color:#e6efea}
#nf{text-align:center;padding:48px}
/* 中の画面が出るまでの表示(題名・絵・戻る)。長くかかったら、やり直すボタンも出す */
#wt{position:fixed;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;box-sizing:border-box;background:var(--s);color:var(--i);text-align:center;font-family:system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;overflow:auto}
#wt img{width:min(320px,70vw);aspect-ratio:4/3;object-fit:cover;border-radius:12px;background:var(--t)}
#wt b{font-size:18px;max-width:90vw;overflow-wrap:anywhere}#wt span{font-size:13px;opacity:.8}
#wt div{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
#wt a,#wt button{padding:9px 16px;border:1px solid var(--b);border-radius:18px;background:none;color:var(--b);font:700 14px system-ui,sans-serif;text-decoration:none;cursor:pointer}
/* 高さは「いつでも見えている分」(svh)にする。dvh は、アドレスバーのない全画面のアプリでも、バーが消えた分まで広く出ることがあり、下が画面の外に隠れる */
html,body{height:100%;overflow:hidden;overscroll-behavior:none}
iframe{display:block;position:fixed;left:0;top:0;width:100%;height:100%;height:calc(min(100svh,100dvh) - env(safe-area-inset-bottom,0px));border:0}
/* 左上の3本線で開くメニュー（サイトのメニューと同じ中身） */
:root{--s:#fff;--i:#1f3329;--b:#11794a;--t:#e3f5eb}
html[data-theme="dark"]{--s:#18211d;--i:#e6efea;--b:#5fd99f;--t:#1c3a2a;color-scheme:dark}
#sb-back{position:fixed;inset:0;z-index:10;background:rgba(16,42,29,.42);opacity:0;visibility:hidden;transition:opacity .24s,visibility 0s .24s}
#sb{position:fixed;inset:0 auto 0 0;z-index:11;box-sizing:border-box;width:min(340px,86vw);overflow-y:auto;overscroll-behavior:contain;padding:24px 14px calc(24px + env(safe-area-inset-bottom));border-radius:0 16px 16px 0;background:var(--s);box-shadow:8px 0 30px rgba(0,0,0,.22);transform:translateX(-110%);visibility:hidden;transition:transform .26s cubic-bezier(.2,.75,.25,1),visibility 0s .26s;font-family:system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}
.sb-on #sb{transform:none;visibility:visible;transition:transform .26s cubic-bezier(.2,.75,.25,1),visibility 0s}
.sb-on #sb-back{opacity:1;visibility:visible;transition:opacity .24s,visibility 0s}
#sb b{display:block;padding:8px 12px 20px;color:var(--b);font-size:19px;font-weight:800}
#sb a{display:block;padding:15px 12px;margin:3px 0;border-radius:9px;color:var(--i);font-size:15px;font-weight:700;text-decoration:none}
#sb a:hover{background:var(--t);color:var(--b)}
#sb a:focus-visible{outline:2px solid var(--b);outline-offset:-2px}
`; document.head.appendChild(s); })();
(function () {
  var p = location.pathname;
  if (p.indexOf('/scratch-TWC/') === 0) {
    location.replace(p.slice('/scratch-TWC'.length) + location.search + location.hash);
    return;
  }
  var m = p.match(/^\/project\/(\d{1,12})\/?$/);
  if (!m) return;
  var hide = document.createElement('style'); hide.textContent = '#nf{display:none}'; document.head.appendChild(hide);   // 作品を開く前に「見つかりません」を一瞬見せない
  var id = m[1];
  var lang = new URLSearchParams(location.search).get('lang');
  if (lang !== 'ja' && lang !== 'en') {
    try { lang = localStorage.getItem('lang_pref'); } catch (_) {}
    if (lang !== 'en') lang = 'ja';
  }
  document.documentElement.lang = lang;
  function T(ja, en) { return lang === 'en' ? en : ja; }
  function localized(path) {
    var url = new URL(path, location.origin);
    url.searchParams.set('lang', lang);
    return url.href;
  }

  // 「最近見た作品」。この端末だけに残す（ホームに出す。discover.js の DC_SEEN と同じ名前）
  function seen(pid) {
    try {
      var l = JSON.parse(localStorage.getItem('twc_seen') || '[]'), n = Number(pid);
      if (!Array.isArray(l)) l = [];
      localStorage.setItem('twc_seen', JSON.stringify([n].concat(l.filter(function (x) { return x !== n; })).slice(0, 60)));
    } catch (_) {}
  }
  seen(id);

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  document.addEventListener('DOMContentLoaded', function () {
    if (document.title === 'scratch TWC') document.title = 'BoostFrog - ' + id;
    var f = el('iframe');
    f.src = '/boostfrog/?v=288' + location.search.replace(/^\?/, '&') + '#' + id;
    f.title = 'BoostFrog';
    f.allow = 'fullscreen; autoplay; clipboard-read; clipboard-write; gamepad; microphone; camera; accelerometer; gyroscope';
    f.allowFullscreen = true;
    document.body.textContent = '';
    document.body.append(f);
    // 待っている間の表示
    var og = function (k) { var m = document.querySelector('meta[property="og:' + k + '"]'); return m ? m.content : ''; };
    var wt = el('div'), pic = el('img'), say = el('span', '', T('作品を開いています…', 'Opening project…')), acts = el('div'), bk = el('button', '', T('← 一覧に戻る', '← Back to projects')), t0 = Date.now(), late = false;
    wt.id = 'wt'; pic.alt = ''; pic.src = og('image') || 'https://uploads.scratch.mit.edu/get_image/project/' + id + '_480x360.png'; pic.onerror = function () { pic.remove(); };
    bk.type = 'button'; bk.onclick = function () { goBack(); };
    say.setAttribute('role', 'status'); acts.append(bk);
    wt.append(pic, el('b', '', og('title') || T('作品 ', 'Project ') + id), el('span', '', og('description').replace(/^作者[:：]\s*/, T('作者: ', 'By '))), say, acts); document.body.append(wt);
    var look = setInterval(function () {
      var up = false; try { up = !!f.contentDocument.getElementById('loadingOverlay') && !!f.contentDocument.body.offsetHeight; } catch (_) {}
      if (up) { clearInterval(look); wt.remove(); f.focus(); return; }
      if (!late && Date.now() - t0 > 15000) {
        late = true; say.textContent = T('時間がかかっています。通信が遅いか、切れているかもしれません。', 'This is taking longer than usual. Check your connection or try again.');
        var again = el('button', '', T('もう一度読み込む', 'Try again')), sc = el('a', '', T('Scratchで見る', 'View on Scratch'));
        again.type = 'button'; again.onclick = function () { location.reload(); }; sc.href = 'https://scratch.mit.edu/projects/' + id + '/';
        acts.append(again, sc);
      }
    }, 100);
    // 見えている高さより大きくなっていたら、縮める。?size=1 を付けると、測った値を画面に出す(調べる用)
    var probe = function (css) { var e = el('div'); e.style.cssText = 'position:fixed;top:0;width:0;visibility:hidden;height:' + css; document.body.append(e); var h = e.getBoundingClientRect().height; e.remove(); return h; };
    var info = null;
    function fitFrame() {
      f.style.maxHeight = ''; var vv = window.visualViewport, v = { svh: probe('100svh'), dvh: probe('100dvh'), lvh: probe('100lvh'), inner: innerHeight, outer: outerHeight, client: document.documentElement.clientHeight, vv: vv && vv.scale === 1 ? Math.round(vv.height) : 0, screen: screen.height, env: probe('env(safe-area-inset-bottom,0px)') };
      var max = Math.min.apply(null, [v.svh, v.inner, v.outer, v.client, v.vv].filter(function (n) { return n > 100; }));
      if (f.getBoundingClientRect().height > max + 1 && !document.fullscreenElement) f.style.maxHeight = max + 'px';
      if (info) info.textContent = JSON.stringify(v) + ' → ' + Math.round(f.getBoundingClientRect().height);
    }
    if (/[?&]size=1/.test(location.search)) { info = el('div'); info.style.cssText = 'position:fixed;left:0;right:0;top:120px;z-index:99;padding:8px;background:#000;color:#fff;font:13px monospace;word-break:break-all'; document.body.append(info); }
    fitFrame(); window.addEventListener('resize', fitFrame); if (window.visualViewport) visualViewport.addEventListener('resize', fitFrame); document.addEventListener('fullscreenchange', fitFrame); [300, 1500].forEach(function (t) { setTimeout(fitFrame, t); });
    window.addEventListener('message', function (e) {
      if (e.source !== f.contentWindow || !e.data) return;
      if (/^\d{1,12}$/.test(String(e.data.twcProjectLink || ''))) {   // BoostFrog の中で別の作品を開いたら、アドレスと題名を合わせる
        try { history.replaceState(null, '', '/project/' + e.data.twcProjectLink + location.search); } catch (_) {}
        seen(e.data.twcProjectLink);
        if (e.data.title) document.title = String(e.data.title) + ' - scratch TWC';
      }
      if (e.data.twc === 'back') goBack();
      if (e.data.twc === 'home') location.href = localized('/');
      if (e.data.twc === 'menu') side(!document.body.classList.contains('sb-on'));
    });
    // 戻る: サイトの中から来たときは、もとの画面（一覧の見ていた場所）へ。直接開いたときは「見る・探す」へ
    var from = '';
    try { var ru = new URL(document.referrer); if (ru.origin === location.origin && !/^\/project\//.test(ru.pathname)) from = ru.href; } catch (_) {}
    function goBack() {
      if (!from) { location.href = localized('/?m=b'); return; }
      var left = false;
      window.addEventListener('pagehide', function () { left = true; }, { once: true });
      try { sessionStorage.setItem('twc_ret_go', '1'); } catch (_) {}
      history.back();
      setTimeout(function () { if (!left) location.href = from; }, 600);   // 履歴で戻れなかったとき
    }
    // サイドバー
    var back = el('div'), sb = el('nav');
    back.id = 'sb-back'; sb.id = 'sb'; sb.setAttribute('aria-label', T('メニュー', 'Menu'));
    sb.appendChild(el('b', '', 'scratch-TWC'));
    [[T('ホーム', 'Home'), '/'], [T('見る・探す', 'Explore'), '/?m=b'], [T('話す', 'Chat'), '/?m=c'], [T('作り方・解説', 'Guides'), '/?m=g'], [T('Scratch連携', 'Scratch Link'), '/?m=l'], ['BoostFrog', '/?m=x'], [T('収録ユーザー一覧', 'Creators'), '/authors.html'], [T('BoostFrogをダウンロード', 'Download BoostFrog'), '/app/']].forEach(function (x) {
      var a = el('a', '', x[0]);
      a.href = localized(x[1]);
      sb.appendChild(a);
    });
    function side(on) {
      document.body.classList.toggle('sb-on', on);
      if (on) sb.querySelector('a').focus({ preventScroll: true }); else f.focus();
    }
    back.onclick = function () { side(false); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') side(false); });
    window.addEventListener('pageshow', function () { document.body.classList.remove('sb-on'); });   // 戻るで帰ってきたとき、開いたままにしない
    document.body.append(back, sb);
  });
})();
