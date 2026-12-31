/* 部屋に渡す作品を、小さく詰める(詰め方は sb3pack.js)。
   大きいリストは書き出さずに目印だけを入れ、中身は別に縮める。前と同じ中身のリストは、縮めた物を使い回すので、編集のたびの保存が軽い */
(function (root) {
  'use strict';
  var P = root.__twSb3Pack, EACH = 1000, TOTAL = 50000, KEEP = 3e6, STEP = 40000, old = new WeakMap(); if (!P || !P.ok) return;   // 古いブラウザでは使わない(サーバーが、普通のSB3にして渡してくれる)
  var len = function (v) { return v.__pk ? v.__pk.n : Array.isArray(v.value) ? v.value.length : 0; }, rest = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
  function each(vm, f) { vm.runtime.targets.forEach(function (t) { if (t.isOriginal) for (var i in t.variables) { var v = t.variables[i]; if (v.type === 'list') f(v, t); } }); }
  /* 巨大な作品では、プログラムが作り直すリストの中身を入れない。
     1. OBJのブロックが作るリスト(元のOBJのリストがある時だけ)  2. 100万個より多く、「すべて削除」で空にしてから作り直しているリスト */
  function made(vm) {
    var N = root.__twObjNames || [], src = false, load = false, clr = {}, out = new Set(); each(vm, function (v) { if (/\.obj$/i.test(v.name) && len(v) > EACH) src = true; });
    vm.runtime.targets.forEach(function (t) { if (!t.isOriginal) return; var B = t.blocks._blocks; for (var i in B) { var b = B[i]; if (b.opcode === 'twcobj_load') load = true; else if (b.opcode === 'data_deletealloflist' && b.fields && b.fields.LIST) { var top = b; while (top.parent && B[top.parent]) top = B[top.parent]; if (/^(event_|procedures_definition|control_start_as_clone)/.test(top.opcode)) clr[b.fields.LIST.id] = 1; } } });
    each(vm, function (v) { if (src && load && N.indexOf(v.name) >= 0 || len(v) > 1e6 && !v.__pk && clr[v.id] && !/\.obj$/i.test(v.name)) out.add(v); }); return out;
  }
  function use(vm, huge) { var n = 0, big = 0, skip = huge ? made(vm) : new Set(); each(vm, function (v) { var l = len(v); if (l < EACH || skip.has(v)) return; n += l; if (!v.__pk) big += l; }); return n > TOTAL && big <= 12e6; }
  function same(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false; return true; }
  function reader(x) { if (x.pk) { var g = root.__twPack.chunks(x.pk); return function () { return g(); }; } return function (i) { var c = x.a.slice(i * STEP, i * STEP + STEP); return c.length ? c : null; }; }
  /* 縮めてから、元に戻して1つずつ比べる */
  async function enc(x) {
    var get = reader(x), u = await P.encode(async function (i) { await rest(); return get(i); }), D = P.decoder(u), r, i = 0, c = null, at = 0, n = 0; get = reader(x);
    while ((r = await D.next())) { for (var k = 0; k < r.length; k++) { if (!c || at === c.length) { c = get(i++); at = 0; if (!c) throw Error('リストの長さが違う'); } var a = c[at++]; if (!Object.is(a, r[k]) && JSON.stringify(a) !== JSON.stringify(r[k])) throw Error('リストの中身が違う'); } n += r.length; await rest(); }
    if (n !== x.n) throw Error('リストの長さが違う'); return u;
  }
  async function make(build, bin, huge) {
    var vm = root.__scaf.vm, key = '__twpk' + Math.random().toString(36).slice(2, 12) + '_', L = [], M = new Map(), sum = 0, skip = huge ? made(vm) : new Set(), z; api.left = [];
    root.__twPackOut = function (v) {
      var n = len(v); if (n < EACH) return null; if (skip.has(v)) { if (api.left.indexOf(v.name) < 0) api.left.push(v.name); return []; } var x = M.get(v);
      if (!x) { sum += n; x = { v: v, n: n, i: L.length, pk: v.__pk || null, a: null }; if (!x.pk) { var o = old.get(v); if (o && same(o.a, v.value)) { x.a = o.a; x.u = o.u; } else x.a = v.value.slice(); } else if (x.pk.enc) x.u = x.pk.enc; L.push(x); M.set(v, x); } return [key + x.i + '_'];
    };
    try { z = build(); } finally { root.__twPackOut = null; }
    if (!L.length) throw Error('対象がない');
    var l = P.list(await bin(z)), t = new TextDecoder().decode(await P.read(P.find(l, 'project.json'))); z = null; if (t.split(key).length - 1 !== L.length || L.some(function (x) { return t.indexOf(P.mark(key, x.i)) < 0; })) throw Error('目印が合わない');
    for (var q = 0; q < l.length; q++) if (l[q].name === 'project.json' && l[q].m === 0) l[q] = await P.make('project.json', l[q].data);
    for (var i = 0; i < L.length; i++) { var x = L[i]; if (!x.u) { x.u = await enc(x); if (x.pk) { x.pk.enc = x.u; x.pk.parts = null; } else if (sum <= KEEP) old.set(x.v, { a: x.a, u: x.u }); } l.push(await P.make('twpack/' + i, x.u, true)); }
    l.push(await P.make(P.INFO, new TextEncoder().encode(JSON.stringify({ v: 1, key: key, n: L.map(function (x) { return x.n; }) })))); return P.zip(l);
  }
  /* 開く時: 先に軽い作品を開き、そのあとリストに中身を入れる。文字に戻す量が少ないので、巨大なリストでもタブが落ちにくい */
  async function open(buf) {
    var l = P.list(buf), info = await P.info(l), got = {};
    var light = P.zip(l.filter(function (x) { return !/^twpack\//.test(x.name); }));
    return { buf: light.buffer, fill: async function (vm) {
      var put = []; each(vm, function (v) { var a = v.value; if (!v.__pk && a.length === 1 && typeof a[0] === 'string' && a[0].indexOf(info.key) === 0) put.push([v, parseInt(a[0].slice(info.key.length), 10)]); });
      for (var j = 0; j < put.length; j++) {
        var v = put[j][0], i = put[j][1], u = await P.read(P.find(l, 'twpack/' + i)); if (root.__twPack && info.n[i] >= root.__twPack.min && root.__twPack.frames) { root.__twPack.put(v, { n: info.n[i], enc: u.slice() }); v._monitorUpToDate = false; got[i] = 1; continue; }   // 大きいリストは、詰めたまま持つ
        var D = P.decoder(u), r, a = [], n = 0;
        while ((r = await D.next())) { n += r.length; for (var k = 0; k < r.length; k++) a.push(r[k]); await rest(); } if (n !== info.n[i]) throw Error('リストの長さが違う');
        v.value = a; if (n <= KEEP) old.set(v, { a: a.slice(), u: u }); v._monitorUpToDate = false; got[i] = 1;
      }
      if (Object.keys(got).length !== info.n.length) throw Error('リストが足りない');
    } };
  }
  var api = root.__twRoomPack = { use: use, make: make, open: open, left: [] };   // left: 最後の保存で、中身を入れなかったリスト
})(window);
