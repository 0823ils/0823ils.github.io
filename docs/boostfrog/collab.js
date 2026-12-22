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
  var OK = String(P.get('ok') || '').replace(/[^a-z0-9]/g, '');
  var NEWMODE = P.get('new') === 'pick' ? 'pick' : 'blank';
  var OKEY = (function () { var k = P.get('ok') || ''; if (!k) { try { k = localStorage.getItem('twc_co_key_' + ROOM) || ''; } catch (_) {} } return /^[a-f0-9]{8,64}$/.test(k) ? k : ''; })();   // 部屋を作った人の合言葉（作った人のブラウザにだけ、保存されている）
  var ROOMTITLE = '', ACCESS = 'open', IS_OWNER = false, ROLE = 'edit';
  var CID = 'c' + Array.from(crypto.getRandomValues(new Uint8Array(9))).map(function (b) { return b.toString(36).padStart(2, '0'); }).join('');
  var MARK = 'twc-collab';                       // リモートの操作を再生している間の、印（自分の操作と区別して、送り返さない）
  var WHITELIST = { create: 1, delete: 1, change: 1, move: 1, var_create: 1, var_delete: 1, var_rename: 1, comment_create: 1, comment_change: 1, comment_move: 1, comment_delete: 1 };

  var ready = false, loading = false;
  var appliedSeq = 0, ln = 0, queue = [], sending = false;
  var buffer = [], donor = '', donorOwn = 0;
  var peers = [], es = null, failures = 0, closedByUs = false;
  var pres = {};                                      // cid -> { p: 相手の様子, at: 受け取った時刻 }
  var vmRef = function () { return window.__scaf && window.__scaf.vm; };

  // ---------- 表示（上の小さなバー） ----------
  // 編集画面を閉じるボタンは、隠す（退出は、下のバーから）
  var hide = document.createElement('style');
  hide.textContent = '.twc-co-lock{cursor:not-allowed!important}';
  document.head.appendChild(hide);
  var bar = document.createElement('div');
  bar.id = 'twc-co-bar';
  bar.style.cssText = 'position:fixed;left:76px;bottom:14px;z-index:2147483000';
  bar.innerHTML = '<span id="twc-co-dot" class="dot"></span><span id="twc-co-text"></span><span class="sep"></span>' +
    '<button id="twc-co-save" type="button" title="いますぐサーバーに保存"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/></svg></button>' +
    '<button id="twc-co-chat" type="button" title="チャット・通話を開く／隠す"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg><i id="twc-co-badge"></i></button>' +
    '<button id="twc-co-link" type="button" title="この部屋のリンクをコピー"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg></button>' +
    '<button id="twc-co-exit" type="button" title="この部屋から退出"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/></svg></button>';
  // 左下に置く小さな「部屋のカプセル」: 参加者のアイコン｜チャット・リンク・設定・退出（アイコンだけ。説明は、マウスを乗せると出る）
  var barCss = document.createElement('style');
  barCss.textContent =
    '#twc-co-bar{display:flex;align-items:center;gap:4px;height:46px;box-sizing:border-box;padding:0 6px 0 12px;border-radius:999px;background:rgba(22,30,48,.9);color:#fff;font:600 12px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 8px 28px rgba(10,20,50,.28),0 0 0 1px rgba(255,255,255,.07) inset;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);max-width:calc(100vw - 92px)}' +
    '#twc-co-bar .dot{width:8px;height:8px;border-radius:50%;background:#f5a623;flex:none;margin-right:8px;box-shadow:0 0 0 3px rgba(255,255,255,.08)}' +
    '#twc-co-bar .sep{width:1px;height:20px;background:rgba(255,255,255,.16);margin:0 6px;flex:none}' +
    '#twc-co-text{display:flex;align-items:center;min-width:0;overflow:hidden}' +
    '#twc-co-text .rt{max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:10px;color:#dbe4f7}' +
    '#twc-co-text .av{width:28px;height:28px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;color:#fff;font:800 12px system-ui;border:2px solid #1b2540;margin-left:-8px;position:relative}' +
    '#twc-co-text .rt+.av{margin-left:0}#twc-co-text .av.me{box-shadow:0 0 0 2px #fff}' +
    '#twc-co-text .more{margin-left:6px;color:#aab6d3;font-weight:700}' +
    '#twc-co-bar button{position:relative;flex:none;width:34px;height:34px;padding:0;border:0;border-radius:50%;display:flex;align-items:center;justify-content:center;background:transparent;color:#e6ecfa;cursor:pointer;transition:background .15s,color .15s}' +
    '#twc-co-bar button:hover{background:rgba(255,255,255,.14);color:#fff}#twc-co-bar button.on{background:#4d7cff;color:#fff}' +
    '#twc-co-bar #twc-co-exit:hover{background:#e5484d}' +
    '#twc-co-badge{display:none;position:absolute;top:-2px;right:-2px;min-width:16px;height:16px;padding:0 4px;box-sizing:border-box;border-radius:8px;background:#ff4d4d;color:#fff;font:800 10px/16px system-ui;font-style:normal;text-align:center}' +
    '#twc-co-bar button.gear{font-size:16px}';
  document.head.appendChild(barCss);
  function mountBar() { if (document.body && !bar.isConnected) document.body.appendChild(bar); }
  if (document.body) mountBar(); else document.addEventListener('DOMContentLoaded', mountBar);
  var statusMsg = '';
  // Scratch のアイコン: 名前から Scratch のユーザーIDを調べて表示する（いない名前や、つながらないときは、頭文字のまま）
  var avaCache = {}; try { avaCache = JSON.parse(sessionStorage.getItem('twc_co_ava') || '{}') || {}; } catch (_) {}
  function avaId(name) {
    var k = String(name || '').trim().toLowerCase();
    if (!k || !/^[a-z0-9_-]{1,40}$/.test(k)) return 0;
    if (avaCache[k] !== undefined) return avaCache[k];
    avaCache[k] = 0;
    fetch('https://api.scratch.mit.edu/users/' + encodeURIComponent(k)).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (d && d.id) { avaCache[k] = d.id; try { sessionStorage.setItem('twc_co_ava', JSON.stringify(avaCache)); } catch (_) {} paint(); }
    }).catch(function () {});
    return 0;
  }
  function paint() {
    var t = document.getElementById('twc-co-text'), d = document.getElementById('twc-co-dot');
    if (!t) return;
    while (t.firstChild) t.removeChild(t.firstChild);
    if (statusMsg) { var sm = document.createElement('span'); sm.textContent = statusMsg; sm.style.cssText = 'white-space:nowrap;padding-right:4px'; t.appendChild(sm); d.style.background = '#f5a623'; return; }
    d.style.background = '#38d26b';
    var rt = document.createElement('span'); rt.className = 'rt'; var rtName = ROOMTITLE || '共同編集'; if (ACCESS === 'private') rt.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:4px"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'; rt.appendChild(document.createTextNode(rtName)); rt.title = rtName + (ACCESS === 'private' ? '（入れる人を限定）' : ''); t.appendChild(rt);
    if (ROLE === 'view') { var ro = document.createElement('span'); ro.className = 'ro'; ro.textContent = '閲覧のみ'; ro.title = 'この部屋では、見ることだけできます（編集は、部屋を作った人に許可してもらってください）'; t.appendChild(ro); }
    var list = peers.length ? peers : [{ cid: CID, name: NAME }];
    list.slice(0, 6).forEach(function (p) {
      var a = document.createElement('span'), me = p.cid === CID, w = me ? myWhere() : whereOf(p.cid);
      a.className = 'av' + (me ? ' me' : ''); a.style.background = colorOf(p.cid);
      a.textContent = String(p.name || '?').trim().charAt(0).toUpperCase() || '?';
      var aid = avaId(p.name); if (aid) { a.textContent = ''; a.style.backgroundImage = 'url(https://uploads.scratch.mit.edu/get_image/user/' + aid + '_60x60.png)'; a.style.backgroundSize = 'cover'; a.style.backgroundPosition = 'center'; }
      a.title = (me ? p.name + '（あなた）' : p.name) + (w ? ' ・ ' + w + ' を編集中' : '');
      t.appendChild(a);
    });
    if (list.length > 6) { var m = document.createElement('span'); m.className = 'more'; m.textContent = '+' + (list.length - 6); t.appendChild(m); }
  }
  function status(s) { statusMsg = s || ''; paint(); }
  var savedAt = 0, saving = false;
  function hhmm(t) { var d = new Date(t); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function markSaved(at) {
    savedAt = at || Date.now();
    var b = document.getElementById('twc-co-save'); if (!b) return;
    b.title = 'いますぐサーバーに保存（最後の保存 ' + hhmm(savedAt) + '）';
    if (!saving) { b.style.color = '#7dffa8'; setTimeout(function () { b.style.color = ''; }, 1500); }
  }
  async function saveNow(b) {
    if (saving || ROLE === 'view') return;
    saving = true; b.style.opacity = '.5'; b.title = '保存しています';
    try {
      var r = await fetch(url('save'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room: ROOM, cid: CID }) });
      var d = await r.json().catch(function () { return {}; });
      if (r.ok) { saving = false; markSaved(d.at); b.title = (d.nochange ? '変更はありません。最後の保存 ' : '保存しました ') + hhmm(d.at || Date.now()); }
      else { b.style.color = '#ff8a8a'; b.title = r.status === 404 && !d.error ? 'サーバーを更新してください' : '保存できませんでした。もう一度ためしてください'; setTimeout(function () { b.style.color = ''; }, 2500); }
    } catch (e) { b.style.color = '#ff8a8a'; b.title = 'サーバーに繋がりません'; setTimeout(function () { b.style.color = ''; }, 2500); }
    saving = false; b.style.opacity = '';
  }
  bar.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('button') : null; if (!b) return;
    if (b.id === 'twc-co-link') {
      try { parent.postMessage({ twc: 'collab-link' }, '*'); } catch (_) {}
      b.title = 'コピーしました'; b.style.color = '#7dffa8'; setTimeout(function () { b.title = 'この部屋のリンクをコピー'; b.style.color = ''; }, 1500);
    } else if (b.id === 'twc-co-save') { saveNow(b);
    } else if (b.id === 'twc-co-chat') {
      try { parent.postMessage({ twc: 'co-chat-toggle' }, '*'); } catch (_) {}
    } else if (b.id === 'twc-co-exit') { leave(); try { parent.postMessage({ twc: 'collab-exit' }, '*'); } catch (_) {} }
  });
  // 外側のページから、チャットの開き閉じと、新着の数を教えてもらう
  window.addEventListener('message', function (ev) {
    var d = ev.data; if (!d || d.twc !== 'co-chat-state') return;
    var cb = document.getElementById('twc-co-chat'), bd = document.getElementById('twc-co-badge'); if (!cb || !bd) return;
    cb.classList.toggle('on', !!d.on);
    var n = Number(d.unread) || 0; bd.style.display = 'none'; bd.textContent = n > 99 ? '99+' : String(n);
  });
  try { parent.postMessage({ twc: 'co-chat-ask' }, '*'); } catch (_) {}

  // ---------- サーバーとの通信 ----------
  function url(p, q) { return API + '/api/collab/' + p + (q ? '?' + q : ''); }
  function jpost(p, obj) {
    return fetch(url(p), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
  }
  function leave() {
    // ページを閉じる/再読み込みする直前に、まだ送っていない操作があれば、先に送る(取りこぼし防止)
    try {
      if (ready && !sending && !closedByUs && ROLE !== 'view') {
        var rest = [];
        for (var qi = 0; qi < queue.length && rest.length < 50 && !queue[qi].pending; qi++) { if (!queue[qi].skip) rest.push({ ln: queue[qi].ln, t: queue[qi].t, e: queue[qi].e }); }
        if (rest.length) { var body = JSON.stringify({ room: ROOM, cid: CID, ops: rest }); if (body.length < 60000) fetch(url('op'), { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: body }); }
      }
    } catch (_) {}
    closedByUs = true; if (hbT) clearInterval(hbT);
    try { if (es) es.close(); } catch (_) {}
    stopPresence();
    try { fetch(url('leave'), { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room: ROOM, cid: CID }) }); } catch (_) {}
  }
  window.addEventListener('pagehide', leave);

  var hbT = null;
  function connect() {
    if (closedByUs) return;
    if (!checked) { checked = true; precheck().then(function (ok) { if (ok) connect(); }); return; }   // 先に、部屋があるか・入れるかを調べる
    var q = 'room=' + ROOM + '&cid=' + CID + '&name=' + encodeURIComponent(NAME) + (OK ? '&ok=' + OK : '') + (ready ? '&since=' + appliedSeq : '') + (OKEY ? '&ok=' + encodeURIComponent(OKEY) : '');
    es = new EventSource(url('stream', q));
    es.addEventListener('open', function () { failures = 0; });
    if (hbT) clearInterval(hbT); hbT = setInterval(function () { if (!closedByUs) jpost('ping', { room: ROOM, cid: CID }).catch(function () {}); }, 15000);
    setTimeout(function () { jpost('ping', { room: ROOM, cid: CID }).catch(function () {}); }, 1500);
    es.addEventListener('hello', function (ev) { onHello(JSON.parse(ev.data)); });
    es.addEventListener('join', function (ev) { var d = JSON.parse(ev.data); peers = peers.filter(function (p) { return p.cid !== d.cid; }).concat([d]); paint(); });
    es.addEventListener('left', function (ev) { var d = JSON.parse(ev.data); peers = peers.filter(function (p) { return p.cid !== d.cid; }); delete pres[d.cid]; paint(); });
    es.addEventListener('pres', function (ev) { onPres(JSON.parse(ev.data)); });
    es.addEventListener('op', function (ev) { onOp(JSON.parse(ev.data)); });
    es.addEventListener('saved', function (ev) { try { markSaved(JSON.parse(ev.data).at); } catch (_) {} });
    es.addEventListener('role', function (ev) { var d = JSON.parse(ev.data); setRole(d.role); });
    es.addEventListener('meta', function (ev) { var d = JSON.parse(ev.data); if (d.title) ROOMTITLE = d.title; if (d.access) ACCESS = d.access; paint(); });
    es.addEventListener('closed', function () { gone('この部屋は、作った人が削除しました'); });
    es.addEventListener('kicked', function () { gone('この部屋は、入れる人が限られました。作った人に、あなたの名前を許可してもらってください'); });
    es.addEventListener('snap_req', function (ev) { donate(JSON.parse(ev.data)); });
    es.addEventListener('snap_ready', function (ev) { receiveSnapshot(JSON.parse(ev.data)); });
    es.addEventListener('snap_none', function (ev) { if (ready || loading) return; var d = {}; try { d = JSON.parse(ev.data); } catch (_) {} appliedSeq = d.seq || 0; startFirst(); });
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

  // ---------- 見るだけの人（閲覧専用）----------
  var roCss = document.createElement('style');
  roCss.textContent = 'html.twc-ro #twc-co-save{display:none!important}' +
    '.twc-ro .blocklyBlockCanvas,.twc-ro .blocklyFlyout,.twc-ro .blocklyBubbleCanvas{pointer-events:none!important}' +
    '.twc-ro .blocklyBlockCanvas .blocklyDraggable{pointer-events:none!important}' +
    '#twc-co-text .ro{flex:none;margin-right:8px;padding:2px 9px;border-radius:999px;background:#f5b53c;color:#2b1c00;font:800 11px/16px system-ui;white-space:nowrap}';
  document.head.appendChild(roCss);
  function setRole(r) {
    ROLE = r === 'view' ? 'view' : 'edit';
    document.documentElement.classList.toggle('twc-ro', ROLE === 'view');
    paint();
  }
  // 見るだけの人が、キー操作や右クリックのメニューで、中身を変えられないようにする
  ['contextmenu', 'keydown', 'paste', 'cut'].forEach(function (n) {
    document.addEventListener(n, function (e) {
      if (ROLE !== 'view') return;
      var t = e.target, tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (t && t.isContentEditable)) return;
      if (n === 'keydown' && !(e.key === 'Delete' || e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && /^[zyxvZYXV]$/.test(e.key)))) return;
      if (n === 'contextmenu' && !(t && t.closest && t.closest('#inspectorBackdrop'))) return;
      e.preventDefault(); e.stopPropagation();
    }, true);
  });
  function onHello(d) {
    if (d.role) setRole(d.role);
    if (d.access) ACCESS = d.access;
    peers = (d.peers || []).slice();
    if (d.title) ROOMTITLE = d.title;
    pres = {}; Object.keys(d.pres || {}).forEach(function (c) { pres[c] = { p: d.pres[c], at: Date.now() }; });
    sentP = '';                                                    // つなぎ直したら、自分の様子も送り直す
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

  var replaying = false;
  function becomeReady() {
    ready = true; replaying = true; status('');
    try { window.__twOpenInspector(); } catch (e) { console.warn(e); }
    startWatch();
    hookVm();
    window.__twLoadGuard = function () {   // 共同編集が始まったあとに、作品を丸ごと入れ替えると、ほかの人とずれてしまうので、止める
      try { alert('共同編集中は、作品を丸ごと入れ替えられません（ほかの人の画面と、ずれてしまうため）。\n別の作品を使うときは、いったん退出して、新しい部屋を作ってください。'); } catch (_) {}
      return true;
    };
    startPresence();
    // 読み込み中に届いた操作を、順番に再生する
    // プロジェクトの読み込みと、ブロックの画面の準備が終わってから再生する（早すぎると、読み込みで上書きされて消える）
    var tries = 0;
    (function go() {
      var vm = vmRef(), tg = window.__twxTarget && window.__twxTarget(), ok = vm && tg && window.__inspWS && !wsBusy(tg);
      if (!ok && ++tries < 50) return setTimeout(go, 100);
      setTimeout(function () {
        var b = buffer.slice().sort(function (a, c) { return a.seq - c.seq; }); buffer = [];
        b.forEach(applyRecord);
        replaying = false;
        flush();
      }, 400);
    })();
  }

  // ---------- 自分の操作を送る ----------
  function serialize(e) {
    var j = e.toJson();
    if (e.type === 'move') {
      j.oldParentId = e.oldParentId; j.oldInputName = e.oldInputName;
      if (e.oldCoordinate) j.oldCoordinate = Math.round(e.oldCoordinate.x) + ',' + Math.round(e.oldCoordinate.y);
    }
    if (e.type === 'create' && !j.ids) j.ids = e.ids;
    // ブロックに付けたコメントは、Blocklyの送受信で、位置・最小化・文字が抜け落ち、変更の中身も項目名が食い違っている。ここで補う
    if (e.type === 'comment_create') {
      if (e.xy) j.xy = { x: e.xy.x, y: e.xy.y };
      j.minimized = !!e.minimized; j.text = e.text; j.width = e.width; j.height = e.height;
      if (e.blockId) {   // ブロックに付けるコメントは、作った直後に文字を入れるので、いまの中身を読む
        try { var cb = e.getEventWorkspace_().getBlockById(e.blockId), live = cb && cb.getCommentText && cb.getCommentText(); if (live != null) j.text = live; } catch (_) {}
      }
    }
    if (e.type === 'comment_change') j.newValue = e.newContents_;
    // 数字などの入力欄（影ブロック）は、プロジェクトを保存・読み込みすると、IDが付け替わる。
    // そこで、影ブロックの変更は「親のブロックの、何番目の入力欄か」で相手に伝える
    if (e.type === 'change' && e.element === 'field' && (e.name === 'VARIABLE' || e.name === 'LIST') && e.newValue) {
      try { var vv = e.getEventWorkspace_().getVariableById(e.newValue); if (vv) { j.vn = vv.name; j.vt = vv.type || ''; } } catch (_) {}
    }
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
    lastAct = Date.now();
    if (!ready || ROLE === 'view' || e.isUi || !WHITELIST[e.type] || e.group === MARK) return;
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
        batch.forEach(function (b) { if (b.ln > maxAckedLn) maxAckedLn = b.ln; });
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
    if (!ready || replaying) { buffer.push(rec); return; }
    applyRecord(rec);
  }
  var applyQ = [], draining = false, maxAckedLn = 0, echoedLn = 0, lastAct = Date.now();
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function applyRecord(rec) {
    if (rec.seq <= appliedSeq) return;
    appliedSeq = rec.seq;
    if (rec.cid === CID) { if (rec.ln > echoedLn) echoedLn = rec.ln; return; }   // 自分の操作は、すでに画面に出ている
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
          if (rec.e.k === 'chk') { try { onChk(rec); } catch (e) { console.warn(e); } continue; }
          lastAct = Date.now();
          try { await applyVm(rec.e); } catch (e) { console.warn('[collab] 操作を再生できませんでした', e, rec); }
          continue;
        }
        var tg = findTarget(rec.t);
        if (tg && wsBusy(tg)) { await sleep(120); continue; }
        applyQ.shift();
        if (window.__twcDebug) console.log('[collab] op', JSON.stringify(rec));
        lastAct = Date.now();
        try { applyOp(rec); } catch (e) { console.warn('[collab] 操作を再生できませんでした', e, rec); }
      }
    } finally { draining = false; }
  }

  function fixComment(ev, j) {          // 受け取った側で、補った分を戻す
    if (j.type !== 'comment_create') return;
    if (j.xy) ev.xy = j.xy;
    ev.minimized = !!j.minimized; ev.text = j.text; ev.width = j.width; ev.height = j.height;
  }
  // 変数・リストのIDは、読み込み直しや、見ていないスプライトの変数作成の取りこぼしで、相手と食い違うことがある。
  // 食い違うと、変数の欄が空の黒い枠になるので、名前で探し直す(無ければ作る)
  function resolveVar(tg, ws, id, name, type) {
    if (!id || !name) return id;
    var vm = vmRef(), st = vm && vm.runtime.getTargetForStage(), found = null;
    if (tg.lookupVariableById(id)) found = id;
    else {
      [tg, st].forEach(function (t) {
        if (found || !t) return;
        for (var k in t.variables) { var v = t.variables[k]; if (v.name === name && (v.type || '') === (type || '')) { found = k; break; } }
      });
    }
    if (!found) { try { tg.createVariable(id, name, type || '', false); found = id; } catch (_) { return id; } }
    if (ws) { try { if (!ws.getVariableById(found)) ws.createVariable(name, type || '', found); } catch (_) {} }
    return found;
  }
  // 変数・リストの作成・削除・名前変更は、Blockly経由だけだと、VM側に反映されないことがある（グローバルがスプライト専用になる、など）。
  // なので、VM（プロジェクトの中身）にも、正しい範囲（全体用 / このスプライト用）で、直接そろえる
  // 2人が同時に、同じ名前の変数を作ると、IDが違う同名の変数が2つできる。IDの小さい方を残して、ブロックの参照も、そちらにそろえる（全員が同じ結果になる）
  function mergeDupVar(store, j) {
    var vm = vmRef(), name = j.varName, ty = j.varType || '', other = null;
    for (var id in store.variables) { var v = store.variables[id]; if (id !== j.varId && v.name === name && (v.type || '') === ty) { other = id; break; } }
    if (!other) return;
    var keep = other < j.varId ? other : j.varId, lose = keep === other ? j.varId : other;
    vm.runtime.targets.forEach(function (t) {
      var bl = t.blocks._blocks;
      for (var bid in bl) { var fl = bl[bid] && bl[bid].fields; if (!fl) continue; for (var fn in fl) if (fl[fn] && fl[fn].id === lose) fl[fn].id = keep; }
    });
    var ws = window.__inspWS;
    if (ws) {
      var pg = Blockly.Events.getGroup(), pu = Blockly.Events.recordUndo;
      Blockly.Events.setGroup(MARK); Blockly.Events.recordUndo = false;
      try {
        var step = function (fn) { try { fn(); } catch (er) { console.warn('[collab] 同名変数の統合', er); } };
        step(function () { if (ws.getVariableById(lose)) ws.renameVariableById(lose, name + '\u0001dup'); });
        step(function () { if (!ws.getVariableById(keep)) ws.createVariable(name, ty, keep); });
        step(function () { ws.getAllBlocks(false).forEach(function (b) { b.inputList.forEach(function (i) { i.fieldRow.forEach(function (f) { if (f.getValue && f.getValue() === lose && (f.name === 'VARIABLE' || f.name === 'LIST')) f.setValue(keep); }); }); }); });
        step(function () { ws.getVariableMap().deleteVariableById(lose); });
      } finally { Blockly.Events.setGroup(pg || false); Blockly.Events.recordUndo = pu; }
    }
    try { store.deleteVariable(lose); } catch (_) {}
  }
  // コメントを消したとき、プロジェクトの中身(VM)にコメントが残ってしまうのを防ぐ
  function syncDeleteComments(tg, j, ws) {
    try {
      if (j.type !== 'comment_delete' || !tg || !tg.comments) return;
      var drop = function (cid) {
        var c = tg.comments[cid]; if (!c) return;
        if (c.blockId) { var vb = tg.blocks.getBlock(c.blockId); if (vb && vb.comment === cid) vb.comment = null; }
        delete tg.comments[cid];
      };
      if (j.commentId) drop(j.commentId);
      if (ws) {
        Object.keys(tg.comments).forEach(function (cid) {
          var c = tg.comments[cid];
          if (c.blockId) { var wb = ws.getBlockById(c.blockId); if (wb && !wb.comment) drop(cid); }
          else { var tops = ws.getTopComments ? ws.getTopComments() : []; if (!tops.some(function (x) { return x.id === cid; })) drop(cid); }
        });
      } else if (j.blockId) {
        Object.keys(tg.comments).forEach(function (cid) { if (tg.comments[cid].blockId === j.blockId) drop(cid); });
      }
      if (tg.runtime && tg.runtime.requestBlocksUpdate) tg.runtime.requestBlocksUpdate();
    } catch (_) {}
  }
  function vmVarSync(tg, j) {
    try {
      var vm = vmRef(), st = vm && vm.runtime.getTargetForStage(); if (!st || !tg) return;
      var local = !!j.isLocal && !j.isCloud, store = local ? tg : st;
      if (j.type === 'var_create') {
        if (!j.varId || j.varName == null) return;
        var ex = null; [tg, st].forEach(function (t) { if (!ex && t.variables[j.varId]) ex = t; });
        if (!ex) store.createVariable(j.varId, j.varName, j.varType || '', !!j.isCloud);
        else if (ex !== store) {           // 全体用 / スプライト専用が、食い違ってできていたら、正しい方に移す
          var old = ex.variables[j.varId]; delete ex.variables[j.varId];
          if (!store.variables[j.varId]) store.createVariable(j.varId, old.name, old.type || '', !!old.isCloud);
          var nv = store.variables[j.varId]; if (nv && old.value !== undefined) nv.value = old.value;
        }
        mergeDupVar(store, j);
        [250, 1200].forEach(function (ms) { setTimeout(function () { try { var nm = {}, ids = Object.keys(store.variables); ids.forEach(function (id) { var v = store.variables[id]; if (v) { var k = v.name + '|' + (v.type || ''); if (nm[k] && nm[k] !== id) mergeDupVar(store, { varId: nm[k] < id ? nm[k] : id, varName: v.name, varType: v.type || '' }); else nm[k] = id; } }); } catch (_) {} }, ms); });
      } else if (j.type === 'var_rename') {
        [tg, st].forEach(function (t) { var v = t.variables[j.varId]; if (v && v.name !== j.newName) { try { t.renameVariable(j.varId, j.newName); } catch (_) {} } });
      } else if (j.type === 'var_delete') {
        [tg, st].forEach(function (t) { if (t.variables[j.varId]) { try { t.deleteVariable(j.varId); } catch (_) {} } });
      }
    } catch (e) { console.warn('[collab] 変数の反映', e); }
  }
  function fixVars(tg, ws, j) {
    try {
      if (j.type === 'change' && j.vn && j.newValue) return Object.assign({}, j, { newValue: resolveVar(tg, ws, j.newValue, j.vn, j.vt) });
      if (j.type === 'create' && typeof j.xml === 'string' && /<field name="(VARIABLE|LIST)"/.test(j.xml)) {
        var d = new DOMParser().parseFromString('<x>' + j.xml + '</x>', 'text/xml'), ch = false;
        Array.prototype.forEach.call(d.getElementsByTagName('field'), function (f) {
          var n = f.getAttribute('name'); if (n !== 'VARIABLE' && n !== 'LIST') return;
          var id = f.getAttribute('id'), nid = resolveVar(tg, ws, id, f.textContent, f.getAttribute('variabletype') || (n === 'LIST' ? 'list' : ''));
          if (nid !== id) { f.setAttribute('id', nid); ch = true; }
        });
        if (ch) { var o = ''; Array.prototype.forEach.call(d.documentElement.childNodes, function (c) { o += new XMLSerializer().serializeToString(c); }); return Object.assign({}, j, { xml: o.replace(/ xmlns="[^"]*"/g, '') }); }
      }
    } catch (_) {}
    return j;
  }
  // パレットなどのXMLで作ったブロック(「gpu」コメント付きの繰り返しなど)は、VMの側にコメントが入らないので、受け取った側で補う
  function syncCreateComments(tg, j) {
    try {
      if (j.type !== 'create' || typeof j.xml !== 'string' || j.xml.indexOf('<comment') < 0) return;
      var d = new DOMParser().parseFromString('<x>' + j.xml + '</x>', 'text/xml'), done = false;
      Array.prototype.forEach.call(d.getElementsByTagName('block'), function (bk) {
        var c = null; for (var k = bk.firstChild; k; k = k.nextSibling) if (k.nodeName === 'comment') c = k;
        var id = bk.getAttribute('id'); if (!c || !id) return;
        var vb = tg.blocks.getBlock(id); if (!vb || (vb.comment && tg.comments[vb.comment])) return;
        tg.createComment('twc_' + id, id, c.textContent || '', 0, 0, 200, 60, false); done = true;
      });
      if (done) tg.blocks.resetCache();
    } catch (_) {}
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
      j = fixVars(tg, ws, j);
      var ev = Blockly.Events.fromJson(j, ws); fixComment(ev, j);
      var prevGroup = Blockly.Events.getGroup(), prevUndo = Blockly.Events.recordUndo;
      Blockly.Events.setGroup(MARK); Blockly.Events.recordUndo = false;
      try {
        withEditing(tg, function () { try { ev.run(true); } catch (er) { if (!/^var_/.test(j.type)) throw er; } try { Blockly.Events.fireNow_ && Blockly.Events.fireNow_(); } catch (_) {} });          // 画面とVMの「編集中のスプライト」がずれていても、正しいスプライトに入れる
        vmVarSync(tg, j);
        syncCreateComments(tg, j);
        syncDeleteComments(tg, j, ws);
        if (j.type === 'comment_create' && j.blockId && j.text != null) {   // ブロックのコメントは、作るときの文字が抜けるので、あとから入れる
          var cbk = ws.getBlockById(j.blockId); if (cbk && cbk.getCommentText && cbk.getCommentText() !== j.text) cbk.setCommentText(j.text);
        }
      } finally { Blockly.Events.setGroup(prevGroup || false); Blockly.Events.recordUndo = prevUndo; }
      return;
    }
    // 見ていないスプライト: プロジェクトの中身（VM）だけに反映する
    if (j.type === 'var_create' || j.type === 'var_delete' || j.type === 'var_rename') { vmVarSync(tg, j); if (j.isLocal) return; }
    j = fixVars(tg, null, j);
    var ev2 = Blockly.Events.fromJson(j, { id: 'twc-collab' }); fixComment(ev2, j);
    if (j.type === 'move') {
      ev2.oldParentId = j.oldParentId; ev2.oldInputName = j.oldInputName;
      if (j.oldCoordinate) { var c = String(j.oldCoordinate).split(','); ev2.oldCoordinate = { x: parseFloat(c[0]), y: parseFloat(c[1]) }; }
    }
    tg.blocks.blocklyListen(ev2);
    syncCreateComments(tg, j);
    syncDeleteComments(tg, j, null);
  }

  // ---------- 新しい人に、いまのプロジェクトを渡す ----------
  async function donate(d) {
    if (!ready) return;
    var vm = vmRef(); if (!vm) return;
    for (var w = 0; w < 60 && (queue.some(function (q) { return q.pending; }) || applyQ.length || draining); w++) await sleep(100);   // 追加中のスプライトなどが終わるまで待つ
    var seq = appliedSeq, own = ln, zip, origToJSON = vm.toJSON;
    // ブロックのIDを、そのまま残して保存する（ふつうの保存は、IDを短く付け替えてしまい、相手の操作が合わなくなる）
    vm.toJSON = function (t, A) { return origToJSON.call(this, t, Object.assign({}, A, { allowOptimization: false })); };
    vm.__twNoConvert = true;   // Scratch用の変換をせず、元の拡張機能ブロックのまま相手に渡す
    try { zip = vm._saveProjectZip(); } catch (e) { console.warn(e); return; } finally { vm.toJSON = origToJSON; vm.__twNoConvert = false; }
    try {
      var data = await zip.generateAsync({ type: 'arraybuffer', mimeType: 'application/x.scratch.sb3' });
      await fetch(url('snapshot', 'room=' + ROOM + '&cid=' + CID + '&req=' + d.req + '&seq=' + seq + '&own=' + own), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: data });
    } catch (e) { console.warn('[collab] プロジェクトを渡せませんでした', e); }
  }

  // ===================== スプライト・コスチューム・音の同期 =====================
  // アプリが呼ぶVMの関数を、包んで、呼ばれたら相手にも伝える。相手側では、包む前の関数を、直接呼ぶ（送り返さないため）
  var ORIG = {}, depth = 0, restoring = 0, hooked = false, uploaded = {}, assetCache = {};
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

  // ===================== ずれの検査と自動修復 =====================
  // 2人が同時に、同じ場所を触ると、順番の違いで、画面の中身がずれることがある。
  // 操作が落ち着いたら、中身の「指紋」を、全員に送って比べる。ずれていたら、(名前が後ろの)人が、入り直して、正しい中身をもらい直す
  function stateHash() {
    var vm = vmRef(); if (!vm) return '';
    var lines = [];
    vm.runtime.targets.forEach(function (t) {
      var k = t.isStage ? '[stage]' : (t.sprite && t.sprite.name), bl = t.blocks._blocks;
      lines.push('T|' + k);
      Object.keys(t.variables).forEach(function (id) { var v = t.variables[id]; lines.push('V|' + k + '|' + (v.type || '') + ':' + v.name); });
      Object.keys(bl).forEach(function (id) {
        var b = bl[id]; if (!b) return;
        var f = Object.keys(b.fields || {}).map(function (n) { var x = b.fields[n]; return n + '=' + (x && x.value); }).sort().join(';');
        var inp = Object.keys(b.inputs || {}).map(function (n) {
          var c = bl[b.inputs[n].block]; return n + '>' + (c ? c.opcode + '[' + Object.keys(c.fields || {}).map(function (q) { return c.fields[q] && c.fields[q].value; }).join(',') + ']' : '-');
        }).sort().join(';');
        var nx = b.next && bl[b.next] ? bl[b.next].opcode : '-', pa = b.parent && bl[b.parent] ? bl[b.parent].opcode : '-';
        var mu = b.mutation && b.mutation.proccode ? b.mutation.proccode : '';
        lines.push('B|' + k + '|' + b.opcode + '|' + f + '|' + inp + '|' + nx + '|' + (b.shadow ? '*' : pa) + '|' + (b.shadow ? '*' : !!b.topLevel) + '|' + mu);
      });
      Object.keys(t.comments || {}).forEach(function (id) { var c = t.comments[id]; lines.push('C|' + k + '|' + (c.blockId && bl[c.blockId] ? bl[c.blockId].opcode : 'free') + '|' + c.text); });
    });
    lines.sort();
    var h = 2166136261, n = 0;
    for (var i = 0; i < lines.length; i++) { var L = lines[i] + '\n'; for (var j = 0; j < L.length; j++) { h ^= L.charCodeAt(j); h = Math.imul(h, 16777619); } n++; }
    return (h >>> 0).toString(36) + '.' + n;
  }
  var lastSentHash = '', suspects = {}, forceChk = 0, chkTimer = 0;
  function quiet() {
    return ready && !loading && !replaying && !queue.length && !sending && !applyQ.length && !draining && echoedLn >= maxAckedLn && Date.now() - lastAct > 1500;
  }
  function chkTick() {
    if (!quiet() || ROLE === 'view') return;
    var h; try { h = stateHash(); } catch (_) { return; }
    if (!h || (h === lastSentHash && !forceChk)) return;
    if (forceChk > 0) forceChk--;
    lastSentHash = h;
    var base = appliedSeq;
    reserve(function () { return { type: 'vm', k: 'chk', base: base, h: h }; });
  }
  function onChk(rec) {
    if (rec.cid === CID) return;
    var e = rec.e;
    if (!ready || loading || e.base !== rec.seq - 1 || queue.length || sending || echoedLn < maxAckedLn) return;   // 比べられる状態ではない
    var mine = stateHash();
    if (mine === e.h) { delete suspects[rec.cid]; lastSentHash = mine; return; }
    suspects[rec.cid] = (suspects[rec.cid] || 0) + 1;
    if (window.__twcDebug) console.log('[collab] ずれを検出', rec.cid, suspects[rec.cid]);
    if (suspects[rec.cid] >= 2 && CID > rec.cid) { healReload(); return; }
    if (suspects[rec.cid] < 4) forceChk = Math.max(forceChk, 1);       // 相手にも、自分の指紋を見てもらう
  }
  function healReload() {
    var key = 'twc_heal_' + ROOM, now = Date.now(), arr = [];
    try { arr = JSON.parse(sessionStorage.getItem(key) || '[]').filter(function (t) { return now - t < 120000; }); } catch (_) {}
    if (arr.length >= 3) { status('ほかの人の画面と、ずれています。いったん退出して、入り直してください'); return; }
    arr.push(now); try { sessionStorage.setItem(key, JSON.stringify(arr)); } catch (_) {}
    status('ほかの人の画面と、ずれたので、正しい中身をもらい直しています…');
    leave();
    setTimeout(function () { location.reload(); }, 400);
  }
  function startChk() { if (!chkTimer) chkTimer = setInterval(chkTick, 1000); }

  // ===================== 変数の値の同期 =====================
  // ブロックを「クリックして実行」したときや、モニターのスライダーを動かしたときの、変数・リストの中身の変化を、相手にも伝える
  // （旗で動くゲームのように、ずっと変わり続けるものは、送らない）
  function snapVars(vm) {
    var m = {};
    vm.runtime.targets.forEach(function (t) {
      for (var id in t.variables) {
        var v = t.variables[id], val = v.value, key = t.id + '|' + id;
        if (Array.isArray(val)) { if (val.length > 2000) continue; try { m[key] = JSON.stringify(val); } catch (_) {} }
        else if (val === null || typeof val !== 'object') m[key] = val;
      }
    });
    return m;
  }
  function diffVars(vm, before) {
    var items = [], bytes = 0;
    vm.runtime.targets.forEach(function (t) {
      for (var id in t.variables) {
        var v = t.variables[id], val = v.value, key = t.id + '|' + id, now;
        if (Array.isArray(val)) { if (val.length > 2000) continue; try { now = JSON.stringify(val); } catch (_) { continue; } }
        else if (val === null || typeof val !== 'object') now = val; else continue;
        if (!(key in before) || before[key] === now) continue;
        var it = { t: targetKey(t), id: id, n: v.name, ty: v.type || '', v: Array.isArray(val) ? val.slice() : val };
        bytes += (it.n.length + String(now).length); if (items.length >= 300 || bytes > 300000) return;
        items.push(it);
      }
    });
    return items;
  }
  function sendVarVals(items) {
    if (!items.length) return;
    reserve(function () { return { type: 'vm', k: 'var_val', items: items }; });
  }
  function hookRuntimeValues() {
    var vm = vmRef(); if (!vm || !vm.runtime || vm.runtime.__twcVals) return;
    vm.runtime.__twcVals = true;
    var rt = vm.runtime, ot = rt.toggleScript;
    if (typeof ot === 'function') rt.toggleScript = function (id, opts) {
      var before = null;
      if (ready && ROLE !== 'view' && opts && opts.stackClick) { try { before = snapVars(vm); } catch (_) {} }
      var r = ot.apply(this, arguments);
      if (before) {
        var t0 = Date.now(), done = function () { try { sendVarVals(diffVars(vm, before)); } catch (_) {} };
        (function poll() {
          var running = rt.threads.some(function (th) { return th.topBlock === id; });
          if (running && Date.now() - t0 < 5000) return setTimeout(poll, 80);
          setTimeout(done, 60);
        })();
      }
      return r;
    };
    var os = vm.setVariableValue;
    if (typeof os === 'function') vm.setVariableValue = function (targetId, varId, value) {
      var r = os.apply(this, arguments);
      try {
        var tg = rt.getTargetById(targetId), v = tg && tg.variables[varId];
        if (ready && ROLE !== 'view' && v && (v.value === null || typeof v.value !== 'object')) sendVarVals([{ t: targetKey(tg), id: varId, n: v.name, ty: v.type || '', v: v.value }]);
      } catch (_) {}
      return r;
    };
  }
  function applyVarVals(e, vm) {
    var rt = vm.runtime, st = rt.getTargetForStage();
    (e.items || []).forEach(function (it) {
      try {
        var tg = findTarget(it.t); if (!tg) return;
        var v = tg.variables[it.id];
        if (!v) { [tg, st].forEach(function (t) { if (v || !t) return; for (var k in t.variables) { var x = t.variables[k]; if (x.name === it.n && (x.type || '') === (it.ty || '')) { v = x; break; } } }); }
        if (!v) return;
        v.value = Array.isArray(it.v) ? it.v.slice() : it.v;
        if (it.ty === 'list') { try { rt.requestUpdateMonitor && rt.emit('MONITORS_UPDATE', rt._monitorState); } catch (_) {} }
      } catch (_) {}
    });
  }

  function hookVm() {
    var vm = vmRef(); if (!vm || hooked) return;
    hooked = true;
    try { hookRuntimeValues(); } catch (_) {}
    try { startChk(); } catch (_) {}
    function wrap(name, make) {
      var o = vm[name]; if (typeof o !== 'function') return;
      ORIG[name] = o;
      vm[name] = function () {
        var args = arguments, self = this;
        if (ROLE === 'view' && depth === 0 && ready) return Promise.resolve();   // 見るだけの人は、スプライトなどを変えられない
        if (depth > 0 || !ready || (name === 'addSprite' && restoring > 0)) return o.apply(self, args);   // スプライトの復元の途中で呼ばれる addSprite は、復元の側で1回だけ送る
        var pre = null; try { pre = make.call(self, args); } catch (_) {}
        depth++; var r; try { r = o.apply(self, args); } finally { depth--; }
        if (pre) { var after = Promise.resolve(r); reserve(function () { return after.then(function (res) { return pre(res); }); }); }
        return r;
      };
    }
    // --- 拡張機能の追加 ---
    (function () {
      var em = vm.extensionManager; if (!em) return;
      ['loadExtensionIdSync', 'loadExtensionURL'].forEach(function (n) {
        var o = em[n]; if (typeof o !== 'function') return; ORIG['em_' + n] = o;
        em[n] = function (a) {
          if (depth > 0 || !ready || ROLE === 'view') return o.apply(this, arguments);
          var already = false; try { already = n === 'loadExtensionIdSync' ? em.isExtensionLoaded(a) : em.isExtensionURLLoaded(a); } catch (_) {}
          var r = o.apply(this, arguments);
          if (!already && typeof a === 'string' && a.length < 200000) {
            Promise.resolve(r).then(function () { reserve(function () { var e = { type: 'vm', k: 'ext_add' }; e[n === 'loadExtensionIdSync' ? 'id' : 'url'] = a; return e; }); }, function () {});
          }
          return r;
        };
      });
    })();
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
          // 復元の中で addSprite が呼ばれる。それをもう一度送ると、相手に同じスプライトが2つできるので、ここで1回だけ送る
          var before = sprites(), rr; restoring++;
          try { rr = restore.apply(this, arguments); } catch (e) { restoring--; throw e; }
          var after = Promise.resolve(rr);
          after.then(function () { restoring--; }, function () { restoring--; });
          reserve(function () { return after.then(spriteAdded(before)); });
          return rr;
        };
      };
    })();
    // 削除は、「取り消し」で戻したときも、相手に伝える（コスチューム・音）
    function delWithRestore(name, snd) {
      var o = vm[name]; if (typeof o !== 'function') return; ORIG[name] = o;
      vm[name] = function (i) {
        var tg = vm.editingTarget;
        if (depth > 0 || !ready || !tg) return o.apply(this, arguments);
        var t = targetKey(tg), restore;
        depth++; try { restore = o.apply(this, arguments); } finally { depth--; }
        if (!restore) return restore;                                // 消せなかったとき（最後の1つなど）は、送らない
        reserve(function () { return { type: 'vm', k: snd ? 'snd_del' : 'cos_del', t: t, i: i }; });
        if (typeof restore !== 'function') return restore;
        return function () {
          var list = snd ? soundsOf(tg) : costumesOf(tg), n = list.length;
          var rr = restore.apply(this, arguments);
          reserve(function () {
            return Promise.resolve(rr).then(async function () {
              var l2 = snd ? soundsOf(tg) : costumesOf(tg); if (l2.length <= n) return null;
              var c = l2[l2.length - 1]; await sendAsset(c);
              return { type: 'vm', k: snd ? 'snd_add' : 'cos_add', t: t, c: info(c, snd) };
            });
          });
          return rr;
        };
      };
    }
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
    delWithRestore('deleteCostume', false);
    wrap('renameCostume', function (a) { var tg = vm.editingTarget, i = a[0], to = a[1], t = targetKey(tg); return function () { return { type: 'vm', k: 'cos_ren', t: t, i: i, to: costumesOf(tg)[i] ? costumesOf(tg)[i].name : to }; }; });
    wrap('reorderCostume', function (a) { var tg = byId(a[0]), t = targetKey(tg), i = a[1], j = a[2]; return function () { return { type: 'vm', k: 'cos_order', t: t, i: i, j: j }; }; });
    wrap('duplicateCostume', function (a) { var tg = vm.editingTarget, t = targetKey(tg), i = a[0]; return function () { return { type: 'vm', k: 'cos_dup', t: t, i: i }; }; });
    ['updateSvg', 'updateBitmap'].forEach(function (nm) {
      wrap(nm, function (a) {
        var tg = vm.editingTarget, i = a[0], t = targetKey(tg);
        return async function () { var c = costumesOf(tg)[i]; if (!c) return null; await sendAsset(c); return { type: 'vm', k: 'cos_set', t: t, i: i, c: info(c) }; };
      });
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
    delWithRestore('deleteSound', true);
    wrap('renameSound', function (a) { var tg = vm.editingTarget, i = a[0], to = a[1], t = targetKey(tg); return function () { return { type: 'vm', k: 'snd_ren', t: t, i: i, to: soundsOf(tg)[i] ? soundsOf(tg)[i].name : to }; }; });
    wrap('reorderSound', function (a) { var tg = byId(a[0]), t = targetKey(tg), i = a[1], j = a[2]; return function () { return { type: 'vm', k: 'snd_order', t: t, i: i, j: j }; }; });
    wrap('duplicateSound', function (a) { var tg = vm.editingTarget, t = targetKey(tg), i = a[0]; return function () { return { type: 'vm', k: 'snd_dup', t: t, i: i }; }; });
    wrap('updateSoundBuffer', function (a) {
      var tg = vm.editingTarget, i = a[0], t = targetKey(tg);
      return async function () { var c = soundsOf(tg)[i]; if (!c) return null; await sendAsset(c); return { type: 'vm', k: 'snd_set', t: t, i: i, c: info(c, true) }; };
    });
  }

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
  function builtinSrc(url) {
    try {
      var txt = decodeURIComponent(escape(atob(url.slice(url.indexOf(',') + 1))));
      for (var k in window) { if (/^__tw.*ExtSource$/.test(k) && typeof window[k] === 'string' && window[k] === txt) return true; }
    } catch (_) {}
    return false;
  }
  /* 部屋に残っている古い版の「ローカル変数/リスト」は、中身を使わず、今のエディタに組み込みの版を読み込む */
  function currentBuiltin(url) {
    try {
      if (builtinSrc(url)) return url;
      var m = /id: '(localVars|localLists)'/.exec(decodeURIComponent(escape(atob(url.slice(url.indexOf(',') + 1)))));
      var src = m && window[m[1] === 'localVars' ? '__twLocalVarsExtSource' : '__twLocalListsExtSource'];
      if (src) return 'data:application/javascript;base64,' + btoa(unescape(encodeURIComponent(src)));
    } catch (_) {}
    return url;
  }
  async function applyExt(e, vm) {
    var em = vm.extensionManager; if (!em) return;
    if (e.url && /^data:application\/javascript;base64,/.test(e.url)) {
      var cur = currentBuiltin(e.url);
      if (cur !== e.url) { var idm = /id: '(localVars|localLists)'/.exec(decodeURIComponent(escape(atob(e.url.slice(e.url.indexOf(',') + 1))))); if (idm && em.isExtensionLoaded(idm[1])) return; e = Object.assign({}, e, { url: cur }); }
    }
    depth++;
    try {
      if (e.id) { if (!em.isExtensionLoaded(e.id)) ORIG.em_loadExtensionIdSync.call(em, e.id); }
      else if (e.url && /^https:\/\/extensions\.turbowarp\.org\//.test(e.url)) {
        try { window.__twxPatchSecurity && window.__twxPatchSecurity(); } catch (_) {}
        if (!em.isExtensionURLLoaded(e.url)) await ORIG.em_loadExtensionURL.call(em, e.url);
      } else if (e.url && /^data:application\/javascript;base64,/.test(e.url) && builtinSrc(e.url)) {
        /* このエディタに組み込みの拡張機能 (ローカル変数・拡張演算など): 中身が一致するものだけ読み込む */
        var sm = em.securityManager, og = sm && sm.getSandboxMode;
        if (sm) sm.getSandboxMode = function (u) { return u === e.url ? Promise.resolve('unsandboxed') : (og ? og.apply(this, arguments) : Promise.resolve('worker')); };
        try { if (!em.isExtensionURLLoaded(e.url)) await ORIG.em_loadExtensionURL.call(em, e.url); } finally { if (sm) sm.getSandboxMode = og; }
      } else if (e.url) { status('だれかが独自の拡張機能を追加しました。あなたの画面にも入れるには、「拡張機能」から、追加してください'); return; }
    } catch (err) { console.warn('[collab] 拡張機能を追加できませんでした', err); }
    finally { depth--; }
    try { window.__twxRefreshToolbox && window.__twxRefreshToolbox(); } catch (_) {}
  }
  async function applyVm(e) {
    var vm = vmRef(), rt = vm.runtime, prev = vm.editingTarget, tg;
    if (e.k === 'ext_add') return applyExt(e, vm);
    if (e.k === 'var_val') return applyVarVals(e, vm);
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


  // ===================== 他の人のカーソル・いま触っている場所 =====================
  // 自分の様子（見ているスプライト・カーソルの位置・選んでいるブロック）を、軽い別経路（presence）で送り、
  // 相手の分は、ブロックの画面の上に重ねて描く。履歴（op）には残さない
  var drawRaf = 0, myP = { t: null, x: null, y: null, sel: null, drag: false, did: null, dx: null, dy: null }, sentP = '', presSending = false, presTimer = 0, pollT = 0, drawT = 0, tileT = 0;
  var ov = null, els = {}, dbg = {};
  function colorOf(cid) { var h = 0; for (var i = 0; i < cid.length; i++) h = (h * 31 + cid.charCodeAt(i)) % 360; return 'hsl(' + h + ',70%,42%)'; }
  function nameOf(cid) { var p = peers.filter(function (x) { return x.cid === cid; })[0]; return p ? p.name : 'ゲスト'; }
  function whereName(t) { return t ? (t.s ? 'ステージ' : (t.n || '')) : ''; }
  function whereOf(cid) { var e = pres[cid]; return e ? whereName(e.p && e.p.t) : ''; }
  function myWhere() { return whereName(myP.t); }
  function sameT(a, b) { return !!a && !!b && !!a.s === !!b.s && (a.n || '') === (b.n || ''); }
  // ---------- スプライト一覧に、いま、そのスプライトを開いている人のアイコンを出す ----------
  var tileCss = document.createElement('style');
  tileCss.textContent = '#inspectorTargets .inspector-target-button{position:relative}' +
    '.twc-co-tv{position:absolute;top:-9px;left:6px;display:flex;flex-direction:row;pointer-events:none;z-index:3}' +
    '.twc-co-tv i{display:block;width:20px;height:20px;margin-right:-6px;border-radius:50%;border:2px solid #fff;box-sizing:border-box;background-size:cover;background-position:center;color:#fff;font:800 10px/16px system-ui;text-align:center;font-style:normal;box-shadow:0 1px 4px rgba(0,0,0,.3)}';
  document.head.appendChild(tileCss);
  function clearTiles() { Array.prototype.forEach.call(document.querySelectorAll('.twc-co-tv'), function (n) { n.remove(); }); }
  function paintTiles() {
    var vm = vmRef(), box = document.getElementById('inspectorTargets');
    if (!vm || !box) return;
    var now = Date.now(), tiles = box.querySelectorAll('.inspector-target-button[data-tw-id]');
    Array.prototype.forEach.call(tiles, function (tile) {
      var tg; try { tg = vm.runtime.getTargetById(tile.getAttribute('data-tw-id')); } catch (_) {}
      var who = [];
      if (tg) {
        var key = targetKey(tg);
        Object.keys(pres).forEach(function (cid) {
          var e = pres[cid]; if (cid === CID || !e || now - e.at > 8000 || !e.p) return;
          if (sameT(e.p.t, key)) who.push(cid);
        });
      }
      var old = tile.querySelector(':scope > .twc-co-tv'), sig = who.join(',') + '|' + who.map(function (c2) { return avaId(nameOf(c2)); }).join(',');
      if (!who.length) { if (old) old.remove(); return; }
      if (old && old.getAttribute('data-sig') === sig) return;
      if (old) old.remove();
      var wrap = document.createElement('div'); wrap.className = 'twc-co-tv'; wrap.setAttribute('data-sig', sig);
      who.slice(0, 3).forEach(function (cid) {
        var i = document.createElement('i'), nm = nameOf(cid), aid = avaId(nm);
        i.style.background = colorOf(cid); i.title = nm + ' が、ここを編集中';
        if (aid) { i.style.backgroundImage = 'url(https://uploads.scratch.mit.edu/get_image/user/' + aid + '_60x60.png)'; } else i.textContent = String(nm || '?').trim().charAt(0).toUpperCase() || '?';
        wrap.appendChild(i);
      });
      tile.appendChild(wrap);
    });
  }
  function onPres(d) {
    if (!d || !d.cid || d.cid === CID) return;
    var before = whereOf(d.cid);
    pres[d.cid] = { p: d.p || {}, at: Date.now() };
    if (whereOf(d.cid) !== before) paint();                         // 別のスプライトに移ったら、上のバーを書き直す
  }
  function sendPres() {
    if (presTimer || !ready || closedByUs) return;
    presTimer = setTimeout(function () {
      presTimer = 0;
      var s = JSON.stringify(myP);
      if (s === sentP) return;
      if (presSending) { sendPres(); return; }                      // 前の送信が終わってから、最新の様子だけ送る
      presSending = true; sentP = s;
      jpost('presence', { room: ROOM, cid: CID, p: myP }).then(function (r) { if (!r.ok) sentP = ''; }, function () { sentP = ''; }).then(function () { presSending = false; });
    }, 100);
  }
  function toWs(ws, cx, cy) {                                       // 画面の座標 -> ブロックの画面（ワークスペース）の座標
    try { var m = ws.getCanvas().getScreenCTM(); if (!m) return null; var v = m.inverse(); return { x: Math.round(v.a * cx + v.c * cy + v.e), y: Math.round(v.b * cx + v.d * cy + v.f) }; } catch (_) { return null; }
  }
  function fromWs(ws, x, y) {
    try { var m = ws.getCanvas().getScreenCTM(); if (!m) return null; return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f }; } catch (_) { return null; }
  }
  function onPointer(e) {
    if (!ready) return;
    var ws = window.__inspWS, svg = ws && ws.getParentSvg && ws.getParentSvg(), pt = null;
    if (svg && e.target && svg.contains(e.target) && !(e.target.closest && e.target.closest('.blocklyFlyout'))) pt = toWs(ws, e.clientX, e.clientY);
    if (!pt && e.pointerType === 'touch') return;                  // 指は、離れても、最後に触った場所を残す（iPadにはマウスのカーソルがない）
    var x = pt ? pt.x : null, y = pt ? pt.y : null;
    var ws2 = window.__inspWS, dragging = false;
    try { dragging = !!(ws2 && ws2.isDragging && ws2.isDragging()); } catch (_) {}
    if (dragging && myP.sel) { readDrag(myP.sel); myP.drag = true; }
    if (x === myP.x && y === myP.y && !dragging) return;
    myP.x = x; myP.y = y; sendPres();
  }
  function readDrag(id) {              // 動かしているブロックの、いまの位置（ブロックの画面の座標）
    try {
      var b = window.__inspWS.getBlockById(id), xy = b && b.getRelativeToSurfaceXY();
      if (xy) { myP.did = id; myP.dx = Math.round(xy.x); myP.dy = Math.round(xy.y); }
    } catch (_) {}
  }
  function pollMine() {
    var tg = window.__twxTarget && window.__twxTarget(), tk = tg ? targetKey(tg) : null, ws = window.__inspWS, B = window.Blockly;
    var sel = null, drag = false;
    try { var b = B && B.selected; if (b && b.id && !(b.isShadow && b.isShadow())) sel = b.id; } catch (_) {}
    try { drag = !!(ws && ws.isDragging && ws.isDragging()); } catch (_) {}
    if (drag && sel) readDrag(sel);
    var moved = !sameT(tk, myP.t);
    if (moved) { myP.t = tk; myP.x = myP.y = null; }
    if (moved || sel !== myP.sel || drag !== myP.drag) { myP.sel = sel; myP.drag = drag; if (!drag) { myP.did = null; myP.dx = myP.dy = null; } else if (sel) readDrag(sel); if (moved) paint(); sendPres(); }
  }
  function makeEl(cid) {
    var col = colorOf(cid), cur = document.createElement('div'), box = document.createElement('div'), tag = document.createElement('span'), name = document.createElement('span');
    cur.style.cssText = 'position:fixed;left:0;top:0;display:none;will-change:transform';
    cur.innerHTML = '<svg width="18" height="22" viewBox="0 0 18 22" style="display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))"><path d="M1 1 L1 17 L5.5 13 L9 20.5 L12 19 L8.6 11.8 L14.5 11.8 Z" fill="' + col + '" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/></svg>';
    name.style.cssText = 'position:absolute;left:14px;top:16px;padding:1px 7px;border-radius:9px;color:#fff;font:700 11px/16px system-ui,sans-serif;white-space:nowrap;background:' + col;
    cur.appendChild(name);
    box.style.cssText = 'position:fixed;left:0;top:0;display:none;box-sizing:border-box;border:2px solid ' + col + ';border-radius:7px;box-shadow:0 0 0 1px rgba(255,255,255,.7)';
    tag.style.cssText = 'position:absolute;left:-2px;top:-18px;padding:0 6px;border-radius:6px 6px 6px 0;color:#fff;font:700 10px/16px system-ui,sans-serif;white-space:nowrap;background:' + col;
    box.appendChild(tag);
    var ghost = document.createElement('div'), gtag = document.createElement('span');
    ghost.style.cssText = 'position:fixed;left:0;top:0;display:none;box-sizing:border-box;border:2px dashed ' + col + ';border-radius:7px;background:' + col + '33;box-shadow:0 4px 14px rgba(0,0,0,.25)';
    gtag.style.cssText = 'position:absolute;left:-2px;top:-18px;padding:0 6px;border-radius:6px 6px 6px 0;color:#fff;font:700 10px/16px system-ui,sans-serif;white-space:nowrap;background:' + col;
    ghost.appendChild(gtag);
    ov.appendChild(cur); ov.appendChild(box); ov.appendChild(ghost);
    return { cur: cur, box: box, tag: tag, name: name, ghost: ghost, gtag: gtag };
  }
  function drawPeers() {
    if (!ov || !ov.isConnected) return;
    var ws = window.__inspWS, tg = window.__twxTarget && window.__twxTarget(), tk = tg ? targetKey(tg) : null;
    var svg = ws && ws.getParentSvg && ws.getParentSvg(), rc = svg && svg.isConnected ? svg.getBoundingClientRect() : null;
    var shown = !!rc && rc.width > 0 && rc.height > 0, now = Date.now();
    Object.keys(els).forEach(function (c) { if (!pres[c] || now - pres[c].at > 90000) { try { ov.removeChild(els[c].cur); ov.removeChild(els[c].box); ov.removeChild(els[c].ghost); } catch (_) {} delete els[c]; } });
    Object.keys(pres).forEach(function (cid) {
      if (cid === CID) return;
      var e = pres[cid], p = e.p || {};
      if (now - e.at > 90000) return;
      var el = els[cid] || (els[cid] = makeEl(cid));
      var same = shown && sameT(p.t, tk), nm = nameOf(cid), fade = now - e.at > 6000 ? '.4' : '1';
      el.name.textContent = nm;
      var q = same && p.x != null && p.y != null ? fromWs(ws, p.x, p.y) : null, q0 = q, edge = false, arrow = '';
      if (q) {   // 自分の画面の外にあるときは、端に寄せて、向きの矢印を付ける（スクロールやズームは人ごとに違うため）
        var M = 14, ex = Math.min(Math.max(q.x, rc.left + M), rc.right - M), ey = Math.min(Math.max(q.y, rc.top + M), rc.bottom - M);
        if (ex !== q.x || ey !== q.y) {
          edge = true; q = { x: ex, y: ey };
          arrow = (q0.y < rc.top ? '↑' : q0.y > rc.bottom ? '↓' : '') + (q0.x < rc.left ? '←' : q0.x > rc.right ? '→' : '');
        }
      }
      dbg[cid] = { same: same, shown: shown, wx: p.x, wy: p.y, sx: q0 && Math.round(q0.x), sy: q0 && Math.round(q0.y), rc: rc && [Math.round(rc.left), Math.round(rc.top), Math.round(rc.right), Math.round(rc.bottom)], edge: edge };
      if (q) {
        el.name.textContent = nm + (edge ? ' ' + arrow : '');
        el.cur.style.display = 'block'; el.cur.style.opacity = edge ? '.6' : fade; el.cur.style.transform = 'translate(' + Math.round(q.x) + 'px,' + Math.round(q.y) + 'px)';
      } else el.cur.style.display = 'none';
      var r = null;
      if (same && p.sel && ws.getBlockById) {
        try { var b = ws.getBlockById(p.sel), node = b && (b.svgPath_ || (b.getSvgRoot && b.getSvgRoot())); if (node) r = node.getBoundingClientRect(); } catch (_) {}
      }
      if (r && r.width > 0 && r.right >= rc.left && r.left <= rc.right && r.bottom >= rc.top && r.top <= rc.bottom) {
        el.box.style.display = 'block'; el.box.style.opacity = fade; el.box.style.borderStyle = p.drag ? 'dashed' : 'solid';
        el.box.style.transform = 'translate(' + Math.round(r.left - 2) + 'px,' + Math.round(r.top - 2) + 'px)';
        el.box.style.width = Math.round(r.width + 4) + 'px'; el.box.style.height = Math.round(r.height + 4) + 'px';
        el.tag.textContent = nm + (p.drag ? ' が移動中（ここにあったブロック）' : ' が選択中');
        if (p.drag) el.box.style.opacity = '.55';
        // 動かしている最中は、相手が運んでいる位置に、枠を動かして見せる
        el.ghost.style.display = 'none';
        if (p.drag && p.dx != null && p.dy != null) {
          try {
            var b0 = ws.getBlockById(p.sel), xy0 = b0 && b0.getRelativeToSurfaceXY(), k = ws.getCanvas().getScreenCTM().a || 1;
            if (xy0) {
              var gx = r.left - 2 + (p.dx - xy0.x) * k, gy = r.top - 2 + (p.dy - xy0.y) * k;
              el.ghost.style.display = 'block'; el.ghost.style.opacity = fade;
              el.ghost.style.transform = 'translate(' + Math.round(gx) + 'px,' + Math.round(gy) + 'px)';
              el.ghost.style.width = Math.round(r.width + 4) + 'px'; el.ghost.style.height = Math.round(r.height + 4) + 'px';
              el.gtag.textContent = nm + ' が移動中';
            }
          } catch (_) {}
        }
      } else { el.box.style.display = 'none'; el.ghost.style.display = 'none'; }
    });
  }
  // 相手が動かしているブロックは、触れないようにする（つかもうとしても、動かない）
  function lockedNodes() {
    var ws = window.__inspWS, tg = window.__twxTarget && window.__twxTarget(), tk = tg ? targetKey(tg) : null, out = [], now = Date.now();
    if (!ws || !ws.getBlockById) return out;
    Object.keys(pres).forEach(function (cid) {
      var e = pres[cid], p = e.p || {};
      if (cid === CID || !p.drag || !p.sel || now - e.at > 8000 || !sameT(p.t, tk)) return;
      try { var b = ws.getBlockById(p.sel), n = b && b.getSvgRoot && b.getSvgRoot(); if (n) out.push({ n: n, who: nameOf(cid) }); } catch (_) {}
    });
    return out;
  }
  var lockToast = 0;
  function onLockCheck(e) {
    if (!ready || !e.target || !e.target.closest) return;
    var L = lockedNodes(); if (!L.length) return;
    for (var i = 0; i < L.length; i++) {
      if (L[i].n.contains(e.target)) {
        e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        if (Date.now() - lockToast > 2000) { lockToast = Date.now(); status(L[i].who + ' さんが移動中のブロックです'); setTimeout(function () { status(''); }, 1600); }
        return;
      }
    }
  }
  var LOCK_EVS = ['pointerdown', 'mousedown', 'touchstart'];
  function startPresence() {
    if (ov) return;
    LOCK_EVS.forEach(function (n) { document.addEventListener(n, onLockCheck, { capture: true, passive: false }); });
    ov = document.createElement('div'); ov.id = 'twc-co-ov';
    ov.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483600';
    document.body.appendChild(ov);
    document.addEventListener('pointermove', onPointer, true);
    document.addEventListener('pointerdown', onPointer, true);     // タップしただけでも、位置を送る
    pollT = setInterval(pollMine, 150);
    drawT = 1; (function loop() { if (!drawT) return; try { drawPeers(); } catch (_) {} drawRaf = requestAnimationFrame(loop); })();   // スクロールやズームに、1コマも遅れずに付いていく
    tileT = setInterval(paintTiles, 400);
    pollMine(); sendPres();
  }
  function stopPresence() {
    clearInterval(pollT); drawT = 0; cancelAnimationFrame(drawRaf); clearInterval(tileT); clearTimeout(presTimer); clearTiles();
    document.removeEventListener('pointermove', onPointer, true);
    document.removeEventListener('pointerdown', onPointer, true);
    LOCK_EVS.forEach(function (n) { document.removeEventListener(n, onLockCheck, true); });
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    ov = null; els = {};
  }


  // ---------- 部屋の設定（作った人だけ） ----------
  var checked = false, panel = null;
  var setBtn = document.createElement('button');
  setBtn.id = 'twc-co-set'; setBtn.type = 'button'; setBtn.className = 'gear'; setBtn.title = '部屋の設定'; setBtn.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  setBtn.style.display = 'none';
  (function () { var lk = bar.querySelector('#twc-co-link'); if (lk) bar.insertBefore(setBtn, lk); else bar.appendChild(setBtn); })();
  setBtn.addEventListener('click', function () { openSettings(); });

  function precheck() {   // 入る前に、部屋があるか・入れるか・自分が作った人か、を調べる
    var q = 'room=' + ROOM + '&name=' + encodeURIComponent(NAME) + (OKEY ? '&ok=' + encodeURIComponent(OKEY) : '');
    return fetch(url('room-info', q), { cache: 'no-store' }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 404 && d && d.error === 'no_room') { closedByUs = true; status('この部屋は、見つかりません（削除されたかもしれません）'); return false; }
        if (r.ok) {
          if (d.title) ROOMTITLE = d.title;
          if (d.access) ACCESS = d.access;
          IS_OWNER = !!d.owner; setBtn.style.display = IS_OWNER ? '' : 'none';
          if (d.allowed === false) { closedByUs = true; status('この部屋は、入れる人が決まっています。作った人に、「' + NAME + '」を許可してもらってください'); return false; }
        }
        return true;
      });
    }, function () { return true; });
  }
  function gone(msg) {   // 部屋が消えた / 外された
    leave(); status(msg); IS_OWNER = false; setBtn.style.display = 'none'; closeSettings();
    setTimeout(function () { try { parent.postMessage({ twc: 'collab-exit' }, '*'); } catch (_) {} }, 6000);
  }
  function closeSettings() { if (panel && panel.parentNode) panel.parentNode.removeChild(panel); panel = null; }
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function openSettings() {
    if (panel) { closeSettings(); return; }
    var BTN = 'border:0;border-radius:999px;padding:8px 16px;font:700 13px system-ui;cursor:pointer;';
    panel = el('div', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);font:14px/1.5 system-ui,sans-serif');
    var box = el('div', 'width:min(92vw,430px);max-height:88vh;overflow:auto;box-sizing:border-box;background:#fff;color:#222;border-radius:14px;padding:18px;box-shadow:0 10px 40px rgba(0,0,0,.4)');
    panel.appendChild(box);
    box.appendChild(el('div', 'font-weight:800;font-size:16px;margin-bottom:10px', '部屋の設定'));

    box.appendChild(el('label', 'display:block;font-weight:700;margin:8px 0 4px', '部屋の名前'));
    var tin = el('input', 'width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #bbb;border-radius:8px;font:inherit');
    tin.maxLength = 40; tin.value = ROOMTITLE; box.appendChild(tin);

    box.appendChild(el('div', 'font-weight:700;margin:14px 0 4px', '入れる人・編集できる人'));
    var rOpen = document.createElement('input'), rView = document.createElement('input'), rPriv = document.createElement('input');
    rOpen.type = rView.type = rPriv.type = 'radio'; rOpen.name = rView.name = rPriv.name = 'twc-co-access';
    var l1 = el('label', 'display:block;margin:3px 0'), l3 = el('label', 'display:block;margin:3px 0'), l2 = el('label', 'display:block;margin:3px 0');
    l1.appendChild(rOpen); l1.appendChild(document.createTextNode(' 誰でも入れて、編集もできる（一覧に出ます）'));
    l3.appendChild(rView); l3.appendChild(document.createTextNode(' 誰でも見られる。編集は、指定した人だけ（一覧に出ます）'));
    l2.appendChild(rPriv); l2.appendChild(document.createTextNode(' 指定した人だけ入れる。編集か、見るだけかを選べる（一覧に出ません）'));
    box.appendChild(l1); box.appendChild(l3); box.appendChild(l2);
    var lab1 = el('div', 'font-weight:700;margin:10px 0 2px;font-size:13px', '編集できる人（1行に1人）');
    var ta = el('textarea', 'width:100%;box-sizing:border-box;min-height:72px;padding:8px 10px;border:1px solid #bbb;border-radius:8px;font:inherit;resize:vertical');
    ta.placeholder = '名前';
    var lab2 = el('div', 'font-weight:700;margin:10px 0 2px;font-size:13px', '見るだけの人（1行に1人）');
    var tv = el('textarea', 'width:100%;box-sizing:border-box;min-height:72px;padding:8px 10px;border:1px solid #bbb;border-radius:8px;font:inherit;resize:vertical');
    tv.placeholder = '名前';
    box.appendChild(lab1); box.appendChild(ta); box.appendChild(lab2); box.appendChild(tv);
    var hint = el('div', 'font-size:12px;color:#666;margin-top:6px', '名前は、その人が入るときに入れる名前と同じにしてください（大文字・小文字は区別しません）。あなた（部屋を作った人）は、いつでも編集できます。');
    box.appendChild(hint);
    var accNow = function () { return rPriv.checked ? 'private' : rView.checked ? 'view' : 'open'; };
    var sync = function () { var a = accNow(); var showA = a !== 'open', showV = a === 'private'; lab1.style.display = ta.style.display = showA ? '' : 'none'; lab2.style.display = tv.style.display = showV ? '' : 'none'; hint.style.display = showA ? '' : 'none'; };
    rOpen.addEventListener('change', sync); rView.addEventListener('change', sync); rPriv.addEventListener('change', sync);
    var setAcc = function (a) { rOpen.checked = a !== 'private' && a !== 'view'; rView.checked = a === 'view'; rPriv.checked = a === 'private'; sync(); };
    setAcc(ACCESS);

    var msg = el('div', 'min-height:20px;margin-top:10px;font-weight:700;color:#1a7f37');
    box.appendChild(msg);
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px');
    var save = el('button', BTN + 'background:#4d97ff;color:#fff', '保存'), close = el('button', BTN + 'background:#e6e9ef;color:#333', '閉じる');
    var del = el('button', BTN + 'background:#fff;color:#d33;border:1px solid #d33;margin-left:auto', '部屋を削除');
    save.type = close.type = del.type = 'button';
    row.appendChild(save); row.appendChild(close); row.appendChild(del); box.appendChild(row);
    document.body.appendChild(panel);
    panel.addEventListener('click', function (e) { if (e.target === panel) closeSettings(); });
    close.addEventListener('click', closeSettings);

    var say = function (t, bad) { msg.textContent = t; msg.style.color = bad ? '#d33' : '#1a7f37'; };
    fetch(url('room-info', 'room=' + ROOM + '&name=' + encodeURIComponent(NAME) + '&ok=' + encodeURIComponent(OKEY)), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (!panel || !d) return;
      if (d.title) tin.value = d.title;
      if (d.access) setAcc(d.access);
      if (Array.isArray(d.allow)) ta.value = d.allow.join('\n');
      if (Array.isArray(d.viewers)) tv.value = d.viewers.join('\n');
    }).catch(function () {});

    var warned = '';
    save.addEventListener('click', function () {
      var allow = ta.value.split(/[\n,、]+/).map(function (s) { return s.trim(); }).filter(Boolean), acc = accNow();
      var viewers = tv.value.split(/[\n,、]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (acc === 'private') {   // いま入っている人で、外れる人がいるときは、一度、知らせる
        var low = allow.concat(viewers).map(function (s) { return s.toLowerCase(); });
        var out = peers.filter(function (p) { return p.cid !== CID && low.indexOf(String(p.name || '').toLowerCase()) < 0; }).map(function (p) { return p.name; });
        var sig = out.join('\u0001');
        if (out.length && warned !== sig) { warned = sig; say(out.join('、') + ' さんが、部屋から外れます。よければ、もう一度「保存」を押してください', true); return; }
      }
      save.disabled = true; say('保存しています…');
      jpost('settings', { room: ROOM, key: OKEY, title: tin.value.trim(), access: acc, allow: allow, viewers: viewers }).then(function (r) { return r.json().then(function (d) { return { r: r, d: d }; }); }).then(function (x) {
        save.disabled = false;
        if (!x.r.ok) { say(x.d && x.d.error === 'not_owner' ? 'この部屋を作った人だけが、変えられます' : '保存できませんでした', true); return; }
        ROOMTITLE = x.d.title || ROOMTITLE; ACCESS = x.d.access || ACCESS; paint(); warned = '';
        say('保存しました');
      }).catch(function () { save.disabled = false; say('サーバーにつなげません', true); });
    });
    var armed = 0;
    del.addEventListener('click', function () {
      if (!armed) { armed = setTimeout(function () { armed = 0; del.textContent = '部屋を削除'; }, 5000); del.textContent = 'もう一度押すと、部屋と作品が消えます'; return; }
      clearTimeout(armed); armed = 0; del.disabled = true; say('削除しています…');
      jpost('delete', { room: ROOM, key: OKEY }).then(function (r) {
        if (!r.ok) { del.disabled = false; del.textContent = '部屋を削除'; say('削除できませんでした', true); return; }
        try { localStorage.removeItem('twc_co_key_' + ROOM); } catch (_) {}
        gone('部屋を削除しました');
        try { parent.postMessage({ twc: 'collab-exit' }, '*'); } catch (_) {}
      }).catch(function () { del.disabled = false; del.textContent = '部屋を削除'; say('サーバーにつなげません', true); });
    });
  }

  window.__twcCollab = { cid: CID, room: ROOM, state: function () { return { ready: ready, appliedSeq: appliedSeq, ln: ln, queued: queue.length, peers: peers.length, donor: donor, pres: pres, me: myP, draw: dbg }; }, locked: function () { return lockedNodes().length; } };
  connect();
})();
