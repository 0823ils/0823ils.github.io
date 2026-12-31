/* 計算の多い定義ブロック(画面を再描画せずに実行)を WebAssembly で動かす。
   変換済みのJSを読み取って同じ計算のWebAssemblyを作り、実際に速いときだけ使う。読み取れない書き方の定義は、今までどおりJSで動く。
   数値でない値(文字・真偽)は、番号つきのNaNとして持ち、比べるときや数値にするときだけJSに聞く。
   ?nowasm で切る。?wasmtest で、速さに関係なく使えるものは全部使う(テスト用) */
(function () {
  'use strict';
  var Q = typeof location !== 'undefined' ? location.search : '';
  var ON = false; try { ON = localStorage.getItem('tw_wasm') === '1'; } catch (e) { } if (!ON && !/[?&]wasm/.test(Q)) return; // 「高度な設定」で入れたときだけ
  if (/[?&](nowasm|plainjs)\b/.test(Q) || typeof WebAssembly !== 'object' || !window.__acorn) return;
  var FORCE = /[?&]wasmtest\b/.test(Q), KEEP = /[?&]wasmkeep\b/.test(Q), PROF = /[?&]wasmprof\b/.test(Q), LOG = /[?&]wasmlog\b/.test(Q);
  var TAG = 0x7FFCA5A5, I32 = 0x7f, F64 = 0x7c, VOID = 0x40;
  var stat = window.__twWasmStat = { built: 0, use: [], no: [] };
  function log() { if (LOG) console.log.apply(console, ['[wasm]'].concat([].slice.call(arguments))); }
  function No(m) { this.message = m; }
  function no(m) { throw new No(m); }

  /* ---- メモリ ---- */
  var LIMIT = ((navigator.deviceMemory || 4) >= 8 ? 1400 : 320) * 1048576, SCRATCH = 1024, NSCR = 128, CMD = 512, NCMD = 2048;
  function Mgr(stage) {
    this.stage = stage; this.mem = new WebAssembly.Memory({ initial: 32, maximum: 65536 >> 1 }); this.top = 4096 + NCMD * 24; this.free = {}; this.view();
    this.vars = new Map(); this.lists = new Map(); this.strs = []; this.ids = new Map();
  }
  Mgr.prototype.view = function () { var b = this.mem.buffer; if (this.buf === b) return; this.buf = b; this.F = new Float64Array(b); this.U = new Uint32Array(b); this.I = new Int32Array(b); this.B = new Uint8Array(b); };
  Mgr.prototype.alloc = function (n) {
    var s = 64; while (s < n) s *= 2; if (n > 1048576) s = Math.ceil(n / 65536) * 65536;
    var f = this.free[s]; if (f && f.length) return f.pop();
    var p = this.top; this.top += s; if (this.top > LIMIT) { this.top = p; no('メモリ'); }
    if (this.top > this.buf.byteLength) { try { this.mem.grow(Math.max(Math.ceil((this.top - this.buf.byteLength) / 65536), Math.min(256, this.buf.byteLength >> 18))); } catch (e) { this.top = p; no('メモリ'); } this.view(); }
    this.size.set(p, s); return p;
  };
  Mgr.prototype.release = function (p) { var s = this.size.get(p); if (s) (this.free[s] || (this.free[s] = [])).push(p); };
  Mgr.prototype.id = function (x) { var i = this.ids.get(x); if (i === undefined) { if (this.strs.length > 200000) no('文字が多い'); i = this.strs.length; this.strs.push(x); this.ids.set(x, i); } return i; };
  Mgr.prototype.put = function (a, x) { if (typeof x === 'number') this.F[a >> 3] = x; else { this.U[a >> 2] = this.id(x); this.U[(a >> 2) + 1] = TAG; } };
  Mgr.prototype.get = function (a) { var v = this.F[a >> 3]; return v === v ? v : this.U[(a >> 2) + 1] === TAG ? this.strs[this.U[a >> 2]] : NaN; };
  Mgr.prototype.varAt = function (o) { var a = this.vars.get(o); if (!a) { if (!this.vp || this.vp >= this.ve) { this.vp = this.alloc(8192); this.ve = this.vp + 8192; } a = this.vp; this.vp += 8; this.vars.set(o, a); } return a; };
  /* リストの写し。見出し: [中身の場所, 長さ, 入る数, 変わった所の印の場所, 変わったか(1=書いた 2=空にした 4=長さ)] */
  function List(g, o) { this.g = g; this.o = o; this.h = g.alloc(64); this.ok = false; this.arr = null; this.len = 0; this.stale = false; this.mode = 0; this.seen = 0; this.eager = 0; this.tries = 0; this.int = false; g.view(); g.I.fill(0, this.h >> 2, (this.h >> 2) + 8); try { Object.defineProperty(o, '__wm', { value: this, writable: true, configurable: true, enumerable: false }); } catch (e) { no('リスト'); } }
  List.prototype.valid = function () {
    if (!this.ok) return false; if (this.stale) return this.o._monitorUpToDate !== false; var a = this.mode === 1 ? this.arr : this.o.value; return this.o._monitorUpToDate !== false && a === this.arr && a.length === this.len;
  };
  List.prototype.room = function (n) {
    var g = this.g, h = this.h >> 2, cap = g.I[h + 2]; if (n <= cap) return;
    var c = Math.max(n + (n >> 2), 64), p = g.alloc(c * 8), m = g.alloc((c >> 8) + 8), op = g.I[h], om = g.I[h + 3], len = g.I[h + 1];
    g.B.fill(0, m, m + (c >> 8) + 8); if (cap) { g.B.copyWithin(p, op, op + len * 8); g.B.copyWithin(m, om, om + (cap >> 8) + 1); g.release(op); g.release(om); }
    g.I[h] = p; g.I[h + 2] = Math.floor(Math.min(g.size.get(p) / 8, c)); g.I[h + 3] = m;
  };
  List.prototype.push = function () {
    var g = this.g, h = this.h >> 2, a = this.o.value, n = a.length; if (!Array.isArray(a)) no('リスト');
    this.ok = false; g.I[h + 1] = 0; this.room(n); var F = g.F, p = g.I[h] >> 3, bad = 0, int = true;
    for (var i = 0; i < n; i++) { var x = a[i]; if (typeof x === 'number') { F[p + i] = x; if (int && (x | 0) !== x) int = false; } else { int = false; if (++bad > 60000) no('文字のリスト'); g.put((p + i) * 8, x); } }
    g.I[h + 1] = n; g.I[h + 4] = g.I[h + 5] = 0; g.B.fill(0, g.I[h + 3], g.I[h + 3] + (n >> 8) + 1);
    this.int = int; this.arr = a; this.len = n; this.stale = false; this.ok = true; if (this.o._monitorUpToDate === false) this.o._monitorUpToDate = 0; stat.copied = (stat.copied || 0) + n; if (LOG) { var q = stat.push || (stat.push = {}); q[this.o.name] = (q[this.o.name] || 0) + 1; }
  };
  /* 配列の種類(整数だけ・小数)を変えないように写す */
  function ints(a, F, i, e, p) { for (; i < e; i++) { var v = F[p + i], w = v | 0; if (w !== v || w === 0 && 1 / v < 0) return i; a[i] = w; } return i; }
  function dbls(a, F, i, e, p) { for (; i < e; i++) { var v = F[p + i]; if (v !== v) return i; a[i] = v; } return i; }
  List.prototype.pull = function () {
    this.stale = false; var g = this.g; g.view(); var h = this.h >> 2, fl = g.I[h + 4], n = g.I[h + 1], p = g.I[h] >> 3, m = g.I[h + 3], F = g.F, U = g.U, S = g.strs, i, v, a = this.arr;
    var val = function (j) { v = F[j]; return v === v ? v : U[2 * j + 1] === TAG ? S[U[2 * j]] : NaN; };
    if (fl & 2) { a = this.arr = []; if (this.mode !== 1) this.o.value = a; }
    if (a.length > n) a.length = n; var k = a.length;
    for (var c = 0; c * 256 < k; c++) if (g.B[m + c]) { var e = Math.min(k, c * 256 + 256); i = c * 256; if (this.int) { i = ints(a, F, i, e, p); if (i < e) this.int = false; } if (i < e) for (i = dbls(a, F, i, e, p); i < e; i = dbls(a, F, i + 1, e, p)) a[i] = val(p + i); }
    for (i = k; i < n; i++) { v = val(p + i); a.push((v | 0) === v && (v !== 0 || 1 / v > 0) ? v | 0 : v); }
    if (LOG) { var q = stat.pull || (stat.pull = {}), r = 0; for (c = 0; c * 256 < n; c++) r += g.B[m + c]; q[this.o.name] = [(q[this.o.name] || [0])[0] + 1, fl, r * 256, n]; }
    g.B.fill(0, m, m + (g.I[h + 2] >> 8) + 1); g.I[h + 4] = 0; this.len = n;
  };
  /* WebAssemblyが書いたリストは、JSが中身を見たときに初めて写す(見張り)。何度も見られるリストは見張りをやめて、毎回、変わった所(256個ずつ)を写す */
  List.prototype.watch = function () {
    var L = this; if (L.mode) return; if (L.arr !== L.o.value) { L.ok = false; L.arr = L.o.value; } /* 前に写したあとで、JSが配列を入れかえていることがある */ L.mode = 1; Object.defineProperty(L.o, 'value', { enumerable: true, configurable: true, get: function () { if (L.stale) { L.pull(); if (++L.seen > 2) L.unwatch(); } return L.arr; }, set: function (x) { L.unwatch(); L.stale = false; L.ok = false; L.o.value = x; } });
  };
  List.prototype.unwatch = function () { if (this.mode !== 1) return; this.mode = 2; Object.defineProperty(this.o, 'value', { value: this.arr, writable: true, enumerable: true, configurable: true }); };
  List.prototype.wrote = function () {
    var g = this.g; var f = this.h >> 2; if (!g.I[f + 4] && !g.I[f + 5]) return; g.I[f + 5] = 0; this.o._monitorUpToDate = 0; this.o._searchIndex = null;
    if (this.mode === 1) { this.stale = true; this.len = g.I[(this.h >> 2) + 1]; } else { this.pull(); if (++this.eager > 150 && this.tries < 4) { this.tries++; this.eager = this.seen = this.mode = 0; this.watch(); } }
  };
  Mgr.prototype.listOf = function (o) { var l = this.lists.get(o); if (!l) { l = new List(this, o); this.lists.set(o, l); } return l; };
  function newMgr(stage) { if (mgr) mgr.lists.forEach(function (l) { if (l.stale) l.pull(); l.unwatch(); l.o.__wm = null; }); var g = new Mgr0(stage); return g; }
  function Mgr0(stage) { this.size = new Map(); Mgr.call(this, stage); } Mgr0.prototype = Mgr.prototype;
  var mgr = null;

  /* ---- 命令の書き出し ---- */
  function u(o, n) { n >>>= 0; do { var b = n & 127; n >>>= 7; o.push(n ? b | 128 : b); } while (n); }
  function s32(o, n) { n |= 0; for (;;) { var b = n & 127; n >>= 7; if (n === 0 && !(b & 64) || n === -1 && b & 64) { o.push(b); return; } o.push(b | 128); } }
  var DV = new DataView(new ArrayBuffer(8));
  function f64(o, x) { DV.setFloat64(0, x, true); o.push(0x44); for (var i = 0; i < 8; i++) o.push(DV.getUint8(i)); }
  function box(o, id) { DV.setUint32(0, id, true); DV.setUint32(4, TAG, true); o.push(0x44); for (var i = 0; i < 8; i++) o.push(DV.getUint8(i)); }
  function name(o, s) { u(o, s.length); for (var i = 0; i < s.length; i++) o.push(s.charCodeAt(i)); }

  /* 外(JS)の関数。引数は (数値, 番号 または -1) の組 */
  var IMP = ['num', 'truthy', 'compareEqual', 'compareGreaterThan', 'compareLessThan', 'index', 'grow', 'fmod', 'toint', 'call', 'rem', 'del', 'prof', 'host', 'flush', 'tx', 'ty'];
  var F1 = ['Math.sin', 'Math.cos', 'Math.tan', 'Math.asin', 'Math.acos', 'Math.atan', 'Math.exp', 'Math.log', 'Math.log10', 'Math.log2', 'Math.round', 'Math.sign', 'Math.cbrt', 'sinDegrees', 'cosDegrees', 'tan', 'roundTrig', 'limitPrecision'], F2 = ['Math.pow', 'Math.atan2', 'Math.max', 'Math.min', 'Math.hypot'], F0 = ['Math.random', 'daysSince2000'];
  var IT = { num: [[I32], F64], truthy: [[I32], I32], compareEqual: [[F64, I32, F64, I32], I32], compareGreaterThan: [[F64, I32, F64, I32], I32], compareLessThan: [[F64, I32, F64, I32], I32], index: [[I32, I32], I32], grow: [[I32], 0], fmod: [[F64, F64], F64], toint: [[F64], I32], call: [[I32], 0], rem: [[F64, F64], F64], del: [[I32, F64, I32], 0], prof: [[I32], 0], host: [[I32], 0], flush: [[], 0], tx: [[], F64], ty: [[], F64] };
  F1.forEach(function (f) { IMP.push(f); IT[f] = [[F64], F64]; }); F2.forEach(function (f) { IMP.push(f); IT[f] = [[F64, F64], F64]; }); F0.forEach(function (f) { IMP.push(f); IT[f] = [[], F64]; });
  var IX = {}; IMP.forEach(function (n, i) { IX[n] = i; });
  /* 中に置く補助関数 */
  var HELP = ['$num', '$num0', '$id', '$truthy', '$eq', '$gt', '$lt', '$same', '$mod', '$toint', '$push', '$rem', '$cmd'], HX = {}; HELP.forEach(function (n, i) { HX[n] = IMP.length + i; });
  var get = 0x20, set = 0x21, tee = 0x22, F_EQ = 0x61, F_NE = 0x62;
  function L(op, n) { var o = [op]; u(o, n); return o; }
  function call(n) { var o = [0x10]; u(o, n in HX ? HX[n] : IX[n]); return o; }
  function helpers() {
    var isbox = [0xbd, 0x42, 32, 0x88, 0xa7, 0x41]; s32(isbox, TAG); isbox.push(0x46); // i64.reinterpret, >>32, wrap, ==TAG
    var lo = [0xbd, 0xa7];
    var H = [];
    var numBody = function (nan) { return [].concat(L(get, 0), L(get, 0), [F_EQ, 0x04, F64], L(get, 0), [0x05], L(get, 0), isbox, [0x04, F64], L(get, 0), lo, call('num'), [0x05], nan ? L(get, 0) : (function () { var o = []; f64(o, 0); return o; })(), [0x0b, 0x0b]); };
    H.push([[F64], F64, [], numBody(true)]);
    /* 数値にして、NaNなら0 */
    var z = []; f64(z, 0); H.push([[F64], F64, [[1, F64]], [].concat(numBody(true), L(tee, 1), z, L(get, 1), L(get, 1), [F_EQ, 0x1b])]);
    H.push([[F64], I32, [], [].concat(L(get, 0), L(get, 0), [F_EQ, 0x04, I32, 0x41, 0x7f, 0x05], L(get, 0), isbox, [0x04, I32], L(get, 0), lo, [0x05, 0x41, 0x7f, 0x0b, 0x0b])]);
    H.push([[F64], I32, [], [].concat(L(get, 0), L(get, 0), [F_EQ, 0x04, I32], L(get, 0), z, [F_NE, 0x05], L(get, 0), isbox, [0x04, I32], L(get, 0), lo, call('truthy'), [0x05, 0x41, 0, 0x0b, 0x0b])]);
    [['compareEqual', 0x61], ['compareGreaterThan', 0x64], ['compareLessThan', 0x63]].forEach(function (c) { H.push([[F64, F64], I32, [], [].concat(L(get, 0), L(get, 0), [F_EQ], L(get, 1), L(get, 1), [F_EQ, 0x71, 0x04, I32], L(get, 0), L(get, 1), [c[1], 0x05], L(get, 0), L(get, 0), call('$id'), L(get, 1), L(get, 1), call('$id'), call(c[0]), [0x0b])]); });
    /* === (両方とも番号つきなら番号で比べる) */
    H.push([[F64, F64], I32, [], [].concat(L(get, 0), L(get, 1), [F_EQ, 0x04, I32, 0x41, 1, 0x05], L(get, 0), isbox, L(get, 0), [0xbd], L(get, 1), [0xbd, 0x51, 0x71, 0x0b])]);
    var m = [].concat(L(get, 0), [0xfc, 2], L(set, 2), L(get, 1), [0xfc, 2], L(set, 3), L(get, 2), [0xb7], L(get, 0), [F_EQ], L(get, 3), [0xb7], L(get, 1), [F_EQ, 0x71], L(get, 3), [0x41, 0, 0x4a, 0x71], L(get, 2), [0x41, 0, 0x47, 0x71, 0x04, F64], L(get, 2), L(get, 3), [0x6f], L(set, 4), L(get, 2), [0x41, 0, 0x4a, 0x04, F64], L(get, 4), [0xb7, 0x05], L(get, 4), [0x04, F64], L(get, 4), L(get, 3), [0x6a, 0xb7, 0x05]); f64(m, -0); m = m.concat([0x0b, 0x0b, 0x05], L(get, 0), L(get, 1), call('fmod'), [0x0b]);
    H.push([[F64, F64], F64, [[3, I32]], m]);
    H.push([[F64], I32, [[1, I32]], [].concat(L(get, 0), [0xfc, 2], L(tee, 1), [0x41, 0xff, 0xff, 0xff, 0xff, 0x07, 0x46], L(get, 1), [0x41, 0x80, 0x80, 0x80, 0x80, 0x78, 0x46, 0x72, 0x04, I32], L(get, 0), call('toint'), [0x05], L(get, 1), [0x0b])]);
    /* 追加 (見出し, 値) */
    H.push([[I32, F64], 0, [[1, I32]], [].concat(L(get, 0), [0x28, 2, 4], L(tee, 2), L(get, 0), [0x28, 2, 8, 0x4e, 0x04, VOID], L(get, 0), call('grow'), [0x0b], L(get, 0), [0x28, 2, 0], L(get, 2), [0x41, 3, 0x74, 0x6a], L(get, 1), [0x39, 3, 0], L(get, 0), L(get, 2), [0x41, 1, 0x6a, 0x36, 2, 4], L(get, 0), L(get, 0), [0x28, 2, 16, 0x41, 4, 0x72, 0x36, 2, 16])]);
    /* JSの % (割られる数の符号のまま) */
    var r = [].concat(L(get, 0), [0xfc, 2], L(set, 2), L(get, 1), [0xfc, 2], L(set, 3), L(get, 2), [0xb7], L(get, 0), [F_EQ], L(get, 3), [0xb7], L(get, 1), [F_EQ, 0x71], L(get, 2), [0x41, 0, 0x4a, 0x71], L(get, 3), [0x41, 0, 0x4a, 0x71, 0x04, F64], L(get, 2), L(get, 3), [0x6f, 0xb7, 0x05], L(get, 0), L(get, 1), call('rem'), [0x0b]);
    H.push([[F64, F64], F64, [[2, I32]], r]);
    /* ペンの命令をためる: [種類, a, b] を CMD+8 の数だけ */
    var at4 = function (o, off) { u(o, off); return o; }, B = 4096;
    H.push([[F64, F64, F64], 0, [[1, I32]], [].concat([0x41, 0], at4([0x28, 2], CMD), [0x21, 3, 0x20, 3, 0x41, 24, 0x6c, 0x20, 0], at4([0x39, 3], B), [0x20, 3, 0x41, 24, 0x6c, 0x20, 1], at4([0x39, 3], B + 8), [0x20, 3, 0x41, 24, 0x6c, 0x20, 2], at4([0x39, 3], B + 16), [0x41, 0, 0x20, 3, 0x41, 1, 0x6a, 0x22, 3], at4([0x36, 2], CMD), [0x20, 3, 0x41], (function () { var o = []; s32(o, NCMD); return o; })(), [0x46, 0x04, VOID], call('flush'), [0x0b])]);
    return H;
  }

  /* ---- 1つの定義を読み取る ---- */
  function parse(meta) {
    if (meta.fn) return meta.fn; var ps = []; for (var i = 0; i < meta.args; i++) ps.push('p' + i);
    var text = '(function(' + ps.join(',') + '){' + meta.src + '\n})', ast = window.__acorn.parse(text, { ecmaVersion: 2022 });
    return meta.fn = { ast: ast.body[0].expression, setup: meta.setup, text: text };
  }
  /* env: {varAt(name), listAt(name), fn(name)->番号 / -1, str(x), callout(name,argc)} */
  function gen(fn, nparam, env, stable) {
    var types = Object.create(null), idx = Object.create(null), locals = [], uses = Object.create(null), n = nparam, out, i, changed, wrote = env.wrote || {}, hoist = Object.create(null), pre = [];
    for (i = 0; i < nparam; i++) { idx['p' + i] = i; types['p' + i] = 'v'; }
    function local(t) { locals.push(t); return n++; }
    (function walk(x) { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(walk); return; } if (x.type === 'Identifier' && /^a\d+$/.test(x.name)) uses[x.name] = (uses[x.name] || 0) + 1; for (var k in x) if (k !== 'type' && k !== 'start' && k !== 'end') walk(x[k]); })(fn.ast.body);
    function isB(x) { return x.type === 'Identifier' && /^b\d+$/.test(x.name); }
    function isVal(x) { return x.type === 'MemberExpression' && !x.computed && x.property.name === 'value' && isB(x.object); }
    function item(x) { return x.type === 'MemberExpression' && x.computed && isVal(x.object); }
    function txy(x) { return x.type === 'MemberExpression' && !x.computed && x.object.type === 'Identifier' && x.object.name === 'target' && /^[xy]$/.test(x.property.name); }
    function chain(x) { if (x.type === 'Identifier') return x.name; if (x.type === 'MemberExpression' && !x.computed) { var a = chain(x.object); return a && a + '.' + x.property.name; } return null; }
    function fixed(x) { return x.type === 'Literal' || x.type === 'Identifier' && /^(target|runtime)$/.test(x.name) || x.type === 'ObjectExpression' && x.properties.every(function (p) { return p.type === 'Property' && !p.computed && fixed(p.value); }); }
    function str(x) { return x.type === 'Literal' && typeof x.value === 'string'; }
    function fname(c) { return c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' && c.object.name === 'Math' ? 'Math.' + c.property.name : null; }
    function guard(x) { return x.type === 'ConditionalExpression' && x.test.type === 'BinaryExpression' && x.test.operator === '===' && x.test.left.type === 'AssignmentExpression' && x.test.left.operator === '=' && x.test.left.left.type === 'Identifier' && x.test.right.type === 'Identifier' && x.test.left.left.name === x.test.right.name && x.consequent.type === 'Identifier' && x.consequent.name === x.test.right.name && x.alternate.type === 'Literal' && x.alternate.value === 0; }
    function T(x) {
      switch (x.type) {
        case 'ParenthesizedExpression': return T(x.expression);
        case 'Literal': return typeof x.value === 'number' ? 'n' : typeof x.value === 'boolean' ? 'b' : 'v';
        case 'Identifier': if (x.name === 'NaN' || x.name === 'Infinity') return 'n'; if (!(x.name in types)) { if (/^a\d+$/.test(x.name)) return 'n'; no('名前 ' + x.name); } return types[x.name];
        case 'UnaryExpression': return x.operator === '!' ? 'b' : 'n';
        case 'UpdateExpression': return 'n';
        case 'AssignmentExpression': return x.operator === '=' ? T(x.right) === 'b' ? 'v' : T(x.right) : 'n';
        case 'SequenceExpression': return T(x.expressions[x.expressions.length - 1]);
        case 'ConditionalExpression': if (guard(x)) return 'n'; var a = T(x.consequent), b = T(x.alternate); return a === b ? a : 'v';
        case 'LogicalExpression': return x.operator === '??' ? 'v' : 'b';
        case 'BinaryExpression': return /^(===|!==|<|>|<=|>=)$/.test(x.operator) ? 'b' : 'n';
        case 'CallExpression': var f = fname(x.callee); return f && /^compare/.test(f) ? 'b' : f === 'listGet' ? 'v' : x.callee.type === 'MemberExpression' && x.callee.object.name === 'procedures' ? 'v' : 'n';
        case 'MemberExpression': if (txy(x)) return 'n'; return !x.computed && x.property.name === 'length' ? 'n' : isVal(x) && env.vt ? env.vt(x.object.name) : 'v';
      }
      no(x.type);
    }
    /* 変数ごとに、必ず数値かを決める */
    var asg = []; (function walk(x) { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(walk); return; } if (x.type === 'AssignmentExpression' && x.left.type === 'Identifier') asg.push([x.left.name, x.operator === '=' ? x.right : null]); if (x.type === 'VariableDeclarator') { if (x.id.type !== 'Identifier') no('宣言'); if (!(x.id.name in types)) { types[x.id.name] = 'n'; } if (x.init) asg.push([x.id.name, x.init]); } for (var k in x) if (k !== 'type' && k !== 'start' && k !== 'end') walk(x[k]); })(fn.ast.body);
    asg.forEach(function (a) { if (!(a[0] in types)) types[a[0]] = 'n'; });
    do { changed = false; for (i = 0; i < asg.length; i++) if (asg[i][1] && types[asg[i][0]] === 'n' && T(asg[i][1]) !== 'n') { types[asg[i][0]] = 'v'; changed = true; } } while (changed);
    if (env.probe) { names(fn.ast.body, function (x) { if (x.type === 'AssignmentExpression' && isVal(x.left) && x.right.type !== 'ArrayExpression' && T(x.right) !== 'n') env.probe(x.left.object.name); }); return null; }
    for (var k in types) if (!(k in idx)) idx[k] = local(F64);

    function op() { for (var i = 0; i < arguments.length; i++) out.push(arguments[i]); }
    function add(a) { for (var i = 0; i < a.length; i++) out.push(a[i]); }
    function ld(l) { out.push(get); u(out, l); } function st(l) { out.push(set); u(out, l); } function te(l) { out.push(tee); u(out, l); } function mod(n) { ver[n] = (ver[n] | 0) + 1; delete memo[n]; }
    function conv(from, to) {
      if (from === to || to === 'x' && from === 'x') return;
      if (to === 'x') { op(0x1a); return; }
      if (from === 'b') { if (to === 'n') op(0xb7); else { var t = local(I32); st(t); box(out, env.str(true)); box(out, env.str(false)); ld(t); op(0x1b); } return; }
      if (to === 'v') return;
      if (to === 'n') { var q = local(F64); te(q); ld(q); op(F_EQ, 0x04, F64); ld(q); op(0x05); ld(q); add(call('$num')); op(0x0b); return; }
      if (from === 'n') { op(0x99); f64(out, 0); op(0x64); return; }
      add(call('$truthy'));
    }
    function ex(x, want) { var t = gx(x, want); conv(t, want); }
    /* リストの見出し。中身の場所と長さは、変わらない定義なら最初に1回だけ読む */
    function hd(name, off) { // [data,len,cap,bits,flag]
      var a = env.listAt(name);
      if (off !== 8 && stable(name)) { var k = name + off; if (!(k in hoist)) { hoist[k] = local(I32); pre.push(0x41); s32(pre, 0); pre.push(0x28, 2); u(pre, a + off); pre.push(set); u(pre, hoist[k]); } ld(hoist[k]); }
      else { op(0x41, 0, 0x28, 2); u(out, a + off); }
    }
    function floorArg(x) { while (x.type === 'ParenthesizedExpression') x = x.expression; if (x.type === 'BinaryExpression' && x.operator === '-' && x.right.type === 'Literal' && x.right.value === 1) { var l = x.left; if (l.type === 'CallExpression' && fname(l.callee) === 'Math.floor') l = l.arguments[0]; return l; } return null; }
    var memo = Object.create(null), ver = Object.create(null);
    function snap() { var o = Object.create(null); for (var k in memo) o[k] = memo[k]; return o; }
    function back(o) { memo = Object.create(null); for (var k in o) if (o[k][1] === (ver[k] | 0)) memo[k] = o[k]; }
    function index(x, name) { // 1から数えた番号の式 → 0からの番号(i32)。同じ変数なら前の結果を使う
      while (x.type === 'ParenthesizedExpression') x = x.expression;
      if (x.type === 'Identifier' && /^a\d+$/.test(x.name)) {
        if (memo[x.name]) { ld(memo[x.name][0]); return; } /* 文字の番号("last"など)は長さで変わるので覚えない */
        if (types[x.name] === 'n') { index0(x, name); var m = local(I32); te(m); memo[x.name] = [m, ver[x.name] | 0]; return; }
      }
      index0(x, name);
    }
    function index0(x, name) {
      if (T(x) === 'v') { var t = local(F64); ex(x, 'v'); te(t); ld(t); op(F_EQ, 0x04, I32); ld(t); op(0xfc, 2, 0x41, 1, 0x6b, 0x05); ld(t); add(call('$id')); hd(name, 4); add(call('index')); op(0x0b); }
      else { ex(x, 'n'); op(0xfc, 2, 0x41, 1, 0x6b); }
    }
    function readAt(name, x) { var i = local(I32); index(x, name); te(i); hd(name, 4); op(0x49, 0x04, F64); hd(name, 0); ld(i); op(0x41, 3, 0x74, 0x6a, 0x2b, 3, 0, 0x05); box(out, env.str('')); op(0x0b); }
    function flag(name, bit) { var a = env.listAt(name); wrote[name] = 1; op(0x41, 0); if (bit > 1) { op(0x41, 0, 0x28, 2); u(out, a + 16); op(0x41, bit, 0x72); } else { op(0x41, 1, 0x36, 2); u(out, a + 20); return; } op(0x36, 2); u(out, a + 16); }
    /* NaNは計算を続けても消えない。だから途中の確認を省いて計算し、最後がNaNのときだけ、確認つきでやり直す */
    var slow = false, STK = { 'Math.floor': 0x9c, 'Math.ceil': 0x9b, 'Math.abs': 0x99, 'Math.sqrt': 0x9f, 'Math.trunc': 0x9d }, AR = { '+': 0xa0, '-': 0xa1, '*': 0xa2, '/': 0xa3 };
    function un(x) { while (x.type === 'ParenthesizedExpression') x = x.expression; return x; }
    function kids(x) { // NaNがそのまま伝わる計算の、材料
      if (guard(x)) return [x.test.left.right]; if (x.type === 'BinaryExpression' && AR[x.operator] && !str(x.left) && !str(x.right)) return [x.left, x.right];
      if (x.type === 'UnaryExpression' && /^[-+]$/.test(x.operator)) return [x.argument]; if (x.type === 'CallExpression') { var f = fname(x.callee); if (STK[f] && x.arguments.length === 1) return x.arguments; } return null;
    }
    function guards(x) { x = un(x); var k = kids(x); if (!k) return 0; var n = guard(x) ? 1 : 0; for (var i = 0; i < k.length; i++) n += guards(k[i]); return n; }
    function pure(x) { if (!x || typeof x !== 'object') return true; if (Array.isArray(x)) return x.every(pure); if (x.type === 'CallExpression') { var f = fname(x.callee); if (!f || f === 'Math.random' || !(STK[f] || f === 'listGet' || f === 'mod' || f === 'modP2' || IT[f])) return false; } if (x.type === 'AssignmentExpression' && x.left.type !== 'Identifier' || x.type === 'UpdateExpression') return false; for (var k in x) if (k !== 'type' && k !== 'start' && k !== 'end' && !pure(x[k])) return false; return true; }
    function raw(x) {
      x = un(x); var k = kids(x); if (!k) { gx(x, T(x) === 'b' ? 'b' : 'v'); if (T(x) === 'b') op(0xb7); return; }
      k.forEach(raw); if (guard(x)) { if (uses[x.test.right.name] !== 3) te(idx[x.test.right.name]); return; }
      if (x.type === 'UnaryExpression') { if (x.operator === '-') op(0x9a); } else op(x.type === 'CallExpression' ? STK[fname(x.callee)] : AR[x.operator]);
    }
    /* 続いた代入をまとめて計算し、最後に1回だけNaNを確認する。NaNなら、元の値に戻して確認つきでやり直す(代入だけなので、やり直しても同じ) */
    function flat(y) { // [[行き先…], 式]
      if (y.type === 'VariableDeclaration') { var r = []; for (var i = 0; i < y.declarations.length; i++) { if (!y.declarations[i].init) return null; r.push([[y.declarations[i].id], y.declarations[i].init]); } return r; }
      if (y.type !== 'ExpressionStatement') return null; var e = un(y.expression), to = [];
      while (e.type === 'AssignmentExpression') { if (e.operator !== '=' || !(e.left.type === 'Identifier' || isVal(e.left)) || un(e.right).type === 'ArrayExpression') return null; to.push(e.left); e = un(e.right); }
      return to.length ? [[to, e]] : null;
    }
    function names(x, f) { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(function (y) { names(y, f); }); return; } f(x); for (var k in x) if (k !== 'type' && k !== 'start' && k !== 'end') names(x[k], f); }
    function region(list, i) {
      var parts = [], open = Object.create(null), done = Object.create(null), first = Object.create(null), rb = Object.create(null), wb = Object.create(null), g = 0, j = i;
      for (; j < list.length; j++) {
        var f = flat(list[j]); if (!f) break; var ok = f.every(function (p) {
          if (!pure(p[1]) || T(p[1]) === 'b') return false; var cover = Object.create(null), bad = false, inner = Object.create(null);
          (function leaf(x) { x = un(x); var k = kids(x); if (k) k.forEach(leaf); else if (x.type === 'Identifier') cover[x.name] = 1; })(p[1]);
          names(p[1], function (x) {
            if (x.type === 'AssignmentExpression') { inner[x.left.name] = 1; if (open[x.left.name]) bad = true; }
          });
          names(p[1], function (x) { if (x.type === 'Identifier' && /^a\d+$/.test(x.name) && !done[x.name] && !inner[x.name]) first[x.name] = 1; if (isVal(x) && !wb[x.object.name]) rb[x.object.name] = 1; });
          p[0].forEach(function (d) { if (d.type === 'Identifier') { if (open[d.name] && !cover[d.name]) bad = true; } else if (rb[d.object.name]) bad = true; }); if (bad) return false;
          for (var c in cover) delete open[c]; for (c in inner) { done[c] = 1; if (uses[c] !== 3) open[c] = 1; }
          p[0].forEach(function (d) { if (d.type === 'Identifier') { open[d.name] = 1; done[d.name] = 1; } else wb[d.object.name] = 1; });
          p[2] = !p[0].some(function (d) { return d.type === 'Identifier'; }); g += guards(p[1]); return true;
        });
        if (!ok) break; parts.push(f);
      }
      if (parts.length < 2 || g < 2) return 0;
      var keep = [], roots = [], t, n; for (n in first) if (done[n]) { t = local(F64); keep.push([idx[n], t]); ld(idx[n]); st(t); }
      parts.forEach(function (f) { f.forEach(function (p) {
        raw(p[1]); t = p[0]; if (p[2]) { var r = local(F64); st(r); roots.push(r); } else { r = null; t.forEach(function (d) { if (d.type === 'Identifier') { if (r === null) st(r = idx[d.name]); else { ld(r); st(idx[d.name]); } mod(d.name); } }); }
        t.forEach(function (d) { if (d.type !== 'Identifier') { var a = env.varAt(d.object.name, true); op(0x41, 0); ld(r); op(0x39, 3); u(out, a); } });
      }); });
      for (n in open) roots.push(idx[n]); if (!roots.length) no('まとまり');
      ld(roots[0]); for (t = 1; t < roots.length; t++) { ld(roots[t]); op(0xa0); } t = local(F64); te(t); ld(t); op(F_NE, 0x04, VOID); n = snap(); memo = Object.create(null);
      keep.forEach(function (k) { ld(k[1]); st(k[0]); }); slow = true; for (t = i; t < i + parts.length; t++) stm(list[t]); slow = false; op(0x0b);
      memo = Object.create(null); return parts.length;
    }
    function seq(list) { for (var i = 0; i < list.length;) { var k = slow ? 0 : region(list, i); if (k) i += k; else stm(list[i++]); } }
    function gx(x, want) {
      var t, a, b, f;
      if (!slow && want !== 'x' && (x.type === 'BinaryExpression' || x.type === 'ConditionalExpression' || x.type === 'UnaryExpression' || x.type === 'CallExpression') && guards(x) > 1 && pure(x)) {
        t = local(F64); raw(x); te(t); ld(t); op(F_EQ, 0x04, F64); ld(t); op(0x05); a = snap(); slow = true; ex(x, 'n'); slow = false; back(a); op(0x0b); return 'n';
      }
      switch (x.type) {
        case 'ParenthesizedExpression': return gx(x.expression, want);
        case 'Literal':
          if (typeof x.value === 'number') { f64(out, x.value); return 'n'; }
          if (typeof x.value === 'boolean') { op(0x41, x.value ? 1 : 0); return 'b'; }
          if (typeof x.value === 'string') { box(out, env.str(x.value)); return 'v'; }
          return no('定数');
        case 'Identifier':
          if (x.name === 'NaN') { f64(out, NaN); return 'n'; } if (x.name === 'Infinity') { f64(out, Infinity); return 'n'; }
          if (!(x.name in idx)) no('名前 ' + x.name); ld(idx[x.name]); return types[x.name];
        case 'UnaryExpression':
          if (x.operator === '!') { ex(x.argument, 'b'); op(0x45); return 'b'; }
          if (x.operator === '+') { ex(x.argument, 'n'); return 'n'; }
          if (x.operator === '-') { ex(x.argument, 'n'); op(0x9a); return 'n'; }
          return no(x.operator);
        case 'AssignmentExpression':
          if (x.left.type === 'Identifier') {
            if (!/^a\d+$/.test(x.left.name)) no('代入'); var l = idx[x.left.name], ty = types[x.left.name];
            if (x.operator === '=') ex(x.right, ty); else if (/^[-*\/]=$/.test(x.operator) || x.operator === '+=') { conv(gx(x.left, 'n'), 'n'); ex(x.right, 'n'); op({ '+=': 0xa0, '-=': 0xa1, '*=': 0xa2, '/=': 0xa3 }[x.operator]); } else no(x.operator);
            mod(x.left.name); if (want === 'x') { st(l); return 'x'; } te(l); return ty;
          }
          if (x.operator !== '=') no('代入');
          if (isVal(x.left)) {
            if (x.right.type === 'ArrayExpression') { if (x.right.elements.length || want !== 'x') no('配列'); a = env.listAt(x.left.object.name); op(0x41, 0, 0x41, 0, 0x36, 2); u(out, a + 4); flag(x.left.object.name, 2); return 'x'; }
            a = env.varAt(x.left.object.name, true); ty = T(x.right); if (ty === 'b') ty = 'v';
            if (want === 'x') { op(0x41, 0); ex(x.right, ty); op(0x39, 3); u(out, a); return 'x'; }
            t = local(F64); ex(x.right, ty); st(t); op(0x41, 0); ld(t); op(0x39, 3); u(out, a); ld(t); return ty;
          }
          if (want === 'x' && x.left.type === 'MemberExpression' && !x.left.computed && isB(x.left.object) && /^_(searchIndex|monitorUpToDate)$/.test(x.left.property.name)) return 'x';
          return no('代入先');
        case 'SequenceExpression': for (a = 0; a < x.expressions.length - 1; a++) ex(x.expressions[a], 'x'); return gx(x.expressions[a], want);
        case 'ConditionalExpression':
          if (guard(x)) {
            var nm = x.test.right.name, E = x.test.left.right, own = uses[nm] === 3; while (E.type === 'ParenthesizedExpression') E = E.expression;
            if (E.type === 'UnaryExpression' && E.operator === '+' && T(E.argument) === 'v' && own) { ex(E.argument, 'v'); t = idx[nm]; if (types[nm] !== 'n') no('型'); te(t); ld(t); op(F_EQ, 0x04, F64); ld(t); op(0x05); ld(t); add(call('$num0')); op(0x0b); return 'n'; }
            /* + が付いていないのは、変換のときに数値と分かっているもの */
            if (T(E) === 'v' && E.type === 'Identifier') { ex(E, 'v'); te(idx[nm]); ld(idx[nm]); op(F_EQ, 0x04, F64); ld(idx[nm]); op(0x05); ld(idx[nm]); add(call('$num0')); op(0x0b); return 'n'; }
            if (T(E) === 'n') { ex(E, 'n'); te(idx[nm]); f64(out, 0); ld(idx[nm]); ld(idx[nm]); op(F_EQ, 0x1b); return 'n'; }
          }
          t = want === 'x' ? 'x' : T(x); if (want === 'n' || want === 'b') t = want; if (want === 'v' && t === 'b') t = 'v';
          ex(x.test, 'b'); op(0x04, t === 'x' ? VOID : t === 'b' ? I32 : F64); a = snap(); ex(x.consequent, t); back(a); op(0x05); ex(x.alternate, t); op(0x0b); back(a); return t;
        case 'LogicalExpression':
          if (x.operator === '??') { if (!item(x.left) || !(str(x.right) && x.right.value === '')) no('??'); a = floorArg(x.left.property); if (!a) no('番号'); readAt(x.left.object.object.name, a); return 'v'; }
          if (want !== 'b' && want !== 'x' && (T(x.left) !== 'b' || T(x.right) !== 'b')) no('論理');
          ex(x.left, 'b'); op(0x04, I32); a = snap(); if (x.operator === '&&') { ex(x.right, 'b'); op(0x05, 0x41, 0); } else { op(0x41, 1, 0x05); ex(x.right, 'b'); } op(0x0b); back(a); return 'b';
        case 'BinaryExpression':
          if (x.left.type === 'UnaryExpression' && x.left.operator === 'typeof') {
            if (x.operator !== '===' || !str(x.right) || x.right.value !== 'number') no('typeof'); a = x.left.argument; b = T(a);
            if (b === 'n') { ex(a, 'x'); op(0x41, 1); } else if (b === 'b') { ex(a, 'x'); op(0x41, 0); } else { t = local(F64); ex(a, 'v'); te(t); ld(t); op(F_EQ, 0x04, I32, 0x41, 1, 0x05); ld(t); add(call('$id')); op(0x41, 0x7f, 0x46, 0x0b); } return 'b';
          }
          if (x.operator === '===' || x.operator === '!==') {
            a = T(x.left); b = T(x.right);
            if (a === 'b' && b === 'b') { ex(x.left, 'b'); ex(x.right, 'b'); op(x.operator === '===' ? 0x46 : 0x47); return 'b'; }
            if (a === 'n' && b !== 'b' || b === 'n' && a !== 'b') { ex(x.left, 'v'); ex(x.right, 'v'); op(x.operator === '===' ? F_EQ : F_NE); return 'b'; }
            ex(x.left, 'v'); ex(x.right, 'v'); add(call('$same')); if (x.operator === '!==') op(0x45); return 'b';
          }
          if (str(x.left) || str(x.right)) no('文字');
          a = { '<': 0x63, '>': 0x64, '<=': 0x65, '>=': 0x66 }[x.operator]; if (a) { ex(x.left, 'n'); ex(x.right, 'n'); op(a); return 'b'; }
          if (x.operator === '+' && (T(x.left) === 'v' && env.strict)) no('+');
          a = { '+': 0xa0, '-': 0xa1, '*': 0xa2, '/': 0xa3 }[x.operator]; if (a) { ex(x.left, 'n'); ex(x.right, 'n'); op(a); return 'n'; }
          if (x.operator === '%') { ex(x.left, 'n'); ex(x.right, 'n'); add(call('$rem')); return 'n'; }
          a = { '|': 0x72, '&': 0x71, '^': 0x73, '<<': 0x74, '>>': 0x75, '>>>': 0x76 }[x.operator];
          if (a) { ex(x.left, 'n'); add(call('$toint')); ex(x.right, 'n'); add(call('$toint')); op(a, a === 0x76 ? 0xb8 : 0xb7); return 'n'; }
          return no(x.operator);
        case 'MemberExpression':
          if (txy(x)) { add(call('t' + x.property.name)); return 'n'; }
          if (!x.computed && x.property.name === 'length' && isVal(x.object)) { hd(x.object.object.name, 4); op(0xb7); return 'n'; }
          if (isVal(x)) { a = env.varAt(x.object.name, false); op(0x41, 0, 0x2b, 3); u(out, a); return T(x); }
          return no('参照 ' + chain(x));
        case 'CallExpression':
          var c = x.callee, A = x.arguments; f = fname(c);
          if (f) {
            if (f === 'listGet') { if (!isVal(A[0])) no('listGet'); readAt(A[0].object.name, A[1]); return 'v'; }
            if (f === 'listReplace') {
              if (want !== 'x' || !isB(A[0])) no('listReplace'); var ln = A[0].name, li = local(I32), lv = local(F64), vt = T(A[2]) === 'n' ? 'n' : 'v'; wrote[ln] = 1;
              index(A[1], ln); st(li); ex(A[2], vt); st(lv); ld(li); hd(ln, 4); op(0x49, 0x04, VOID); hd(ln, 0); ld(li); op(0x41, 3, 0x74, 0x6a); ld(lv); op(0x39, 3, 0); hd(ln, 12); ld(li); op(0x41, 8, 0x76, 0x6a, 0x41, 1, 0x3a, 0, 0); flag(ln, 1); op(0x0b); return 'x';
            }
            if (f === 'listDelete') { if (want !== 'x' || !isB(A[0])) no('listDelete'); wrote[A[0].name] = 1; t = local(F64); ex(A[1], 'v'); st(t); op(0x41); s32(out, env.listAt(A[0].name)); ld(t); ld(t); add(call('$id')); add(call('del')); return 'x'; }
            if (f === 'mod' || f === 'modP2') { ex(A[0], 'n'); ex(A[1], 'n'); if (f === 'mod') add(call('$mod')); else { a = local(F64); b = local(F64); st(b); te(a); ld(a); ld(b); op(0xa3, 0x9c); ld(b); op(0xa2, 0xa1); } return 'n'; }
            if (/^compare(Equal|GreaterThan|LessThan)$/.test(f)) { ex(A[0], 'v'); ex(A[1], 'v'); add(call({ compareEqual: '$eq', compareGreaterThan: '$gt', compareLessThan: '$lt' }[f])); return 'b'; }
            a = { 'Math.floor': 0x9c, 'Math.ceil': 0x9b, 'Math.abs': 0x99, 'Math.sqrt': 0x9f, 'Math.trunc': 0x9d }[f]; if (a && A.length === 1) { ex(A[0], 'n'); op(a); return 'n'; }
            if (IT[f] && IX[f] >= 17 && IT[f][0].length === A.length) { A.forEach(function (y) { ex(y, 'n'); }); add(call(f)); return 'n'; }
            return no('関数 ' + f);
          }
          if (c.type === 'MemberExpression' && c.computed && c.object.name === 'procedures' && str(c.property)) {
            var P = env.fn(c.property.value), ar = P.args; if (ar === undefined) ar = A.length; if (A.length > NSCR) no('引数');
            if (P.at >= 0) { for (a = 0; a < ar; a++) if (a < A.length) ex(A[a], 'v'); else box(out, env.str('')); for (; a < A.length; a++) ex(A[a], 'x'); if (PROF) { op(0x41); s32(out, P.at); add(call('prof')); } op(0x10); u(out, P.at); if (PROF) { op(0x41, 0x7f); add(call('prof')); } return 'v'; }
            var tm = A.map(function (y) { var t = local(F64); ex(y, 'v'); st(t); return t; }); tm.forEach(function (t, i) { op(0x41, 0); ld(t); op(0x39, 3); u(out, SCRATCH + i * 8); });
            op(0x41); s32(out, env.callout(c.property.value, A.length)); add(call('call')); op(0x41, 0, 0x2b, 3); u(out, SCRATCH); return 'v';
          }
          if (c.type === 'MemberExpression' && !c.computed && isVal(c.object) && want === 'x') {
            a = env.listAt(c.object.object.name);
            if (c.property.name === 'push' && A.length === 1) { wrote[c.object.object.name] = 1; t = local(F64); b = T(A[0]) === 'n' ? 'n' : 'v'; ex(A[0], b); st(t); op(0x41); s32(out, a); ld(t); add(call('$push')); return 'x'; }
            if (c.property.name === 'pop' && !A.length) { hd(c.object.object.name, 4); op(0x04, VOID, 0x41, 0); hd(c.object.object.name, 4); op(0x41, 1, 0x6b, 0x36, 2); u(out, a + 4); flag(c.object.object.name, 4); op(0x0b); return 'x'; }
          }
          var ch = want === 'x' && chain(c);
          if (ch === 'target.setXY' && A.length === 2) { // 片方だけ動かすもの: 3=xだけ 4=yだけ 5=xを足す 6=yを足す
            var ax = un(A[0]), ay = un(A[1]), isx = function (y, k) { return txy(y) && y.property.name === k; }, plus = function (y, k) { return y.type === 'BinaryExpression' && y.operator === '+' && isx(un(y.left), k) && T(y.right) === 'n' ? y.right : null; }, kd = 0, v1 = null;
            if (isx(ay, 'y') && plus(ax, 'x')) { kd = 5; v1 = plus(ax, 'x'); } else if (isx(ax, 'x') && plus(ay, 'y')) { kd = 6; v1 = plus(ay, 'y'); } else if (isx(ay, 'y') && T(ax) === 'n') { kd = 3; v1 = ax; } else if (isx(ax, 'x') && T(ay) === 'n') { kd = 4; v1 = ay; }
            if (kd) { f64(out, kd); ex(v1, 'n'); f64(out, 0); add(call('$cmd')); return 'x'; }
          }
          if (ch === 'target.setXY' && A.length === 2 && T(A[0]) === 'n' && T(A[1]) === 'n') { f64(out, 2); ex(A[0], 'n'); ex(A[1], 'n'); add(call('$cmd')); return 'x'; }
          if (ch === 'runtime.ext_pen._setPenColorToColor' && A.length === 2 && T(A[0]) === 'n' && A[1].name === 'target') { f64(out, 1); ex(A[0], 'n'); f64(out, 0); add(call('$cmd')); return 'x'; }
          /* 色が文字("#ff0000"など)のときだけ、いつもの関数に渡す */
          if (ch === 'runtime.ext_pen._setPenColorToColor' && A.length === 2 && A[1].name === 'target') { t = local(F64); ex(A[0], 'v'); te(t); ld(t); op(F_EQ, 0x04, VOID); f64(out, 1); ld(t); f64(out, 0); add(call('$cmd')); op(0x05, 0x41, 0); ld(t); op(0x39, 3); u(out, SCRATCH); op(0x41); s32(out, env.host('runtime.ext_pen._setPenColorToColor(g.get(' + SCRATCH + '), target)')); add(call('host')); op(0x0b); return 'x'; }
          if (ch && /^(runtime\.ext_pen\.\w+|target\.setXY|runtime\.monitorBlocks\.changeBlock)$/.test(ch)) {
            var hv = [], hp = A.map(function (y) { if (fixed(y)) return fn.text.slice(y.start, y.end); var t = local(F64); ex(y, 'v'); st(t); hv.push(t); return 'g.get(' + (SCRATCH + (hv.length - 1) * 8) + ')'; });
            hv.forEach(function (t, i) { op(0x41, 0); ld(t); op(0x39, 3); u(out, SCRATCH + i * 8); }); op(0x41); s32(out, env.host(ch + '(' + hp.join(', ') + ')')); add(call('host')); return 'x';
          }
          return no('呼び出し ' + (chain(c) || ''));
        case 'UpdateExpression':
          if (want !== 'x' || x.argument.type !== 'Identifier' || !/^a\d+$/.test(x.argument.name)) no('++'); ex(x.argument, 'n'); f64(out, 1); op(x.operator === '++' ? 0xa0 : 0xa1); st(idx[x.argument.name]); mod(x.argument.name); return 'x';
      }
      no(x.type);
    }
    var ctl = [], sn = -1;
    function br(kind, label) { for (var i = ctl.length - 1, d = 0; i >= 0; i--, d++) if (label ? ctl[i].label === label && ctl[i].k === kind : ctl[i].k === kind && ctl[i].loop) return d; no('break'); }
    function stm(x, label) {
      var tx = /^(Expression|If)Statement$/.test(x.type) && x.end - x.start < 90 && fn.text.slice(x.start, x.end); if (tx && /^(if \(target\.interpolationData\) )?\{?\s*target\.interpolationData = null;?\s*\}?$/.test(tx)) { op(0x41); s32(out, env.host(tx)); add(call('host')); return; }
      switch (x.type) {
        case 'EmptyStatement': return;
        case 'ExpressionStatement':
          if (x.expression.type === 'Identifier' && x.expression.name === 'sn') {   // 終わらない繰り返しで固まらないように、ときどき時間を見る(scaf.js の stuckAsk と同じ)
            if (sn < 0) sn = local(0x7f); op(0x20); u(out, sn); op(0x41, 1, 0x6a, 0x22); u(out, sn); op(0x41, 0xff, 0x01, 0x71, 0x45, 0x04, VOID, 0x41); s32(out, env.host('window.__twStuckLook()')); add(call('host')); op(0x0b); return;
          }
          ex(x.expression, 'x'); return;
        case 'BlockStatement': if (label) { ctl.push({ k: 'break', label: label }); op(0x02, VOID); } seq(x.body); if (label) { op(0x0b); ctl.pop(); memo = Object.create(null); } return;
        case 'VariableDeclaration': x.declarations.forEach(function (d) { if (d.init) { ex(d.init, types[d.id.name]); st(idx[d.id.name]); mod(d.id.name); } }); return;
        case 'IfStatement': ex(x.test, 'b'); op(0x04, VOID); ctl.push({ k: 'if' }); a = snap(); stm(x.consequent); back(a); if (x.alternate) { op(0x05); stm(x.alternate); } op(0x0b); ctl.pop(); back(a); return;
        case 'WhileStatement': case 'ForStatement':
          if (x.init) x.init.type === 'VariableDeclaration' ? stm(x.init) : ex(x.init, 'x');
          memo = Object.create(null); op(0x02, VOID); ctl.push({ k: 'break', loop: 1, label: label }); op(0x03, VOID); ctl.push({ k: 'loop' });
          if (x.test && !(x.test.type === 'Literal' && x.test.value === true)) { ex(x.test, 'b'); op(0x45, 0x0d, 1); }
          op(0x02, VOID); ctl.push({ k: 'continue', loop: 1, label: label }); stm(x.body); op(0x0b); ctl.pop();
          memo = Object.create(null); if (x.update) ex(x.update, 'x'); op(0x0c, 0, 0x0b, 0x0b); ctl.pop(); ctl.pop(); memo = Object.create(null); return;
        case 'LabeledStatement': stm(x.body, x.label.name); return;
        case 'BreakStatement': a = br('break', x.label && x.label.name); op(0x0c); u(out, a); return;
        case 'ContinueStatement': a = br('continue', x.label && x.label.name); op(0x0c); u(out, a); return;
        case 'ReturnStatement': if (x.argument) ex(x.argument, 'v'); else box(out, env.str('')); op(0x0f); return;
      }
      no(x.type);
    }
    var a; out = []; stm(fn.ast.body); box(out, env.str(''));
    var ls = []; for (i = 0; i < locals.length;) { var j = i; while (j < locals.length && locals[j] === locals[i]) j++; ls.push([j - i, locals[i]]); i = j; }
    return { locals: ls, body: pre.concat(out), wrote: wrote };
  }

  /* ---- 使えるかを調べる(1定義につき1回) ---- */
  function check(meta) {
    if (meta.ok !== undefined) return meta.ok;
    meta.calls = {}; meta.vars = {}; meta.lists = {}; meta.vw = {}; var lw = {};
    try {
      if (/\b(yield|thread|isStuck)\b/.test(meta.src)) no('待ち');
      gen(parse(meta), meta.args, { wrote: lw, str: function () { return 0; }, varAt: function (n, w) { meta.vars[n] = 1; if (w) meta.vw[n] = 1; return 0; }, listAt: function (n) { meta.lists[n] = 1; return 0; }, fn: function (n) { meta.calls[n] = 1; return { at: -1 }; }, callout: function () { return 0; }, host: function () { return 0; } }, function () { return false; });
      for (var k in meta.vars) if (meta.lists[k]) no('変数とリスト');
      meta.lw = lw; meta.gl = {}; (meta.src.match(/\bb\d+(?=\.value = \[\]|\.value\.(?:push|pop)\()|listDelete\(b\d+/g) || []).forEach(function (x) { meta.gl[x.replace('listDelete(', '')] = 1; }); meta.loop = /\b(while|for) \(/.test(meta.src); meta.ok = true;
    } catch (e) { if (!(e instanceof No)) log('error', meta.name, e); meta.ok = false; meta.why = e.message; }
    if (!meta.ok) stat.no.push(meta.name + ': ' + meta.why);
    return meta.ok;
  }

  /* ---- まとめて1つのWebAssemblyにする ---- */
  var EV = new Map();
  function objs(meta, target) { // b0,b1… の実体
    var names = Object.keys(meta.vars).concat(Object.keys(meta.lists)), ex = names.map(function (n) { for (var e in meta.setup) if (meta.setup[e] === n) return e; no('名前'); }), key = ex.join('\n'), f = EV.get(key);
    if (!f) { f = new Function('target', 'runtime', 'stage', 'return [' + ex.join(',') + ']'); EV.set(key, f); }
    var v = f(target, target.runtime, target.runtime.getTargetForStage()), r = {}; names.forEach(function (n, i) { if (!v[i] || typeof v[i] !== 'object' || v[i].isCloud) no('変数'); r[n] = v[i]; }); return r;
  }
  var libs = null;
  function lib() { return libs || (libs = window.__twScoped('({compareEqual, compareGreaterThan, compareLessThan, mod, tan, roundTrig, sinDegrees, cosDegrees, daysSince2000, listIndex, limitPrecision})')); }
  function build(root, facs, target, procs) {
    var stage = target.runtime.getTargetForStage(); if (!mgr || mgr.stage !== stage) mgr = newMgr(stage); var g = mgr, base = IMP.length + HELP.length;
    var order = [], at = {}, outs = [], outIx = {}, hosts = [], hostIx = {};
    (function visit(c) { if (c in at) return; at[c] = base + order.length; order.push(c); for (var d in facs[c].__wm.calls) if (facs[d] && facs[d].__wm && check(facs[d].__wm)) visit(d); })(root);
    /* 長さが変わるリスト(まとまり全体で)と、JSを呼ぶときは、毎回見出しを読む */
    var grown = new Set();
    var rd = new Map(), wr = new Map(), ls = new Map(), lw = new Map(), fns = [];
    /* 必ず数値になる変数を調べる。JSを呼ぶ先が書く変数は、数値と決めない */
    var ro = new Set(), str = new Set(), OB = {}, more = true, anyOut = false; order.forEach(function (c) { OB[c] = objs(facs[c].__wm, target); });
    (function out(cs, seen) { cs.forEach(function (c) { var m = facs[c].__wm; for (var d in m.calls) if (!(d in at)) js(d, seen); }); function js(d, seen) { if (seen[d]) return; seen[d] = 1; anyOut = true; var m = facs[d] && facs[d].__wm; if (!m || /executeIn|startHats|yield/.test(m.src)) { str = null; return; } (m.src.match(/\bb\d+(?=\.value = )/g) || []).forEach(function (n) { for (var e in m.setup) if (m.setup[e] === n) { try { var o = new Function('target', 'runtime', 'stage', 'return ' + e)(target, target.runtime, stage); if (str) str.add(o); } catch (_) { str = null; } } }); (m.src.match(/procedures\["(?:[^"\\]|\\.)*"\]/g) || []).forEach(function (s) { js(JSON.parse(s.slice(11, -1)), seen); }); } })(order, {});
    /* 読むだけの変数は「0.8」のような文字の数字が多いので、数値と決めずに中で変換する */
    if (str) order.forEach(function (c) { var m = facs[c].__wm; for (var k in m.vars) ro.add(OB[c][k]); }); order.forEach(function (c) { var m = facs[c].__wm; for (var k in m.vw) ro.delete(OB[c][k]); }); if (str) ro.forEach(function (o) { str.add(o); });
    order.forEach(function (c) { var m = facs[c].__wm; for (var k in m.gl) grown.add(OB[c][k]); });
    while (more && str) { more = false; order.forEach(function (c) { var o = OB[c]; gen(parse(facs[c].__wm), facs[c].__wm.args, { vt: function (n) { return str.has(o[n]) ? 'v' : 'n'; }, probe: function (n) { if (!str.has(o[n])) { str.add(o[n]); more = true; } } }, null); }); }
    order.forEach(function (c) {
      var m = facs[c].__wm, o = OB[c]; for (var k in m.vars) { if (Array.isArray(o[k].value)) no('変数'); rd.set(o[k], g.varAt(o[k])); if (m.vw[k]) wr.set(o[k], g.varAt(o[k])); }
      for (k in m.lists) { var l = g.listOf(o[k]); ls.set(o[k], l); if (m.lw[k]) lw.set(o[k], l); }
      fns.push([m, gen(parse(m), m.args, { vt: function (n) { return str && !str.has(o[n]) ? 'n' : 'v'; }, str: function (x) { return g.id(x); }, varAt: function (n) { return g.vars.get(o[n]); }, listAt: function (n) { return g.lists.get(o[n]).h; }, fn: function (d) { return d in at ? { at: at[d], args: facs[d].__wm.args } : { at: -1 }; }, host: function (t) { if (!(t in hostIx)) { hostIx[t] = hosts.length; hosts.push(new Function('g', 'target', 'runtime', t).bind(null, g, target, target.runtime)); } return hostIx[t]; }, callout: function (d, n) { var k = d + '\n' + n; if (!(k in outIx)) { outIx[k] = outs.length; outs.push([d, n]); } return outIx[k]; } }, function (n) { return !anyOut && !grown.has(o[n]); })]);
    });
    var types = [], tk = {}, ty = function (ps, r) { var k = ps + ':' + r; if (!(k in tk)) { tk[k] = types.length; types.push([ps, r]); } return tk[k]; };
    var H = helpers(), sec = function (id, body) { bin.push(id); u(bin, body.length); for (var i = 0; i < body.length; i++) bin.push(body[i]); }, bin = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0], b, fsig = [];
    var imp = []; u(imp, IMP.length + 1); IMP.forEach(function (n) { name(imp, 'e'); name(imp, n); imp.push(0); u(imp, ty(IT[n][0], IT[n][1])); }); name(imp, 'e'); name(imp, 'mem'); imp.push(2, 0); u(imp, 32);
    H.forEach(function (h) { fsig.push(ty(h[0], h[1])); }); fns.forEach(function (f) { var p = []; for (var i = 0; i < f[0].args; i++) p.push(F64); fsig.push(ty(p, F64)); }); fsig.push(ty([], 0));
    b = []; u(b, types.length); types.forEach(function (t) { b.push(0x60); u(b, t[0].length); t[0].forEach(function (x) { b.push(x); }); if (t[1]) b.push(1, t[1]); else b.push(0); }); sec(1, b); sec(2, imp);
    b = []; u(b, fsig.length); fsig.forEach(function (x) { u(b, x); }); sec(3, b);
    b = []; u(b, 1); name(b, 'run'); b.push(0); u(b, base + fns.length); sec(7, b);
    var code = []; u(code, fsig.length); var body = function (locs, by) { var o = []; u(o, locs.length); locs.forEach(function (l) { u(o, l[0]); o.push(l[1]); }); u(code, o.length + by.length + 1); for (var i = 0; i < o.length; i++) code.push(o[i]); for (i = 0; i < by.length; i++) code.push(by[i]); code.push(0x0b); };
    H.forEach(function (h) { body(h[2], h[3]); }); fns.forEach(function (f) { body(f[1].locals, f[1].body); });
    b = [0x41, 0]; for (var i = 0; i < facs[root].__wm.args; i++) { b.push(0x41, 0, 0x2b, 3); u(b, SCRATCH + i * 8); } b.push(0x10); u(b, base); b.push(0x39, 3); u(b, SCRATCH); body([], b); sec(10, code);

    var RO = Array.from(rd.keys()), RA = Array.from(rd.values()), RN = RO.map(function (o) { return !!str && !str.has(o); }), WO = Array.from(wr.keys()), WA = Array.from(wr.values()), LS = Array.from(ls.values()), LW = Array.from(lw.values()), byH = new Map(); g.lists.forEach(function (l) { byH.set(l.h, l); });
    function inn(again) { g.view(); var F, i, x; g.view(); F = g.F; for (i = 0; i < RO.length; i++) { x = RO[i].value; if (typeof x === 'number') F[RA[i] >> 3] = x; else { if (RN[i]) { if (!again) return false; stat.bad = (stat.bad || 0) + 1; x = +x || 0; F[RA[i] >> 3] = x; } else g.put(RA[i], x); } } for (i = 0; i < LS.length; i++) if (!LS[i].valid()) LS[i].push(); g.view(); return true; }
    function outt() { g.view(); var F = g.F, i, v; for (i = 0; i < WO.length; i++) { v = F[WA[i] >> 3]; WO[i].value = v === v ? v : g.get(WA[i]); } for (i = 0; i < LW.length; i++) LW[i].wrote(); }
    var C = lib(), S = g.strs, un = function (a, i) { return i < 0 ? a : S[i]; }, e = {
      mem: g.mem, num: function (i) { return +S[i]; }, truthy: function (i) { return S[i] ? 1 : 0; }, compareEqual: function (a, i, b, j) { return C.compareEqual(un(a, i), un(b, j)) ? 1 : 0; }, compareGreaterThan: function (a, i, b, j) { return C.compareGreaterThan(un(a, i), un(b, j)) ? 1 : 0; }, compareLessThan: function (a, i, b, j) { return C.compareLessThan(un(a, i), un(b, j)) ? 1 : 0; },
      index: function (i, n) { return C.listIndex(i < 0 ? NaN : S[i], n); }, grow: function (h) { g.view(); var l = byH.get(h); l.room(g.I[(h >> 2) + 1] + 1); }, fmod: function (a, b) { return C.mod(a, b); }, rem: function (a, b) { return a % b; },
      del: function (h, x, i) { g.view(); h >>= 2; var I = g.I, n = I[h + 1], p = I[h]; if (i >= 0) x = S[i]; if (x === 'all') { I[h + 1] = 0; I[h + 4] |= 2; return; } var k = C.listIndex(x, n); if (k === -1) return; I[h + 1] = n - 1; if (k === n - 1) { I[h + 4] |= 4; return; } g.B.copyWithin(p + k * 8, p + k * 8 + 8, p + n * 8); I[h + 4] |= 2; }, toint: function (a) { return a | 0; },
      host: function (k) { flush(); g.view(); hosts[k](); }, flush: function () { flush(); }, tx: function () { flush(); return target.x; }, ty: function () { flush(); return target.y; },
      call: function (k) { flush(); var o = outs[k], A = []; g.view(); for (var i = 0; i < o[1]; i++) A.push(g.get(SCRATCH + i * 8)); outt(); var r = procs[o[0]].apply(null, A); inn(true); g.put(SCRATCH, r === undefined ? '' : r); }
    };
    /* ためたペンの命令を、順番どおりに実行する */
    function flush() { g.view(); var n = g.I[CMD >> 2]; if (!n) return; g.I[CMD >> 2] = 0; if (LOG) { var a = performance.now(); penBatch(target, g.F, 512, 512 + n * 3); stat.fl = (stat.fl || 0) + performance.now() - a; stat.fn = (stat.fn || 0) + 1; } else penBatch(target, g.F, 512, 512 + n * 3); }
    var ps = [], pt = stat.prof || (stat.prof = {}), pl = 0; e.prof = function (k) { var t = performance.now(), n = order[(ps.length ? ps[ps.length - 1] : base) - base], q = pt[n] || (pt[n] = [0, 0]); if (pl) q[0] += t - pl; if (k >= 0) { ps.push(k); n = order[k - base]; (pt[n] || (pt[n] = [0, 0]))[1]++; } else ps.pop(); pl = performance.now(); if (!ps.length && k < 0) pl = t; };
    F1.concat(F2, F0).forEach(function (n) { e[n] = /^Math\./.test(n) ? Math[n.slice(5)] : C[n]; });
    LW.forEach(function (l) { l.watch(); });
    var inst = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(bin)), { e: e }), run = inst.exports.run; stat.built++;
    log('作成', facs[root].__wm.name, order.length + '個', bin.length + 'B', 'JSを呼ぶ:', outs.map(function (o) { return o[0]; }).join(' '));
    var na = facs[root].__wm.args;
    var R = function () { if (mgr !== g) return DEAD; var t0 = LOG && performance.now(); if (!inn()) return SKIP; for (var i = 0; i < na; i++) g.put(SCRATCH + i * 8, i < arguments.length ? arguments[i] : ''); var t1 = LOG && performance.now(); pl = t1; run(); flush(); var t2 = LOG && performance.now(); outt(); if (LOG) { var T = stat.time || (stat.time = [0, 0, 0, 0]); T[0]++; T[1] += t1 - t0; T[2] += t2 - t1; T[3] += performance.now() - t2; } return g.get(SCRATCH); };
    R.off = function () { if (mgr === g) LW.forEach(function (l) { if (l.stale) l.pull(); l.unwatch(); }); }; return R;
  }
  /* ためたペンの命令(1=色 2=動く)を実行する。画面の端に当たらず、色が覚えてあるものは、線のデータを直接書く。それ以外はいつもの関数で動かす */
  function penBatch(t, F, i, e) {
    var rt = t.runtime, pen = rt.ext_pen, R = t.renderer, st = pen._getPenState(t), D = R && R._allDrawables[t.drawableID], id = pen._getPenLayerID(), sk = R && id >= 0 && R._allSkins[id], P = R && Object.getPrototypeOf(R), at = st.penAttributes;
    var fast = !!(D && D._fb !== undefined && sk && sk.instancedRendering && sk.attribute_data && !t.visible && !t.dragging && !t.isStage && !Object.prototype.hasOwnProperty.call(R, 'penLine') && P.penLine && (!t.onTargetMoved || t.onTargetMoved === pen._onTargetMoved));
    function slow(j) { if (F[j] === 1) pen._setPenColorToColor(F[j + 1], t); else { var k = F[j], a = F[j + 1]; t.setXY(k === 4 || k === 6 ? t.x : k === 5 ? t.x + a : a, k === 2 ? F[j + 2] : k === 4 ? a : k === 6 ? t.y + a : t.y); } }
    if (!fast) { for (; i < e; i += 3) slow(i); return; }
    var c4 = at.color4f, Q = sk.renderQuality, dia = at.diameter || 1, w = dia * Q;
    /* 変わる値は z に置き、速い部分(hot)の中では普通の変数にする */
    var z = { x: t.x, y: t.y, q: false, c: 0, moved: false, on: false, down: !!t.onTargetMoved, o: dia <= 1 || dia === 3 ? 0.5 : 0, Q: Q, wa: w < 1 ? w : 1, ww: w < 1 ? 1 : w, x0: 0, x1: 0, y0: 0, y1: 0, r: 0, g: 0, b: 0, a: 0 };
    for (;;) {
      var b = D._fb; if (b && b[4] === R._xRight && b[5] === R._yTop) { z.x0 = b[0]; z.x1 = b[1]; z.y0 = b[2]; z.y1 = b[3]; } else { z.x0 = z.y0 = Infinity; z.x1 = z.y1 = -Infinity; }
      z.x = t.x; z.y = t.y; z.a = c4[3] * z.wa; z.r = c4[0] * z.a; z.g = c4[1] * z.a; z.b = c4[2] * z.a;
      i = hot(z, F, i, e, sk, R, pen, t, c4);
      /* ここまでの結果を、スプライトとペンに戻す */
      if (z.q) { z.q = false; pen._setPenColorToColor(z.c, t); }
      if (z.moved) { z.moved = false; var x = t.x = z.x, y = t.y = z.y, p = D._position; if (p[0] !== x || p[1] !== y) { if (D._highQuality) { p[0] = x; p[1] = y; } else { p[0] = Math.round(x); p[1] = Math.round(y); } R.dirty = true; D._sb = null; D._aabbV = null; D._transformDirty = true; D._inverseTransformDirty = true; D._transformedHullDirty = true; } if (t.isOriginal) rt._refreshTargets = true; }
      if (z.on) { z.on = false; R.dirty = true; sk._silhouetteDirty = true; rt.requestRedraw(); }
      if (i >= e) return; slow(i); i += 3; if (i >= e) return;
    }
  }
  /* 色の番号 → 線に書く色。覚えていない色は、いつもの関数で変換して覚える */
  var CK = null, CV = null;
  function color(ci, h, pen, t, c4) { pen._setPenColorToColor(ci, t); CK[h] = ci; h *= 4; CV[h] = c4[0]; CV[h + 1] = c4[1]; CV[h + 2] = c4[2]; CV[h + 3] = c4[3]; }
  function hot(z, F, i, e, sk, R, pen, t, c4) {
    if (!CK) { CK = new Int32Array(65536).fill(-1); CV = new Float64Array(262144); } var K = CK, V = CV, lc = 0;
    var x = z.x, y = z.y, q = false, moved = false, on = false, down = z.down, o = z.o, Q = z.Q, wa = z.wa, ww = z.ww, x0 = z.x0, x1 = z.x1, y0 = z.y0, y1 = z.y1, r = z.r, g = z.g, b = z.b, a = z.a, d = sk.attribute_data, max = d.length, ix = 0;
    for (; i < e; i += 3) {
      if (F[i] === 1) {
        var c = F[i + 1], ci = c | 0, h = (ci ^ ci >>> 16) & 65535;
        if (ci !== c || ci === -1) break; if (K[h] !== ci) color(ci, h, pen, t, c4);
        q = true; lc = ci; h *= 4; a = V[h + 3] * wa; r = V[h] * a; g = V[h + 1] * a; b = V[h + 2] * a;
      } else {
        var k = F[i], X = F[i + 1], Y = y; if (k === 2) Y = F[i + 2]; else if (k !== 3) { if (k === 5) X = x + X; else { Y = k === 4 ? X : y + X; X = x; } } if (!(X > x0 && X < x1 && Y > y0 && Y < y1)) break;
        if (down) {
          if (!on) { on = true; if (R._regionId !== sk._lineOnBufferDrawRegionId) R.enterDrawRegion(sk._lineOnBufferDrawRegionId); ix = sk.attribute_index; }
          if (ix + 10 > max) { sk.attribute_index = ix; sk._flushLines(); ix = sk.attribute_index; }
          var ax = (x + o) * Q, ay = (y + o) * Q, l = (X + o) * Q - ax, m = (Y + o) * Q - ay;
          d[ix] = r; d[ix + 1] = g; d[ix + 2] = b; d[ix + 3] = a; d[ix + 4] = ww; d[ix + 5] = Math.sqrt(l * l + m * m); d[ix + 6] = ax; d[ix + 7] = -ay; d[ix + 8] = l; d[ix + 9] = -m; ix += 10;
        }
        x = X; y = Y; moved = true;
      }
    }
    if (on) sk.attribute_index = ix; z.x = x; z.y = y; if (q) { z.q = true; z.c = lc; } z.moved = moved; z.on = on; return i;
  }
  var DEAD = {}, SKIP = {};

  /* ---- 入口: 時間を測って、速いほうを使う ---- */
  var busy = false;
  function wrap(c, js, facs, target, procs) {
    var st = 0, sum = 0, cnt = 0, wasm = null, all = 0, n = 0, jt = 0, skip = 0, now = function () { return performance.now(); }, meta = facs[c].__wm;
    function done(use, why) { if (KEEP && wasm && /js/.test(why)) use = true; st = use ? 3 : 4; var s = meta.name + (use ? '' : ' → JS') + ' ' + (why || ''); stat.use.push(s); log(s); if (!use) procs[c] = js; }
    function make() { try { wasm = build(c, facs, target, procs); return true; } catch (e) { if (!(e instanceof No)) log('error', e); done(false, e.message); return false; } }
    var W = function () {
      if (st === 3) { var r = wasm.apply(null, arguments); if (r === SKIP) { if (++skip > 300) done(false, '文字の変数'); return js.apply(null, arguments); } if (r !== DEAD) return r; done(false, '終了'); return js.apply(null, arguments); }
      if (busy || window.__twcThread || st === 4) return js.apply(null, arguments);
      busy = true;
      try {
        if (FORCE) { if (!make()) return js.apply(null, arguments); st = 3; busy = false; return W.apply(null, arguments); }
        var t, v;
        if (st === 0) { // はじめはJSで動かして、時間を覚える(最初の80回は数えない)
          t = now(); v = js.apply(null, arguments); t = now() - t; all += t; if (++cnt > 80 || all > 1500) { sum += t; n++; }
          if (n >= 60 && all > 30 || n >= 8 && all > 2500) { jt = sum / n; if (jt < 0.12) done(false, '軽い'); else if (make()) { st = 1; sum = cnt = 0; } } return v;
        }
        /* 1: 慣らし(ブラウザが最適化するまで) 2: 測る */
        t = now(); v = wasm.apply(null, arguments); t = now() - t; if (v === DEAD || v === SKIP) { if (v === DEAD || ++skip > 60) { wasm.off(); done(false, v === DEAD ? '終了' : '文字の変数'); } return js.apply(null, arguments); }
        sum += t; if (++cnt >= (st === 1 ? 60 : 40) || sum > 800 && cnt >= 8) { if (st === 1) st = 2; else { var use = sum / cnt < jt * 0.93; if (!use && !KEEP) wasm.off(); done(use, 'wasm ' + (sum / cnt).toFixed(2) + 'ms / js ' + jt.toFixed(2) + 'ms'); } sum = cnt = 0; }
        return v;
      } catch (e) { if (!(e instanceof No)) throw e; wasm = null; done(false, e.message); return js.apply(null, arguments); } finally { busy = false; }
    };
    W.__js = js; return W;
  }
  /* スクリプトを組み立てたあと、手が空いたときに入口を探す */
  var queue = [], idle = !FORCE ? function (f) { setTimeout(f, 40); } : function (f) { setTimeout(f, 0); };
  function work(dl) {
    var j = queue[0]; if (!j) return; var t = performance.now();
    while (j.todo.length) { check(j.facs[j.todo.pop()].__wm); if (performance.now() - t > 5) { idle(work); return; } }
    queue.shift(); var F = j.facs, called = {}, heavy = {}; (j.start ? j.start.match(/procedures\["(?:[^"\\]|\\.)*"\]/g) || [] : []).forEach(function (s) { called[JSON.parse(s.slice(11, -1))] = 1; });
    for (var c in F) if (F[c].__wm && !F[c].__wm.ok) (F[c].__wm.src.match(/procedures\["(?:[^"\\]|\\.)*"\]/g) || []).forEach(function (s) { called[JSON.parse(s.slice(11, -1))] = 1; });
    function hv(c, seen) { if (seen[c]) return false; seen[c] = 1; var m = F[c] && F[c].__wm; if (!m || !m.ok) return false; if (m.loop) return true; for (var d in m.calls) if (hv(d, seen)) return true; return false; }
    for (c in called) if (F[c] && F[c].__wm && F[c].__wm.ok && hv(c, {}) && j.procs[c] && !j.procs[c].__js) j.procs[c] = wrap(c, j.procs[c], F, j.target, j.procs);
    if (queue.length) idle(work);
  }
  window.__twWasm = {
    enter: function (procs, r, target) {
      var F = r.procedures, todo = [], start = r.startingFunction.__wm; for (var c in F) if (F[c].__wm) todo.push(c); if (!todo.length) return;
      if (FORCE) { queue.push({ facs: F, todo: todo, procs: procs, target: target, start: start && start.src }); var q = queue; while (q.length) work(); return; }
      queue.push({ facs: F, todo: todo, procs: procs, target: target, start: start && start.src }); if (queue.length === 1) idle(work);
    }
  };
})();
