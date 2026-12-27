/* 画面のゲームパッドの配置を、作品ごとに決められるようにする。配置はステージのコメントに保存する(TurboWarp の高度な設定と同じやり方) */
(function () {
  'use strict';
  var K = window.__twKB; if (!K) return;
  var JA = !/^en/i.test(new URLSearchParams(location.search).get('lang') || document.documentElement.lang || 'ja');
  function T(j, e) { return JA ? j : e; }
  var MAGIC = '_twcpad_', AR = [['↑', 'ArrowUp'], ['←', 'ArrowLeft'], ['↓', 'ArrowDown'], ['→', 'ArrowRight']];
  var NAMES = {' ': T('スペース', 'Space'), Enter: 'Enter', Shift: 'Shift', Control: 'Ctrl', Alt: 'Alt', Tab: 'Tab', Escape: 'Esc', Backspace: '⌫', ArrowUp: '↑', ArrowLeft: '←', ArrowDown: '↓', ArrowRight: '→'};
  var KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('').concat(Object.keys(NAMES), "-=[]\\;',./".split(''));
  var DPADS = {arrow: ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'], wasd: ['w', 'd', 's', 'a']};
  function face(k) { return NAMES[k] || k.toUpperCase(); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (tag === 'button') e.type = 'button'; if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function vm() { return window.__scaf && window.__scaf.vm; }
  function stage() { var v = vm(); return v && v.runtime.getTargetForStage(); }

  /* 位置は「近い端からの距離」で持つ。画面の大きさが違っても、左の組は左に、右の組は右に付く。
     x: [端(-1=左, 0=中央, 1=右), 距離]  y: 下からの距離  s: 大きさ  (どれもパッドの高さを 1 とした長さ) */
  /* 標準の配置: 左に QWER・ASDF・スペースと Shift、右に矢印 */
  var DEF = [['q', .12, .74], ['w', .335, .74], ['e', .55, .74], ['r', .765, .74], ['a', .12, .5], ['s', .335, .5], ['d', .55, .5], ['f', .765, .5]].map(function (a) { return {t: 'b', k: a[0], x: [-1, a[1]], y: a[2], s: .195, f: 0}; })
    .concat([{t: 'b', k: ' ', x: [-1, .2275], y: .26, s: .197, f: 2}, {t: 'b', k: 'Shift', x: [-1, .6575], y: .26, s: .197, f: 2}, {t: 'd', k: 'arrow', x: [1, .36], y: .5, s: .66}]);
  var LAND = .62;   // 横向きでは画面全体に重ねるので、同じ見た目の大きさになるように縮める
  function land() { return innerWidth > innerHeight && document.body.classList.contains('tw-padmode') && !document.body.classList.contains('tw-kb-bot'); }
  function copy(a) { return JSON.parse(JSON.stringify(a)); }
  function convert(a, f) { return a.map(function (c) { c = copy(c); c.x[1] = r3(c.x[1] * f); c.y = r3(c.y * f); c.s = r3(c.s * f); return c; }); }
  function r3(n) { return Math.round(n * 1000) / 1000; }

  /* ---------- コメントの読み書き ---------- */
  function find() { var s = stage(); if (!s) return null; for (var id in s.comments) if (String(s.comments[id].text).indexOf(MAGIC) >= 0) return s.comments[id]; return null; }
  function num(v, a, b) { v = +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : NaN; }
  function clean(a) {   // ほかの人の作品のデータなので、決まった形のものだけ通す
    if (!Array.isArray(a)) return null;
    return a.slice(0, 40).map(function (c) {
      if (!c || !Array.isArray(c.x)) return null;
      var o = {t: c.t === 'd' ? 'd' : 'b', x: [num(Math.round(c.x[0]), -1, 1), num(c.x[1], -4, 4)], y: num(c.y, 0, 4), s: num(c.s, .08, 2)};
      if (isNaN(o.x[0] + o.x[1] + o.y + o.s)) return null;
      if (o.t === 'd') { o.k = c.k === 'wasd' ? 'wasd' : 'arrow'; return o; }
      if (KEYS.indexOf(c.k) < 0) return null; o.k = c.k; o.f = num(Math.round(c.f || 0), 0, 2) || 0; if (c.n) o.n = String(c.n).slice(0, 12); return o;
    }).filter(Boolean);
  }
  function parse(text) { try { var l = String(text).split('\n').filter(function (x) { return x.slice(-MAGIC.length) === MAGIC; })[0], j = JSON.parse(l.slice(0, -MAGIC.length)), p = clean(j.p), q = clean(j.l); return p || q ? {p: p, l: q} : null; } catch (_) { return null; } }
  function apply(id, text) {
    var s = stage(), c = find(); if (!s || typeof text !== 'string' || (text && (text.indexOf(MAGIC) < 0 || text.length > 20000))) return;
    if (c) delete s.comments[c.id]; if (!text) return;
    c = c || {x: 50, y: 250, width: 350, height: 170, minimized: false};
    s.createComment(String(id), null, text, c.x, c.y, c.width, c.height, c.minimized);
  }
  window.__twPadApply = apply;
  function write(cfg) {
    var s = stage(), v = vm(), c = find(); if (!s) return false;
    var text = cfg ? T('ゲームパッドの配置 (scratch-TWC の BoostFrog)\nこのコメントは、動かしたり小さくしたりできます。中の文字は変えないでください。消すと、標準の配置に戻ります。\n', 'On-screen gamepad layout for BoostFrog (scratch-TWC)\nYou can move, resize and minimize this comment, but don\'t edit it by hand. Delete it to go back to the default layout.\n') + JSON.stringify(cfg) + MAGIC : '';
    if (!text && !c) return true;
    (v.__twPadWrite || apply).call(v, 'twcpad_' + Math.random().toString(36).slice(2, 10), text);   // 共同編集では collab.js がこれを相手にも送る
    v.runtime.emitProjectChanged(); return true;
  }

  /* ---------- 表示 ---------- */
  var css = el('style');
  css.textContent =
    '#tw-kb .kb-pad.twp{display:block!important;position:relative;padding:0!important;touch-action:none}#tw-kb.padmode .kb-pad.twp{touch-action:none}@media (orientation:landscape){html body:not(.tw-kb-bot) #tw-kb.padmode .kb-pad.twp{position:absolute;inset:0}}' +
    'html body #tw-kb .twp .kb-key{position:absolute!important;box-sizing:border-box;margin:0;min-width:0;aspect-ratio:auto;font-weight:600;line-height:1.1;overflow:hidden;white-space:nowrap;display:flex;align-items:center;justify-content:center}' +
    '#tw-kb .twp-d{position:absolute;pointer-events:auto;touch-action:none}#tw-kb .twp-d .kb-key{pointer-events:none!important;width:33%!important;height:33%!important;border-radius:22%!important}' +
    '#tw-kb.twp-edit .twp{background-image:radial-gradient(var(--line2) 1px,transparent 1.2px);background-size:16px 16px;pointer-events:auto!important}#tw-kb.twp-edit.padmode .kb-pad.twp{pointer-events:auto!important}#tw-kb.twp-edit .twp>*{cursor:grab;outline:1.5px dashed var(--brand);outline-offset:2px}#tw-kb.twp-edit .twp>.sel{outline:3px solid var(--brand);z-index:3}' +
    'html body #tw-kb.twp-edit .kb-top>button{display:none!important}.twp-bar{display:none;gap:4px;width:100%;overflow-x:auto;scrollbar-width:none}.twp-bar::-webkit-scrollbar{display:none}#tw-kb.twp-edit .twp-bar{display:flex}' +
    'html body #tw-kb .twp-bar button{flex:1 0 auto!important;min-width:38px!important;height:32px!important;padding:0 9px!important;font-size:12.5px!important}html body #tw-kb .twp-bar .go{background:var(--brand)!important;border-color:var(--brand)!important;color:#fff!important}html body #tw-kb .twp-bar .ng{color:#d04545!important}html[data-theme="dark"] body #tw-kb .twp-bar .ng{color:#ff8f8f!important}' +
    '.twp-keys{display:grid;grid-template-columns:repeat(auto-fill,minmax(46px,1fr));gap:6px;padding:4px 4px 8px}.twp-keys button{min-height:42px!important;padding:0 4px!important;overflow:hidden}.twp-keys button.wide{grid-column:span 2}.twp-keys button.on{background:var(--brand)!important;color:#fff!important}';
  document.head.appendChild(css);
  var std = [].slice.call(K.padView.children), cur = null, shownText = null, edit = null;
  /* 共同編集のバーに重なる配置のときだけ、その分パッド全体を上へ上げる */
  var lift = 0;
  function coBar() { var b = land() && document.getElementById('twc-co-bar'), r = b && b.getBoundingClientRect(); return r && r.width ? r : null; }
  function hits(v, r) { return [].some.call(v.children, function (e) { var q = e.getBoundingClientRect(); return q.left < r.right + 4 && q.right > r.left - 4 && q.top < r.bottom + 4 && q.bottom > r.top - 4; }); }
  function dims() { var r = K.padView.getBoundingClientRect(), w = r.width || innerWidth, h = (r.height || 230) - lift; return {w: w, h: h, u: land() ? Math.min(h, 520) : Math.min(h, w * .62), top: land() ? 38 : 0}; }
  function size(c, u) { var s = c.s * u; return {w: c.f === 2 ? s * 2.08 : s, h: s}; }
  function place(c, e, d) {
    var z = size(c, d.u), x = c.x[0] < 0 ? c.x[1] * d.u : c.x[0] > 0 ? d.w - c.x[1] * d.u : d.w / 2 + c.x[1] * d.u, y = d.h - c.y * d.u;
    x = Math.max(z.w / 2, Math.min(d.w - z.w / 2, x)); y = Math.max(d.top + z.h / 2, Math.min(d.h - z.h / 2, y));   // 画面の外へは出さない
    var S = function (k, v) { e.style.setProperty(k, v, 'important'); };
    S('width', z.w + 'px'); S('height', z.h + 'px'); e.style.left = x - z.w / 2 + 'px'; e.style.top = y - z.h / 2 + 'px';
    if (c.t === 'b') { S('border-radius', c.f === 1 ? '20%' : '999px'); var t = e.textContent, n = Math.max(1.6, [].reduce.call(t, function (a, q) { return a + (q.charCodeAt(0) > 255 ? 1.05 : .66); }, 0)); S('font-size', Math.max(8, Math.min(z.h * .42, z.w * .82 / n)) + 'px'); }
    else { [].forEach.call(e.children, function (k) { k.style.setProperty('font-size', z.h * .15 + 'px', 'important'); }); }
    return {x: x, y: y};
  }
  function make(c) {
    var e;
    if (c.t === 'b') { e = el('button', 'kb-key', c.n || face(c.k)); e.dataset.k = c.k; }
    else {
      e = el('div', 'twp-d'); [['▲', 33.5, 0], ['▶', 67, 33.5], ['▼', 33.5, 67], ['◀', 0, 33.5]].forEach(function (a, i) { var k = el('div', 'kb-key', c.k === 'wasd' ? 'WDSA'[i] : a[0]); k.style.left = a[1] + '%'; k.style.top = a[2] + '%'; e.appendChild(k); });
      dpad(e, DPADS[c.k]);
    }
    e.__c = c; return e;
  }
  /* 十字キー: 指をすべらせて向きを変えられる。ななめは2つ同時に押す */
  function dpad(e, keys) {
    var id = null, on = [];
    function set(next) { on.forEach(function (i) { if (next.indexOf(i) < 0) { K.release(keys[i]); e.children[i].classList.remove('on'); } }); next.forEach(function (i) { if (on.indexOf(i) < 0) { K.press(keys[i]); e.children[i].classList.add('on'); } }); on = next; }
    function at(ev) { var r = e.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width - .5, y = (ev.clientY - r.top) / r.height - .5; if (Math.hypot(x, y) < .09) return []; var a = Math.round(Math.atan2(x, -y) / (Math.PI / 4)); a = (a + 8) % 8; return a % 2 ? [(a - 1) / 2, ((a + 1) / 2) % 4] : [a / 2]; }
    e.addEventListener('pointerdown', function (ev) { if (edit || id !== null) return; ev.preventDefault(); id = ev.pointerId; try { e.setPointerCapture(id); } catch (_) {} set(at(ev)); });
    e.addEventListener('pointermove', function (ev) { if (ev.pointerId === id) set(at(ev)); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { e.addEventListener(n, function (ev) { if (ev.pointerId === id) { id = null; set([]); } }); });
    e.__off = function () { id = null; set([]); }; window.addEventListener('blur', function () { if (e.isConnected) e.__off(); });
  }
  function now() { var l = land(); if (edit) { if (!edit[l ? 'l' : 'p']) edit[l ? 'l' : 'p'] = convert(edit[l ? 'p' : 'l'] || DEF, edit[l ? 'p' : 'l'] || l ? (l ? LAND : 1 / LAND) : 1); return edit[l ? 'l' : 'p']; }
    if (!cur) return l ? convert(DEF, LAND) : DEF; return l ? cur.l || convert(cur.p, LAND) : cur.p || convert(cur.l, 1 / LAND); }
  var lastKey = '';
  function draw(force) {
    var a = now(), v = K.padView, r = coBar(), d = (lift = 0, dims()), key = [d.w, d.h, land(), !!a, r && [r.left, r.top, r.right].map(Math.round)].join();
    if (!force && key === lastKey) return; lastKey = key;
    [].forEach.call(v.children, function (e) { if (e.__off) e.__off(); });
    if (!a) { if (v.classList.contains('twp')) { v.classList.remove('twp'); v.replaceChildren.apply(v, std); } return; }
    v.classList.add('twp'); v.replaceChildren.apply(v, a.map(make)); d = dims();
    var put = function () { [].forEach.call(v.children, function (e) { place(e.__c, e, d); }); };
    put(); if (r && hits(v, r)) { lift = Math.max(0, Math.round(d.h - (r.top - v.getBoundingClientRect().top)) + 4); d = dims(); put(); }
    if (edit) [].forEach.call(v.children, function (e) { if (edit.sel === e.__c) e.classList.add('sel'); });
  }
  function sync() {
    if (edit) return; var c = find(), t = c ? c.text : null;
    if (t !== shownText) { shownText = t; cur = t ? parse(t) : null; draw(true); if (cur && K.mode() !== 'pad') K.setView('pad', true); }   // 配置を決めてある作品では、ゲームパッドを先に出す
    else draw();
  }
  draw(true); setInterval(sync, 700); window.__twPadSync = sync; window.addEventListener('resize', function () { setTimeout(function () { draw(); }, 60); }); window.addEventListener('tw-fitted', function () { draw(); });

  /* ---------- 編集 ---------- */
  var done = 0, bar = el('div', 'twp-bar'); K.top.appendChild(bar);
  /* 指を離したときに動かすので、そのあと届くクリックは、入れ替わって出たボタンに当たらないように止める */
  document.addEventListener('click', function (e) { if (Date.now() - done < 450) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  function btn(t, fn, cls, title) { var b = el('button', cls || '', t); if (title) { b.title = title; b.setAttribute('aria-label', title); } 
    var p = null;   // 連打しても取りこぼさないように、指を離したときに動かす
    b.addEventListener('pointerdown', function (e) { p = [e.clientX, e.clientY]; });
    b.addEventListener('pointerup', function (e) { if (p && Math.hypot(e.clientX - p[0], e.clientY - p[1]) < 10) { done = Date.now(); fn(); } p = null; });
    b.onclick = function () { if (Date.now() - done > 600) fn(); }; bar.appendChild(b); return b; }
  function bars() {
    bar.textContent = ''; var c = edit.sel;
    if (!c) {
      btn(T('やめる', 'Cancel'), function () { if (!edit.dirty || confirm(T('変えた配置を保存しないで終わりますか？', 'Discard changes?'))) finish(); });
      btn(T('＋ボタン', '+Button'), function () { pick(null, function (k) { add({t: 'b', k: k, x: [0, 0], y: land() ? .4 : .5, s: land() ? .16 : .25, f: 0}); }); });
      btn(T('＋十字', '+D-pad'), function () { add({t: 'd', k: now().some(function (q) { return q.t === 'd' && q.k === 'arrow'; }) ? 'wasd' : 'arrow', x: [0, 0], y: .5, s: land() ? .5 : .8}); });
      btn(T('標準', 'Reset'), function () { if (!confirm(T('この向きの配置を、標準に戻しますか？', 'Reset this layout?'))) return; edit[land() ? 'l' : 'p'] = convert(DEF, land() ? LAND : 1); edit.dirty = edit.reset = true; draw(true); }, '', T('標準の配置に戻す', 'Reset'));
      btn(T('保存', 'Save'), save, 'go'); return;
    }
    btn(T('完了', 'Done'), function () { select(null); }, 'go');
    btn(T('キー', 'Key'), function () { if (c.t === 'd') { c.k = c.k === 'wasd' ? 'arrow' : 'wasd'; changed(); } else pick(c.k, function (k) { c.k = k; changed(); }); });
    if (c.t === 'b') btn(T('文字', 'Label'), function () { var n = prompt(T('ボタンに出す文字(空にするとキーの名前)', 'Label (empty = key name)'), c.n || ''); if (n === null) return; n = n.trim().slice(0, 12); if (n) c.n = n; else delete c.n; changed(); });
    btn('−', function () { c.s = r3(Math.max(.08, c.s * .9)); changed(); }, '', T('小さく', 'Smaller')); btn('＋', function () { c.s = r3(Math.min(c.t === 'd' ? 1 : .8, c.s / .9)); changed(); }, '', T('大きく', 'Larger'));
    if (c.t === 'b') btn([T('丸', 'Round'), T('四角', 'Square'), T('横長', 'Wide')][c.f || 0], function () { c.f = ((c.f || 0) + 1) % 3; changed(); }, '', T('形を変える', 'Shape'));
    btn(T('消す', 'Delete'), function () { var a = now(); a.splice(a.indexOf(c), 1); edit.dirty = true; select(null); draw(true); }, 'ng');
  }
  function changed() { edit.dirty = true; draw(true); bars(); }
  function select(c) { if (edit.sel === c) return; edit.sel = c; [].forEach.call(K.padView.children, function (e) { e.classList.toggle('sel', e.__c === c); }); bars(); bar.scrollLeft = 0; }
  function add(c) { var a = now(); if (a.length >= 40) return; a.push(c); edit.dirty = true; edit.sel = c; draw(true); bars(); }
  function pick(on, fn) {
    var back = el('div', 'bf-back'), p = el('div', 'bf-panel'), h = el('div', 'bf-head'), x = el('button', '', T('閉じる', 'Close')), g = el('div', 'bf-body twp-keys');
    h.appendChild(el('b', '', T('どのキーを押すボタンにしますか', 'Which key?'))); h.appendChild(x); p.appendChild(h); p.appendChild(g); back.appendChild(p); document.body.appendChild(back);
    var t0 = Date.now(); x.onclick = function () { back.remove(); }; back.addEventListener('click', function (e) { if (e.target === back && Date.now() - t0 > 500) back.remove(); });
    KEYS.slice().sort(function (a, b) { return (NAMES[b] ? 1 : 0) - (NAMES[a] ? 1 : 0); }).forEach(function (k) { var b = el('button', (face(k).length > 3 ? 'wide' : '') + (k === on ? ' on' : ''), face(k)); b.onclick = function () { if (Date.now() - t0 < 350) return; back.remove(); fn(k); }; g.appendChild(b); });
  }
  var mv = null;
  K.root.addEventListener('pointerdown', function (e) {
    if (!edit || !K.padView.contains(e.target)) return; e.preventDefault(); e.stopPropagation();
    var n = e.target; while (n !== K.padView && n.parentNode !== K.padView) n = n.parentNode;
    if (n === K.padView) return select(null);
    select(n.__c); var r = n.getBoundingClientRect(); mv = {n: n, id: e.pointerId, dx: e.clientX - r.left - r.width / 2, dy: e.clientY - r.top - r.height / 2, x: e.clientX, y: e.clientY, go: false}; try { K.padView.setPointerCapture(e.pointerId); } catch (_) {}
  }, true);
  K.root.addEventListener('pointermove', function (e) {
    if (!mv || e.pointerId !== mv.id) return; if (!mv.go && Math.hypot(e.clientX - mv.x, e.clientY - mv.y) < 5) return; mv.go = true;
    var c = mv.n.__c, d = dims(), r = K.padView.getBoundingClientRect(), z = size(c, d.u), x = e.clientX - mv.dx - r.left, y = e.clientY - mv.dy - r.top;
    x = Math.max(z.w / 2, Math.min(d.w - z.w / 2, x)); y = Math.max(d.top + z.h / 2, Math.min(d.h - z.h / 2, y));
    [].forEach.call(K.padView.children, function (o) { if (o === mv.n) return; var q = o.offsetLeft + o.offsetWidth / 2, w = o.offsetTop + o.offsetHeight / 2; if (Math.abs(q - x) < 5) x = q; if (Math.abs(w - y) < 5) y = w; });   // ほかのボタンと縦・横がそろう所で止まる
    var a = x < d.w * .4 ? -1 : x > d.w * .6 ? 1 : 0; c.x = [a, r3((a < 0 ? x : a > 0 ? d.w - x : x - d.w / 2) / d.u)]; c.y = r3((d.h - y) / d.u); edit.dirty = true; place(c, mv.n, d);
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { K.root.addEventListener(n, function (e) { if (mv && e.pointerId === mv.id) mv = null; }); });
  function start() {
    if (edit) return; var c = find(), cfg = c && parse(c.text), bd = document.getElementById('inspectorBackdrop'), was = !!(bd && !bd.classList.contains('hidden'));
    if (!stage()) return; if (was) document.getElementById('closeInspectorButton').click();
    var m = document.getElementById('advancedMenu'); if (m) m.open = false;
    K.releaseAll(); edit = {p: cfg && cfg.p, l: cfg && cfg.l, sel: null, dirty: false, back: was, on: document.body.classList.contains('tw-kbmode'), view: K.mode()};
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    K.setMode(true); K.setView('pad', true); K.root.classList.add('twp-edit'); bars(); draw(true); setTimeout(function () { if (edit) draw(true); }, 350);
  }
  function finish(cfg) {
    var e = edit; edit = null; K.root.classList.remove('twp-edit'); shownText = undefined; sync(); draw(true);
    if (!cfg && !cur) K.setView(e.view, true); if (!e.on && !(cfg && cur && !e.back)) K.setMode(false);   // 保存したあとは、出来上がりが見えるように出しておく
    if (e.back && window.__twOpenInspector) window.__twOpenInspector();
  }
  function save() {
    var out = {v: 1}, seen = land() ? 'l' : 'p', std0 = function (a, f) { return JSON.stringify(a) === JSON.stringify(convert(DEF, f)); }; now();
    if (edit.p) out.p = edit.p; if (edit.l) out.l = edit.l;
    // どちらの向きも標準のままなら、コメントは残さない
    var none = (!out.p || std0(out.p, 1)) && (!out.l || std0(out.l, LAND));
    write(none ? null : out); finish(true);
    note(none ? T('標準の配置に戻しました', 'Back to the default layout') : T('作品のコメントに保存しました。作品を保存・共有すると、ほかの人にもこの配置で出ます', 'Saved in a project comment'));
  }
  function note(t) { var o = document.getElementById('bfToast'); if (o) o.remove(); var n = el('div'); n.id = 'bfToast'; n.style.bottom = 'auto'; n.style.top = '104px'; n.style.width = 'max-content'; n.appendChild(el('span', '', t)); document.body.appendChild(n); setTimeout(function () { n.remove(); }, 5200); }
  document.addEventListener('keydown', function (e) { if (edit && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (edit.sel) select(null); } }, true);
  
  /* ---------- 部屋のAIから配置を決める(aiops.js の gamepad) ---------- */
  var SIDE = {left: -1, center: 0, right: 1}, SHAPE = ['round', 'square', 'wide'], ALIAS = {space: ' ', 'スペース': ' ', 'up arrow': 'ArrowUp', 'left arrow': 'ArrowLeft', 'down arrow': 'ArrowDown', 'right arrow': 'ArrowRight', up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', ctrl: 'Control', esc: 'Escape'};
  function keyOf(k) { k = String(k == null ? '' : k); if (k === ' ') return k; var l = k.trim().toLowerCase(); if (ALIAS[l]) return ALIAS[l]; return KEYS.filter(function (x) { return x.toLowerCase() === l; })[0]; }
  function toAI(a) {
    var o = {buttons: [], dpads: []}, inv = function (v) { return Object.keys(SIDE).filter(function (k) { return SIDE[k] === v; })[0]; };
    a.forEach(function (c) { var q = {side: inv(c.x[0]), x: c.x[1], y: c.y, size: c.s}; if (c.t === 'd') o.dpads.push(Object.assign({keys: c.k}, q)); else o.buttons.push(Object.assign({key: c.k === ' ' ? 'space' : c.k}, c.n ? {label: c.n} : {}, q, {shape: SHAPE[c.f || 0]})); });
    return o;
  }
  function fromAI(v) {
    var bad = [], out = [], one = function (q, d, nm) {
      q = q || {}; var c = {t: d ? 'd' : 'b'}, k = d ? (/^wasd$/i.test(q.keys || '') ? 'wasd' : !q.keys || /^arrows?$/i.test(q.keys) ? 'arrow' : null) : keyOf(q.key), side = SIDE[q.side || (d ? 'left' : 'right')], s = Number(q.size == null ? d ? .66 : .22 : q.size), f = SHAPE.indexOf(q.shape || 'round');
      if (!k) bad.push(nm + (d ? 'の keys は "arrow" か "wasd"' : 'の key「' + q.key + '」は使えません（a〜z、0〜9、space、up arrow などの矢印、Enter、Shift、記号）'));
      if (side == null) bad.push(nm + 'の side は left / center / right'); if (f < 0) bad.push(nm + 'の shape は round / square / wide');
      if (!isFinite(q.x) || q.x === null || !isFinite(q.y) || q.y === null) bad.push(nm + 'の x と y を数で書いてください'); if (!(s >= .08 && s <= (d ? 1 : .8))) bad.push(nm + 'の size は .08〜' + (d ? '1' : '.8'));
      c.k = k; c.x = [side, r3(Number(q.x))]; c.y = r3(Number(q.y)); c.s = r3(s); if (!d) { c.f = f; if (q.label) c.n = String(q.label).slice(0, 12); } out.push(c);
    };
    [].concat(v.dpads || v.dpad || []).forEach(function (q, i) { one(q, true, '十字キー' + (i + 1)); }); [].concat(v.buttons || []).forEach(function (q, i) { one(q, false, 'ボタン' + (i + 1)); });
    if (!out.length) bad.push('buttons か dpads に、1つ以上入れてください'); if (out.length > 40) bad.push('全部で40個までです'); if (bad.length) throw new Error('まだ変えていません。直す所:\n' + bad.join('\n')); return out;
  }
  function look(a, W, H) {   // はみ出しと重なりを、画面の形ごとに調べる。W, H は、パッドの高さを1とした画面
    var l = [], b = a.map(function (c) { var w = (c.f === 2 ? 2.08 : 1) * c.s, x = c.x[0] < 0 ? c.x[1] : c.x[0] > 0 ? W - c.x[1] : W / 2 + c.x[1]; return {n: c.n || (c.t === 'd' ? '十字キー' : face(c.k)), x: x, y: c.y, w: w / 2, h: c.s / 2}; });
    b.forEach(function (p, i) { if (p.x - p.w < -.01 || p.x + p.w > W + .01 || p.y - p.h < -.01 || p.y + p.h > H + .01) l.push('「' + p.n + '」が画面からはみ出す（自動で中へ寄る）'); for (var j = i + 1; j < b.length; j++) { var q = b[j]; if (Math.abs(p.x - q.x) < (p.w + q.w) * .93 && Math.abs(p.y - q.y) < (p.h + q.h) * .93) l.push('「' + p.n + '」と「' + q.n + '」が重なる'); } }); return l;
  }
  function ai(v) {
    v = v || {}; var c = find(), had = c && parse(c.text), old = c ? c.text : '', way = v.orientation || 'both', P = had && (had.p || convert(had.l, 1 / LAND)) || DEF, L = had && (had.l || convert(had.p, LAND)) || convert(DEF, LAND);
    if (!v.reset && !v.buttons && !v.dpads && !v.dpad) return {msg: (had ? '今の配置（作品に保存ずみ）' : '今は標準の配置') + '\n縦向き: ' + JSON.stringify(toAI(P)) + '\n横向き: ' + JSON.stringify(toAI(L)) + '\n\n変えるには、props に全部のボタンを書く（書かなかったボタンは消える）。くわしくは list_extension_blocks の gamepad-layout'};
    if (edit) throw new Error('この画面で、人がゲームパッドの配置を編集中です。終わってから、もう一度やってください');
    if (['both', 'portrait', 'landscape'].indexOf(way) < 0) throw new Error('orientation は both / portrait / landscape');
    if (v.reset) { write(null); sync(); return {old: old, msg: '標準の配置に戻しました'}; }
    var a = fromAI(v), out = {v: 1}, w = [];
    if (way === 'both') out.p = a; else { if (had && had.p) out.p = had.p; if (had && had.l) out.l = had.l; if (way === 'portrait') { if (!out.l) out.l = L; out.p = a; } else { if (!out.p) out.p = P; out.l = a; } }
    if (way !== 'landscape') w = w.concat(look(a, 1.61, 1).map(function (t) { return '縦向き: ' + t; })); if (way !== 'portrait') w = w.concat(look(way === 'both' ? convert(a, LAND) : a, 1.78, .9).map(function (t) { return '横向き: ' + t; }));
    if (!write(out)) throw new Error('作品がまだ読み込まれていません'); sync();
    return {old: old, msg: 'ゲームパッドの配置を変えて、作品に保存しました（' + a.length + '個）' + (w.length ? '\n見直し:\n' + w.join('\n') : '\n重なりとはみ出しは、ありません')};
  }
  window.__twPadEdit = start; window.__twPad = {get: function () { return cur; }, parse: parse, ai: ai, put: function (t) { var v = vm(); (v.__twPadWrite || apply).call(v, 'twcpad_' + Math.random().toString(36).slice(2, 10), t); v.runtime.emitProjectChanged(); sync(); }};
})();
