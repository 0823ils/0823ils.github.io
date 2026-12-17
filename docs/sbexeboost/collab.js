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

  // ---------- 表示（上の小さなバー） ----------
  // 1段階目はブロックだけが同期される。同期されない操作（スプライトの追加・削除、編集画面を閉じる）は、隠す
  var hide = document.createElement('style');
  hide.textContent = '#closeInspectorButton,.tw10-add,.tw10-del{display:none!important}';
  document.head.appendChild(hide);
  var bar = document.createElement('div');
  bar.id = 'twc-co-bar';
  bar.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:10px;align-items:center;max-width:min(94vw,720px);padding:7px 8px 7px 14px;border-radius:999px;background:rgba(20,30,50,.92);color:#fff;font:600 13px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)';
  bar.innerHTML = '<span id="twc-co-dot" style="width:9px;height:9px;border-radius:50%;background:#f5a623;flex:none"></span><span id="twc-co-text" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">接続中…</span><button id="twc-co-link" type="button" style="flex:none;border:0;border-radius:999px;padding:6px 12px;background:#4d97ff;color:#fff;font:700 12px system-ui;cursor:pointer">リンク</button><button id="twc-co-exit" type="button" style="flex:none;border:0;border-radius:999px;padding:6px 12px;background:#ff5b5b;color:#fff;font:700 12px system-ui;cursor:pointer">退出</button>';
  function mountBar() { if (document.body && !bar.isConnected) document.body.appendChild(bar); }
  if (document.body) mountBar(); else document.addEventListener('DOMContentLoaded', mountBar);
  var statusMsg = '';
  function paint() {
    var t = document.getElementById('twc-co-text'), d = document.getElementById('twc-co-dot');
    if (!t) return;
    var names = peers.map(function (p) { return p.cid === CID ? p.name + '(あなた)' : p.name; });
    t.textContent = statusMsg || ('共同編集 · ' + (names.length || 1) + '人: ' + (names.join('、') || NAME));
    d.style.background = statusMsg ? '#f5a623' : '#38d26b';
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
    es.addEventListener('left', function (ev) { var d = JSON.parse(ev.data); peers = peers.filter(function (p) { return p.cid !== d.cid; }); paint(); });
    es.addEventListener('op', function (ev) { onOp(JSON.parse(ev.data)); });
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
      var batch = queue.slice(0, 50);
      try {
        var r = await jpost('op', { room: ROOM, cid: CID, ops: batch });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        queue.splice(0, batch.length);
        failures = 0;
      } catch (_) { sending = false; setTimeout(flush, 1200); return; }
      sending = false;
      if (queue.length) flush();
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
  var applyQ = [], drainTimer = 0;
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
  function drain() {
    if (drainTimer) return;
    while (applyQ.length) {
      var rec = applyQ[0], tg = findTarget(rec.t);
      if (tg && wsBusy(tg)) { drainTimer = setTimeout(function () { drainTimer = 0; drain(); }, 120); return; }
      applyQ.shift();
      if (window.__twcDebug) console.log('[collab] op', JSON.stringify(rec));
      try { applyOp(rec); } catch (e) { console.warn('[collab] 操作を再生できませんでした', e, rec); }
    }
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
    var seq = appliedSeq, own = ln, zip, origToJSON = vm.toJSON;
    // ブロックのIDを、そのまま残して保存する（ふつうの保存は、IDを短く付け替えてしまい、相手の操作が合わなくなる）
    vm.toJSON = function (t, A) { return origToJSON.call(this, t, Object.assign({}, A, { allowOptimization: false })); };
    try { zip = vm._saveProjectZip(); } catch (e) { console.warn(e); return; } finally { vm.toJSON = origToJSON; }
    try {
      var data = await zip.generateAsync({ type: 'arraybuffer', mimeType: 'application/x.scratch.sb3' });
      await fetch(url('snapshot', 'room=' + ROOM + '&cid=' + CID + '&req=' + d.req + '&seq=' + seq + '&own=' + own), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: data });
    } catch (e) { console.warn('[collab] プロジェクトを渡せませんでした', e); }
  }

  window.__twcCollab = { cid: CID, room: ROOM, state: function () { return { ready: ready, appliedSeq: appliedSeq, ln: ln, queued: queue.length, peers: peers.length, donor: donor }; } };
  connect();
})();
