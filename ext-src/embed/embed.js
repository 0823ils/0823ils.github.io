/* 埋め込み用の BoostFrog(boostfrog/embed.html)。チャット・リール・作品ページ・解説の中で、作品を動かすだけの小さな画面。
   embed.html?id=作品番号 か ?project_url=sb3のURL 。&autoplay で、読み込めたらすぐ始める。
   サイトの鍵やデータに触れないよう、隔離した iframe(sandbox に allow-same-origin を付けない)の中で動かす。そのため、保存は、開いている間だけの入れ物にする */
(function () {
  'use strict';
  var P = new URLSearchParams(location.search); window.__twEmbed = 1;
  function box() { var m = {}; return {getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, clear: function () { m = {}; }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; }}; }
  ['localStorage', 'sessionStorage'].forEach(function (k) { Object.defineProperty(window, k, {value: box(), configurable: true}); });
  try { navigator.serviceWorker; } catch (_) { Object.defineProperty(navigator, 'serviceWorker', {value: undefined, configurable: true}); }
  localStorage.setItem('tw_kb_on', '0');
  if (P.get('theme') === 'dark') localStorage.setItem('twc_theme', 'dark');
  if (P.has('quiet')) window.confirm = function (t) { return !/制限なし/.test(t) && /隔離/.test(t); };   // リールでは聞かない: 隔離して動かせるものだけ動かす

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

  var want = P.has('autoplay'), ready = false, JA = !/^en/i.test(P.get('lang') || 'ja');
  window.addEventListener('message', function (e) { if (e.source !== up || !e.data || !e.data.bfe) return; if (e.data.bfe === 'run') { want = true; if (ready) start(); } if (e.data.bfe === 'stop') { want = false; if (ready) halt(); } });
  function $(i) { return document.getElementById(i); }
  function start() { $('bfeGo').hidden = true; $('runButton').click(); }
  function halt() { $('stopButton').click(); $('bfeGo').hidden = false; }
  document.addEventListener('DOMContentLoaded', function () {
    var shell = $('stageShell'), bar = document.createElement('div'); bar.id = 'bfeBar';
    document.querySelectorAll('.topbar,.stage-controlbar,.main>.project-meta,.main>.hint').forEach(function (e) { e.style.setProperty('display', 'none', 'important'); });
    var S = function (k, v) { shell.style.setProperty(k, v, 'important'); };
    function lay() { var f = document.fullscreenElement === shell; S('position', 'fixed'); S('left', '0'); S('top', f ? '0' : '44px'); S('width', innerWidth + 'px'); S('height', innerHeight - (f ? 0 : 44) + 'px'); S('max-width', 'none'); S('margin', '0'); S('border', '0'); S('border-radius', '0'); S('box-shadow', 'none'); S('z-index', '5'); requestAnimationFrame(function () { try { window.__scaf.relayout(); } catch (_) {} }); }
    function put(from, label) {
      var o = $(from), b = document.createElement('button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.dataset.a = from; b.onclick = function () { if (from === 'runButton') { if (ready) start(); } else o.click(); };
      var copy = function () { b.innerHTML = o.querySelector('svg').outerHTML; b.disabled = o.disabled; }; copy();
      new MutationObserver(copy).observe(o, {childList: true, subtree: true, attributes: true, attributeFilter: ['disabled']}); return b;
    }
    bar.append(put('runButton', JA ? '始める' : 'Start'), put('pauseToggle', JA ? '一時停止' : 'Pause'), put('stopButton', JA ? '止める' : 'Stop'));
    var sp = document.createElement('i'), mute = document.createElement('button'), ON = $('volumeButton').querySelector('svg').outerHTML, OFF = ON.replace(/<path d="M15[^>]*>(<\/path>)?/, '<path d="M16 9.500l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>');
    mute.type = 'button'; mute.title = JA ? '音' : 'Sound'; mute.setAttribute('aria-label', mute.title); mute.innerHTML = ON;
    mute.onclick = function () { var v = $('volumeInput'), off = v.value !== '0'; v.value = off ? 0 : 100; v.dispatchEvent(new Event('input')); mute.innerHTML = off ? OFF : ON; };
    bar.append(sp, mute, put('fullscreenButton', JA ? '全画面' : 'Full screen')); document.body.appendChild(bar);
    var go = document.createElement('button'); go.id = 'bfeGo'; go.type = 'button'; go.hidden = true; go.setAttribute('aria-label', JA ? '始める' : 'Start'); go.innerHTML = $('runButton').querySelector('svg').outerHTML; go.onclick = function () { want = true; start(); }; shell.appendChild(go);
    var er = document.createElement('div'); er.id = 'bfeErr'; er.hidden = true; shell.appendChild(er);
    lay(); window.addEventListener('resize', lay); document.addEventListener('fullscreenchange', lay);
    var t = setInterval(function () {
      if (!$('runButton').disabled) { clearInterval(t); ready = true; lay(); tell({bfe: 'ready'}); if (want) start(); else go.hidden = false; return; }
      var s = $('status'); if (s.classList.contains('error') && $('loadingOverlay').classList.contains('hidden')) { clearInterval(t); er.textContent = s.textContent; er.hidden = false; tell({bfe: 'error'}); }
    }, 120);
  });
})();
