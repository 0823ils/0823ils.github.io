/* 作品の情報欄: リンクやIDで開いた作品の、作者・使い方・メモとクレジット・評価を、ステージの下に出す */
(function () {
  'use strict';
  var id = '', turn = 0, API = 'https://twc-api.twc-scratch.workers.dev';
  // Follow the player's resolved language (URL override, then device preference).
  var EN = window.__twcLang ? window.__twcLang() === 'en' : document.documentElement.lang === 'en';
  var lastMeta = null;
  function langQuery() { return '&lang=' + (EN ? 'en' : 'ja'); }
  function setPageLanguage() {
    document.documentElement.lang = EN ? 'en' : 'ja';
    var name = document.getElementById('projectName');
    if (name && ['プロジェクト未読み込み', 'No project loaded'].includes(name.textContent))
      name.textContent = T('プロジェクト未読み込み', 'No project loaded');
  }
  setPageLanguage();
  window.addEventListener('message', function (event) {
    if (!event.data || !event.data.twcLang || !window.__twcLang) return;
    var english = window.__twcLang() === 'en';
    if (english === EN) return;
    EN = english;
    setPageLanguage();
    if (id) show(id, lastMeta);
    paintFailure();
  });
  function T(ja, en) { return EN ? en : ja; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function user() {
    try {
      var u = JSON.parse(localStorage.getItem('twc_user'));
      return u && u.token && u.expires_at > Date.now() ? u : null;
    } catch (e) { return null; }
  }
  function api(method, path, body) {
    var h = {}, u = user();
    if (u) h.Authorization = 'Bearer ' + u.token;
    if (body) h['Content-Type'] = 'application/json';
    return fetch(API + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.status === 401) { try { localStorage.removeItem('twc_user'); } catch (e) {} }
          if (!r.ok) { var err = new Error(d.error || 'HTTP ' + r.status); err.status = r.status; throw err; }
          return d;
        });
      });
  }

  var CSS = 'html body.twc-has-info.twc-has-info .main>.project-meta #projectName{display:none!important}' +   // 題名は情報欄に出るので、二重に出さない(読み込みやエラーの表示は残す)
    
    '#twc-info .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:0 16px}#twc-info .cols>div{min-width:0}' +
    '#twc-info{box-sizing:border-box;width:100%;max-width:1100px;margin:12px auto 24px;padding:16px 20px;background:var(--surface);border-radius:16px;color:var(--ink);font-size:14px;text-align:left}' +
    '@media(max-width:1124px){#twc-info{width:calc(100% - 16px)}}#twc-info .title{font-size:22px;font-weight:bold}#twc-info .h{font-weight:bold;margin:20px 0 8px}' +
    '#twc-info .text{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--tint);border-radius:10px;padding:12px 16px;line-height:1.7;box-sizing:border-box;height:200px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--line2) transparent}#twc-info .text:focus-visible{outline:2px solid var(--brand2);outline-offset:2px}' +
    '#twc-info a{color:var(--brand-ink)}#twc-info .link{border:0;background:none;color:var(--brand-ink);cursor:pointer;padding:0;font-size:14px}' +
    '#twc-info .star{font-size:40px;border:0;background:none;color:#ddd;cursor:pointer;padding:2px 4px}#twc-info .star.on{color:#f5b301}' +
    '#twc-info .row{display:flex;align-items:center;gap:8px;margin:4px 0;font-size:13px}' +
    '#twc-info .s{width:28px;color:#f5b301}#twc-info .n{width:44px;text-align:right;color:var(--ink2)}' +
    '#twc-info .facts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:13px}#twc-info .facts>*{padding:5px 12px;border-radius:14px;background:var(--tint)}#twc-info .note{margin-top:6px;font-size:12px;color:var(--ink2)}' +
    '#twc-info .bar{flex:1;height:10px;background:var(--surface2);border-radius:5px;overflow:hidden}#twc-info .bar div{height:100%;background:#f5b301}';

  // URLはリンクにする（本文はHTMLとして解釈しない）
  function linkify(box, text) {
    String(text || '').split(/(https?:\/\/[^\s<]+)/).forEach(function (part, i) {
      if (i % 2) {
        var a = el('a', '', part);
        a.href = part; a.target = '_blank'; a.rel = 'noopener noreferrer';
        box.appendChild(a);
      } else box.appendChild(document.createTextNode(part));
    });
  }

  // 収録作品かどうか（/p/ID.html がある）
  function collected() {
    return fetch('/p/' + id + '.html').then(function (r) { return r.ok ? r.text() : null; }).then(function (t) {
      if (!t) return null;
      var d = new DOMParser().parseFromString(t, 'text/html');
      var h1 = d.querySelector('h1'), a = d.querySelector('p.meta a');
      return { title: h1 ? h1.textContent : '', author: a ? a.textContent : '' };
    }).catch(function () { return null; });
  }

  // ステージの下に、作者・使い方・メモ・評価を出す。meta は作品を読み込むときに取った情報(中継サーバーが答えないときの代わり)
  function show(pid, meta) {
    hide();
    id = String(pid); lastMeta = meta;
    var now = ++turn, bar = document.querySelector('.main>.project-meta') || document.querySelector('.project-meta');
    if (!bar) return;
    if (!document.getElementById('twc-info-css')) {
      var style = el('style', '', CSS); style.id = 'twc-info-css'; document.head.appendChild(style);
    }
    var info = el('div'), head = el('div'), how = el('div'), rate = el('div');
    info.id = 'twc-info';
    var facts = el('div'); info.append(head, how, rate, facts);
    function fromMeta() {
      if (!meta || (meta.instructions === undefined && meta.description === undefined)) return null;
      return { title: meta.title, author: meta.author && meta.author.username, instructions: meta.instructions, description: meta.description };
    }
    Promise.all([
      collected(),
      fetch(API + '/api/scratch/project?id=' + id).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (res) {
      if (now !== turn) return;   // 待っている間に、別の作品が開かれた
      var local = res[0], sc = res[1] || fromMeta();
      var title = (sc && sc.title) || (local && local.title) || (meta && meta.title) || '';
      var author = (sc && sc.author) || (local && local.author) || (meta && meta.author && meta.author.username) || '';
      if (title) {
        var name = el('div', 'title'), link = el('a', '', title);
        link.href = 'https://scratch.mit.edu/projects/' + id + '/';
        link.target = '_blank';
        link.rel = 'noopener';
        name.appendChild(link);
        head.appendChild(name);
        tech(facts, title);
        if (local) { var sim = el('div', 'facts'), sa = el('a', '', T('似た作品を見る ›', 'See similar projects ›')); sa.href = '/?m=sim&id=' + id + langQuery(); sa.target = '_top'; sim.appendChild(sa); facts.append(sim); }
      }
      if (author) {
        var line = el('div', '', T('作者: ', 'By '));
        var a = el('a', '', author);
        // 収録していない人は、このサイトに作者ページがないので、Scratchのプロフィールへ
        if (local) { a.href = '/?m=u&u=' + encodeURIComponent(author) + langQuery(); a.target = '_top'; }
        else { a.href = 'https://scratch.mit.edu/users/' + encodeURIComponent(author) + '/'; a.target = '_blank'; a.rel = 'noopener'; }
        line.appendChild(a);
        head.appendChild(line);
      }
      if (sc) {
        how.className = 'cols';
        [[T('使い方', 'Instructions'), sc.instructions], [T('メモとクレジット', 'Notes and Credits'), sc.description]].forEach(function (x) {
          var box = el('div', 'text');
          box.tabIndex = 0;   // キーボードでもスクロールできるように
          linkify(box, x[1] || T('（なし）', '(none)'));
          var col = el('div');
          col.append(el('div', 'h', x[0]), box);
          how.appendChild(col);
        });
      } else {
        how.appendChild(el('div', 'h', T('使い方などを読み込めませんでした', 'Could not load the instructions')));
      }
      if (local) rating(rate);
      count(facts, now);
      (bar.closest('.main') || bar).after(info);   // ステージの高さの計算に影響しないよう、本体の外に置く
      if (title) document.body.classList.add('twc-has-info');
      window.dispatchEvent(new Event('resize'));
    });
  }
  // 作品名から分かる技術: 同じ技術の作品と解説へ
  function tech(box, title) {
    var go = function () {
      if (!window.TWC_TERMS || !box) return;
      var list = TWC_TERMS.inTitle(title); if (!list.length) return;
      var row = el('div', 'facts');
      list.forEach(function (g) {
        var n = TWC_TERMS.label(g, EN), q = encodeURIComponent(n);
        [[T(n + 'の作品', n + ' projects'), '/?m=s&t=all&sort=relevance&q=' + q], [T(n + 'の解説', n + ' guides'), '/?m=g&q=' + q]].forEach(function (x) { var a = el('a', '', x[0]); a.href = x[1] + langQuery(); a.target = '_top'; row.appendChild(a); });
      });
      box.prepend(el('div', 'h', T('この作品の技術', 'Techniques in this project')), row);
    };
    if (window.TWC_TERMS) return go();
    var s = el('script'); s.src = '/assets/terms.js?v=1'; s.onload = go; document.head.appendChild(s);
  }
  // 開いている作品の中身を数える: スプライト(ステージは入れない)、定義ブロック、使っている拡張機能
  var CORE = { motion: 1, looks: 1, sound: 1, event: 1, control: 1, sensing: 1, operator: 1, data: 1, procedures: 1, argument: 1, math: 1, text: 1, colour: 1, note: 1, matrix: 1, extension: 1 };
  function count(box, now) {
    try {
      var vm = window.__scaf && window.__scaf.vm, ts = vm ? vm.runtime.targets.filter(function (t) { return t.isOriginal; }) : [];
      if (now !== turn || !ts.length) return;
      var defs = 0, ext = {};
      ts.forEach(function (t) {
        var B = t.blocks._blocks;
        for (var i in B) { var o = B[i].opcode || ''; if (o === 'procedures_definition') defs++; var k = o.split('_')[0]; if (B[i].shadow || !k || o.indexOf('_') < 0 || Object.prototype.hasOwnProperty.call(CORE, k)) continue; ext[k] = 1; }
      });
      var info = {}; (vm.runtime._blockInfo || []).forEach(function (c) { info[c.id] = c.name; });
      var names = Object.keys(ext).map(function (k) { return String((!EN && { pen: 'ペン', music: '音楽', videoSensing: 'ビデオモーションセンサー', text2speech: '音声合成', translate: '翻訳' }[k]) || info[k] || k); }), row = el('div', 'facts');
      row.append(el('span', '', T('スプライト ', 'Sprites ') + ts.filter(function (t) { return !t.isStage; }).length), el('span', '', T('定義ブロック ', 'Custom blocks ') + defs), el('span', '', T('拡張機能 ', 'Extensions ') + (names.length ? names.join(T('、', ', ')) : T('なし', 'none'))));
      box.append(el('div', 'h', T('作品の中身', 'What is inside')), row, el('div', 'note', T('作品の大きさの目安です。難しさや技術力の点数ではありません。スプライトにステージは入れていません。', 'A rough idea of the size, not a skill score. The stage is not counted as a sprite.')));
    } catch (e) { console.warn('[info]', e); }
  }
  function hide() {
    id = ''; lastMeta = null;
    turn++;
    var o = document.getElementById('twc-info'); if (o) o.remove();
    if (document.body.classList.contains('twc-has-info')) { document.body.classList.remove('twc-has-info'); window.dispatchEvent(new Event('resize')); }
  }
  function rating(box) {
    var data = null, message = '', busy = false;
    // 項目別の評価。部品はサイト本体と同じもの
    function aspects(place) {
      var go = function () {
        TWC_ASPECTS.paint(place, { data: data && data.aspects, en: EN, canRate: !!user(), rated: !!(data && data.mine), busy: busy, onRate: function (k, n) {
          if (busy) return;
          var b = {}; b[k] = n; busy = true; aspects(place);
          api('PUT', '/api/ratings/' + id + '/aspects', b)
            .then(function (d) { data.aspects = d.aspects; message = n ? T('評価しました', 'Rating saved') : T('評価を取り消しました', 'Rating removed'); })
            .catch(function () { message = T('評価できませんでした', 'Could not save your rating.'); })
            .then(function () { busy = false; draw(); });
        } });
      };
      if (window.TWC_ASPECTS) return go();
      var s = el('script'); s.src = '/assets/aspects.js?v=1'; s.onload = go; document.head.appendChild(s);
    }
    function send(method, score) {
      api(method, '/api/ratings/' + id, score ? { score: score } : null)
        .then(function () { message = score ? T('評価しました', 'Rating saved') : T('評価を取り消しました', 'Rating removed'); load(); })
        .catch(function (e) {
          message = e.message === 'own_project' ? T('自分の作品は評価できません', 'You cannot rate your own project.') : e.status === 401 ? T('もう一度ログインしてください', 'Please log in again.') : T('評価できませんでした', 'Could not save your rating.');
          draw();
        });
    }
    function draw() {
      box.textContent = '';
      box.appendChild(el('div', 'h', T('この作品を評価', 'Rate this project')));
      if (user()) {
        var stars = el('div');
        for (var i = 1; i <= 5; i++) (function (i) {
          var b = el('button', 'star' + (data && data.mine >= i ? ' on' : ''), '★');
          b.type = 'button'; b.setAttribute('aria-label', T('技術力を5段階中' + i + 'で評価', 'Rate skill ' + i + ' out of 5')); b.setAttribute('aria-pressed', data && Number(data.mine) === i ? 'true' : 'false');
          b.onclick = function () { send('PUT', i); };
          stars.appendChild(b);
        })(i);
        box.appendChild(stars);
        if (data && data.mine) {
          var c = el('button', 'link', T('評価を取り消す', 'Remove rating'));
          c.onclick = function () { send('DELETE'); };
          box.appendChild(c);
        }
      } else {
        var a = el('a', '', T('評価するにはログインしてください（作品ページへ）', 'Log in on the project page to rate this project'));
        a.href = '/?m=p&id=' + id + langQuery();
        a.target = '_top';
        box.appendChild(a);
      }
      if (data) { var asp = el('div'); asp.style.maxWidth = '420px'; box.appendChild(asp); aspects(asp); }
      box.appendChild(el('div', '', message));
      var dist = data && (data.dist || [0, 0, 0, 0, 0]);
      var total = dist ? dist.reduce(function (s, n) { return s + n; }, 0) : 0;
      var sum = dist ? dist.reduce(function (s, n, i) { return s + n * (i + 1); }, 0) : 0;
      box.appendChild(el('div', 'h', T('評価の内訳', 'Ratings') + (total ? ' ・ ★' + (sum / total).toFixed(1) + T('（' + total + '件）', ' (' + total + ')') : '')));
      if (!data) return box.appendChild(el('div', '', T('読み込み中…', 'Loading…')));
      if (!total) return box.appendChild(el('div', '', T('まだ評価がありません', 'No ratings yet')));
      var max = Math.max.apply(null, dist);
      for (var s = 5; s >= 1; s--) {
        var row = el('div', 'row'), bar = el('div', 'bar'), fill = el('div');
        fill.style.width = Math.round(dist[s - 1] / max * 100) + '%';
        bar.appendChild(fill);
        row.append(el('span', 's', '★' + s), bar, el('span', 'n', dist[s - 1] + T('人', '')));
        box.appendChild(row);
      }
    }
    function load() {
      api('GET', '/api/ratings/detail?id=' + id)
        .then(function (d) { data = d; draw(); })
        .catch(function () { message = T('評価を読み込めませんでした（再読み込みしてください）', 'Could not load ratings. Please reload the page.'); draw(); });
    }
    draw();
    load();
  }
  // A graphics startup failure leaves an otherwise blank stage. Keep the
  // original diagnostic available without obscuring a working project.
  var status = document.getElementById('status'), stage = document.getElementById('stageShell');
  var failure = null, diagnostic = '', lastSummary = '';
  function paintFailure() {
    if (!stage || !status) return;
    var raw = status.textContent;
    var run = document.getElementById('runButton');
    if (!status.classList.contains('error') || !run || !run.disabled) {
      if (failure) failure.remove();
      failure = null;
      return;
    }
    if (raw !== lastSummary) diagnostic = raw.replace(/^.*（([^（]*WebGL context[^（]*)）$/i, '$1');
    var graphics = /webgl/i.test(diagnostic);
    var summary = graphics ? T('WebGLを開始できませんでした。', 'WebGL could not start.') :
      T('作品を開けませんでした。', 'Could not open the project.');
    var waiting = graphics && window.__bfGlWait, look = summary + (waiting ? 1 : 0);
    if (failure && failure.look === look && raw === summary) return;
    lastSummary = summary;
    if (raw !== summary) status.textContent = summary;
    var openD = !!(failure && failure.querySelector('details[open]'));
    if (failure) failure.remove();
    failure = el('div');
    failure.id = 'twc-load-error'; failure.look = look;
    failure.style.cssText = 'position:absolute;inset:0;z-index:5;overflow:auto;display:grid;align-content:safe center;justify-items:center;text-align:center;padding:10px 14px;gap:8px;font:400 13px/1.5 system-ui,sans-serif;background:var(--surface,#fff);color:var(--ink,#223);overflow-wrap:anywhere';
    var more = el('details'); more.open = openD;
    more.append(el('summary', '', T('詳細', 'Details')), el('p', '', diagnostic));
    var phone = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
    var hint = graphics ? (waiting ? T('自動でやり直しています。このままお待ちください（長くて3分ほど）。', 'Retrying automatically. Please wait (up to about 3 minutes). ') : '') + (phone ? T(
      '直らない時は、ブラウザを「最近使ったアプリ」の一覧から消して、開き直してください。',
      'If it does not recover, close the browser from the recent apps list and open it again.') : T(
      '直らない時は、ほかのタブを閉じるか、ブラウザの「グラフィック アクセラレーション」をオンにして、ブラウザを開き直してください。',
      'If it does not recover, close other tabs or enable graphics acceleration, then restart the browser.')) :
      T('通信環境と作品の公開状態を確認してください。', 'Check your connection and whether the project is shared.');
    var actions = el('div');
    var load = document.getElementById('loadUrlButton'), input = document.getElementById('projectInput');
    actions.style.cssText = 'display:flex;gap:8px;justify-content:center';
    var again = input && input.value.trim() && load && !load.disabled ? function () { load.click(); } : graphics ? function () { location.reload(); } : null;
    if (waiting || again) {
      var retry = el('button', '', T('もう一度試す', 'Try again'));
      retry.type = 'button'; retry.style.cssText = 'background:var(--brand,#17955a);color:#fff';
      retry.onclick = function () { if (window.__bfGlWait) window.__bfGlWait.now(); else again(); };
      actions.appendChild(retry);
    }
    var dismiss = el('button', '', T('閉じる', 'Dismiss'));
    dismiss.type = 'button';
    dismiss.onclick = function () { failure.remove(); };
    actions.appendChild(dismiss);
    failure.append(el('strong', '', summary), el('span', '', hint), actions, more);
    stage.appendChild(failure);
  }
  if (status) {
    new MutationObserver(paintFailure).observe(status, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    paintFailure();
  }
  window.__twcInfo = { show: show, hide: hide };
})();
