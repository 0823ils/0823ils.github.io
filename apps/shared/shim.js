/* アプリ版だけで動く部品: ファイルを開く・保存する・関連付けで開く、を、アプリ本体(Electron / Android)につなぐ。
   アプリ本体は window.__bfNative を用意する:
     open(accept) → {token, name} か null / save(name) → {token, name} か null
     read(token) → ArrayBuffer / write(token, ArrayBuffer) / launch() → {token, name} か null / onFile(f) */
(function () {
  'use strict';
  var N = window.__bfNative; if (!N || window.top !== window) return;
  window.__bfApp = N.kind;
  document.title = 'BoostFrog';
  function handle(t) {
    return {
      kind: 'file', name: t.name,
      getFile: async function () { return new File([await N.read(t.token)], t.name); },
      createWritable: async function () {
        var parts = [];
        return {
          write: async function (d) { parts.push(d && d.type === 'write' ? d.data : d); },
          close: async function () { await N.write(t.token, await new Blob(parts).arrayBuffer()); },
          abort: async function () { parts = []; }
        };
      },
      queryPermission: async function () { return 'granted'; }, requestPermission: async function () { return 'granted'; }
    };
  }
  function stop() { return new DOMException('The user aborted a request.', 'AbortError'); }
  window.showOpenFilePicker = async function (o) {
    var acc = []; ((o && o.types) || []).forEach(function (t) { for (var k in t.accept || {}) acc = acc.concat(t.accept[k]); });
    var r = await N.open(acc.map(function (x) { return x.replace(/^\./, ''); })); if (!r) throw stop(); return [handle(r)];
  };
  window.showSaveFilePicker = async function (o) { var r = await N.save((o && o.suggestedName) || 'project.sb3'); if (!r) throw stop(); return handle(r); };

  /* Android の画面部品はダウンロードができないので、保存先を選ぶ画面にする */
  if (N.kind === 'android') {
    var saveLink = async function (href, name) {
      try { var b = await (await fetch(href)).arrayBuffer(), r = await N.save(name || 'download'); if (r) await N.write(r.token, b); }
      catch (e) { alert('保存できませんでした: ' + (e && e.message || e)); }
    };
    var click = HTMLAnchorElement.prototype.click;
    var mine = function (a) { return a && a.hasAttribute('download') && /^(blob|data):/.test(a.href); };
    HTMLAnchorElement.prototype.click = function () { if (mine(this)) return void saveLink(this.href, this.download); return click.call(this); };
    document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[download]'); if (mine(a)) { e.preventDefault(); saveLink(a.href, a.download); } }, true);
  }

  async function load(t) {
    for (var i = 0; i < 400 && typeof window.__twLoadProject !== 'function'; i++) await new Promise(function (r) { setTimeout(r, 50); });
    try {
      var h = handle(t), buf = await N.read(t.token);
      if (await window.__twLoadProject(buf, t.name) === false) throw new Error(window.__twLastLoadError || '読み込めないファイルです');
      window.__twSaveHandle = /\.sb3$/i.test(t.name) ? h : null;
    } catch (e) { alert('「' + t.name + '」を開けませんでした。\n' + (e && e.message || e)); }
  }
  N.onFile(function (t) {
    if (window.__bfDirty && window.__bfDirty() && !confirm('「' + t.name + '」を開きますか？\n（保存していない変更は消えます）')) return;
    load(t);
  });
  addEventListener('load', async function () { var t = await N.launch(); if (t) load(t); });
})();
