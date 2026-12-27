/* 「重い所を色で表示」と「止めて調べる」。
   どちらも、TurboWarp の sampler(いま動いているブロックを pc[0] に書く仕組み)を使う。オンの間だけ、目印入りでコンパイルし直す。オフの時の速さは変わらない */
(function () {
  'use strict';
  var JA = !/^en/i.test(new URLSearchParams(location.search).get('lang') || document.documentElement.lang || 'ja');
  function T(ja, en) { return JA ? ja : en; }
  function vm() { return window.__scaf && window.__scaf.vm; }
  function ws() { return window.__inspWS; }
  function U() { return window.__bfParts; }
  function el(t, c, x) { var e = document.createElement(t); if (t === 'button') e.type = 'button'; if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  var SVG = 'http://www.w3.org/2000/svg';
  function svg(t, a, x) { var e = document.createElementNS(SVG, t); for (var k in a) e.setAttribute(k, a[k]); if (x != null) e.textContent = x; return e; }
  var now = function () { return performance.now(); };

  var css = el('style');
  css.textContent =
    '#bfDbgBar{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;width:min(620px,calc(100vw - 20px));box-sizing:border-box;padding:10px 12px;border:1px solid var(--line2,#c9d6ce);border-radius:14px;background:var(--surface,#fff);color:var(--ink,#16241d);box-shadow:0 10px 34px rgba(10,40,25,.28);font:500 13px/1.5 system-ui,sans-serif}' +
    '#bfDbgBar .top{display:flex;align-items:center;gap:8px}#bfDbgBar .top b{flex:1;min-width:0;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#bfDbgBar .btn{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}' +
    '#bfDbgBar button{min-height:40px;padding:0 12px;border:1px solid var(--line,#dbe5df);border-radius:10px;background:var(--surface,#fff);color:var(--ink2,#2f4439);font:600 13px system-ui,sans-serif;cursor:pointer}#bfDbgBar button.go{background:var(--brand,#17955a);border-color:var(--brand,#17955a);color:#fff}#bfDbgBar button:disabled{opacity:.42;cursor:default}' +
    '#bfDbgBar .vars{max-height:min(30vh,260px);overflow:auto;margin-top:8px;border-top:1px solid var(--line,#dbe5df);overscroll-behavior:contain}#bfDbgBar .vars div{display:flex;gap:10px;padding:4px 2px;border-bottom:1px solid var(--line,#dbe5df)}#bfDbgBar .vars span{flex:0 1 42%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mute,#5d7267)}#bfDbgBar .vars code{flex:1;min-width:0;font:600 13px ui-monospace,Menlo,monospace;overflow-wrap:anywhere;max-height:3em;overflow:hidden}#bfDbgBar .vars h4{margin:8px 2px 2px;font:700 12px system-ui,sans-serif}#bfDbgBar small{color:var(--mute,#5d7267)}' +
    '.bf-heatt{font:700 17px system-ui,sans-serif;fill:#a01212;stroke:#fff;stroke-width:4px;paint-order:stroke;pointer-events:none}.bf-bp{pointer-events:none}' +
    '.bf-stop>.blocklyPath{stroke:#ffd400!important;stroke-width:5px!important}';
  document.head.appendChild(css);

  var mode = '', bar = null, tick = 0;

  /* sampler を、SharedArrayBuffer なしで使う */
  function engine(pc) {
    var s = vm().runtime.sampler; s.pc = pc || new Int32Array(1); s.enableBasic = s.enableCommands = !!pc; vm().runtime.resetAllCaches();
  }
  function mkBar() { if (bar) bar.remove(); bar = el('div'); bar.id = 'bfDbgBar'; bar.setAttribute('role', 'region'); document.body.appendChild(bar); return bar; }
  function btn(p, label, fn, cls) { var b = el('button', cls || '', label); b.onclick = fn; p.appendChild(b); return b; }
  function flag() { var b = document.getElementById('runButton') || document.getElementById('greenFlag'); if (window.__scaf) { if (vm().isPaused && vm().isPaused()) toggle(); if (b && !b.disabled) b.click(); else window.__scaf.greenFlag(); } }
  function toggle() { var b = document.getElementById('pauseToggle'); if (b && !b.disabled) b.click(); else if (vm().setPaused) vm().setPaused(!vm().isPaused()); }
  function off() {
    if (!mode) return; mode = ''; clearInterval(tick); clean(); D.on = false; D.s = null; D.at = null;
    if (vm()) { engine(null); if (vm().isPaused && vm().isPaused()) toggle(); } if (bar) { bar.remove(); bar = null; }
  }
  function each(fn) { var w = ws(); if (w) try { w.getAllBlocks().forEach(fn); } catch (_) {} }
  function clean() { each(unheat); document.querySelectorAll('.bf-bp').forEach(function (e) { e.remove(); }); document.querySelectorAll('.bf-stop').forEach(function (e) { e.classList.remove('bf-stop'); }); }

  /* ---------- 重い所を色で表示 ---------- */
  /* ブロックが切りかわる時の時計の差を足す。全部測ると時計を見る時間が増えるので、よく動くブロックは時々だけ測って、回数をかける */
  var H = null;
  function heatNew() {
    var n = 4096, cnt = new Float64Array(n), sum = new Float64Array(n), num = new Float64Array(n), cur = -2, on = false, t0 = 0, rnd = 12345, ov = 0, cal = true, i, k;
    var h = { frames: 0, start: now(), pc: {} };
    Object.defineProperty(h.pc, '0', { set: function (v) {
      if (on) { sum[cur] += now() - t0 - ov; num[cur]++; on = false; }
      cur = v; if (v < 0) { if (v === -3) h.frames++; return; }
      if (v >= n) { n = Math.max(n * 2, v + 1); [cnt, sum, num] = [cnt, sum, num].map(function (x) { var y = new Float64Array(n); y.set(x); return y; }); }
      if (++cnt[v] < 64 || cal || ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) >> 16) % 8 === 0) { on = true; t0 = now(); }
    }, get: function () { return cur; } });
    /* 何もしないブロックを同じ道で測って、計測そのものにかかる時間を引く */
    for (k = 0; k < 3; k++) { cnt.fill(0); sum.fill(0); num.fill(0); for (i = 0; i < 20000; i++) h.pc[0] = i & 1; h.pc[0] = -2; if (k) ov += (sum[0] + sum[1]) / (num[0] + num[1]); }
    cal = false; cnt.fill(0); sum.fill(0); num.fill(0);
    h.read = function () {
      var L = vm().runtime.sampler.locations, o = [], tot = 0; for (var k = 0; k < L.length; k++) if (num[k]) { var ms = Math.max(0, sum[k] / num[k] * cnt[k]); tot += ms; o.push({ k: k, t: L[k].spriteId, b: L[k].blockId, ms: ms }); }
      o.sort(function (x, y) { return y.ms - x.ms; }); o.forEach(function (x) { x.p = tot ? x.ms / tot : 0; }); return { list: o, total: tot, frames: h.frames };
    };
    return h;
  }
  function heatOn() {
    if (!vm()) return; off(); mode = 'heat'; H = heatNew(); engine(H.pc); mkBar();
    var top = el('div', 'top'), t = el('b'), b = el('div', 'btn'), note = el('small'); top.appendChild(t); bar.appendChild(top); bar.appendChild(note); bar.appendChild(b);
    btn(b, T('旗を押して測る', 'Run and measure'), function () { H = heatNew(); engine(H.pc); flag(); }, 'go'); var ls = btn(b, T('重い順に見る', 'Slowest blocks'), heatList); btn(b, T('やめる', 'Close'), off);
    var draw = function () {
      var r = H.read(); ls.disabled = !r.list.length;
      t.textContent = r.list.length ? T('計算 ', 'Scripts ') + (r.total / Math.max(1, r.frames)).toFixed(2) + T(' ミリ秒 / コマ', ' ms / frame') : T('重い所を色で表示', 'Show slow blocks');
      note.textContent = r.list.length ? T('赤いほど時間がかかっています。画面を描く時間と、GPUの中の時間は入りません', 'Redder is slower. Drawing and GPU time are not included') : T('旗を押すと測り始めます', 'Press the flag to start');
      paint(r);
    };
    draw(); tick = setInterval(draw, 700);
  }
  function unheat(b) { if (!b.__bfHeat) return; b.__bfHeat.remove(); b.__bfHeat = null; if (b.svgPath_) b.svgPath_.style.fill = ''; }
  function heatColor(q) { var A = [226, 150, 20], B = [205, 20, 20]; return 'rgb(' + A.map(function (x, i) { return Math.round(x + (B[i] - x) * q); }).join(',') + ')'; }
  function paint(r) {
    var w = ws(), v = vm(), id = v.editingTarget && v.editingTarget.id, m = {}, max = r.list.length ? r.list[0].p : 0; if (!w || window.__twLoadingWS) return;
    r.list.forEach(function (x) { if (x.t === id && x.p >= .005) m[x.b] = x; });
    each(function (b) {
      var x = m[b.id]; if (!x) return unheat(b); if (!b.svgPath_) return;
      if (!b.__bfHeat || !b.__bfHeat.parentNode) { b.__bfHeat = svg('text', { 'class': 'bf-heatt', y: 27 }); b.getSvgRoot().appendChild(b.__bfHeat); }
      b.svgPath_.style.fill = heatColor(Math.sqrt(x.p / max)); b.__bfHeat.setAttribute('x', (b.width || 60) + 10); b.__bfHeat.textContent = (x.p * 100).toFixed(x.p < .1 ? 1 : 0) + '%';
    });
  }
  function heatList() {
    var r = H.read(), body = U().openPanel(T('重いブロック', 'Slowest blocks')), f = Math.max(1, r.frames);
    r.list.filter(function (x) { return x.p >= .0005; }).slice(0, 40).forEach(function (x) { var t = vm().runtime.getTargetById(x.t); if (!t || !t.blocks.getBlock(x.b)) return;
      var q = U().row(body, label(t, x.b), U().tname(t) + ' ・ ' + where(t, x.b) + ' ・ ' + (x.ms / f).toFixed(3) + T(' ミリ秒/コマ', ' ms/frame'), heatColor(Math.sqrt(x.p / r.list[0].p))); q.appendChild(el('b', '', (x.p * 100).toFixed(1) + '%')); q.classList.add('go'); q.onclick = function () { U().closePanel(); U().goBlock(x.t, x.b); }; });
  }

  /* ---------- ブロックの名前 ---------- */
  var names = {}, hidden = null;
  function label(t, id) {
    var b = t.blocks.getBlock(id), w = ws(), x; if (!b) return '?';
    if (b.opcode === 'procedures_call' && b.mutation) return b.mutation.proccode.replace(/%[snb]/g, '( )');
    if (w && (x = w.getBlockById(id))) return text(x);
    if (names[b.opcode]) return names[b.opcode];
    try { var B = window.Blockly; hidden = hidden || new B.Workspace(); B.Events.disable(); try { x = hidden.newBlock(b.opcode); names[b.opcode] = text(x).replace(/\?/g, '( )'); x.dispose(); } finally { B.Events.enable(); } } catch (_) {}
    return names[b.opcode] || b.opcode;
  }
  function text(b) { var o = []; for (var i = 0; i < b.inputList.length; i++) { var p = b.inputList[i], c = p.connection && p.connection.targetBlock(); if (p.type === 3) break; p.fieldRow.forEach(function (f) { var s = f.getText && f.getText(); if (s && !/Image/.test(f.constructor && f.constructor.name || '') && f.src_ === undefined) o.push(s); }); if (p.type === 1) o.push(c ? c.toString(30) : '( )'); } return o.join(' ').slice(0, 70) || b.toString(60); }
  function topOf(t, id) { var b = t.blocks.getBlock(id); while (b && b.parent) b = t.blocks.getBlock(b.parent); return b; }
  function where(t, id) { var b = topOf(t, id); if (!b) return ''; if (b.opcode !== 'procedures_definition') return label(t, b.id); var c = b.inputs.custom_block, p = c && t.blocks.getBlock(c.block); return T('定義 ', 'define ') + (p && p.mutation ? p.mutation.proccode.replace(/%[snb]/g, '( )') : ''); }

  /* ---------- 止めて調べる ---------- */
  var bps = new Set(), fl = [], gpu = {};   // bps: 'スプライト/ブロック'
  var D = window.__bfDbg = {
    on: false, s: null, at: null,
    /* 各ブロックの直前に呼ばれる。true を返すと、そのスクリプトはここで止まって待つ */
    h: function (loc, th) {
      if (th.updateMonitor) return false; th.__bfLoc = loc; var s = this.s, f = fl[loc];
      if (f === undefined) { var L = vm().runtime.sampler.locations[loc]; f = fl[loc] = bps.has(L.spriteId + '/' + L.blockId); }
      if (!f && !(s && s.th === th && (s.d < 0 || depth(th) <= s.d))) return false;
      if (vm().isPaused()) return false;
      this.s = null; this.at = { loc: loc, th: th }; toggle(); setTimeout(showStop, 0); return true;
    },
    e: function (th, code, args) { (th.__bfSt = th.__bfSt || []).push({ code: code, args: args, from: th.__bfLoc }); },
    l: function (th) { var x = th.__bfSt && th.__bfSt.pop(); if (x) th.__bfLoc = x.from; },
    /* GPUの繰り返しは中で止まれないので、中に印がある時だけ、ふつうに動かす */
    g: function (id, th) {
      var o = th.target.sprite.clones[0], k = o.id + '/' + id; if (gpu[k] !== undefined) return gpu[k];
      return gpu[k] = Array.from(bps).some(function (x) { var i = x.indexOf('/'); if (x.slice(0, i) !== o.id) return false; for (var b = o.blocks.getBlock(x.slice(i + 1)); b; b = o.blocks.getBlock(b.parent)) if (b.parent && b.id !== id && o.blocks.getBlock(b.parent).id === id && o.blocks.getBlock(id).next !== b.id) return true; return false; });
    }
  };
  function depth(th) { return th.__bfSt ? th.__bfSt.length : 0; }
  function bpChanged() { fl = []; gpu = {}; marks(); if (mode === 'debug' && !D.at) drawDebug(); }
  function debugOn() {
    if (!vm()) return; if (mode === 'debug') return; off(); if (!vm().setPaused) return U().toast(T('この作品では、止める機能を使えません', 'Pausing is not available'));
    mode = 'debug'; D.on = true; engine(new Int32Array(1)); fl = []; gpu = {}; mkBar(); drawDebug(); marks(); tick = setInterval(watch, 400);
  }
  function setBp(tid, bid) { var k = tid + '/' + bid; if (bps.has(k)) bps.delete(k); else bps.add(k); if (mode !== 'debug') debugOn(); bpChanged(); }
  function marks() {
    var w = ws(), v = vm(), id = v && v.editingTarget && v.editingTarget.id; if (!w || window.__twLoadingWS) return;
    each(function (b) { var on = mode === 'debug' && bps.has(id + '/' + b.id), m = b.__bfBp; if (on && !(m && m.parentNode)) { m = b.__bfBp = svg('circle', { 'class': 'bf-bp', cx: -2, cy: 22, r: 9, fill: '#e02020', stroke: '#fff', 'stroke-width': 3 }); b.getSvgRoot().appendChild(m); } else if (!on && m) { m.remove(); b.__bfBp = null; }
      b.getSvgRoot().classList.toggle('bf-stop', !!(mode === 'debug' && D.at && D.at.b === b.id && D.at.t === id)); });
  }
  function watch() {
    marks();
    if (D.at && !vm().isPaused()) { D.at = null; D.s = null; drawDebug(); marks(); }          // 上の再生ボタンや旗で動き出した
    if (D.s && (D.s.th.status === 4 || vm().runtime.threads.indexOf(D.s.th) < 0) && !vm().isPaused()) { D.s = null; drawDebug(T('このスクリプトは、最後まで動きました', 'This script has finished')); }
  }
  function go(s) { D.at = null; D.s = s; drawDebug(); marks(); if (vm().isPaused()) toggle(); }
  function showStop() {
    var a = D.at; if (!a || mode !== 'debug') return; var L = vm().runtime.sampler.locations[a.loc]; a.t = L.spriteId; a.b = L.blockId; drawDebug(); U().goBlock(a.t, a.b); setTimeout(marks, 350);
  }
  function show(v) { if (Array.isArray(v)) return T('リスト ', 'list ') + v.length + T('個: ', ': ') + v.slice(0, 20).map(one).join(', ') + (v.length > 20 ? ' …' : ''); return one(v); }
  function one(v) { return typeof v === 'object' && v ? '{…}' : String(v).slice(0, 200); }
  var all = false;
  function drawDebug(msg) {
    if (!bar) return; bar.textContent = ''; var a = D.at, top = el('div', 'top'), b = el('div', 'btn'), t = a && a.b && vm().runtime.getTargetById(a.t);
    top.appendChild(el('b', '', t ? T('停止中: ', 'Stopped: ') + label(t, a.b) : msg || (bps.size ? T('印 ' + bps.size + 'か所。旗を押すと、そこで止まります', bps.size + ' marks. Press the flag to run') : T('ブロックのメニューの「ここで止める」で印を付けます', 'Pick "Stop here" from a block\'s menu')))); bar.appendChild(top);
    if (t) bar.appendChild(el('small', '', U().tname(t) + (a.th.target.isOriginal ? '' : T('のクローン', ' clone')) + ' ・ ' + where(t, a.b)));
    if (t) {
      btn(b, T('1つ進む', 'Step'), function () { go({ th: a.th, d: -1 }); }, 'go');
      btn(b, T('定義に入らず進む', 'Step over'), function () { go({ th: a.th, d: depth(a.th) }); });
      if (depth(a.th)) btn(b, T('定義を出る', 'Step out'), function () { go({ th: a.th, d: depth(a.th) - 1 }); });
      btn(b, T('続ける', 'Continue'), function () { go(null); });
    } else { btn(b, T('旗を押す', 'Run'), function () { D.at = D.s = null; flag(); }, 'go'); if (bps.size) btn(b, T('印を全部消す', 'Clear marks'), function () { bps.clear(); bpChanged(); }); }
    btn(b, T('やめる', 'Close'), off); bar.appendChild(b); if (t) bar.appendChild(vars(a, t));
  }
  function vars(a, t) {
    var box = el('div', 'vars'), tg = a.th.target, st = vm().runtime.getTargetForStage(), used = {}, add = function (n, v) { var r = el('div'), s = el('span', '', n); s.title = n; r.appendChild(s); r.appendChild(el('code', '', show(v))); box.appendChild(r); }, head = function (x) { box.appendChild(el('h4', '', x)); };
    var fr = a.th.__bfSt && a.th.__bfSt[a.th.__bfSt.length - 1];
    if (fr && fr.args.length) { head(T('引数', 'Arguments')); var pn = (t.blocks.getProcedureParamNamesIdsAndDefaults(fr.code) || [[]])[0]; fr.args.forEach(function (v, i) { add(pn[i] || '#' + (i + 1), v); }); }
    var top = topOf(t, a.b); (function walk(id) { for (var x = t.blocks.getBlock(id); x; x = t.blocks.getBlock(x.next)) { for (var k in x.fields) if (x.fields[k].id) used[x.fields[k].id] = 1; for (var j in x.inputs) { walk(x.inputs[j].block); } } })(top && top.id);
    var list = []; [tg, st].forEach(function (o, i) { if (i && o === tg) return; Object.keys(o.variables).forEach(function (id) { var v = o.variables[id]; if (v.type !== 'broadcast_msg' && (all || used[id])) list.push(v); }); });
    head(all ? T('すべての変数・リスト', 'All variables') : T('このスクリプトで使う変数・リスト', 'Variables used here')); list.slice(0, 200).forEach(function (v) { add(v.name, v.value); }); if (!list.length) box.appendChild(el('small', '', T('ありません', 'None')));
    var m = el('button', '', all ? T('使うものだけ見る', 'Only used') : T('すべて見る', 'Show all')); m.style.marginTop = '8px'; m.onclick = function () { all = !all; drawDebug(); }; box.appendChild(m); return box;
  }

  /* ---------- ブロックのメニュー ---------- */
  function hook() {
    var B = window.Blockly; if (!B || !B.BlockSvg || !B.ContextMenu || B.ContextMenu.__bfDbg) return; B.ContextMenu.__bfDbg = 1; var cur = null, show0 = B.ContextMenu.show, menu0 = B.BlockSvg.prototype.showContextMenu_;
    B.BlockSvg.prototype.showContextMenu_ = function () { cur = this; try { return menu0.apply(this, arguments); } finally { cur = null; } };
    B.ContextMenu.show = function (e, opts, rtl) {
      var b = cur, v = vm(), id = v && v.editingTarget && v.editingTarget.id; while (b && b.outputConnection) b = b.getParent(); if (b && !b.previousConnection) b = b.getNextBlock && b.getNextBlock();
      if (b && b.workspace === ws() && !b.isInFlyout && id && opts && opts.length) { var has = mode === 'debug' && bps.has(id + '/' + b.id); opts = opts.concat([{ text: has ? T('「ここで止める」をやめる', 'Remove stop') : T('ここで止める', 'Stop here'), enabled: true, callback: function () { if (mode !== 'debug') { debugOn(); if (!bps.has(id + '/' + b.id)) setBp(id, b.id); else bpChanged(); } else setBp(id, b.id); } }]); }
      return show0.call(this, e, opts, rtl);
    };
  }
  setInterval(hook, 1000); hook();
  window.__bfDebug = { menu: function () { return [[T('重い所を色で表示', 'Show slow blocks'), heatOn], [T('止めて調べる', 'Stop and inspect'), debugOn]]; }, heat: heatOn, debug: debugOn, off: off, mark: setBp, _read: function () { return H && H.read(); }, _d: D };
})();
