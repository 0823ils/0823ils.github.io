/* Android 本体とのやりとり。window.__bfHost は、このサイトの一番外の画面にだけ渡される */
(function () {
  'use strict';
  var H = window.__bfHost; if (!H || window.top !== window) return;
  var n = 0, wait = {}, onFile = null;
  H.onmessage = function (e) {
    var m = JSON.parse(e.data); if (m.file) { if (onFile) onFile(m.file); return; }
    var w = wait[m.id]; delete wait[m.id]; if (w) m.error ? w[1](new Error(m.error)) : w[0](m.value === undefined ? null : m.value);
  };
  function call(op, a) { return new Promise(function (ok, ng) { a = a || {}; a.id = ++n; a.op = op; wait[a.id] = [ok, ng]; H.postMessage(JSON.stringify(a)); }); }
  window.__bfNative = {
    kind: 'android',
    open: function () { return call('open'); }, save: function (name) { return call('save', {name: name}); }, launch: function () { return call('launch'); },
    read: async function (t) { var r = await fetch('/__app/file/' + t, {cache: 'no-store'}); if (!r.ok) throw new Error('ファイルを読めませんでした'); return r.arrayBuffer(); },
    write: async function (t, buf) {
      var u = new Uint8Array(buf), S = 393216; await call('begin', {token: t});
      for (var i = 0; i < u.length; i += S) { var p = u.subarray(i, i + S), s = ''; for (var j = 0; j < p.length; j += 8192) s += String.fromCharCode.apply(null, p.subarray(j, j + 8192)); await call('chunk', {token: t, data: btoa(s)}); }
      await call('end', {token: t, size: u.length});
    },
    onFile: function (f) { onFile = f; }
  };
})();
