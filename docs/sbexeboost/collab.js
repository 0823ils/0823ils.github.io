/* 共同編集（みんなで同じプロジェクトのブロックを、リアルタイムに組む）
 *   ?collab=部屋ID&api=サーバーのURL&name=名前&new=blank|pick  で開いたときだけ動く。
 *   しくみ: ブロックの操作（Blocklyのイベント）を、サーバー経由で全員に、同じ順番で配って再生する。
 *   新しく入った人は、すでに部屋にいる人から、いまのプロジェクト（sb3）をもらってから、続きの操作を受け取る。 */
(function () {
  'use strict';
  var P = new URLSearchParams(location.search);
  var ROOM = P.get('collab');
  if (!ROOM || !/^[a-z0-9]{6,16}$/.test(ROOM)) return;
  var API = String(P.get('api') || '').replace(/\/+$/, '');
  var NAME = String(P.get('name') || 'ゲスト').slice(0, 20);
  var NEWMODE = P.get('new') === 'pick' ? 'pick' : 'blank';
  var CID = 'c' + Array.from(crypto.getRandomValues(new Uint8Array(9))).map(function (b) { return b.toString(36).padStart(2, '0'); }).join('');
  var MARK = 'twc-collab';                       // リモートの操作を再生している間の、印（自分の操作と区別して、送り返さない）
  var WHITELIST = { create: 1, delete: 1, change: 1, move: 1, var_create: 1, var_delete: 1, var_rename: 1, comment_create: 1, comment_change: 1, comment_move: 1, comment_delete: 1 };

  var ready = false, loading = false;
  var appliedSeq = 0, ln = 0, queue = [], sending = false;
  var buffer = [], donor = '', donorOwn = 0;
  var peers = [], es = null, failures = 0, closedByUs = false;
  var vmRef = function () { return window.__scaf && window.__scaf.vm; };
  var pres = {};                                 // 他の人の、カーソル・見ているスプライト・選んでいるブロック

  // ---------- 表示（上の小さなバー） ----------
  // 編集画面を閉じるボタンは、隠す（退出は、下のバーから）
  var hide = document.createElement('style');
  hide.textContent = '#closeInspectorButton{display:none!important}';
  document.head.appendChild(hide);
  var bar = document.createElement('div');
  bar.id = 'twc-co-bar';
  bar.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:10px;align-items:center;max-width:min(94vw,860px);padding:7px 8px 7px 14px;border-radius:999px;background:rgba(20,30,50,.92);color:#fff;font:600 13px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)';
  bar.innerHTML = '<span id="twc-co-dot" style="width:9px;height:9px;border-radius:50%;background:#f5a623;flex:none"></span><span id="twc-co-text" title=\"ブロック・スプライト・コスチューム・音の編集が、みんなに同期されます\" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">接続中…</span><button id="twc-co-link" type="button" style="flex:none;border:0;border-radius:999px;padding:6px 12px;background:#4d97ff;color:#fff;font:700 12px system-ui;cursor:pointer">リンク</button><button id="twc-co-exit" type="button" style="flex:none;border:0;border-radius:999px;padding:6px 12px;background:#ff5b5b;color:#fff;font:700 12px system-ui;cursor:pointer">退出</button>';
  function mountBar() { if (document.body && !bar.isConnected) document.body.appendChild(bar); }
  if (document.body) mountBar(); else document.addEventListener('DOMContentLoaded', mountBar);
  var statusMsg = '';
  var escH = function (x) { return String(x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var TAB_JA = { scripts: 'コード', variables: '変数', costumes: 'コスチューム', sounds: '音' };
  function whereText(t, tab) {
    if (!t) return '';
    return (t.s ? 'ステージ' : (t.n || '?')) + (tab && tab !== 'scripts' ? ' · ' + (t.s && tab === 'costumes' ? '背景' : TAB_JA[tab] || '') : '');
  }
  function paint() {
    var t = document.getElementById('twc-co-text'), d = document.getElementById('twc-co-dot');
    if (!t) return;
    if (statusMsg) { t.style.cssText = 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'; t.textContent = statusMsg; d.style.background = '#f5a623'; return; }
    t.style.cssText = 'min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:3px 12px;line-height:1.35';
    var list = peers.length ? peers : [{ cid: CID, name: NAME }];
    t.innerHTML = '<span>共同編集 · ' + list.length + '人</span>' + list.map(function (p) {
      var me = p.cid === CID, pr = me ? myLoc() : pres[p.cid], loc = pr ? whereText(pr.t, pr.tab) : '';
      return '<span style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap"><i style="width:9px;height:9px;border-radius:50%;background:' + colorOf(p.cid) + ';display:inline-block"></i>' +
        escH(p.name) + (me ? '(あなた)' : '') + (loc ? '<span style="opacity:.7;font-weight:500">' + escH(loc) + '</span>' : '') + '</span>';
    }).join('');
    d.style.background = '#38d26b';
  }
  function status(s) { statusMsg = s || ''; paint(); }
  bar.addEventListener('click', function (e) {
    if (e.target && e.target.id === 'twc-co-link') {
      try { parent.postMessage({ twc: 'collab-link' }, '*'); } catch (_) {}
      e.target.textContent = 'コピーしました'; setTimeout(function () { e.target.textContent = 'リンク'; }, 1500);
      return;
    }
    if (e.target && e.target.id === 'twc-co-exit') { leave(); try { parent.postMessage({ twc: 'collab-exit' }, '*'); } catch (_) {} }
  });

  // ---------- サーバーとの通信 ----------
  function url(p, q) { return API + '/api/collab/' + p + (q ? '?' + q : ''); }
  function jpost(p, obj) {
    return fetch(url(p), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
  }
  function leave() {
    closedByUs = true;
    try { if (es) es.close(); } catch (_) {}
    try { fetch(url('leave'), { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room: ROOM, cid: CID }) }); } catch (_) {}
  }
  window.addEventListener('pagehide', leave);

  function connect() {
    if (closedByUs) return;
    var q = 'room=' + ROOM + '&cid=' + CID + '&name=' + encodeURIComponent(NAME) + (ready ? '&since=' + appliedSeq : '');
    es = new EventSource(url('stream', q));
    es.addEventListener('open', function () { failures = 0; });
    es.addEventListener('hello', function (ev) { onHello(JSON.parse(ev.data)); });
    es.addEventListener('join', function (ev) { var d = JSON.parse(ev.data); peers = peers.filter(function (p) { return p.cid !== d.cid; }).concat([d]); paint(); });
    es.addEventListener('left', function (ev) { var d = JSON.parse(ev.data); peers = peers.filter(function (p) { return p.cid !== d.cid; }); delete pres[d.cid]; paint(); drawPres(); });
    es.addEventListener('op', function (ev) { onOp(JSON.parse(ev.data)); });
    es.addEventListener('presence', function (ev) { onPresence(JSON.parse(ev.data)); });
    es.addEventListener('snap_req', function (ev) { donate(JSON.parse(ev.data)); });
    es.addEventListener('snap_ready', function (ev) { receiveSnapshot(JSON.parse(ev.data)); });
    es.addEventListener('snap_fail', function () { status('他の人から、プロジェクトを受け取れませんでした。いったん退出して、入り直してください'); });
    es.addEventListener('resync', function () { status('つなぎ直しに失敗しました。いったん退出して、入り直してください'); });
    es.onerror = function () {
      try { es.close(); } catch (_) {}
      if (closedByUs) return;
      failures++;
      if (failures > 12) { status('サーバーにつなげません。あとでもう一度、入り直してください'); return; }
      if (ready) status('つなぎ直しています…');
      setTimeout(connect, Math.min(8000, 1000 * failures));
    };
  }

  function onHello(d) {
    peers = (d.peers || []).slice();
    if (!peers.some(function (p) { return p.cid === CID; })) peers.push({ cid: CID, name: NAME });
    paint();
    if (d.resumed) { status(''); flush(); return; }
    if (ready || loading) return;
    if (d.first) { appliedSeq = d.seq || 0; startFirst(); }
    else status('他の人から、いまのプロジェクトを受け取っています…');
  }

  // ---------- プロジェクトを用意する ----------
  // 空のプロジェクト（青い丸のスプライトが1つ）
  var BLANK_B64 = 'UEsDBBQAAAAIAKaFkV2r+80dywEAAEEEAAAMAAAAcHJvamVjdC5qc29uxZPNjtMwFIVfxfK6VEmbNCHbkUZCQmLRWYAQixv7NkTjn8q+CS1VN9MNb8ALsOEReJ6+CLKTdjIIiZkVq+gc51wf+0sOnMA1SJ5X7OOBt35N0CCvGLkOZ4wb0EHxwZ4x3oNroVYYAofjjHHVerqK2lmQAqaOsuL+qoTVGs3jquicQ0M31lMXN0riS1GNlcB7pDcylNiIusyzlcgTTFOZLRZ1UW5knuMykwUWsd+lcA3iXjq7TYOpZY47es6Iue+bkJBAcGudhpgaTWcJqLXmBg2hez/Wfep+CO7x04xxbzsj4yGC6q0aTpgmIaRgj+6dk+jGKYR6a3nFVkH0rUR758D4LTg0Ys8rll8X1gQUz2gNj8kd3dn1FlF8fgum6QaAplPqOGNTphtQfgr1/PDrfPp+Pv08P/w4n76l/5vvApKslKnAYrWp6yVsClGIpMRVWpSFwHrKdxzyB95/TXgh3qz8K9+sfCHgNKLzba0mv9ZuvI79+PTt18e4bB2KsCuv2OtoOGgaGAZcOF6arWkffQ5KMXChFo8NtTUtWXftiDtC41trro5GggCLe9R97MqX82SexE9BB5nMF4OEBk28LvoiXgmrFNT8ePwNUEsDBBQAAAAIAKaFkV3PFW0magAAAJAAAAAkAAAAZmNiODU0NmM1MGUxMWQ0MjJiNzhmZDU1ZTM0ZDdlN2Uuc3ZnbYsxDsMgDAC/YnkPxnQiChn6liKwmkIVEOb5VaOO3U66u62NBCOeTWoJyIYRVB49B3QIOUrK/cIhUe91BlwYFgYHDmG+jtIC5t7fK5GqGr2ZeiZy1lpqI/2SdR5Snv9C9t7TZXHfvsf+AVBLAwQUAAAACACmhZFdV/Hea9UAAABvAQAAJAAAADJhMDQ4ZDFjZTc2ZmJiM2FmN2M3YzA4ZTYxNzg3Y2ViLnN2Z32Qy27DIBBFf2U0WdcQQ7FdhSyy76KfEGGwUShYQI3z95XrJH0suhp0dTlzNIc0DzDrmGzwEvfVHqHYPo8SO4EwajuMeXvPVpdTWCRSoNAJWLPl3fkkccx5eiGklFIVVoU4kJpSStI84PGgbFROg1ok8hZBXbcZJXKOYKxzEndcdY0xCCnHcNESd4w1TKl78HRz4kh+ARm/AekXUDx4xpg/VVH/X53OeYRe4iujIGp44y00LQgB68et6oPXPxTNt/Dd7/kROOu1Ok8SY/jw/bpgPcfxE1BLAQIUAxQAAAAIAKaFkV2r+80dywEAAEEEAAAMAAAAAAAAAAAAAACAAQAAAABwcm9qZWN0Lmpzb25QSwECFAMUAAAACACmhZFdzxVtJmoAAACQAAAAJAAAAAAAAAAAAAAAgAH1AQAAZmNiODU0NmM1MGUxMWQ0MjJiNzhmZDU1ZTM0ZDdlN2Uuc3ZnUEsBAhQDFAAAAAgApoWRXVfx3mvVAAAAbwEAACQAAAAAAAAAAAAAAIABoQIAADJhMDQ4ZDFjZTc2ZmJiM2FmN2M3YzA4ZTYxNzg3Y2ViLnN2Z1BLBQYAAAAAAwADAN4AAAC4AwAAAAA=';
  function blankBytes() { var bin = atob(BLANK_B64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }

  async function startFirst() {
    if (NEWMODE === 'blank') {
      loading = true; status('空のプロジェクトを用意しています…');
      try { await window.__twLoadProject(blankBytes(), '共同編集'); } catch (e) { status('プロジェクトを用意できませんでした: ' + (e && e.message || e)); loading = false; return; }
      loading = false; becomeReady();
    } else {
      status('「SB3を開く」か、URLの読み込みで、プロジェクトを開いてください。開くと、共同編集が始まります');
      var t = setInterval(function () {
        var b = document.getElementById('inspectButton');
        if (b && !b.disabled) { clearInterval(t); becomeReady(); }
      }, 400);
    }
  }

  async function receiveSnapshot(d) {
    if (ready || loading) return;
    loading = true; status('プロジェクトを読み込んでいます…');
    try {
      var r = await fetch(url('snapshot', 'req=' + d.req));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var buf = await r.arrayBuffer();
      donor = d.donor; donorOwn = Number(d.own) || 0;
      appliedSeq = Number(d.seq) || 0;
      await window.__twLoadProject(buf, '共同編集');
    } catch (e) { loading = false; status('プロジェクトを読み込めませんでした: ' + (e && e.message || e)); return; }
    loading = false; becomeReady();
  }

  function becomeReady() {
    ready = true; status('');
    try { window.__twOpenInspector(); } catch (e) { console.warn(e); }
    startWatch();
    hookVm();
    // 読み込み中に届いた操作を、順番に再生する
    var b = buffer.slice().sort(function (a, c) { return a.seq - c.seq; }); buffer = [];
    b.forEach(applyRecord);
    flush();
  }

  // ---------- 自分の操作を送る ----------
  function serialize(e) {
    var j = e.toJson();
    if (e.type === 'move') {
      j.oldParentId = e.oldParentId; j.oldInputName = e.oldInputName;
      if (e.oldCoordinate) j.oldCoordinate = Math.round(e.oldCoordinate.x) + ',' + Math.round(e.oldCoordinate.y);
    }
    if (e.type === 'create' && !j.ids) j.ids = e.ids;
    // 数字などの入力欄（影ブロック）は、プロジェクトを保存・読み込みすると、IDが付け替わる。
    // そこで、影ブロックの変更は「親のブロックの、何番目の入力欄か」で相手に伝える
    if (e.type === 'change') {
      try {
        var blk = e.getEventWorkspace_().getBlockById(e.blockId), par = blk && blk.isShadow() && blk.getParent();
        if (par) {
          var inp = par.inputList.filter(function (i) { return i.connection && i.connection.targetBlock() === blk; })[0];
          if (inp) j.sh = { p: par.id, i: inp.name };
        }
      } catch (_) {}
    }
    return j;
  }
  function targetKey(tg) { return tg.isStage ? { s: 1, n: '' } : { s: 0, n: tg.sprite && tg.sprite.name }; }
  function findTarget(t) {
    var vm = vmRef(); if (!vm || !t) return null;
    if (t.s) return vm.runtime.getTargetForStage();
    return vm.runtime.targets.filter(function (x) { return !x.isStage && x.isOriginal && x.sprite && x.sprite.name === t.n; })[0] || null;
  }

  function onLocalEvent(e) {
    if (!ready || e.isUi || !WHITELIST[e.type] || e.group === MARK) return;
    var tg = window.__twxTarget && window.__twxTarget();
    if (!tg) return;
    var j; try { j = serialize(e); } catch (_) { return; }
    queue.push({ ln: ++ln, t: targetKey(tg), e: j });
    flush();
  }

  var flushTimer = 0;
  function flush() {
    if (flushTimer || !ready) return;
    flushTimer = setTimeout(async function () {
      flushTimer = 0;
      if (sending || !queue.length) return;
      sending = true;
      queue = queue.filter(function (q) { return !q.skip; });
      var batch = [];
      for (var qi = 0; qi < queue.length && batch.length < 50 && !queue[qi].pending; qi++) batch.push({ ln: queue[qi].ln, t: queue[qi].t, e: queue[qi].e });
      if (!batch.length) { sending = false; return; }
      try {
        var r = await jpost('op', { room: ROOM, cid: CID, ops: batch });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        queue.splice(0, batch.length);
        failures = 0;
      } catch (_) { sending = false; setTimeout(flush, 1200); return; }
      sending = false;
      if (queue.length && !queue[0].pending) flush();
    }, 40);
  }

  // いま見ているブロックの画面に、自分の送信用の耳を付ける（画面が作り直されたら、付け直す）
  var watching = null;
  function startWatch() {
    setInterval(function () {
      var ws = window.__inspWS;
      if (ws && ws !== watching && ws.addChangeListener) {
        watching = ws;
        if (!ws.__twcCo) { ws.__twcCo = true; ws.addChangeListener(onLocalEvent); }
      }
    }, 250);
  }

  // ---------- 相手の操作を再生する ----------
  function onOp(rec) {
    if (!ready) { buffer.push(rec); return; }
    applyRecord(rec);
  }
  var applyQ = [], draining = false;
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function applyRecord(rec) {
    if (rec.seq <= appliedSeq) return;
    appliedSeq = rec.seq;
    if (rec.cid === CID) return;                                   // 自分の操作は、すでに画面に出ている
    if (rec.cid === donor && rec.ln <= donorOwn) return;           // もらったプロジェクトに、すでに入っている
    applyQ.push(rec);
    drain();
  }
  // ブロックの画面が（スプライトの切り替えなどで）作り直されている最中は、終わるまで待つ。順番は崩さない
  function wsBusy(tg) {
    var vm = vmRef(), ws = window.__inspWS;
    if (!ws || !window.__twxTarget || window.__twxTarget() !== tg) return false;
    return !(ws.listeners_ && vm && ws.listeners_.indexOf(vm.blockListener) >= 0);
  }
  async function drain() {
    if (draining) return;
    draining = true;
    try {
      while (applyQ.length) {
        var rec = applyQ[0];
        if (rec.e && rec.e.type === 'vm') {
          applyQ.shift();
          if (window.__twcDebug) console.log('[collab] vm', JSON.stringify(rec.e));
          try { await applyVm(rec.e); } catch (e) { console.warn('[collab] 操作を再生できませんでした', e, rec); }
          continue;
        }
        var tg = findTarget(rec.t);
        if (tg && wsBusy(tg)) { await sleep(120); continue; }
        applyQ.shift();
        if (window.__twcDebug) console.log('[collab] op', JSON.stringify(rec));
        try { applyOp(rec); } catch (e) { console.warn('[collab] 操作を再生できませんでした', e, rec); }
      }
    } finally { draining = false; }
  }

  function applyOp(rec) {
    var Blockly = window.Blockly, vm = vmRef();
    if (!Blockly || !vm) return;
    var tg = findTarget(rec.t);
    if (!tg) return;
    var shown = window.__inspWS && window.__twxTarget && window.__twxTarget() === tg;
    var j = rec.e;
    if (j.sh) {                                                    // 影ブロックは、親の入力欄から、こちらでのIDを探す
      var pb = tg.blocks._blocks[j.sh.p], inp = pb && pb.inputs && pb.inputs[j.sh.i];
      if (!inp || !inp.shadow) return;
      j = Object.assign({}, j, { blockId: inp.shadow });
    }
    if (shown) {
      var ws = window.__inspWS;
      var ev = Blockly.Events.fromJson(j, ws);
      var prevGroup = Blockly.Events.getGroup(), prevUndo = Blockly.Events.recordUndo;
      Blockly.Events.setGroup(MARK); Blockly.Events.recordUndo = false;
      try { ev.run(true); } finally { Blockly.Events.setGroup(prevGroup || false); Blockly.Events.recordUndo = prevUndo; }
      return;
    }
    // 見ていないスプライト: プロジェクトの中身（VM）だけに反映する
    if ((j.type === 'var_create' || j.type === 'var_delete' || j.type === 'var_rename') && j.isLocal) return;
    var ev2 = Blockly.Events.fromJson(j, { id: 'twc-collab' });
    if (j.type === 'move') {
      ev2.oldParentId = j.oldParentId; ev2.oldInputName = j.oldInputName;
      if (j.oldCoordinate) { var c = String(j.oldCoordinate).split(','); ev2.oldCoordinate = { x: parseFloat(c[0]), y: parseFloat(c[1]) }; }
    }
    tg.blocks.blocklyListen(ev2);
  }

  // ---------- 新しい人に、いまのプロジェクトを渡す ----------
  async function donate(d) {
    if (!ready) return;
    var vm = vmRef(); if (!vm) return;
    for (var w = 0; w < 60 && (queue.some(function (q) { return q.pending; }) || applyQ.length || draining); w++) await sleep(100);   // 追加中のスプライトなどが終わるまで待つ
    var seq = appliedSeq, own = ln, zip, origToJSON = vm.toJSON;
    // ブロックのIDを、そのまま残して保存する（ふつうの保存は、IDを短く付け替えてしまい、相手の操作が合わなくなる）
    vm.toJSON = function (t, A) { return origToJSON.call(this, t, Object.assign({}, A, { allowOptimization: false })); };
    try { zip = vm._saveProjectZip(); } catch (e) { console.warn(e); return; } finally { vm.toJSON = origToJSON; }
    try {
      var data = await zip.generateAsync({ type: 'arraybuffer', mimeType: 'application/x.scratch.sb3' });
      await fetch(url('snapshot', 'room=' + ROOM + '&cid=' + CID + '&req=' + d.req + '&seq=' + seq + '&own=' + own), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: data });
    } catch (e) { console.warn('[collab] プロジェクトを渡せませんでした', e); }
  }

  // ===================== スプライト・コスチューム・音の同期 =====================
  // アプリが呼ぶVMの関数を、包んで、呼ばれたら相手にも伝える。相手側では、包む前の関数を、直接呼ぶ（送り返さないため）
  var ORIG = {}, depth = 0, hooked = false, uploaded = {}, assetCache = {};
  var rand = function () { return Array.from(crypto.getRandomValues(new Uint8Array(6))).map(function (b) { return b.toString(16).padStart(2, '0'); }).join(''); };

  function reserve(build) {           // 送る順番を、いまの位置に確保しておき、中身は、素材の送信が終わってから入れる
    var ent = { ln: ++ln, t: null, e: null, pending: true };
    queue.push(ent);
    Promise.resolve().then(build).then(function (e) { if (e) ent.e = e; else ent.skip = true; },
      function (err) { console.warn('[collab] 送れませんでした', err); ent.skip = true; })
      .then(function () { ent.pending = false; flush(); });
  }
  async function putAsset(key, bytes) {
    if (uploaded[key]) return;
    var last;
    for (var k = 0; k < 3; k++) {
      try {
        var r = await fetch(url('asset', 'room=' + ROOM + '&cid=' + CID + '&key=' + encodeURIComponent(key)), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes });
        if (r.ok) { uploaded[key] = 1; return; }
        last = new Error('HTTP ' + r.status);
        if (r.status === 413) break;
      } catch (e) { last = e; }
      await sleep(400);
    }
    throw last;
  }
  async function getAsset(key) {
    if (assetCache[key]) return assetCache[key];
    var last;
    for (var k = 0; k < 4; k++) {
      try {
        var r = await fetch(url('asset', 'room=' + ROOM + '&key=' + encodeURIComponent(key)));
        if (r.ok) return (assetCache[key] = new Uint8Array(await r.arrayBuffer()));
        last = new Error('HTTP ' + r.status);
      } catch (e) { last = e; }
      await sleep(500);
    }
    throw last;
  }
  var sprites = function () { return vmRef().runtime.targets.filter(function (x) { return x.isOriginal && !x.isStage; }); };
  var byId = function (id) { return vmRef().runtime.getTargetById(id); };
  var info = function (x, snd) {
    var o = { name: x.name, dataFormat: x.dataFormat, md5ext: x.md5 || (x.assetId + '.' + x.dataFormat) };
    if (snd) { o.rate = x.rate; o.sampleCount = x.sampleCount; } else { o.rcx = x.rotationCenterX; o.rcy = x.rotationCenterY; o.res = x.bitmapResolution; }
    return o;
  };
  async function sendAsset(x) {
    var bytes = x.asset && x.asset.data;
    if (!bytes) throw new Error('素材のデータがありません');
    await putAsset(info(x).md5ext, bytes);
  }
  async function exportSpriteBytes(tg) {
    var vm = vmRef(), o = vm.toJSON, p;
    vm.toJSON = function (t, A) { return o.call(this, t, Object.assign({}, A, { allowOptimization: false })); };   // ブロックのIDを残す
    try { p = vm.exportSprite(tg.id, 'arraybuffer'); } finally { vm.toJSON = o; }
    return new Uint8Array(await p);
  }
  function newSpritesSince(before) { return sprites().filter(function (x) { return before.indexOf(x) < 0; }); }
  function spriteAdded(before) {
    return async function () {
      var items = [], list = newSpritesSince(before);
      for (var i = 0; i < list.length; i++) {
        var key = 'spr-' + rand() + '.sprite3';
        await putAsset(key, await exportSpriteBytes(list[i]));
        items.push({ key: key, name: list[i].sprite.name });
      }
      return items.length ? { type: 'vm', k: 'spr_add', items: items } : null;
    };
  }
  var costumesOf = function (tg) { return tg.sprite.costumes; };
  var soundsOf = function (tg) { return tg.sprite.sounds; };

  function hookVm() {
    var vm = vmRef(); if (!vm || hooked) return;
    hooked = true;
    function wrap(name, make) {
      var o = vm[name]; if (typeof o !== 'function') return;
      ORIG[name] = o;
      vm[name] = function () {
        var args = arguments, self = this;
        if (depth > 0 || !ready) return o.apply(self, args);
        var pre = null; try { pre = make.call(self, args); } catch (_) {}
        depth++; var r; try { r = o.apply(self, args); } finally { depth--; }
        if (pre) { var after = Promise.resolve(r); reserve(function () { return after.then(function (res) { return pre(res); }); }); }
        return r;
      };
    }
    // --- スプライト ---
    wrap('addSprite', function () { return spriteAdded(sprites()); });
    wrap('duplicateSprite', function () { return spriteAdded(sprites()); });
    wrap('renameSprite', function (a) {
      var tg = byId(a[0]), old = tg && tg.sprite && tg.sprite.name; if (!tg || tg.isStage) return null;
      return function () { return tg.sprite.name !== old ? { type: 'vm', k: 'spr_ren', n: old, to: tg.sprite.name } : null; };
    });
    wrap('reorderTarget', function () { return function () { return { type: 'vm', k: 'spr_order', names: sprites().map(function (x) { return x.sprite.name; }) }; }; });
    (function () {   // 削除は、「取り消し」で戻したときも、相手に伝える
      var o = vm.deleteSprite; if (typeof o !== 'function') return; ORIG.deleteSprite = o;
      vm.deleteSprite = function (id) {
        var tg = byId(id), name = tg && tg.sprite && tg.sprite.name;
        if (depth > 0 || !ready || !tg || tg.isStage) return o.apply(this, arguments);
        var restore; depth++; try { restore = o.apply(this, arguments); } finally { depth--; }
        reserve(function () { return { type: 'vm', k: 'spr_del', n: name }; });
        if (typeof restore !== 'function') return restore;
        return function () {
          var before = sprites(), rr = restore.apply(this, arguments);
          var after = Promise.resolve(rr); reserve(function () { return after.then(spriteAdded(before)); });
          return rr;
        };
      };
    })();
    // --- コスチューム（背景も同じ） ---
    wrap('addCostume', function (a) {
      var tg = a[2] ? byId(a[2]) : vm.editingTarget; if (!tg) return null;
      var n = costumesOf(tg).length;
      return async function () {
        var cs = costumesOf(tg); if (cs.length <= n) return null;
        var c = cs[cs.length - 1]; await sendAsset(c);
        return { type: 'vm', k: 'cos_add', t: targetKey(tg), c: info(c) };
      };
    });
    wrap('renameCostume', function (a) { var tg = vm.editingTarget, i = a[0], to = a[1], t = targetKey(tg); return function () { return { type: 'vm', k: 'cos_ren', t: t, i: i, to: costumesOf(tg)[i] ? costumesOf(tg)[i].name : to }; }; });
    wrap('reorderCostume', function (a) { var tg = byId(a[0]), t = targetKey(tg), i = a[1], j = a[2]; return function () { return { type: 'vm', k: 'cos_order', t: t, i: i, j: j }; }; });
    wrap('duplicateCostume', function (a) { var tg = vm.editingTarget, t = targetKey(tg), i = a[0]; return function () { return { type: 'vm', k: 'cos_dup', t: t, i: i }; }; });
    ['updateSvg', 'updateBitmap'].forEach(function (nm) {
      wrap(nm, function (a) {
        var tg = vm.editingTarget, i = a[0], t = targetKey(tg);
        return async function () { var c = costumesOf(tg)[i]; if (!c) return null; await sendAsset(c); return { type: 'vm', k: 'cos_set', t: t, i: i, c: info(c) }; };
      });
    });
    // 削除は、「取り消し（復元）」で戻したときも、相手に伝える（復元は、いちばん後ろに戻る）
    ['Costume', 'Sound'].forEach(function (K) {
      var nm = 'delete' + K, snd = K === 'Sound', o = vm[nm]; if (typeof o !== 'function') return; ORIG[nm] = o;
      var listOf = snd ? soundsOf : costumesOf;
      vm[nm] = function (i) {
        var tg = vm.editingTarget;
        if (depth > 0 || !ready || !tg) return o.apply(this, arguments);
        var t = targetKey(tg), restore;
        depth++; try { restore = o.apply(this, arguments); } finally { depth--; }
        reserve(function () { return { type: 'vm', k: snd ? 'snd_del' : 'cos_del', t: t, i: i }; });
        if (typeof restore !== 'function') return restore;
        return function () {
          var n = listOf(tg).length, rr;
          depth++; try { rr = restore.apply(this, arguments); } finally { depth--; }
          reserve(async function () {
            var l = listOf(tg); if (l.length <= n) return null;
            var c = l[l.length - 1]; await sendAsset(c);
            return { type: 'vm', k: snd ? 'snd_add' : 'cos_add', t: t, c: info(c, snd) };
          });
          return rr;
        };
      };
    });
    // --- 音 ---
    wrap('addSound', function (a) {
      var tg = a[1] ? byId(a[1]) : vm.editingTarget; if (!tg) return null;
      var n = soundsOf(tg).length;
      return async function () {
        var ss = soundsOf(tg); if (ss.length <= n) return null;
        var c = ss[ss.length - 1]; await sendAsset(c);
        return { type: 'vm', k: 'snd_add', t: targetKey(tg), c: info(c, true) };
      };
    });
    wrap('renameSound', function (a) { var tg = vm.editingTarget, i = a[0], to = a[1], t = targetKey(tg); return function () { return { type: 'vm', k: 'snd_ren', t: t, i: i, to: soundsOf(tg)[i] ? soundsOf(tg)[i].name : to }; }; });
    wrap('reorderSound', function (a) { var tg = byId(a[0]), t = targetKey(tg), i = a[1], j = a[2]; return function () { return { type: 'vm', k: 'snd_order', t: t, i: i, j: j }; }; });
    wrap('duplicateSound', function (a) { var tg = vm.editingTarget, t = targetKey(tg), i = a[0]; return function () { return { type: 'vm', k: 'snd_dup', t: t, i: i }; }; });
    wrap('updateSoundBuffer', function (a) {
      var tg = vm.editingTarget, i = a[0], t = targetKey(tg);
      return async function () { var c = soundsOf(tg)[i]; if (!c) return null; await sendAsset(c); return { type: 'vm', k: 'snd_set', t: t, i: i, c: info(c, true) }; };
    });
  }


  // ===================== 他の人のカーソルと、いま誰がどこを触っているか =====================
  var COLORS = ['#e5484d', '#2f80ed', '#12a150', '#e08a00', '#8e4ec6', '#0e9aa7', '#d6409f', '#6e7b8b'];
  function colorOf(cid) { var h = 0; for (var i = 0; i < cid.length; i++) h = (h * 31 + cid.charCodeAt(i)) >>> 0; return COLORS[h % COLORS.length]; }
  var selBtn = function () { return document.querySelector('#inspectorTargets .inspector-target-button.is-selected'); };
  function viewTarget() { var b = selBtn(), vm = vmRef(); return b && vm ? vm.runtime.getTargetById(b.dataset.twId) : null; }
  function viewTab() { var a = document.querySelector('#inspectorBackdrop [data-inspector-tab].is-active'); return a ? a.dataset.inspectorTab : ''; }
  function myLoc() { var tg = viewTarget(); return { t: tg ? targetKey(tg) : null, tab: viewTab() }; }
  function sameT(a, b) { return !!a && !!b && !!a.s === !!b.s && (a.s || a.n === b.n); }
  function wsView() {       // いま見ているブロックの画面の、位置の情報
    var ws = window.__inspWS; if (!ws || !ws.getParentSvg || !ws.getCanvas) return null;
    try {
      var svg = ws.getParentSvg(), r = svg.getBoundingClientRect(), m = ws.getCanvas().getScreenCTM();
      if (!m || r.width < 10 || r.height < 10) return null;
      return { ws: ws, r: r, m: m };
    } catch (_) { return null; }
  }
  var lastMouse = null, presSig = '', presAt = 0, presBusy = false, presTimer = 0;
  function myPresence() {
    var loc = myLoc(), p = { t: loc.t, tab: loc.tab, x: null, y: null, sel: '' };
    var v = wsView();
    if (v && loc.tab === 'scripts' && sameT(loc.t, window.__twxTarget && window.__twxTarget() ? targetKey(window.__twxTarget()) : null)) {
      if (lastMouse && lastMouse.x >= v.r.left && lastMouse.x <= v.r.right && lastMouse.y >= v.r.top && lastMouse.y <= v.r.bottom && performance.now() - lastMouse.at < 6000) {
        var inv = v.m.inverse();
        p.x = Math.round((inv.a * lastMouse.x + inv.c * lastMouse.y + inv.e) * 10) / 10;
        p.y = Math.round((inv.b * lastMouse.x + inv.d * lastMouse.y + inv.f) * 10) / 10;
      }
      try { var sb = window.Blockly && window.Blockly.selected; if (sb && sb.workspace === v.ws && sb.id) p.sel = String(sb.id); } catch (_) {}
    }
    return p;
  }
  async function sendPres(force) {
    if (!ready || closedByUs || presBusy) return;
    var p = myPresence(), sig = JSON.stringify(p), now = performance.now();
    if (!force && sig === presSig && now - presAt < 4000) return;      // 変わっていなければ、4秒に1回だけ「いるよ」と送る
    presBusy = true; presSig = sig; presAt = now;
    try { await jpost('presence', { room: ROOM, cid: CID, p: p }); } catch (_) {}
    presBusy = false;
  }
  function presSoon() { if (presTimer) return; presTimer = setTimeout(function () { presTimer = 0; sendPres(false); }, 70); }
  document.addEventListener('pointermove', function (e) { lastMouse = { x: e.clientX, y: e.clientY, at: performance.now() }; if (ready) presSoon(); }, true);
  document.addEventListener('pointerleave', function () { lastMouse = null; presSoon(); }, true);
  setInterval(function () { if (ready && !document.hidden) { sendPres(false); paintIfMoved(); } }, 300);

  function onPresence(d) {
    if (!d || d.cid === CID) return;
    pres[d.cid] = { name: d.name, t: d.t, x: d.x, y: d.y, sel: d.sel, tab: d.tab, at: Date.now() };
    paintIfMoved(); drawPres();
  }
  var barSig = '';
  function paintIfMoved() {       // 場所の表示は、誰かが動いたときだけ描き直す
    var me = myLoc(), sig = JSON.stringify([me, peers.map(function (p) { var r = pres[p.cid]; return r ? [p.cid, r.t, r.tab] : p.cid; })]);
    if (sig !== barSig) { barSig = sig; paint(); markSprites(); }
  }

  // 画面に、他の人のカーソルと、選んでいるブロックの枠を出す
  var layer = null, curEls = {}, selEls = {}, raf = 0;
  var CURSOR_SVG = '<svg width="16" height="20" viewBox="0 0 16 20" style="display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))"><path d="M1.5 1.2 L1.5 15.2 L5.2 11.7 L8 18.2 L10.6 17.1 L7.8 10.7 L13 10.7 Z" fill="COLOR" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  function ensureLayer() {
    if (layer && layer.isConnected) return layer;
    layer = document.createElement('div'); layer.id = 'twc-co-layer';
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483050;overflow:hidden';
    var st = document.createElement('style');
    st.textContent = '.twc-co-cur{position:absolute;left:0;top:0;transition:transform .09s linear,opacity .15s;will-change:transform}' +
      '.twc-co-tag{position:absolute;left:13px;top:15px;padding:1px 7px;border-radius:9px;color:#fff;font:700 11px/1.5 system-ui,sans-serif;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.3)}' +
      '.twc-co-sel{position:absolute;box-sizing:border-box;border-radius:6px;transition:left .08s,top .08s,width .08s,height .08s}' +
      '.twc-co-sel b{position:absolute;left:-2px;bottom:100%;padding:0 6px;border-radius:6px 6px 6px 0;color:#fff;font:700 10px/1.5 system-ui,sans-serif;white-space:nowrap}' +
      '.twc-co-sd{position:absolute;right:3px;top:3px;display:flex;gap:2px;pointer-events:none}.twc-co-sd i{width:9px;height:9px;border-radius:50%;border:1.5px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.18)}';
    layer.appendChild(st);
    (document.body || document.documentElement).appendChild(layer);
    return layer;
  }
  function drawPres() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      var now = Date.now(), ids = Object.keys(pres);
      ids.forEach(function (c) { if (now - pres[c].at > 20000) delete pres[c]; });     // 20秒、何も届かなければ、いなくなったとみなす
      ids = Object.keys(pres);
      var v = wsView(), tgt = window.__twxTarget && window.__twxTarget(), mine = tgt ? targetKey(tgt) : null, here = v && viewTab() === 'scripts' && mine;
      var L = ensureLayer(), seenC = {}, seenS = {};
      if (here) ids.forEach(function (c) {
        var r = pres[c]; if (!sameT(r.t, mine) || r.tab !== 'scripts') return;
        var col = colorOf(c);
        if (r.x != null && r.y != null) {
          var sx = v.m.a * r.x + v.m.c * r.y + v.m.e, sy = v.m.b * r.x + v.m.d * r.y + v.m.f;
          if (sx >= v.r.left && sx <= v.r.right && sy >= v.r.top && sy <= v.r.bottom) {
            var el = curEls[c];
            if (!el) { el = curEls[c] = document.createElement('div'); el.className = 'twc-co-cur'; el.innerHTML = CURSOR_SVG.replace('COLOR', col) + '<span class="twc-co-tag" style="background:' + col + '"></span>'; el.lastChild.textContent = r.name; L.appendChild(el); }
            else if (el.lastChild.textContent !== r.name) el.lastChild.textContent = r.name;
            el.style.transform = 'translate(' + Math.round(sx) + 'px,' + Math.round(sy) + 'px)'; el.style.opacity = '1'; seenC[c] = 1;
          }
        }
        if (r.sel) {
          var blk = null; try { blk = v.ws.getBlockById(r.sel); } catch (_) {}
          var path = blk && (blk.svgPath_ || blk.getSvgRoot && blk.getSvgRoot());
          if (path && blk.isShadow && !blk.isShadow()) {
            var b = path.getBoundingClientRect();
            if (b.width > 0 && b.right > v.r.left && b.left < v.r.right && b.bottom > v.r.top && b.top < v.r.bottom) {
              var se = selEls[c];
              if (!se) { se = selEls[c] = document.createElement('div'); se.className = 'twc-co-sel'; se.style.border = '2px solid ' + col; se.innerHTML = '<b style="background:' + col + '"></b>'; se.firstChild.textContent = r.name; L.appendChild(se); }
              se.style.left = (b.left - 2) + 'px'; se.style.top = (b.top - 2) + 'px'; se.style.width = (b.width + 4) + 'px'; se.style.height = (b.height + 4) + 'px'; seenS[c] = 1;
            }
          }
        }
      });
      Object.keys(curEls).forEach(function (c) { if (!seenC[c]) { curEls[c].remove(); delete curEls[c]; } });
      Object.keys(selEls).forEach(function (c) { if (!seenS[c]) { selEls[c].remove(); delete selEls[c]; } });
      if (ids.length || Object.keys(curEls).length) drawPres();      // 誰かいる間は、自分が画面を動かしても、カーソルがついてくるように、毎フレーム合わせる
    });
  }
  // スプライト一覧に、そのスプライトを見ている人の色の点を付ける
  var sprMo = null, sprTimer = 0;
  function markSprites() {
    var side = document.getElementById('inspectorTargets'); if (!side) return;
    side.querySelectorAll('.twc-co-sd').forEach(function (x) { x.remove(); });
    var by = {};
    Object.keys(pres).forEach(function (c) { var r = pres[c], tg = r.t && findTarget(r.t); if (tg) (by[tg.id] = by[tg.id] || []).push({ c: c, name: r.name }); });
    Object.keys(by).forEach(function (id) {
      var btn = side.querySelector('.inspector-target-button[data-tw-id="' + String(id).replace(/"/g, '') + '"]'); if (!btn) return;
      if (getComputedStyle(btn).position === 'static') btn.style.position = 'relative';
      var box = document.createElement('span'); box.className = 'twc-co-sd'; box.title = by[id].map(function (x) { return x.name; }).join('、');
      by[id].slice(0, 4).forEach(function (x) { var i = document.createElement('i'); i.style.background = colorOf(x.c); box.appendChild(i); });
      btn.appendChild(box);
    });
  }
  setInterval(function () {      // スプライト一覧が作り直されたら、点を付け直す
    var side = document.getElementById('inspectorTargets');
    if (!side || sprMo) return;
    sprMo = new MutationObserver(function () { clearTimeout(sprTimer); sprTimer = setTimeout(markSprites, 60); });
    sprMo.observe(side, { childList: true });
    markSprites();
  }, 1000);
  window.addEventListener('resize', function () { drawPres(); });

  // ---------- 相手の、スプライト・コスチューム・音の操作を再生する ----------
  function withEditing(tg, fn) {      // VMの関数は「いま編集中のスプライト」に作用するので、一瞬だけ差し替える（画面の選択は動かさない）
    var vm = vmRef(), prev = vm.editingTarget;
    vm.editingTarget = tg;
    try { return fn(); } finally { vm.editingTarget = prev; }
  }
  async function withEditingAsync(tg, fn) {   // 複製のように、あとから続きの処理が走るものは、終わるまで差し替えたままにする
    var vm = vmRef(), prev = vm.editingTarget;
    vm.editingTarget = tg;
    try { return await fn(); } finally { vm.editingTarget = prev; }
  }
  function makeAsset(snd, fmt, bytes) {
    var st = vmRef().runtime.storage, AT = st.AssetType;
    var type = snd ? AT.Sound : (fmt === 'svg' ? AT.ImageVector : AT.ImageBitmap);
    var a = st.createAsset(type, fmt, bytes, null, true);
    try { st.cache(type, fmt, bytes, a.assetId); } catch (_) {}
    return a;
  }
  async function costumeObj(c, snd) {
    var bytes = await getAsset(c.md5ext), a = makeAsset(snd, c.dataFormat, bytes);
    var o = { name: c.name, dataFormat: c.dataFormat, asset: a, md5: a.assetId + '.' + c.dataFormat, assetId: a.assetId };
    if (snd) { o.rate = c.rate; o.sampleCount = c.sampleCount; o.format = ''; }
    else { o.rotationCenterX = c.rcx; o.rotationCenterY = c.rcy; o.bitmapResolution = c.res || 1; }
    return o;
  }
  function uiRefresh() {     // 編集画面のスプライト一覧・コスチューム・音の一覧を、最新にする
    var b = document.getElementById('inspectorBackdrop');
    if (!b || b.classList.contains('hidden') || !window.__twRenderInspector) return;
    try { window.__twRenderInspector(); } catch (_) {}
  }
  async function applyVm(e) {
    var vm = vmRef(), rt = vm.runtime, prev = vm.editingTarget, tg;
    if (e.t) { tg = findTarget(e.t); if (!tg) return; }
    switch (e.k) {
      case 'spr_add':
        for (var q = 0; q < e.items.length; q++) {
          var it = e.items[q], before = sprites();
          await ORIG.addSprite.call(vm, await getAsset(it.key));
          var nt = newSpritesSince(before)[0];
          if (nt && nt.sprite.name !== it.name && !sprites().some(function (x) { return x !== nt && x.sprite.name === it.name; })) ORIG.renameSprite.call(vm, nt.id, it.name);
        }
        if (prev && rt.targets.indexOf(prev) >= 0 && vm.editingTarget !== prev) vm.setEditingTarget(prev.id);   // 相手が追加しても、自分の画面は動かさない
        break;
      case 'spr_del': { var d = findTarget({ s: 0, n: e.n }); if (d) { ORIG.deleteSprite.call(vm, d.id); if (prev === d) { var nx = sprites()[0] || rt.getTargetForStage(); if (nx) vm.setEditingTarget(nx.id); } } break; }
      case 'spr_ren': { var r = findTarget({ s: 0, n: e.n }); if (r && !sprites().some(function (x) { return x.sprite.name === e.to; })) ORIG.renameSprite.call(vm, r.id, e.to); break; }
      case 'spr_order': {
        var mine = sprites(), order = e.names.map(function (n) { return mine.filter(function (x) { return x.sprite.name === n; })[0]; }).filter(Boolean);
        mine.forEach(function (x) { if (order.indexOf(x) < 0) order.push(x); });
        var others = rt.targets.filter(function (x) { return !(x.isOriginal && !x.isStage); }), stage = others.filter(function (x) { return x.isStage; }), rest = others.filter(function (x) { return !x.isStage; });
        rt.targets.splice(0, rt.targets.length); Array.prototype.push.apply(rt.targets, stage.concat(order, rest));
        break;
      }
      case 'cos_add': { var co = await costumeObj(e.c); await ORIG.addCostume.call(vm, co.md5, co, tg.id); break; }
      case 'cos_del': withEditing(tg, function () { ORIG.deleteCostume.call(vm, e.i); }); break;
      case 'cos_ren': withEditing(tg, function () { ORIG.renameCostume.call(vm, e.i, e.to); }); break;
      case 'cos_order': ORIG.reorderCostume.call(vm, tg.id, e.i, e.j); break;
      case 'cos_dup': await withEditingAsync(tg, function () { return ORIG.duplicateCostume.call(vm, e.i); }); break;
      case 'cos_set': {   // 新しいのを足して、元の位置に動かし、古いのを消す
        var n = costumesOf(tg).length, o1 = await costumeObj(e.c);
        await ORIG.addCostume.call(vm, o1.md5, o1, tg.id);
        ORIG.reorderCostume.call(vm, tg.id, n, e.i);
        withEditing(tg, function () { ORIG.deleteCostume.call(vm, e.i + 1); });
        break;
      }
      case 'snd_add': { var so = await costumeObj(e.c, true); await ORIG.addSound.call(vm, so, tg.id); break; }
      case 'snd_del': withEditing(tg, function () { ORIG.deleteSound.call(vm, e.i); }); break;
      case 'snd_ren': withEditing(tg, function () { ORIG.renameSound.call(vm, e.i, e.to); }); break;
      case 'snd_order': ORIG.reorderSound.call(vm, tg.id, e.i, e.j); break;
      case 'snd_dup': await withEditingAsync(tg, function () { return ORIG.duplicateSound.call(vm, e.i); }); break;
      case 'snd_set': {
        var m = soundsOf(tg).length, o2 = await costumeObj(e.c, true);
        await ORIG.addSound.call(vm, o2, tg.id);
        ORIG.reorderSound.call(vm, tg.id, m, e.i);
        withEditing(tg, function () { ORIG.deleteSound.call(vm, e.i + 1); });
        break;
      }
    }
    try { vm.emitTargetsUpdate(false); } catch (_) {}
    if (e.k.indexOf('spr_') === 0 || !tg || vm.editingTarget === tg) uiRefresh();
  }

  window.__twcCollab = { cid: CID, room: ROOM, state: function () { return { ready: ready, appliedSeq: appliedSeq, ln: ln, queued: queue.length, peers: peers.length, donor: donor }; } };
  connect();
})();
