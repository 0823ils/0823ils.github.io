/* アプリ版(パソコン・Android)だけで動く部品。
   ・共同編集: アプリ専用の画面(サイトの /app/co/)を、アプリの中で開く(ログインはアプリの中に残る)
   ・サイトの画面の中で開いた BoostFrog(共同編集の部屋)でも、アプリのファイル保存を使えるようにする */
(function () {
  'use strict';
  var SITE = 'https://0823ils.github.io', JA = !/^en/i.test(new URLSearchParams(location.search).get('lang') || document.documentElement.lang || 'ja');
  function T(ja, en) { return JA ? ja : en; }

  /* 左上の ☰ はサイトのメニューを開くボタン。アプリにはサイトのメニューがないので出さない */
  function noMenu() {
    var m = document.getElementById('twcMenuBtn'), h = document.getElementById('twcHomeBtn');
    if (m) m.style.display = 'none'; if (h) { h.style.cursor = 'default'; h.removeAttribute('title'); h.onclick = null; }
  }

  /* ---------- 部屋の中の BoostFrog ---------- */
  if (window.top !== window) {
    if (/[?&](nochat|app)=1/.test(location.search)) noMenu();
    /* パソコン版のアプリ(1.2.0まで)は、中で開いたサイトの画面に、ファイルへ書き込む許可を出していない。
       保存先を選ぶ画面を使うと、空のファイルだけができて止まるので、ダウンロードと、ふつうのファイル選びにする */
    if (/ Electron\//.test(navigator.userAgent)) {
      ['showSaveFilePicker', 'showOpenFilePicker'].forEach(function (k) { try { Object.defineProperty(window, k, { value: undefined, configurable: true, writable: true }); } catch (e) {} });
    }
    var top = null; try { top = window.top.__bfApp ? window.top : null; } catch (e) {}   // パソコン版は別の出どころなので、ブラウザのしくみのまま動く
    if (!top) return;
    window.__bfApp = top.__bfApp;
    window.showOpenFilePicker = function (o) { return top.showOpenFilePicker(o); };
    window.showSaveFilePicker = function (o) { return top.showSaveFilePicker(o); };
    if (top.__bfApp === 'android') {
      var mine = function (a) { return a && a.hasAttribute('download') && /^(blob|data):/.test(a.href); };
      var save = async function (href, name) {
        try { var b = await (await fetch(href)).arrayBuffer(), r = await top.__bfNative.save(name || 'download'); if (r) await top.__bfNative.write(r.token, b); }
        catch (e) { alert(T('保存できませんでした: ', 'Could not save: ') + (e && e.message || e)); }
      };
      var click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { if (mine(this)) return void save(this.href, this.download); return click.call(this); };
      document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[download]'); if (mine(a)) { e.preventDefault(); save(a.href, a.download); } }, true);
    }
    return;
  }

  /* ---------- アプリの一番外の画面 ---------- */
  if (!window.__bfApp) return;
  noMenu();
  var box = null, css = document.createElement('style');
  css.textContent = '#bf-co{position:fixed;inset:0;z-index:2147483100;background:var(--bg,#eef4f0)}#bf-co iframe{width:100%;height:100%;border:0;display:block}' +
    '#bfWinBtn{flex:none;width:34px;padding:0!important}#bfWinBtn svg{width:18px;height:18px;vertical-align:-4px}' +
    '#bfCoBtn{flex:none;white-space:nowrap}@media(max-width:700px){#bfCoBtn .t{display:none}#bfCoBtn{width:34px;padding:0!important}}#bfCoBtn svg{width:18px;height:18px;vertical-align:-4px}@media(min-width:701px){#bfCoBtn svg{margin-right:5px}}';
  document.head.appendChild(css);
  function close() { if (box) { box.remove(); box = null; } }
  window.addEventListener('message', function (e) { if (box && e.origin === SITE && e.data && e.data.bf === 'co-close' && e.source === box.firstChild.contentWindow) close(); });
  function open() {
    if (box) return;
    if (!navigator.onLine) { alert(T('共同編集には、インターネットが必要です。', 'Co-editing needs an internet connection.')); return; }
    if (window.__bfApp === 'desktop' && !window.__bfNative.site) {
      if (confirm(T('共同編集を使うには、アプリを新しくする必要があります。\nダウンロードのページを開きますか？', 'Please update the app to use co-editing. Open the download page?'))) window.open(SITE + '/app/', '_blank');
      return;
    }
    box = document.createElement('div'); box.id = 'bf-co';
    var f = document.createElement('iframe'), dark = document.documentElement.getAttribute('data-theme') === 'dark';
    f.title = T('共同編集', 'Co-edit'); f.allow = 'fullscreen; clipboard-read; clipboard-write; microphone; camera; autoplay; gamepad; midi; display-capture';
    f.src = SITE + '/app/co/?theme=' + (dark ? 'dark' : 'light') + (JA ? '' : '&lang=en');
    box.append(f); document.body.appendChild(box);
  }
  window.__bfCoEdit = open;
  /* Finder などからファイルを開いたら、共同編集の画面は閉じる(開いたままだと、後ろで読み込まれて、何も起きないように見える) */
  if (window.__bfNative && window.__bfNative.onFile) window.__bfNative.onFile(close);
  function button() {
    var o = document.getElementById('openFileButton'); if (!o || document.getElementById('bfCoBtn')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'bfCoBtn'; b.title = T('みんなで同じ作品を編集する', 'Edit a project together'); b.setAttribute('aria-label', T('共同編集', 'Co-edit'));
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/></svg><span class="t"></span>';
    b.querySelector('.t').textContent = T('共同編集', 'Co-edit'); b.onclick = open;
    var g = document.querySelector('.topbar .url-load-group'); if (g && g.parentNode) g.parentNode.insertBefore(b, g); else o.after(b);
    if (window.__bfNative && window.__bfNative.newWindow) {
      var n = document.createElement('button'); n.type = 'button'; n.id = 'bfWinBtn'; n.title = T('新しいウィンドウ', 'New window'); n.setAttribute('aria-label', n.title);
      n.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7 4h12a2 2 0 0 1 2 2v10M10 11v5M7.500 13.500h5"/></svg>';
      n.onclick = function () { window.__bfNative.newWindow(); }; b.after(n);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', button); else button();

  /* ---------- 新しい版(Android) ----------
     アプリが自分で取りこむ新しい版は、アプリを完全に閉じて開き直すまで使われない(戻るボタンでは裏で動き続ける)。
     そこで、新しい版があれば知らせて、その場で切りかえられるようにする */
  if (window.__bfApp !== 'android') return;
  var bar = null, last = 0, no = 0;
  function go() {
    if (window.__bfDirty && window.__bfDirty() && !confirm(T('保存していない変更があります。先に保存してください。\nこのまま新しい版にしますか？', 'You have unsaved changes. Switch to the new version anyway?'))) return;
    try { sessionStorage.setItem('bf-now', '1'); } catch (e) {}
    location.href = '/boostfrog/w/now.html?lang=' + (JA ? 'ja' : 'en');
  }
  function tell(v) {
    if (bar) return; bar = document.createElement('div'); bar.id = 'bf-new'; bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:2147483050;box-sizing:border-box;max-width:460px;margin:0 auto;display:flex;gap:10px;align-items:center;background:#173b2b;color:#fff;font:600 14px/1.5 system-ui,sans-serif;padding:10px 12px 10px 16px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.35)';
    var t = document.createElement('span'), a = document.createElement('button'), x = document.createElement('button'); t.style.flex = '1'; t.textContent = T('新しい版があります', 'A new version is available');
    a.type = x.type = 'button'; a.textContent = T('今すぐ使う', 'Use it now'); a.style.cssText = 'min-height:44px;padding:0 16px;border:0;border-radius:9px;background:#fff;color:#16241d;font:600 14px system-ui'; a.onclick = go;
    x.textContent = '×'; x.setAttribute('aria-label', T('閉じる', 'Close')); x.style.cssText = 'min-width:44px;min-height:44px;border:0;background:none;color:#fff;font:20px system-ui'; x.onclick = function () { no = v; bar.remove(); bar = null; };
    bar.append(t, a, x); document.body.appendChild(bar);
  }
  function look() {
    if (document.hidden || !navigator.onLine || Date.now() - last < 600000) return; last = Date.now();
    fetch('/boostfrog/w/ver.txt', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (s) { var v = /^\d+\s*$/.test(s) ? +s : 0; if (v > (window.__bfVer || 0) && v !== no) tell(v); }).catch(function () { last = 0; });
  }
  setTimeout(look, 4000); document.addEventListener('visibilitychange', look);
})();
