/* エディタの便利ツール: 自動保存 / バックパック / すばやく操作 / 作品チェック / 選んだブロックの操作バー / キー操作 */
(function () {
  'use strict';
  var P = new URLSearchParams(location.search);
  var JA = !/^en/i.test(P.get('lang') || document.documentElement.lang || 'ja');
  function T(ja, en) { return JA ? ja : en; }
  function $(id) { return document.getElementById(id); }
  function vm() { return window.__scaf && window.__scaf.vm; }
  function ws() { return window.__inspWS; }
  function bd() { return $('inspectorBackdrop'); }
  function isOpen() { var b = bd(); return !!(b && !b.classList.contains('hidden')); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (tag === 'button') e.type = 'button'; if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function click(id) { var b = $(id); if (b) b.click(); }
  function originals() { var v = vm(); return v ? v.runtime.targets.filter(function (t) { return t.isOriginal; }) : []; }
  function tname(t) { return t.isStage ? T('ステージ', 'Stage') : t.getName(); }
  function when(ts) { var d = new Date(ts), n = new Date(), z = function (x) { return ('0' + x).slice(-2); }; return (d.toDateString() === n.toDateString() ? T('今日', 'Today') : (d.getMonth() + 1) + '/' + d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }

  var css = el('style');
  css.textContent =
    '.bf-back{position:fixed;inset:0;z-index:2147483000;background:rgba(10,25,17,.38);display:flex;align-items:flex-start;justify-content:center;padding:9vh 16px 16px}' +
    '.bf-panel{width:min(560px,100%);max-height:78vh;display:flex;flex-direction:column;overflow:hidden;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 50px rgba(10,40,25,.28);font:500 14px/1.5 system-ui,sans-serif}' +
    '.bf-head{display:flex;align-items:center;gap:10px;padding:12px 12px 10px 18px;flex:none}.bf-head b{flex:1;font-size:16px}' +
    '.bf-panel button{font:600 13px system-ui,sans-serif;color:var(--ink2);background:var(--surface);border:1px solid var(--line);border-radius:9px;min-height:36px;padding:0 13px;cursor:pointer;white-space:nowrap;flex:none}' +
    '.bf-panel button:hover{border-color:var(--brand);color:var(--brand-ink)}.bf-panel button.bfgo{background:var(--brand);border-color:var(--brand);color:#fff}' +
    '.bf-body{overflow:auto;padding:0 12px 14px;overscroll-behavior:contain}.bf-note{margin:0 6px 10px;color:var(--mute);font-size:13px}' +
    '.bf-row{display:flex;align-items:center;gap:8px;padding:9px 8px;border-top:1px solid var(--line)}.bf-row .t{flex:1;min-width:0}.bf-row .t b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bf-row .t small{display:block;color:var(--mute);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.bf-row i{flex:none;align-self:stretch;width:5px;border-radius:3px}.bf-row.go{cursor:pointer;border-radius:9px;border-top-color:transparent}.bf-row.go:hover,.bf-row.on{background:var(--tint)}' +
    '.bf-row kbd{flex:none;font:600 12px system-ui,sans-serif;color:var(--ink2);background:var(--fill);border-radius:6px;padding:3px 8px}' +
    '.bf-q{box-sizing:border-box;width:calc(100% - 24px);margin:12px;flex:none;height:44px;padding:0 14px;border:1px solid var(--line2);border-radius:10px;background:var(--surface2);color:var(--ink);font:500 16px system-ui,sans-serif;outline:0}.bf-q:focus{border-color:var(--brand)}' +
    '#bfActs{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);z-index:60;display:none;gap:2px;padding:4px;background:var(--surface);border:1px solid var(--line2);border-radius:13px;box-shadow:0 6px 22px rgba(10,40,25,.24)}#bfActs.on{display:flex}' +
    '#bfActs button{height:42px;min-width:52px;padding:0 11px;border:0;border-radius:9px;background:transparent;color:var(--ink);font:600 13px system-ui,sans-serif;white-space:nowrap}#bfActs button:active{background:var(--tint)}#bfActs .del{color:#c93636}html[data-theme="dark"] #bfActs .del{color:#ff8f8f}' +
    '#bfToast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:9px 10px 9px 16px;border-radius:12px;background:var(--surface);color:var(--ink);border:1px solid var(--line2);box-shadow:0 8px 28px rgba(10,40,25,.26);font:500 13px/1.45 system-ui,sans-serif}' +
    '#bfToast button{flex:none;height:34px;padding:0 12px;border:1px solid var(--line);border-radius:9px;background:var(--surface);color:var(--ink2);font:600 13px system-ui,sans-serif;cursor:pointer}#bfToast button.bfgo{background:var(--brand);border-color:var(--brand);color:#fff}' +
    '#bfSplit{position:absolute;left:-5px;top:0;bottom:0;width:10px;cursor:col-resize;touch-action:none;z-index:5}#bfSplit::after{content:"";position:absolute;left:4px;top:0;bottom:0;width:2px;background:transparent}#bfSplit:hover::after,#bfSplit.on::after{background:var(--brand)}' +
    '#inspectorBackdrop:not(.twx-minion) #bfSplit{display:none}@media (max-height:520px),(max-width:900px){#bfSplit{display:none}}' +
    '@media (max-width:700px){.bf-back{padding:0;align-items:flex-end}.bf-panel{width:100%;max-height:82vh;border-radius:16px 16px 0 0;border-width:1px 0 0;padding-bottom:env(safe-area-inset-bottom)}.bf-back.top{align-items:flex-start}.bf-back.top .bf-panel{border-radius:0 0 16px 16px;max-height:60vh}.bf-row kbd{display:none}.bf-keys kbd{display:block}}';
  document.head.appendChild(css);

  /* ---------- 共通の部品 ---------- */
  var panel = null;
  function closePanel() { if (panel) { panel.remove(); panel = null; } }
  function openPanel(title, cls) {
    closePanel();
    var back = panel = el('div', 'bf-back' + (cls ? ' ' + cls : '')), p = el('div', 'bf-panel');
    p.setAttribute('role', 'dialog'); if (title) p.setAttribute('aria-label', title);
    back.addEventListener('pointerdown', function (e) { if (e.target === back) { e.preventDefault(); setTimeout(closePanel, 0); } });
    if (title) { var h = el('div', 'bf-head'); h.appendChild(el('b', '', title)); var x = el('button', '', T('閉じる', 'Close')); x.onclick = closePanel; h.appendChild(x); p.appendChild(h); }
    var body = el('div', 'bf-body'); p.appendChild(body); back.appendChild(p); document.body.appendChild(back);
    body.panel = p; return body;
  }
  function row(body, title, sub, color) {
    var r = el('div', 'bf-row'); if (color) { var i = el('i'); i.style.background = color; r.appendChild(i); }
    var t = el('div', 't'); t.appendChild(el('b', '', title)); if (sub) t.appendChild(el('small', '', sub)); r.appendChild(t); body.appendChild(r);
    r.btn = function (label, fn, cls) { var b = el('button', cls || '', label); b.onclick = function (e) { e.stopPropagation(); fn(b); }; r.appendChild(b); return b; };
    return r;
  }
  var toastTm = 0;
  function toast(text, btns, ms) {
    var o = $('bfToast'); if (o) o.remove(); clearTimeout(toastTm);
    var t = el('div', '', ''); t.id = 'bfToast'; t.appendChild(el('span', '', text));
    (btns || []).forEach(function (b) { var x = el('button', b[2] || '', b[0]); x.onclick = function () { t.remove(); if (b[1]) b[1](); }; t.appendChild(x); });
    document.body.appendChild(t); if (ms !== 0) toastTm = setTimeout(function () { t.remove(); }, ms || 3200);
  }
  function tab(name) { var b = document.querySelector('.inspector-tab[data-inspector-tab="' + name + '"]'); if (b) b.click(); }
  function goTarget(id) {
    if (!isOpen() && window.__twOpenInspector) window.__twOpenInspector();
    var b = [].filter.call(document.querySelectorAll('#inspectorTargets .inspector-target-button'), function (x) { return x.dataset.twId === id; })[0];
    if (b && !b.classList.contains('is-selected')) b.click();
  }
  function goBlock(tid, bid) {
    goTarget(tid); tab('scripts');
    var n = 0, tm = setInterval(function () {
      var w = ws(), v = vm(); if (++n > 60) return clearInterval(tm);
      if (!w || window.__twLoadingWS || !v.editingTarget || v.editingTarget.id !== tid) return;
      var b = w.getBlockById(bid); if (!b) return;
      clearInterval(tm); try { w.centerOnBlock(bid); b.select(); } catch (_) {}
    }, 100);
  }

  /* ---------- 自動保存 (このブラウザの中に置く) ---------- */
  var DB = null, dirty = false, touched = false, saving = null, lastSave = 0, lastMs = 0, sid = Date.now(), quiet = 0, hooked = null;
  function db() {
    return DB || (DB = new Promise(function (ok, ng) {
      var r = indexedDB.open('boostfrog-autosave', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('meta', {keyPath: 'id'}); r.result.createObjectStore('data'); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { DB = null; ng(r.error); };
    }));
  }
  function tx(mode, fn) { return db().then(function (d) { return new Promise(function (ok, ng) { var t = d.transaction(['meta', 'data'], mode), q = fn(t.objectStore('meta'), t.objectStore('data')); t.oncomplete = function () { ok(q && q.result); }; t.onerror = t.onabort = function () { ng(t.error); }; }); }); }
  function backups() { return tx('readonly', function (m) { return m.getAll(); }).then(function (a) { return a.sort(function (x, y) { return y.id - x.id; }); }); }
  function drop(ids) { return tx('readwrite', function (m, d) { ids.forEach(function (i) { m.delete(i); d.delete(i); }); }); }
  function hook() {
    var v = vm(); if (!v || hooked === v) return; hooked = v;
    v.runtime.on('PROJECT_LOADED', function () { dirty = touched = false; sid = Date.now(); quiet = Date.now() + 2500; });
    v.runtime.on('PROJECT_CHANGED', function () { if (Date.now() > quiet && touched) dirty = true; });
  }
  ['pointerdown', 'keydown'].forEach(function (n) { document.addEventListener(n, function (e) { if (isOpen() && bd().contains(e.target)) touched = true; }, true); });
  function projName() { var n = window.__bfName && window.__bfName(); return String(n || T('名前なし', 'Untitled')).trim(); }
  function autosave() {
    var v = vm(); if (saving) return saving; if (!v || !dirty) return Promise.resolve();
    dirty = false; var t0 = performance.now(), my = sid, name = projName();
    return saving = Promise.resolve(v.saveProjectSb3()).then(function (blob) {
      if (my !== sid) return;
      lastMs = performance.now() - t0;
      var m = {id: Date.now(), sid: my, name: name, size: blob.size, saved: false};
      return tx('readwrite', function (a, d) { a.put(m); d.put(blob, m.id); }).then(function () { lastSave = Date.now(); return backups(); }).then(function (all) {
        var per = {}, total = 0, old = []; all.forEach(function (b, i) { per[b.sid] = (per[b.sid] || 0) + 1; total += b.size; if (i && (per[b.sid] > 3 || i >= 10 || total > 3e8)) old.push(b.id); });
        if (old.length) return drop(old);
      });
    }).catch(function (e) { dirty = true; lastSave = Date.now(); console.warn('[autosave]', e); }).then(function () { saving = null; });
  }
  window.__bfSaved = function () { dirty = false; backups().then(function (a) { var mine = a.filter(function (b) { return b.sid === sid; }); return tx('readwrite', function (m) { mine.forEach(function (b) { b.saved = true; m.put(b); }); }); }).catch(function () {}); };
  setInterval(function () {
    hook(); if (!dirty || Date.now() - lastSave < 45000) return;
    var w = ws(); if (w && w.isDragging && w.isDragging()) return;
    // 保存に時間がかかる作品は、動かしている間は止まって見えないように後回しにする
    var v = vm(); if (lastMs > 250 && v.runtime.threads.length && Date.now() - lastSave < 3e5) return;
    autosave();
  }, 5000);
  hook(); setTimeout(hook, 1500);
  document.addEventListener('visibilitychange', function () { if (document.hidden) autosave(); });
  function blobOf(id) { return tx('readonly', function (_, d) { return d.get(id); }); }
  function restore(b) {
    return Promise.resolve(autosave()).then(function () { return blobOf(b.id); }).then(function (x) { return x.arrayBuffer(); }).then(function (buf) { closePanel(); window.__twSaveHandle = null; return window.__twLoadProject(buf, b.name); })
      .then(function () { toast(T('「' + b.name + '」を ' + when(b.id) + ' の状態に戻しました', 'Restored "' + b.name + '"')); }).catch(function () { toast(T('戻せませんでした', 'Could not restore')); });
  }
  function openBackups() {
    var body = openPanel(T('自動保存', 'Autosave'));
    body.appendChild(el('p', 'bf-note', T('編集すると、約1分ごとにこのブラウザの中へ保存します。別の端末からは見えません。', 'Your edits are kept in this browser about once a minute.')));
    Promise.resolve(autosave()).then(backups).then(function (a) {
      if (!a.length) body.appendChild(el('p', 'bf-note', T('まだ保存はありません。', 'Nothing saved yet.')));
      a.forEach(function (b) {
        var r = row(body, b.name, when(b.id) + '　' + (b.size > 1e6 ? (b.size / 1e6).toFixed(1) + ' MB' : Math.ceil(b.size / 1e3) + ' KB'));
        r.btn(T('ファイルにする', 'Download'), function () { blobOf(b.id).then(function (x) { var l = el('a'); l.href = URL.createObjectURL(x); l.download = b.name.replace(/[\\/:*?"<>|]/g, '_') + '.sb3'; l.click(); setTimeout(function () { URL.revokeObjectURL(l.href); }, 2000); }); });
        if (!P.has('collab')) r.btn(T('戻す', 'Restore'), function (x) { if (x.dataset.ok) return restore(b); x.dataset.ok = 1; x.textContent = T('本当に戻す', 'Confirm'); x.classList.add('bfgo'); }, '');
      });
    }).catch(function () { body.appendChild(el('p', 'bf-note', T('このブラウザでは自動保存を使えません。', 'Autosave is unavailable in this browser.'))); });
  }
  /* 保存しないまま閉じたときは、次に開いたときに続きを出す */
  var linked = P.get('project') || P.get('id') || P.get('p') || P.get('projectId') || P.get('project_id') || P.get('project_url') || P.has('collab') || /^#\/?(\d+|https?:)/i.test(location.hash || '');
  if (!linked && P.get('new') !== 'none') setTimeout(function () {
    backups().then(function (a) {
      var b = a[0], seen = ''; try { seen = localStorage.getItem('bfAskSeen'); } catch (_) {}
      if (!b || b.saved || String(b.id) === seen || touched) return;
      var done = function () { try { localStorage.setItem('bfAskSeen', b.id); } catch (_) {} };
      toast(T('前回の「' + b.name + '」(' + when(b.id) + ')が残っています', 'Unsaved work: ' + b.name), [[T('続きを開く', 'Open'), function () { done(); restore(b); }, 'bfgo'], [T('閉じる', 'Dismiss'), done]], 0);
    }).catch(function () {});
  }, 2600);

  /* ---------- バックパック: ブロックをしまって、別のスプライトや別の作品で使う ---------- */
  function packGet() { try { return JSON.parse(localStorage.getItem('bfPack') || '[]'); } catch (_) { return []; } }
  function packSet(a) { try { localStorage.setItem('bfPack', JSON.stringify(a)); return true; } catch (_) { toast(T('いっぱいで入りません。いらないものを消してください', 'Backpack is full')); return false; } }
  function real(b) { while (b && b.isShadow() && b.getParent()) b = b.getParent(); return b; }
  function toXml(b) { var x = Blockly.Xml.blockToDom(b); [x].concat([].slice.call(x.querySelectorAll('block,shadow,comment'))).forEach(function (e) { e.removeAttribute('id'); }); return x; }
  function text(b) { var s = ''; try { s = b.toString(80); } catch (_) {} return s.replace(/^flag /, '').replace(/\*\s*$/, '').replace(/\s+/g, ' ').trim() || b.type; }
  function stash(b) {
    b = real(b); if (!b) return;
    var names = [], n = b; while (n && names.length < 3) { names.push(text(n)); n = n.getNextBlock(); }
    var a = packGet(), x = Blockly.Xml.domToText(toXml(b));
    a.unshift({id: Date.now(), t: names[0], s: names.slice(1).join(' / '), c: b.getColour(), n: b.getDescendants(false).filter(function (q) { return !q.isShadow(); }).length, x: x});
    if (packSet(a.slice(0, 80))) toast(T('バックパックに入れました', 'Added to backpack'), [[T('見る', 'View'), openPack]]);
  }
  function paste(xml, at) {
    var w = ws(), B = window.Blockly; if (!w || !w.rendered) { toast(T('スクリプトの画面で使えます', 'Open the Scripts tab first')); return; }
    if (typeof xml === 'string') xml = B.Xml.textToDom('<xml>' + xml + '</xml>').firstElementChild;
    var miss = [].concat([xml], [].slice.call(xml.querySelectorAll('block,shadow'))).filter(function (e) { return e.getAttribute('type') && !B.Blocks[e.getAttribute('type')]; })[0];
    if (miss) { toast(T('先に拡張機能「' + miss.getAttribute('type').split('_')[0] + '」を入れてください', 'Add the extension "' + miss.getAttribute('type').split('_')[0] + '" first')); return; }
    // 変数やメッセージは、同じ名前のものがあればそれにつなぐ
    [].forEach.call(xml.querySelectorAll('field[variabletype]'), function (f) { var id = f.getAttribute('id'); if (id && w.getVariableById(id)) return; var v = w.getVariable(f.textContent, f.getAttribute('variabletype')); if (v) f.setAttribute('id', v.getId()); });
    B.Events.setGroup(true);
    try {
      var b = B.Xml.domToBlock(xml, w), p = b.getRelativeToSurfaceXY(), m = w.getMetrics(), s = w.scale;
      if (!at) { var bar = document.querySelector('#inspectorBackdrop .scratchCategoryMenu'), l = matchMedia('(orientation:portrait) and (max-width:700px)').matches && bar ? bar.getBoundingClientRect().width : 0; at = {x: (m.viewLeft + l + 28) / s, y: (m.viewTop + 40) / s}; while (w.getTopBlocks(false).some(function (q) { var r = q.getRelativeToSurfaceXY(); return q !== b && Math.abs(r.x - at.x) < 14 && Math.abs(r.y - at.y) < 14; })) { at.x += 24; at.y += 24; } }
      b.moveBy(at.x - p.x, at.y - p.y); b.select();
    } finally { B.Events.setGroup(false); }
    return b;
  }
  function openPack() {
    var body = openPanel(T('バックパック', 'Backpack')), a = packGet();
    body.appendChild(el('p', 'bf-note', T('ブロックをしまっておくと、別のスプライトや別の作品でも出せます。', 'Keep blocks here to reuse in other sprites and projects.')));
    var b0 = window.Blockly && Blockly.selected && real(Blockly.selected);
    if (b0 && !b0.isInFlyout && ws() && b0.workspace === ws()) { var r0 = row(body, T('選んでいるブロックを入れる', 'Add selected block'), text(b0), b0.getColour()); r0.btn(T('入れる', 'Add'), function () { stash(b0); openPack(); }); }
    if (!a.length) body.appendChild(el('p', 'bf-note', T('まだ何も入っていません。ブロックを右クリックして「バックパックに入れる」を選びます。スマホでは、ブロックを軽く押すと下に出る「しまう」です。', 'Empty. Right-click a block and choose "Add to backpack".')));
    a.forEach(function (it) {
      var r = row(body, it.t, T(it.n + '個　', it.n + ' blocks  ') + it.s, it.c);
      r.btn(T('消す', 'Delete'), function () { packSet(packGet().filter(function (q) { return q.id !== it.id; })); openPack(); toast(T('消しました', 'Deleted'), [[T('元に戻す', 'Undo'), function () { packSet(a); openPack(); }]], 6000); });
      r.btn(T('出す', 'Insert'), function () { if (paste(it.x)) closePanel(); }, 'bfgo');
    });
  }
  window.__bfCtxItems = function (items, block) { // 右クリックのメニュー
    if (!block || block.isInFlyout) return items;
    items.push({enabled: true, text: T('バックパックに入れる', 'Add to backpack'), callback: function () { stash(block); }}); return items;
  };

  /* ---------- 作品チェック ---------- */
  function check() {
    var v = vm(), out = [], sent = {}, got = {}, dyn = false, used = {}, props = {}, rt = v.runtime;
    function add(t, b, title, sub) { out.push({t: t.id, b: b && b.id, title: title, sub: tname(t) + (sub ? '　' + sub : '')}); }
    var ts = originals(), stage = rt.getTargetForStage(), F = function (b, k) { return b && b.fields && b.fields[k] && b.fields[k].value; };
    ts.forEach(function (t) {
      var B = t.blocks._blocks, defs = {}, calls = {}, loose = 0, first = null;
      Object.keys(B).forEach(function (id) {
        var b = B[id], f = b.fields || {}, x;
        for (var k in f) { if (f[k].id) used[f[k].id] = 1; if (k === 'PROPERTY') props[f[k].value] = 1; }
        if (b.opcode === 'event_broadcast' || b.opcode === 'event_broadcastandwait') { var inp = b.inputs.BROADCAST_INPUT, m = inp && B[inp.block]; if (m && m.opcode === 'event_broadcast_menu') { x = String(F(m, 'BROADCAST_OPTION')); (sent[x.toLowerCase()] = sent[x.toLowerCase()] || []).push([t, b, x]); } else dyn = true; }
        if (b.opcode === 'event_whenbroadcastreceived') { x = String(F(b, 'BROADCAST_OPTION')); (got[x.toLowerCase()] = got[x.toLowerCase()] || []).push([t, b, x]); }
        if (b.opcode === 'procedures_prototype' && b.mutation) defs[b.mutation.proccode] = B[b.parent] || b;
        if (b.opcode === 'procedures_call' && b.mutation) calls[b.mutation.proccode] = b;
        var has = function (list, n) { return list.some(function (c) { return c.name === n; }) || (String(n).trim() !== '' && !isNaN(n)); };
        if (b.opcode === 'looks_costume' && !has(t.getCostumes(), x = F(b, 'COSTUME'))) add(t, B[b.parent] || b, T('コスチューム「' + x + '」がありません', 'Missing costume "' + x + '"'));
        if (b.opcode === 'sound_sounds_menu' && !has(t.getSounds(), x = F(b, 'SOUND_MENU')) && !has(stage.getSounds(), x)) add(t, B[b.parent] || b, T('音「' + x + '」がありません', 'Missing sound "' + x + '"'));
        if (b.topLevel && !b.shadow && b.opcode !== 'procedures_definition' && !rt.getIsHat(b.opcode)) { loose++; first = first || b; }
      });
      Object.keys(defs).forEach(function (p) { if (!calls[p]) add(t, defs[p], T('使っていないブロック定義', 'Unused custom block'), p.replace(/%[snb]/g, '( )')); });
      if (loose) add(t, first, T('きっかけにつながっていないブロック ' + loose + 'か所', loose + ' disconnected scripts'));
    });
    Object.keys(sent).forEach(function (k) { if (!got[k]) add(sent[k][0][0], sent[k][0][1], T('「' + sent[k][0][2] + '」を受け取る所がありません', 'Nobody receives "' + sent[k][0][2] + '"')); });
    if (!dyn) Object.keys(got).forEach(function (k) { if (!sent[k]) add(got[k][0][0], got[k][0][1], T('「' + got[k][0][2] + '」を送る所がありません', 'Nobody sends "' + got[k][0][2] + '"')); });
    ts.forEach(function (t) { Object.keys(t.variables).forEach(function (id) { var x = t.variables[id]; if (x.type !== 'broadcast_msg' && !used[id] && !props[x.name]) add(t, null, (x.type === 'list' ? T('使っていないリスト', 'Unused list') : T('使っていない変数', 'Unused variable')) + T('「' + x.name + '」', ' "' + x.name + '"')); }); });
    return out;
  }
  function openCheck() {
    var a = check(), body = openPanel(T('作品チェック', 'Project check'));
    body.appendChild(el('p', 'bf-note', a.length ? T('気になる所が ' + a.length + ' 件あります。押すとその場所へ移動します。わざとなら、そのままで大丈夫です。', a.length + ' things to look at. Tap to jump.') : T('気になる所は見つかりませんでした。', 'No problems found.')));
    a.slice(0, 300).forEach(function (x) { var r = row(body, x.title, x.sub); r.classList.add('go'); r.onclick = function () { closePanel(); if (x.b) goBlock(x.t, x.b); else { goTarget(x.t); setTimeout(function () { tab('variables'); }, 150); } }; });
  }

  /* ---------- すばやく操作 (Ctrl+K) ---------- */
  var MAC = /Mac|iP(hone|ad)/.test(navigator.platform), C = MAC ? '⌘' : 'Ctrl+', A = MAC ? '⌥' : 'Alt+';
  function press(txt) { var b = [].filter.call(document.querySelectorAll('.inspector-workspace-toolbar button'), function (x) { return x.textContent.trim() === txt || x.title === txt; })[0]; if (b) b.click(); }
  var acts = [
    [T('実行', 'Run'), function () { click('runButton'); }, C + 'Enter'], [T('止める', 'Stop'), function () { click('stopButton'); }, C + '.'],
    [T('ブロックを探して追加', 'Find a block to add'), function () { tab('scripts'); setTimeout(function () { window.__twxMcpOpen && window.__twxMcpOpen(); }, 120); }, C + 'Space'],
    [T('バックパック', 'Backpack'), openPack, C + 'B'], [T('作品チェック', 'Project check'), openCheck, ''], [T('自動保存から戻す', 'Autosave'), openBackups, ''],
    [T('上書き保存', 'Save'), function () { window.__twSaveSb3 && window.__twSaveSb3('overwrite'); }, C + 'S'],
    [T('全体を見る', 'Zoom to fit'), function () { press(T('全体', 'Fit')); }, ''], [T('スクリプトを整理', 'Clean up'), function () { press('整理'); }, ''],
    [T('ミニとフルを切り替える', 'Toggle stage'), function () { click('twxModeBtn'); }, ''], [T('拡張機能を追加', 'Add extension'), function () { click('twxExtBtn'); }, ''],
    [T('スクリプト', 'Scripts'), function () { tab('scripts'); }, A + '1'], [T('変数・リスト', 'Variables'), function () { tab('variables'); }, A + '2'], [T('コスチューム', 'Costumes'), function () { tab('costumes'); }, A + '3'], [T('サウンド', 'Sounds'), function () { tab('sounds'); }, A + '4'],
    [T('キー操作の一覧', 'Keyboard shortcuts'), openKeys, '']
  ];
  function norm(s) { return String(s).normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 96); }); }
  function openQuick() {
    if (!isOpen()) return;
    var body = openPanel('', 'top'), q = el('input', 'bf-q'), sel = 0, list = [], rows = []; q.placeholder = T('スプライト、変数、定義、操作を探す', 'Search sprites, variables, blocks, actions'); q.setAttribute('aria-label', q.placeholder);
    body.panel.insertBefore(q, body);
    var all = originals().map(function (t) { return [tname(t), function () { goTarget(t.id); }, '', T('スプライト', 'Sprite')]; }).concat(acts.map(function (a) { return a.concat([T('操作', 'Action')]); }));
    originals().forEach(function (t) {
      var B = t.blocks._blocks, seen = {};
      Object.keys(B).forEach(function (id) { var b = B[id], k, x;
        if (b.opcode === 'procedures_prototype' && b.mutation) all.push([b.mutation.proccode.replace(/%[snb]/g, '( )'), function () { goBlock(t.id, b.parent || id); }, '', T('定義　', 'Block  ') + tname(t)]);
        for (k in b.fields) { x = b.fields[k]; if (/^(VARIABLE|LIST)$/.test(k) && x.id && !seen[x.id]) { seen[x.id] = 1; (function (n) { all.push([n, function () { goBlock(t.id, id); }, '', T('変数　', 'Variable  ') + tname(t)]); })(x.value); } } });
    });
    function draw() { var s = norm(q.value.trim()); list = all.filter(function (a) { return !s || norm(a[0]).indexOf(s) >= 0; }).sort(function (a, b) { return s ? (norm(a[0]).indexOf(s) ? 1 : 0) - (norm(b[0]).indexOf(s) ? 1 : 0) : 0; }).slice(0, 60); body.textContent = ''; sel = 0;
      rows = list.map(function (a) { var r = row(body, a[0], a[3]); r.classList.add('go'); if (a[2]) r.appendChild(el('kbd', '', a[2])); r.onclick = function () { closePanel(); a[1](); }; return r; }); if (!list.length) body.appendChild(el('p', 'bf-note', T('見つかりません', 'No matches'))); mark(); }
    function mark() { rows.forEach(function (r, i) { r.classList.toggle('on', i === sel); }); if (rows[sel]) rows[sel].scrollIntoView({block: 'nearest'}); }
    q.oninput = draw; q.onkeydown = function (e) { if (e.isComposing) return; if (e.key === 'ArrowDown') { sel = Math.min(rows.length - 1, sel + 1); mark(); } else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); mark(); } else if (e.key === 'Enter') { if (rows[sel]) rows[sel].click(); } else return; e.preventDefault(); e.stopPropagation(); };
    draw(); q.focus();
  }
  function openKeys() {
    var body = openPanel(T('キー操作', 'Keyboard shortcuts')); body.classList.add('bf-keys');
    [[T('すばやく操作', 'Quick actions'), null, C + 'K']].concat(acts.filter(function (a) { return a[2]; }), [[T('前・次のスプライト', 'Previous / next sprite'), null, A + '↑ ↓'], [T('検索', 'Find'), null, C + 'F'], [T('元に戻す', 'Undo'), null, C + 'Z'], [T('ブロックを複製してつかむ', 'Duplicate and drag'), null, A + T('ドラッグ', 'drag')]])
      .forEach(function (a) { row(body, a[0]).appendChild(el('kbd', '', a[2])); });
  }
  document.addEventListener('keydown', function (e) {
    if (panel && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePanel(); return; }
    if (e.isComposing || !isOpen()) return;
    var mod = (e.ctrlKey || e.metaKey) && !e.altKey, t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable), f = null;
    if (mod && !e.shiftKey) f = {KeyK: openQuick, KeyB: openPack, Enter: acts[0][1], Period: acts[1][1]}[e.code];
    else if (e.altKey && !e.ctrlKey && !e.metaKey && !typing) {
      var i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code), d = {ArrowUp: -1, ArrowDown: 1}[e.code];
      if (i >= 0) f = function () { tab(['scripts', 'variables', 'costumes', 'sounds'][i]); };
      if (d) f = function () { var b = [].slice.call(document.querySelectorAll('#inspectorTargets .inspector-target-button')), n = b.findIndex(function (x) { return x.classList.contains('is-selected'); }); if (b[n + d]) b[n + d].click(); };
    }
    if (f) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) f(); }
  }, true);

  /* ---------- ヘッダーの「ツール」 ---------- */
  window.__bfToolMenu = function () { return [[T('すばやく操作', 'Quick actions'), openQuick], [T('ブロックを探して追加', 'Find a block'), acts[2][1]], [T('バックパック', 'Backpack'), openPack], [T('作品チェック', 'Project check'), openCheck], [T('自動保存から戻す', 'Autosave'), openBackups]].concat(matchMedia('(pointer:coarse)').matches ? [] : [[T('キー操作の一覧', 'Shortcuts'), openKeys]]); };

  /* ---------- 指で使うとき: 選んだブロックの操作を下に出す ---------- */
  var touch = false, bar = null;
  document.addEventListener('pointerdown', function (e) { touch = e.pointerType === 'touch' || e.pointerType === 'pen'; }, true);
  function picked() { var B = window.Blockly, b = B && B.selected, w = ws(); if (!b || !w || b.workspace !== w || b.isInFlyout || typeof b.getParent !== 'function') return null; return real(b); }
  function actBar() {
    var w = ws(), b = touch && isOpen() && !panel && picked(), host = document.querySelector('#inspectorBackdrop .inspector-content-workspace');
    var wd = window.Blockly && Blockly.WidgetDiv && Blockly.WidgetDiv.isVisible && Blockly.WidgetDiv.isVisible();
    var on = !!(b && host && host.offsetParent && w && !w.isDragging() && !wd);
    if (!bar) { if (!on) return; bar = el('div'); bar.id = 'bfActs';
      [[T('複製', 'Copy'), function (b) { var p = b.getRelativeToSurfaceXY(); paste(toXml(b), {x: p.x + 30, y: p.y + 30}); }], [T('しまう', 'Stash'), stash],
        [T('削除', 'Delete'), function (b) { Blockly.Events.setGroup(true); try { b.dispose(true, false); } finally { Blockly.Events.setGroup(false); } toast(T('削除しました', 'Deleted'), [[T('元に戻す', 'Undo'), function () { var w = ws(); w && w.undo(false); }]], 5000); }, 'del'],
        [T('ほか', 'More'), function (b, x) { var r = x.getBoundingClientRect(); b.showContextMenu_({clientX: Math.max(4, Math.min(r.left, innerWidth - 230)), clientY: r.top, preventDefault: function () {}, stopPropagation: function () {}}); }]]
        .forEach(function (d) { var x = el('button', d[2] || '', d[0]); x.onclick = function (e) { e.stopPropagation(); var q = picked(); if (q) d[1](q, x); setTimeout(actBar, 30); }; bar.appendChild(x); });
      ['pointerdown', 'mousedown', 'touchstart'].forEach(function (n) { bar.addEventListener(n, function (e) { e.stopPropagation(); }); }); }
    if (on && bar.parentNode !== host) { if (getComputedStyle(host).position === 'static') host.style.position = 'relative'; host.appendChild(bar); }
    bar.classList.toggle('on', on);
  }
  document.addEventListener('pointerup', function () { setTimeout(actBar, 60); }, true); setInterval(function () { if (touch) actBar(); }, 300);

  /* ---------- パソコン: 実行画面の幅をドラッグで変える ---------- */
  setInterval(function () {
    var m = $('twxMini'); if (!m || $('bfSplit') || !window.__bfStageW) return;
    var s = el('div'); s.id = 'bfSplit'; s.title = T('ドラッグで実行画面の大きさを変える(ダブルクリックで元に戻す)', 'Drag to resize the stage'); m.appendChild(s); var raf = 0;
    s.addEventListener('pointerdown', function (e) { e.preventDefault(); s.setPointerCapture(e.pointerId); s.classList.add('on'); });
    s.addEventListener('pointermove', function (e) { if (!s.classList.contains('on') || raf) return; var x = e.clientX; raf = requestAnimationFrame(function () { raf = 0; window.__bfStageW(innerWidth - x); }); });
    ['pointerup', 'pointercancel'].forEach(function (n) { s.addEventListener(n, function () { s.classList.remove('on'); }); });
    s.addEventListener('dblclick', function () { window.__bfStageW(0); });
  }, 700);
})();
