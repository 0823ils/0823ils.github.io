// docs/boostfrog/sb3pack.js から make.py が作った物。直す時は、元の方を直す
import * as zlib from "node:zlib";
globalThis.__twZlib = zlib;
/* SB3を、中身を1文字も変えずに小さくする。大きいリスト(OBJの行や数字)だけを、「書き方の型」と「前との差」に分けて縮める。
   できた物もZIPなので、そのまま保存できる。project.json の大きいリストの所には目印だけが入り、中身は twpack/ に入る。
   __twSb3Pack.pack(SB3) → 小さくできた時だけ Uint8Array、できなければ null。詰めた後、元に戻して1文字ずつ比べ、違えば null
   __twSb3Pack.unpack(SB3) → 詰めてあれば、普通のSB3に戻す。詰めてなければそのまま
   サーバー(homeserver/chat-host/sb3pack.mjs)は、このファイルから ext-src/embed/make.py が作る */
(function (root) {
  'use strict';
  var FRAME = 200000, MAXNODE = 6000, NAMES = ['project.json', 'tw_local_original.json'], INFO = 'twpack/info.json', E = new TextEncoder();
  var utf = function (u) { return new TextDecoder().decode(u); }, rest = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
  async function through(parts, st) { return new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(st)).arrayBuffer()); }
  var LIM = 2.2e8;   // サーバーで、1つの物を元に戻す時の上限(開くと巨大になるように作られた物で、メモリが足りなくなるのを防ぐ)
  var Z = root.__twZlib || null;   // サーバーでは Node の zlib を使う(CompressionStream が無い版があるため)
  var deflate = function (u) { return Z ? Promise.resolve(Z.deflateRawSync(u)) : through([u], new CompressionStream('deflate-raw')); }, inflate = function (u) { return Z ? Promise.resolve(Z.inflateRawSync(u, { maxOutputLength: LIM })) : through([u], new DecompressionStream('deflate-raw')); };
  /* 少しずつ書いて縮める。push(縮めた分) が呼ばれる */
  function flow(push) {
    if (Z) { var d = Z.createDeflateRaw(), end = new Promise(function (ok, no) { d.on('data', push); d.on('end', ok); d.on('error', no); }); return { write: function (u) { return new Promise(function (ok) { d.write(u, function () { ok(); }); }); }, close: function () { d.end(); return end; }, stop: function () { d.destroy(); } }; }
    var ts = new TransformStream(), w = ts.writable.getWriter(), rd = ts.readable.pipeThrough(new CompressionStream('deflate-raw')).getReader(), pump = (async function () { for (;;) { var r = await rd.read(); if (r.done) return; push(r.value); } })(); pump.catch(function () {});
    return { write: function (u) { return w.write(u); }, close: async function () { await w.close(); await pump; }, stop: function (e) { w.abort(e).catch(function () {}); } };
  }
  var CT = null; function crc(u, c) { if (!CT) { CT = new Uint32Array(256); for (var n = 0; n < 256; n++) { var x = n; for (var k = 0; k < 8; k++) x = x & 1 ? 0xEDB88320 ^ x >>> 1 : x >>> 1; CT[n] = x >>> 0; } } c = ~(c || 0); for (var i = 0; i < u.length; i++) c = CT[(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; }
  function join(l) { var n = 0, p = 0; l.forEach(function (x) { n += x.length; }); var o = new Uint8Array(n); l.forEach(function (x) { o.set(x, p); p += x.length; }); return o; }

  /* その場で(待たずに)元に戻す inflate。リストの中身が、普通のブロックから急に読まれた時に使う */
  var LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0], DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13], CO = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  function huff(L, n) {   // 15ビットまでの符号を、1回で引ける表にする
    var mx = 0, i, c = new Uint16Array(16), nx = new Uint16Array(16), code = 0; for (i = 0; i < n; i++) { if (L[i] > mx) mx = L[i]; c[L[i]]++; } c[0] = 0; for (i = 1; i < 16; i++) { code = code + c[i - 1] << 1; nx[i] = code; }
    var t = new Uint16Array(1 << (mx || 1)); for (i = 0; i < n; i++) { var l = L[i]; if (!l) continue; var k = nx[l]++, r = 0; for (var j = 0; j < l; j++) { r = r << 1 | k & 1; k >>= 1; } for (; r < t.length; r += 1 << l) t[r] = i << 4 | l; } return { t: t, m: t.length - 1 };
  }
  var FL = null, FD = null;
  function inflateNow(s) {
    var o = new Uint8Array(Math.max(1024, s.length * 8)), n = 0, p = 0, b = 0, k = 0, last = 0, i, need = function (x) { if (n + x > o.length) { var q = new Uint8Array(Math.max(o.length * 2, n + x)); q.set(o); o = q; } };
    var bits = function (c) { while (k < c) { b |= s[p++] << k; k += 8; } var v = b & (1 << c) - 1; b >>>= c; k -= c; return v; };
    while (!last) {
      last = bits(1); var ty = bits(2), A, D; if (ty === 0) { b = 0; k = 0; var z = s[p] | s[p + 1] << 8; p += 4; need(z); if (p + z > s.length) throw Error('圧縮データが途中で切れています'); o.set(s.subarray(p, p + z), n); n += z; p += z; continue; } if (ty === 3) throw Error('圧縮データが壊れています');
      if (ty === 1) { if (!FL) { var fl = new Uint8Array(288); fl.fill(8, 0, 144); fl.fill(9, 144, 256); fl.fill(7, 256, 280); fl.fill(8, 280, 288); FL = huff(fl, 288); FD = huff(new Uint8Array(30).fill(5), 30); } A = FL; D = FD; }
      else { var hl = bits(5) + 257, hd = bits(5) + 1, hc = bits(4) + 4, cl = new Uint8Array(19); for (i = 0; i < hc; i++) cl[CO[i]] = bits(3); var C = huff(cl, 19), ls = new Uint8Array(hl + hd + 140); for (i = 0; i < hl + hd;) { while (k < 7) { b |= s[p++] << k; k += 8; } var e = C.t[b & C.m]; if (!e) throw Error('圧縮データが壊れています'); b >>>= e & 15; k -= e & 15; e >>= 4; if (e < 16) ls[i++] = e; else { var pv = e === 16 ? ls[i - 1] : 0, rp = e === 16 ? 3 + bits(2) : e === 17 ? 3 + bits(3) : 11 + bits(7); while (rp--) ls[i++] = pv; } } A = huff(ls, hl); D = huff(ls.subarray(hl, hl + hd), hd); }
      var at = A.t, am = A.m, dt = D.t, dm = D.m;
      for (;;) {
        while (k < 15) { b |= s[p++] << k; k += 8; } if (p > s.length + 4) throw Error('圧縮データが途中で切れています'); var y = at[b & am]; if (!y) throw Error('圧縮データが壊れています'); b >>>= y & 15; k -= y & 15; y >>= 4;
        if (y < 256) { if (n === o.length) need(1); o[n++] = y; continue; } if (y === 256) break; y -= 257; var len = LB[y] + (LX[y] ? bits(LX[y]) : 0);
        while (k < 15) { b |= s[p++] << k; k += 8; } var q = dt[b & dm]; if (!q) throw Error('圧縮データが壊れています'); b >>>= q & 15; k -= q & 15; q >>= 4; var ds = DB[q] + (DX[q] ? bits(DX[q]) : 0), f = n - ds; if (f < 0) throw Error('圧縮データが壊れています'); need(len);
        if (ds === 1) { o.fill(o[f], n, n + len); n += len; } else if (ds >= len) { o.copyWithin(n, f, f + len); n += len; } else for (var g = n + len; n < g;) o[n++] = o[f++];
      }
    }
    return o.subarray(0, n);
  }

  /* ---------- 1つのリスト ---------- */
  /* 数の列を、前との差にして、上の桁と下の桁に分ける */
  function putCol(a) {
    var n = a.length, wide = 0, q = 0, i, d; for (i = 0; i < n; i++) { d = a[i] - q; q = a[i]; if (d > 2147483647 || d < -2147483648) { wide = 1; break; } }
    var o = new Uint8Array(5 + n * (wide ? 8 : 4)), b = 5; o[0] = wide; new DataView(o.buffer).setUint32(1, n, true); q = 0;
    for (i = 0; i < n; i++) { d = a[i] - q; q = a[i]; var lo = d | 0; if (wide) { lo = d - Math.floor(d / 4294967296) * 4294967296 | 0; var hi = Math.floor(d / 4294967296) | 0; o[b + 4 * n + i] = hi; o[b + 5 * n + i] = hi >> 8; o[b + 6 * n + i] = hi >> 16; o[b + 7 * n + i] = hi >> 24; } o[b + i] = lo; o[b + n + i] = lo >> 8; o[b + 2 * n + i] = lo >> 16; o[b + 3 * n + i] = lo >> 24; }
    return o;
  }
  function getCol(u) {
    var wide = u[0], n = new DataView(u.buffer, u.byteOffset).getUint32(1, true), a = new Float64Array(n), q = 0, b = 5;
    for (var i = 0; i < n; i++) { var d = u[b + i] | u[b + n + i] << 8 | u[b + 2 * n + i] << 16 | u[b + 3 * n + i] << 24; if (wide) d = (d >>> 0) + (u[b + 4 * n + i] | u[b + 5 * n + i] << 8 | u[b + 6 * n + i] << 16 | u[b + 7 * n + i] << 24) * 4294967296; q += d; a[i] = q; } return a;
  }
  function planes(u, w) { var n = u.length / w, o = new Uint8Array(u.length); for (var j = 0; j < w; j++) for (var i = 0; i < n; i++) o[j * n + i] = u[i * w + j]; return o; }
  function unplanes(u, w) { var n = u.length / w, o = new Uint8Array(u.length); for (var j = 0; j < w; j++) for (var i = 0; i < n; i++) o[i * w + j] = u[j * n + i]; return o; }

  /* 行を「型」と「数」に分ける。型は、文字の並びと、数の場所(小数の桁数つき)。型 0=そのまま 1=整数 2=小数などの数 */
  function encoder() {
    var top = { n: [], t: 0, id: 0 }, nodes = 1, types = 3, news = [], cols = new Map(), names = [], T, R, F, vals = new Float64Array(64), gen = 0;
    function col(k) { var c = cols.get(k); if (!c) { cols.set(k, c = []); names.push(k); } return c; }
    function step(nd, c) { var x = nd.n[c]; if (x) return x; if (nodes >= MAXNODE) return null; nodes++; return nd.n[c] = { n: [], t: 0, up: nd, c: c, id: nodes }; }
    function str(s, i, L) {   // s の i から L の手前まで
      var nd = top, m = 0, base = 0; if (L - i > 400) return 0;
      while (i < L) {
        var c = s.charCodeAt(i), neg = false, j = i; if (c > 126) return 0;
        if (c === 45 && i + 1 < L) { var c1 = s.charCodeAt(i + 1); if (c1 >= 48 && c1 <= 57) { neg = true; j++; c = c1; } }
        if (c >= 48 && c <= 57) {
          var v = c - 48, dg = 1, k = 0; j++; if (v || j < L && s.charCodeAt(j) === 46) {
            if (v) while (j < L && dg < 15 && (c = s.charCodeAt(j)) >= 48 && c <= 57) { v = v * 10 + c - 48; dg++; j++; }
            if (j + 1 < L && dg < 15 && s.charCodeAt(j) === 46 && (c = s.charCodeAt(j + 1)) >= 48 && c <= 57) { j++; while (j < L && dg < 15 && (c = s.charCodeAt(j)) >= 48 && c <= 57) { v = v * 10 + c - 48; dg++; k++; j++; } }
          }
          if (neg && v === 0) { nd = step(nd, 45); if (!nd) return 0; i++; continue; }   // -0.0 の「-」は文字として残す
          if (m >= 60) return 0; if (!m) base = nd.id; vals[m++] = neg ? -v : v; nd = step(nd, 128 + k); i = j;
        } else { nd = step(nd, c); i++; }
        if (!nd) return 0;
      }
      if (!nd.t) { if (types > 65000) return 0; nd.t = types++; var o = []; for (var x = nd; x.up; x = x.up) o.push(x.c); news.push([base, o.reverse()]); }
      var C = nd.cl; if (!C) { C = nd.cl = []; nd.cv = -1; } if (nd.cv !== gen) { nd.cv = gen; for (var q = 0; q < m; q++) C[q] = col(base * 64 + q); }
      for (q = 0; q < m; q++) C[q].push(vals[q]); return nd.t;
    }
    var n = 0, ints = null, cap = 0;
    function start() { gen++; cols = new Map(); names = []; news = []; n = 0; cap = FRAME + 1024; T = new Uint16Array(cap); R = []; F = []; ints = null; }
    function grow() { var q = new Uint16Array(cap *= 2); q.set(T); T = q; }
    start();
    return { size: function () { return n; },
      add: function (r) { for (var i = 0; i < r.length; i++) {
        var x = r[i], t = 0; if (typeof x === 'string') { t = str(x, 0, x.length); if (!t) R.push(JSON.stringify(x)); }
        else if (typeof x === 'number') { if (x === Math.floor(x) && x < 1e15 && x > -1e15 && (x !== 0 || 1 / x > 0)) { t = 1; (ints || (ints = col(-1))).push(x); } else { t = 2; F.push(x); } }
        else { var js = JSON.stringify(x); if (js === undefined) js = 'null'; R.push(js); }
        if (n === cap) grow(); T[n++] = t;
      } },
      /* 長い文字の中の1行(i から L の手前まで)を、切り出さずに入れる */
      line: function (s, i, L) { var t = str(s, i, L); if (!t) R.push(JSON.stringify(s.slice(i, L))); if (n === cap) grow(); T[n++] = t; },
      flush: async function () {
        var N = n, t2 = new Uint8Array(N * 2), i; for (i = 0; i < N; i++) { t2[i] = T[i]; t2[N + i] = T[i] >> 8; }
        var S = [t2, E.encode(R.join('\n')), planes(new Uint8Array(new Float64Array(F).buffer), 8)], k = names, w = news, rl = R.length; k.forEach(function (x) { S.push(putCol(cols.get(x))); }); start();
        var D = await Promise.all(S.map(deflate)), h = E.encode(JSON.stringify({ n: N, r: rl, k: k, t: w, z: D.map(function (d) { return d.length; }) })), u = new Uint8Array(4); new DataView(u.buffer).setUint32(0, h.length, true); return [u, h].concat(D);
      } };
  }
  /* get(i) は i 番目のかたまり(行の配列)を返す。足りなくなったら null */
  async function encode(get) { var en = encoder(), out = [], i = 0, x; do { x = await get(i++); if (x) { en.add(x); if (i % 2) await rest(); } if (en.size() && (!x || en.size() >= FRAME)) out = out.concat(await en.flush()); } while (x); return join(out); }

  function decoder(u) {
    var p = 0, B = [], types = [null, null, null];   // 型 → { s: 文字の切れはし, d: 小数の桁数, b: 列の名前 }
    function learn(x) { var s = [''], d = []; x[1].forEach(function (c) { if (c >= 128) { d.push(c - 128); s.push(''); } else s[s.length - 1] += String.fromCharCode(c); }); types.push({ s: s, d: d, b: x[0] }); }
    function head() { if (p >= u.length) return null; var l = new DataView(u.buffer, u.byteOffset + p).getUint32(0, true), h = JSON.parse(utf(u.subarray(p + 4, p + 4 + l))); p += 4 + l; if (!(h.n >= 0 && h.n <= FRAME * 2) || h.k.length > 60000) throw Error('詰めたリストの形が違います'); h.S = h.z.map(function (z) { var x = u.subarray(p, p + z); p += z; return x; }); return h; }
    /* 1かたまりを開く。cols(型) は、その型の数の列(読んだ所 i つき)。row(i) は、i 行目を元の形で返す(前から順に、読まない列を残さずに使う) */
    function open(h, S) {
      var n = h.n, T = S[0], R = h.r ? utf(S[1]).split('\n') : [], r = 0, f8 = unplanes(S[2], 8), F = new Float64Array(f8.buffer), f = 0, C = h.k.map(function (k, i) { return { a: getCol(S[3 + i]), i: 0 }; }), I = null, by = new Map(), seen = [];
      if (h.r && R.length !== h.r || T.length !== n * 2) throw Error('詰めたリストの中身が合いません'); h.k.forEach(function (k, i) { if (k === -1) I = C[i]; by.set(k, C[i]); }); h.t.forEach(learn);
      var cols = function (t) { var c = seen[t]; if (!c) { var y = types[t]; if (!y) throw Error('詰めたリストの型がありません'); c = seen[t] = y.d.map(function (_, q) { return by.get(y.b * 64 + q); }); } return c; };
      return { n: n, type: function (i) { return T[i] | T[n + i] << 8; }, info: function (t) { return types[t]; }, cols: cols, row: function (i) {
        var t = T[i] | T[n + i] << 8; if (t === 0) return JSON.parse(R[r++]); if (t === 1) return I.a[I.i++]; if (t === 2) return F[f++];
        var c = cols(t), y = types[t], s = y.s[0]; for (var q = 0; q < y.d.length; q++) { var v = c[q].a[c[q].i++], k = y.d[q]; if (!k) s += v; else { var g = v < 0 ? '-' : '', w = String(v < 0 ? -v : v); while (w.length <= k) w = '0' + w; s += g + w.slice(0, -k) + '.' + w.slice(-k); } s += y.s[q + 1]; } return s;
      }, end: function () { if (r !== R.length && h.r || f !== F.length) throw Error('詰めたリストの数が合いません'); C.forEach(function (c) { if (c.i !== c.a.length) throw Error('詰めたリストの数が合いません'); }); } };
    }
    function rows(h, S) { var x = open(h, S), o = new Array(x.n); for (var i = 0; i < x.n; i++) o[i] = x.row(i); x.end(); return o; }
    return { next: async function () { var h = head(); return h ? rows(h, await Promise.all(h.S.map(inflate))) : null; }, nextSync: function (inf) { var h = head(); return h ? rows(h, h.S.map(function (x) { return (inf || inflateNow)(x); })) : null; }, frame: function () { var h = head(); return h ? open(h, h.S.map(inflateNow)) : null; } };
  }

  /* ---------- ZIP。絵や音は、圧縮されたまま写す ---------- */
  function list(buf) {
    var u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), d = new DataView(u.buffer, u.byteOffset, u.byteLength), e = u.length - 22, o = []; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('ZIPではありません');
    for (var p = d.getUint32(e + 16, true), i = d.getUint16(e + 10, true); i > 0; i--) { if (d.getUint32(p, true) !== 0x02014b50) throw Error('ZIPを読めません'); var n = d.getUint16(p + 28, true), at = d.getUint32(p + 42, true), c = d.getUint32(p + 20, true), s = at + 30 + d.getUint16(at + 26, true) + d.getUint16(at + 28, true); o.push({ name: utf(u.subarray(p + 46, p + 46 + n)), m: d.getUint16(p + 10, true), crc: d.getUint32(p + 16, true), size: d.getUint32(p + 24, true), data: u.subarray(s, s + c) }); p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true); } return o;
  }
  async function read(x) { var u = x.m === 8 ? await inflate(x.data) : x.data; if (x.m !== 8 && x.m !== 0 || u.length !== x.size || crc(u) !== x.crc) throw Error('ZIPの中身が壊れています: ' + x.name); return u; }
  async function make(name, u, raw) { return { name: name, m: raw ? 0 : 8, crc: crc(u), size: u.length, data: raw ? u : await deflate(u) }; }
  function zip(l) {
    var o = [], c = [], at = 0; l.forEach(function (x) { var n = E.encode(x.name), h = new DataView(new ArrayBuffer(30)), k = new DataView(new ArrayBuffer(46)), dl = x.parts ? x.csize : x.data.length;
      [[h, 0], [k, 2]].forEach(function (q) { var v = q[0], z = q[1]; v.setUint32(0, z ? 0x02014b50 : 0x04034b50, true); if (z) v.setUint16(4, 20, true); v.setUint16(4 + z, 20, true); v.setUint16(6 + z, 0x0800, true); v.setUint16(8 + z, x.m, true); v.setUint16(12 + z, 0x21, true); v.setUint32(14 + z, x.crc, true); v.setUint32(18 + z, dl, true); v.setUint32(22 + z, x.size, true); v.setUint16(26 + z, n.length, true); }); k.setUint32(42, at, true);
      o.push(new Uint8Array(h.buffer), n); if (x.parts) x.parts.forEach(function (y) { o.push(y); }); else o.push(x.data); c.push(new Uint8Array(k.buffer), n); at += 30 + n.length + dl; });
    var cs = 0; c.forEach(function (x) { cs += x.length; }); var e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, l.length, true); e.setUint16(10, l.length, true); e.setUint32(12, cs, true); e.setUint32(16, at, true); return join(o.concat(c, [new Uint8Array(e.buffer)]));
  }
  function find(l, n) { for (var i = 0; i < l.length; i++) if (l[i].name === n) return l[i]; return null; }
  function packed(buf) { try { return !!find(list(buf), INFO); } catch (_) { return false; } }
  function mark(key, i) { return '["' + key + i + '_"]'; }

  /* 目印の所に、中身を戻しながら書き出す。巨大な1本の文字列は作らない */
  async function fill(text, info, l) {
    var parts = [], c = 0, size = 0, csize = 0, re = new RegExp('\\["' + info.key + '(\\d+)_"\\]', 'g'), at = 0, m, hits = 0;
    var w = flow(function (b) { parts.push(b); csize += b.length; });
    var add = async function (s) { var u = E.encode(s); c = crc(u, c); size += u.length; await w.write(u); };
    try { while ((m = re.exec(text))) { await add(text.slice(at, m.index) + '['); at = m.index + m[0].length; hits++; var D = decoder(await read(find(l, 'twpack/' + m[1]))), r, first = true, n = 0; while ((r = await D.next())) { n += r.length; if (n > info.n[+m[1]]) throw Error('詰めたリストの長さが違います'); for (var i = 0; i < r.length; i += 20000) { await add((first ? '' : ',') + JSON.stringify(r.slice(i, i + 20000)).slice(1, -1)); first = false; } } if (n !== info.n[+m[1]]) throw Error('詰めたリストの長さが違います'); await add(']'); } await add(text.slice(at)); await w.close(); } catch (e) { w.stop(e); throw e; }
    if (!hits && text.indexOf(info.key) >= 0) throw Error('目印を読めません'); return { parts: parts, csize: csize, size: size, crc: c };
  }
  /* 目印の一覧を読む。決まった形でなければ使わない */
  async function info1(l) { var f = JSON.parse(utf(await read(find(l, INFO)))); if (f.v !== 1) throw Error('新しい形のSB3です。ページを開き直してください'); if (!/^__twpk[a-z0-9]{1,20}_$/.test(f.key) || !Array.isArray(f.n) || !f.n.every(function (x) { return x >= 0 && x === Math.floor(x); })) throw Error('詰めたSB3の形が違います'); return f; }
  async function unpack(buf, max) {
    if (!packed(buf)) return buf; if (!root.__twSb3Pack.ok) throw Error('このブラウザは古いため、小さく詰めたSB3を開けません。ブラウザを新しくしてください'); var l = list(buf), info = await info1(l), o = [];
    if (max && info.n.reduce(function (a, b) { return a + b; }, 0) > max) throw Error('too_big');
    for (var i = 0; i < l.length; i++) { var x = l[i]; if (/^twpack\//.test(x.name)) continue; if (NAMES.indexOf(x.name) < 0) { o.push(x); continue; } var f = await fill(utf(await read(x)), info, l), w = info.crc && info.crc[x.name]; if (w !== undefined && w !== null && w !== f.crc) throw Error('元と同じに戻せませんでした'); o.push({ name: x.name, m: 8, crc: f.crc, size: f.size, parts: f.parts, csize: f.csize }); } return zip(o);
  }

  async function pack(buf, opt) {
    opt = opt || {}; if (!root.__twSb3Pack.ok) return null; try {
      var l = list(buf), pj = find(l, 'project.json'), tot = buf.byteLength || buf.length; if (!pj || find(l, INFO) || pj.data.length < (opt.min === undefined ? 200000 : opt.min) || pj.size > 2e8) return null;
      var info = { v: 1, key: '', n: [], crc: {} }, enc = [], strs = [], o = [], k;
      for (var i = 0; i < l.length; i++) {
        var x = l[i]; if (NAMES.indexOf(x.name) < 0) { o.push(x); continue; }
        var u = await read(x), text = utf(u); if (E.encode(text).length !== u.length || u[0] === 0xEF) return null; var js = JSON.parse(text), at = 0, out = []; if (!info.key) { info.key = '__twpk' + x.crc.toString(16) + '_'; } if (text.indexOf(info.key) >= 0) return null; info.crc[x.name] = x.crc;
        for (var t of js.targets || []) for (k in t.lists || {}) { var a = t.lists[k][1]; if (!Array.isArray(a) || a.length < 1000) continue; var s = JSON.stringify(a), p = text.indexOf(s, at); if (s.length < 20000 || p < 0) continue; var id = strs.indexOf(s); if (id < 0) { id = strs.push(s) - 1; info.n.push(a.length); enc.push(await encode(function (i) { var c = a.slice(i * 20000, i * 20000 + 20000); return c.length ? c : null; })); } out.push(text.slice(at, p), mark(info.key, id)); at = p + s.length; await rest(); }
        out.push(text.slice(at)); o.push(await make(x.name, E.encode(out.join('')))); js = null;
      }
      if (!enc.length) return null; strs = null; for (i = 0; i < enc.length; i++) o.push(await make('twpack/' + i, enc[i], true)); o.unshift(await make(INFO, E.encode(JSON.stringify(info))));   // 先頭に置く(はじめの数十バイトだけで、詰めた物だと分かる)
      var r = zip(o); if (r.length > tot * .9) return null;
      /* 元に戻して確かめる。unpack が中身の crc を比べ、さらに全部のファイルを1バイトずつ比べる */
      var b = list(await unpack(r)); if (b.length !== l.length) return null; for (i = 0; i < l.length; i++) { var A = await read(l[i]), B = b[i].name === l[i].name ? await read(b[i]) : null; if (!B || A.length !== B.length) return null; for (var q = 0; q < A.length; q++) if (A[q] !== B[q]) return null; } return r;
    } catch (e) { console.warn('[sb3pack] 今までの形のまま使います:', e && e.message || e); return null; }
  }
  root.__twSb3Pack = { pack: pack, unpack: unpack, packed: packed, encode: encode, encoder: encoder, join: join, inflateNow: inflateNow, decoder: decoder, list: list, read: read, make: make, zip: zip, find: find, mark: mark, INFO: INFO, info: info1, ok: (function () { if (Z) return true; try { new CompressionStream('deflate-raw'); new DecompressionStream('deflate-raw'); return true; } catch (_) { return false; } })() };
})(typeof window !== 'undefined' ? window : globalThis);
export default globalThis.__twSb3Pack;
