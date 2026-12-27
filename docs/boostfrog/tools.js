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
    '#bfToast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:9px 10px 9px 16px;border-radius:12px;background:var(--surface);color:var(--ink);border:1px solid var(--line2);box-shadow:0 8px 28px rgba(10,40,25,.26);font:500 13px/1.45 system-ui,sans-serif}' +
    '#bfToast button{flex:none;height:34px;padding:0 12px;border:1px solid var(--line);border-radius:9px;background:var(--surface);color:var(--ink2);font:600 13px system-ui,sans-serif;cursor:pointer}#bfToast button.bfgo{background:var(--brand);border-color:var(--brand);color:#fff}' +
    '#bfSplit{position:absolute;left:-5px;top:0;bottom:0;width:10px;cursor:col-resize;touch-action:none;z-index:5}#bfSplit::after{content:"";position:absolute;left:4px;top:0;bottom:0;width:2px;background:transparent}#bfSplit:hover::after,#bfSplit.on::after{background:var(--brand)}' +
    '#inspectorBackdrop:not(.twx-minion) #bfSplit{display:none}@media (max-height:520px),(max-width:900px){#bfSplit{display:none}}' +
    '.bf-back.tools{background:transparent;padding:0;display:block}.bf-back.tools .bf-panel{position:absolute;width:360px;max-height:78vh;border-radius:16px}.bf-back.tools .bf-body{padding:6px 8px 10px}.bf-back.tools h4{margin:10px 10px 4px;font:700 12px/1.4 system-ui,sans-serif;color:var(--mute)}' +
    '.bf-panel button.bf-tool{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:7px 10px;border:0;border-radius:11px;background:transparent;text-align:left;white-space:normal;color:var(--ink)}.bf-panel button.bf-tool:hover,.bf-panel button.bf-tool:focus-visible{background:var(--tint);color:var(--ink);outline:0}.bf-tool i{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:var(--tint);color:var(--brand)}.bf-tool:hover i{background:var(--surface)}.bf-tool span{flex:1;min-width:0}.bf-tool b{display:block;font:650 14px/1.4 system-ui,sans-serif}.bf-tool small{display:block;font:500 12px/1.4 system-ui,sans-serif;color:var(--mute)}' +
    '@media (max-width:700px){.bf-back.tools{display:flex;background:rgba(10,25,17,.38)}.bf-back.tools .bf-panel{position:static;width:100%;max-height:84vh;border-radius:18px 18px 0 0}.bf-back{padding:0;align-items:flex-end}.bf-panel{width:100%;max-height:82vh;border-radius:16px 16px 0 0;border-width:1px 0 0;padding-bottom:env(safe-area-inset-bottom)}.bf-back.top{align-items:flex-start}.bf-back.top .bf-panel{border-radius:0 0 16px 16px;max-height:60vh}.bf-row kbd{display:none}.bf-keys kbd{display:block}}';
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
    v.runtime.on('PROJECT_LOADED', function () { dirty = unsaved = touched = false; sid = Date.now(); quiet = Date.now() + 2500; });
    v.runtime.on('PROJECT_CHANGED', function () { if (Date.now() > quiet && touched) dirty = unsaved = true; });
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
  var unsaved = false;
  window.__bfDirty = function () { return dirty || unsaved; };   /* ファイルに保存していない変更があるか */
  window.__bfSaved = function () { dirty = unsaved = false; backups().then(function (a) { var mine = a.filter(function (b) { return b.sid === sid; }); return tx('readwrite', function (m) { mine.forEach(function (b) { b.saved = true; m.put(b); }); }); }).catch(function () {}); };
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
  if (!linked && P.get('new') !== 'none' && !P.has('win')) setTimeout(function () {
    backups().then(function (a) {
      var b = a[0], seen = ''; try { seen = localStorage.getItem('bfAskSeen'); } catch (_) {}
      if (!b || b.saved || String(b.id) === seen || touched) return;
      var done = function () { try { localStorage.setItem('bfAskSeen', b.id); } catch (_) {} };
      toast(T('前回の「' + b.name + '」(' + when(b.id) + ')が残っています', 'Unsaved work: ' + b.name), [[T('続きを開く', 'Open'), function () { done(); restore(b); }, 'bfgo'], [T('閉じる', 'Dismiss'), done]], 0);
    }).catch(function () {});
  }, 2600);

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
    [T('バックパックを開く・閉じる', 'Toggle backpack'), function () { window.__twBackpack.toggle(); }, C + 'B'], [T('作品チェック', 'Project check'), openCheck, ''], [T('自動保存から戻す', 'Autosave'), openBackups, ''],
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
    if (mod && !e.shiftKey) f = {KeyK: openQuick, KeyB: function () { window.__twBackpack.toggle(); }, Enter: acts[0][1], Period: acts[1][1]}[e.code];
    else if (e.altKey && !e.ctrlKey && !e.metaKey && !typing) {
      var i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code), d = {ArrowUp: -1, ArrowDown: 1}[e.code];
      if (i >= 0) f = function () { tab(['scripts', 'variables', 'costumes', 'sounds'][i]); };
      if (d) f = function () { var b = [].slice.call(document.querySelectorAll('#inspectorTargets .inspector-target-button')), n = b.findIndex(function (x) { return x.classList.contains('is-selected'); }); if (b[n + d]) b[n + d].click(); };
    }
    if (f) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) f(); }
  }, true);

  window.__bfParts = {openPanel: openPanel, closePanel: closePanel, row: row, toast: toast, goBlock: goBlock, isOpen: isOpen, tname: tname};   // debug.js が使う

  /* ---------- ヘッダーの「ツール」 ---------- */
  var ICON = {
    heat: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-1.8.8-3 1.7-4 .3 1.5 1 2.2 1.8 2.5C10.3 8.5 10.5 5.5 12 3z"/>', stop: '<circle cx="12" cy="12" r="8.5"/><path d="M10 9v6M14 9v6"/>',
    check: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4h6v2.5H9zM8.8 13.5l2.2 2.2 4.2-4.4"/>', find: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M11 8.5v5M8.5 11h5"/>',
    cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>', back: '<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4.5l3 1.8"/>',
    quick: '<path d="M13 3L5 13.5h6L10.5 21 19 10.5h-6z"/>', keys: '<rect x="3" y="6.5" width="18" height="11.5" rx="2.5"/><path d="M7 10.5h.01M11 10.5h.01M15 10.5h.01M8 14.5h8"/>', app: '<path d="M12 4v10M8 10.5l4 4 4-4M5 19.5h14"/>', co: '<circle cx="9" cy="9" r="3.2"/><path d="M3.5 19c.4-3.3 2.5-5 5.5-5s5.1 1.7 5.5 5M15.5 6.2a3 3 0 0 1 0 5.7M17.5 14.5c1.8.7 2.8 2.2 3 4.5"/>'
  };
  function toolList() {
    var g = [[T('直す・速くする', 'Fix and speed up'), []], [T('作る', 'Make'), []], [T('そのほか', 'More'), []]], d = window.__bfDebug, add = function (i, icon, name, sub, fn) { g[i][1].push({icon: icon, name: name, sub: sub, fn: fn}); };
    if (d) { add(0, 'heat', T('重い所を色で表示', 'Show slow blocks'), T('カクカクの原因のブロックを赤くする', 'Paints slow blocks red'), d.heat); add(0, 'stop', T('止めて調べる', 'Stop and inspect'), T('好きな所で止めて、変数の中身を見る', 'Pause anywhere and see variables'), d.debug); }
    add(0, 'check', T('作品チェック', 'Project check'), T('使っていない変数や、つなぎ忘れを探す', 'Finds unused or disconnected parts'), openCheck);
    add(1, 'find', T('ブロックを探して追加', 'Find a block'), T('名前で探して、すぐ置く', 'Search by name and place it'), acts[2][1]);
    if (window.__twMd) add(1, 'cube', T('AIの3Dモデル', 'AI 3D models'), T('AIが作ったモデルを見る・入れる', 'View and insert AI models'), function () { window.__twMd.show(); });
    if (window.__bfApp && window.__bfCoEdit) add(1, 'co', T('共同編集', 'Co-edit'), T('友だちと一緒に作る', 'Build together'), window.__bfCoEdit);
    add(2, 'back', T('自動保存から戻す', 'Autosave'), T('前の状態に戻す', 'Go back to an earlier state'), openBackups); add(2, 'quick', T('すばやく操作', 'Quick actions'), T('スプライト・変数・定義へ飛ぶ', 'Jump to sprites, variables, blocks'), openQuick);
    if (!matchMedia('(pointer:coarse)').matches) add(2, 'keys', T('キー操作の一覧', 'Shortcuts'), '', openKeys);
    if (!window.__bfApp) add(2, 'app', T('アプリ版', 'Get the app'), T('Windows・Mac・Android', 'Windows, Mac, Android'), function () { window.open('/app/', '_blank'); });
    return g;
  }
  window.__bfToolMenu = function () { return [].concat.apply([], toolList().map(function (g) { return g[1].map(function (x) { return [x.name, x.fn]; }); })); };
  window.__bfIcon = function (d) { return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[d] || d) + '</svg>'; };
  /* パソコンはボタンの下、スマホは下から出る一覧。何をする物かを、絵と一言で見せる */
  window.__bfTools = function (from) {
    if (panel) return closePanel(); var phone = matchMedia('(max-width:700px)').matches, body = openPanel(phone ? T('ツール', 'Tools') : '', 'tools'), p = body.panel; p.setAttribute('aria-label', T('ツール', 'Tools'));
    if (!phone && from) { var r = from.getBoundingClientRect(); p.style.left = Math.max(12, Math.min(r.left, innerWidth - 372)) + 'px'; p.style.top = (r.bottom + 8) + 'px'; p.style.maxHeight = (innerHeight - r.bottom - 24) + 'px'; }
    toolList().forEach(function (g) { if (!g[1].length) return; body.appendChild(el('h4', '', g[0])); g[1].forEach(function (x) { var b = el('button', 'bf-tool'), i = el('i'), t = el('span'); i.innerHTML = window.__bfIcon(x.icon); t.appendChild(el('b', '', x.name)); if (x.sub) t.appendChild(el('small', '', x.sub)); b.appendChild(i); b.appendChild(t); b.onclick = function () { closePanel(); x.fn(); }; body.appendChild(b); }); });
  };

  /* ---------- 指で使うとき: ブロックを軽く押すと、いつもの(右クリックと同じ)メニューを出す ---------- */
  var tap = null;
  document.addEventListener('pointerdown', function (e) {
    var g = e.pointerType !== 'mouse' && e.isPrimary && isOpen() && e.target.closest && e.target.closest('.blocklyDraggable'), w = ws();
    tap = g && w && w.getParentSvg().contains(g) && !g.closest('.blocklyFlyout') ? {x: e.clientX, y: e.clientY, t: Date.now()} : null;
  }, true);
  document.addEventListener('pointermove', function (e) { if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null; }, true);
  document.addEventListener('pointercancel', function () { tap = null; }, true);
  document.addEventListener('pointerup', function () {
    var p = tap; tap = null; if (!p || Date.now() - p.t > 450) return; // 長押しは、もともとメニューが出る
    setTimeout(function () {
      var B = window.Blockly, w = ws(), b = B && B.selected;
      if (!b || !w || b.workspace !== w || typeof b.showContextMenu_ !== 'function' || w.isDragging()) return;
      if ((B.WidgetDiv.isVisible && B.WidgetDiv.isVisible()) || (B.DropDownDiv && B.DropDownDiv.isVisible && B.DropDownDiv.isVisible())) return; // 数字や文字を直しているとき
      window.__twMenuBlock = b; try { b.showContextMenu_({clientX: p.x, clientY: p.y + 14, changedTouches: [{identifier: 0, clientX: p.x, clientY: p.y}], preventDefault: function () {}, stopPropagation: function () {}}); } finally { window.__twMenuBlock = null; }
    }, 120);
  }, true);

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
