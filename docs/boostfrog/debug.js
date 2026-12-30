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
    '#bfDbgBar{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;width:min(480px,calc(100vw - 20px));box-sizing:border-box;border:1px solid var(--line2,#b4d1c2);border-radius:16px;background:var(--surface,#fff);color:var(--ink,#1f3329);box-shadow:0 10px 34px rgba(10,40,25,.24);font:500 13px/1.5 system-ui,sans-serif;overflow:hidden}' +
    '#bfDbgBar .top{display:flex;align-items:center;gap:10px;padding:10px 8px 8px 12px}#bfDbgBar .ic{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:var(--tint,#e3f5eb);color:var(--brand,#17955a)}#bfDbgBar .top.hot .ic{background:#d92525;color:#fff}#bfDbgBar .top div{flex:1;min-width:0}#bfDbgBar .top b{display:block;font:650 15px/1.4 system-ui,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#bfDbgBar small{display:block;color:var(--mute,#687b71);font-size:12px;line-height:1.45}' +
    '#bfDbgBar button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:42px;padding:0 13px;border:0;border-radius:11px;background:var(--fill,#e8f0ec);color:var(--ink,#1f3329);font:650 13px system-ui,sans-serif;cursor:pointer;white-space:nowrap}#bfDbgBar button:hover{background:var(--tint2,#c9ead8)}#bfDbgBar button:focus-visible{outline:2px solid var(--brand,#17955a);outline-offset:2px}#bfDbgBar button.go{background:var(--brand,#17955a);color:#fff}#bfDbgBar button.go:hover{background:var(--brand2,#117a49)}#bfDbgBar button:disabled{opacity:.42;cursor:default}#bfDbgBar button.x{flex:none;align-self:flex-start;width:42px;padding:0;background:transparent;color:var(--mute,#687b71)}' +
    '#bfDbgBar .btn{display:flex;gap:6px;padding:0 12px 12px}#bfDbgBar .btn button{flex:1 1 0;min-width:0;padding:0 6px}#bfDbgBar .btn.step button{flex-direction:column;gap:2px;min-height:54px;font-size:12px}' +
    '#bfDbgBar .leg{display:flex;align-items:center;gap:8px;padding:0 12px 10px;color:var(--mute,#687b71);font-size:12px}#bfDbgBar .leg i{flex:1;height:8px;border-radius:4px;background:linear-gradient(90deg,rgb(226,150,20),rgb(205,20,20))}' +
    '#bfDbgBar .vh{display:flex;align-items:center;gap:8px;border-top:1px solid var(--line,#d9e5de);padding:2px 6px 2px 4px}#bfDbgBar .vh button{min-height:40px;background:transparent;padding:0 8px}#bfDbgBar .vh .t{flex:1;min-width:0;justify-content:flex-start}#bfDbgBar .vh .t span{overflow:hidden;text-overflow:ellipsis}#bfDbgBar .vh .t svg{flex:none;transition:transform .15s}#bfDbgBar .vh .t[aria-expanded=true] svg{transform:rotate(180deg)}#bfDbgBar .vh .all{color:var(--brand-ink,#11794a)}' +
    '#bfDbgBar .vars{max-height:min(30vh,240px);overflow:auto;padding:0 12px 10px;overscroll-behavior:contain}#bfDbgBar .vars .v{display:flex;align-items:baseline;gap:10px;width:100%;height:auto;min-height:36px;padding:7px 0;border-radius:0;background:transparent;border-bottom:1px solid var(--line,#d9e5de);text-align:left;white-space:normal}#bfDbgBar .vars .v>span{flex:0 0 38%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500;color:var(--ink2,#465950)}#bfDbgBar .vars code{flex:1;min-width:0;font:650 13px/1.5 ui-monospace,Menlo,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#bfDbgBar .vars em{font:600 12px system-ui,sans-serif;color:var(--mute,#687b71);margin-right:7px}#bfDbgBar .vars .new code{color:#c2410c}' +
    '#bfDbgBar .vars .v.open{display:block;gap:3px;align-items:stretch}#bfDbgBar .vars .v.open>span{display:block;white-space:normal;overflow-wrap:anywhere}#bfDbgBar .vars .v.open code{display:block;max-height:150px;overflow:auto;white-space:normal;overflow-wrap:anywhere}#bfDbgBar .vars p{margin:8px 0;color:var(--mute,#687b71)}' +
    '@media (max-width:700px){#bfDbgBar .top{padding:8px 4px 6px 10px}#bfDbgBar .top small{overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}#bfDbgBar .top.hot small{-webkit-line-clamp:1}#bfDbgBar .btn{padding:0 10px 9px}#bfDbgBar .btn.step button{min-height:48px;font-size:11.5px;gap:0}#bfDbgBar .vars{max-height:min(34vh,260px)}}' +
    'html.bf-pick .blocklyWorkspace .blocklyDraggable,html.bf-pick .blocklyWorkspace .blocklyDraggable *{cursor:pointer!important}html.bf-pick .blocklyBlockCanvas .blocklyDraggable:hover>.blocklyPath{stroke:#e02020;stroke-width:3px}' +
    '.bf-heatt{font:700 17px system-ui,sans-serif;fill:#a01212;stroke:#fff;stroke-width:4px;paint-order:stroke;pointer-events:none}.bf-bp{pointer-events:none}' +
    '.bf-stop>.blocklyPath{stroke:#ffd400!important;stroke-width:5px!important}';
  document.head.appendChild(css);

  var mode = '', bar = null, tick = 0;

  /* 止まったブロックを、パネルにかくれない所へ動かす。左はしから読めるように、左に寄せる */
  function reveal() {
    var w = ws(), a = D.at, b = w && a && a.b && w.getBlockById(a.b); if (!b || !bar || !w.scrollbar) return;
    var r = b.svgPath_.getBoundingClientRect(), q = w.getParentSvg().getBoundingClientRect(), z = bar.getBoundingClientRect(), m = w.getMetrics(), top = q.top, end = bar.style.top ? q.bottom : Math.min(q.bottom, z.top); if (bar.style.top) top = z.bottom;
    var left = q.left + (m.absoluteLeft || 0) + 18, y = top + Math.max(10, Math.min(60, (end - top) * .3)), wide = innerWidth <= 900 || r.left < left || r.right > q.right;
    try { w.scrollbar.set(m.viewLeft - m.contentLeft + (wide ? r.left - left : 0), m.viewTop - m.contentTop + r.top - y); } catch (_) {}
  }
  /* sampler を、SharedArrayBuffer なしで使う */
  function engine(pc, hit) {
    var s = vm().runtime.sampler; s.pc = pc || new Int32Array(1); s.hit = hit || null; s.enableBasic = s.enableCommands = !!pc; vm().runtime.resetAllCaches();
  }
  /* ほかの人のカーソルや枠を、パネルの所だけ切り抜く(パネルの字にかぶらないように) */
  function shade() {
    var o = document.getElementById('twc-co-ov'), z = bar && bar.getBoundingClientRect(), c = z ? 'path(evenodd, "M-9999-9999H9999V9999H-9999ZM' + z.left + ' ' + z.top + 'H' + z.right + 'V' + z.bottom + 'H' + z.left + 'Z")' : '';
    if (o && o.__bfC !== c) { o.__bfC = c; o.style.clipPath = c; }
  }
  setInterval(shade, 200);
  function mkBar() { if (bar) bar.remove(); bar = el('div'); bar.id = 'bfDbgBar'; bar.setAttribute('role', 'region'); document.body.appendChild(bar); return bar; }
  var IC = { play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>', into: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5"/><path d="M6 20h12"/>', over: '<path d="M4 14a8 8 0 0 1 15-3.5M19.5 5.5v5.5H14"/><circle cx="12" cy="17.5" r="1.8" fill="currentColor"/>', out: '<path d="M12 20V9M7.5 13L12 8.5l4.5 4.5"/><path d="M6 4h12"/>', down: '<path d="M6 9.5l6 6 6-6"/>', list: '<path d="M4 6h16M4 12h11M4 18h6"/>', again: '<path d="M20 12a8 8 0 1 1-2.5-5.8L20 8.5M20 4v4.5h-4.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>' };
  function icon(k) { return window.__bfIcon ? window.__bfIcon(IC[k] || k) : ''; }
  function btn(p, label, fn, cls, ic) { var b = el('button', cls || ''); if (ic) b.innerHTML = icon(ic); b.appendChild(el('span', '', label)); b.onclick = fn; p.appendChild(b); return b; }
  function head(ic, title, sub, hot) { var t = el('div', 'top' + (hot ? ' hot' : '')), i = el('span', 'ic'), d = el('div'), x = el('button', 'x'); i.innerHTML = icon(ic); d.appendChild(el('b', '', title)); d.appendChild(el('small', '', sub)); x.innerHTML = icon('x'); x.title = T('終わる', 'Close'); x.setAttribute('aria-label', x.title); x.onclick = off; t.appendChild(i); t.appendChild(d); t.appendChild(x); bar.appendChild(t); t.b = d.firstChild; t.s = d.lastChild; return t; }
  /* ブロックを並べる所のまん中に置く(右の実行画面をかくさない) */
  function place() { var w = ws(), r = w && innerWidth > 900 && w.getParentSvg().getBoundingClientRect(); if (!bar) return; bar.style.left = r && r.width > 500 ? r.left + r.width / 2 + 'px' : '';
    var s = D.at && document.querySelector('.bf-stop>.blocklyPath'), a = s && s.getBoundingClientRect(), z, up = bar.style.top !== ''; if (!s) { bar.style.top = bar.style.bottom = ''; return; }
    if (!w) return; z = bar.getBoundingClientRect(); var q = w.getParentSvg().getBoundingClientRect(), hit = function (t) { return a.left < z.right && a.right > z.left && a.top < t + z.height && a.top + 44 > t; };
    if (up ? hit(q.top + 12) : hit(innerHeight - 14 - z.height)) { up = !up; bar.style.top = up ? q.top + 12 + 'px' : ''; bar.style.bottom = up ? 'auto' : ''; } }
  function flag() { var b = document.getElementById('runButton') || document.getElementById('greenFlag'); if (window.__scaf) { if (vm().isPaused && vm().isPaused()) toggle(); if (b && !b.disabled) b.click(); else window.__scaf.greenFlag(); } }
  function toggle() { var b = document.getElementById('pauseToggle'); if (b && !b.disabled) b.click(); else if (vm().setPaused) vm().setPaused(!vm().isPaused()); }
  function off() {
    aiUse.close(); if (!mode) return; mode = ''; pick(false); clearInterval(tick); clean(); D.on = false; D.s = null; D.at = null;
    if (vm()) { engine(null); if (vm().isPaused && vm().isPaused()) toggle(); } if (bar) { bar.remove(); bar = null; }
  }
  function each(fn) { var w = ws(); if (w) try { (w.__bfNow ? w.__bfNow() : w.getAllBlocks()).forEach(fn); } catch (_) {} }
  function clean() { each(unheat); document.querySelectorAll('.bf-bp').forEach(function (e) { e.remove(); }); document.querySelectorAll('.bf-stop').forEach(function (e) { e.classList.remove('bf-stop'); }); }

  /* ---------- 重い所を色で表示 ---------- */
  /* ブロックが切りかわる時の時計の差を足す。全部測ると時計を見る時間が増えるので、よく動くブロックは時々だけ測って、回数をかける */
  var H = null;
  function heatNew() {
    var n = 4096, cnt = new Float64Array(n), sum = new Float64Array(n), num = new Float64Array(n), cur = -2, on = false, t0 = 0, rnd = 12345, os = 0, on2 = 0, nt = 0, i;
    var h = { frames: 0, start: now(), pc: {} };
    var hit = h.hit = function (v) {
      if (on) { sum[cur] += now() - t0; num[cur]++; on = false; if ((++nt & 7) === 0) { t0 = now(); os += now() - t0; on2++; } }
      cur = v; if (v < 0) { if (v === -3) h.frames++; return; }
      if (v >= n) { n = Math.max(n * 2, v + 1); [cnt, sum, num] = [cnt, sum, num].map(function (x) { var y = new Float64Array(n); y.set(x); return y; }); }
      if (++cnt[v] < 64 || ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) >> 16) % 8 === 0) { on = true; t0 = now(); }
    };
    Object.defineProperty(h.pc, '0', { set: hit, get: function () { return cur; } });   // VM が「描画中」などを書く所
    /* 最初の遅い時期を捨てる。計測そのものの時間(os / on2)は、忙しさで変わるので、動いている間もずっと測る */
    for (i = 0; i < 40000; i++) hit(i & 1); hit(-2); cnt.fill(0); sum.fill(0); num.fill(0); os = on2 = nt = 0;
    h.read = function () {
      var L = vm().runtime.sampler.locations, o = [], tot = 0, ov = on2 ? os / on2 : 0; for (var k = 0; k < L.length; k++) if (num[k]) { var ms = Math.max(0, (sum[k] / num[k] - ov) * cnt[k]); tot += ms; o.push({ k: k, t: L[k].spriteId, b: L[k].blockId, ms: ms, n: cnt[k] }); }
      o.sort(function (x, y) { return y.ms - x.ms; }); o.forEach(function (x) { x.p = tot ? x.ms / tot : 0; }); return { list: o, total: tot, frames: h.frames };
    };
    return h;
  }
  function heatOn() {
    if (!vm()) return; off(); mode = 'heat'; H = heatNew(); engine(H.pc, H.hit); mkBar();
    var top = head('heat', '', ''), t = top.b, note = top.s, leg = el('div', 'leg'), b = el('div', 'btn'), start = function () { H = heatNew(); engine(H.pc, H.hit); flag(); };
    leg.appendChild(el('span', '', T('軽い', 'Light'))); leg.appendChild(el('i')); leg.appendChild(el('span', '', T('重い', 'Heavy'))); bar.appendChild(leg); bar.appendChild(b);
    var ls = btn(b, T('重い順に見る', 'Slowest first'), heatList, 'go', 'list'); btn(b, T('測り直す', 'Measure again'), start, '', 'again');
    var draw = function () {
      var r = H.read(); ls.disabled = !r.list.length;
      t.textContent = r.list.length ? T('1コマの計算 ', 'Scripts per frame ') + (r.total / Math.max(1, r.frames)).toFixed(1) + T(' ミリ秒', ' ms') : T('測っています…', 'Measuring…');
      note.textContent = r.list.length ? T('重い場面まで動かしてください。描く時間とGPUの時間は別です', 'Play to the slow part. Drawing and GPU time are not included') : T('作品を最初から動かしています', 'Running from the start');
      paint(r); place();
    };
    start(); draw(); tick = setInterval(draw, 700);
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
      if (th.updateMonitor || ai && !ai.stop) return false; th.__bfLoc = loc; var s = this.s, f = fl[loc];
      if (f === undefined) { var L = vm().runtime.sampler.locations[loc], K = L.spriteId + '/' + L.blockId; f = fl[loc] = ai ? ai.at.get(K) || false : bps.has(K); }
      if (f && ai && !(s && s.th === th) && f.when && !f.when(th)) return false;
      if (!f && !(s && s.th === th && (s.d < 0 || depth(th) <= s.d))) return false;
      if (vm().isPaused()) return false;
      if (ai) { this.s = null; ai.stop(aiAt(loc, th)); vm().setPaused(true); return true; }
      this.s = null; this.at = { loc: loc, th: th }; toggle(); setTimeout(showStop, 0); return true;
    },
    e: function (th, code, args) { (th.__bfSt = th.__bfSt || []).push({ code: code, args: args, from: th.__bfLoc }); },
    l: function (th) { var x = th.__bfSt && th.__bfSt.pop(); if (x) th.__bfLoc = x.from; },
    /* GPUの繰り返しは中で止まれないので、中に印がある時だけ、ふつうに動かす */
    g: function (id, th) {
      var o = th.target.sprite.clones[0], k = o.id + '/' + id; if (gpu[k] !== undefined) return gpu[k];
      return gpu[k] = Array.from(ai ? ai.at.keys() : bps).some(function (x) { var i = x.indexOf('/'); if (x.slice(0, i) !== o.id) return false; for (var b = o.blocks.getBlock(x.slice(i + 1)); b; b = o.blocks.getBlock(b.parent)) if (b.parent && b.id !== id && o.blocks.getBlock(b.parent).id === id && o.blocks.getBlock(id).next !== b.id) return true; return false; });
    }
  };
  /* ---------- AI(部屋のコネクタの run)から使う ---------- */
  /* 画面のパネルは出さず、止まった所と重い所を返すだけ。at: 'スプライト/ブロック' → { when } */
  var ai = null;
  function aiArgs(th, code, args) { var o = th.target.sprite.clones[0], n = (o.blocks.getProcedureParamNamesIdsAndDefaults(code) || [[]])[0]; return args.map(function (v, i) { return [n[i] || '#' + (i + 1), v]; }); }
  function aiAt(loc, th) {
    var L = vm().runtime.sampler.locations, x = L[loc]; ai.th = th;
    return { s: th.target.isStage ? '' : th.target.sprite.name, b: x.blockId, clone: !th.target.isOriginal, x: th.target.x, y: th.target.y, st: (th.__bfSt || []).slice(-20).reverse().map(function (q) { return { p: q.code, a: aiArgs(th, q.code, q.args), b: q.from != null && L[q.from] ? L[q.from].blockId : null }; }) };
  }
  var aiUse = {
    mode: function () { return mode; },
    arg: function (th, name) { var q = th.__bfSt && th.__bfSt[th.__bfSt.length - 1], a = q && aiArgs(th, q.code, q.args).filter(function (x) { return x[0] === name; })[0]; return a && a[1]; },
    heat: function () { var h = heatNew(); engine(h.pc, h.hit); return { read: h.read, end: function () { engine(null); } }; },
    open: function (at, stop) { ai = { at: at, stop: stop, th: null }; D.on = true; D.s = null; fl = []; gpu = {}; engine(new Int32Array(1)); },
    set: function (at, stop) { if (at) ai.at = at; ai.stop = stop; fl = []; gpu = {}; },
    step: function (k) { var th = ai.th; if (!th) return false; D.s = { th: th, d: k === 'over' ? depth(th) : k === 'out' ? Math.max(0, depth(th) - 1) : -1 }; return true; },
    idle: function () { return !!ai && !!D.s && (D.s.th.status === 4 || vm().runtime.threads.indexOf(D.s.th) < 0); },
    on: function () { return !!ai; },
    rest: function () { if (ai) ai.stop = null; },   // run が終わったあと。人が続きを動かしても、もう止めない
    close: function () { if (!ai) return; ai = null; D.on = false; D.s = null; fl = []; gpu = {}; engine(null); }
  };
  function depth(th) { return th.__bfSt ? th.__bfSt.length : 0; }
  function bpChanged() { fl = []; gpu = {}; marks(); if (mode === 'debug' && !D.at) drawDebug(); }
  function debugOn() {
    if (!vm()) return; if (mode === 'debug') return; off(); if (!vm().setPaused) return U().toast(T('この作品では、止める機能を使えません', 'Pausing is not available'));
    mode = 'debug'; D.on = true; engine(new Int32Array(1)); fl = []; gpu = {}; mkBar(); pick(!bps.size); drawDebug(); marks(); tick = setInterval(watch, 400);
  }
  function setBp(tid, bid) { var k = tid + '/' + bid; if (bps.has(k)) bps.delete(k); else bps.add(k); if (mode !== 'debug') debugOn(); bpChanged(); }
  function marks() {
    var w = ws(), v = vm(), id = v && v.editingTarget && v.editingTarget.id; if (!w || window.__twLoadingWS) return;
    each(function (b) { var on = mode === 'debug' && bps.has(id + '/' + b.id), m = b.__bfBp; if (on && !(m && m.parentNode)) { m = b.__bfBp = svg('circle', { 'class': 'bf-bp', cx: -2, cy: 22, r: 9, fill: '#e02020', stroke: '#fff', 'stroke-width': 3 }); b.getSvgRoot().appendChild(m); } else if (!on && m) { m.remove(); b.__bfBp = null; }
      b.getSvgRoot().classList.toggle('bf-stop', !!(mode === 'debug' && D.at && D.at.b === b.id && D.at.t === id)); });
  }
  function watch() {
    marks(); place();
    if (D.at && !vm().isPaused()) { D.at = null; D.s = null; drawDebug(); marks(); }          // 上の再生ボタンや旗で動き出した
    if (D.s && (D.s.th.status === 4 || vm().runtime.threads.indexOf(D.s.th) < 0) && !vm().isPaused()) { D.s = null; drawDebug(T('このスクリプトは、最後まで動きました', 'This script has finished')); }
  }
  function go(s) { snap(); top0 = 0; D.at = null; D.s = s; drawDebug(); marks(); if (vm().isPaused()) toggle(); }
  function showStop() {
    var a = D.at; if (!a || mode !== 'debug') return; var L = vm().runtime.sampler.locations[a.loc]; a.t = L.spriteId; a.b = L.blockId; drawDebug(); U().goBlock(a.t, a.b); [60, 300].forEach(function (n) { setTimeout(function () { marks(); reveal(); place(); }, n); });
  }
  function show(v) { if (Array.isArray(v)) return T('リスト ', 'list ') + v.length + T('個: ', ': ') + v.slice(0, 20).map(one).join(', ') + (v.length > 20 ? ' …' : ''); return one(v); }
  function one(v, n) { return typeof v === 'object' && v ? '{…}' : String(v).slice(0, n || 200); }
  var all = false, picking = false, last = {};
  /* 印を付ける間は、ブロックを押すだけで付く・消える(ブロックは動かない) */
  function pick(on) { picking = on; document.documentElement.classList.toggle('bf-pick', on); }
  var down = null;
  function blockAt(e) {
    if (!picking || !e.target.closest) return null; var w = ws(), g = e.target.closest('.blocklyDraggable'); if (!g || !w || !w.getParentSvg().contains(g) || g.closest('.blocklyFlyout')) return null;
    var b = null; for (; g && !b; g = g.parentNode && g.parentNode.closest && g.parentNode.closest('.blocklyDraggable')) b = w.getBlockById(g.getAttribute('data-id')); return b;
  }
  function stand(b) { while (b && b.outputConnection) b = b.getParent(); if (b && !b.previousConnection) b = b.getNextBlock(); return b; }
  ['pointerdown', 'mousedown', 'touchstart'].forEach(function (n) { document.addEventListener(n, function (e) { var b = blockAt(e); if (!b) return; e.stopImmediatePropagation(); if (n === 'pointerdown') down = { x: e.clientX, y: e.clientY }; }, true); });
  document.addEventListener('pointerup', function (e) { var d = down, b; down = null; if (!d || !(b = blockAt(e))) return; e.stopImmediatePropagation(); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return; b = stand(b); if (b) setBp(vm().editingTarget.id, b.id); }, true);
  function snap() { last = {}; var a = D.at; if (!a) return; [a.th.target, vm().runtime.getTargetForStage()].forEach(function (o) { Object.keys(o.variables).forEach(function (id) { last[id] = show(o.variables[id].value); }); }); }
  function drawDebug(msg) {
    if (!bar) return; bar.textContent = ''; var a = D.at, b = el('div', 'btn'), t = a && a.b && vm().runtime.getTargetById(a.t);
    if (t) {
      head('stop', label(t, a.b), T('この直前で停止中 ・ ', 'Stopped before this ・ ') + U().tname(t) + (a.th.target.isOriginal ? '' : T('のクローン', ' clone')) + ' ・ ' + where(t, a.b), true); b.className = 'btn step';
      btn(b, T('1つ進む', 'Step'), function () { go({ th: a.th, d: -1 }); }, 'go', 'into');
      btn(b, T('定義を飛ばす', 'Step over'), function () { go({ th: a.th, d: depth(a.th) }); }, '', 'over');
      if (depth(a.th)) btn(b, T('定義を出る', 'Step out'), function () { go({ th: a.th, d: depth(a.th) - 1 }); }, '', 'out');
      btn(b, T('続ける', 'Continue'), function () { go(null); }, '', 'play'); bar.appendChild(b); vars(a, t); return place();
    }
    if (picking) head('stop', bps.size ? T('印を ' + bps.size + ' か所に付けました', bps.size + ' marked') : T('止めたいブロックを押してください', 'Tap a block to stop at'), bps.size ? T('もう一度押すと消えます。よければ「動かす」へ', 'Tap again to remove, then press Run') : T('赤い印が付き、作品がそこで止まるようになります', 'The project will stop there'));
    else head('stop', msg || T('印の所まで動かしています', 'Running to the mark'), msg ? T('もう一度動かすか、印を変えてください', 'Run again or change marks') : T('止まらないときは、その場面まで操作してください', 'Play until it gets there'));
    var g = btn(b, T('最初から動かす', 'Run'), function () { pick(false); D.at = D.s = null; drawDebug(); flag(); }, 'go', 'play'); g.disabled = !bps.size;
    if (!picking) btn(b, T('印を変える', 'Change marks'), function () { pick(true); drawDebug(); }); else if (bps.size) btn(b, T('印を全部消す', 'Clear'), function () { bps.clear(); bpChanged(); });
    bar.appendChild(b); place();
  }
  /* 変数の一覧。1つ1行で、押すと全部見える。スマホでは、はじめは閉じておく */
  var openV = {}, showV = innerWidth > 700, top0 = 0;
  function val(v, full) {
    var c = el('code'), n = full ? 300 : 20; if (!Array.isArray(v)) { c.textContent = full ? String(one(v, 3000)) : one(v); if (c.textContent === '') c.appendChild(el('em', '', T('空の文字', 'empty'))); return c; }
    c.appendChild(el('em', '', v.length ? v.length + T('個', ' items') : T('空のリスト', 'empty list'))); c.appendChild(document.createTextNode(v.slice(0, n).map(function (x) { return one(x); }).join(', ') + (v.length > n ? ' …' : ''))); return c;
  }
  function vars(a, t) {
    var hd = el('div', 'vh'), box = el('div', 'vars'), tg = a.th.target, st = vm().runtime.getTargetForStage(), used = {}, list = [], fr = a.th.__bfSt && a.th.__bfSt[a.th.__bfSt.length - 1];
    if (fr) { var pn = (t.blocks.getProcedureParamNamesIdsAndDefaults(fr.code) || [[]])[0]; fr.args.forEach(function (v, i) { list.push(['@' + i, (pn[i] || '#' + (i + 1)) + T('（引数）', ' (argument)'), v, false]); }); }
    var top = topOf(t, a.b); (function walk(id) { for (var x = t.blocks.getBlock(id); x; x = t.blocks.getBlock(x.next)) { for (var k in x.fields) if (x.fields[k].id) used[x.fields[k].id] = 1; for (var j in x.inputs) { walk(x.inputs[j].block); } } })(top && top.id);
    var vs = []; [tg, st].forEach(function (o, i) { if (i && o === tg) return; Object.keys(o.variables).forEach(function (id) { var v = o.variables[id]; if (v.type !== 'broadcast_msg' && (all || used[id])) vs.push([id, v.name, v.value, last[id] !== undefined && last[id] !== show(v.value)]); }); });
    vs.sort(function (x, y) { return y[3] - x[3]; }); list = list.concat(vs); var ch = vs.filter(function (x) { return x[3]; });   // 変わった物を上に
    var tb = btn(hd, T('変数・リスト ', 'Variables ') + list.length + (ch.length ? T('　変わった: ', '  changed: ') + ch.slice(0, 3).map(function (x) { return x[1]; }).join(', ') : ''), function () { showV = !showV; drawDebug(); reveal(); place(); }, 't', 'down'); tb.setAttribute('aria-expanded', showV);
    if (showV) { var m = btn(hd, all ? T('使う物だけ', 'Used only') : T('すべて', 'All'), function () { all = !all; top0 = 0; drawDebug(); }, 'all'); m.title = T('このスクリプトで使わない変数も見る', 'Include variables not used here'); }
    bar.appendChild(hd); if (!showV) return;
    list.slice(0, 200).forEach(function (x) { var r = el('button', 'v' + (x[3] ? ' new' : '') + (openV[x[0]] ? ' open' : '')), s = el('span', '', x[1]); r.appendChild(s); r.appendChild(val(x[2], openV[x[0]])); r.title = x[1]; r.onclick = function () { openV[x[0]] = !openV[x[0]]; r.classList.toggle('open', openV[x[0]]); r.replaceChild(val(x[2], openV[x[0]]), r.lastChild); r.scrollIntoView({ block: 'nearest' }); }; box.appendChild(r); });
    if (!list.length) box.appendChild(el('p', '', T('このスクリプトで使う変数はありません', 'No variables used here')));
    bar.appendChild(box);
    var q = ws() && ws().getParentSvg().getBoundingClientRect(); if (q && q.height) box.style.maxHeight = Math.max(96, Math.min(260, innerHeight * .34, innerHeight - 14 - q.top - 116 - (bar.offsetHeight - box.offsetHeight))) + 'px';   // ブロックが見える分は、必ず残す
    box.scrollTop = top0; box.onscroll = function () { top0 = box.scrollTop; };
  }

  /* ---------- ブロックのメニュー ---------- */
  function hook() {
    var B = window.Blockly; if (!B || !B.BlockSvg || !B.ContextMenu || B.ContextMenu.__bfDbg) return; B.ContextMenu.__bfDbg = 1; var cur = null, show0 = B.ContextMenu.show, menu0 = B.BlockSvg.prototype.showContextMenu_;
    B.BlockSvg.prototype.showContextMenu_ = function () { cur = this; try { return menu0.apply(this, arguments); } finally { cur = null; } };
    B.ContextMenu.show = function (e, opts, rtl) {
      var v = vm(), id = v && v.editingTarget && v.editingTarget.id, b = cur && !cur.isInFlyout ? stand(cur) : null;
      if (b && b.workspace === ws() && !b.isInFlyout && id && opts && opts.length) { var has = mode === 'debug' && bps.has(id + '/' + b.id); opts = opts.concat([{ text: has ? T('「ここで止める」をやめる', 'Remove stop') : T('ここで止める', 'Stop here'), enabled: true, callback: function () { if (mode !== 'debug') { debugOn(); if (!bps.has(id + '/' + b.id)) setBp(id, b.id); else bpChanged(); } else setBp(id, b.id); } }]); }
      return show0.call(this, e, opts, rtl);
    };
  }
  setInterval(hook, 1000); hook();
  window.__bfDebug = { ai: aiUse, menu: function () { return [[T('重い所を色で表示', 'Show slow blocks'), heatOn], [T('止めて調べる', 'Stop and inspect'), debugOn]]; }, heat: heatOn, debug: debugOn, off: off, mark: setBp, _read: function () { return H && H.read(); }, _d: D };
})();
