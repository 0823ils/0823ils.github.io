/* 作品の情報欄: リンクやIDで開いた作品の、作者・使い方・メモとクレジット・評価を、ステージの下に出す */
(function () {
  'use strict';
  var id = '', turn = 0, API = 'https://twc-api.twc-scratch.workers.dev';
  var EN = !/^ja/.test(new URLSearchParams(location.search).get('lang') || document.documentElement.lang || 'ja');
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
    id = String(pid);
    var now = ++turn, bar = document.querySelector('.main>.project-meta') || document.querySelector('.project-meta');
    if (!bar) return;
    if (!document.getElementById('twc-info-css')) {
      var style = el('style', '', CSS); style.id = 'twc-info-css'; document.head.appendChild(style);
    }
    var info = el('div'), head = el('div'), how = el('div'), rate = el('div');
    info.id = 'twc-info';
    info.append(head, how, rate);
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
      }
      if (author) {
        var line = el('div', '', T('作者: ', 'By '));
        var a = el('a', '', author);
        // 収録していない人は、このサイトに作者ページがないので、Scratchのプロフィールへ
        if (local) { a.href = '/?m=u&u=' + encodeURIComponent(author); a.target = '_top'; }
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
      (bar.closest('.main') || bar).after(info);   // ステージの高さの計算に影響しないよう、本体の外に置く
      if (title) document.body.classList.add('twc-has-info');
      window.dispatchEvent(new Event('resize'));
    });
  }
  function hide() {
    turn++;
    var o = document.getElementById('twc-info'); if (o) o.remove();
    if (document.body.classList.contains('twc-has-info')) { document.body.classList.remove('twc-has-info'); window.dispatchEvent(new Event('resize')); }
  }
  function rating(box) {
    var data = null, message = '';
    function send(method, score) {
      api(method, '/api/ratings/' + id, score ? { score: score } : null)
        .then(function () { message = score ? '評価しました' : '評価を取り消しました'; load(); })
        .catch(function (e) {
          message = e.message === 'own_project' ? '自分の作品は評価できません' : e.status === 401 ? 'もう一度ログインしてください' : '評価できませんでした';
          draw();
        });
    }
    function draw() {
      box.textContent = '';
      box.appendChild(el('div', 'h', 'この作品を評価'));
      if (user()) {
        var stars = el('div');
        for (var i = 1; i <= 5; i++) (function (i) {
          var b = el('button', 'star' + (data && data.mine >= i ? ' on' : ''), '★');
          b.onclick = function () { send('PUT', i); };
          stars.appendChild(b);
        })(i);
        box.appendChild(stars);
        if (data && data.mine) {
          var c = el('button', 'link', '評価を取り消す');
          c.onclick = function () { send('DELETE'); };
          box.appendChild(c);
        }
      } else {
        var a = el('a', '', '評価するにはログインしてください（作品ページへ）');
        a.href = '/?m=p&id=' + id;
        a.target = '_top';
        box.appendChild(a);
      }
      box.appendChild(el('div', '', message));
      var dist = data && (data.dist || [0, 0, 0, 0, 0]);
      var total = dist ? dist.reduce(function (s, n) { return s + n; }, 0) : 0;
      var sum = dist ? dist.reduce(function (s, n, i) { return s + n * (i + 1); }, 0) : 0;
      box.appendChild(el('div', 'h', '評価の内訳' + (total ? ' ・ ★' + (sum / total).toFixed(1) + '（' + total + '件）' : '')));
      if (!data) return box.appendChild(el('div', '', '読み込み中…'));
      if (!total) return box.appendChild(el('div', '', 'まだ評価がありません'));
      var max = Math.max.apply(null, dist);
      for (var s = 5; s >= 1; s--) {
        var row = el('div', 'row'), bar = el('div', 'bar'), fill = el('div');
        fill.style.width = Math.round(dist[s - 1] / max * 100) + '%';
        bar.appendChild(fill);
        row.append(el('span', 's', '★' + s), bar, el('span', 'n', dist[s - 1] + '人'));
        box.appendChild(row);
      }
    }
    function load() {
      api('GET', '/api/ratings/detail?id=' + id)
        .then(function (d) { data = d; draw(); })
        .catch(function () { message = '評価を読み込めませんでした（再読み込みしてください）'; draw(); });
    }
    draw();
    load();
  }
  window.__twcInfo = { show: show, hide: hide };
})();
