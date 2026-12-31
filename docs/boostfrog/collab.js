/* 共同編集（みんなで同じプロジェクトのブロックを、リアルタイムに組む）
 *   ?collab=部屋ID&api=サーバーのURL&name=名前&new=blank|pick  で開いたときだけ動く。
 *   しくみ: ブロックの操作（Blocklyのイベント）を、サーバー経由で全員に、同じ順番で配って再生する。
 *   新しく入った人は、すでに部屋にいる人から、いまのプロジェクト（sb3）をもらってから、続きの操作を受け取る。 */
(function () {
  'use strict';
  var P = new URLSearchParams(location.search);
  var ROOM = P.get('collab');
  if (!ROOM || !/^[a-z0-9]{6,16}$/.test(ROOM)) return;
  var API = String(P.get('api') || (location.hostname === '0823ils.github.io' ? 'https://twc-host.duckdns.org' : '')).replace(/\/+$/, '');
  var SAFE = /^(https:\/\/twc-host\.duckdns\.org|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(API);   // ログインの署名や、部屋の鍵を渡してよいサーバー
  var NAME = String(P.get('name') || 'ゲスト').slice(0, 20);      // 画面に出る名前
  var USER = String(P.get('user') || NAME).slice(0, 20);           // ログイン名。編集できる人かどうかは、こちらで決まる
  function loginName() { try { var u = JSON.parse(localStorage.getItem('twc_user') || 'null'); return u && u.token && u.expires_at > Date.now() ? String(u.username || '').slice(0, 20) : ''; } catch (_) { return ''; } }
  (function () { var u = loginName(); if (!u || u === USER) return; if (NAME === USER) NAME = u; USER = u; })();   // 前のアカウントの名前が、アドレスに残っていても、今ログインしている人として入る
  window.addEventListener('storage', function (e) { if (e.key === 'twc_user' && parent === window && loginName() && loginName() !== USER) location.reload(); });   // 別のタブで切り替えたとき（サイトの中では、外側のページが読み込み直す）
  var NEWMODE = P.get('new') === 'pick' ? 'pick' : 'blank';
  var OKEY = (function () { var k = P.get('ok') || ''; if (!SAFE) return ''; var o = window.TwcCoKey ? TwcCoKey.own(ROOM) : ''; if (o) k = TwcCoKey.get(ROOM, USER); return /^[a-f0-9]{8,64}$/.test(k) ? k : ''; })();   // 部屋を作った人の合言葉（作った人のブラウザにだけ、保存されている）
  var ROOMTITLE = '', ACCESS = 'open', IS_OWNER = false, IS_ADMIN = false, ROLE = 'edit';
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
    '<button id="twc-co-todo" type="button" title="ToDo" aria-label="ToDo"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6l1.5 1.5L7 5"/><path d="M3 13l1.5 1.5L7 12"/><path d="M11 6h10M11 13h10M11 20h10M4 20h2"/></svg><i class="bdg"></i></button>' +
    '<button id="twc-co-model" type="button" title="3Dモデル" aria-label="3Dモデル"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z"/><path d="M4.3 7.6L12 12l7.7-4.4M12 12v9"/></svg></button>' +
    '<button id="twc-co-link" type="button" title="この部屋のリンクをコピー"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg></button>' +
    '<button id="twc-co-exit" type="button" title="この部屋から退出"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/></svg></button>';
  // 左下に置く小さな「部屋のカプセル」: 参加者のアイコン｜チャット・リンク・設定・退出（アイコンだけ。説明は、マウスを乗せると出る）
  var barCss = document.createElement('style');
  barCss.textContent =
    '#twc-co-bar{display:flex;align-items:center;gap:4px;height:46px;box-sizing:border-box;padding:0 6px 0 12px;border-radius:999px;background:rgba(22,30,48,.9);color:#fff;font:600 12px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 8px 28px rgba(10,20,50,.28),0 0 0 1px rgba(255,255,255,.07) inset;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);max-width:calc(100vw - 92px)}' +
    '#twc-co-bar .dot{width:8px;height:8px;border-radius:50%;background:#f5a623;flex:none;margin-right:8px;box-shadow:0 0 0 3px rgba(255,255,255,.08)}' +
    'body.twc-inroom:not(.bfh-open):not(.tw-kbmode){--cob:58px}body.twc-inroom:not(.bfh-open):not(.tw-kbmode) .main{padding-bottom:64px!important}body.twc-inroom:not(.bfh-open):not(.tw-kbmode) .stage-controlbar{min-width:min(100%,600px)!important}' +   // バーの分だけ、実行画面と作品の名前を上に寄せる
    '#twc-co-bar .sep{width:1px;height:20px;background:rgba(255,255,255,.16);margin:0 6px;flex:none}' +
    '#twc-co-text{display:flex;align-items:center;min-width:0;overflow:hidden;padding:4px;margin:-4px}' +
    '#twc-co-text .av.ai{background:#7c4dff;font-size:11px;letter-spacing:.02em}#twc-co-text .av.ai.idle{background:#4b4270;color:#bdb2e0}' +
    '#twc-co-text .av.ai.busy{animation:twcAi 1.4s ease-in-out infinite}@keyframes twcAi{0%,100%{box-shadow:0 0 0 0 rgba(160,130,255,.9)}50%{box-shadow:0 0 0 3px rgba(160,130,255,.35)}}' +
    '#twc-co-text .ait{margin-left:8px;min-width:0;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#d9ceff}' +
    '#twc-co-text .ait>b{font:inherit;display:inline-block;white-space:nowrap}#twc-co-text .ait.flow{text-overflow:clip}' +
    '#twc-co-text .ait.flow>b{will-change:transform}#twc-co-text .ait.flow{--m:linear-gradient(90deg,transparent,#000 18px,#000 calc(100% - 18px),transparent);-webkit-mask:var(--m) -18px 0/calc(100% + 18px) 100% no-repeat;mask:var(--m) -18px 0/calc(100% + 18px) 100% no-repeat}' +
    '#twc-co-text .res{color:#8ff0b8}#twc-co-text .res.ng{color:#ffb4a8}#twc-co-text .ait{font-variant-numeric:tabular-nums}#twc-co-text .think{flex:none}#twc-co-text .think i{font-style:normal;animation:twcTk 1.2s infinite}#twc-co-text .think i:nth-child(2){animation-delay:.2s}#twc-co-text .think i:nth-child(3){animation-delay:.4s}@keyframes twcTk{0%,60%,100%{opacity:.25}30%{opacity:1}}' +
    '#twc-co-text .rt,#twc-co-text .av:not(.me){cursor:pointer}#twc-co-text .rt .cv{vertical-align:-1px;margin-left:4px;opacity:.7}#twc-co-text .rt:hover,#twc-co-text .rt:focus-visible{color:#fff}#twc-co-text .av.fol{box-shadow:0 0 0 2px #38d26b}#twc-co-bar #twc-co-text .snd{width:26px;height:26px;margin-left:6px;background:var(--brand);color:#fff}' +
    '@media (max-width:700px){#twc-co-bar #twc-co-text .rn{display:none}#twc-co-bar #twc-co-text .rt{flex:none;justify-content:center;width:28px;height:28px;min-width:0;margin:0 6px 0 0;padding:0;border-radius:50%;background:rgba(255,255,255,.12)}#twc-co-bar #twc-co-text .rt>svg:not(.cv),#twc-co-text .ro b{display:none}#twc-co-bar #twc-co-text .ro{flex:none;padding-left:8px;padding-right:8px}#twc-co-bar .dot{margin-right:6px}#twc-co-bar .sep{margin:0 2px}#twc-co-text .rt .cv{margin:0;opacity:1}#twc-co-text .ait{position:absolute;left:12px;bottom:52px;margin:0;max-width:calc(100% - 24px);box-sizing:border-box;padding:6px 12px;border-radius:999px;background:rgba(22,30,48,.94);box-shadow:0 4px 14px rgba(10,20,50,.28)}}@media (max-width:700px){#twc-co-text .ait.flow{-webkit-mask:none;mask:none;clip-path:inset(0 round 999px)}#twc-co-text .ait.flow::before,#twc-co-text .ait.flow::after{content:"";position:absolute;z-index:1;top:0;bottom:0;left:0;width:22px;background:linear-gradient(90deg,#161e30 25%,rgba(22,30,48,0))}#twc-co-text .ait.flow::after{left:auto;right:0;transform:scaleX(-1)}}@media (prefers-reduced-motion:reduce){#twc-co-text .av.ai.busy{animation:none;box-shadow:0 0 0 2px #a082ff}}' +
    '#twc-co-text .rt{display:flex;align-items:center;max-width:145px;min-width:52px;white-space:nowrap;margin-right:10px;color:#dbe4f7}#twc-co-text .rt svg{flex:none}#twc-co-text .rn{min-width:0;overflow:hidden;text-overflow:ellipsis}' +
    '#twc-co-text .av{width:28px;height:28px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;color:#fff;font:800 12px system-ui;border:2px solid #1b2540;margin-left:-8px;position:relative}' +
    '#twc-co-text .rt+.av{margin-left:0}#twc-co-text .av.me{box-shadow:0 0 0 2px #fff}' +
    '#twc-co-text .more{margin-left:4px;padding:6px 2px;color:#c9d5ea;font-weight:700;cursor:pointer}' +
    '#twc-co-bar button{position:relative;flex:none;width:34px;height:34px;padding:0;border:0;border-radius:50%;display:flex;align-items:center;justify-content:center;background:transparent;color:#e6ecfa;cursor:pointer;transition:background .15s,color .15s}' +
    '#twc-co-bar button:hover{background:rgba(255,255,255,.14);color:#fff}#twc-co-bar button.on{background:var(--brand);color:#fff}' +
    '#twc-co-bar #twc-co-exit:hover{background:#e5484d}' +
    '#twc-co-badge{display:none;position:absolute;top:-2px;right:-2px;min-width:16px;height:16px;padding:0 4px;box-sizing:border-box;border-radius:8px;background:#ff4d4d;color:#fff;font:800 10px/16px system-ui;font-style:normal;text-align:center}' +
    '#twc-co-text .ro b{font:inherit}@media (max-width:380px){#twc-co-bar{left:44px!important;max-width:calc(100vw - 52px)!important}}@media (max-width:700px){body:not(.bfh-open):not(#_) #twc-co-bar{left:12px!important;max-width:calc(100vw - 24px)!important}}' +
    /* 画面のキーボードやゲームパッドが出ているときは、キーに重ならない所へよける */
    'body.tw-kbmode:not(.bfh-open):not(#_) #twc-co-bar{left:calc(var(--tw-aw,100vw) / 2)!important;transform:translateX(-50%);bottom:calc(var(--tw-pb,0px) + 6px)!important;max-width:calc(var(--tw-aw,100vw) - 12px)!important}body.tw-kbmode:not(.bfh-open):not(#_) #twc-co-pn{bottom:calc(var(--tw-pb,0px) + 60px);max-height:calc(100dvh - var(--tw-pb,0px) - 72px)}' +
    '#twc-co-model.work::after{content:"";position:absolute;inset:1px;border-radius:50%;border:2.5px solid rgba(255,255,255,.18);border-top-color:#38d26b;animation:twcMd 1s linear infinite}@keyframes twcMd{to{transform:rotate(360deg)}}#twc-co-model.new::before{content:"";position:absolute;right:3px;top:3px;width:9px;height:9px;border-radius:50%;background:#38d26b;box-shadow:0 0 0 2px #16302a}' +
    '#twc-co-bar.wait{height:auto;min-height:46px;border-radius:23px;gap:10px}#twc-co-bar.wait .dot{margin-right:0}#twc-co-bar.wait .sep,#twc-co-bar.wait button:not(#twc-co-exit){display:none!important}#twc-co-bar.wait #twc-co-text{margin:0;padding:8px 0;flex:1}#twc-co-bar.wait #twc-co-text>span{white-space:normal!important;font-size:13px;line-height:1.4}' +
    '#twc-co-bar.wait #twc-co-exit{display:flex!important;width:auto;gap:6px;padding:0 14px 0 10px;border-radius:999px;background:rgba(255,255,255,.14);font:700 13px/1 system-ui,sans-serif}#twc-co-bar.wait #twc-co-exit::after{content:"退出"}html.twc-wait #projectName,html.twc-wait #status{visibility:hidden}' +
    '#twc-co-bar button.gear{font-size:16px}' + (P.get('nochat') ? '#twc-co-chat{display:none!important}' : '');   // アプリ版には、チャットがない
  document.head.appendChild(barCss);
  function mountBar() { if (document.body && !bar.isConnected) document.body.appendChild(bar); if (document.body) document.body.classList.toggle('twc-inroom', bar.isConnected); }
  if (document.body) mountBar(); else document.addEventListener('DOMContentLoaded', mountBar);
  /* 部屋に入る途中: バーは、知らせと「退出」だけにする。外側のページには、固まっていないことを知らせ続ける(途切れたら、外側が退出ボタンを出す) */
  var waitT = 0;
  function waiting(on) {
    bar.classList.toggle('wait', on); document.documentElement.classList.toggle('twc-wait', on); clearInterval(waitT); waitT = 0;
    if (on) { var beat = function () { try { parent.postMessage({ twc: 'co-alive' }, '*'); } catch (_) {} }; beat(); waitT = setInterval(beat, 1000); }
  }
  waiting(true);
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
    var rt = document.createElement('span'); rt.className = 'rt'; var rtName = ROOMTITLE || '共同編集'; if (ACCESS === 'private') rt.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:4px"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'; var rn = document.createElement('span'); rn.className = 'rn'; rn.textContent = rtName; rt.appendChild(rn); rt.title = rtName + (ACCESS === 'private' ? '（入れる人を限定）' : ''); rt.setAttribute('role', 'button'); rt.tabIndex = 0; rt.title += '　押すと、変更の一覧とメモ'; rt.innerHTML += '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" class="cv"><path d="M6 15l6-6 6 6"/></svg>'; t.appendChild(rt);
    if (ROLE === 'view') { var ro = document.createElement('span'); ro.className = 'ro'; ro.innerHTML = '閲覧<b>のみ</b>'; ro.title = 'この部屋では、見ることだけできます（編集は、部屋を作った人に許可してもらってください）'; t.appendChild(ro); }
    var list = peers.length ? peers : [{ cid: CID, name: NAME, user: USER }];
    list.slice(0, 6).forEach(function (p) {
      var a = document.createElement('span'), me = p.cid === CID, w = me ? myWhere() : whereOf(p.cid);
      a.className = 'av' + (me ? ' me' : ''); a.style.background = colorOf(p.cid);
      a.textContent = String(p.name || '?').trim().charAt(0).toUpperCase() || '?';
      var aid = avaId(p.user || p.name); if (aid) { a.textContent = ''; a.style.backgroundImage = 'url(https://uploads.scratch.mit.edu/get_image/user/' + aid + '_60x60.png)'; a.style.backgroundSize = 'cover'; a.style.backgroundPosition = 'center'; }
      a.setAttribute('data-cid', p.cid); if (follow === p.cid) a.className += ' fol';
      a.title = (me ? '' : follow === p.cid ? 'ついて行くのをやめる: ' : follow1 === p.cid ? 'もう一度押すと、ついて行く: ' : '押すと、見ている所へ飛ぶ: ') + p.name + (p.user && p.user !== p.name ? '（' + p.user + '）' : '') + (me ? '（あなた）' : '') + (w ? ' ・ ' + w + ' を編集中' : '');
      t.appendChild(a);
    });
    if (aiInfo) {
      var ai = document.createElement('span'), aw = (aiInfo.sprite && !aiInfo.nm ? aiInfo.sprite + ': ' : '') + aiInfo.what, al = (aiInfo.sprite ? aiInfo.sprite + ': ' : '') + aiInfo.what;
      var think = !aiInfo.on && aiInfo.think; ai.className = 'av ai ' + (aiInfo.on || think ? 'busy' : 'idle'); ai.textContent = 'AI'; ai.title = aiInfo.on ? 'AI ' + al : think ? 'AIが考えているようです（最後の操作: ' + al + '）' : 'AI（待機中）'; ai.title += '　押すと、作業の一覧'; t.appendChild(ai);
      if (think && aiInfo.done) { var dn = document.createElement('span'); dn.className = 'ait res' + (aiInfo.ok ? '' : ' ng'); dn.appendChild(document.createElement('b')).textContent = aiInfo.done; dn.title = al + ' → ' + aiInfo.done; dn.setAttribute('role', 'status'); t.appendChild(dn); aiFlow(dn); if (aiInfo.snd) t.appendChild(sndBtn(aiInfo.snd)); }
      else if (think) { var tk = document.createElement('span'); tk.className = 'ait think'; tk.innerHTML = '思考中<i>.</i><i>.</i><i>.</i>'; tk.title = '次の操作を待っています。1分ほど操作がないと消えます'; t.appendChild(tk); }
      if (aiInfo.on) { var at = document.createElement('span'); at.className = 'ait'; at.appendChild(document.createElement('b')).textContent = aiText(aw); at.title = 'AI ' + al; at.setAttribute('role', 'status'); t.appendChild(at); aiFlow(at); }
    }
    var more = list.length - 6, mm = null, add = function () { if (!mm) { mm = document.createElement('span'); mm.className = 'more'; var q = t.querySelectorAll('.av:not(.ai)'); q[q.length - 1].after(mm); } mm.textContent = '+' + more; };
    if (more > 0) add(); else more = 0;
    // 入りきらない人は「+人数」にまとめる(アイコンが途中で切れないように)。自分は最後まで残す
    for (var g = 0; g < 6 && t.clientWidth && t.scrollWidth > t.clientWidth + 1; g++) { var q = t.querySelectorAll('.av:not(.ai):not(.me)'); if (!q.length || t.querySelectorAll('.av:not(.ai)').length < 2) break; q[q.length - 1].remove(); more++; add(); }
  }
  function status(s) { statusMsg = s || ''; paint(); }   // 長い知らせは、バーの幅で切れる
  // AI（コネクタ）の様子。使っている間は「何をしているか」、操作の合間は「思考中...」、1分たったら3分まで薄いアイコンだけを出す
  var aiInfo = null, aiT = 0, aiTick = 0, AI_THINK = 60000, AI_DONE = 4500;
  // 入りきらない文は、端をぼかして、ゆっくり右端まで流し、少し止めてから戻す。作り直されても続きから動く
  var flowKey = '', flowAt = 0, flowNeed = 0;
  function aiFlow(el) {
    var b = el.firstChild, key = el.className.replace(' flow', '') + b.textContent.replace(/\d+/g, '0'), pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    if (key !== flowKey) { flowKey = key; flowAt = Date.now(); flowNeed = 0; }
    var over = Math.ceil(b.offsetWidth - (el.clientWidth - pad * 2));
    if (over === el._over) return; el._over = over;
    (el._an || []).forEach(function (a) { a.cancel(); }); el._an = null;
    var on = over > 1 && b.animate && !matchMedia('(prefers-reduced-motion:reduce)').matches; el.classList.toggle('flow', !!on);
    if (!on) return;
    var x = over, stop = 1100, go = Math.max(500, x / 60 * 1000), end = 1500, all = stop + go + end + 600, o = { duration: all, iterations: Infinity };
    var k = function (a, z) { return [{ offset: 0, v: a }, { offset: stop / all, v: a, easing: 'cubic-bezier(.3,0,.7,1)' }, { offset: (stop + go) / all, v: z }, { offset: (stop + go + end) / all, v: z, easing: 'ease-in-out' }, { offset: 1, v: a }]; };
    var as = function (n, l) { return l.map(function (f) { var q = { offset: f.offset }; q[n] = f.v; if (f.easing) q.easing = f.easing; return q; }); };
    el._an = [b.animate(as('transform', k('translateX(0)', 'translateX(-' + x + 'px)')), o)];
    if (!pad) try { el._an.push(el.animate(as('maskPosition', k('-18px 0', '0 0')), o)); } catch (_) {}
    el._an.forEach(function (a) { a.currentTime = Date.now() - flowAt; });
    flowNeed = Math.min(9000, stop + go + end);   // 最後まで読める時間
  }
  function aiText(s) {   // 動かしている間は、何秒たったかも出す
    if (!aiInfo || !aiInfo.sec) return s;
    var n = Math.floor((Date.now() - aiInfo.from) / 1000);
    return n > aiInfo.sec + 1 ? s + ' 結果を待っています' : s.replace(/しています$/, 'しています ') + Math.min(n, Math.ceil(aiInfo.sec)) + '/' + aiInfo.sec + '秒';
  }
  function onAi(d) {
    if (!d) return;
    var t = Date.now(); clearTimeout(aiT);
    clearInterval(aiTick);
    if (d.on) {
      if (aiInfo && aiInfo.on && aiInfo.what === d.what && aiInfo.sprite === d.sprite && !d.sec) aiInfo.since = t;
      else aiInfo = { on: 1, what: d.what, sprite: d.sprite, nm: d.nm, sec: Number(d.sec) || 0, since: t, from: t - (d.ago || 0) };
      if (aiInfo.sec) aiTick = setInterval(function () { var e = document.querySelector('#twc-co-text .ait'); if (e && e.firstChild && aiInfo && aiInfo.on) { e.firstChild.textContent = aiText((aiInfo.sprite && !aiInfo.nm ? aiInfo.sprite + ': ' : '') + aiInfo.what); aiFlow(e); } }, 250);
    }
    else {
      if (aiInfo && aiInfo.on && t - aiInfo.since < Math.max(2500, flowNeed)) { aiT = setTimeout(function () { onAi(d); }, Math.max(2500, flowNeed) - (t - aiInfo.since)); return; }   // 一瞬で終わる操作も、読める間だけ出しておく
      var left = 180000 - (d.ago || 0); if (left <= 0) aiInfo = null; else { 
        // AIが考えている時間は、こちらには分からない。操作の合間（最後の操作から1分）を「思考中」と出す
        var th = AI_THINK - (d.ago || 0), dn = d.done && (d.ago || 0) < AI_DONE ? AI_DONE - (d.ago || 0) : 0;   // 先に、終わった結果を少しの間だけ出す
        aiInfo = { on: 0, what: d.what || (aiInfo && aiInfo.what) || '', sprite: d.sprite || (aiInfo && aiInfo.sprite) || '', think: th > 0, done: dn ? String(d.done) : '', ok: d.ok, snd: dn && d.snd || null };
        flowNeed = 0; paint();
        aiT = setTimeout(function () { onAi({ on: 0, what: d.what, sprite: d.sprite, ago: dn ? AI_DONE : th > 0 ? AI_THINK : 180000 }); }, dn ? Math.max(d.snd ? 12000 : dn, flowNeed) : th > 0 ? th : left); return;
      }
    }
    paint();
  }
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
    } else if (b.id === 'twc-co-todo') { if (ready) panelOpen('todo');
    } else if (b.id === 'twc-co-model') { window.__twMd && window.__twMd.toggle();
    } else if (b.id === 'twc-co-save') { saveNow(b);
    } else if (b.id === 'twc-co-chat') {
      try { parent.postMessage({ twc: 'co-chat-toggle' }, '*'); } catch (_) {}
    } else if (b.id === 'twc-co-exit') { leave(); try { parent.postMessage({ twc: 'collab-exit' }, '*'); } catch (_) {} }
  });
  // バーの、部屋の名前・人・AIのアイコン
  bar.addEventListener('click', function (e) {
    var x = e.target && e.target.closest ? e.target.closest('.rt,.av,.more') : null; if (!x) return;
    if (x.classList.contains('more') || innerWidth <= 700 && x.classList.contains('av')) { mbOpen(); return; } if (!ready) return;
    if (x.classList.contains('rt')) panelOpen('log'); else if (x.classList.contains('ai')) panelOpen('ai'); else { var c = x.getAttribute('data-cid'); if (c && c !== CID) onAva(c); }
  });
  bar.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('rt')) panelOpen('log'); });
  // 外側のページから、チャットの開き閉じと、新着の数を教えてもらう
  window.addEventListener('message', function (ev) {
    var d = ev.data; if (!d || d.twc !== 'co-chat-state') return;
    var cb = document.getElementById('twc-co-chat'), bd = document.getElementById('twc-co-badge'); if (!cb || !bd) return;
    cb.classList.toggle('on', !!d.on);
    var n = Number(d.unread) || 0; bd.style.display = n && !d.on ? 'block' : 'none'; bd.textContent = n > 99 ? '99+' : String(n);
  });
  try { parent.postMessage({ twc: 'co-chat-ask' }, '*'); } catch (_) {}

  // ---------- いまいる人と、そのほかの操作(スマホの「…」と、人のアイコン) ----------
  // スマホでは幅が足りず、人のアイコンが入らない。あまり使わないボタンはここへしまい、だれがどこにいるかを名前つきで出す
  var mb = null, moreBtn = document.createElement('button');
  moreBtn.id = 'twc-co-more'; moreBtn.type = 'button'; moreBtn.title = 'メンバーとメニュー'; moreBtn.setAttribute('aria-label', moreBtn.title); moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  bar.appendChild(moreBtn);
  var mbCss = document.createElement('style');
  mbCss.textContent = '#twc-co-bar #twc-co-more{display:none}#twc-co-more::after{content:"";display:none;position:absolute;top:4px;right:4px;width:8px;height:8px;border-radius:50%;background:#38d26b}' +
    '@media (max-width:700px){#twc-co-bar #twc-co-more{display:flex}#twc-co-bar #twc-co-todo,#twc-co-bar #twc-co-model,#twc-co-bar #twc-co-link,#twc-co-bar #twc-co-exit,#twc-co-bar #twc-co-set{display:none!important}#twc-co-bar:has(#twc-co-model.new,#twc-co-model.work) #twc-co-more::after{display:block}}' +
    '#twc-co-mb{position:fixed;z-index:2147483002;width:min(320px,calc(100vw - 24px));box-sizing:border-box;overflow:auto;overscroll-behavior:contain;padding:8px;border:1px solid var(--line,#d9e5de);border-radius:16px;background:var(--surface,#fff);color:var(--ink,#1f3329);box-shadow:0 12px 40px rgba(10,30,20,.28);font:500 14px/1.4 system-ui,-apple-system,"Hiragino Sans",sans-serif}' +
    '#twc-co-mb h4{margin:4px 8px 6px;font:700 12px/1.4 system-ui,sans-serif;color:var(--mute,#687b71)}#twc-co-mb button{display:flex;align-items:center;gap:12px;width:100%;min-height:48px;box-sizing:border-box;padding:6px 8px;border:0;border-radius:10px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}#twc-co-mb button:not(:disabled):hover,#twc-co-mb button:focus-visible{background:var(--tint,#e3f5eb)}#twc-co-mb button:disabled{cursor:default;opacity:1!important;color:inherit!important}' +
    '#twc-co-mb .fc{flex:none;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font:800 14px system-ui;background-size:cover;background-position:center}#twc-co-mb .tx{flex:1;min-width:0}#twc-co-mb .tx b,#twc-co-mb .tx small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#twc-co-mb .tx b{font-weight:650}#twc-co-mb .tx small{font-size:12px;color:var(--mute,#687b71)}' +
    '#twc-co-mb .go{flex:none;font-size:12px;font-weight:650;color:var(--brand-ink,#11794a)}#twc-co-mb hr{height:1px;margin:8px;border:0;background:var(--line,#d9e5de)}#twc-co-mb .cm svg{flex:none;width:20px;height:20px;margin:0 7px;color:var(--ink2,#465950)}#twc-co-mb .cm em{margin-left:auto;font:700 12px system-ui;color:var(--brand-ink,#11794a)}#twc-co-mb .cm.x,#twc-co-mb .cm.x svg{color:var(--t-c0262c,#c0262c)}';
  document.head.appendChild(mbCss);
  function mbClose() { if (!mb) return; mb.remove(); mb = null; moreBtn.classList.remove('on'); moreBtn.setAttribute('aria-expanded', 'false'); }
  function mbOpen() { if (mb) return mbClose(); mb = document.createElement('div'); mb.id = 'twc-co-mb'; mb.setAttribute('role', 'dialog'); mb.setAttribute('aria-label', 'メンバーとメニュー'); document.body.appendChild(mb); moreBtn.classList.add('on'); moreBtn.setAttribute('aria-expanded', 'true'); mbFill(); }
  function mbFill() {
    if (!mb) return; var top = mb.scrollTop, list = (peers.length ? peers : [{ cid: CID, name: NAME, user: USER }]).slice().sort(function (a, b) { return (b.cid === CID) - (a.cid === CID); }), add = function (tag, cls, tx, to) { var e = document.createElement(tag); if (cls) e.className = cls; if (tx) e.textContent = tx; (to || mb).appendChild(e); return e; };
    mb.textContent = ''; add('h4', '', 'いまいる人 ' + list.length + '人');
    list.forEach(function (p) {
      var me = p.cid === CID, w = me ? myWhere() : whereOf(p.cid), b = add('button'), fc = add('span', 'fc', String(p.name || '?').trim().charAt(0).toUpperCase() || '?', b), tx = add('span', 'tx', '', b), id = avaId(p.user || p.name);
      b.type = 'button'; fc.style.backgroundColor = colorOf(p.cid); if (id) { fc.textContent = ''; fc.style.backgroundImage = 'url(https://uploads.scratch.mit.edu/get_image/user/' + id + '_60x60.png)'; }
      add('b', '', p.name + (me ? '（あなた）' : ''), tx); add('small', '', w ? w + ' を編集中' : 'まだ何も開いていません', tx);
      if (me || !w) b.disabled = true; else { add('span', 'go', '見に行く', b); b.onclick = function () { mbClose(); follow1 = ''; onAva(p.cid); }; }
    });
    if (aiInfo) { var a = add('button'), fa = add('span', 'fc', 'AI', a), ta = add('span', 'tx', '', a); a.type = 'button'; fa.style.background = '#7c4dff'; add('b', '', 'AI', ta); add('small', '', aiInfo.on ? aiInfo.what : aiInfo.think ? '思考中' : '待機中', ta); a.onclick = function () { mbClose(); if (ready) panelOpen('ai'); }; }
    add('hr');
    [['twc-co-todo', 'ToDo'], ['twc-co-model', '3Dモデル'], ['twc-co-set', '部屋の設定'], ['twc-co-link', '部屋のリンクをコピー'], ['twc-co-exit', '部屋から退出']].forEach(function (x) {
      var o = document.getElementById(x[0]); if (!o || o.style.display === 'none') return;
      var b = add('button', 'cm' + (x[0] === 'twc-co-exit' ? ' x' : '')); b.type = 'button'; b.appendChild(o.querySelector('svg').cloneNode(true)); add('span', '', x[1], b);
      var n = x[0] === 'twc-co-todo' && o.querySelector('.bdg').textContent, s = x[0] === 'twc-co-model' && (o.classList.contains('work') ? '作成中' : o.classList.contains('new') ? 'できました' : ''); if (n || s) add('em', '', n ? 'のこり ' + n : s, b);
      b.onclick = function () { mbClose(); o.click(); if (x[0] === 'twc-co-link') tell('リンクをコピーしました'); };
    });
    var r = bar.getBoundingClientRect(), up = r.top - 20, w2 = mb.offsetWidth; mb.style.maxHeight = Math.max(160, up) + 'px'; mb.style.left = Math.max(12, Math.min(innerWidth - w2 - 12, r.right - w2)) + 'px'; mb.style.bottom = innerHeight - r.top + 8 + 'px'; mb.scrollTop = top;
  }
  moreBtn.addEventListener('click', mbOpen);
  document.addEventListener('pointerdown', function (e) { if (mb && !mb.contains(e.target) && !bar.contains(e.target)) mbClose(); }, true);
  document.addEventListener('keydown', function (e) { if (mb && e.key === 'Escape') { e.stopPropagation(); mbClose(); moreBtn.focus(); } }, true);
  window.addEventListener('resize', function () { mbFill(); paint(); });
  setInterval(function () { if (mb && !mb.contains(document.activeElement)) mbFill(); }, 1500);

  // ---------- サーバーとの通信 ----------
  function url(p, q) { return API + '/api/collab/' + p + (q ? '?' + q : ''); }
  function jpost(p, obj) {
    return fetch(url(p), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
  }
  // ログインの署名。管理者かどうかを、サーバーに確かめてもらうときだけ送る（決まったサーバー以外には、渡さない）
  function tok() {
    if (!SAFE) return '';
    try { var u = JSON.parse(localStorage.getItem('twc_user') || 'null'); return u && u.token && u.expires_at > Date.now() ? String(u.token) : ''; } catch (_) { return ''; }
  }
  // 部屋の情報。古いサーバー（POST がない）には、今までどおり GET で聞く
  function roomInfo() {
    var old = function () { return fetch(url('room-info', 'room=' + ROOM + '&name=' + encodeURIComponent(NAME) + '&user=' + encodeURIComponent(USER) + (OKEY ? '&ok=' + encodeURIComponent(OKEY) : '')), { cache: 'no-store' }); };
    return jpost('room-info', { room: ROOM, name: NAME, user: USER, key: OKEY, tok: tok(), claim: !!OKEY && !!window.TwcCoKey && TwcCoKey.get(ROOM, USER) === OKEY }).then(function (r) {
      return r.ok ? r : r.clone().json().catch(function () { return {}; }).then(function (d) { return d && d.error === 'no_room' ? r : old(); });
    }, old);
  }
  function setRight(d) { IS_OWNER = !!(d && d.owner); IS_ADMIN = IS_OWNER || !!(d && d.admin); setBtn.style.display = IS_ADMIN || canTake() ? '' : 'none'; }
  function canTake() { return SAFE && !OKEY && !!window.TwcCoKey && !!TwcCoKey.any(ROOM) && !!tok(); }   // この端末で作った部屋なのに、今のアカウントが、作った人になっていない
  function takeRoom() {
    if (!confirm('この部屋は、この端末で作られました。\n作った人を、今のアカウント「' + USER + '」に変えますか？')) return;
    OKEY = TwcCoKey.take(ROOM, USER); location.reload();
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

  var hbT = null, retryT = 0;
  // 画面に戻ってきた・電波が戻ったら、待たずにすぐつなぎ直す
  function retryNow() { if (retryT && !closedByUs && !document.hidden) { clearTimeout(retryT); retryT = 0; connect(); } }
  window.addEventListener('online', retryNow); document.addEventListener('visibilitychange', retryNow);
  function connect() {
    if (closedByUs) return;
    if (!checked) { checked = true; precheck().then(function (ok) { if (ok) connect(); }); return; }   // 先に、部屋があるか・入れるかを調べる
    var q = 'room=' + ROOM + '&cid=' + CID + '&name=' + encodeURIComponent(NAME) + '&user=' + encodeURIComponent(USER) + (ready ? '&since=' + appliedSeq : '') + (OKEY ? '&ok=' + encodeURIComponent(OKEY) : '') + (window.__twRoomPack ? '&pk=1' : '');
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
    es.addEventListener('meta', function (ev) { var d = JSON.parse(ev.data); if (d.title) ROOMTITLE = d.title; if (d.access) ACCESS = d.access; paint();
      setTimeout(function () { roomInfo().then(function (r) { return r.json(); }).then(function (x) { if (x && 'owner' in x) { setRight(x); if (panel && !IS_ADMIN) closeSettings(); } }).catch(function () {}); }, 300); });   // 管理者になった・外れたとき
    es.addEventListener('closed', function () { gone('この部屋は、作った人が削除しました'); });
    es.addEventListener('kicked', function () { gone('この部屋は、入れる人が限られました。作った人に、あなたの名前を許可してもらってください'); });
    es.addEventListener('todo', function (ev) { todoBadge(JSON.parse(ev.data).left); if (pn && pn.tab === 'todo') todoLoad(); });
    es.addEventListener('memo', function () { if (pn && pn.tab === 'memo') memoLoad(); });
    es.addEventListener('ai', function (ev) { onAi(JSON.parse(ev.data)); });
    es.addEventListener('ai_req', function (ev) { aiRequest(JSON.parse(ev.data)); });
    es.addEventListener('snap_req', function (ev) { donate(JSON.parse(ev.data)); });
    es.addEventListener('snap_ready', function (ev) { receiveSnapshot(JSON.parse(ev.data)); });
    es.addEventListener('snap_none', function (ev) { if (ready || loading) return; var d = {}; try { d = JSON.parse(ev.data); } catch (_) {} appliedSeq = d.seq || 0; startFirst(); });
    es.addEventListener('snap_fail', function () { status('他の人から、プロジェクトを受け取れませんでした。いったん退出して、入り直してください'); });
    es.addEventListener('resync', function (ev) { var d = {}; try { d = JSON.parse(ev.data); } catch (_) {} if (d.r && backReload()) return; if (!ready || !healReload('記録が残っていない')) status('つなぎ直しに失敗しました。いったん退出して、入り直してください'); });
    es.onerror = function () {
      try { es.close(); } catch (_) {}
      if (closedByUs) return;
      failures++;
      // あきらめずに、間隔をあけて続ける(サーバーが戻れば、そのまま再開できる)
      if (failures > 12) status('サーバーにつなげません。つながるまで、自動でやり直します');
      else if (ready) status('つなぎ直しています…');
      retryT = setTimeout(function () { retryT = 0; connect(); }, failures > 12 ? 15000 : Math.min(8000, 1000 * failures));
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
  var PACKOK = false;   // サーバーが、詰めた作品を扱えるか
  function onHello(d) {
    if (d.ai) onAi(d.ai);
    PACKOK = !!d.pk && !!window.__twRoomPack;
    if (d.role) setRole(d.role);
    if (d.access) ACCESS = d.access;
    peers = (d.peers || []).slice();
    if (d.title) ROOMTITLE = d.title;
    pres = {}; Object.keys(d.pres || {}).forEach(function (c) { pres[c] = { p: d.pres[c], at: Date.now() }; });
    sentP = '';                                                    // つなぎ直したら、自分の様子も送り直す
    if (!peers.some(function (p) { return p.cid === CID; })) peers.push({ cid: CID, name: NAME, user: USER });
    paint(); var tn = ++todoSeq; todoGet().then(function (x) { if (tn === todoSeq) todoSet(x.items); }).catch(function () {});
    if (d.resumed) { status(''); flush(); return; }
    if (ready) {   // つなぎ直したが、サーバーは自分を覚えていない(サーバーの再起動・長いスリープのあと)。画面の中身はあるので、そのまま続ける
      status(''); flush(); return;
    }
    if (loading) return;
    if (d.first) { appliedSeq = d.seq || 0; startFirst(); }
    else status('作品を受け取っています…');
  }

  // ---------- プロジェクトを用意する ----------
  // 空のプロジェクト（青い丸のスプライトが1つ）
  var BLANK_B64 = 'UEsDBBQAAAAIAKaFkV2r+80dywEAAEEEAAAMAAAAcHJvamVjdC5qc29uxZPNjtMwFIVfxfK6VEmbNCHbkUZCQmLRWYAQixv7NkTjn8q+CS1VN9MNb8ALsOEReJ6+CLKTdjIIiZkVq+gc51wf+0sOnMA1SJ5X7OOBt35N0CCvGLkOZ4wb0EHxwZ4x3oNroVYYAofjjHHVerqK2lmQAqaOsuL+qoTVGs3jquicQ0M31lMXN0riS1GNlcB7pDcylNiIusyzlcgTTFOZLRZ1UW5knuMykwUWsd+lcA3iXjq7TYOpZY47es6Iue+bkJBAcGudhpgaTWcJqLXmBg2hez/Wfep+CO7x04xxbzsj4yGC6q0aTpgmIaRgj+6dk+jGKYR6a3nFVkH0rUR758D4LTg0Ys8rll8X1gQUz2gNj8kd3dn1FlF8fgum6QaAplPqOGNTphtQfgr1/PDrfPp+Pv08P/w4n76l/5vvApKslKnAYrWp6yVsClGIpMRVWpSFwHrKdxzyB95/TXgh3qz8K9+sfCHgNKLzba0mv9ZuvI79+PTt18e4bB2KsCuv2OtoOGgaGAZcOF6arWkffQ5KMXChFo8NtTUtWXftiDtC41trro5GggCLe9R97MqX82SexE9BB5nMF4OEBk28LvoiXgmrFNT8ePwNUEsDBBQAAAAIAKaFkV3PFW0magAAAJAAAAAkAAAAZmNiODU0NmM1MGUxMWQ0MjJiNzhmZDU1ZTM0ZDdlN2Uuc3ZnbYsxDsMgDAC/YnkPxnQiChn6liKwmkIVEOb5VaOO3U66u62NBCOeTWoJyIYRVB49B3QIOUrK/cIhUe91BlwYFgYHDmG+jtIC5t7fK5GqGr2ZeiZy1lpqI/2SdR5Snv9C9t7TZXHfvsf+AVBLAwQUAAAACACmhZFdV/Hea9UAAABvAQAAJAAAADJhMDQ4ZDFjZTc2ZmJiM2FmN2M3YzA4ZTYxNzg3Y2ViLnN2Z32Qy27DIBBFf2U0WdcQQ7FdhSyy76KfEGGwUShYQI3z95XrJH0suhp0dTlzNIc0DzDrmGzwEvfVHqHYPo8SO4EwajuMeXvPVpdTWCRSoNAJWLPl3fkkccx5eiGklFIVVoU4kJpSStI84PGgbFROg1ok8hZBXbcZJXKOYKxzEndcdY0xCCnHcNESd4w1TKl78HRz4kh+ARm/AekXUDx4xpg/VVH/X53OeYRe4iujIGp44y00LQgB68et6oPXPxTNt/Dd7/kROOu1Ok8SY/jw/bpgPcfxE1BLAQIUAxQAAAAIAKaFkV2r+80dywEAAEEEAAAMAAAAAAAAAAAAAACAAQAAAABwcm9qZWN0Lmpzb25QSwECFAMUAAAACACmhZFdzxVtJmoAAACQAAAAJAAAAAAAAAAAAAAAgAH1AQAAZmNiODU0NmM1MGUxMWQ0MjJiNzhmZDU1ZTM0ZDdlN2Uuc3ZnUEsBAhQDFAAAAAgApoWRXVfx3mvVAAAAbwEAACQAAAAAAAAAAAAAAIABoQIAADJhMDQ4ZDFjZTc2ZmJiM2FmN2M3YzA4ZTYxNzg3Y2ViLnN2Z1BLBQYAAAAAAwADAN4AAAC4AwAAAAA=';
  function blankBytes() { var bin = atob(BLANK_B64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }

  async function startFirst() {
    if (NEWMODE === 'blank') {
      loading = true; status('空のプロジェクトを用意しています…');
      try { if (await window.__twLoadProject(blankBytes(), '共同編集') === false) throw new Error(window.__twLastLoadError || ''); } catch (e) { status('プロジェクトを用意できませんでした: ' + (e && e.message || e)); loading = false; return; }
      loading = false; becomeReady(); firstSave();
    } else {
      waiting(false); status('「SB3を開く」か、URLの読み込みで、プロジェクトを開いてください。開くと、共同編集が始まります');
      var t = setInterval(function () {
        var b = document.getElementById('inspectButton');
        if (b && !b.disabled) { clearInterval(t); becomeReady(); firstSave(); }
      }, 400);
    }
  }

  // 部屋を作ったら、すぐに1回保存しておく（最初の保存の前に全員が抜けると、作品が消えてしまうため）
  function firstSave() {
    var n = 0;
    (function go() {
      if (closedByUs || ++n > 40) return;
      if (replaying || applyQ.length || draining) return setTimeout(go, 250);
      jpost('save', { room: ROOM, cid: CID }).catch(function () {});
    })();
  }

  // 作品をもう持っているのに、サーバーが「作品待ちの人」として扱っているとき: 受け取り済みと伝える(伝えないと、保存や、後から来た人への受け渡しを頼まれない)
  var lateSnap = null;
  async function ackSnapshot(d) {
    if (Number(d.seq) > appliedSeq && healReload('切れている間の操作 ' + appliedSeq + '→' + d.seq)) return;   // 切れている間の操作が、もう記録に残っていない。新しい中身をもらい直す
    try { var r = await fetch(url('snapshot', 'req=' + d.req)); try { if (r.body) await r.body.cancel(); } catch (_) {} } catch (_) {}
  }
  async function receiveSnapshot(d) {
    if (ready) { ackSnapshot(d); return; }
    if (loading) { lateSnap = d; return; }
    loading = true; status('作品を読み込んでいます…');
    try {
      var buf = null, want = Number(d.bytes) || 0;
      for (var tr = 0; ; tr++) {   // 中身が空・途中までしか届かないことがある。サーバーが持っている間（30秒）は、もらい直す
        var why = null; try {
          var r = await fetch(url('snapshot', 'req=' + d.req + (window.__twRoomPack ? '&pk=1' : '')), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status);
          buf = await r.arrayBuffer(); if (!buf.byteLength || want && buf.byteLength !== want) throw new Error('作品が途中までしか届きませんでした（' + buf.byteLength + ' / ' + (want || '?') + ' バイト）');
        } catch (e) { why = e; }
        if (!why) break; if (tr >= 4 || closedByUs) throw why;
        console.warn('[collab] もらい直します', why); status('もう一度、受け取っています…'); await new Promise(function (ok) { setTimeout(ok, 700 * (tr + 1)); });
      }
      donor = d.donor; donorOwn = Number(d.own) || 0;
      appliedSeq = Number(d.seq) || 0;
      var open1 = async function (b) { if (await window.__twLoadProject(b, '共同編集') === false) throw new Error(window.__twLastLoadError || ''); }, lp = null;
      if (window.__twRoomPack && window.__twSb3Pack.packed(buf)) { try { lp = await window.__twRoomPack.open(buf); } catch (e) { console.warn('[collab] 全部戻してから開きます', e); } }
      if (lp) { await open1(lp.buf); try { await lp.fill(vmRef()); } catch (e) { console.warn('[collab] 全部戻してから開きます', e); await open1(buf); } }
      else await open1(buf);   // 読み込めていないのに参加すると、空の画面が、みんなの作品として保存されてしまう
    } catch (e) { loading = false; status(/WebGL context/i.test(e && e.message) ? '画面(WebGL)を始められず、部屋に入れませんでした' : 'プロジェクトを読み込めませんでした: ' + (e && e.message || e)); return; }
    loading = false; becomeReady();
  }

  var replaying = false;
  // 読み込んである拡張機能のブロック一覧を、サーバーに渡す（AIが「使えるブロック」を調べるため）。変わったときだけ送る
  var extSig = '', extBusy = false;
  /* 拡張機能の一覧を見ただけのAIが、「3Dモデルを作る道具」と「OBJの読み込み」に気づけるように、使い方も並べる(ブロックではなく、案内) */
  function extOn(id) { try { return /^(structs|localStructs)$/.test(id) ? !!window.__twStructExt.on(id) : vmRef().extensionManager.isExtensionLoaded(id); } catch (_) { return false; } }
  function extCatalog() { return (window.__twExtCatalog || []).filter(function (x) { return !x.custom; }).map(function (x) { return { id: x.id, name: x.name, desc: x.desc + (/^(structs|localStructs)$/.test(x.id) ? ' 表示はできるが、AIからはブロックを書けない。代わりに、項目ごとのリストを使う。' : ''), tags: x.tags || '', no: x.no, on: extOn(x.id) }; }); }
  async function extFind(q) {
    var gl = [], er = ''; try { gl = await window.__twExtGallery(); } catch (e) { er = '\n（TurboWarpの一覧は、今は読み込めませんでした）'; }
    var w = String(q || '').toLowerCase().split(/\s+/).filter(Boolean), hit = function (t) { t = t.toLowerCase(); return w.every(function (k) { return t.indexOf(k) >= 0; }); };
    var a = extCatalog().filter(function (x) { return hit(x.id + ' ' + x.name + ' ' + x.desc + ' ' + x.tags); }), b = gl.filter(function (x) { return hit(x.slug + ' ' + x.name + ' ' + x.desc + ' ' + (x.tags || '')); });
    return '追加するには edit_assets の action: "add_extension", name: IDかURL。追加した後のブロックは list_extension_blocks で見る\n' + (a.length ? '\n# 標準（ID）\n' + a.map(function (x) { return x.id + (x.on ? '【もう入っている】' : '') + '（' + x.name + '）: ' + x.desc + (x.no ? ' Scratchでは動かない' : ''); }).join('\n') : '') +
      (b.length ? '\n\n# TurboWarp（Scratchでは動かない）\n' + b.map(function (x) { return 'https://extensions.turbowarp.org/' + x.slug + '.js（' + x.name + '）' + (w.length ? ': ' + x.desc : ''); }).join('\n') : '') + (a.length || b.length ? '' : '\n「' + q + '」に合うものはありません。name を省略すると全部見られます') + er;
  }
  function extGuide() {
    var A = function (n, d) { return { n: n, t: 'string', d: d }; }, B = function (op, text, args) { return { op: op, text: text, bt: '道具の使い方', sub: 0, dyn: false, args: args }; }, M = A('action', 'model');
    var rest = extCatalog().filter(function (x) { return !x.on; });
    return [{ id: 'asset-tools', name: '絵・音・3D・SB3をURLから入れる、複製、並び順、変数の表示位置、SB3保存、取り消し', menus: {}, blocks: [
      B('edit_assets', '写真やPNG・JPG・WebPの絵を入れる。スプライトごと作るなら action は add_sprite、入れ替えるなら target に今の名前。大きさは props の width（省略すると画面に合わせる）。短いデータなら url の代わりに data（base64）', [A('action', 'add_costume'), A('sprite', 'スプライト名'), A('name', '絵の名前'), A('url', 'https://…')]),
      B('edit_assets', 'MP3・WAV・OGG・M4Aの音を入れる', [A('action', 'add_sound'), A('sprite', 'スプライト名'), A('name', '音の名前'), A('url', 'https://…')]),
      B('edit_assets', 'OBJ・GLB・それが入ったZIP・SB3・sprite3 を入れる。3Dはリスト「名前.obj」になる（三角形はへらさない）。SB3はスプライトだけが入る（props の sprites で選べる）。OBJの色は mtl_url、画像は images にURLの配列', [A('action', 'import'), A('name', '名前'), A('url', 'https://…')]),
      B('edit_assets', 'スプライトを、コード・絵・音ごと複製する', [A('action', 'duplicate_sprite'), A('sprite', '元の名前'), A('name', '新しい名前')]),
      B('edit_assets', 'スプライト一覧の並び順を変える', [A('action', 'reorder_sprites'), A('props', '{"order": ["先頭", "2番目"]}')]),
      B('edit_assets', '変数・リストを画面に出す・隠す。左上が 0, 0（右下が 480, 360）。mode は normal / large / slider（min, max も）。リストは width, height も', [A('action', 'set_monitor'), A('name', '変数の名前'), A('props', '{"x": 5, "y": 5, "mode": "large"}')]),
      B('edit_assets', '作品をSB3に保存して、ダウンロードのリンクを返す', [A('action', 'save_sb3')]),
      B('edit_assets', '絵・音・スプライト・モニターの最後の変更を元に戻す。くり返すと、さらに前へ戻る。コードは undo の道具で戻す', [A('action', 'undo')])
    ] }, { id: 'gamepad-layout', name: '画面に出るゲームパッドの配置を変える（ボタンの場所・大きさ・キー・文字・形）', menus: {}, blocks: [
      B('edit_assets', '1. 今の配置を見る', [A('action', 'gamepad')]),
      B('edit_assets', '2. 変える。書いた物だけになるので、使うボタンを全部書く。作品のコメントに保存され、ほかの人にも同じ配置で出る。結果に、重なりとはみ出しが返る', [A('action', 'gamepad'), A('props', '{"dpads":[{"keys":"arrow","side":"left","x":0.4,"y":0.45,"size":0.7}],"buttons":[{"key":"space","label":"ジャンプ","side":"right","x":0.25,"y":0.35,"size":0.32,"shape":"round"}]}')]),
      B('edit_assets', '書く値。長さは、パッドの高さを1とする。side は left / right / center（どの端から測るか）、x はその端からボタンの中心まで（center は、まん中から右が＋）、y は下から中心まで（0〜1）、size は高さ（ボタン .08〜.8、十字 .08〜1）。縦向きの画面の幅は約1.6なので、左右それぞれ .8 まで', [A('action', 'gamepad')]),
      B('edit_assets', 'key は a〜z、0〜9、space、up arrow / down arrow / left arrow / right arrow、Enter、Shift、Control、Tab、Escape、記号。label はボタンに出す文字（12文字まで）。shape は round / square / wide（横に2倍）。dpads の keys は arrow か wasd。ボタンは、作品が「〜キーが押された」で使っているキーに合わせる', [A('action', 'gamepad')]),
      B('edit_assets', '向き。何も書かなければ、縦向きと横向きの両方が変わる（横向きは、画面に重ねるので自動で小さくなる）。片方だけなら orientation。標準に戻すのは reset', [A('action', 'gamepad'), A('props', '{"orientation": "landscape", "buttons": […]} か {"reset": true}')]),
      B('info', '【人が自分で変える】中を見るの「設定」→「ゲームパッドの配置を変える」。ボタンを指で動かし、押して選ぶと、キー・文字・大きさ・形を変えられる。終わったら「保存」。標準は「標準」', []),
      B('edit_assets', '元に戻す', [A('action', 'undo')])
    ] }, { id: 'boostfrog-guide', name: 'BoostFrogの使い方（スマホ、速さの設定、保存と共有、エディタの道具、対戦）', menus: {}, blocks: [
      B('info', '【スマホで遊べる作品】タッチはマウスと同じ（sensing_mousedown、sensing_mousex / y、スプライトのクリック）。同時に取れるのは1か所。キーを使う作品は、画面のゲームパッドかキーボードを、ステージの近くのボタンで出して遊ぶ。ゲームパッドは2つ以上のボタンを同時に押せる。配置は gamepad-layout', []),
      B('info', '【速さと制限】始めは30fps・ターボモードなし（Scratchと同じ）。gpu の繰り返しがある作品は、ターボモードあり。人は「設定」で、30 / 60fps、補間、クローン数の上限、フェンシング、高品質ペンを変えられる。AIからは変えられないので、必要なら人に頼む。30fpsのままでも同じ速さで動くように、timer() で動く量を決めると安全', []),
      B('info', '【保存と共有】人は「ファイル」→「上書き保存」「名前を付けて保存」。AIは edit_assets の save_sb3。部屋の作品は自動で保存される。部屋へ人を呼ぶのは、部屋の「リンクをコピー」', []),
      B('info', '【Scratchで動くか】ローカル変数・ローカルリスト・構造体・圧縮・OBJ・gpu の繰り返しは、保存するとScratchの普通のブロックになって動く（gpu は1回ずつなので遅い）。P2P通信・ピクセル・TurboWarpの拡張機能は、Scratchでは動かない', []),
      B('info', '【エディタの「ツール」】作品チェック（使っていない変数や、受け取る所のないメッセージ）、復元ポイント（ファイルのメニューからも開ける。定期的に作られ、前の状態に戻せる）、AIの3Dモデル。ブロックをスプライトの絵へドラッグすると、コピーできる。バックパックもある', []),
      B('info', '【オンライン対戦】拡張機能 twcp2p（P2P通信）を add_extension で入れて、list_extension_blocks の twcp2p で書き方を見る。遊ぶ人どうしが直接つながる', [])
    ] }, { id: 'addable-extensions', name: 'まだ入っていない、追加できる拡張機能の一覧。人に頼まず自分で追加できる', menus: {}, blocks: [
      B('edit_assets', 'TurboWarpの拡張機能もふくめて、全部から探す。name は探す言葉（省略すると全部）。IDかURLと説明が返る', [A('action', 'list_extensions'), A('name', '')])
    ].concat(rest.map(function (x) { return B('edit_assets', x.name + ': ' + x.desc + (x.no ? ' Scratchでは動かない' : ''), [A('action', 'add_extension'), A('name', x.id)]); })) }, { id: '3d-model-maker', name: '3Dモデルを作る道具(Blender)。アニメ風・3DCG映画風・現実風で、キャラ、人、動物、建物、景色、乗り物、家具、機械を何でも形から作り、歩く・走るなどの動きも付ける。OBJを自分で書かずにこれを使う', menus: {}, blocks: [
      B('edit_assets', '1. 最初に action だけで呼ぶ。基本の書き方が返る。続けて name に「書き方 人」のように書くと、分野（人、動物、建物、乗り物・機械、家具、動き）の命令が返る。部屋を開いている人が必要', [M]),
      B('edit_assets', '人は、体の幅と、顔の輪郭・目・鼻・口の線を、毎回自分で決めて数字で書いて作る(出来合いの体や顔はない)。書き方は name の「書き方 人」で返る。作ると、突き抜けや見本とのずれを調べた「見直し」も返る', [M, A('name', 'ミナ'), A('svg', "b=body('ミナ','female'); body_lines(b,chin=…,torso=[…],…); face_lines(b,front=[…],eye=[…],…); hair('髪',b,hairdo(b,back=.5,front=.15),color='#f2c14e'); garment('服',b,'#6a86d8',bottom=.7,sleeve=.3,ease=[(1,.006),(.7,.12)]); pose(b,'wave'); express(b,'smile')"), A('props', '{"obj": true}')]),
      B('edit_assets', '2. svg に書き方どおりのコードを入れて作る。props に {"obj": true} を付けると、作ったモデルが画像と色も一緒に、リスト「名前.obj」として作品に入る。OBJの文章を set_data で送る必要はない', [M, A('name', 'モデルの名前'), A('svg', 'コード全部'), A('props', '{"obj": true}')]),
      B('view_costume', '3. 作ったモデルを、全身・顔・手と、変な所のアップで見る。変なら edit_assets の props の edits で直す。顔のアップは name に 顔、動きは name に 動き 歩く', [A('sprite', '3Dモデル')])
    ] }, { id: 'obj-loader', name: 'OBJファイルを読み込む拡張機能（IDは twcobj）。読み込みのコードを自分で書かずにこれを使う', menus: {}, blocks: [
      B('edit_assets', '1. 拡張機能を入れる（人に頼まなくてよい。モデルを props の obj で入れた時は、もう入っている）', [A('action', 'add_extension'), A('name', 'twcobj')]),
      B('write_code', '2. 読み込むブロック。WHAT は geo（点・三角形・色）、uv、tex（画像の色）。MODE は new（入れ直す）、add（後ろに足す）。保存するとScratchの普通のブロックに変わる', [A('code', 'twcobj_load(LIST: "名前.obj", WHAT: "geo", MODE: "new")')]),
      B('read_list', 'geo でできるリスト: OBJ 点x、OBJ 点y、OBJ 点z（上が y、手前が z）、OBJ 三角形1〜3（点の番号。1から）、OBJ 色（三角形ごと。赤*65536+緑*256+青）', []),
      B('read_list', 'uv でできるリスト: OBJ u、OBJ v、OBJ 三角形uv1〜3（0は無し）。tex: OBJ 画像の色（左下から右へ、上へ。透明は-1）、OBJ 画像の幅、OBJ 画像の高さ、OBJ 画像の始まり（画像ごと）、OBJ 三角形の画像（0は無し）。色は 画像の色[始まり + floor(v*高さ)*幅 + floor(u*幅)]。u と v は先に % 1', []),
      B('draw', '3. 描くコードは自分で書く（回転、投影、奥行き。gpu の繰り返しが速い）', [])
    ] }];
  }
  function extList() {
    var rt = vmRef().runtime, T = function (t) { return typeof t === 'string' ? t : t && t.default || ''; };
    return (rt._blockInfo || []).map(function (c) {
      var mi = c.menuInfo || {}, menus = {};
      Object.keys(mi).forEach(function (k) {
        var it = mi[k] && mi[k].items !== undefined ? mi[k].items : mi[k];
        menus[k] = { items: Array.isArray(it) ? it.slice(0, 100).map(function (x) { return x && typeof x === 'object' ? String(x.value) : String(x); }) : null };
      });
      return { id: c.id, name: T(c.name), menus: menus, blocks: (c.blocks || []).filter(function (b) { return b && b.info && b.info.opcode && !/^(button|label|xml)$/.test(b.info.blockType); }).map(function (b) {
        var i = b.info, as = i.arguments || {}, tx = Array.isArray(i.text) ? i.text.map(T).join(' / ') : T(i.text), sub = i.blockType === 'conditional' || i.blockType === 'loop' ? Math.min(2, i.branchCount || 1) : 0;
        var used = Object.keys(as).filter(function (k) { return tx.indexOf('[' + k + ']') >= 0 && as[k].type !== 'image'; }).sort(function (x, y) { return tx.indexOf('[' + x + ']') - tx.indexOf('[' + y + ']'); });
        return { op: c.id + '_' + i.opcode, text: tx, bt: i.blockType, sub: sub, dyn: !!i.isDynamic, args: used.map(function (k) {
          var a = as[k], m = a.menu && mi[a.menu], o = { n: k, t: a.type || 'string', d: a.defaultValue == null ? null : String(T(a.defaultValue) || a.defaultValue) };
          if (a.menu) { o.menu = a.menu; if (!(m && m.acceptReporters)) o.field = 1; if (o.d == null && menus[a.menu] && menus[a.menu].items) o.d = menus[a.menu].items[0]; }
          return o;
        }) };
      }) };
    }).concat(extGuide());
  }
  function sendExt() {
    if (!ready || extBusy || ROLE === 'view' || closedByUs || extSig === null) return;
    try {
      var l = extList(), sig = l.map(function (c) { return c.id + c.blocks.length; }).join();
      if (sig === extSig) return;
      extBusy = true;
      jpost('ext', { room: ROOM, cid: CID, ext: l }).then(function (r) { extBusy = false; if (r.ok) extSig = sig; else if (r.status === 404) extSig = null; }).catch(function () { extBusy = false; });   // 404: 古いサーバー
    } catch (_) { extBusy = false; }
  }

  // ===================== AIからの依頼（動かす・値を読む・GPUの判定・素材の追加） =====================
  var aiChain = Promise.resolve();
  function aiPost(req, res) { return jpost('ai_res', { room: ROOM, cid: CID, req: req, res: res }).catch(function () {}); }
  async function aiRequest(d) {
    if (!ready || replaying || ROLE === 'view') return aiPost(d.req, { skip: 1 });
    if (document.hidden && !d.force && d.kind === 'run') return aiPost(d.req, { skip: 1 });   // 裏にある画面は遅いので、ほかの人に頼む
    aiPost(d.req, { ack: 1 });
    aiChain = aiChain.then(async function () {   // 頼まれた順に、1つずつ
      var out;
      try {
        for (var i = 0; i < 150 && (appliedSeq < d.seq || applyQ.length || draining); i++) await sleep(100);   // 直前の書き込みが、画面に反映されるまで待つ
        var f = { run: aiRun, data: async function (q) { await gpuPull(); return aiData(q); }, gpu: aiGpu, asset: aiAsset, costume: aiCostume }[d.kind];
        out = f ? await f(d.p || {}) : { error: 'ページが古いので、再読み込みしてください' };
      } catch (e) { out = { error: String(e && e.message || e) }; }
      await aiPost(d.req, out);
    });
  }
  function aiVal(v) { return typeof v === 'number' || typeof v === 'boolean' ? v : String(v).slice(0, 2000); }
  function aiFind(name, sprite) {
    var all = originals(), st = vmRef().runtime.getTargetForStage(), order = sprite ? [findByKey(/^(stage|ステージ)$/i.test(sprite) ? '*' : ':' + sprite), st] : [st].concat(all.filter(function (t) { return !t.isStage; }));
    for (var i = 0; i < order.length; i++) { var t = order[i]; if (!t) continue; for (var id in t.variables) { var v = t.variables[id]; if (v.name === name && v.type !== 'broadcast_msg') return { t: t, v: v }; } }
    return null;
  }
  // GPUだけが書いたリストの中身を、読む前に受け取る
  function gpuPull() { var R = window.__raster; return R && R.pull ? Promise.race([R.pull().catch(function () {}), sleep(4000)]) : Promise.resolve(); }
  function aiData(p) {
    var from = Math.max(0, p.offset | 0), n = Math.max(1, Math.min(2000, p.limit || 100));
    return { items: (p.names || []).slice(0, 100).map(function (name) {
      var f = aiFind(String(name), p.sprite); if (!f) return { name: name, missing: 1 };
      return f.v.type === 'list' ? { name: name, len: f.v.value.length, from: from, list: f.v.value.slice(from, from + n).map(aiVal) } : { name: name, value: aiVal(f.v.value) };
    }) };
  }
  function aiGpu(p) {
    var R = window.__raster; if (!R || !R.check) return { error: 'この画面では、GPUの判定ができません' };
    var o = { gpu: false, items: [] };
    originals().forEach(function (t) { var nm = t.isStage ? 'Stage' : t.sprite.name; if (p.sprite && p.sprite !== nm) return; var c = R.check(t); o.gpu = c.gpu; o.no = c.no; c.loops.forEach(function (l) { l.sprite = nm; var b = t.blocks.getBlock(l.id); while (b && b.parent) b = t.blocks.getBlock(b.parent); l.root = b && b.id; o.items.push(l); }); });
    return o;
  }
  var AIKEYS = { space: ' ', 'left arrow': 'ArrowLeft', 'right arrow': 'ArrowRight', 'up arrow': 'ArrowUp', 'down arrow': 'ArrowDown', enter: 'Enter' };
  // 「10以上」などの条件。">=10" "<3" "!=a" "1..5" "==>=10"(文字として比べる) か、値そのもの
  function aiCond(c) {
    var num = function (x) { return String(x).trim() !== '' && isFinite(Number(x)); }, eq = function (x, y) { return String(x) === String(y) || (num(x) && num(y) && Math.abs(Number(x) - Number(y)) <= 1e-9 * Math.max(1, Math.abs(Number(x)), Math.abs(Number(y)))); };
    if (typeof c !== 'string') return function (x) { return eq(x, c); };
    var r = /^(-?[\d.]+)\.\.(-?[\d.]+)$/.exec(c); if (r) return function (x) { return num(x) && Number(x) >= Number(r[1]) && Number(x) <= Number(r[2]); };
    var m = /^(>=|<=|!=|==|>|<)\s*([\s\S]*)$/.exec(c); if (!m) return function (x) { return eq(x, c); };
    var w = m[2], n = num(w); return { '==': function (x) { return eq(x, w); }, '!=': function (x) { return !eq(x, w); }, '>': function (x) { return n && num(x) && Number(x) > Number(w); }, '<': function (x) { return n && num(x) && Number(x) < Number(w); }, '>=': function (x) { return n && num(x) && Number(x) >= Number(w); }, '<=': function (x) { return n && num(x) && Number(x) <= Number(w); } }[m[1]];
  }
  // "x" "L[3]" "L.length" を、変数と、値の読み方に分ける
  function aiKey(k, sprite) {
    var f = aiFind(k, sprite), m = /^(.*?)(?:\[(\d+)\]|\.(length))?$/.exec(k), i = null;
    if (!f) { f = aiFind(m[1], sprite); i = m[2] ? Number(m[2]) : m[3] ? 0 : null; }
    if (!f) return null;
    return { v: f.v, get: function (raw) { return i === 0 ? raw.length : i ? (Array.isArray(raw) ? aiVal(raw[i - 1] === undefined ? '' : raw[i - 1]) : '') : Array.isArray(raw) ? raw.slice(0, 5000).map(aiVal) : aiVal(raw); } };
  }
  var aiPaused = false;
  function aiInput(l) {   // input を、時間の順の「押す・離す・動かす」にばらす
    var o = [], bad = function (i, m) { throw new Error('input の' + (i + 1) + '個目: ' + m); };
    (Array.isArray(l) ? l : []).slice(0, 60).forEach(function (a, i) {
      if (!a || typeof a !== 'object') bad(i, '{ } で書いてください');
      var t = Number(a.at || 0) * 1000, h = a.hold == null ? 0 : Number(a.hold) * 1000, xy = function (v) { if (!Array.isArray(v) || v.length !== 2 || !v.every(function (n) { return isFinite(n); })) bad(i, '場所は [x, y] で書いてください'); return v.map(Number); };
      if (!(t >= 0 && t <= 30000) || !(h >= 0 && h <= 30000)) bad(i, 'at と hold は 0〜30 の秒にしてください');
      if (a.key != null) { var k = String(a.key); o.push({ t: t, k: 'key', v: k, d: true }, { t: t + (h || 100), k: 'key', v: k, d: false }); }
      else if (a.click) { var c = xy(a.click); o.push({ t: t, k: 'm', x: c[0], y: c[1] }, { t: t + 40, k: 'm', x: c[0], y: c[1], d: true, note: '(' + c + ') を押した' }, { t: t + 40 + (h || 100), k: 'm', x: c[0], y: c[1], d: false }); }
      else if (a.drag) { if (!Array.isArray(a.drag) || a.drag.length < 2 || a.drag.length > 50) bad(i, 'drag は [[x, y], [x, y], ...] で書いてください'); var g = a.drag.map(xy), D = h || 500, N = Math.max(g.length, Math.ceil(D / 20)); o.push({ t: t, k: 'm', x: g[0][0], y: g[0][1] }, { t: t + 40, k: 'm', x: g[0][0], y: g[0][1], d: true, note: '(' + g[0] + ') から (' + g[g.length - 1] + ') へドラッグした' });
        for (var n = 1; n <= N; n++) { var f = n / N * (g.length - 1), j = Math.min(g.length - 2, Math.floor(f)), u = f - j; o.push({ t: t + 40 + D * n / N, k: 'm', x: g[j][0] + (g[j + 1][0] - g[j][0]) * u, y: g[j][1] + (g[j + 1][1] - g[j][1]) * u, d: true }); }
        o.push({ t: t + 60 + D, k: 'm', x: g[g.length - 1][0], y: g[g.length - 1][1], d: false }); }
      else if (a.mouse) { var m = xy(a.mouse); o.push({ t: t, k: 'm', x: m[0], y: m[1], note: '(' + m + ') へ動かした' }); }
      else if (a.answer != null) o.push({ t: t, k: 'answer', v: String(a.answer).slice(0, 1000) });
      else bad(i, 'key / mouse / click / drag / answer のどれかを書いてください');
    });
    return o.map(function (x, i) { x.i = i; return x; }).sort(function (a, b) { return a.t - b.t || a.i - b.i; });
  }
  // 止める所(p.breaks)を、スプライトとブロックから調べる形にする。when は「値の条件」。@名前 は、その定義の引数
  function aiBreaks(l, sprite) {
    var m = new Map(); l.forEach(function (x) {
      var t = findByKey(x.s ? ':' + x.s : '*'); if (!t || !t.blocks.getBlock(x.b)) throw new Error('止める所のブロックがありません。read_code で行を確かめてください');
      var c = Object.keys(x.when || {}).slice(0, 10).map(function (k) { var ok = aiCond(x.when[k]), f = k[0] === '@' ? null : aiKey(k, x.s || sprite); if (k[0] !== '@' && !f) throw new Error('when の「' + k + '」という変数・リストがありません'); return function (th) { return ok(f ? f.get(f.v.value) : window.__bfDebug.ai.arg(th, k.slice(1))); }; }), n = 0, need = Math.max(1, Math.floor(x.times) || 1);
      m.set(t.id + '/' + x.b, { when: function (th) { return c.every(function (g) { return g(th); }) && ++n >= need; } });
    }); return m;
  }
  setInterval(function () { var A = window.__bfDebug && window.__bfDebug.ai; if (A && A.on() && !aiBusy && !(aiPaused && vmRef().isPaused())) { aiPaused = false; A.close(); } }, 1500);   // 人が動かし直したら、止めて調べる用のコードをやめる
  var aiBusy = false;
  async function aiRun(p) { aiBusy = true; try { return await aiRun1(p); } finally { aiBusy = false; } }
  async function aiRun1(p) {
    var A = window.__bfDebug && window.__bfDebug.ai, dbg = !!(p.breaks || p.step || (p.resume && A && A.on())), heat = null, heatOut = null;
    if ((dbg || p.heat) && !A) throw new Error('この画面では使えません。ページを再読み込みしてください');
    if ((dbg || p.heat) && A.mode()) throw new Error('部屋の人が「重い所を色で表示」か「止めて調べる」を使っています。終わってから、もう一度ためしてください');
    if (p.step && !(p.resume && A.on())) throw new Error('step は、break で止まったあとに、resume: true と一緒に使います');
    if (dbg && p.fast) throw new Error('break と fast は、一緒に使えません');
    if (dbg) p.pause = true; if (!p.resume && A) A.close();
    if (p.breaks && p.resume && !A.on()) throw new Error('break を付けて始めた実行ではないので、途中から止める所を増やせません。resume を外して、始めから動かしてください');
    await gpuPull();
    var vm = vmRef(), rt = vm.runtime, T = Math.max(0.1, Math.min(30, Number(p.seconds) || 3)) * 1000, errs = [], says = [], keys = (p.keys || []).slice(0, 10).map(String), old = null, frames = 0;
    var pushing = null, seenE = {}, cleanup = [], errDef = null;
    var err = function (m) {   // どのスクリプト・定義・ブロックの実行中に出たエラーかも、一緒に返す
      m = String(m).slice(0, 400); if (/^\[collab\]/.test(m)) return; var th = rt.sequencer && rt.sequencer.activeThread, id = pushing || (th && th.topBlock) || null, top = aiStack[aiStack.length - 1], def = errDef || (top && top.r && top.r.proc) || null, blk = !pushing && th && th.lastBlock || null, k = m + '|' + id;
      errDef = null; if (errs.length < 20 && !seenE[k]) { seenE[k] = 1; errs.push({ m: m, script: id, def: def, block: blk }); }
    };
    var oe = console.error, ow = console.warn, text = function (a) { return Array.prototype.map.call(a, function (x) { return x && x.message || (typeof x === 'object' ? '' : String(x)); }).join(' '); };
    var onErr = function (e) { err(e.message || e); }, onCE = function (t, e) { pushing = window.__twcErrBlock || null; try { err('コンパイルエラー（' + (t && t.getName ? t.getName() : '?') + '）: ' + (e && e.message || e)); } finally { pushing = null; } }, onSay = function (t, ty, m) { if (m !== '' && says.length < 40) says.push((t.getName ? t.getName() : '?') + ': ' + String(m).slice(0, 200)); };
    var steps = p.steps ? Math.max(1, Math.min(2000, Math.floor(p.steps))) : 0, onFrame = function () { if (stop || vm.isPaused()) return; frames++; if (steps && frames >= steps && busy()) { stop = 'steps'; vm.setPaused(true); } };   // もう終わっているときは、止めたことにしない
    // 速さ: 画面の更新の間隔と、そのうち計算にかかった時間
    var fT = [], fC = [], fB = 0, onB = function () { fB = performance.now(); }, onA = function () { if (vm.isPaused() || (window.__raster && window.__raster.holdT)) { fB = 0; return; }   // GPUの終わりを待っているだけのコマは数えない
      var n = performance.now(); if (fB && fT.length < 4000) { fT.push(n); fC.push(n - fB); } };
    var busy = function () { return rt.threads.some(function (t) { return !t.updateMonitor && t.status !== 4; }); };
    var hash = function (a) { var h = 5381, step = Math.max(1, Math.floor(a.length / 50000)); for (var i = 0; i < a.length; i += step) { var s = String(a[i]), n = Math.min(s.length, 200); for (var j = 0; j < n; j++) h = (h * 33 ^ s.charCodeAt(j)) | 0; h = (h * 33 ^ 7) | 0; } return h; };
    var snap = function () { var o = {}; originals().forEach(function (t) { for (var id in t.variables) { var v = t.variables[id]; if (v.type !== 'broadcast_msg') o[id] = { n: v.name, s: t.isStage ? '' : t.sprite.name, v: v.type === 'list' ? null : aiVal(v.value), l: v.type === 'list' ? v.value.length : null, h: v.type === 'list' ? hash(v.value) : 0 }; } }); return o; };
    var key = function (down) { keys.forEach(function (k) { vm.postIOData('keyboard', { key: AIKEYS[k] || k, isDown: down }); }); };
    // 決まった時間に行う操作（input）
    var acts = aiInput(p.input), actI = [], ansI = [], did = [], heldK = {}, mouse = { x: 0, y: 0, d: false }, sendM = function () { var c = rt.renderer.canvas, W = rt.stageWidth || 480, H = rt.stageHeight || 360, bw = c.clientWidth || c.width || W, bh = c.clientHeight || c.height || H; vm.postIOData('mouse', { x: (mouse.x + W / 2) / W * bw, y: (H / 2 - mouse.y) / H * bh, canvasWidth: bw, canvasHeight: bh, isDown: mouse.d }); };
    var oneKey = function (k, d) { heldK[k] = d; vm.postIOData('keyboard', { key: AIKEYS[k] || k, isDown: d }); };
    var act1 = function (now) {
      if (ansI.length && now >= ansI[0].t && rt.__twcAsking) { var w = ansI.shift(); rt.__twcAsking = false; rt.emit('ANSWER', w.v); did.push((now / 1000).toFixed(2) + '秒 「' + w.v + '」と答えた'); }   // 質問が出るまで待つ。ほかの操作は止めない
      while (actI.length) {
        var a = actI[0]; if (now < a.t) return; var note = (now / 1000).toFixed(2) + '秒 ';
        if (a.k === 'key') { oneKey(a.v, a.d); if (a.d) did.push(note + a.v + ' キーを押した'); }
        else { mouse.x = a.x; mouse.y = a.y; if (a.d != null) mouse.d = a.d; sendM(); if (a.note) did.push(note + a.note); }
        actI.shift();
      }
    };
    var onAsk = function (q) { rt.__twcAsking = q != null; };
    // 変数などの、いまの状態をまとめて読む。until のときは、条件が成り立った瞬間に呼ばれる
    var collect = function () {
      var after = snap(), o = { changed: [], data: aiData({ names: p.read, sprite: p.sprite, limit: p.limit }).items }, diff = {};
      Object.keys(after).forEach(function (id) { var a = after[id], b = before[id]; if (!b || (a.v === b.v && a.l === b.l && a.h === b.h)) return; diff[id] = 1; if (o.changed.length < 80) o.changed.push([(a.s ? a.s + ' の ' : '') + a.n, b.v, a.v, b.l, a.l]); });
      if (p.expect) o.expect = Object.keys(p.expect).slice(0, 50).map(function (k) { var f = aiKey(k, p.sprite), w = p.expect[k]; if (!f) return [k, null, 1]; var g = f.get(f.v.value); return [k, g, 0, Array.isArray(w) || Array.isArray(g) ? null : !!aiCond(w)(g)]; });
      if (p.report) { o.all = []; originals().forEach(function (t) { for (var id in t.variables) { var v = t.variables[id]; if (v.type === 'broadcast_msg' || o.all.length >= 300 || (p.only_changed && !diff[id])) continue; var nm = (t.isStage ? '' : t.sprite.name + ' の ') + v.name; o.all.push(v.type === 'list' ? { name: nm, len: v.value.length, from: 0, list: v.value.slice(0, 10).map(aiVal) } : { name: nm, value: aiVal(v.value) }); } }); }
      return o;
    };
    var before = snap(), t0 = performance.now(), done = false, asked = null, out, stop = '', held = null, runs = 0, runMs = 0;
    if (!aiInfo) status('AIが作品を動かしています');   // 古いサーバーのとき
    var watch = (p.watch || []).slice(0, 10).map(String), logs = [], prof = {}, during = Object.keys(p.during || {}).slice(0, 20), until = Object.keys(p.until || {}).slice(0, 10), rep = p.repeat && !p.resume && !until.length && !steps ? Math.max(1, Math.min(1000, Math.floor(p.repeat))) : 1;
    var look = watch.length || during.length || until.length, fast = p.fast && !look, hits = {}, uf = [];   // 途中の値を見るときは、まとめて計算する高速化を切る
    try {
      console.error = function () { err(text(arguments)); return oe.apply(this, arguments); }; console.warn = function () { var m = text(arguments); if (/gpu-loop/.test(m)) err(m); return ow.apply(this, arguments); };
      window.addEventListener('error', onErr); rt.on('COMPILE_ERROR', onCE); rt.on('SAY', onSay); rt.on('BEFORE_EXECUTE', onB); rt.on('AFTER_EXECUTE', onA); if (acts.length) rt.on('QUESTION', onAsk);
      if (p.resume && !(aiPaused && vm.isPaused() && busy())) throw new Error(aiPaused ? '一時停止したあとに、人が止めたか動かし直したので、続きは動かせません' : '一時停止しているものがありません。直前の実行は、止まる前に最後まで終わったか、pause: true が付いていませんでした');
      var hitAt = function (at) { if (stop) return; stop = 'break'; held = collect(); held.ms = Math.round((performance.now() - t0) * 10) / 10; held.at = at; };
      if (p.resume && A && A.on()) { A.set(p.breaks ? aiBreaks(p.breaks, p.sprite) : null, hitAt); if (p.step && !A.step(p.step)) throw new Error('進めるスクリプトがありません'); }
      if (!p.resume) {
        if (vm.isPaused && vm.isPaused()) vm.setPaused(false);
        if (rt.frameLoop ? !rt.frameLoop.running : !rt._steppingInterval) vm.start();   // まだ一度も実行していない画面では、処理のループが止まっている
        old = Object.assign({}, rt.compilerOptions); window.__twcErrBlock = null;
        await sleep(30);
        vm.stopAll();
        if (p.profile || !fast) {   // 定義の出入りを見て、時間を測る・エラーの出た定義を知る
          window.__twcThread = function (fn, k, target) { return aiTimed(fn, k, target, prof, function (r) { if (!errDef) errDef = r.proc; }); };
          cleanup.push(function () { window.__twcThread = null; });
        }
        if (p.breaks) A.open(aiBreaks(p.breaks, p.sprite), hitAt); else if (p.heat) heat = A.heat();
        vm.setCompilerOptions({ warpTimer: !fast });   // 終わらない定義で画面が固まらないようにする。覚えていた変換結果も、ここで作り直される
      }
      // 見張る変数ごとに、変わったときの処理をまとめて1回だけ付ける
      var spy = new Map(), on = function (v, f) { if (!spy.has(v)) spy.set(v, []); spy.get(v).push(f); }, ms1 = function () { return Math.round((performance.now() - t0) * 10) / 10; };
      watch.forEach(function (name) { var f = aiFind(name, p.sprite), l = { name: name, n: 0, first: [], last: [], missing: !f }; logs.push(l); if (!f) return; var prev = f.v.type === 'list' ? undefined : aiVal(f.v.value), start = prev, sent = false;
        l.start = start; on(f.v, function (raw, what) { var x = what != null ? what : aiVal(raw); if (p.watch_mode !== 'all' && what == null && x === prev) return; prev = x; l.n++; var e = [ms1(), x, what != null ? 1 : 0]; if (l.first.length < (p.watch_mode === 'ends' ? 1 : 150)) l.first.push(e); else { l.last.push(e); if (l.last.length > (p.watch_mode === 'ends' ? 1 : 50)) l.last.shift(); } }); });
      during.forEach(function (k) { var f = aiKey(k, p.sprite); if (!f) { hits[k] = { missing: 1 }; return; } var c = aiCond(p.during[k]), h = hits[k] = { hit: null, seen: [] }; on(f.v, function (raw) { var x = f.get(raw); if (Array.isArray(x)) return; if (h.hit === null && c(x)) h.hit = [ms1(), x]; if (h.hit === null) { if (!h.seen.length) h.seen = [x, x]; else if (Number(x) < Number(h.seen[0])) h.seen[0] = x; else if (Number(x) > Number(h.seen[1])) h.seen[1] = x; } }); });
      until.forEach(function (k) { var f = aiKey(k, p.sprite); if (!f) throw new Error('until の「' + k + '」という変数・リストがありません'); uf.push({ f: f, c: aiCond(p.until[k]) }); });
      uf.forEach(function (u) { on(u.f.v, function () { if (stop) return; if (uf.every(function (x) { return x.c(x.f.get(x.f.v.value)); })) { stop = 'until'; held = collect(); held.ms = ms1(); vm.setPaused(true); } }); });
      spy.forEach(function (fs, v) { cleanup.push(aiWatch(v, function (raw, what) { for (var i = 0; i < fs.length; i++) fs[i](raw, what); })); });
      /* 処理の回数とは別に、絵が本当に変わった回数を数える(何コマもかけて1枚を描く作品は、処理だけ速く見えるため) */
      var RD = rt.renderer, dT = [], cT = [], cl = false;
      if (RD && !p.profile && !p.heat) {
        var d0 = RD.draw, pc0 = RD.penClear, ownD = Object.prototype.hasOwnProperty.call(RD, 'draw'), ownP = Object.prototype.hasOwnProperty.call(RD, 'penClear');
        RD.draw = function () { var t = performance.now(); if (this.dirty) dT.push(t); if (cl) { cT.push(t); cl = false; } return d0.apply(this, arguments); };
        if (pc0) RD.penClear = function () { cl = true; return pc0.apply(this, arguments); };
        cleanup.push(function () { if (ownD) RD.draw = d0; else delete RD.draw; if (pc0) { if (ownP) RD.penClear = pc0; else delete RD.penClear; } });
      }
      var limit = performance.now() + T;
      for (runs = 0; runs < rep && performance.now() < limit && !stop;) {
        var tR = performance.now(); if (!runs) t0 = tR; done = false; actI = acts.filter(function (a) { return a.k !== 'answer'; }); ansI = acts.filter(function (a) { return a.k === 'answer'; }); rt.__twcAsking = false;
        if (p.resume) { rt.on('AFTER_EXECUTE', onFrame); key(true); aiPaused = false; vm.setPaused(false); }
        else if (p.script) {
          var tg = null; originals().forEach(function (t) { if (t.blocks._blocks[p.script]) tg = t; });
          if (!tg) throw new Error('スクリプト #' + p.script + ' がありません');
          if (tg.blocks._blocks[p.script].opcode === 'procedures_definition') throw new Error('定義は直接動かせません。呼び出すスクリプトを動かしてください');
          vm.stopAll(); key(true); if (!runs) rt.on('AFTER_EXECUTE', onFrame); rt._pushThread(p.script, tg, { stackClick: true });
        } else if (p.broadcast) { vm.stopAll(); key(true); if (!runs) rt.on('AFTER_EXECUTE', onFrame); rt.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: String(p.broadcast) }); }
        else { key(true); if (!runs) rt.on('AFTER_EXECUTE', onFrame); vm.greenFlag(); key(true); }
        while (performance.now() < limit && !stop) {
          await sleep(rep > 1 ? 1 : 20); act1(performance.now() - tR);
          if (actI.length) { if (!busy()) await sleep(5); }   // まだ操作が残っている間は、止まっていても終わりにしない
          else if (p.step && !stop && A.idle()) { stop = 'end'; vm.setPaused(true); }   // 進めていたスクリプトが終わった
          else if (!busy() && !stop) { if (rep > 1) { done = true; break; } await sleep(40); if (!busy()) { done = true; break; } }
          var q = document.querySelector('.sc-question-text'); if (q && q.offsetParent && asked === null) asked = q.textContent; if (acts.length && !rt.__twcAsking) asked = null;
        }
        runs++; runMs += performance.now() - tR;
        if (!done) break;
      }
      var ms = performance.now() - t0; if (p.pause && !stop && !done) { vm.setPaused(true); stop = 'time'; }
      if (heat) { var hr = heat.read(); heatOut = { total: hr.total, frames: hr.frames, list: hr.list.slice(0, 300).map(function (x) { var t = rt.getTargetById(x.t); return [t && !t.isStage ? t.sprite.name : '', x.b, Math.round(x.ms * 1000) / 1000, x.n]; }) }; }
      cleanup.splice(0).forEach(function (f) { f(); });
      await gpuPull(); if (held && vm.isPaused()) held = Object.assign(collect(), { ms: held.ms, at: held.at });
      out = Object.assign({ heat: heatOut || undefined, dbg: dbg || (A && A.on()) ? 1 : undefined, input: acts.length ? did.concat(ansI.length ? ['質問が出なかったので、答えていません: ' + ansI.map(function (a) { return '「' + a.v + '」'; }).join('')] : [], actI.length ? ['時間が足りず、最後までできなかった操作があります（seconds を長くする）'] : []) : undefined, done: done, stop: stop, runs: runs, rep: rep, watch: logs, during: during.map(function (k) { return [k, hits[k]]; }), prof: p.profile ? Object.keys(prof).map(function (k) { return prof[k]; }).sort(function (a, b) { return b.self - a.self; }).slice(0, 60) : [], ms: Math.round(ms * 10) / 10, frames: frames, errors: errs, says: says, asked: asked, threads: rt.threads.filter(function (t) { return !t.updateMonitor && t.status !== 4; }).length,
        sprites: originals().filter(function (t) { return !t.isStage; }).slice(0, 40).map(function (t) { var c = costumesOf(t)[t.currentCostume]; return [t.sprite.name, Math.round(t.x * 100) / 100, Math.round(t.y * 100) / 100, t.direction, t.size, !!t.visible, c ? c.name : '', t.sprite.clones.length - 1]; }) }, held || collect());
      if (!stop && !p.pause && !p.resume && !look && !p.profile && !p.heat && !dbg && rep === 1 && !document.hidden) {   // 始めの1秒(準備で遅い)は除く
        var sk = fT.length ? Math.max(0, fT.findIndex(function (t) { return t - t0 > Math.min(1000, ms * .3); })) : 0, ft = fT.slice(sk).filter(function (t) { return t <= t0 + ms; }), gp = [], md = function (a, q) { var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.min(b.length - 1, Math.floor(b.length * q))]; };
        for (var fi = 1; fi < ft.length; fi++) gp.push(ft[fi] - ft[fi - 1]);
        if (gp.length >= 5 && ft[ft.length - 1] - ft[0] > 600) { var cc = fC.slice(sk, sk + ft.length), r1 = function (v) { return Math.round(v * 10) / 10; }; out.speed = { fps: r1(gp.length / (ft[ft.length - 1] - ft[0]) * 1000), p95: r1(md(gp, .95)), calc: r1(cc.reduce(function (a, b) { return a + b; }, 0) / cc.length), cap: rt.frameLoop && rt.frameLoop.framerate || 30, dev: devId(), who: NAME }; var rate = function (l) { var a = ft[0], z = ft[ft.length - 1]; return r1(l.filter(function (t) { return t > a && t <= z; }).length / (z - a) * 1000); }; if (RD) { out.speed.draw = rate(dT); if (cT.length > 2) out.speed.pen = rate(cT); } }
      }
      if (p.report) out.gpu = aiGpu({});
      if (p.screenshot || p.screen_text) try { var shot = await aiShot(rt); if (p.screenshot) out.image = shot.toDataURL('image/jpeg', 0.85).split(',')[1]; if (p.screen_text) out.screenText = aiScreenText(rt, shot, p.screen_area); } catch (e) { out.shotErr = String(e && e.message || '画面を取れませんでした'); }
    } finally {
      Object.keys(heldK).forEach(function (k) { if (heldK[k]) oneKey(k, false); }); if (mouse.d) { mouse.d = false; sendM(); } rt.removeListener('QUESTION', onAsk); rt.removeListener('BEFORE_EXECUTE', onB); rt.removeListener('AFTER_EXECUTE', onA);
      cleanup.splice(0).forEach(function (f) { try { f(); } catch (_) {} });
      key(false); console.error = oe; console.warn = ow; window.removeEventListener('error', onErr);
      [['COMPILE_ERROR', onCE], ['SAY', onSay], ['AFTER_EXECUTE', onFrame]].forEach(function (x) { rt.removeListener(x[0], x[1]); });
      if (p.pause && out && !done && busy()) { aiPaused = true; out.paused = 1; vm.setPaused(true); }   // 続きから動かせるように、止めたままにする
      else if (!p.resume || out) { aiPaused = false; if (!p.keep_running || stop) vm.stopAll(); if (vm.isPaused()) vm.setPaused(false); }
      if (heat) heat.end(); if (A && A.on()) { if (aiPaused) A.rest(); else A.close(); }
      if (old) vm.setCompilerOptions({ warpTimer: !!old.warpTimer });
      status('');
    }
    return out;
  }
  // 変数・リストが変わるたびに記録する。終わったら、もとの形に戻す
  function aiWatch(v, hit) {
    var wrap = function (arr) {
      return new Proxy(arr, {
        set: function (t, k, x) { var len = t.length; if (k === 'length' && x === len) return true; t[k] = x; if (k === 'length') hit(t, x === 0 ? '空になった' : x + '個になった'); else if (/^\d+$/.test(k)) hit(t, '[' + (Number(k) + 1) + '] = ' + JSON.stringify(aiVal(x))); return true; }
      });
    };
    var raw = v.value, isL = v.type === 'list', cur = isL ? wrap(raw) : raw;
    Object.defineProperty(v, 'value', { configurable: true, enumerable: true, get: function () { return cur; }, set: function (x) { raw = x; if (isL) { cur = wrap(x); hit(x, x.length ? x.length + '個になった' : '空になった'); } else { cur = x; hit(x, null); } } });
    return function () { Object.defineProperty(v, 'value', { configurable: true, enumerable: true, writable: true, value: raw }); };
  }
  // 定義ごとの時間。self は、中で呼んだほかの定義の時間を除いたもの
  var aiStack = [];
  function aiTimed(fn, key, target, prof, onThrow) {
    var name = key.slice(1), k = (target.isStage ? 'Stage' : target.sprite.name) + '|' + name, r = prof[k] || (prof[k] = { sprite: target.isStage ? 'Stage' : target.sprite.name, proc: name, calls: 0, total: 0, self: 0 });
    var step = function (f) { var s = { c: 0 }, t = performance.now(); aiStack.push(s); try { return f(); } catch (e) { onThrow(r); throw e; } finally { var d = performance.now() - t; aiStack.pop(); if (!aiStack.some(function (x) { return x.r === r; })) r.total += d; r.self += d - s.c; if (aiStack.length) aiStack[aiStack.length - 1].c += d; } };
    var gen = fn && fn.constructor && fn.constructor.name === 'GeneratorFunction';
    if (gen) return function* () { r.calls++; var g = fn.apply(this, arguments), x; for (;;) { x = step(function () { aiStack[aiStack.length - 1].r = r; return g.next(); }); if (x.done) return x.value; yield x.value; } };
    return function () { r.calls++; var a = arguments, me = this; return step(function () { aiStack[aiStack.length - 1].r = r; return fn.apply(me, a); }); };
  }
  function aiShot(rt) {
    return new Promise(function (ok, ng) {
      setTimeout(function () { ng(new Error('画面を取れませんでした')); }, 3000);
      rt.renderer.requestSnapshot(function (u) { var im = new Image(); im.onload = function () { var k = Math.min(1, 480 / im.width), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); ok(c); }; im.onerror = ng; im.src = u; });
      rt.renderer.draw();
    });
  }
  // 画面を、文字で説明する。画像を受け取れないAI（Web版のGeminiなど）のためのもの。
  // 細かいマス目に分けて、各マスの主な色を記号で並べ、色ごとのかたまりと、見えているスプライトの範囲も付ける。座標はScratchの座標
  function aiColorName(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2, h = 0;
    if (mx < 0.09) return '黒'; if (mn > 0.94) return '白';
    if (d < 0.07) return l < 0.35 ? '暗い灰' : l < 0.7 ? '灰' : '明るい灰';
    if (mx === r) h = ((g - b) / d + 6) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60;
    var n = h < 15 || h >= 345 ? '赤' : h < 42 ? (l < 0.42 ? '茶' : 'オレンジ') : h < 68 ? '黄' : h < 95 ? '黄緑' : h < 165 ? '緑' : h < 200 ? '水色' : h < 255 ? '青' : h < 290 ? '紫' : 'ピンク';
    return (l < 0.28 && n !== '茶' ? '暗い' : l > 0.78 ? '薄い' : '') + n + (d < 0.18 ? '（くすみ）' : '');
  }
  function aiScreenText(rt, cv, area) {
    var SW = rt.stageWidth || 480, SH = rt.stageHeight || 360, X0 = -SW / 2, X1 = SW / 2, Y0 = -SH / 2, Y1 = SH / 2, i, j, o = [];
    if (Array.isArray(area) && area.length === 4 && area.every(function (v) { return isFinite(v); })) {
      var a = area.map(Number), ax = Math.max(X0, Math.min(a[0], a[2])), bx = Math.min(X1, Math.max(a[0], a[2])), ay = Math.max(Y0, Math.min(a[1], a[3])), by = Math.min(Y1, Math.max(a[1], a[3]));
      if (bx - ax >= 8 && by - ay >= 8) { X0 = ax; X1 = bx; Y0 = ay; Y1 = by; }
    }
    var ks = cv.width / SW, W = Math.max(8, Math.round((X1 - X0) * ks)), H = Math.max(8, Math.round((Y1 - Y0) * ks));
    var d = cv.getContext('2d').getImageData(Math.round((X0 + SW / 2) * ks), Math.round((SH / 2 - Y1) * ks), W, H).data;
    var NX = 32, NY = Math.max(4, Math.min(40, Math.round(32 * (Y1 - Y0) / (X1 - X0))));
    if (NY === 40) NX = Math.max(8, Math.round(40 * (X1 - X0) / (Y1 - Y0))); NX = Math.min(NX, W); NY = Math.min(NY, H);
    var bin = function (q) { return (d[q] >> 4) << 8 | (d[q + 1] >> 4) << 4 | d[q + 2] >> 4; }, all = new Map(), edge = 0, px = W * H;
    for (i = 0; i < px; i++) { var b0 = bin(i * 4); all.set(b0, (all.get(b0) || 0) + 1); if (i % W && i >= W) { var q1 = i * 4, e1 = 0; for (j = 0; j < 3; j++) e1 += Math.abs(d[q1 + j] - d[q1 - 4 + j]) + Math.abs(d[q1 + j] - d[q1 - W * 4 + j]); if (e1 > 60) edge++; } }
    var bg = -1, bn = 0; all.forEach(function (n, k) { if (n > bn) { bn = n; bg = k; } }); if (bn < px * 0.3) bg = -1;
    var cells = [];
    for (j = 0; j < NY; j++) for (i = 0; i < NX; i++) {   // マスの主な色。背景の上に小さい物があるときは、物のほうの色にする
      var x0 = Math.floor(i * W / NX), x1 = Math.max(x0 + 1, Math.floor((i + 1) * W / NX)), y0 = Math.floor(j * H / NY), y1 = Math.max(y0 + 1, Math.floor((j + 1) * H / NY)), m = new Map(), n = 0;
      for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) { var q = (y * W + x) * 4, k = bin(q), v = m.get(k); if (!v) m.set(k, v = [0, 0, 0, 0]); v[0]++; v[1] += d[q]; v[2] += d[q + 1]; v[3] += d[q + 2]; n++; }
      var best = null, sub = null; m.forEach(function (v, k) { if (!best || v[0] > best[0]) best = v; if (k !== bg && (!sub || v[0] > sub[0])) sub = v; });
      if (bg >= 0 && sub && sub[0] >= n * 0.2) best = sub;
      cells.push([best[1] / best[0], best[2] / best[0], best[3] / best[0]]);
    }
    var dist = function (a, b) { return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) * 0.8 + (a[1] - b[1]) * (a[1] - b[1]) * 1.3 + (a[2] - b[2]) * (a[2] - b[2]) * 0.9); }, pal, idx, th;
    for (th = 26; th < 200; th *= 1.25) {
      pal = []; idx = cells.map(function (c) {
        var bi = -1, bd = th; pal.forEach(function (p, i) { var e = dist(p.c, c); if (e < bd) { bd = e; bi = i; } });
        if (bi < 0) { pal.push({ c: c.slice(), n: 1 }); return pal.length - 1; }
        var p = pal[bi]; p.n++; for (var t = 0; t < 3; t++) p.c[t] += (c[t] - p.c[t]) / p.n; return bi;
      });
      if (pal.length <= 12) break;
    }
    pal.forEach(function (p, i) {   // 輪郭のにじみ（ほかの2色を混ぜた色で、少ししかないもの）は、近いほうの色に入れる
      if (p.n > cells.length * 0.04) return;
      for (var a = 0; a < pal.length; a++) for (var b = a + 1; b < pal.length; b++) {
        var A = pal[a], B = pal[b]; if (a === i || b === i || A.n <= p.n || B.n <= p.n) continue;
        var ab = 0, ap = 0; for (var t = 0; t < 3; t++) { ab += (B.c[t] - A.c[t]) * (B.c[t] - A.c[t]); ap += (p.c[t] - A.c[t]) * (B.c[t] - A.c[t]); }
        var k = ap / ab; if (!(k > 0.04 && k < 0.96)) continue;
        if (dist([0, 1, 2].map(function (t) { return A.c[t] + (B.c[t] - A.c[t]) * k; }), p.c) > 16) continue;
        var to = k < 0.5 ? a : b; pal[to].n += p.n; p.n = 0; idx = idx.map(function (v) { return v === i ? to : v; }); return;
      }
    });
    var ord = pal.map(function (_, i) { return i; }).filter(function (i) { return pal[i].n; }).sort(function (a, b) { return pal[b].n - pal[a].n; }), CH = '.ABCDEFGHIJKLMNO', ch = []; ord.forEach(function (p, i) { ch[p] = CH[i]; });
    var hex = function (c) { return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join(''); }, R = Math.round;
    var cx = function (i) { return X0 + (X1 - X0) * i / NX; }, cy = function (j) { return Y1 - (Y1 - Y0) * j / NY; };
    o.push('画面（文字で表したもの。' + (X0 === -SW / 2 && X1 === SW / 2 && Y0 === -SH / 2 && Y1 === SH / 2 ? '全体' : '一部') + '。左端 x=' + R(X0) + '、右端 x=' + R(X1) + '、上端 y=' + R(Y1) + '、下端 y=' + R(Y0) + '。1マスは横' + R((X1 - X0) / NX * 10) / 10 + '×縦' + R((Y1 - Y0) / NY * 10) / 10 + '）');
    var top = 0; all.forEach(function (n) { if (n > top) top = n; });
    o.push(top > px * 0.995 ? '全面が、ほぼ1色です（' + aiColorName(pal[ord[0]].c) + '）。何も描かれていないかもしれません' : '細かさ（色が変わる境目の割合）: ' + (edge / px * 100).toFixed(1) + '%');
    o.push('記号と色:', ord.map(function (p) { return '  ' + ch[p] + ' ' + aiColorName(pal[p].c) + ' ' + hex(pal[p].c) + ' ' + R(pal[p].n / cells.length * 1000) / 10 + '%'; }).join('\n'));
    for (j = 0; j < NY; j++) { var line = ''; for (i = 0; i < NX; i++) line += ch[idx[j * NX + i]]; o.push('  ' + line + '  y=' + R((cy(j) + cy(j + 1)) / 2)); }
    var seen = [], blobs = [];   // 同じ色がつながったかたまり（いちばん多い色は背景とみなして除く）
    for (i = 0; i < cells.length; i++) {
      if (seen[i] || idx[i] === ord[0]) continue;
      var st = [i], c0 = idx[i], bb = [1e9, 1e9, -1, -1, 0]; seen[i] = 1;
      while (st.length) { var z = st.pop(), zx = z % NX, zy = (z - zx) / NX; bb[0] = Math.min(bb[0], zx); bb[1] = Math.min(bb[1], zy); bb[2] = Math.max(bb[2], zx); bb[3] = Math.max(bb[3], zy); bb[4]++;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (v) { var nx = zx + v[0], ny = zy + v[1], w = ny * NX + nx; if (nx >= 0 && ny >= 0 && nx < NX && ny < NY && !seen[w] && idx[w] === c0) { seen[w] = 1; st.push(w); } }); }
      blobs.push([c0, bb]);
    }
    blobs.sort(function (a, b) { return b[1][4] - a[1][4]; });
    if (blobs.length) o.push('色のかたまり（大きい順。「' + aiColorName(pal[ord[0]].c) + '」は背景とみなして除く。全部で' + blobs.length + '個）:', blobs.slice(0, 12).map(function (b) { var q = b[1]; return '  ' + ch[b[0]] + ' ' + aiColorName(pal[b[0]].c) + ': x ' + R(cx(q[0])) + '〜' + R(cx(q[2] + 1)) + '、y ' + R(cy(q[3] + 1)) + '〜' + R(cy(q[1])) + '（' + q[4] + 'マス）'; }).join('\n'));
    var sp = [], hid = 0; rt.targets.forEach(function (t) {
      if (t.isStage) return; if (!t.visible) { hid++; return; }
      var b = null; try { b = rt.renderer.getBounds(t.drawableID); } catch (_) {} if (!b) return;
      var out = b.right < -SW / 2 || b.left > SW / 2 || b.top < -SH / 2 || b.bottom > SH / 2;
      sp.push('  ' + t.sprite.name + (t.isOriginal ? '' : '（クローン）') + ': x ' + R(b.left) + '〜' + R(b.right) + '、y ' + R(b.bottom) + '〜' + R(b.top) + (out ? '（画面の外）' : ''));
    });
    o.push('見えているスプライトの範囲:' + (sp.length ? '' : ' なし' + (hid ? '（非表示が' + hid + '個。ペンだけの作品なら、これで正常です）' : '')));
    if (sp.length) o.push(sp.slice(0, 40).join('\n') + (sp.length > 40 ? '\n  …ほか' + (sp.length - 40) + '個' : ''));
    return o.join('\n');
  }
  // 今ある絵を、画像と SVG の文字で返す。name を省略すると一覧だけ
  /* 3Dモデル: 部屋のAIが書いた命令を、小窓の中のBlender（model.html）で動かす。計算するのは、この画面の端末 */
  var mdl = null, mdJob = null, mdRev = null;
  function mdStore(v) { var k = 'bf_models_' + ROOM; try { if (v) localStorage.setItem(k, JSON.stringify(v)); else return JSON.parse(localStorage.getItem(k) || '{}'); } catch (_) {} return v || {}; }
  /* 作ったモデルの形も、この端末に取っておく。読み込み直しても、作り直さずにすぐ見られる */
  function mdDb(fn) {
    return new Promise(function (ok) {
      try {
        var q = indexedDB.open('bf_models', 1); q.onupgradeneeded = function () { q.result.createObjectStore('m'); }; q.onerror = function () { ok(null); };
        q.onsuccess = function () { var d = q.result, t = d.transaction('m', 'readwrite'), x = fn(t.objectStore('m')); t.oncomplete = function () { d.close(); ok(x && x.result); }; t.onerror = t.onabort = function () { d.close(); ok(null); }; };
      } catch (_) { ok(null); }
    });
  }
  function mdLast(n) { var k = 'bf_model_last_' + ROOM; try { if (n) localStorage.setItem(k, n); else return localStorage.getItem(k) || ''; } catch (_) {} return n || ''; }
  function mdName(n) { mdl.name = n || ''; mdl.t.firstChild.textContent = n || '3Dモデル'; if (n) mdLast(n); }
  /* できた形とコードは、部屋(サーバー)にも置く。ほかの人・ほかの端末・AIの自動の画面からも、同じモデルを出せる */
  function mdKeys(n, v) { var k = 'bf_model_keys_' + ROOM, o = {}; try { o = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (v !== undefined) { if (v) o[n] = v; else delete o[n]; localStorage.setItem(k, JSON.stringify(o)); } } catch (_) {} return o[n] || ''; }
  async function mdKeep(c) {      // 戻り値: 部屋に置けたか { ok } / { error }
    var o = c.out, n = mdl.name, code = mdStore()[n] || ''; if (!o || !n) return { error: '形がありません' }; mdKeys(n, 'local');
    var saved = mdDb(function (st) { return st.put({ glb: o.glb, rep: o.rep, t: Date.now() }, ROOM + '/' + n); }), r = await mdShare(n, code, o.glb, o.rep); await saved; return r;
  }
  async function mdShare(n, code, glb, rep) {
    try {
      var h = new TextEncoder().encode(JSON.stringify({ name: n, code: code, rep: rep || null })), b = new Uint8Array(4 + h.length + glb.length); new DataView(b.buffer).setUint32(0, h.length, true); b.set(h, 4); b.set(glb, 4 + h.length);
      var r = await fetch(url('model', 'room=' + ROOM + '&cid=' + CID), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: b }), j = await r.json().catch(function () { return {}; });
      if (!r.ok || !j.key) return { error: r.status === 404 ? 'サーバーが古いため' : j.why || 'サーバーが受け取りませんでした' }; mdKeys(n, j.key); return { ok: 1 };
    } catch (_) { return { error: '通信できませんでした' }; }
  }
  async function mdRoom() { try { var r = await fetch(url('models', 'room=' + ROOM + '&cid=' + CID)); return r.ok ? (await r.json()).items || [] : []; } catch (_) { return []; } }   // 新しい順
  async function mdSync(n) {      // 部屋の方が新しければ、この端末の分を入れかえて true
    try {
      if (mdKeys(n) === 'local') return false; var r = await fetch(url('model', 'room=' + ROOM + '&cid=' + CID + '&name=' + encodeURIComponent(n))); if (!r.ok) return false; var m = await r.json(); if (!m.key || mdKeys(n) === m.key) return false;
      var g = await getAsset(m.key); delete assetCache[m.key]; var s = mdStore(); s[n] = m.code; mdStore(s); await mdDb(function (st) { return st.put({ glb: g, rep: m.rep, t: Date.now() }, ROOM + '/' + n); }); mdKeys(n, m.key); return true;
    } catch (_) { return false; }
  }
  async function mdLoad(n) {      // 取っておいた形を出す。なければ false
    var c = await mdOpen(); if (c.busy) return false; await mdSync(n); var d = await mdDb(function (st) { return st.get(ROOM + '/' + n); });
    if (!d || !d.glb) return false; mdName(n); c.code = mdStore()[n] || ''; await c.load(d.glb, n, d.rep); return true;
  }
  var mdIc = { full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', small: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>', down: '<path d="M6 9l6 6 6-6"/>' };
  function mdSvg(k) { return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + mdIc[k] + '</svg>'; }
  function mdPhone() { return Math.min(innerWidth, screen.width || innerWidth) <= 700 || innerHeight <= 480; }
  function mdRect(v) { try { if (v) localStorage.setItem('bf_md_rect', JSON.stringify(v)); else return JSON.parse(localStorage.getItem('bf_md_rect') || 'null'); } catch (_) {} return null; }
  /* 大きさと場所。パソコンは好きな所に置ける小窓、スマホは下から出る板 */
  function mdFit() {
    if (!mdl) return; var el = mdl.el, big = el.classList.contains('big'), ph = mdPhone(); el.classList.toggle('ph', ph);
    if (big) { el.style.cssText = ''; return; }
    if (ph) { var h = Math.round(Math.min(innerHeight - 8, Math.max(260, innerHeight * (mdl.ph || .62)))); el.style.cssText = 'height:' + h + 'px'; return; }
    var r = mdRect() || { w: 460, h: 520, x: innerWidth, y: innerHeight }, w = Math.max(320, Math.min(r.w, innerWidth - 16)), g = Math.max(300, Math.min(r.h, innerHeight - 16));
    el.style.cssText = 'width:' + w + 'px;height:' + g + 'px;left:' + Math.max(8, Math.min(r.x, innerWidth - w - 12)) + 'px;top:' + Math.max(8, Math.min(r.y, innerHeight - g - 12)) + 'px';
  }
  function mdDrag(h, fn, end) {
    h.addEventListener('pointerdown', function (e) {
      if (e.button || e.target.closest('button')) return; e.preventDefault(); var x = e.clientX, y = e.clientY, r = mdl.el.getBoundingClientRect(), id = e.pointerId; try { h.setPointerCapture(id); } catch (_) {}
      mdl.el.classList.add('drag'); var mv = function (q) { if (q.pointerId === id) fn(r, q.clientX - x, q.clientY - y); }, up = function (q) { if (q.pointerId !== id) return; h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); mdl.el.classList.remove('drag'); if (end) end(q.clientY - y); };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    });
  }
  function mdShown() { return !!mdl && !mdl.el.classList.contains('off'); }
  function mdBtn() {              // バーのボタン: 作っている間は回る輪、見ていない間にできたら点
    var b = document.getElementById('twc-co-model'); if (!b) return; var w = !!(mdJob && !mdJob.end); b.classList.toggle('on', mdShown()); b.classList.toggle('work', w); if (mdShown()) b.classList.remove('new');
    b.title = w ? '3Dモデル（作っています）' : '3Dモデル';
  }
  function mdHide() { if (!mdl) return; mdMenu(false); mdl.el.classList.add('off'); mdl.el.inert = true; try { localStorage.setItem('bf_md_hide', '1'); } catch (_) {} try { if (!mdJob || mdJob.end) mdl.f.contentWindow.craft.stopMove(); } catch (_) {} mdBtn(); }
  async function mdShow() {       // 人がボタンで出す。最後に見ていたモデルをそのまま出す
    var fresh = !mdl; mdOpen().catch(function () {}); if (!mdl) return; mdl.el.classList.remove('off'); mdl.el.inert = false; mdFit(); try { localStorage.removeItem('bf_md_hide'); } catch (_) {} mdBtn();
    if (!fresh || mdl.name) return; var all = Object.keys(mdStore()), n = mdLast(); if (all.indexOf(n) < 0) n = all[all.length - 1]; if (!n) { var rm = (await mdRoom())[0]; n = rm && rm.n; } if (n) mdPick(n);
  }
  async function mdPick(n) {      // 一覧から選ぶ。形が残っていなければ、コードから作り直す
    mdMenu(false); if (mdJob && !mdJob.end) return void status('いま作っているので、終わってから選んでください');
    try { if (await mdLoad(n)) return; var code = mdStore()[n], c = await mdOpen(); if (!code || mdJob && !mdJob.end) return; mdName(n); var j = mdJob = { end: false, me: true }; mdBtn(); j.p = c.make(code, n).then(function (r) { if (r.ok) mdKeep(c); return ''; }, function () { return ''; }).then(function (x) { j.end = true; if (mdJob === j) mdJob = null; mdBtn(); return x; }); } catch (_) {}
  }
  async function mdMenu(on, rm) {
    if (!mdl) return; var o = mdl.el.querySelector('.ml'); if (o) o.remove(); mdl.t.setAttribute('aria-expanded', on ? 'true' : 'false'); if (!on) return;
    if (!rm) mdRoom().then(function (l) { if (mdl && mdl.el.querySelector('.ml')) mdMenu(true, l); });   // 部屋にある分は、届いてから足す
    var all = Object.keys(mdStore()).reverse(), m = document.createElement('div'); (rm || []).forEach(function (x) { if (all.indexOf(x.n) < 0) all.push(x.n); }); m.className = 'ml'; if (!all.length) { m.textContent = 'まだモデルはありません'; m.classList.add('no'); }
    all.forEach(function (n) {
      var w = document.createElement('div'), b = document.createElement('button'), d = document.createElement('button'); b.type = d.type = 'button'; b.className = 'nm' + (n === mdl.name ? ' cur' : ''); b.textContent = n; b.onclick = function () { mdPick(n); };
      d.innerHTML = mdSvg('bin'); d.title = '消す'; d.setAttribute('aria-label', n + ' を消す'); d.onclick = function () { if (!confirm('モデル「' + n + '」を消しますか？' + ((rm || []).some(function (x) { return x.n === n; }) ? '\n部屋からも消えます。作品に入れた分と、作った人の端末にある分は残ります。' : ''))) return; mdKeys(n, ''); jpost('model_del', { room: ROOM, cid: CID, name: n }).catch(function () {}).then(function () { if (mdl && mdl.el.querySelector('.ml')) mdMenu(true); }); var s = mdStore(); delete s[n]; mdStore(s); mdDb(function (st) { return st.delete(ROOM + '/' + n); }); if (mdl.name === n) { mdName(''); try { mdl.f.contentWindow.craft.clear(); } catch (_) {} } };
      w.append(b, d); m.appendChild(w);
    });
    mdl.el.appendChild(m);
  }
  function mdOpen() {
    if (mdl) return mdl.ready;
    if (!document.getElementById('twc-md-css')) { var st = document.createElement('style'); st.id = 'twc-md-css'; st.textContent =
      '#twc-md{position:fixed;z-index:2147483001;display:flex;flex-direction:column;border:1px solid var(--line2,#c9d6ce);border-radius:16px;overflow:hidden;background:var(--panel,var(--surface,#fff));color:var(--text,#16241d);box-shadow:0 14px 44px rgba(0,0,0,.3)}#twc-md.off{transform:translateX(-400vw);pointer-events:none}' +
      '#twc-md.ph{left:0;right:0;bottom:0;border-radius:18px 18px 0 0;border-width:1px 0 0}#twc-md.big,#twc-md.big.ph{inset:0;border:0;border-radius:0}' +
      '#twc-md .h{position:relative;display:flex;align-items:center;gap:2px;padding:5px 6px 5px 8px;flex:none;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}#twc-md.big .h{cursor:default}#twc-md.ph .h{padding-top:13px}#twc-md.ph:not(.big) .h::before{content:"";position:absolute;left:50%;top:6px;width:40px;height:4px;margin-left:-20px;border-radius:2px;background:var(--line2,#c9d6ce)}' +
      '#twc-md button{flex:none;display:flex;align-items:center;justify-content:center;gap:5px;height:42px;min-width:42px;padding:0;border:0;border-radius:11px;background:transparent;color:inherit;font:600 15px/1.2 system-ui,sans-serif;cursor:pointer}#twc-md button:hover{background:var(--tint,rgba(23,149,90,.1))}#twc-md button:focus-visible{outline:2px solid var(--brand,#17955a);outline-offset:-2px}' +
      '#twc-md .h .t{flex:0 1 auto;min-width:0;padding:0 8px 0 10px}#twc-md .h .t span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#twc-md .h .t svg{flex:none;width:16px;height:16px;opacity:.6}#twc-md .h i{flex:1}' +
      '#twc-md iframe{flex:1;width:100%;border:0;min-height:0;display:block}#twc-md.drag iframe{pointer-events:none}#twc-md .rz{position:absolute;right:0;bottom:0;width:22px;height:22px;cursor:nwse-resize;touch-action:none}#twc-md .rz::after{content:"";position:absolute;right:5px;bottom:5px;width:8px;height:8px;border-right:2px solid var(--line2,#9db0a6);border-bottom:2px solid var(--line2,#9db0a6)}#twc-md.ph .rz,#twc-md.big .rz{display:none}' +
      '#twc-md .ml{position:absolute;left:8px;top:52px;z-index:3;width:min(300px,calc(100% - 16px));max-height:calc(100% - 64px);overflow:auto;box-sizing:border-box;padding:6px;border:1px solid var(--line2,#c9d6ce);border-radius:14px;background:var(--panel,var(--surface,#fff));box-shadow:0 12px 34px rgba(0,0,0,.26)}#twc-md .ml.no{padding:16px;font:500 14px/1.5 system-ui,sans-serif;opacity:.75}#twc-md .ml div{display:flex}#twc-md .ml .nm{flex:1;min-width:0;justify-content:flex-start;padding:0 12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block;text-align:left;line-height:42px}#twc-md .ml .cur{color:var(--brand,#17955a)}#twc-md .ml .nm+button{opacity:.6}'; document.head.appendChild(st); }
    var el = document.createElement('div'), h = document.createElement('div'), t = document.createElement('button'), f = document.createElement('iframe'), rz = document.createElement('div'); el.id = 'twc-md'; el.className = 'off'; el.inert = true; h.className = 'h'; f.title = '3Dモデル'; f.src = 'w/model.html?embed=1&v=30';
    t.type = 'button'; t.className = 't'; t.innerHTML = '<span>3Dモデル</span>' + mdSvg('down'); t.title = 'モデルを選ぶ'; t.setAttribute('aria-expanded', 'false'); t.onclick = function () { mdMenu(!el.querySelector('.ml')); }; h.appendChild(t); h.appendChild(document.createElement('i'));
    var btn = function (k, l, fn) { var b = document.createElement('button'); b.type = 'button'; b.innerHTML = mdSvg(k); b.title = l; b.setAttribute('aria-label', l); b.onclick = function () { fn(b); }; h.appendChild(b); return b; };
    btn('full', '全画面', function (b) { var g = el.classList.toggle('big'); b.innerHTML = mdSvg(g ? 'small' : 'full'); b.title = g ? '元の大きさ' : '全画面'; b.setAttribute('aria-label', b.title); mdFit(); }); btn('x', '閉じる', mdHide);
    rz.className = 'rz'; el.append(h, f, rz); document.body.appendChild(el);
    mdl = { el: el, f: f, t: t, name: '' }; mdFit(); window.addEventListener('resize', mdFit);
    el.addEventListener('pointerdown', function (e) { if (!e.target.closest('.ml,.t')) mdMenu(false); });
    mdDrag(h, function (r, dx, dy) { if (el.classList.contains('big')) return; if (el.classList.contains('ph')) { el.style.height = Math.max(120, Math.min(innerHeight - 8, r.height - dy)) + 'px'; return; } mdRect({ x: r.left + dx, y: r.top + dy, w: r.width, h: r.height }); mdFit(); },
      function (dy) { if (!el.classList.contains('ph') || el.classList.contains('big')) return; var q = el.getBoundingClientRect().height / innerHeight; if (q < .36 && dy > 40) { mdl.ph = 0; mdHide(); } else mdl.ph = Math.max(.4, Math.min(.98, q)); mdFit(); });
    mdDrag(rz, function (r, dx, dy) { mdRect({ x: r.left, y: r.top, w: Math.min(r.width + dx, innerWidth - r.left - 12), h: Math.min(r.height + dy, innerHeight - r.top - 12) }); mdFit(); });
    mdl.ready = new Promise(function (ok, no) { var n = 0, i = setInterval(function () { var c = null; try { c = f.contentWindow.craft; } catch (_) {} if (c) { clearInterval(i); c.onmake = function (nm, code) { if (!mdl.name) mdName(nm === 'model' ? 'モデル' : nm); var s = mdStore(); s[mdl.name] = code; mdStore(s); mdKeep(c); }; f.contentWindow.addEventListener('pointerdown', function () { mdMenu(false); }, true); ok(c); } else if (++n > 200) { clearInterval(i); el.remove(); mdl = null; mdBtn(); no(new Error('3Dモデルの画面を開けませんでした')); } }, 100); });
    return mdl.ready;
  }
  function mdDone() { mdBtn(); var b = document.getElementById('twc-co-model'); if (b && !mdShown()) b.classList.add('new'); }
  /* 3Dモデルの画面を片づけて、使っていたメモリを返す。次に開いた時は、取っておいた形から出し直す */
  function mdFree() { if (!mdl || mdJob && !mdJob.end) return; mdHide(); var e = mdl.el; try { mdl.f.src = 'about:blank'; } catch (_) {} mdl = null; setTimeout(function () { e.remove(); }, 300); mdBtn(); }
  window.__twMd = { free: mdFree, show: mdShow, hide: mdHide, shown: mdShown, toggle: function () { if (mdShown()) mdHide(); else mdShow(); }, _load: mdLoad, _keep: mdKeep, _name: mdName, _open: mdOpen };
  async function aiModel(p) {
    if (p.name && p.svg == null && !(p.props && p.props.code) && !/^書き方/.test(p.name)) { if (await mdSync(String(p.name).slice(0, 60)) && mdl && mdl.name === String(p.name).slice(0, 60)) mdl.name = ''; }   // ほかの人が直した後なら、新しい方を使う
    var all = mdStore(), nm = String(p.name || p.target || 'モデル').slice(0, 60), pr = p.props || {}, code = p.svg != null ? p.svg : pr.code, ed = p.edits || pr.edits;
    if (code == null && !ed && /^書き方/.test(p.name || '')) { var gt = await mdOpen(); return gt.guideOf(p.name) || '分野は ' + gt.topics.join('、'); }
    if (code == null && !ed && !mdJob && !pr.ref && !(p.name && all[nm])) { var g = await mdOpen(); return g.guideBase.replace(/^.*\n/, '').trim() + '\n\n分野ごとの命令は、作る前に必ず読む: edit_assets の action: "model", name: "書き方 人"。分野は ' + g.topics.join('、') + '。いくつか一緒に読むなら "書き方 人 動き"。寸法を書くだけで仕上がる命令は全部ここにある' + (g.hasRef() ? '\n\n見本の絵が入っています。先に view_costume の sprite: "3Dモデル", name: "見本" で見てください。' : '') + '\n\n使い方: edit_assets の action: "model", name: モデルの名前, svg: コード全部 → 作って結果を返す。一部だけ直すときは svg の代わりに props: {"edits": [{"old": "今の文字", "new": "新しい文字"}]}（old は1か所だけにあること。短く済むので、直しはこちら）。name だけで今のコードを読む。\n見た目は view_costume の sprite: "3Dモデル" で、全身4方向・顔・手（物なら上・下・アップ）と、突き抜けた所のアップが1枚で返る。動きは name: "動き 歩く" で8コマが並ぶ。人の顔と髪は name: "顔" で前・斜め・横・後ろのアップが返る（何人もいる時は "顔 名前"）。物の名前を name に書くと、その物だけを大きく4方向から写す（名前の一部でもよい）。view() で作った視点は name: 視点の名前 で見られる。形を調べる時は name に 線、面の向き(赤は裏)、でこぼこ、奥行き、断面 x 0.5(軸は x y z、0〜1)、部品(名前つき。「部品 胸 角」のように書くと、その名前の部品だけ)、前後(直す前と後を並べる)。絵の中の場所から部品を調べるのは edit_assets の action: "model", name: モデルの名前, props: {"at": [0.5, 0.4], "view": "前"}(左上が 0,0、右下が 1,1。view は 斜め 前 後ろ斜め 上 か視点の名前)。大きな絵は name: "視点の名前 1920"。name: "見本" は、見本の絵と今のモデルを重ねて、足りない所を赤、はみ出した所を青で返す。見本は、人が画面の「見本の絵」で入れるか、props: {"ref": "スプライト名/コスチューム名"} で作品の絵を使う。作ったら必ず見て、直す。コードはこの画面の端末に保存される。\n作品に入れる: props: {"obj": true}（三角形はへらさず、作ったままの形で入る。軽くしたい時は、コードのほうで細かさを下げて作る）。拡張機能「OBJ」が入り、リスト「名前.obj」ができる。twcobj_load のブロックで、点・三角形・色・UV・画像のリストに分ける。描く処理は自分で作る。' + (Object.keys(all).length ? '\n今あるモデル: ' + Object.keys(all).join('、') : ''); }
    if (pr.ref) {
      var rp = String(pr.ref).split('/'), rt = findByKey(/^(stage|ステージ)$/i.test(rp[0]) ? '*' : ':' + rp[0]); if (!rt) throw new Error('スプライト「' + rp[0] + '」がありません');
      var rl = costumesOf(rt), rn = rp.slice(1).join('/'), rc = rn ? rl.filter(function (x) { return x.name === rn; })[0] : rl[rt.currentCostume]; if (!rc || !rc.asset || !rc.asset.data) throw new Error('コスチューム「' + rn + '」がありません（' + rl.map(function (x) { return x.name; }).join(', ') + '）');
      await (await mdOpen()).setRef(new Blob([rc.asset.data], { type: rc.dataFormat === 'svg' ? 'image/svg+xml' : 'image/' + (rc.dataFormat === 'jpg' ? 'jpeg' : rc.dataFormat) })); if (code == null && !ed) return '見本の絵にしました。view_costume の sprite: "3Dモデル", name: "見本" で見られます';
    }
    if (ed) { if (!all[nm]) throw new Error('モデル「' + nm + '」がありません'); code = all[nm]; (Array.isArray(ed) ? ed : [ed]).forEach(function (e, i) { var n = e && e.old ? code.split(e.old).length - 1 : 0; if (n !== 1) throw new Error((i + 1) + '番目の old が、コードの中に' + (n ? n + 'か所あります' : 'ありません') + '。何も変えていません'); code = code.split(e.old).join(String(e.new == null ? '' : e.new)); }); }
    var putIt = async function (c) { var q = await c.put(nm, true); setTimeout(sendExt, 0); return '\n作品に入れました: リスト「' + nm.replace(/(\.obj)?$/i, '.obj') + '」、三角形 ' + q.tris + '、画像 ' + q.images + '枚' + (q.moves && q.moves.length ? '、動き ' + q.moves.join('・') + '\n動かし方: 「OBJ ◯.obj の 形と色 を 読み込む」を1回。そのあと毎フレーム「OBJ ◯ の動き ' + q.moves[0] + ' を（タイマー）秒の形に、点 1 から」で OBJ 点x・点y・点z が書きかわる。色と三角形はそのまま' : ''); };
    if (pr.at && code == null && !ed) { if (!(mdl && mdl.name === nm) && !await mdLoad(nm)) throw new Error('モデル「' + nm + '」がありません'); var pk = (await mdOpen()).pickAt(Number(pr.at[0]), Number(pr.at[1]), pr.view); return pk ? '部品「' + pk.name + '」' + (pk.id ? '（番号 #' + pk.id + (pk.line ? '、コードの ' + pk.line + '行目' : '') + '）' : '') + '、三角形 ' + pk.tris + (pk.verts ? '、点 ' + pk.verts : '') + (pk.mats.length ? '、質感 ' + pk.mats.join('・') : '') + (pk.parent ? '、親「' + pk.parent + '」' : '') + (pk.kids.length ? '、子 ' + pk.kids.join('・') : '') + '\nさわった場所 (' + pk.at.join(', ') + ')' + (pk.min ? '、大きさの範囲 (' + pk.min.join(', ') + ')〜(' + pk.max.join(', ') + ')' : '') : 'そこには何もありません'; }
    if (pr.obj != null && code == null && !mdJob) {
      if (mdl && mdl.name === nm || await mdLoad(nm)) return putIt(await mdOpen()).then(function (x) { return x.trim(); });
      code = all[nm];
    }
    if (code == null && !mdJob) return '```python\n' + all[nm] + '\n```';
    if (code != null) {
      if (mdJob && !mdJob.end) throw new Error('前のモデルを作っている途中です。少し待ってから、もう一度ためしてください');
      var c = await mdOpen(); all[nm] = code = String(code); mdStore(all); mdName(nm);
      var hid = null; try { hid = localStorage.getItem('bf_md_hide'); } catch (_) {} if (!mdShown() && !hid && !mdPhone()) mdShow();   // 自分で閉じた後は、勝手に出さない
      var j = mdJob = { end: false }; mdBtn(); j.p = c.make(code, nm).then(async function (r) { var sh = r.ok ? await mdKeep(c) : null, ad = r.ok && pr.obj != null ? await putIt(c) : ''; if (sh) ad += sh.ok ? '\n部屋に保存しました。GLBやOBJのファイルは action: "get_model", name: "' + nm + '" で受け取れます' : '\n注意: 部屋に保存できませんでした（' + sh.error + '）。この画面の端末にだけあります'; j.end = true; mdDone(); var rv = null, df = null; if (r.ok) try { rv = await c.review(); df = c.diff(); } catch (_) {} mdRev = rv; return c.brief(r) + (rv ? '\n見直し: ' + (rv.text.length ? rv.text.join('、') + '（わざとでなければ直す）' : '突き抜けなし') : '') + (df ? '\n見本との違い:\n' + df.join('\n') : '') + (rv ? '\n次に: view_costume の sprite: "3Dモデル"' + (df ? ', name: "見本"' : '') + ' で絵を1回見て、悪い所を props の edits で直す' : '') + ad + (r.out ? '\nprint の結果:\n' + r.out : ''); }, function (e) { j.end = true; mdBtn(); return 'エラー ' + (e && e.message || e); });
    }
    var job = mdJob, r = await Promise.race([job.p, sleep(33000)]); if (r == null) return 'まだ途中です（' + (await mdOpen()).state() + '）。初めてのときは、Blenderの読み込みに時間がかかります。action: "model" だけでもう一度呼ぶと、続きを待ちます';
    if (mdJob === job) mdJob = null; return '「' + nm + '」: ' + r;
  }
  async function aiModelView(what) {
    if (/^見本$|^ref/i.test(what || '')) { var cr = await mdOpen(), rb = await cr.compare(); if (!rb) throw new Error('見本の絵がありません。画面の「見本の絵」で選んでもらうか、edit_assets の action: "model", props: {"ref": "スプライト名/コスチューム名"} で入れてください'); var bm = await createImageBitmap(rb), ru = await new Promise(function (ok) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.readAsDataURL(rb); }), ro = { name: '見本', cur: 1, fmt: 'jpg', w: bm.width, h: bm.height, cx: 0, cy: 0 }; return { list: [ro], one: ro, image: ru.split(',')[1] }; }
    if (!(mdl && mdl.name)) { var ln = mdLast() || ((await mdRoom())[0] || {}).n; if (!ln || !await mdLoad(ln)) throw new Error('まだモデルがありません。先に edit_assets の action: "model" で作ってください'); }
    var c = await mdOpen(), W0 = 960, sz = /^(.*\S)\s+(\d{3,4})$/.exec(what || ''); if (sz && c.views().indexOf(sz[1]) >= 0) { what = sz[1]; W0 = Math.min(3840, Number(sz[2])); }
    var ln2 = /^(線|面の向き|でこぼこ|奥行き|断面|前後|部品)(\s|$)/.test(what || '') ? await c.lens(what) : null, pq = null, rw = null, mv = /^動き\s*(.*)/.exec(what || ''); if (mv && !c.moves().length) throw new Error('このモデルに動きはありません。コードに gait か motion を書いてください'); var fc = !mv && /顔|face/i.test(what || ''), vw = !mv && !fc && what && c.views().indexOf(what) >= 0, b = ln2 || await (mv ? c.moveSheet(mv[1].trim()) : fc ? c.face(what.replace(/顔|face/i, '').trim()) : vw ? c.viewShot(what, W0) : what ? (pq = await c.part(String(what))) || c.sheet(480) : (rw = await c.review()) && rw.blob); mdRev = rw || mdRev; if (!b) throw new Error('まだモデルがありません'); var u = await new Promise(function (ok) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.readAsDataURL(b); });
    var o = { name: mdl.name, cur: 1, fmt: 'jpg', w: ln2 ? (/^前後/.test(what) ? 1280 : 1200) : rw ? 1200 : fc || pq ? 880 : vw ? W0 : 960, h: ln2 ? (/^前後/.test(what) ? 1120 : 1000) : rw ? (rw.bad ? 900 : 600) : fc || pq ? 880 : vw ? Math.round(W0 * .64) : 788, cx: 0, cy: 0 }; return { list: [o], one: o, image: u.split(',')[1] };
  }
  async function aiCostume(p) {
    if (/^3Dモデル$/i.test(p.sprite || '') && !findByKey(':' + p.sprite)) return aiModelView(p.name);
    var vm = vmRef(), tg = findByKey(/^(stage|ステージ)$/i.test(p.sprite || '') ? '*' : ':' + p.sprite); if (!tg) throw new Error('スプライト「' + p.sprite + '」がありません');
    var l = costumesOf(tg), r1 = function (n) { return Math.round(n * 100) / 100; }, inf = function (c, i) { var k = c.bitmapResolution || 1, z = c.size || [0, 0]; return { name: c.name, cur: i === tg.currentCostume ? 1 : 0, fmt: c.dataFormat, w: r1(z[0] / k), h: r1(z[1] / k), cx: r1(c.rotationCenterX / k), cy: r1(c.rotationCenterY / k) }; };
    var list = l.map(inf), i = p.name == null ? -1 : l.findIndex(function (c) { return c.name === p.name; }); if (p.name != null && i < 0) throw new Error('コスチューム「' + p.name + '」がありません（' + l.map(function (c) { return c.name; }).join(', ') + '）');
    if (i < 0 && l.length > 1) return { list: list }; if (i < 0) i = 0;
    var c = l[i], out = { list: list, one: list[i] }, u8 = c.asset && c.asset.data; if (!u8) throw new Error('この絵の中身を読めませんでした');
    if (c.dataFormat === 'svg') { var t = new TextDecoder().decode(u8).replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').trim().replace(/(href=")data:[^"]{200,}"/g, '$1（埋め込みの画像。長いので省略）"'); out.svgLen = t.length; out.svg = t.slice(0, 20000); }
    var bl = URL.createObjectURL(new Blob([u8], { type: c.dataFormat === 'svg' ? 'image/svg+xml' : 'image/' + (c.dataFormat === 'jpg' ? 'jpeg' : c.dataFormat) }));
    try {
      var im = new Image(); im.src = bl; await im.decode(); var w = im.naturalWidth || list[i].w || 100, h = im.naturalHeight || list[i].h || 100, k = Math.min(768 / Math.max(w, h), Math.max(1, 256 / Math.max(w, h))), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
      var x = cv.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = k < 1 || c.dataFormat === 'svg'; x.drawImage(im, 0, 0, cv.width, cv.height);
      var d = x.getImageData(0, 0, cv.width, cv.height).data, n = {}, all = 0, op = 0; for (var q = 0; q < d.length; q += 4) { all++; if (d[q + 3] < 128) continue; op++; var key = [d[q] >> 4, d[q + 1] >> 4, d[q + 2] >> 4].join(), z = n[key] || (n[key] = [0, 0, 0, 0]); z[0]++; z[1] += d[q]; z[2] += d[q + 1]; z[3] += d[q + 2]; }
      out.clear = Math.round((1 - op / all) * 100); out.colors = Object.keys(n).map(function (k2) { return n[k2]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 8).filter(function (a) { return a[0] > op * .005; }).map(function (a) { var g = a.slice(1).map(function (v) { return Math.round(v / a[0]); }); return ['#' + g.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''), Math.round(a[0] / op * 100)]; });
      x.globalCompositeOperation = 'destination-over'; for (var yy = 0; yy < cv.height; yy += 12) for (var xx = 0; xx < cv.width; xx += 12) { x.fillStyle = (xx / 12 + yy / 12) % 2 ? '#e4e8e6' : '#f7f9f8'; x.fillRect(xx, yy, 12, 12); }
      out.image = cv.toDataURL('image/jpeg', .92).split(',')[1];
    } catch (e) { out.shotErr = 1; } finally { URL.revokeObjectURL(bl); }
    return out;
  }
  // 速さを比べるとき、同じ機械どうしかを見分ける印
  function devId() { try { var k = localStorage.getItem('twc_dev_id'); if (!k) { k = Math.random().toString(36).slice(2, 10); localStorage.setItem('twc_dev_id', k); } return k; } catch (_) { return CID; } }
  function aiSvg(s) {
      var d = new DOMParser().parseFromString(String(s), 'image/svg+xml'), e = d.documentElement;
      if (!e || e.nodeName !== 'svg' || d.getElementsByTagName('parsererror').length) throw new Error('SVGの書き方が正しくありません');
      Array.from(d.querySelectorAll('*')).forEach(function (n) { if (/^(script|foreignObject|iframe|style)$/i.test(n.nodeName)) throw new Error('SVGに <' + n.nodeName + '> は使えません'); Array.from(n.attributes).forEach(function (t) { if (/^on/i.test(t.name) || (/href$/i.test(t.name) && !/^(#|data:image\/(png|jpeg);)/.test(t.value)) || /url\(\s*['"]?(?!#)/i.test(t.value)) throw new Error('SVGに ' + t.name + ' は使えません'); }); });
      var vb = (e.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), w = parseFloat(e.getAttribute('width')) || vb[2] || 100, h = parseFloat(e.getAttribute('height')) || vb[3] || 100;
      e.setAttribute('width', w); e.setAttribute('height', h);
      return { as: makeAsset(false, 'svg', new TextEncoder().encode(new XMLSerializer().serializeToString(e))), w: w, h: h };
  }
  async function aiAsset(p) {
    var vm = vmRef(), rt = vm.runtime, stage = /^(stage|ステージ)$/i.test(p.sprite || ''), tg = p.sprite ? findByKey(stage ? '*' : ':' + p.sprite) : null, prev = vm.editingTarget, a = p.action, msg = '';
    var need = function () { if (!tg) throw new Error('スプライト「' + p.sprite + '」がありません'); return tg; };
    var idx = function (l, n) { var i = l.findIndex(function (c) { return c.name === n; }); if (i < 0) throw new Error('「' + n + '」がありません（' + l.map(function (c) { return c.name; }).join(', ') + '）'); return i; };
    var svg = aiSvg;
    var cos = function (n) { var s = svg(p.svg); return { name: n, dataFormat: 'svg', asset: s.as, md5: s.as.assetId + '.svg', assetId: s.as.assetId, rotationCenterX: p.center_x != null ? Number(p.center_x) : s.w / 2, rotationCenterY: p.center_y != null ? Number(p.center_y) : s.h / 2, bitmapResolution: 1 }; };
    var ops = aiOps(), inv = null, own1 = await ops.run(p), pre1 = null;
    if (own1) { msg = own1.msg; inv = own1.inv; } else pre1 = await ops.prepare(p);
    if (own1) { /* aiops.js で済んだ */ }
    else if (a === 'model') msg = await aiModel(p);
    else if (a === 'add_sprite') {
      if (!p.name || /^_.*_$/.test(p.name) || findByKey(':' + p.name)) throw new Error(p.name ? '「' + p.name + '」という名前は使えないか、すでにあります' : 'name が必要です');
      if (!p.svg) p.svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2" viewBox="0 0 2 2"></svg>';
      var c = cos(p.costume || 'コスチューム1');
      await vm.addSprite(JSON.stringify({ name: String(p.name).slice(0, 60), isStage: false, x: 0, y: 0, visible: true, size: 100, rotationStyle: 'all around', direction: 90, draggable: false, currentCostume: 0, blocks: {}, variables: {}, lists: {}, broadcasts: {}, comments: {}, costumes: [{ assetId: c.assetId, name: c.name, md5ext: c.md5, dataFormat: 'svg', rotationCenterX: c.rotationCenterX, rotationCenterY: c.rotationCenterY, bitmapResolution: 1 }], sounds: [], volume: 100, layerOrder: 1 }));
      if (prev && rt.targets.indexOf(prev) >= 0 && vm.editingTarget !== prev) vm.setEditingTarget(prev.id);
      msg = 'スプライト「' + p.name + '」を追加しました';
    } else if (a === 'rename_sprite') { need(); if (stage || !p.name || findByKey(':' + p.name)) throw new Error('その名前には変えられません'); vm.renameSprite(tg.id, String(p.name).slice(0, 60)); msg = '「' + tg.sprite.name + '」に変えました'; }
    else if (a === 'delete_sprite') { need(); if (stage) throw new Error('ステージは削除できません'); vm.deleteSprite(tg.id); msg = '削除しました'; }
    else if (a === 'add_costume' && p.target) {   // 今の絵と入れ替える。名前・順番・表示中かどうかは、そのまま
      need(); var ti = idx(costumesOf(tg), p.target), was = tg.currentCostume, nm2 = p.name || p.target, o3 = cos(nm2), done = async function () { await sleep(50); for (var q = 0; q < 200 && (queue.length || sending); q++) await sleep(50); }; if (p.center_x == null && p.center_y == null) { var oc = costumesOf(tg)[ti], kk = oc.bitmapResolution || 1, oz = oc.size || [0, 0]; if (Math.abs(oz[0] / kk - Number(svg(p.svg).w)) < 1.5 && Math.abs(oz[1] / kk - Number(svg(p.svg).h)) < 1.5) { o3.rotationCenterX = oc.rotationCenterX / kk; o3.rotationCenterY = oc.rotationCenterY / kk; } }
      await vm.addCostume(o3.md5, o3, tg.id); await done(); vm.reorderCostume(tg.id, costumesOf(tg).length - 1, ti); await done(); withEditing(tg, function () { vm.deleteCostume(ti + 1); }); await done();
      if (costumesOf(tg)[ti].name !== nm2) { withEditing(tg, function () { vm.renameCostume(ti, nm2); }); await done(); }
      tg.setCostume(Math.min(was, costumesOf(tg).length - 1)); sendProps(tg); msg = 'コスチューム「' + costumesOf(tg)[ti].name + '」を入れ替えました';
    }
    else if (a === 'add_costume') { need(); var o = cos(p.name || 'コスチューム'); await vm.addCostume(o.md5, o, tg.id); msg = 'コスチューム「' + costumesOf(tg)[costumesOf(tg).length - 1].name + '」を追加しました'; }
    else if (a === 'add_sound') {   // 指示から音を作って入れる。target に今の音の名前を書くと、その音と入れ替える
      need(); var spec = p.sound || (p.props && p.props.sound), old = p.target ? idx(soundsOf(tg), p.target) : -1, nm = String(p.name || p.target || '').slice(0, 60);
      if (!nm) throw new Error('name が必要です'); if (!spec) throw new Error('sound（音の指示）が必要です');
      if (!window.__twSynth) await new Promise(function (ok, ng) { var sc = document.createElement('script'); sc.src = 'w/synth.js?v=1'; sc.onload = ok; sc.onerror = function () { sc.remove(); ng(new Error('音を作る部品を読み込めませんでした')); }; document.head.appendChild(sc); });
      var wv = window.__twSynth(spec), wa = makeAsset(true, 'wav', wv.wav);
      if (old >= 0 && soundsOf(tg)[old].assetId === wa.assetId) throw new Error('今の音と同じです');
      await vm.addSound({ name: nm, dataFormat: 'wav', format: '', asset: wa, md5: wa.assetId + '.wav', assetId: wa.assetId, rate: wv.rate, sampleCount: wv.sampleCount }, tg.id);
      var sent = async function () { await sleep(50); for (var q = 0; q < 200 && (queue.length || sending); q++) await sleep(50); };   // 送る中身は送るときに作られるので、送り終わってから次の操作をする
      if (old >= 0) { await sent(); withEditing(tg, function () { vm.deleteSound(old); }); await sent(); var li = soundsOf(tg).length - 1; if (soundsOf(tg)[li].name !== nm) withEditing(tg, function () { vm.renameSound(li, nm); }); }
      msg = '音「' + soundsOf(tg)[soundsOf(tg).length - 1].name + '」を' + (old >= 0 ? '作り直しました' : '追加しました') + '\n' + wv.about;
    }
    else if (a === 'rename_costume' || a === 'rename_sound') { need(); var sn = a === 'rename_sound', l = sn ? soundsOf(tg) : costumesOf(tg), i = idx(l, p.target); if (!p.name) throw new Error('name が必要です'); withEditing(tg, function () { vm[sn ? 'renameSound' : 'renameCostume'](i, String(p.name)); }); msg = '「' + l[i].name + '」に変えました'; }
    else if (a === 'delete_costume' || a === 'delete_sound') { need(); var s2 = a === 'delete_sound', j = idx(s2 ? soundsOf(tg) : costumesOf(tg), p.target); if (!s2 && costumesOf(tg).length < 2) throw new Error('最後の1つは削除できません'); withEditing(tg, function () { vm[s2 ? 'deleteSound' : 'deleteCostume'](j); }); msg = '削除しました'; }
    else if (a === 'set_sprite') {
      need(); var P2 = propsOf(tg), v = p.props || {}; ['x', 'y', 'size', 'direction', 'volume'].forEach(function (k) { if (v[k] != null && isFinite(v[k])) P2[k] = Number(v[k]); }); if (v.visible != null) P2.visible = !!v.visible; if (v.draggable != null) P2.draggable = !!v.draggable;
      if (/^(all around|left-right|don't rotate)$/.test(v.rotationStyle || '')) P2.rotationStyle = v.rotationStyle; if (v.costume != null) P2.cc = idx(costumesOf(tg), v.costume);
      depth++; try { applyProps(tg, P2); } finally { depth--; } sendProps(tg); await sleep(300); msg = '変えました';
    } else if (a === 'add_extension') {
      var em = vm.extensionManager, x = String(p.name || ''), own = { twcp2p: 'p2p', twcpixel: 'pixel' }[x]; if (own && !em.isExtensionLoaded(x)) x = 'https://0823ils.github.io/boostfrog/ext/' + own + '.js';
      if (x === 'obj' || x === 'OBJ') x = 'twcobj'; if (extOn(x)) msg = 'すでに入っています';
      else if (/^(structs|localStructs)$/.test(x)) { window.__twStructExt.added[x] = true; window.__twxRefreshToolbox && window.__twxRefreshToolbox(x); extSig = ''; setTimeout(sendExt, 0); msg = '追加しました。ブロック一覧に出ます'; }
      else if ((window.__twExtIds || []).indexOf(x) >= 0) { if (x === 'localVars') window.__twHideLv = false; await em.loadExtensionURL(window.__twExtUrlOf(x)); setTimeout(sendExt, 0); await sleep(600); msg = '追加しました'; }
      else if (/^(pen|music|text2speech|translate|videoSensing|makeymakey|microbit|ev3|boost|wedo2|gdxfor|tw)$/.test(x) || /^https:\/\/(extensions\.turbowarp\.org\/[A-Za-z0-9_\-\/.]+|0823ils\.github\.io\/boostfrog\/ext\/[a-z0-9]+)\.js$/.test(x)) { await em.loadExtensionURL(x); setTimeout(sendExt, 0); await sleep(600); msg = '追加しました'; }
      else throw new Error('「' + x + '」は追加できません。action: "list_extensions" で、追加できる拡張機能の一覧（IDとURL）が見られます');
    } else if (a === 'list_extensions') { return { ok: 1, msg: await extFind(p.name) };
    } else throw new Error('その操作はありません: ' + a);
    try { vm.emitTargetsUpdate(false); uiRefresh(); } catch (_) {}
    for (var w = 0; w < 100 && (queue.length || sending); w++) await sleep(100);
    if (pre1) inv = pre1(); ops.note(p, inv, msg);
    return { ok: 1, msg: msg, inv: inv && inv.length ? inv : undefined };
  }
  var aiOpsO = null;
  function aiOps() {
    return aiOpsO || (aiOpsO = window.__twAiOps({ vm: vmRef(), ROOM: ROOM, CID: CID, sleep: sleep, byKey: findByKey, originals: originals, sprites: sprites, costumesOf: costumesOf, soundsOf: soundsOf, withEditing: withEditing, makeAsset: makeAsset, putAsset: putAsset, getAsset: getAsset, sendAsset: sendAsset, info: info, costumeObj: costumeObj, exportSpriteBytes: exportSpriteBytes, propsOf: propsOf, sendProps: sendProps, aiFind: aiFind, jpost: jpost, url: url,
      idle: async function () { await sleep(50); for (var q = 0; q < 300 && (queue.length || sending); q++) await sleep(50); },
      setProps: function (tg, p) { depth++; try { applyProps(tg, p); } finally { depth--; } sendProps(tg); },
      sendVm: function (e) { reserve(function () { return e; }); }, refresh: uiRefresh, applyMon: function (e) { applyMon(e); monBase = null; }, sendMonFull: function (m, on) { sendMon(m, on); },
      mdOpen: async function (nm) { var c = await mdOpen(); mdName(nm); return c; },
      mdKeep: function () { return mdOpen().then(mdKeep); }, mdLoad: mdLoad, mdShown: function () { return mdl && mdl.name || ''; },
      svgCostume: function (t, p) { var s = aiSvg(t); return { name: '', dataFormat: 'svg', asset: s.as, md5: s.as.assetId + '.svg', assetId: s.as.assetId, rotationCenterX: p.center_x != null ? Number(p.center_x) : s.w / 2, rotationCenterY: p.center_y != null ? Number(p.center_y) : s.h / 2, bitmapResolution: 1 }; } }));
  }

  function becomeReady() {
    ready = true; replaying = true; waiting(false); status('');
    try { window.__twOpenInspector(); } catch (e) { console.warn(e); }
    try { parent.postMessage({ twc: 'co-ready' }, '*'); } catch (_) {}   // ここからは、中の退出ボタンが使える
    startWatch();
    hookVm();
    window.__twLoadGuard = function () {   // 共同編集が始まったあとに、作品を丸ごと入れ替えると、ほかの人とずれてしまうので、止める
      try { alert('共同編集中は、作品を丸ごと入れ替えられません（ほかの人の画面と、ずれてしまうため）。\n別の作品を使うときは、いったん退出して、新しい部屋を作ってください。'); } catch (_) {}
      return true;
    };
    startPresence(); setTimeout(sendExt, 3000); setInterval(sendExt, 5000);
    // 読み込み中に届いた操作を、順番に再生する
    // プロジェクトの読み込みと、ブロックの画面の準備が終わってから再生する（早すぎると、読み込みで上書きされて消える）
    var tries = 0;
    (function go() {
      var vm = vmRef(), tg = window.__twxTarget && window.__twxTarget(), ok = vm && tg && window.__inspWS && !wsBusy(tg);
      if (!ok && ++tries < 300) return setTimeout(go, 100);
      setTimeout(function () {
        try { selfOps = opsDone; selfOk(); } catch (_) {}   // 届いた操作を重ねる前の画面を、もとの状態として覚える
        var b = buffer.slice().sort(function (a, c) { return a.seq - c.seq; }); buffer = [];
        b.forEach(applyRecord);
        (function fin(n) { if ((applyQ.length || draining) && n < 200) return setTimeout(function () { fin(n + 1); }, 100); try { originals().forEach(tidy); } catch (_) {} })(0);
        replaying = false;
        flush();
        if (lateSnap) { var ls = lateSnap; lateSnap = null; ackSnapshot(ls); }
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
    if (e.type === 'create') try {      // 独自の拡張機能のブロックは、相手の画面で動いていないことがある。値のブロックかどうかを、付けて送る
      var xu = vmRef().extensionManager.getExtensionURLs(), xw = e.getEventWorkspace_();
      (j.ids || []).forEach(function (id) { var bk = xw.getBlockById(id); if (bk && xu[bk.type.split('_')[0]]) (j.xs = j.xs || {})[bk.type] = bk.outputConnection ? 'o' : 'c'; });
    } catch (_) {}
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
    if (/^var_/.test(e.type)) setTimeout(function () { try { varBase = varNow(); } catch (_) {} }, 0);   // ブロックの画面からの変更は、下でそのまま送る
    if (!ready || ROLE === 'view' || e.isUi || !WHITELIST[e.type] || e.group === MARK) return;
    var tg = window.__twxTarget && window.__twxTarget();
    if (!tg) return;
    var j; try { j = serialize(e); } catch (_) { return; }
    var ent = { ln: ++ln, t: targetKey(tg), e: j };
    queue.push(ent); ownPending.push(ent);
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
        watching = ws; selfOps = opsDone;
        if (!ws.__twcCo) { ws.__twcCo = true; ws.addChangeListener(onLocalEvent); }
      }
    }, 250);
  }

  // ---------- 相手の操作を再生する ----------
  function onOp(rec) {
    if (!ready || replaying) { buffer.push(rec); return; }
    applyRecord(rec);
  }
  var ownPending = [], lastRealOp = 0;
  var applyQ = [], draining = false, maxAckedLn = 0, echoedLn = 0, lastAct = Date.now();
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  /* 同じ変数・リストを、何人かが同時に変えた時は、サーバーに最後に届いた物にそろえる。自分の分の方があとなら、先に届いていた相手の値では上書きしない */
  var valOwn = {};   // 変数・リストのID → 自分が最後に送った番号と、サーバーでの順番
  function valMine(id, seq) { var o = valOwn[id]; return !!o && (o.seq ? o.seq > seq : o.ln > echoedLn); }
  function applyRecord(rec) {
    if (rec.seq <= appliedSeq) return;
    appliedSeq = rec.seq;
    if (!(rec.e && rec.e.type === 'vm' && (rec.e.k === 'chk' || rec.e.k === 'fix'))) lastRealOp = rec.seq;
    if (rec.t) { var lk = rec.t.s ? '*' : ':' + rec.t.n; (lastTOp[lk] = lastTOp[lk] || {})[rec.cid] = rec.seq; }
    if (rec.cid === CID) { for (var vi in valOwn) if (valOwn[vi].ln === rec.ln) valOwn[vi].seq = rec.seq; if (rec.ln > echoedLn) echoedLn = rec.ln; ownPending = ownPending.filter(function (o) { return o.ln > echoedLn; }); return; }   // 自分の操作は、すでに画面に出ている
    if (rec.cid === donor && rec.ln <= donorOwn) return;           // もらったプロジェクトに、すでに入っている
    if (!(rec.e && rec.e.type === 'vm' && rec.e.k === 'chk')) opsDone++;
    applyQ.push(rec);
    drain();
  }
  // ブロックの画面が（スプライトの切り替えなどで）作り直されている最中は、終わるまで待つ。順番は崩さない
  function wsBusy(tg) {
    var vm = vmRef(), ws = window.__inspWS;
    if (window.__twEditorLoading && window.__twEditorLoading(tg)) return true;
    if (!ws || !window.__twxTarget || window.__twxTarget() !== tg) return false;
    return !(ws.listeners_ && vm && ws.listeners_.indexOf(vm.blockListener) >= 0);
  }
  // 届いたブロックの拡張機能が、この画面に入っていなければ、先に入れる(入れずに置くと、真っ赤な、形のないブロックになる)
  async function needExt(e) {
    if (!e || e.type !== 'create' || typeof e.xml !== 'string') return;
    var em = vmRef().extensionManager, m, rx = /type="(pen|music|text2speech|translate|videoSensing|makeymakey)_/g, seen = {};
    while ((m = rx.exec(e.xml))) if (!seen[m[1]]) { seen[m[1]] = 1; if (!em.isExtensionLoaded(m[1])) await applyExt({ id: m[1] }, vmRef()); }
  }
  // スプライトごと届いたときや、中身をそろえたあとも、足りない拡張機能がないか見る
  async function scanExt(e) {
    if (e && !/^spr/.test(e.k || '')) return;
    var em = vmRef().extensionManager, need = {};
    originals().forEach(function (t) { var B = t.blocks._blocks; for (var i in B) { var m = /^(pen|music|text2speech|translate|videoSensing|makeymakey)_/.exec(B[i].opcode); if (m && !em.isExtensionLoaded(m[1])) need[m[1]] = 1; } });
    for (var x in need) await applyExt({ id: x }, vmRef());
    if (Object.keys(need).length) uiRefresh();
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
          if (rec.e.k === 'fix') { try { await applyFix(rec); } catch (e) { console.warn('[collab] 中身をそろえられませんでした', e); } await scanExt(); continue; }
          if (rec.e.k === 'list_gz' && valMine(rec.e.id, rec.seq)) continue;
          if (rec.e.k === 'var_val' && (rec.e.items || []).some(function (x) { return valMine(x.id, rec.seq); })) rec.e = Object.assign({}, rec.e, { items: rec.e.items.filter(function (x) { return !valMine(x.id, rec.seq); }) });
          try { await applyVm(rec.e); varBase = varNow(); if (rec.e.k !== 'ext_add') await scanExt(rec.e); } catch (e) { console.warn('[collab] 操作を再生できませんでした', e, rec); }
          continue;
        }
        var tg = findTarget(rec.t);
        if (tg && wsBusy(tg)) { await sleep(120); continue; }
        applyQ.shift();
        try { await needExt(rec.e); } catch (e) { console.warn('[collab] 拡張機能', e); }
        if (window.__twcDebug) console.log('[collab] op', JSON.stringify(rec));
        lastAct = Date.now();
        try { applyOp(rec); } catch (e) { console.warn('[collab] 操作を再生できませんでした', e, rec); }
        if (rec.e && /^var_/.test(rec.e.type)) varBase = varNow();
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
        step(function () { ws.getVariableMap().getVariableUsesById(lose).forEach(function (b) { b.inputList.forEach(function (i) { i.fieldRow.forEach(function (f) { if (f.getValue && f.getValue() === lose && (f.name === 'VARIABLE' || f.name === 'LIST')) f.setValue(keep); }); }); }); });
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
      if (j.type === 'create' && typeof j.xml === 'string' && /<field name="(VARIABLE|LIST2?)"/.test(j.xml)) {
        var d = new DOMParser().parseFromString('<x>' + j.xml + '</x>', 'text/xml'), ch = false;
        Array.prototype.forEach.call(d.getElementsByTagName('field'), function (f) {
          var n = f.getAttribute('name'); if (n !== 'VARIABLE' && n !== 'LIST' && n !== 'LIST2') return;
          var id = f.getAttribute('id'), nid = resolveVar(tg, ws, id, f.textContent, f.getAttribute('variabletype') || (/^LIST/.test(n) ? 'list' : ''));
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
        var vb = tg.blocks.getBlock(id); var o = vb && vb.comment && tg.comments[vb.comment]; if (!vb || (o && o.blockId === id)) return;
        tg.createComment('twc_' + id, id, c.textContent || '', null, null, 200, 60, false); done = true;
      });
      if (done) tg.blocks.resetCache();
    } catch (_) {}
  }
  // 拡張機能のブロックの形が、この画面にまだ登録されていないと、入力欄のないブロックになってしまう。先に登録する
  function ensureDefs(j) {
    if (j.type !== 'create' || typeof j.xml !== 'string') return;
    var B = window.Blockly, re = / type="([^"]+)"/g, m, miss = false;
    while ((m = re.exec(j.xml))) if (!B.Blocks[m[1]] || (/^[A-Za-z0-9]+_/.test(m[1]) && !B.Blocks[m[1]].init)) { miss = true; break; }
    if (miss) { try { window.__twxDefine && window.__twxDefine(); } catch (_) {} }
    try { window.__twMissBlocks && window.__twMissBlocks(j.xml, j.xs); } catch (er) { console.warn('[collab] 仮のブロック', er); }
  }
  function applyOp(rec) {
    var Blockly = window.Blockly, vm = vmRef();
    if (!Blockly || !vm) return;
    var tg = findTarget(rec.t);
    if (!tg) return;
    var shown = window.__inspWS && window.__twxTarget && window.__twxTarget() === tg;
    var j = rec.e;
    ensureDefs(j);
    if (j.sh) {                                                    // 影ブロックは、親の入力欄から、こちらでのIDを探す
      var pb = tg.blocks._blocks[j.sh.p], inp = pb && pb.inputs && pb.inputs[j.sh.i];
      if (!inp || !inp.shadow) return;
      j = Object.assign({}, j, { blockId: inp.shadow });
    }
    // 「1つだけ表示」などで、画面に出ていないブロックへの操作は、画面を通さず、中身に直接反映する
    var partial = false, touches = false;
    if (shown) {
      var w0 = window.__inspWS, vb0 = tg.blocks._blocks;
      [j.blockId, j.newParentId].forEach(function (id) { if (!id) return; if (w0.getBlockById(id)) touches = true; else if (vb0[id]) partial = true; });
      if (j.commentId && !j.blockId && tg.comments[j.commentId] && !(w0.getCommentById && w0.getCommentById(j.commentId)) && j.type !== 'comment_create') partial = true;
    }
    if (shown && !partial) {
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
    withEditing(tg, function () { tg.blocks.blocklyListen(ev2); });
    if (j.type === 'delete' && Array.isArray(j.ids)) Object.keys(tg.comments).forEach(function (id) { var bi = tg.comments[id].blockId; if (bi && j.ids.indexOf(bi) >= 0 && !tg.blocks._blocks[bi]) delete tg.comments[id]; });   // 消えたブロックに付いていたコメントも消す
    syncCreateComments(tg, j);
    syncDeleteComments(tg, j, null);
    if (partial && touches) uiRefresh();          // 画面に出ているブロックも関わっていたら、作り直す
  }

  var hugeAt = 0;
  function hugeNote(ok) {
    if (hugeAt && Date.now() - hugeAt < 600000) return; hugeAt = Date.now();
    var en = window.__twcLang && window.__twcLang() !== 'ja', o = document.getElementById('bfToast'); if (o) o.remove();
    var n = document.createElement('div'); n.id = 'bfToast'; n.style.width = 'max-content'; n.style.maxWidth = '90vw';
    if (ok) { var N = window.__twObjNames || [], w = ok.filter(function (x) { return N.indexOf(x) < 0; }).map(function (x) { return '「' + x + '」'; }).join(''); n.textContent = en ? 'This project is very large, so lists that the program makes again (lists made by the OBJ block' + (w ? ', ' + w : '') + ') are saved empty in the room. Press the flag after reopening to make them again.' : '作品がとても大きいので、旗を押すと作り直されるリスト（OBJのブロックが作るリスト' + (w ? 'と' + w : '') + '）は、部屋には空で保存しました。開き直した時は、旗を押してください。'; }
    else n.textContent = en ? 'The lists are too large to save to the room. Changes will be kept only on this screen until the lists get smaller.' : 'リストが大きすぎるため、部屋に自動保存できません。リストを小さくするまで、変更はこの画面にしか残りません。';
    document.body.appendChild(n); setTimeout(function () { n.remove(); }, 15000);
  }
  // ---------- 新しい人に、いまのプロジェクトを渡す ----------
  async function donate(d) {
    if (!ready) return;
    var vm = vmRef(); if (!vm) return;
    var huge = !!(window.__twIsHuge && window.__twIsHuge()), PK = PACKOK && window.__twRoomPack.use(vm, huge) ? window.__twRoomPack : null;
    if (huge && !PK) { hugeNote(); return; }   // 作ろうとするだけで、タブが落ちる
    for (var w = 0; w < 60 && (queue.some(function (q) { return q.pending; }) || applyQ.length || draining); w++) await sleep(100);   // 追加中のスプライトなどが終わるまで待つ
    try { originals().forEach(tidy); } catch (_) {}
    var seq = appliedSeq, own = ln, origToJSON = vm.toJSON;
    var build = function () {
      // ブロックのIDを、そのまま残して保存する（ふつうの保存は、IDを短く付け替えてしまい、相手の操作が合わなくなる）
      vm.toJSON = function (t, A) { return origToJSON.call(this, t, Object.assign({}, A, { allowOptimization: false })); };
      vm.__twNoConvert = true;   // Scratch用の変換をせず、元の拡張機能ブロックのまま相手に渡す
      window.__twKeepPrims = true;   // 変数・リストの丸いブロックや入力欄も、省略形にせず、IDを残す。省略すると人ごとに別のIDになり、その後の操作が届かなくなる
      try { return vm._saveProjectZip(); } finally { vm.toJSON = origToJSON; vm.__twNoConvert = false; window.__twKeepPrims = false; }
    }, bin = function (z) { return z.generateAsync({ type: 'arraybuffer', mimeType: 'application/x.scratch.sb3' }); };
    var post = function (data) { return fetch(url('snapshot', 'room=' + ROOM + '&cid=' + CID + '&req=' + d.req + '&seq=' + seq + '&own=' + own), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: data }); };
    if (PK) {   // 大きいリストだけを、中身を変えずに小さく詰めて渡す。うまくいかなければ、下の今まで通りの形で渡す
      try { var small = await PK.make(build, bin, huge); if (small.length > 6e7) throw new Error('詰めても大きすぎます'); var pr = await post(small); if (pr.ok || pr.status === 410) { if (huge && pr.ok && PK.left.length) hugeNote(PK.left.slice()); return; } if (pr.status === 422) PACKOK = false; throw new Error('HTTP ' + pr.status); }
      catch (e) { console.warn('[collab] 今まで通りの形で渡します:', e && e.message || e); if (huge) { hugeNote(); return; } seq = appliedSeq; own = ln; }
    }
    try { await post(await bin(build())); } catch (e) { console.warn('[collab] プロジェクトを渡せませんでした', e); }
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
    window.__twKeepPrims = true;
    try { p = vm.exportSprite(tg.id, 'arraybuffer'); } finally { vm.toJSON = o; window.__twKeepPrims = false; }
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
  // 2人が同時に、同じ場所を触ると、届く順番の違いで、中身がずれることがある。
  // 操作が落ち着いたら、スプライトごとの「指紋」を全員に送って比べ、ずれていたスプライトだけ、中身をそろえる（ページは読み込み直さない）
  function fnv(lines) {
    lines.sort(); var h = 2166136261;
    for (var i = 0; i < lines.length; i++) { var L = lines[i] + '\n'; for (var j = 0; j < L.length; j++) { h ^= L.charCodeAt(j); h = Math.imul(h, 16777619); } }
    return (h >>> 0).toString(36);
  }
  var tKey = function (t) { return t.isStage ? '*' : ':' + (t.sprite && t.sprite.name); };
  function originals() { return vmRef().runtime.targets.filter(function (t) { return t.isOriginal; }); }
  // 同時編集で、同じ穴に2人がはめた時などに、どこからもつながっていない(見えない・消せない)ブロックが、中身に残る。外に出して、見えるようにする
  function tidy(t) {
    var bl = t.blocks._blocks, sc = t.blocks._scripts, vis = {}, ch = false;
    var walk = function (id, parent) {
      var stack = [[id, parent]];
      while (stack.length) {
        var q = stack.pop(), b = bl[q[0]]; if (!b || vis[q[0]]) continue; vis[q[0]] = 1;
        if ((b.parent || null) !== q[1]) { b.parent = q[1]; ch = true; }
        for (var k in b.inputs) {
          var i = b.inputs[k];
          if (i.shadow && !bl[i.shadow]) { i.shadow = null; ch = true; }
          if (i.block && (!bl[i.block] || vis[i.block])) { i.block = null; ch = true; }
          if (!i.block && i.shadow) { i.block = i.shadow; ch = true; }
          if (i.block) stack.push([i.block, b.id]);
          if (i.shadow && i.shadow !== i.block) vis[i.shadow] = 1;
        }
        if (b.next) { if (!bl[b.next] || vis[b.next]) { b.next = null; ch = true; } else stack.push([b.next, b.id]); }
      }
    };
    // 先に、ほかのブロックから正しく参照されているものは、いちばん上の一覧から外す
    var refd = {}; Object.keys(bl).forEach(function (id) { var b = bl[id]; for (var k in b.inputs) if (b.inputs[k].block) refd[b.inputs[k].block] = id; if (b.next) refd[b.next] = id; });
    for (var n = sc.length - 1; n >= 0; n--) { var b0 = bl[sc[n]]; if (!b0 || b0.shadow || sc.indexOf(sc[n]) !== n || (refd[sc[n]] && b0.parent === refd[sc[n]])) { if (b0) b0.topLevel = false; sc.splice(n, 1); ch = true; } }
    sc.slice().forEach(function (id) { walk(id, null); });
    Object.keys(bl).sort().forEach(function (id) {
      var b = bl[id]; if (!b || vis[id]) return;
      if (b.shadow) { delete bl[id]; ch = true; return; }
      var root = b, g = 0; while (root.parent && bl[root.parent] && !vis[root.parent] && refd[root.id] === root.parent && g++ < 1000) root = bl[root.parent];
      if (vis[root.id]) return;
      root.parent = null; root.topLevel = true; if (root.x == null) root.x = 60; if (root.y == null) root.y = 60; sc.push(root.id); ch = true; walk(root.id, null);
    });
    Object.keys(t.comments || {}).forEach(function (id) { var c = t.comments[id]; if (c.blockId && !bl[c.blockId]) { delete t.comments[id]; ch = true; } else if (c.blockId && bl[c.blockId].comment !== id) { if (bl[c.blockId].comment && t.comments[bl[c.blockId].comment]) delete t.comments[id]; else bl[c.blockId].comment = id; ch = true; } });
    Object.keys(bl).forEach(function (id) { var b = bl[id]; if (b.comment && !(t.comments && t.comments[b.comment])) { delete b.comment; ch = true; } });
    if (ch) t.blocks.resetCache();
    return ch;
  }
  function targetHash(t) {             // [中身の指紋, 位置だけの指紋, ブロックとコメントの数]
    var bl = t.blocks._blocks, st = vmRef().runtime.getTargetForStage(), L = [], P = [], n = 0, vis = {};
    var vn = function (f, k) { if (f && f.id && (k === 'VARIABLE' || k === 'LIST' || k === 'LIST2' || k === 'VAR' || k === 'BROADCAST_OPTION')) { var v = t.variables[f.id] || st.variables[f.id]; return v ? v.name : '?' + f.value; } return f ? String(f.value) : ''; };
    var node = function (id, d) {
      var b = bl[id]; if (!b) return '!'; if (vis[id]) return '@'; vis[id] = 1; if (!b.shadow) n++;
      var o = b.opcode + (b.shadow ? '~' : '');
      Object.keys(b.fields || {}).sort().forEach(function (k) { o += ';' + k + '=' + vn(b.fields[k], k); });
      Object.keys(b.inputs || {}).sort().forEach(function (k) { var i = b.inputs[k]; if (!i.block) { return; } o += '(' + k + ':' + node(i.block, d + 1) + ')'; });
      if (b.mutation && b.mutation.proccode) o += '#' + b.mutation.proccode + '|' + (b.mutation.argumentnames || '') + '|' + b.mutation.warp;
      var c = b.comment && t.comments[b.comment]; if (c) o += '"' + c.text + '"';
      return o;
    };
    t.blocks._scripts.forEach(function (id) {
      var b = bl[id]; if (!b || b.shadow) return;
      var s = '', cur = id, g = 0; while (cur && bl[cur] && g++ < 100000) { s += node(cur, 0) + '>'; cur = bl[cur].next; }
      L.push('B' + s); P.push(id + ' ' + Math.round((b.x || 0) / 10) + ',' + Math.round((b.y || 0) / 10));
    });
    Object.keys(bl).forEach(function (id) { if (!vis[id] && !bl[id].shadow) L.push('O' + bl[id].opcode); });
    Object.keys(t.comments || {}).forEach(function (id) { var c = t.comments[id]; n++; if (!c.blockId) { L.push('C' + c.text + '|' + !!c.minimized); P.push(id + ' ' + Math.round((c.x || 0) / 10) + ',' + Math.round((c.y || 0) / 10) + ',' + Math.round((c.width || 0) / 10) + ',' + Math.round((c.height || 0) / 10)); } });
    Object.keys(t.variables).forEach(function (id) { var v = t.variables[id]; if (v.type !== 'broadcast_msg') L.push('V' + (v.type || '') + ':' + v.name); });
    return [fnv(L), fnv(P), n];
  }
  function allHash() {
    var o = {}; originals().forEach(function (t) { o[tKey(t)] = targetHash(t); });
    return { t: o, s: fnv(originals().map(function (t) { return tKey(t) + '|' + t.sprite.costumes.map(function (c) { return c.name + ':' + c.assetId; }).join(',') + '|' + t.sprite.sounds.map(function (c) { return c.name + ':' + c.assetId; }).join(','); })) };
  }
  var lastSentHash = '', suspects = {}, forceChk = 0, chkTimer = 0, lastTOp = {}, fixAt = {}, assetSuspect = 0;
  function quiet() {
    return ready && !loading && !replaying && !queue.length && !sending && !applyQ.length && !draining && echoedLn >= maxAckedLn && Date.now() - lastAct > 1200;
  }
  /* 画面(ブロックの見た目)と、中身(実行されるデータ)の違いを全部挙げる。比べられないときは null。
     作り直した直後の画面にもある違いは、作り直しても消えない(もとの作品がそうなっている)ので、覚えておいて数えない */
  var selfBad = 0, selfKnown = {}, selfNew = '', selfView = '', selfOps = 0, opsDone = 0;
  function selfDiff() {
    var ws = window.__inspWS, tg = window.__twxTarget && window.__twxTarget(); if (!ws || !tg || wsBusy(tg)) return null;
    var sel = document.querySelector('#inspectorBackdrop .tw-script-select'); if (sel && sel.value !== 'all') return null;
    var bl = tg.blocks._blocks, all = ws.__bfNow ? ws.__bfNow() : ws.getAllBlocks(false), on = {}, out = [], lz = ws.__bfLazy;
    all.forEach(function (b) {
      var v = bl[b.id]; on[b.id] = 1;
      if (!v || v.opcode !== (window.__twRec ? window.__twRec.back(b.type) : b.type)) { if (!b.isShadow() || v) out.push('種類 ' + b.type + ' ' + b.id); return; }
      for (var ik in v.inputs) if (v.inputs[ik].block && bl[v.inputs[ik].block]) { var wi = b.getInput(ik); if (wi && wi.connection && !wi.connection.targetBlock()) out.push('入力 ' + b.type + '.' + ik + ' ' + b.id); }
      if (!b.isShadow()) { var wc = !!b.comment, cc = v.comment && tg.comments[v.comment]; if (wc !== !!cc || (cc && b.getCommentText && b.getCommentText() !== cc.text)) out.push('コメント ' + b.type + ' ' + b.id); }
      var pw = b.getParent(); if ((pw ? pw.id : null) !== (v.parent || null)) out.push('親 ' + b.type + ' ' + b.id);
      for (var k in v.fields) { var f = b.getField(k); if (f && String(f.getValue()) !== String(v.fields[k].id || v.fields[k].value) && String(f.getValue()) !== String(v.fields[k].value)) out.push('項目 ' + b.type + '.' + k + ' ' + b.id); }
    });
    // どのスクリプトにもつながっていないブロックは、画面に出ないのが正しいので数えない
    var seen = {}, todo = tg.blocks._scripts.filter(function (id) { return !lz || !lz.list.has(id); });   // まだ画面に作っていない物は、違いに数えない
    while (todo.length) { var id = todo.pop(), n = bl[id]; if (!n || seen[id]) continue; seen[id] = 1; if (!n.shadow && !on[id]) out.push('画面にない ' + n.opcode + ' ' + id); if (n.next) todo.push(n.next); for (var q in n.inputs) if (n.inputs[q].block) todo.push(n.inputs[q].block); }
    var tc = {}; ws.getTopComments().forEach(function (c) { if (!c.blockId) tc[c.id] = c.getText(); });
    Object.keys(tg.comments).forEach(function (id) { var c = tg.comments[id]; if (!c.blockId) { if (tc[id] !== c.text) out.push('メモ ' + id); delete tc[id]; } });
    Object.keys(tc).forEach(function (id) { out.push('メモ ' + id); });
    return out;
  }
  function selfBase(d) { selfKnown = {}; (d || []).forEach(function (x) { selfKnown[x] = 1; }); selfOps = opsDone; }
  function selfOk() {
    var d = selfDiff(); if (!d) return true;
    var ws = window.__inspWS, view = window.__twxTarget().id; ws.__twcView = ws.__twcView || String(Math.random());
    view += '|' + ws.__twcView;
    // 画面が新しくなってから、まだ誰の操作も届いていない → いまの違いは、もとからのもの
    if (view !== selfView) { selfView = view; selfBase(opsDone === selfOps ? d : []); }
    d = d.filter(function (x) { return !selfKnown[x]; });
    selfNew = d.slice(0, 3).join(' / ');
    return !d.length;
  }
  // エディタ（ブロックの画面）が開いているか。閉じて実行画面を見ている間は、確認の処理を減らして、作品の速さを優先する
  function edOpen() { var b = document.getElementById('inspectorBackdrop'); return !!b && !b.classList.contains('hidden'); }
  var chkAt = 0;
  function chkTick() {
    if (!edOpen() && Date.now() - chkAt < 10000) return;
    chkAt = Date.now();
    if (quiet() && !busyHands()) {
      var good = true; try { good = selfOk(); } catch (_) {}
      if (good) selfBad = 0; else if (++selfBad >= 2) {
        selfBad = 0; console.warn('[collab] 画面と中身の違い:', selfNew); if (window.__twcDebug) console.log('[collab] 画面を作り直します');
        // 作り直しても残る違いは、もう数えない(同じ理由で何度も作り直さない)
        uiRefresh(); selfBase(selfDiff() || []); selfView = ''; selfOps = opsDone; return;
      }
    }
    if (!quiet() || ROLE === 'view' || peers.length < 2) return;
    try { originals().forEach(tidy); } catch (e) { console.warn('[collab] tidy', e); }
    var h, sig; try { h = allHash(); sig = JSON.stringify(h); } catch (_) { return; }
    if (sig === lastSentHash && !forceChk) return;
    if (forceChk > 0) forceChk--;
    lastSentHash = sig;
    var base = appliedSeq;
    reserve(function () { return { type: 'vm', k: 'chk', base: base, h: h }; });
  }
  function onChk(rec) {
    if (rec.cid === CID) return;
    var e = rec.e;
    if (!ready || loading || !e.h || !e.h.t || queue.length || sending || echoedLn < maxAckedLn || lastRealOp > e.base) return;   // 比べられる状態ではない
    try { originals().forEach(tidy); } catch (_) {}
    var mine = allHash(), bad = [];
    if (JSON.stringify(mine) === JSON.stringify(e.h)) { suspects = {}; assetSuspect = 0; lastSentHash = JSON.stringify(mine); agreed(); return; }
    Object.keys(mine.t).forEach(function (k) { var a = mine.t[k], b = e.h.t[k]; if (b && (a[0] !== b[0] || a[1] !== b[1])) bad.push([k, a, b]); });
    if (window.__twcDebug) console.log('[collab] ずれを検出', rec.cid, JSON.stringify(bad));
    var lose = false;
    bad.forEach(function (x) {
      // 中身の多い方（同じなら、IDの小さい人）に合わせる。片方にしか届いていない操作を、消してしまわないため
      var win = x[1][2] !== x[2][2] ? x[1][2] > x[2][2] : CID < rec.cid;
      if (win && ROLE !== 'view') sendFix(x[0]); else lose = true;
    });
    if (mine.s !== e.h.s || Object.keys(mine.t).length !== Object.keys(e.h.t).length) { assetSuspect++; if (assetSuspect === 3) console.warn('[collab] コスチューム・音・スプライトの一覧が、ほかの人と違います', mine.s, e.h.s, Object.keys(mine.t).join(), Object.keys(e.h.t).join());
      if (assetSuspect >= 3 && CID > rec.cid && healReload('コスチューム・音・スプライトの一覧の違い')) return;
      if (assetSuspect < 6) { forceChk = Math.max(forceChk, 1); lastSentHash = ''; } }
    else if (lose && loseN(bad)) { forceChk = Math.max(forceChk, 1); }       // 相手にも、自分の指紋を見てもらう
  }
  async function zip1(str) { var s = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  async function unzip1(u8) { var s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip')); return new Response(s).text(); }
  function dumpTarget(t) {
    return JSON.stringify({ b: t.blocks._blocks, s: t.blocks._scripts,
      c: Object.keys(t.comments).map(function (id) { var c = t.comments[id]; return [id, c.blockId || null, c.text, c.x, c.y, c.width, c.height, !!c.minimized]; }),
      v: Object.keys(t.variables).map(function (id) { var v = t.variables[id]; return [id, v.name, v.type || '', !!v.isCloud, v.type === 'broadcast_msg' || v.__pk || Array.isArray(v.value) && v.value.length > 20000 || JSON.stringify(v.value || '').length > 20000 ? null : v.value]; }) });
  }
  // 全員の中身が同じだと確かめられた時に、その状態を保存しておく。同時に編集した記録を、あとから再生し直すと、わずかに違う結果になることがあるため
  var agreeSeq = 0, agreeAt = 0;
  function agreed() {
    if (ROLE === 'view' || lastRealOp <= agreeSeq || Date.now() - agreeAt < 8000) return;
    if (peers.some(function (p) { return p.cid < CID; })) return;      // 1人だけが頼む
    agreeSeq = lastRealOp; agreeAt = Date.now(); jpost('save', { room: ROOM, cid: CID }).catch(function () {});
  }
  var fixN = {}, loseC = { op: -1, n: 0 };
  function loseN() { if (loseC.op !== lastRealOp) loseC = { op: lastRealOp, n: 0 }; return ++loseC.n <= 6; }
  function sendFix(key) {
    var fx = fixN[key]; if (!fx || fx.op !== lastRealOp) fx = fixN[key] = { op: lastRealOp, n: 0 };
    if (fx.n >= 3) { if (fx.n++ === 3) console.warn('[collab] そろえても直らないずれ:', key); return; }
    var now = Date.now(); if (now - (fixAt[key] || 0) < 2500) return; fixAt[key] = now; fx.n++;
    var t = originals().filter(function (x) { return tKey(x) === key; })[0]; if (!t) return;
    var base = appliedSeq, str = dumpTarget(t), tk = targetKey(t);
    reserve(async function () {
      var k = 'fix-' + rand() + '.gz'; await putAsset(k, await zip1(str));
      return { type: 'vm', k: 'fix', t: tk, key: k, base: base };
    });
  }
  async function applyFix(rec) {
    var e = rec.e, tg = findTarget(e.t); if (!tg || e.drop) return;
    var last = lastTOp[tKey(tg)]; 
    // 作ってから届くまでの間に、ほかの人がそのスプライトを触っていたら、使わない（全員が、同じ記録を見て、同じ判断をする）
    if (last && Object.keys(last).some(function (c) { return c !== rec.cid && last[c] > e.base && last[c] < rec.seq; })) return;
    var d = JSON.parse(await unzip1(await getAsset(e.key)));
    var before = targetHash(tg), shown = window.__inspWS && window.__twxTarget && window.__twxTarget() === tg, vm = vmRef();
    for (var w = 0; shown && w < 150 && busyHands(); w++) await sleep(100);          // ドラッグ中・入力中は、終わるまで待つ
    shown = window.__inspWS && window.__twxTarget && window.__twxTarget() === tg;
    var st = vm.runtime.getTargetForStage(), keep = {};
    d.v.forEach(function (v) {
      keep[v[0]] = 1; var m = tg.variables[v[0]];
      if (!m) { tg.createVariable(v[0], v[1], v[2], v[3]); m = tg.variables[v[0]]; if (m && v[4] !== null) m.value = v[4]; }
      else if (m.name !== v[1]) m.name = v[1];
    });
    Object.keys(tg.variables).forEach(function (id) { if (!keep[id]) delete tg.variables[id]; });
    tg.blocks._blocks = d.b; tg.blocks._scripts = d.s;
    tg.comments = {};
    d.c.forEach(function (c) { tg.createComment(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]); });
    tg.blocks.resetCache();
    var after = targetHash(tg);
    // 自分が送ったけれど、まだ全員に配られていない操作は、そろえた中身の上に、もう一度のせる
    var mine = ownPending.filter(function (o) { return o.ln > echoedLn && o.e && o.e.type !== 'vm' && sameT(o.t, e.t); });
    if (shown && (before[0] !== after[0] || before[1] !== after[1] || mine.length)) { window.__inspWS && (shown = 1); uiRefresh(); for (var q = 0; q < 80; q++) { await sleep(60); if (!wsBusy(tg) && window.__inspWS && window.__twxTarget() === tg) break; } }
    mine.forEach(function (o) { try { applyOp({ t: o.t, e: o.e }); } catch (_) {} });
    lastAct = Date.now();
  }
  function busyHands() {
    try {
      var ws = window.__inspWS; if (ws && ws.isDragging && ws.isDragging()) return true;
      var a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.closest('.blocklyWidgetDiv,.injectionDiv,.blocklyDropDownDiv'));
    } catch (_) { return false; }
  }
  /* 自動の読み込み直しは、10分に1回だけ。直らないずれのために、何度も読み込み直しが続かないようにする。しなかったら false */
  function healReload(why) {
    var key = 'twc_heal_' + ROOM, now = Date.now(), last = 0;
    try { last = Number(sessionStorage.getItem(key)) || 0; if (now - last < 600000) { console.warn('[collab] 読み込み直しはしません:', why); return false; } sessionStorage.setItem(key, String(now)); if (sessionStorage.getItem(key) !== String(now)) return false; } catch (_) { return false; }
    console.warn('[collab] 読み込み直します:', why);
    status('正しい中身をもらい直しています…');
    leave();
    setTimeout(function () { location.reload(); }, 400);
    return true;
  }
  /* バックアップに戻された: 今の画面の中身は古いので、必ず読み込み直す */
  function backReload() {
    try { var k = 'twc_back_' + ROOM, last = Number(sessionStorage.getItem(k)) || 0; if (Date.now() - last < 4000) return false; sessionStorage.setItem(k, String(Date.now())); } catch (_) { return false; }
    ready = false; queue = []; status('作品がバックアップに戻されたので、読み込み直します…'); leave(); setTimeout(function () { location.reload(); }, 600); return true;
  }
  function startChk() { if (!chkTimer) chkTimer = setInterval(chkTick, 1000); }

  // ===================== 変数の値の同期 =====================
  // ブロックを「クリックして実行」したときや、モニターのスライダーを動かしたときの、変数・リストの中身の変化を、相手にも伝える
  // （旗で動くゲームのように、ずっと変わり続けるものは、送らない）
  function snapVars(vm) {
    var m = {};
    vm.runtime.targets.forEach(function (t) {
      for (var id in t.variables) {
        var v = t.variables[id]; if (v.__pk) continue; var val = v.value, key = t.id + '|' + id;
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
        var v = t.variables[id]; if (v.__pk) continue; var val = v.value, key = t.id + '|' + id, now;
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
    reserve(function () { return { type: 'vm', k: 'var_val', items: items }; }); items.forEach(function (x) { valOwn[x.id] = { ln: ln, seq: 0 }; });
  }
  /* OBJファイルのような大きいリストの中身は、素材と同じ道で、圧縮して送る */
  /* 巨大なリストは、1本の文字列にすると作れなかったりタブが落ちたりするので、少しずつ文字にする。区切りの改行は JSON では空白なので、前の版でもそのまま読める */
  function listGz(v) {
    var S = 40000, a = v.value, n = Math.ceil(a.length / S), i = 0, E = new TextEncoder(), done = [];
    for (var k = 0; k < n; k++) done.push(E.encode((k ? '\n,' : '[') + JSON.stringify(a.slice(k * S, k * S + S)).slice(1, -1)));   // 送る前に書きかわることがあるので、先に写しを取る
    var st = new ReadableStream({ pull: async function (c) { await sleep(0); if (i < n) { c.enqueue(done[i]); done[i] = null; i++; } else { c.enqueue(E.encode((n ? '' : '[') + ']')); c.close(); } } });
    return new Response(st.pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  async function unGz(u8) {
    var P = window.__twPack; if (u8.length < 1e6 || !P) return JSON.parse(await unzip1(u8));
    var rd = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(), dec = new TextDecoder(), mk = P.maker(), hold = [], cut = false;
    var row = function (t, end) { t = t.slice(1); if (end) t = t.slice(0, t.lastIndexOf(']')); if (t) JSON.parse('[' + t + ']').forEach(mk.push); };
    for (;;) {
      var r = await rd.read(), t = r.done ? dec.decode() : dec.decode(r.value, { stream: true }), e;
      while ((e = t.indexOf('\n')) >= 0) { hold.push(t.slice(0, e)); row(hold.join(''), false); hold = []; cut = true; await sleep(0); t = t.slice(e + 1); }
      hold.push(t); if (r.done) break;
    }
    if (!cut) return JSON.parse(hold.join('')); row(hold.join(''), true); return mk.end();
  }
  window.__twListGz = [listGz, unGz];   // 試験用
  window.__twSendList = function (tg, v) {
    if (!ready || ROLE === 'view' || !tg || !v) return;
    pollDirect();
    var pk = v.__pk, gz = !pk && v.value.length > 100000 ? listGz(v) : null, str = pk || gz ? null : JSON.stringify(v.value), tk = targetKey(tg); if (gz) gz.catch(function () {});
    var mine = valOwn[v.id] = { ln: 0, seq: 0 };
    reserve(async function () { try {
      if (pk) {   // 詰めて持っている巨大なリストは、詰めた形のまま送る
        if (!pk.enc) { var g = window.__twPack.chunks(pk), u = await window.__twSb3Pack.encode(async function () { await sleep(0); return g(); }); pk.enc = u; pk.parts = null; }
        var kp = 'list-' + rand() + '.pk'; await putAsset(kp, pk.enc); return { type: 'vm', k: 'list_gz', z: 'pk', len: pk.n, t: tk, id: v.id, n: v.name, key: kp };
      }
      var k = 'list-' + rand() + '.gz'; await putAsset(k, gz ? await gz : await zip1(str)); return { type: 'vm', k: 'list_gz', t: tk, id: v.id, n: v.name, key: k };
    } catch (e) { if (valOwn[v.id] === mine) delete valOwn[v.id]; throw e; } }); mine.ln = ln;
  };
  function hookRuntimeValues() {
    var vm = vmRef(); if (!vm || !vm.runtime || vm.runtime.__twcVals) return;
    vm.runtime.__twcVals = true;
    var rt = vm.runtime, ot = rt.toggleScript;
    if (typeof ot === 'function') rt.toggleScript = function (id, opts) {
      var before = null;
      if (ready && ROLE !== 'view' && opts && opts.stackClick) { try { before = snapVars(vm); } catch (_) {} }
      var r = ot.apply(this, arguments);
      if (before) {
        var t0 = Date.now(), pb = originals().map(function (t) { return [t, JSON.stringify(propsOf(t))]; }), done = function () { try { sendVarVals(diffVars(vm, before)); pb.forEach(function (x) { if (JSON.stringify(propsOf(x[0])) !== x[1]) sendProps(x[0]); }); } catch (_) {} };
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
        if (it.v && it.v.n >= 0 && (it.v.parts || it.v.enc) && window.__twPack) window.__twPack.put(v, it.v); else v.value = Array.isArray(it.v) ? it.v.length > 100000 ? it.v : it.v.slice() : it.v;
        if (it.ty === 'list') { try { rt.requestUpdateMonitor && rt.emit('MONITORS_UPDATE', rt._monitorState); } catch (_) {} }
      } catch (_) {}
    });
  }

  // ===================== 編集画面から直接変えられるもの（位置・大きさ・表示・変数タブ・モニターのチェック・音の編集） =====================
  var propsOf = function (t) { return { x: Math.round(t.x * 100) / 100, y: Math.round(t.y * 100) / 100, size: Math.round(t.size * 100) / 100, direction: t.direction, visible: t.visible, rotationStyle: t.rotationStyle, draggable: t.draggable, cc: t.currentCostume, volume: t.volume }; };
  var propT = {};
  function sendProps(t) {              // ドラッグなどで続けて呼ばれるので、少し待って、最後の状態だけ送る
    if (!ready || depth > 0 || ROLE === 'view' || !t || !t.isOriginal) return;
    var k = tKey(t); clearTimeout(propT[k]);
    propT[k] = setTimeout(function () { reserve(function () { return { type: 'vm', k: 'props', t: targetKey(t), p: propsOf(t) }; }); }, 200);
  }
  function applyProps(tg, p) {
    if (!tg.isStage) {
      if (p.x !== undefined) tg.setXY(p.x, p.y, true);
      if (p.size !== undefined) tg.setSize(p.size);
      if (p.rotationStyle) tg.setRotationStyle(p.rotationStyle);
      if (p.direction !== undefined) tg.setDirection(p.direction);
      if (p.visible !== undefined) tg.setVisible(p.visible);
      if (p.draggable !== undefined) tg.setDraggable(p.draggable);
    }
    if (p.volume !== undefined) tg.volume = p.volume;
    if (p.cc !== undefined && tg.sprite.costumes[p.cc]) tg.setCostume(p.cc);
    try { tg.runtime.requestRedraw(); } catch (_) {}
  }
  var varBase = null, monBase = null;
  function varNow() { var o = {}; originals().forEach(function (t) { for (var id in t.variables) { var v = t.variables[id]; if (v.type !== 'broadcast_msg') o[id] = [tKey(t), v.name, v.type || '', !!v.isCloud]; } }); return o; }
  function monKey(m) { var g = function (k) { return m.get ? m.get(k) : m[k]; }; return g('opcode') === 'data_variable' || g('opcode') === 'data_listcontents' ? g('id') : g('opcode') + '|' + (g('spriteName') || '') + '|' + JSON.stringify(g('params') || {}); }
  function monNow() { var o = {}, st = vmRef().runtime._monitorState; Array.from(st.values()).forEach(function (m) { if (m.get('visible')) o[monKey(m)] = { id: m.get('id'), op: m.get('opcode'), s: m.get('spriteName') || '', p: m.get('params') || {}, m: m.get('mode') }; }); return o; }
  // 変数タブ・「未使用を削除」などは、ブロックの画面を通らずに中身を直接変えるので、違いを見つけて送る
  function pollDirect() {
    if (!ready || loading || replaying || draining || applyQ.length || ROLE === 'view') return;
    var now = varNow();
    if (varBase) {
      Object.keys(now).forEach(function (id) {
        var a = varBase[id], b = now[id];
        if (!a) sendVar({ type: 'var_create', varId: id, varName: b[1], varType: b[2], isLocal: b[0] !== '*', isCloud: b[3] }, b[0]);
        else if (a[1] !== b[1]) sendVar({ type: 'var_rename', varId: id, oldName: a[1], newName: b[1] }, b[0]);
      });
      Object.keys(varBase).forEach(function (id) { if (!now[id] && findByKey(varBase[id][0])) sendVar({ type: 'var_delete', varId: id, varName: varBase[id][1], varType: varBase[id][2], isLocal: varBase[id][0] !== '*' }, varBase[id][0]); });
    }
    varBase = now;
    if (vmRef().runtime.threads.length) { monBase = null; return; }       // 動いている間の表示の切り替えは、ブロックの仕事なので送らない
    var mn = monNow();
    if (monBase) {
      Object.keys(mn).forEach(function (k) { if (!monBase[k] || monBase[k].m !== mn[k].m) sendMon(mn[k], true); });
      Object.keys(monBase).forEach(function (k) { if (!mn[k]) sendMon(monBase[k], false); });
    }
    monBase = mn;
  }
  function findByKey(k) { return originals().filter(function (t) { return tKey(t) === k; })[0]; }
  function sendVar(e, key) { var t = findByKey(key); if (!t) return; var ent = { ln: ++ln, t: targetKey(t), e: e }; queue.push(ent); ownPending.push(ent); flush(); }
  function sendMon(m, on) { reserve(function () { return { type: 'vm', k: 'mon', mon: m, on: on }; }); }
  function applyMon(e) {
    var rt = vmRef().runtime, m = e.mon, isV = m.op === 'data_variable' || m.op === 'data_listcontents', tg = m.s ? findTarget({ s: 0, n: m.s }) : null, id = m.id;
    if (!isV) { var inf = rt.monitorBlockInfo && rt.monitorBlockInfo[m.op]; if (inf && inf.isSpriteSpecific) { if (!tg) return; var f = {}; Object.keys(m.p).forEach(function (k) { f[k] = { name: k, value: m.p[k] }; }); id = inf.getId ? inf.getId(tg.id, f) : tg.id + '_' + m.op; } }
    var mb = rt.monitorBlocks;
    if (!mb.getBlock(id)) {
      var fields = {};
      if (m.op === 'data_variable') fields.VARIABLE = { name: 'VARIABLE', id: id, value: m.p.VARIABLE, variableType: '' };
      else if (m.op === 'data_listcontents') fields.LIST = { name: 'LIST', id: id, value: m.p.LIST, variableType: 'list' };
      else Object.keys(m.p).forEach(function (k) { fields[k] = { name: k, value: m.p[k] }; });
      mb.createBlock({ id: id, opcode: m.op, inputs: {}, fields: fields, next: null, topLevel: true, parent: null, shadow: false, x: 0, y: 0, isMonitored: false, targetId: tg ? tg.id : null });
    }
    withEditing(tg || vmRef().editingTarget, function () {
      var b = mb.getBlock(id), st = rt._monitorState.get(id), vis = !!(st && st.get('visible'));
      if (vis !== !!e.on) { if (b) b.isMonitored = !!e.on; if (!e.on) rt.requestHideMonitor(id); else if (!rt.requestShowMonitor(id)) { b.isMonitored = false; mb._blocks[id].fields && mb.changeBlock({ id: id, element: 'checkbox', value: true }, rt); } }
      if (e.on && m.m) { try { var cur = rt._monitorState.get(id); if (cur && cur.get('mode') !== m.m) rt.requestUpdateMonitor(new Map([['id', id], ['mode', m.m]])); } catch (_) {} }
      if (m.pos) { var up = [['id', id]]; Object.keys(m.pos).forEach(function (k) { if (m.pos[k] != null && /^(x|y|width|height|sliderMin|sliderMax)$/.test(k)) up.push([k, Number(m.pos[k])]); }); try { rt.requestUpdateMonitor(new Map(up)); var sc = window.__scaf, old = sc && sc._monitors && sc._monitors.get(id); if (old) { old.root.remove(); sc._monitors.delete(id); } rt.emit('MONITORS_UPDATE', rt._monitorState); } catch (er) { console.warn(er); } }
    });
  }

  function hookVm() {
    var vm = vmRef(); if (!vm || hooked) return;
    hooked = true;
    window.__twcProps = sendProps;
    window.__twcValue = function (t, v) { if (ready && depth === 0 && ROLE !== 'view') sendVarVals([{ t: targetKey(t), id: v.id, n: v.name, ty: v.type || '', v: Array.isArray(v.value) ? v.value.slice() : v.value }]); };
    window.__twcSound = function (t, i) { if (!ready || ROLE === 'view') return; var tk = targetKey(t); reserve(async function () { var c = soundsOf(t)[i]; if (!c) return null; await sendAsset(c); return { type: 'vm', k: 'snd_set', t: tk, i: i, c: info(c, true) }; }); };
    ['postSpriteInfo'].forEach(function (n) { var o = vm[n]; if (typeof o !== 'function') return; vm[n] = function () { var r = o.apply(this, arguments); sendProps(vm._dragTarget || vm.editingTarget); return r; }; });
    varBase = null; monBase = null; setInterval(function () { try { pollDirect(); } catch (e) { console.warn('[collab] poll', e); } }, 500);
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
          if (!already && typeof a === 'string' && (a.length < 200000 || builtinIdOf(a))) {
            Promise.resolve(r).then(function () { reserve(function () { var e = { type: 'vm', k: 'ext_add' }; if (n === 'loadExtensionIdSync') e.id = a; else { var bi = builtinIdOf(a); if (bi) { e.bid = bi; e.url = 'data:builtin'; } else { e.url = a; try { var us = vmRef().extensionManager.getExtensionURLs(); for (var x in us) if (us[x] === a) e.xid = x; } catch (_) {} } } return e; }); }, function () {});
          }
          return r;
        };
      });
    })();
    // --- スプライト ---
    // --- ゲームパッドの配置(ステージのコメント。pad.js) ---
    if (window.__twPadApply) { vm.__twPadWrite = window.__twPadApply; wrap('__twPadWrite', function (a) { return function () { return { type: 'vm', k: 'pad', id: String(a[0]), text: String(a[1]) }; }; }); }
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
    // runtime 側の「編集中」も一緒に差し替える(コメントは、こちらを見て追加されるので、忘れると、いま見ている別のスプライトに付いてしまう)
    var vm = vmRef(), rt = vm.runtime, prev = vm.editingTarget, prevR = rt._editingTarget;
    vm.editingTarget = tg; rt._editingTarget = tg;
    try { return fn(); } finally { if (vm.editingTarget === tg) vm.editingTarget = prev; if (rt._editingTarget === tg) rt._editingTarget = prevR; }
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
  /* 組み込みの拡張機能(ローカル変数など)は、送られてきた中身は使わず、同じIDの、今のエディタの版を読み込む(版が違う人どうしでも使える) */
  function builtinIdOf(url) {
    if (!/^data:application\/javascript;base64,/.test(url || '')) return '';
    if (window.__twIsBuiltinExtUrl && window.__twIsBuiltinExtUrl(url)) return (window.__twExtIds || []).filter(function (id) { return window.__twExtUrlOf(id) === url; })[0] || '';
    try {
      var m = /\bid:\s*['"](localVars|localLists|extraMath|compress|twcobj|twcfn)['"]/.exec(decodeURIComponent(escape(atob(url.slice(url.indexOf(',') + 1)))));
      return m ? m[1] : '';
    } catch (_) { return ''; }
  }
  function extIdOf(u) { try { var m = /\bid\s*:\s*['"`]([A-Za-z0-9_-]{1,60})['"`]/.exec(decodeURIComponent(escape(atob(u.slice(u.indexOf(',') + 1))))); return m ? m[1] : ''; } catch (_) { return ''; } }
  async function applyExt(e, vm) {
    var em = vm.extensionManager; if (!em) return;
    var bid = e.url ? (e.bid || builtinIdOf(e.url)) : '';
    depth++;
    try {
      if (e.id) { if (!em.isExtensionLoaded(e.id)) ORIG.em_loadExtensionIdSync.call(em, e.id); }
      else if (e.url && /^https:\/\/extensions\.turbowarp\.org\//.test(e.url)) {
        try { window.__twxPatchSecurity && window.__twxPatchSecurity(); } catch (_) {}
        if (!em.isExtensionURLLoaded(e.url)) await ORIG.em_loadExtensionURL.call(em, e.url);
      } else if (bid && window.__twExtUrlOf) {
        if (!em.isExtensionLoaded(bid)) await ORIG.em_loadExtensionURL.call(em, window.__twExtUrlOf(bid));
      } else if (e.url) {      // 独自の拡張機能: 隔離した状態(worker)で動かす。動かないものだけ、知らせる
        if (!em.isExtensionURLLoaded(e.url)) {
          var xid = /^[\w-]{1,60}$/.test(e.xid || '') ? e.xid : extIdOf(e.url), okx = window.__twLoadExtSafe ? await window.__twLoadExtSafe(e.url, xid) : false;
          if (!okx) { if (xid && window.__twMissingExts) window.__twMissingExts.set(xid, e.url); status('だれかが独自の拡張機能を追加しました。この画面では、動いていません'); }   // 動かなくても、作品を保存するときに、拡張機能の情報を消さない
        }
      }
    } catch (err) { console.warn('[collab] 拡張機能を追加できませんでした', err); }
    finally { depth--; }
    try { window.__twxRefreshToolbox && window.__twxRefreshToolbox(); } catch (_) {}
  }
  function paintInfo(tg) {             // スプライトの位置などの欄を、画面を作り直さずに、数字だけ書き換える
    var ls = document.querySelectorAll('.tw-sprite-info label'); if (ls.length < 6) return;
    [null, tg.x, tg.y, tg.size, tg.direction].forEach(function (v, i) { var inp = ls[i].querySelector('input'); if (i && inp && document.activeElement !== inp) inp.value = i < 3 ? Math.round(v * 100) / 100 : Math.round(v); });
    var cb = ls[5].querySelector('input'); if (cb) cb.checked = !!tg.visible;
  }
  async function applyVm(e) {
    var vm = vmRef(), rt = vm.runtime, prev = vm.editingTarget, tg;
    if (e.k === 'ext_add') return applyExt(e, vm);
    if (e.k === 'var_val') return applyVarVals(e, vm);
    if (e.k === 'list_gz') { try { applyVarVals({ items: [{ t: e.t, id: e.id, n: e.n, ty: 'list', v: e.z === 'pk' ? { n: e.len, enc: (await getAsset(e.key)).slice() } : await unGz(await getAsset(e.key)) }] }, vm); delete assetCache[e.key]; vm.extensionManager.refreshBlocks(); } catch (er) { console.warn('[collab] リストの中身を受け取れませんでした', er); } return; }
    if (e.k === 'cfg') { aiOps(); window.__twCfgApply(e); return; }   // 作品の設定
    if (e.k === 'mon') { applyMon(e); monBase = null; return; }
    if (e.k === 'props') { tg = findTarget(e.t); if (tg) { depth++; try { applyProps(tg, e.p || {}); } finally { depth--; } if (vm.editingTarget === tg) paintInfo(tg); } return; }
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
      case 'pad': if (window.__twPadApply) { window.__twPadApply.call(vm, e.id, e.text); if (window.__twxTarget && window.__twxTarget() === rt.getTargetForStage()) uiRefresh(); } break;
      case 'cos_order': ORIG.reorderCostume.call(vm, tg.id, e.i, e.j); break;
      case 'cos_dup': await withEditingAsync(tg, function () { return ORIG.duplicateCostume.call(vm, e.i); }); break;
      case 'cos_set': {   // 新しいのを足して、元の位置に動かし、古いのを消す
        var ccur = tg.currentCostume, n = costumesOf(tg).length, o1 = await costumeObj(e.c);
        await ORIG.addCostume.call(vm, o1.md5, o1, tg.id);
        ORIG.reorderCostume.call(vm, tg.id, n, e.i);
        withEditing(tg, function () { ORIG.deleteCostume.call(vm, e.i + 1); });
        if (costumesOf(tg)[e.i]) costumesOf(tg)[e.i].name = e.c.name;      // 足した時に付いた番号(走る2 など)を、元の名前に戻す
        if (ccur < costumesOf(tg).length) tg.setCostume(ccur);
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
        if (soundsOf(tg)[e.i]) soundsOf(tg)[e.i].name = e.c.name;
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
  function userOf(cid) { var p = peers.filter(function (x) { return x.cid === cid; })[0]; return p ? p.user || p.name : 'ゲスト'; }
  function nameOf(cid) { var p = peers.filter(function (x) { return x.cid === cid; })[0]; return p ? p.name : 'ゲスト'; }
  function whereName(t) { return t ? (t.s ? 'ステージ' : (t.n || '')) : ''; }
  function whereOf(cid) { var e = pres[cid]; return e ? whereName(e.p && e.p.t) : ''; }
  function myWhere() { return whereName(myP.t); }
  function sameT(a, b) { return !!a && !!b && !!a.s === !!b.s && (a.n || '') === (b.n || ''); }
  // ---------- スプライト一覧に、いま、そのスプライトを開いている人のアイコンを出す ----------
  var tileCss = document.createElement('style');
  tileCss.textContent = '#inspectorTargets .inspector-target-button{position:relative}' +
    '.twc-co-tv{position:absolute;top:-9px;left:6px;display:flex;flex-direction:row;pointer-events:none;z-index:3}' +
    '.twc-co-tv i{display:block;width:20px;height:20px;margin-right:-6px;border-radius:50%;border:2px solid var(--surface);box-sizing:border-box;background-size:cover;background-position:center;color:#fff;font:800 10px/16px system-ui;text-align:center;font-style:normal;box-shadow:0 1px 4px rgba(0,0,0,.3)}';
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
      var old = tile.querySelector(':scope > .twc-co-tv'), sig = who.join(',') + '|' + who.map(function (c2) { return avaId(userOf(c2)); }).join(',');
      if (!who.length) { if (old) old.remove(); return; }
      if (old && old.getAttribute('data-sig') === sig) return;
      if (old) old.remove();
      var wrap = document.createElement('div'); wrap.className = 'twc-co-tv'; wrap.setAttribute('data-sig', sig);
      who.slice(0, 3).forEach(function (cid) {
        var i = document.createElement('i'), nm = nameOf(cid), aid = avaId(userOf(cid));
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
    if (follow === d.cid) goPeer(d.cid, true);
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
  /* 枠がブロックの置き場(一覧とステージの間)からはみ出さないように切る。上が隠れるときは、名前を見える所まで下げる */
  function clipTo(el, tag, x, y, w, h, c) {
    el.style.clipPath = 'inset(' + [Math.max(-20, c.top - y), Math.max(-6, x + w - c.right), Math.max(-20, y + h - c.bottom), Math.max(-6, c.left - x)].map(function (n) { return Math.round(n) + 'px'; }).join(' ') + ')';
    tag.style.top = Math.round(Math.min(Math.max(-18, c.top - y), Math.max(-18, h - 18))) + 'px'; tag.style.left = Math.round(Math.max(-2, c.left - x)) + 'px';
  }
  function areaOf(ws, rc) {
    var l = rc.left; try { var f = ws.getFlyout && ws.getFlyout(), g = f && (!f.isVisible || f.isVisible()) && f.svgGroup_, q = g && g.getBoundingClientRect(); if (q && q.width && q.right < rc.right - 80) l = Math.max(l, q.right); } catch (_) {}
    return { left: l, top: rc.top, right: rc.right, bottom: rc.bottom };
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
        try { var b = ws.getBlockById(p.sel), node = b && (b.getSvgRoot && b.getSvgRoot() || b.svgPath_); if (node) r = node.getBoundingClientRect(); } catch (_) {}   // 下につながっているブロックも、まとめて囲む
      }
      if (r && r.width > 0 && r.right >= rc.left && r.left <= rc.right && r.bottom >= rc.top && r.top <= rc.bottom) {
        el.box.style.display = 'block'; el.box.style.opacity = fade; el.box.style.borderStyle = p.drag ? 'dashed' : 'solid';
        el.box.style.transform = 'translate(' + Math.round(r.left - 2) + 'px,' + Math.round(r.top - 2) + 'px)';
        el.box.style.width = Math.round(r.width + 4) + 'px'; el.box.style.height = Math.round(r.height + 4) + 'px';
        var ar = areaOf(ws, rc); clipTo(el.box, el.tag, r.left - 2, r.top - 2, r.width + 4, r.height + 4, ar);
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
              clipTo(el.ghost, el.gtag, gx, gy, r.width + 4, r.height + 4, ar);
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
    drawT = 1; (function loop() { if (!drawT) return; try { drawPeers(); } catch (_) {} if (edOpen()) drawRaf = requestAnimationFrame(loop); else setTimeout(loop, 400); })();   // エディタを閉じている間は、描くものがないので休む
      // スクロールやズームに、1コマも遅れずに付いていく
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


  // ===================== 飛ぶ・ついて行く =====================
  var follow = '', follow1 = '', f1T = 0, goT = 0, folAt = '';
  function goBlockAt(tg, id, x, y, quiet) {   // スプライトを開いて、ブロック(か場所)を画面のまん中に出す
    if (!tg) return; clearInterval(goT);
    if (!edOpen()) { try { window.__twOpenInspector(); } catch (_) {} }
    var tb = Array.prototype.filter.call(document.querySelectorAll('#inspectorTargets .inspector-target-button'), function (b) { return b.getAttribute('data-tw-id') === tg.id; })[0], sc = document.querySelector('.inspector-tab[data-inspector-tab="scripts"]');
    if (tb && !tb.classList.contains('is-selected')) tb.click(); if (sc && !sc.classList.contains('is-active') && !sc.classList.contains('active') && sc.getAttribute('aria-selected') !== 'true' && !quiet) sc.click();
    if (!id && x == null) return;
    var n = 0, step = function () {
      var w = window.__inspWS, cur = window.__twxTarget && window.__twxTarget(); if (++n > 60) { clearInterval(goT); return; }
      if (!w || window.__twLoadingWS || !cur || cur.id !== tg.id) return;
      var b = id && w.getBlockById(id);
      if (x != null) { clearInterval(goT); var o = w.getMetrics(), s = w.scale; try { w.scrollbar.set(x * s - o.contentLeft - o.viewWidth / 2, y * s - o.contentTop - o.viewHeight / 2); } catch (_) {} if (b && !quiet) flash(b); return; }
      if (!b) { if (n > 25) { clearInterval(goT); if (!quiet) tell('そのブロックは、もうありません'); } return; }
      clearInterval(goT); try { w.centerOnBlock(id); } catch (_) {} flash(b);
    };
    goT = setInterval(step, 100); step();
  }
  function flash(b) { try { var g = b.getSvgRoot(); g.classList.remove('twc-fl'); void g.getBoundingClientRect(); g.classList.add('twc-fl'); setTimeout(function () { g.classList.remove('twc-fl'); }, 1800); } catch (_) {} }
  var tellT = 0;
  function tell(m) { status(m); clearTimeout(tellT); tellT = setTimeout(function () { if (statusMsg === m) status(''); }, 1800); }
  function goPeer(cid, quiet) {
    var e = pres[cid], p = e && e.p, tg = p && p.t && findTarget(p.t); if (!tg) { if (!quiet) tell(nameOf(cid) + ' さんは、まだ何も開いていません'); return false; }
    var x = p.x, y = p.y, k = [JSON.stringify(p.t), x == null ? p.sel : Math.round(x / 80) + ',' + Math.round(y / 80)].join();
    if (quiet && (k === folAt || p.drag)) return true; folAt = k;
    if (quiet && x != null) {   // ついて行く間は、相手が画面の外に出そうなときだけ動かす
      var w = window.__inspWS, cur = window.__twxTarget && window.__twxTarget(), q = w && cur && cur.id === tg.id && fromWs(w, x, y), rc = q && w.getParentSvg().getBoundingClientRect();
      if (q && q.x > rc.left + rc.width * .15 && q.x < rc.right - rc.width * .15 && q.y > rc.top + rc.height * .15 && q.y < rc.bottom - rc.height * .15) return true;
    }
    goBlockAt(tg, x == null ? p.sel : null, x, y, quiet); return true;
  }
  function onAva(cid) {
    clearTimeout(f1T);
    if (follow === cid) { follow = ''; tell('ついて行くのをやめました'); return; }
    if (follow1 === cid) { follow1 = ''; follow = cid; folAt = ''; goPeer(cid, true); tell(nameOf(cid) + ' さんについて行きます。自分で動かすとやめます'); return; }
    follow = ''; if (goPeer(cid)) { follow1 = cid; f1T = setTimeout(function () { follow1 = ''; paint(); }, 6000); } paint();
  }
  ['pointerdown', 'wheel'].forEach(function (n) { document.addEventListener(n, function (e) { if (follow && e.isTrusted && e.target && e.target.closest && e.target.closest('#inspectorBackdrop')) { follow = ''; tell('ついて行くのをやめました'); } }, { capture: true, passive: true }); });

  // ===================== 音を聞く =====================
  var sndCtx = null, sndNow = null;
  var ICO = { play: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>', stop: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>' };
  function sndStop() { if (!sndNow) return; var n = sndNow; sndNow = null; try { n.src.onended = null; n.src.stop(); } catch (_) {} n.set(false); }
  function sndBtn(d) {
    var b = document.createElement('button'), key = d.t + '\n' + d.n, set = function (on) { b.innerHTML = on ? ICO.stop : ICO.play; b.title = on ? '止める' : '音「' + d.n + '」を聞く'; b.setAttribute('aria-label', b.title); };
    b.type = 'button'; b.className = 'snd'; set(!!sndNow && sndNow.key === key); if (sndNow && sndNow.key === key) sndNow.set = set;
    b.addEventListener('click', async function (e) {
      e.stopPropagation(); if (sndNow && sndNow.key === key) { sndStop(); return; } sndStop();
      var tg = findTarget(d.t ? { s: 0, n: d.t } : { s: 1 }), s = tg && soundsOf(tg).filter(function (x) { return x.name === d.n; })[0]; if (!s || !s.asset) { tell('その音は、もうありません'); return; }
      try {
        sndCtx = sndCtx || new (window.AudioContext || window.webkitAudioContext)(); sndCtx.resume(); var u = s.asset.data, buf = await sndCtx.decodeAudioData(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)), src = sndCtx.createBufferSource();
        sndStop(); src.buffer = buf; src.connect(sndCtx.destination); sndNow = { key: key, src: src, set: set }; src.onended = sndStop; src.start(); set(true);
      } catch (_) { tell('この音は、ここでは鳴らせません'); }
    });
    return b;
  }

  // ===================== 変更の一覧・AIの作業・メモ =====================
  var pn = null, memo = { text: '', rev: 0 }, memoT = 0, memoBusy = false;
  var pnCss = document.createElement('style');
  pnCss.textContent = '.twc-fl>.blocklyPath{animation:twcFl .6s 3}@keyframes twcFl{50%{filter:brightness(1.35);stroke:#fff;stroke-width:3px}}' +
    '#twc-co-pn{position:fixed;left:76px;bottom:68px;z-index:2147483001;width:360px;max-width:calc(100vw - 24px);height:min(440px,calc(100vh - 150px));height:min(440px,calc(100dvh - 150px));display:flex;flex-direction:column;box-sizing:border-box;border-radius:14px;background:var(--surface);color:var(--ink);border:1px solid var(--line);box-shadow:0 12px 40px rgba(10,30,20,.28);font:13px/1.55 system-ui,-apple-system,"Hiragino Sans",sans-serif;overflow:hidden}' +
    '#twc-co-pn .hd{display:flex;align-items:center;gap:2px;padding:8px 8px 0 10px;border-bottom:1px solid var(--line);flex:none}#twc-co-pn .hd button{border:0;background:none;color:var(--ink2);font:700 13px system-ui;padding:8px 10px 10px;cursor:pointer;border-bottom:2px solid transparent;border-radius:0!important;margin-bottom:-1px;white-space:nowrap}#twc-co-pn .hd button[aria-selected=true]{color:var(--brand-ink,var(--brand));border-color:var(--brand)}#twc-co-pn .hd .x{margin-left:auto;padding:6px 8px 8px}' +
    '#twc-co-pn .bd{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}#twc-co-pn .no{padding:28px 16px;text-align:center;color:var(--ink2)}' +
    '#twc-co-pn .it{display:flex;gap:10px;align-items:flex-start;padding:10px 14px;border-bottom:1px solid var(--line)}#twc-co-pn .it.go{cursor:pointer}#twc-co-pn .it.go:hover{background:var(--fill,rgba(23,149,90,.08))}#twc-co-pn .it .m{flex:1;min-width:0;overflow-wrap:anywhere}#twc-co-pn .it b{font-weight:700}#twc-co-pn .it small{display:block;font-size:12px;color:var(--ink2)}#twc-co-pn .it time{flex:none;font-size:11px;color:var(--ink2);padding-top:2px;font-variant-numeric:tabular-nums}' +
    '#twc-co-pn .it small.ok{color:var(--brand-ink,var(--brand))}#twc-co-pn .it small.ng{color:#d5473d}#twc-co-pn .rd{opacity:.62}#twc-co-pn .snd{flex:none;padding:0;width:28px;height:28px;border:0;border-radius:50%;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer}' +
    '#twc-co-pn .df{padding:0 14px 12px}#twc-co-pn .df pre{margin:4px 0 0;padding:8px 10px;border-radius:8px;background:var(--fill,rgba(0,0,0,.05));font:11.5px/1.5 ui-monospace,Menlo,monospace;white-space:pre;overflow:auto;max-height:220px}#twc-co-pn .df .a{color:var(--brand-ink,var(--brand))}#twc-co-pn .df .d{color:#d5473d}#twc-co-pn .df button{border:0;background:none;color:var(--brand-ink,var(--brand));font:700 12px system-ui;padding:6px 0;cursor:pointer;text-align:left}' +
    '#twc-co-pn .mm{height:100%;display:flex;flex-direction:column;padding:12px 14px;box-sizing:border-box;gap:8px}#twc-co-pn .mm textarea{flex:1;min-height:0;resize:none;border:1px solid var(--line2,var(--line));border-radius:9px;padding:10px;font:14px/1.6 system-ui,"Hiragino Sans",sans-serif;background:var(--surface);color:var(--ink);outline:none}#twc-co-pn .mm textarea:focus{border-color:var(--brand)}#twc-co-pn .mm p{margin:0;font-size:12px;color:var(--ink2)}#twc-co-pn .mm p button{border:0;background:none;color:var(--brand-ink,var(--brand));font:700 12px system-ui;cursor:pointer;padding:2px 6px}' +
    '#twc-co-pn .tds{height:100%;display:flex;flex-direction:column}#twc-co-pn .ls{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}#twc-co-pn .td{display:flex;align-items:center;gap:8px;padding:7px 8px 7px 14px;border-bottom:1px solid var(--line)}#twc-co-pn .td input[type=checkbox]{flex:none;width:18px;height:18px;margin:0;accent-color:var(--brand);cursor:pointer}#twc-co-pn .td .m{flex:1;min-width:0}' +
    '#twc-co-pn .td .t{display:block;width:100%;height:auto;min-height:0;white-space:normal;line-height:1.45;padding:2px 0;border:0;background:none;color:inherit;font:inherit;font-size:14px;text-align:left;overflow-wrap:anywhere}#twc-co-pn .td button.t{cursor:text}#twc-co-pn .td.dn .t{text-decoration:line-through;color:var(--ink2)}#twc-co-pn .td small{display:block;font-size:11.5px;line-height:1.4;color:var(--ink2)}#twc-co-pn .td small.ok{color:var(--brand-ink,var(--brand));font-weight:700}' +
    '#twc-co-pn .td .ed,#twc-co-pn .ad input{box-sizing:border-box;width:100%;min-width:0;border:1px solid var(--line2,var(--line));border-radius:8px;padding:6px 8px;font:14px system-ui,"Hiragino Sans",sans-serif;background:var(--surface);color:var(--ink);outline:none}#twc-co-pn .td .ed:focus,#twc-co-pn .ad input:focus{border-color:var(--brand)}' +
    '#twc-co-pn .wh{appearance:none;-webkit-appearance:none;flex:none;max-width:92px;height:26px;padding:0 10px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--ink);font:700 11.5px system-ui;text-overflow:ellipsis;cursor:pointer}#twc-co-pn .wh.no1{color:var(--ink2);font-weight:400}#twc-co-pn .dl{flex:none;width:28px;height:28px;padding:0;border:0;background:none;color:var(--ink2);display:flex;align-items:center;justify-content:center;cursor:pointer}#twc-co-pn .dl:hover{color:#d5473d}' +
    '#twc-co-pn .dh{display:flex;justify-content:space-between;padding:4px 8px}#twc-co-pn .dh button{border:0;background:none;color:var(--ink2);font:700 12px system-ui;padding:8px 6px;cursor:pointer}#twc-co-pn .dh button:first-child::before{content:"";display:inline-block;width:6px;height:6px;margin:0 8px 2px 2px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg)}#twc-co-pn .dh button[aria-expanded=true]::before{transform:rotate(45deg)}' +
    '#twc-co-pn .ad{flex:none;display:flex;gap:8px;padding:10px 12px;border-top:1px solid var(--line)}#twc-co-pn .ad button{flex:none;border:0;border-radius:8px;background:var(--brand);color:#fff;font:700 13px system-ui;padding:0 14px;cursor:pointer}@media (max-width:700px){#twc-co-pn .td .ed,#twc-co-pn .ad input{font-size:16px}}' +
    '#twc-co-todo .bdg{display:none;position:absolute;top:-2px;right:-2px;min-width:16px;height:16px;padding:0 4px;box-sizing:border-box;border-radius:8px;background:var(--brand);color:#fff;font:800 10px/16px system-ui;font-style:normal}' +
    '@media (max-width:700px){#twc-co-pn{left:12px;right:12px;width:auto;height:min(400px,55vh)}#twc-co-pn .mm textarea{font-size:16px}}';
  document.head.appendChild(pnCss);
  function pnEl(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function whenT(t) { var d = new Date(t), n = new Date(), s = Date.now() - t; return s < 60000 ? 'いま' : s < 3600000 ? Math.floor(s / 60000) + '分前' : d.toDateString() === n.toDateString() ? hhmm(t) : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hhmm(t); }
  function pnGet(q) { return fetch(url('journal', 'room=' + ROOM + '&cid=' + CID + q), { cache: 'no-store' }).then(function (r) { if (r.status === 404) return r.json().then(function (d) { throw new Error(d.error === 'no_room' ? 'この部屋は、もうありません' : 'サーバーを新しくすると使えます'); }, function () { throw new Error('サーバーを新しくすると使えます'); }); if (!r.ok) throw new Error('読み込めませんでした'); return r.json(); }); }
  function panelClose() { if (!pn) return; if (memoT) memoSave(); clearInterval(pn.timer); pn.el.remove(); pn = null; document.removeEventListener('pointerdown', pnOut, true); }
  function pnOut(e) { if (pn && !pn.el.contains(e.target) && !bar.contains(e.target)) panelClose(); }
  function panelOpen(tab) {
    if (pn && pn.tab === tab) { panelClose(); return; } if (pn) { pnTab(tab); return; }
    var e = pnEl('div'), hd = pnEl('div', 'hd'), bd = pnEl('div', 'bd'); e.id = 'twc-co-pn'; e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', 'ToDoと変更の一覧'); hd.setAttribute('role', 'tablist');
    [['todo', 'ToDo'], ['memo', 'メモ'], ['log', '変更'], ['ai', 'AIの作業']].forEach(function (x) { var b = pnEl('button', '', x[1]); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('data-t', x[0]); b.onclick = function () { pnTab(x[0]); }; hd.appendChild(b); });
    var c = pnEl('button', 'x'); c.type = 'button'; c.title = '閉じる'; c.setAttribute('aria-label', '閉じる'); c.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'; c.onclick = panelClose; hd.appendChild(c);
    e.appendChild(hd); e.appendChild(bd); document.body.appendChild(e);
    pn = { el: e, bd: bd, tab: '', open: 0, sig: '', timer: setInterval(function () { if (pn && (pn.tab === 'log' || pn.tab === 'ai') && !document.hidden) pnList(); }, 3000) };
    e.addEventListener('keydown', function (k) { k.stopPropagation(); if (k.key === 'Escape') panelClose(); }); document.addEventListener('pointerdown', pnOut, true); pnTab(tab);
  }
  function pnTab(t) {
    if (pn.tab === 'memo' && memoT) memoSave(); pn.tab = t; pn.sig = ''; pn.open = 0;
    Array.prototype.forEach.call(pn.el.querySelectorAll('[role=tab]'), function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-t') === t)); });
    pn.bd.replaceChildren(pnEl('div', 'no', '読み込んでいます…')); if (t === 'memo') memoLoad(); else if (t === 'todo') todoLoad(); else pnList();
  }
  function pnFail(e) { if (pn && !pn.sig) pn.bd.replaceChildren(pnEl('div', 'no', e instanceof TypeError ? 'サーバーにつながりません' : e.message)); }
  function pnList() {
    var t = pn.tab, me = pn;
    pnGet('&part=' + t).then(function (d) {
      if (pn !== me || pn.tab !== t) return; var s = JSON.stringify(d.items.slice(0, 20)) + Math.floor(Date.now() / 60000); if (s === pn.sig || pn.open) return; pn.sig = s;
      var top = pn.bd.scrollTop, box = document.createDocumentFragment();
      if (!d.items.length) box.appendChild(pnEl('div', 'no', t === 'ai' ? 'AIの作業は、まだありません' : '変更は、まだありません'));
      d.items.forEach(function (x) { box.appendChild(t === 'ai' ? aiRow(x) : logRow(x)); }); pn.bd.replaceChildren(box); pn.bd.scrollTop = top;
    }).catch(pnFail);
  }
  function tgOf(n) { return n === 'Stage' || n === 'ステージ' ? findTarget({ s: 1 }) : n ? findTarget({ s: 0, n: n }) : null; }
  function rootOf(tg, id) { var b = tg && tg.blocks.getBlock(id), n = 0; while (b && b.parent && n++ < 99999) b = tg.blocks.getBlock(b.parent); return b; }
  function headOf(tg, b) {
    var o = b.opcode; if (o === 'procedures_definition') { var c = tg.blocks.getBlock(b.inputs.custom_block && b.inputs.custom_block.block); return '定義「' + String(c && c.mutation && c.mutation.proccode || '').replace(/\s*%[snb]/g, '').trim() + '」'; }
    var f = b.fields || {}; return o === 'event_whenflagclicked' ? '旗のスクリプト' : o === 'event_whenbroadcastreceived' && f.BROADCAST_OPTION ? '「' + f.BROADCAST_OPTION.value + '」を受け取ったとき' : o === 'event_whenkeypressed' && f.KEY_OPTION ? f.KEY_OPTION.value + ' キーのスクリプト' : o === 'event_whenthisspriteclicked' ? '押されたとき' : o === 'control_start_as_clone' ? 'クローンされたとき' : 'ばらのブロック';
  }
  function row(main, sub, at, go) {
    var r = pnEl('div', 'it' + (go ? ' go' : '')), m = pnEl('div', 'm'), b = pnEl('b', '', main); m.appendChild(b); if (sub) m.appendChild(typeof sub === 'string' ? pnEl('small', '', sub) : sub); r.appendChild(m); var tm = pnEl('time', '', whenT(at)); tm.title = new Date(at).toLocaleString(); r.appendChild(tm);
    if (go) { r.tabIndex = 0; r.setAttribute('role', 'button'); r.addEventListener('click', go); r.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target === r) go(e); }); } return r;
  }
  function jump(tg, id) { if (innerWidth <= 700) panelClose(); goBlockAt(tg, id); }
  function logRow(x) {
    var tg = tgOf(x.sprite), names = [], first = '';
    (x.b || []).slice().reverse().forEach(function (id) { var h = rootOf(tg, id); if (!h || h.opcode === 'procedures_prototype') return; if (!first) first = id; var n = headOf(tg, h); if (names.indexOf(n) < 0) names.push(n); });
    if (x.ai) { var m = / #(\S+?)（/.exec(x.text || ''); if (m) first = m[1]; }
    var what = x.ai ? String(x.text || '').split('\n').map(function (l) { return l.replace(/ #\S+?（/, '（').trim(); }).join('\n') : (names.length ? names.slice(0, 4).join('、') + (names.length > 4 ? ' など' : '') + '\n' : '') + Object.keys(x.k || {}).map(function (k) { return k + x.k[k]; }).join('、');
    var sub = pnEl('small', '', what.slice(0, 300)); sub.style.whiteSpace = 'pre-line';
    return row((x.ai ? 'AI' : x.who) + '　' + (x.sprite === 'Stage' ? 'ステージ' : x.sprite || ''), sub, x.end || x.at, tg ? function () { jump(tg, first && tg.blocks.getBlock(first) ? first : null); } : null);
  }
  var PAST = [['書き換えています', '書き換えました'], ['作っています', '作りました'], ['書いています', '書きました'], ['直しています', '直しました'], ['読んでいます', '読みました'], ['探しています', '探しました'], ['動かしています', '動かしました'], ['消しています', '消しました'], ['入れています', '入れました'], ['見ています', '見ました'], ['調べています', '調べました'], ['変えています', '変えました'], ['戻しています', '戻しました'], ['しています', 'しました']];
  function aiRow(x) {
    var w = x.what; if (x.ok || x.kind === 'run') PAST.some(function (p) { if (w.indexOf(p[0]) < 0) return false; w = w.replace(p[0], p[1]); return true; });
    var res = pnEl('small', x.kind === 'read' ? '' : x.ok ? 'ok' : 'ng', (x.sprite ? x.sprite + '　' : '') + (x.err || x.done || '')), tg = tgOf(x.sp), r;
    var open = x.no ? function () {
      if (r._df) { r._df.remove(); r._df = null; pn.open--; return; } var df = r._df = pnEl('div', 'df', '読み込んでいます…'); pn.open++; r.after(df);
      pnGet('&no=' + x.no).then(function (d) {
        df.textContent = ''; if (d.gone) { df.textContent = 'この編集は元に戻したか、古いので、中身は残っていません'; return; }
        d.xs.forEach(function (c) {
          var b = pnEl('button', '', c.kind + '　' + c.name + (c.kind === '削除' ? '' : '　→ 見に行く')), pre = pnEl('pre'); b.type = 'button'; if (c.kind !== '削除') b.onclick = function () { jump(tgOf(d.sprite), c.root); }; else b.style.cursor = 'default';
          c.text.split('\n').forEach(function (l) { pre.appendChild(pnEl('span', /^\s*\+/.test(l) ? 'a' : /^\s*-/.test(l) ? 'd' : '', l + '\n')); }); df.appendChild(b); df.appendChild(pre);
        });
      }).catch(function (e) { df.textContent = e.message; });
    } : tg && x.kind === 'edit' && !x.snd ? function () { jump(tg); } : null;
    r = row(w + (x.n > 1 ? '（' + x.n + '回）' : ''), res.textContent ? res : null, x.at, open); if (x.kind === 'read') r.classList.add('rd'); if (x.snd) r.insertBefore(sndBtn(x.snd), r.lastChild); return r;
  }
  // --- ToDo ---
  var todo = [], todoSeq = 0;
  function todoBadge(n) { var i = document.querySelector('#twc-co-todo .bdg'); if (!i) return; i.style.display = n ? 'block' : 'none'; i.textContent = n > 99 ? '99+' : String(n || ''); }
  function todoGet() {
    return fetch(url('todo', 'room=' + ROOM + '&cid=' + CID), { cache: 'no-store' }).then(function (r) { if (r.status === 404) throw new Error('サーバーを新しくすると使えます'); if (!r.ok) throw new Error('読み込めませんでした'); return r.json(); });
  }
  function todoLoad() { var me = pn, n = ++todoSeq; todoGet().then(function (d) { if (n === todoSeq) todoSet(d.items, me); }).catch(function (e) { if (pn === me && pn && pn.tab === 'todo') pnFail(e); }); }
  function todoSet(l, me) { todo = l; todoBadge(l.filter(function (x) { return x.st !== 2; }).length); if (pn && (!me || pn === me) && pn.tab === 'todo') todoPaint(); }
  function todoPost(o, back) {
    var n = ++todoSeq; o.room = ROOM; o.cid = CID;
    return jpost('todo', o).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(/^[\x00-\x7f]*$/.test(d.error || '') ? '保存できませんでした' : d.error); if (n === todoSeq) todoSet(d.items); }); })
      .catch(function (e) { tell(e instanceof TypeError ? 'サーバーにつながりません' : e.message); if (back) back(); todoLoad(); });
  }
  function todoWho(x) {   // 担当を選ぶ。部屋にいる人と、AI
    var s = pnEl('select', 'wh' + (x.who ? '' : ' no1')), l = ['', 'AI']; peers.forEach(function (p) { var u = p.user || p.name; if (u && l.indexOf(u) < 0) l.push(u); }); if (x.who && l.indexOf(x.who) < 0) l.push(x.who);
    l.forEach(function (u) { var o = pnEl('option', '', u || '担当'); o.value = u; s.appendChild(o); }); s.value = x.who || ''; s.disabled = ROLE === 'view'; s.setAttribute('aria-label', '担当'); s.onchange = function () { todoPost({ act: 'set', id: x.id, who: s.value }); }; return s;
  }
  function todoRow(x) {
    var ro = ROLE === 'view', r = pnEl('div', 'td' + (x.st === 2 ? ' dn' : '')), c = pnEl('input'), m = pnEl('div', 'm'), t = pnEl(ro ? 'span' : 'button', 't', x.t);
    r.setAttribute('data-id', x.id); c.type = 'checkbox'; c.checked = x.st === 2; c.disabled = ro; c.setAttribute('aria-label', x.t); c.onchange = function () { todoPost({ act: 'set', id: x.id, st: c.checked ? 2 : 0 }); }; r.appendChild(c); m.appendChild(t);
    var note = x.st === 1 ? (x.sby || '') + ' が作業中' : x.st === 2 && x.sby ? x.sby + ' が完了' : x.ai ? 'AI が追加' : ''; if (note) m.appendChild(pnEl('small', x.st === 1 ? 'ok' : '', note)); r.appendChild(m);
    if (!ro) {
      t.type = 'button'; t.title = '書き換える'; t.onclick = function () {
        var i = pnEl('input', 'ed'), end = 0; i.maxLength = 300; i.value = x.t; i.setAttribute('aria-label', 'ToDoの内容'); t.replaceWith(i); i.focus();
        var fin = function (ok) { if (end) return; end = 1; var v = i.value.trim(); if (ok && v && v !== x.t) { t.textContent = v; i.replaceWith(t); todoPost({ act: 'set', id: x.id, t: v }); } else { i.replaceWith(t); todoPaint(); } };
        i.onblur = function () { fin(1); }; i.addEventListener('keydown', function (k) { if (k.isComposing || k.keyCode === 229) return; if (k.key === 'Enter') fin(1); else if (k.key === 'Escape') { k.stopPropagation(); fin(0); } });
      };
    }
    if (x.st !== 2) r.appendChild(todoWho(x));
    if (!ro) { var d = pnEl('button', 'dl'); d.type = 'button'; d.title = '消す'; d.setAttribute('aria-label', '「' + x.t + '」を消す'); d.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'; d.onclick = function () { if (x.st === 2 || confirm('「' + x.t.slice(0, 40) + '」を消しますか？')) todoPost({ act: 'del', id: x.id }); }; r.appendChild(d); }
    return r;
  }
  function todoPaint() {
    var bx = pn.bd.querySelector('.tds'), ls;
    if (!bx) {
      bx = pnEl('div', 'tds'); ls = pnEl('div', 'ls'); bx.appendChild(ls); pn.sig = 'todo'; pn.done = 0;
      if (ROLE !== 'view') {
        var f = pnEl('form', 'ad'), i = pnEl('input'), b = pnEl('button', '', '追加'); i.maxLength = 300; i.placeholder = 'やることを書く'; i.enterKeyHint = 'done'; i.setAttribute('aria-label', 'やること'); b.type = 'submit'; f.appendChild(i); f.appendChild(b); bx.appendChild(f);
        f.onsubmit = function (e) { e.preventDefault(); var v = i.value.trim(); if (!v) return; i.value = ''; pn.end = 1; todoPost({ act: 'add', t: v }, function () { if (!i.value) i.value = v; }); };
      }
      pn.bd.replaceChildren(bx); if (ROLE !== 'view' && innerWidth > 700) bx.querySelector('.ad input').focus();
    }
    ls = bx.firstChild; var a = document.activeElement; if (a && ls.contains(a) && (a.className === 'ed' || a.tagName === 'SELECT')) { a.addEventListener('blur', function () { setTimeout(function () { if (pn && pn.tab === 'todo') todoPaint(); }, 0); }, { once: true }); return; }   // 書いている・選んでいる途中は、終わってから
    var top = ls.scrollTop, box = document.createDocumentFragment(), on = todo.filter(function (x) { return x.st !== 2; }), dn = todo.filter(function (x) { return x.st === 2; }).sort(function (p, q) { return q.sat - p.sat; });
    if (!on.length) box.appendChild(pnEl('div', 'no', dn.length ? '残っているToDoはありません' : 'ToDoはありません')); on.forEach(function (x) { box.appendChild(todoRow(x)); });
    if (dn.length) {
      var h = pnEl('div', 'dh'), o = pnEl('button', '', '完了 ' + dn.length); o.type = 'button'; o.setAttribute('aria-expanded', String(!!pn.done)); o.onclick = function () { pn.done = !pn.done; todoPaint(); }; h.appendChild(o);
      if (pn.done && ROLE !== 'view') { var z = pnEl('button', 'cz', '完了を全部消す'); z.type = 'button'; z.onclick = function () { if (confirm('完了した' + dn.length + '個を消しますか？')) todoPost({ act: 'clear' }); }; h.appendChild(z); }
      box.appendChild(h); if (pn.done) dn.forEach(function (x) { box.appendChild(todoRow(x)); });
    }
    ls.replaceChildren(box); ls.scrollTop = pn.end ? ls.scrollHeight : top; pn.end = 0;
  }
  // --- メモ ---
  function memoLoad() {
    var me = pn; fetch(url('memo', 'room=' + ROOM + '&cid=' + CID), { cache: 'no-store' }).then(function (r) { if (r.status === 404) throw new Error('サーバーを新しくすると使えます'); if (!r.ok) throw new Error('読み込めませんでした'); return r.json(); }).then(function (d) {
      if (pn !== me || pn.tab !== 'memo') return; var ta = pn.bd.querySelector('textarea');
      if (ta && (memoT || memoBusy || ta.value !== memo.text)) return;   // 書いている途中は、保存のときに確かめる
      memo = d; if (ta) { if (ta.value !== d.text) ta.value = d.text; memoNote(); return; }
      var m = pnEl('div', 'mm'); ta = pnEl('textarea'); ta.maxLength = 4000; ta.value = d.text; ta.readOnly = ROLE === 'view'; ta.placeholder = '決まりや目標を書いておくと、AIが作業の始めに読みます。\n\n例\n・波の速さは変えない\n・目標は60fps\n・「gpu」のコメントは消さない'; ta.setAttribute('aria-label', '部屋のメモ');
      ta.addEventListener('input', function () { clearTimeout(memoT); memoT = setTimeout(memoSave, 800); memoNote('書いています…'); }); m.appendChild(ta); m.appendChild(pnEl('p')); pn.sig = 'memo'; pn.bd.replaceChildren(m); memoNote();
    }).catch(pnFail);
  }
  function memoNote(t, btns) { var p = pn && pn.bd.querySelector('.mm p'); if (!p) return; p.textContent = t || (memo.at ? memo.by + ' さんが保存（' + whenT(memo.at) + '）。部屋の全員が見られます' : '部屋の全員が見られて、書き換えられます'); (btns || []).forEach(function (b) { var x = pnEl('button', '', b[0]); x.type = 'button'; x.onclick = b[1]; p.appendChild(x); }); }
  function memoSave() {
    clearTimeout(memoT); memoT = 0; var ta = pn && pn.bd.querySelector('.mm textarea'); if (!ta || ROLE === 'view') return; if (memoBusy) { memoT = setTimeout(memoSave, 400); return; }
    var text = ta.value; if (text === memo.text) { memoNote(); return; } memoBusy = true;
    jpost('memo', { room: ROOM, cid: CID, text: text, rev: memo.rev }).then(function (r) { return r.json().then(function (d) { return [r.status, d]; }); }).then(function (x) {
      memoBusy = false; if (x[0] === 200) { memo = x[1]; memoNote(); return; }
      if (x[0] === 409) { memoNote(x[1].by + ' さんが先に書き換えました', [['相手のを使う', function () { memo = x[1]; ta.value = memo.text; memoNote(); }], ['自分ので上書き', function () { memo = { text: null, rev: x[1].rev }; memoSave(); }]]); return; }
      memoNote('保存できませんでした', [['もう一度', memoSave]]);
    }).catch(function () { memoBusy = false; memoNote('サーバーにつながりません', [['もう一度', memoSave]]); });
  }

  // ===================== ブロックをチャットに貼る =====================
  // 右クリック（長押し）のメニューに足す。絵にして、外側のページのチャットの添付にする。リンクを押すと、その場所へ飛ぶ
  function hookShare() {
    var B = window.Blockly; if (!B || !B.BlockSvg || !B.ContextMenu || B.__twcShare) return !!(B && B.__twcShare); B.__twcShare = 1;
    var o = B.BlockSvg.prototype.showContextMenu_;
    B.BlockSvg.prototype.showContextMenu_ = function () {
      var b = this, sh = B.ContextMenu.show; if (P.get('nochat') || b.isInFlyout || !ready) return o.apply(this, arguments);
      B.ContextMenu.show = function (e, opts, rtl) { opts.push({ text: 'チャットに貼る', enabled: true, callback: function () { shareBlocks(b); } }); return sh.call(B.ContextMenu, e, opts, rtl); };
      try { return o.apply(this, arguments); } finally { B.ContextMenu.show = sh; }
    };
    return true;
  }
  (function wait() { if (!hookShare()) setTimeout(wait, 1000); })();
  async function blocksPng(b) {
    var src = b.getSvgRoot(), g = src.cloneNode(true), A = [src].concat(Array.prototype.slice.call(src.querySelectorAll('*'))), C = [g].concat(Array.prototype.slice.call(g.querySelectorAll('*'))), jobs = [], seen = {};
    var KEYS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'display', 'visibility'];
    A.forEach(function (n, i) {
      var c = C[i]; if (!c.style) return; var cs = getComputedStyle(n); c.setAttribute('style', KEYS.map(function (k) { return k + ':' + cs.getPropertyValue(k).replace(/"/g, "'"); }).join(';')); c.removeAttribute('id'); c.removeAttribute('filter');
      if (n.nodeName.toLowerCase() === 'image') { var h = n.getAttribute('xlink:href') || n.getAttribute('href') || ''; if (h && !/^data:/.test(h)) jobs.push((seen[h] = seen[h] || fetch(h).then(function (r) { return r.blob(); }).then(function (x) { return new Promise(function (ok) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.readAsDataURL(x); }); })).then(function (d) { c.setAttribute('href', d); c.removeAttributeNS('http://www.w3.org/1999/xlink', 'href'); c.setAttributeNS('http://www.w3.org/1999/xlink', 'href', d); }, function () { c.remove(); })); }
    });
    await Promise.all(jobs); var bb = src.getBBox(), pad = 14, w = bb.width + pad * 2, full = bb.height + pad * 2, k = Math.min(2, 1600 / w), h = Math.min(full, 2600 / k), cut = h < full - 1;
    g.setAttribute('transform', 'translate(' + (pad - bb.x) + ',' + (pad - bb.y) + ')');
    var bg = getComputedStyle(document.querySelector('.blocklyMainBackground') || document.body), dark = document.documentElement.getAttribute('data-theme') === 'dark', s = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + Math.ceil(w * k) + '" height="' + Math.ceil(h * k) + '" viewBox="0 0 ' + w + ' ' + h + '"><rect width="100%" height="100%" fill="' + (dark ? '#18211d' : '#f5f9f7') + '"/>' + new XMLSerializer().serializeToString(g) + '</svg>';
    var im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); await im.decode();
    var c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); var x = c.getContext('2d'); x.drawImage(im, 0, 0);
    if (cut) { var gr = x.createLinearGradient(0, c.height - 120, 0, c.height), q = dark ? '24,33,29' : '245,249,247'; gr.addColorStop(0, 'rgba(' + q + ',0)'); gr.addColorStop(1, 'rgba(' + q + ',1)'); x.fillStyle = gr; x.fillRect(0, c.height - 120, c.width, 120); }
    return new Promise(function (ok, ng) { c.toBlob(function (z) { z ? ok(z) : ng(new Error('絵にできませんでした')); }, 'image/png'); });
  }
  async function shareBlocks(b) {
    var tg = window.__twxTarget && window.__twxTarget(); if (!tg) return; tell('ブロックを絵にしています…');
    try { var png = await blocksPng(b); parent.postMessage({ twc: 'co-blocks', file: new File([png], 'blocks-' + Date.now() + '.png', { type: 'image/png' }), room: ROOM, sprite: tg.isStage ? '' : tg.sprite.name, block: b.id }, '*'); status(''); }
    catch (e) { console.warn(e); tell('絵にできませんでした'); }
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data; if (!d || ev.source !== parent || d.twc !== 'co-go-block') return; var n = 0;
    (function go() { if (!ready) { if (++n < 120) setTimeout(go, 500); return; } var tg = findTarget(d.sprite ? { s: 0, n: String(d.sprite) } : { s: 1 }); if (tg) setTimeout(function () { goBlockAt(tg, String(d.block || '')); }, n ? 1200 : 0); else tell('そのスプライトは、もうありません'); })();
  });

  // ---------- 部屋の設定（作った人と、管理者） ----------
  var checked = false, panel = null;
  var setBtn = document.createElement('button');
  setBtn.id = 'twc-co-set'; setBtn.type = 'button'; setBtn.className = 'gear'; setBtn.title = '部屋の設定'; setBtn.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  setBtn.style.display = 'none';
  (function () { var lk = bar.querySelector('#twc-co-link'); if (lk) bar.insertBefore(setBtn, lk); else bar.appendChild(setBtn); })();
  setBtn.addEventListener('click', function () { openSettings(); });
  window.addEventListener('message', function (e) { if (e.source === parent && e.data && e.data.twc === 'co-settings' && !panel) openSettings(); });

  function precheck() {   // 入る前に、部屋があるか・入れるか・自分が作った人か、を調べる
    return Promise.resolve(OKEY || !SAFE || !window.TwcCoKey ? OKEY : TwcCoKey.resolve(ROOM, USER, API)).then(function (k) { OKEY = k || ''; return roomInfo(); }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 404 && d && d.error === 'no_room') { closedByUs = true; status('この部屋は、見つかりません（削除されたかもしれません）'); return false; }
        if (r.ok) {
          if (d.title) ROOMTITLE = d.title;
          if (d.access) ACCESS = d.access;
          setRight(d);
          if (d.allowed === false) { closedByUs = true; status('この部屋は、入れる人が決まっています。作った人に、「' + USER + '」を許可してもらってください'); return false; }
        }
        return true;
      });
    }, function () { return true; });
  }
  function gone(msg) {   // 部屋が消えた / 外された
    leave(); status(msg); setRight(null); closeSettings();
    setTimeout(function () { try { parent.postMessage({ twc: 'collab-exit' }, '*'); } catch (_) {} }, 6000);
  }
  function closeSettings() { if (panel && panel.parentNode) panel.parentNode.removeChild(panel); panel = null; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  var ST_CSS = '#twc-st{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(10,25,18,.5);font:15px/1.55 system-ui,"Hiragino Sans","Noto Sans JP",sans-serif;color:var(--ink)}' +
    '#twc-st *{box-sizing:border-box}#twc-st [hidden]{display:none!important}#twc-st button,#twc-st input,#twc-st select{font:inherit;color:inherit}#twc-st button{cursor:pointer}#twc-st :focus-visible{outline:2px solid var(--brand);outline-offset:2px}' +
    '#twc-st .w{width:min(100%,500px);max-height:min(760px,100%);display:flex;flex-direction:column;background:var(--surface);border-radius:16px;overflow:hidden;box-shadow:0 16px 50px rgba(0,0,0,.35)}' +
    '#twc-st .hd{flex:none;display:flex;align-items:center;padding:12px 10px 12px 20px;border-bottom:1px solid var(--line)}#twc-st .hd b{flex:1;font-size:17px}#twc-st .x{width:40px;height:40px;border:0;border-radius:10px;background:transparent;display:grid;place-items:center;color:var(--ink2)}#twc-st .x:hover{background:var(--fill)}' +
    '#twc-st .bd{flex:1;min-height:0;overflow:auto;padding:16px 20px 20px}#twc-st section+section{margin-top:22px;padding-top:20px;border-top:1px solid var(--line)}#twc-st h3{margin:0 0 8px;font-size:15px;font-weight:700}#twc-st .hr{display:flex;justify-content:space-between;align-items:baseline}#twc-st .hr a{color:var(--brand-ink);font-size:13px;font-weight:700}#twc-st .n{margin:6px 0 0;font-size:13px;color:var(--mute)}' +
    '#twc-st .i{width:100%;min-width:0;height:44px;padding:0 12px;border:1px solid var(--line2);border-radius:10px;background:var(--surface);font-size:16px}' +
    '#twc-st .op{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--line);border-radius:10px;margin-top:6px;cursor:pointer}#twc-st .op:has(:checked){border-color:var(--brand);background:var(--tint)}#twc-st .op input{flex:none;width:17px;height:17px;margin:3px 0 0;accent-color:var(--brand)}#twc-st .op small{display:block;font-size:13px;color:var(--mute);line-height:1.45}' +
    '#twc-st .ad{display:flex;gap:8px}#twc-st .ad .i{flex:1}#twc-st .b{flex:none;height:44px;padding:0 16px;border:1px solid var(--line2);border-radius:10px;background:var(--surface);font-weight:700;font-size:14px;white-space:nowrap}#twc-st .b:hover{background:var(--fill)}#twc-st .b:disabled{opacity:.55;cursor:default}#twc-st .b.go{background:var(--brand);border-color:var(--brand);color:#fff}#twc-st .b.go:hover{background:var(--brand2)}#twc-st .b.del{border-color:transparent;background:transparent;color:var(--t-b42318)}' +
    '#twc-st ul{list-style:none;margin:8px 0 0;padding:0;border:1px solid var(--line);border-radius:10px;overflow:hidden}#twc-st li{display:flex;align-items:center;gap:8px;min-height:48px;padding:4px 6px 4px 12px}#twc-st li+li{border-top:1px solid var(--line)}#twc-st li b{flex:1;min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#twc-st li em{font-style:normal;font-size:13px;color:var(--mute);padding-right:8px}#twc-st select{-webkit-appearance:none;appearance:none;height:36px;padding:0 32px 0 12px;border:1px solid var(--line2);border-radius:8px;background:var(--surface) url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%237d9087%27 stroke-width=%272.4%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27%3E%3Cpath d=%27M6 9l6 6 6-6%27/%3E%3C/svg%3E") no-repeat right 11px center/14px;font-size:14px}#twc-st select:disabled{opacity:.7}' +
    '#twc-st .kv{margin-top:12px}#twc-st .kv span{display:block;font-size:14px;font-weight:600;margin-bottom:4px}#twc-st .kv .i{font:14px ui-monospace,Menlo,Consolas,monospace;background:var(--surface2)}' +
    '#twc-st .ft{flex:none;padding:10px 20px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line)}#twc-st .ms{min-height:0;font-size:14px;font-weight:600;color:var(--brand-ink);margin-bottom:8px}#twc-st .ms:empty{display:none}#twc-st .ms.bad{color:var(--t-b42318)}#twc-st .rw{display:flex;gap:8px;align-items:center}#twc-st .rw .del{margin-left:auto;padding:0 4px}' +
    '@media (max-width:560px){#twc-st{padding:0;align-items:flex-end}#twc-st .w{width:100%;max-height:94%;border-radius:16px 16px 0 0}#twc-st .bd{padding:14px 16px 18px}#twc-st .hd{padding-left:16px}#twc-st .ft{padding-left:16px;padding-right:16px}}';
  function openSettings() {
    if (!IS_ADMIN) { if (canTake()) takeRoom(); return; }
    if (panel) { closeSettings(); return; }
    if (!document.getElementById('twc-st-css')) { var cs = document.createElement('style'); cs.id = 'twc-st-css'; cs.textContent = ST_CSS; document.head.appendChild(cs); }
    var op = function (v, t, n) { return '<label class="op"><input type="radio" name="twc-st-a" value="' + v + '"><span>' + t + '<small>' + n + '</small></span></label>'; };
    var kv = function (id, t) { return '<div class="kv"><span>' + t + '</span><div class="ad"><input class="i" id="' + id + '" readonly aria-label="' + t + '"><button type="button" class="b" data-copy="' + id + '">コピー</button></div></div>'; };
    panel = document.createElement('div'); panel.id = 'twc-st'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', '部屋の設定');
    panel.innerHTML = '<div class="w"><div class="hd"><b>部屋の設定</b><button type="button" class="x" aria-label="閉じる"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="bd">' +
      '<section><h3><label for="twc-st-t">部屋の名前</label></h3><input class="i" id="twc-st-t" maxlength="40"></section>' +
      '<section><h3>入れる人</h3>' + op('open', 'だれでも編集できる', '一覧に出ます') + op('view', 'だれでも見られる', '一覧に出ます。編集はメンバーだけ') + op('private', 'メンバーだけ入れる', '一覧に出ません') + '</section>' +
      '<section><h3><label for="twc-st-n">メンバー</label></h3><form class="ad"><input class="i" id="twc-st-n" maxlength="20" placeholder="ログイン名" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="b">追加</button></form><ul id="twc-st-m"></ul><p class="n" id="twc-st-h"></p></section>' +
      '<section><div class="hr"><h3>AIとの共同開発</h3><a href="https://0823ils.github.io/boostfrog/ai.html" target="_blank" rel="noopener">つなぎ方</a></div><label class="op"><input type="checkbox" id="twc-st-ai" disabled><span id="twc-st-al">AIがこの部屋を読んで、編集できるようにする</span></label><div id="twc-st-ab" hidden>' +
      kv('twc-st-k', 'AIに送る合言葉') + kv('twc-st-u', 'この部屋専用のコネクタURL') +
      '</div></section>' +
      '</div><div class="ft"><div class="ms" role="status"></div><div class="rw"><button type="button" class="b go">保存</button><button type="button" class="b cl">閉じる</button><button type="button" class="b del" hidden>部屋を削除</button></div></div></div>';
    document.body.appendChild(panel);
    var me = panel, $ = function (q) { return me.querySelector(q); }, tin = $('#twc-st-t'), nin = $('#twc-st-n'), ul = $('#twc-st-m'), msg = $('.ms'), save = $('.go'), del = $('.del'), aiC = $('#twc-st-ai'), members = [], ownerUser = '', canAdmin = false, loaded = false;
    var say = function (t, bad) { msg.textContent = t; msg.className = 'ms' + (bad ? ' bad' : ''); };
    var accNow = function () { var c = $('[name=twc-st-a]:checked'); return c ? c.value : 'open'; };
    var setAcc = function (a) { $('[name=twc-st-a][value=' + (a === 'private' || a === 'view' ? a : 'open') + ']').checked = true; };
    tin.value = ROOMTITLE; setAcc(ACCESS);
    // 1人1行。役割は、管理者・編集できる・見るだけ。管理者を決められるのは、作った人だけ
    var paintM = function () {
      ul.innerHTML = '<li><b>' + esc(ownerUser || (IS_OWNER ? USER : '部屋を作った人')) + '</b><em>作った人（管理者）</em></li>' + members.map(function (m, i) {
        var lock = m.r === 'admin' && !IS_OWNER, o = function (v, t) { return '<option value="' + v + '"' + (m.r === v ? ' selected' : '') + '>' + t + '</option>'; };
        return '<li><b title="' + esc(m.n) + '">' + esc(m.n) + '</b><select data-i="' + i + '" aria-label="' + esc(m.n) + 'の役割"' + (lock ? ' disabled' : '') + '>' + (IS_OWNER && canAdmin || m.r === 'admin' ? o('admin', '管理者') : '') + o('edit', '編集できる') + o('view', '見るだけ') + '</select><button type="button" class="x" data-i="' + i + '" aria-label="' + esc(m.n) + 'を外す"' + (lock ? ' style="visibility:hidden"' : '') + '><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>';
      }).join('');
      var h = $('#twc-st-h'); h.hidden = !loaded || canAdmin; h.textContent = '管理者を決めるには、サーバーの更新が必要です';
    };
    var add = function () {
      var bad = '', list = nin.value.split(/[\s,、]+/).filter(Boolean);
      list.forEach(function (n) { n = n.replace(/^@/, '').toLowerCase(); if (!/^[a-z0-9_-]{3,20}$/.test(n)) { bad = '「' + n + '」は、ログイン名として使えません'; return; } if (n === ownerUser || members.some(function (m) { return m.n === n; })) return; members.push({ n: n, r: 'edit' }); });
      say(bad, true); if (!bad) nin.value = ''; paintM(); return !bad;
    };
    $('form').addEventListener('submit', function (e) { e.preventDefault(); add(); nin.focus(); });
    ul.addEventListener('change', function (e) { if (e.target.dataset.i) { members[e.target.dataset.i].r = e.target.value; say(''); } });
    ul.addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (b) { members.splice(+b.dataset.i, 1); paintM(); } });
    Array.prototype.forEach.call(me.querySelectorAll('[name=twc-st-a]'), function (r) { r.addEventListener('change', paintM); });
    paintM(); save.disabled = true;
    roomInfo().then(function (r) { return r.json(); }).then(function (d) {
      if (panel !== me || !d) return; if (!d.owner && !d.admin) throw 0;
      setRight(d); loaded = true; canAdmin = !!d.can_admin; ownerUser = d.owner_user || ''; if (d.title) tin.value = d.title; if (d.access) setAcc(d.access);
      var put = function (l, r) { (l || []).forEach(function (n) { if (n !== ownerUser && !members.some(function (m) { return m.n === n; })) members.push({ n: n, r: r }); }); };
      members = []; put(d.admins, 'admin'); put(d.allow, 'edit'); put(d.viewers, 'view'); del.hidden = !IS_OWNER; save.disabled = false; paintM();
    }).catch(function () { say('設定を読めませんでした。閉じて、もう一度開いてください', true); });

    // AI（Claudeなどのコネクタ）に、この部屋の作品を読み書きさせる
    var aiSet = function (on) {
      aiC.disabled = true;
      jpost('ai', { room: ROOM, key: OKEY, tok: tok(), on: on }).then(function (r) { if (!r.ok) throw r; return r.json(); }).then(function (d) {
        aiC.disabled = false; aiC.checked = !!d.on; $('#twc-st-k').value = d.roomKey || ''; $('#twc-st-u').value = d.roomKey ? url('mcp/' + d.roomKey) : ''; $('#twc-st-ab').hidden = !d.on;
      }).catch(function () { aiC.checked = false; $('#twc-st-ab').hidden = true; $('#twc-st-al').textContent = 'AI連携を使うには、サーバーの更新が必要です'; });
    };
    aiC.addEventListener('change', function () { aiSet(aiC.checked); });
    aiSet(undefined);
    me.addEventListener('click', function (e) {
      if (e.target === me || e.target.closest('.hd .x,.cl')) { closeSettings(); return; }
      var c = e.target.closest('[data-copy]'); if (!c) return; var i = me.querySelector('#' + c.dataset.copy); i.select();
      (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).catch(function () { document.execCommand('copy'); }); c.textContent = 'コピー済み'; setTimeout(function () { c.textContent = 'コピー'; }, 1500);
    });
    me.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') closeSettings(); });

    var warned = '';
    save.addEventListener('click', function () {
      if (nin.value.trim() && !add()) return;   // 「追加」を押し忘れた名前も入れる
      var by = function (r) { return members.filter(function (m) { return m.r === r; }).map(function (m) { return m.n; }); }, acc = accNow();
      if (acc === 'private') {   // いま入っている人で、外れる人がいるときは、一度、知らせる
        var low = members.map(function (m) { return m.n; }).concat(ownerUser);
        var out = peers.filter(function (p) { return p.cid !== CID && low.indexOf(String(p.user || p.name || '').toLowerCase()) < 0; }).map(function (p) { return p.name; }), sig = out.join('\u0001');
        if (out.length && warned !== sig) { warned = sig; say(out.join('、') + ' さんが、部屋から外れます。よければ、もう一度「保存」を押してください', true); return; }
      }
      save.disabled = true; say('保存しています…');
      var body = { room: ROOM, key: OKEY, tok: tok(), title: tin.value.trim(), access: acc, allow: by('edit'), viewers: by('view') }; if (IS_OWNER && canAdmin) body.admins = by('admin');
      jpost('settings', body).then(function (r) { return r.json().then(function (d) { return { r: r, d: d }; }); }).then(function (x) {
        save.disabled = false;
        if (!x.r.ok) { say(x.d && x.d.error === 'not_owner' ? '設定を変えられるのは、部屋を作った人と管理者だけです' : '保存できませんでした', true); return; }
        ROOMTITLE = x.d.title || ROOMTITLE; ACCESS = x.d.access || ACCESS; paint(); warned = ''; say('保存しました');
      }).catch(function () { save.disabled = false; say('サーバーにつながりません', true); });
    });
    var armed = 0;
    del.addEventListener('click', function () {
      if (!armed) { armed = setTimeout(function () { armed = 0; del.textContent = '部屋を削除'; say(''); }, 5000); del.textContent = '本当に削除'; say('もう一度押すと、部屋と作品が消えます。元に戻せません', true); return; }
      clearTimeout(armed); armed = 0; del.disabled = true; say('削除しています…');
      jpost('delete', { room: ROOM, key: OKEY, tok: tok() }).then(function (r) {
        if (!r.ok) { del.disabled = false; del.textContent = '部屋を削除'; say('削除できませんでした', true); return; }
        try { localStorage.removeItem('twc_co_key_' + ROOM); } catch (_) {}
        gone('部屋を削除しました');
        try { parent.postMessage({ twc: 'collab-exit' }, '*'); } catch (_) {}
      }).catch(function () { del.disabled = false; del.textContent = '部屋を削除'; say('サーバーにつながりません', true); });
    });
  }

  window.__twcCollab = { cid: CID, room: ROOM, state: function () { return { ready: ready, replaying: replaying, appliedSeq: appliedSeq, ln: ln, queued: queue.length, applyQ: applyQ.length + (draining ? 1 : 0), peers: peers.length, donor: donor, pres: pres, me: myP, draw: dbg }; }, locked: function () { return lockedNodes().length; } };
  connect();
})();
