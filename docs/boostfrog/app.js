/* アプリ版(パソコン・Android)だけで動く部品。
   ・共同編集: サイトの「共同開発」の画面を、アプリの中で開く(ログインはアプリの中に残る)
   ・サイトの画面の中で開いた BoostFrog(共同編集の部屋)でも、アプリのファイル保存を使えるようにする */
(function () {
  'use strict';
  var SITE = 'https://0823ils.github.io', JA = !/^en/i.test(new URLSearchParams(location.search).get('lang') || document.documentElement.lang || 'ja');
  function T(ja, en) { return JA ? ja : en; }

  /* ---------- 部屋の中の BoostFrog ---------- */
  if (window.top !== window) {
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
  var box = null, css = document.createElement('style');
  css.textContent = '#bf-co{position:fixed;inset:0;z-index:2147483100;display:flex;flex-direction:column;background:var(--bg,#eef4f0)}#bf-co header{flex:none;height:36px;display:flex;align-items:center;gap:8px;padding:0 8px;background:#17955a;color:#fff;font:600 13px/1 system-ui,sans-serif}' +
    '#bf-co header button{height:28px;padding:0 12px;border:1px solid rgba(255,255,255,.5);border-radius:8px;background:transparent;color:#fff;font:inherit;cursor:pointer}#bf-co header button:focus-visible{outline:2px solid #fff;outline-offset:2px}#bf-co header span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#bf-co iframe{flex:1;min-height:0;width:100%;border:0;display:block}' +
    '#bfCoBtn{flex:none;white-space:nowrap}@media(max-width:700px){#bfCoBtn .t{display:none}#bfCoBtn{width:34px;padding:0!important}}#bfCoBtn svg{width:18px;height:18px;vertical-align:-4px}@media(min-width:701px){#bfCoBtn svg{margin-right:5px}}';
  document.head.appendChild(css);
  function close() { if (box && confirm(T('共同編集を閉じて、BoostFrog に戻りますか？\n（部屋の作品はサーバーに保存されています）', 'Close co-editing and return to BoostFrog?'))) { box.remove(); box = null; } }
  function open() {
    if (box) return;
    if (!navigator.onLine) { alert(T('共同編集には、インターネットが必要です。', 'Co-editing needs an internet connection.')); return; }
    if (window.__bfApp === 'desktop' && !window.__bfNative.site) {
      if (confirm(T('共同編集を使うには、アプリを新しくする必要があります。\nダウンロードのページを開きますか？', 'Please update the app to use co-editing. Open the download page?'))) window.open(SITE + '/app/', '_blank');
      return;
    }
    box = document.createElement('div'); box.id = 'bf-co';
    var h = document.createElement('header'), b = document.createElement('button'), t = document.createElement('span'), f = document.createElement('iframe');
    b.type = 'button'; b.textContent = T('BoostFrog に戻る', 'Back to BoostFrog'); b.onclick = close; t.textContent = T('共同編集', 'Co-edit');
    f.title = T('共同編集', 'Co-edit'); f.allow = 'fullscreen; clipboard-read; clipboard-write; microphone; camera; autoplay; gamepad; midi; display-capture';
    f.src = SITE + '/?m=c&room=collab' + (JA ? '' : '&lang=en');
    h.append(b, t); box.append(h, f); document.body.appendChild(box);
  }
  window.__bfCoEdit = open;
  function button() {
    var o = document.getElementById('openFileButton'); if (!o || document.getElementById('bfCoBtn')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'bfCoBtn'; b.title = T('みんなで同じ作品を編集する', 'Edit a project together'); b.setAttribute('aria-label', T('共同編集', 'Co-edit'));
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/></svg><span class="t"></span>';
    b.querySelector('.t').textContent = T('共同編集', 'Co-edit'); b.onclick = open;
    var g = document.querySelector('.topbar .url-load-group'); if (g && g.parentNode) g.parentNode.insertBefore(b, g); else o.after(b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', button); else button();
})();
