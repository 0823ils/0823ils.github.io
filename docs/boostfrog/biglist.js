/* 大きいリストのある作品を、少ないメモリで保存する。
   保存では、Scratch用の変換が何段も続けて作品全体を読み直す。変換に要るのはブロックだけなので、
     1. 作品を書き出す時に、大きいリストの中身を横によけて、目印だけを入れる
     2. 軽い作品で変換を全部すませる
     3. 最後に1回だけ、目印の所へ中身をそのまま戻す
   目印が全部そろっているかを確かめ、1つでも合わなければ、これまでのやり方で保存し直す。
   目印を入れるのは、この保存が作品を書き出している間だけ(共同編集で相手に渡す分などには入らない) */
(function (root) {
  'use strict';
  var T = root.__twBigMin || 0, EACH = T ? T - 1 : 1000, TOTAL = T ? 0 : 50000,   // __twBigMin は試験用: この個数以上のリストを全部対象にする
     FILES = ['project.json', 'tw_local_original.json'], NEED = ['Fast', 'Safe', 'Obj'], on = null, job = null, line = Promise.resolve();
  function VM() { return root.__scaf && root.__scaf.vm; }
  function len(v) { return v.__pk ? v.__pk.n : v.value.length; }
  function big(vm) { var n = 0; vm.runtime.targets.forEach(function (t) { if (t.isOriginal) for (var i in t.variables) { var v = t.variables[i]; if (v.type === 'list' && len(v) > EACH) n += len(v); } }); return n > TOTAL; }
  /* 中身を、JSON の文字(UTF-8)にしておく。少しずつ作るので、巨大な1本の文字列はできない */
  function bytes(v) {
    var E = new TextEncoder(), parts = [], n = 0, STEP = 20000;
    if (v.__pk) { for (var p = 0, g = root.__twPack.chunks(v.__pk), c; (c = g()); p++) { var d = JSON.stringify(c), w = E.encode((p ? ',' : '[') + d.slice(1, -1)); parts.push(w); n += w.length; } parts.push(E.encode(']')); return { parts: parts, size: n + 1 }; }
    var a = v.value;
    for (var i = 0; i < a.length; i += STEP) { var s = JSON.stringify(a.slice(i, i + STEP)), b = E.encode((i ? ',' : '[') + s.slice(1, -1)); parts.push(b); n += b.length; }
    parts.push(E.encode(']')); return { parts: parts, size: n + 1 };
  }
  /* scaf.js が、リストを書き出す時に呼ぶ */
  root.__twListOut = function (v) {
    if (root.__twPackOut) { var po = root.__twPackOut(v); if (po) return po; }   // 部屋に渡す時(roompack.js)
    if (v.__pk && !on) return root.__twPack.rows(v);   // 詰めたままにして、写しだけを渡す
    if (!on || !v.__pk && (!Array.isArray(v.value) || v.value.length <= EACH)) return v.value;
    var k = on.at.get(v); if (k === undefined) { k = on.lists.length; on.lists.push({ name: v.name, data: bytes(v) }); on.at.set(v, k); }
    return [on.key + k + '_'];
  };
  function fill(text, J, first) {
    var re = new RegExp('\\["' + J.key + '(\\d+)_"\\]', 'g'), E = new TextEncoder(), out = [], size = 0, at = 0, m, hit = {}, n = 0;
    if (first) JSON.parse(text).targets.forEach(function (t) { for (var i in t.lists || {}) { var l = t.lists[i], q = l[1].length === 1 && typeof l[1][0] === 'string' && l[1][0].indexOf(J.key) === 0 ? J.lists[parseInt(l[1][0].slice(J.key.length), 10)] : null; if (q && q.name !== l[0]) throw Error('名前が違う: ' + l[0]); } });
    var add = function (b) { out.push(b); size += b.length; };
    while ((m = re.exec(text))) { add(E.encode(text.slice(at, m.index))); at = m.index + m[0].length; J.lists[+m[1]].data.parts.forEach(add); hit[m[1]] = 1; n++; }
    add(E.encode(text.slice(at)));
    if (Object.keys(hit).length !== J.lists.length) throw Error('リストが足りない: ' + Object.keys(hit).length + '/' + J.lists.length);
    if (text.split(J.key).length - 1 !== n) throw Error('目印が残っている');
    var all = new Uint8Array(size), p = 0; out.forEach(function (b) { all.set(b, p); p += b.length; }); return all;
  }
  async function save(vm, prev, type) {
    var J = job = { key: '__twbig_' + Math.random().toString(36).slice(2, 12) + '_', lists: [], at: new Map() }, blob;
    try {
      blob = await prev('arraybuffer'); job = null; if (!J.lists.length) throw Error('対象がない');
      var zip = await vm.exports.JSZip.loadAsync(blob); blob = null;
      for (var i = 0; i < FILES.length; i++) { var f = zip.file(FILES[i]); if (!f) { if (!i) throw Error('project.json がない'); continue; } zip.file(FILES[i], fill(await f.async('string'), J, !i)); }
      J.lists = null; J.at = null;
      var r = await zip.generateAsync({ type: type || 'blob', mimeType: 'application/x.scratch.sb3', compression: 'DEFLATE' });
      root.__twBigDone = r; return r;
    } catch (e) { job = null; console.warn('[biglist] これまでのやり方で保存し直します:', e && e.message || e); return prev(type); }
  }
  /* 自動の保存(部屋・復元ポイント)では作れないほど大きいか。1本の文字列にできる長さと、1つのタブで使えるメモリを超えて、タブごと落ちるため */
  root.__twIsHuge = function () { try { var vm = VM(), n = 0; vm.runtime.targets.forEach(function (t) { if (t.isOriginal) for (var i in t.variables) { var v = t.variables[i]; if (v.type === 'list') n += len(v); } }); return n > 12e6; } catch (_) { return false; } };
  root.__twIsBig = function () { try { var vm = VM(); return !!vm && big(vm); } catch (_) { return false; } };   // restore.js が、復元ポイントの間隔を決めるのに使う
  function wrap() {
    var vm = VM(); if (!vm || !NEED.every(function (k) { return vm['__tw' + k + 'Wrapped']; })) return false; if (vm.__twBigWrapped) return true; vm.__twBigWrapped = true;
    var zip = vm._saveProjectZip; vm._saveProjectZip = function () { if (!job || this.__twNoConvert) return zip.apply(this, arguments); on = job; try { return zip.apply(this, arguments); } finally { on = null; } };
    var prev = vm.saveProjectSb3; vm.saveProjectSb3 = function (type) {
      if (vm.__twNoConvert || root.__twNoBig) return prev.call(vm, type);
      var go = function () { return big(vm) ? save(vm, function (t) { return prev.call(vm, t); }, type) : prev.call(vm, type); }, r = line.then(go, go);   // 保存が重なったら、順番にする
      line = r.then(function () {}, function () {}); return r;
    };
    return true;
  }
  if (!wrap()) var tm = setInterval(function () { if (wrap()) clearInterval(tm); }, 200);
})(window);
