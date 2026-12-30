/* 埋め込み用の BoostFrog(boostfrog/w/embed.html)。チャット・リール・作品ページ・解説の中で、作品を動かすだけの小さな画面。
   embed.html?id=作品番号 か ?project_url=sb3のURL 。&autoplay で、読み込めたらすぐ始める。
   サイトの鍵やデータに触れないよう、隔離した iframe(sandbox に allow-same-origin を付けない)の中で動かす。そのため、保存は、開いている間だけの入れ物にする */
(function () {
  'use strict';
  var P = new URLSearchParams(location.search); window.__twEmbed = 1;
  function box() { var m = {}; return {getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, clear: function () { m = {}; }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; }}; }
  ['localStorage', 'sessionStorage'].forEach(function (k) { Object.defineProperty(window, k, {value: box(), configurable: true}); });
  /* GPUの作品: 隔離した画面では、GPU用に翻訳したプログラムをブラウザが保存しないので、開くたびに作り直しになる(スマホでは長い)。
     そこで、GPUを使い、外から来る拡張機能がない作品だけ、外のページに頼んで、保存が効く画面(own=1)で開き直してもらう。
     作品の中でコードを自由に動かせるのは拡張機能だけなので、own=1 では、内蔵のもの以外を絶対に読み込まない。入っていたら、隔離した画面に戻してもらう */
  var OWN = P.get('own') === '1', NG = function () { throw new DOMException('denied', 'SecurityError'); };
  if (OWN) {   // 保存場所は、隔離しているときと同じく使わせない(エディタの自動保存などに触れないように)
    Object.defineProperty(window, 'indexedDB', {value: {open: NG, deleteDatabase: NG, databases: NG}});
    Object.defineProperty(navigator, 'serviceWorker', {value: undefined});
  }
  window.__twEmbedGuard = function (vm) {
    var em = vm.extensionManager, dz = vm.deserializeProject, lu = em.loadExtensionURL, own = function (u) { return em.isBuiltinExtension(u) || window.__twIsBuiltinExtUrl(u); };
    var leave = function (k) { tell({bfe: k, want: want}); return new Promise(function () {}); };   // このあと、外のページがこの画面を開き直す
    if (OWN) Object.defineProperty(em, 'loadExtensionURL', {value: function (u) { return own(u) ? lu.apply(em, arguments) : leave('box'); }});
    vm.deserializeProject = function (pj) {
      var us = pj && pj.extensionURLs || {}, safe = Object.keys(us).every(function (k) { return own(us[k]); });
      if (OWN && !safe) return leave('box');
      if (P.get('own') === '0' && up && safe && navigator.gpu && (pj && pj.targets || []).some(function (t) { return Object.keys(t.comments || {}).some(function (i) { return /^\s*gpu\s*(\n|$)/i.test(String(t.comments[i].text)); }); })) return leave('own');
      return dz.apply(this, arguments);
    };
  };
  try { navigator.serviceWorker; } catch (_) { Object.defineProperty(navigator, 'serviceWorker', {value: undefined, configurable: true}); }
  localStorage.setItem('tw_kb_on', '0'); localStorage.setItem('tw_kb_view', navigator.maxTouchPoints > 0 ? 'pad' : 'keys');
  if (P.get('theme') === 'dark') localStorage.setItem('twc_theme', 'dark');
  if (P.has('quiet')) window.confirm = function (t) { return !/制限なし/.test(t) && /隔離/.test(t); };   // リールでは聞かない: 隔離して動かせるものだけ動かす

  /* 本体の読み込みは長いので、操作列と画面の枠だけ先に出す。元の画面(ヘッダーなど)は、準備ができるまで見せない */
  var H = document.documentElement, JA = !/^en/i.test(P.get('lang') || 'ja'), IC = {
    run: '<path d="M5.500 3.500v17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 4.500c4.700-2 7.400 2.200 12 0v9.800c-4.600 2.200-7.300-2-12 0z" fill="currentColor"/>',
    pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>', play: '<path d="M7 4.500v15l12-7.500z" fill="currentColor"/>',
    stop: '<path d="M7 3.800h10l4.200 4.200v8l-4.200 4.200H7L2.800 16V8z" fill="currentColor"/>',
    on: '<path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M15 9a4 4 0 0 1 0 6M17.500 6.500a7.500 7.500 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    off: '<path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M16 9.500l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    kb: '<rect x="2.500" y="6" width="19" height="12" rx="2.500" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6.500 10h.01M10 10h.01M14 10h.01M17.500 10h.01M7 14h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    cloud: '<path d="M7 18.500h10.200a4 4 0 0 0 .600-7.950 6 6 0 0 0-11.500 1.100A3.500 3.500 0 0 0 7 18.500z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    full: '<path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'};
  function svg(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg>'; }
  if (P.get('theme') === 'dark') H.classList.add('bfe-dark'); if (P.has('quiet')) H.classList.add('bfe-quiet'); if (P.has('card')) H.classList.add('bfe-card');   // card: チャットなどのカードの中。枠と角の丸みは、外のカードが付ける
  var bar = document.createElement('div'), wait = document.createElement('div'), B = {}; bar.id = 'bfeBar'; wait.id = 'bfeWait'; wait.innerHTML = '<i></i>';
  if (P.has('card') && /^\d{1,12}$/.test(P.get('id') || '')) wait.style.backgroundImage = 'linear-gradient(rgba(255,255,255,.6),rgba(255,255,255,.6)),url(https://cdn2.scratch.mit.edu/get_image/project/' + P.get('id') + '_480x360.png)';   // 待つ間は、作品の絵をうすく出す
  [['run', '始める', 'Start'], ['pause', '一時停止', 'Pause'], ['stop', '止める', 'Stop'], 0, ['in', '中を見る', 'See inside'], ['kb', 'キーボード・ゲームパッド', 'Keyboard and gamepad'], ['on', '音', 'Sound'], ['cloud', '', ''], ['full', '全画面', 'Full screen']].forEach(function (a) {
    if (!a) { bar.appendChild(document.createElement('i')); return; }
    var b = B[a[0]] = document.createElement('button'); b.type = 'button'; b.className = 'b-' + a[0]; b.disabled = true; if (a[0] === 'in') b.textContent = JA ? a[1] : a[2]; else b.innerHTML = svg(a[0]); b.title = JA ? a[1] : a[2]; b.setAttribute('aria-label', b.title); if (a[0] === 'cloud') b.hidden = true; bar.appendChild(b);
  });
  H.appendChild(bar); H.appendChild(wait);

  var up = window.parent !== window ? window.parent : null;
  function tell(o) { if (up) up.postMessage(o, '*'); }
  /* sb3 を直接取れないとき(取れる場所が決まっているサーバー)は、外のページに取ってもらう */
  var src = P.get('project_url'), of = window.fetch;
  window.fetch = function (u, o) {
    var p = of.apply(window, arguments); if (!src || !up || String(u && u.url || u) !== new URL(src, location.href).href) return p;
    var ask = function (e) { return new Promise(function (ok, ng) {
      var t = setTimeout(function () { ng(e); }, 60000);
      window.addEventListener('message', function f(m) { if (m.source !== up || !m.data || !('bfeData' in m.data)) return; window.removeEventListener('message', f); clearTimeout(t); if (m.data.bfeData) ok(new Response(m.data.bfeData)); else ng(e); });
      tell({bfe: 'need'});
    }); };
    return p.then(function (r) { return r.ok ? r : ask(new Error('HTTP ' + r.status)); }, ask);
  };

  var want = P.has('autoplay'), ready = false;
  window.addEventListener('message', function (e) { if (e.source !== up || !e.data || !e.data.bfe) return; if (e.data.bfe === 'run') { want = true; if (ready) start(); } if (e.data.bfe === 'stop') { want = false; if (ready) halt(); } });
  function $(i) { return document.getElementById(i); }
  var going = 0;
  function start() {
    $('bfeGo').hidden = true; var c = cloud(), n = ++going; if (!c) { $('runButton').click(); return; }
    c.open(function () { if (n === going) $('runButton').click(); });   // 今の値が届いてから始める(届かなくても、少し待ったら始める)
  }
  function halt() { going++; $('stopButton').click(); $('bfeGo').hidden = P.has('quiet'); if (CL) CL.close(); }

  /* クラウド変数: Scratchの作品番号で開いた時だけ、ターボワープのサーバーの、その番号の部屋につなぐ(ターボワープで遊ぶ人と同じ部屋)。
     つなぐのは、旗を押して遊び始めてから。通信の形: https://github.com/TurboWarp/cloud-server/blob/master/doc/protocol.md
     隔離した画面からだと、どのサイトから来たのかが相手に伝わらないので、外のページに代わりにつないでもらう(できない時は自分でつなぐ) */
  var CL, CLOUD = window.__bfCloudHost || 'wss://clouddata.turbowarp.org';
  function cloud() {
    if (CL !== undefined) return CL; var s = window.__scaf, id = P.get('id') || ''; CL = null;
    if (!/^\d{1,12}$/.test(id) || !s || !s.cloudManager || !s.vm.runtime.hasCloudData()) return CL;
    var state = 'off', via = '', ws = null, tries = 0, timer = 0, sendT = 0, last = 0, buf = new Map(), waits = [], lead = 0, late = false, bt = B.cloud;
    function show(k) { state = k; bt.hidden = false; bt.className = 'b-cloud is-' + k; bt.title = {off: JA ? 'クラウド変数: 未接続' : 'Cloud variables: not connected', wait: JA ? 'クラウド変数: 接続しています…' : 'Cloud variables: connecting', on: JA ? 'クラウド変数: 接続中' : 'Cloud variables: connected', full: JA ? 'クラウド変数: いまは使えません' : 'Cloud variables: unavailable right now'}[k]; bt.setAttribute('aria-label', bt.title); }
    function done() { clearTimeout(lead); lead = 0; late = state === 'wait'; var w = waits; waits = []; w.forEach(function (f) { f(); }); }
    function opened() { tries = 0; show('on'); clearTimeout(lead); lead = setTimeout(done, 400); flush(); }   // 今の値は、つながった直後に届く。1つも無ければ、何も来ない
    function data(t) {
      String(t).split('\n').forEach(function (l) { if (!l) return; try { var m = JSON.parse(l); } catch (_) { return; } if (m && m.method === 'set' && !buf.has(m.name)) s.cloudManager.setVariable(p, m.name, m.value); });
      if (waits.length) done();
    }
    function closed(code) {
      ws = null; if (state === 'off') return; if (code >= 4002 && code <= 4006) { show('full'); done(); return; }   // 断られた時は、つなぎ直さない
      show('wait'); timer = setTimeout(connect, 1000 + Math.random() * (Math.pow(2, Math.min(++tries, 6)) - 1) * 1000);
    }
    function direct() {
      via = 'own'; try { ws = new WebSocket(CLOUD); } catch (_) { closed(0); return; } var w = ws;
      w.onopen = function () { if (w !== ws) return; w.send(JSON.stringify({method: 'handshake', user: s.__bfUser || 'player', project_id: id})); opened(); };
      w.onmessage = function (e) { if (w === ws) data(e.data); }; w.onclose = function (e) { if (w === ws) closed(e.code); };
    }
    function connect() {
      clearTimeout(timer); show('wait'); if (!up || via === 'own') return direct();
      tell({bfe: 'cloud', op: 'open'}); timer = setTimeout(function () { if (via !== 'up') { tell({bfe: 'cloud', op: 'close'}); direct(); } }, 1500);
    }
    window.addEventListener('message', function (e) {
      if (e.source !== up || !e.data || !e.data.bfeCloud || via === 'own' || state === 'off') return; var k = e.data.bfeCloud;
      if (k === 'ack') { via = 'up'; clearTimeout(timer); } if (k === 'open') opened(); if (k === 'data') data(e.data.data); if (k === 'close') closed(e.data.code);
    });
    /* サーバーは1秒に10回まとめて配るので、こちらも、変わった分の最後の値だけを、短い間隔でまとめて送る */
    function flush() {
      sendT = 0; if (state !== 'on' || !buf.size) return; last = performance.now(); var a = []; buf.forEach(function (v, n) { a.push([n, v]); }); buf.clear();
      if (via === 'up') tell({bfe: 'cloud', op: 'set', sets: a}); else a.forEach(function (x) { ws.send(JSON.stringify({method: 'set', user: s.__bfUser || 'player', project_id: id, name: x[0], value: x[1]})); });
    }
    var p = {enable: function () {}, reload: function () {}, handleUpdateVariable: function (n, v) {
      if (typeof v === 'boolean') v = String(v); if (typeof v === 'number' ? !isFinite(v) : !/^(-?(\d+\.?\d*|\.\d+))?$/.test(v) || v.length > 100000) return;   // 数字だけ。それ以外は、サーバーも受け取らない
      if (state === 'off' || !/^(☁ |:cloud: )./.test(n) || n.length > 1024) return;   // 形の合わない名前を送ると、サーバーに切られる
      buf.set(n, v); if (!sendT) sendT = setTimeout(flush, Math.max(0, 50 - (performance.now() - last)));
    }};
    s.cloudManager.addProvider(p); show('off');
    return CL = {
      open: function (f) { if (state === 'on' && !lead || state === 'full' || state === 'wait' && late) { f(); return; }   /* 一度待って届かなかったら、次からは待たない */ waits.push(f); if (!lead) lead = setTimeout(done, 2500); if (state === 'off') connect(); },
      close: function () { if (state === 'off' || state === 'full') return; flush(); clearTimeout(timer); var w = ws; ws = null; show('off'); buf.clear(); if (via === 'up' || !via) tell({bfe: 'cloud', op: 'close'}); else if (w) w.close(); }
    };
  }
  document.addEventListener('DOMContentLoaded', function () {
    var shell = $('stageShell');
    H.appendChild(bar); H.appendChild(wait);   // body のあとに並べ直す
    document.querySelectorAll('.topbar,.stage-controlbar,.main>.project-meta,.main>.hint').forEach(function (e) { e.style.setProperty('display', 'none', 'important'); });
    var S = function (k, v) { shell.style.setProperty(k, v, 'important'); };
    /* 置き場所: 上に操作列、その下に実行画面。キーを出しているときは、縦長なら下に、横長なら右か、画面に重ねて置く */
    var kbEl = $('tw-kb');
    function kbOn() { return document.body.classList.contains('tw-kbmode'); }
    function lay() {
      var W = innerWidth, h = innerHeight, w = W, on = kbOn(), r = on && kbEl.getBoundingClientRect();
      if (on && W <= h) h = Math.min(h, r.top - 6); else if (on && !document.body.classList.contains('tw-padmode')) w = Math.max(120, r.left - 6);
      S('position', 'fixed'); S('left', '0'); S('top', '44px'); S('width', w + 'px'); S('height', Math.max(60, h - 44) + 'px'); S('max-width', 'none'); S('margin', '0'); S('box-sizing', 'border-box'); S('overflow', 'hidden'); var flat = document.fullscreenElement, pad = P.has('card') && !flat ? 8 : 0;   // カードの中では、まわりを少し空けて、四隅を丸く見せる
      if (pad) { S('left', pad + 'px'); S('width', w - pad * 2 + 'px'); S('height', Math.max(60, h - 44 - (on ? 0 : pad)) + 'px'); }
       S('border', flat ? '0' : '1px solid var(--line)'); S('border-radius', flat ? '0' : '12px'); S('box-shadow', 'none'); S('z-index', '5');
      requestAnimationFrame(function () { try { window.__scaf.relayout(); } catch (_) {} });
    }
    /* キーの分の高さを、外のページに空けてもらう(全画面のときはいらない) */
    var asked = 0;
    function room() { var n = kbOn() && !document.fullscreenElement ? Math.round(Math.max(230, (innerHeight - asked) * .5625)) : 0; if (!!n === !!asked) return; asked = n; tell({bfe: 'room', px: n}); }
    new MutationObserver(function () { B.kb.classList.toggle('on', kbOn()); room(); lay(); }).observe(document.body, {attributes: true, attributeFilter: ['class']});
    window.addEventListener('tw-fitted', lay);
    B.run.onclick = function () { start(); }; B.stop.onclick = function () { going++; $('stopButton').click(); };   /* 止めても、クラウド変数はつないだまま(ターボワープと同じ) */ B.pause.onclick = function () { $('pauseToggle').click(); }; B.kb.onclick = function () { var on = !kbOn(); window.__twKB.setMode(on); if (on && innerWidth > innerHeight && innerHeight < 420 && !document.fullscreenElement && H.requestFullscreen) H.requestFullscreen().catch(function () {}); };   // 横向きの小さな枠では狭すぎるので、全画面にする
    B.in.onclick = function () { halt(); if (document.fullscreenElement) document.exitFullscreen(); tell({bfe: 'inside'}); };
    var tip = 0, tb = document.createElement('div'); tb.id = 'bfeTip'; tb.hidden = true; tb.setAttribute('role', 'status'); H.appendChild(tb);
    B.cloud.onclick = function () { tb.textContent = B.cloud.title; tb.hidden = false; clearTimeout(tip); tip = setTimeout(function () { tb.hidden = true; }, 2000); };
    B.full.onclick = function () { if (document.fullscreenElement) document.exitFullscreen(); else if (H.requestFullscreen) H.requestFullscreen().catch(function () {}); };
    B.on.onclick = function () { var v = $('volumeInput'), off = v.value !== '0'; v.value = off ? 0 : 100; v.dispatchEvent(new Event('input')); B.on.innerHTML = svg(off ? 'off' : 'on'); };
    new MutationObserver(function () { var p = $('pauseToggle').classList.contains('is-paused'); B.pause.innerHTML = svg(p ? 'play' : 'pause'); }).observe($('pauseToggle'), {attributes: true, attributeFilter: ['class']});
    function shown() { H.classList.add('bfe-on'); wait.remove(); for (var k in B) B[k].disabled = !ready; }
    var go = document.createElement('button'); go.id = 'bfeGo'; go.type = 'button'; go.hidden = true; go.setAttribute('aria-label', JA ? '始める' : 'Start'); go.innerHTML = svg('run'); go.onclick = function () { want = true; start(); }; shell.appendChild(go);
    var er = document.createElement('div'); er.id = 'bfeErr'; er.hidden = true; shell.appendChild(er);
    /* 動かせなかったとき: 日本語で状況と、次にできることを出す。元の文は「詳細」に入れる */
    function fail(raw) {
      var gl = /webgl/i.test(raw), pid = /^\d{1,12}$/.test(P.get('id') || '') ? P.get('id') : '', box = document.createElement('div'), p = document.createElement('p'), row = document.createElement('div'), more = document.createElement('details'), sum = document.createElement('summary');
      p.textContent = gl ? (JA ? 'WebGLを開始できませんでした。' + (window.__bfGlWait ? '自動でやり直しています。' : '') : 'WebGL could not start.' + (window.__bfGlWait ? ' Retrying.' : '')) : (JA ? 'この作品を読み込めませんでした。' : 'Could not load this project.');
      if (gl) more.appendChild(document.createElement('p')).textContent = JA ?
        (window.__bfGlWait ? '自動でやり直しています。このままお待ちください（長くて3分ほど）。' : '') + '直らない時は、ブラウザを一度終了して、開き直してください。' :
        'Try closing other tabs or turning on graphics acceleration in your browser.';
      row.className = 'bfe-acts';
      function act(tag, text, main) { var b = document.createElement(tag); if (tag === 'button') b.type = 'button'; b.textContent = text; if (main) b.className = 'bfe-first'; row.appendChild(b); return b; }
      act('button', JA ? 'もう一度試す' : 'Try again', true).onclick = function () { if (window.__bfGlWait) window.__bfGlWait.now(); else if (up) tell({bfe: 'retry'}); else location.reload(); };
      if (P.has('quiet')) act('button', JA ? '次の作品へ' : 'Next project').onclick = function () { tell({bfe: 'next'}); };
      if (pid) { var a = act('a', JA ? 'Scratchで見る' : 'View on Scratch'); a.href = 'https://scratch.mit.edu/projects/' + pid + '/'; a.target = '_blank'; a.rel = 'noopener'; }
      sum.textContent = JA ? '詳細' : 'Details'; more.prepend(sum); more.append(raw); box.append(p, row, more); box.setAttribute('role', 'alert'); er.textContent = ''; er.appendChild(box); er.hidden = false;
    }
    lay(); window.addEventListener('resize', lay); document.addEventListener('fullscreenchange', lay);
    var t = setInterval(function () {
      if (!$('runButton').disabled) { clearInterval(t); ready = true; er.hidden = true; try { window.__scaf.setUsername(window.__scaf.__bfUser = /^[A-Za-z0-9_-]{1,20}$/.test(P.get('player') || '') ? P.get('player') : 'player' + String(Math.floor(Math.random() * 1e4)).padStart(4, '0')); } catch (_) {} lay(); shown(); tell({bfe: 'ready'}); if (want) start(); else go.hidden = P.has('quiet'); /* リールは自動で始まるので、大きな旗は出さない */ return; }
      var s = $('status'); if (s.classList.contains('error') && $('loadingOverlay').classList.contains('hidden')) { if (window.__bfGlWait) { if (er.hidden) { fail(s.textContent); shown(); } return; } clearInterval(t); fail(s.textContent); shown(); tell({bfe: 'error'}); }
    }, 120);
  });
})();
