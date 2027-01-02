/* 項目別の評価（描画・速さ・発想・読みやすさ）の部品。サイト本体（評価の画面・作品ページ・ランキング）と、BoostFrog の作品情報が読む。
   全体の★（技術力）をつけた人だけが、好きな項目に足せる。項目を足すときは、worker/src/index.js と build_ratings.py の ASPECTS も同じ順で直す */
(function () {
  'use strict';
  var A = [
    ['draw', '描画', 'Visuals', '見た目のきれいさ、表現のうまさ', 'How good it looks'],
    ['speed', '速さ', 'Speed', '軽さ、なめらかさ、処理の速さ', 'How smooth and fast it runs'],
    ['idea', '発想', 'Ideas', 'アイデアや仕組みのおもしろさ', 'How original the idea or method is'],
    ['code', '読みやすさ', 'Clean code', 'ブロックの整理、名前、説明の分かりやすさ', 'How tidy and easy to follow the blocks are']
  ];
  var CSS = '.twc-asp{margin-top:14px;text-align:left}.twc-asp-h{display:flex;flex-wrap:wrap;gap:0 8px;align-items:baseline;margin-bottom:4px;font-size:13.5px;font-weight:700;color:var(--ink)}.twc-asp-h small{font-weight:400;font-size:12px;color:var(--mute,var(--ink2))}' +
    '.twc-asp-r{display:grid;grid-template-columns:5.6em minmax(0,1fr) 4.2em;align-items:center;gap:6px;min-height:36px}.twc-asp-r>b{font-size:13px;font-weight:600;color:var(--ink)}' +
    '.twc-asp-s{display:flex}.twc-asp-s button{flex:0 1 34px;min-width:0;height:38px;padding:0;border:0;background:none;color:#d3d8d5;font-size:23px;line-height:1;cursor:pointer}html[data-theme=dark] .twc-asp-s button{color:#55625b}.twc-asp-s button.on,html[data-theme=dark] .twc-asp-s button.on{color:#f5b301}' +
    '.twc-asp-b{height:9px;border-radius:5px;background:var(--tint);overflow:hidden}.twc-asp-b i{display:block;height:100%;border-radius:5px;background:var(--brand,#17955a)}' +
    '.twc-asp-n{font-size:12px;color:var(--mute,var(--ink2));text-align:right;white-space:nowrap}.twc-asp-n b{color:var(--ink);font-size:13px}';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function row(k) { return A.filter(function (a) { return a[0] === k; })[0]; }

  window.TWC_ASPECTS = {
    keys: A.map(function (a) { return a[0]; }),
    label: function (k, en) { var a = row(k); return a ? a[en ? 2 : 1] : k; },
    // いちばん評価の高い項目。1人だけの評価では出さない。s は ratings.json の { 項目: [平均, 件数] }
    best: function (s) {
      var top = null;
      A.forEach(function (a) { var v = s && s[a[0]]; if (v && v[1] >= 2 && v[0] >= 4 && (!top || v[0] > s[top][0] || v[0] === s[top][0] && v[1] > s[top][1])) top = a[0]; });
      return top;
    },
    /* box の中身を描く。
       o.data … サーバーの { 項目: { avg, count, mine } }。ないとき（サーバーが未対応）は、何も出さない
       o.canRate … ログインしている / o.rated … 全体の★をつけてある / o.onRate(項目, 点 または null) */
    paint: function (box, o) {
      var f = document.activeElement, key = f && box.contains(f) ? f.getAttribute('data-k') : null, num = key && f.getAttribute('data-n');
      box.textContent = '';
      if (!o.data) return;
      if (!document.getElementById('twc-asp-css')) { var st = el('style', '', CSS); st.id = 'twc-asp-css'; document.head.appendChild(st); }
      var any = A.some(function (a) { return o.data[a[0]] && o.data[a[0]].count; }), edit = o.canRate && o.rated;
      if (!any && !o.canRate) return;
      var wrap = el('div', 'twc-asp'), head = el('div', 'twc-asp-h', o.en ? 'What stands out?' : 'どこがすごい？');
      head.appendChild(el('small', '', edit ? (o.en ? 'Optional. Tap the same star again to clear it' : '好きな項目だけでOK。同じ★をもう一度押すと消えます') : o.canRate ? (o.en ? 'Give the overall ★ first to rate these' : '先に全体の★をつけると、項目ごとにも評価できます') : ''));
      wrap.appendChild(head);
      A.forEach(function (a) {
        var d = o.data[a[0]] || { avg: 0, count: 0, mine: null }, name = a[o.en ? 2 : 1], r = el('div', 'twc-asp-r'), l = el('b', '', name);
        r.title = a[o.en ? 4 : 3]; r.appendChild(l);
        if (edit) {
          var s = el('div', 'twc-asp-s'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', name + (o.en ? ': ' : '：') + r.title);
          for (var i = 1; i <= 5; i++) (function (i) {
            var b = el('button', d.mine >= i ? 'on' : '', '★'); b.type = 'button';
            b.setAttribute('data-k', a[0]); b.setAttribute('data-n', i);
            b.setAttribute('aria-label', o.en ? name + ' ' + i + ' out of 5' : name + 'を5段階中' + i); b.setAttribute('aria-pressed', String(d.mine === i));
            b.onclick = function () { o.onRate(a[0], d.mine === i ? null : i); };
            s.appendChild(b);
          })(i);
          r.appendChild(s);
        } else {
          var bar = el('div', 'twc-asp-b'), fill = el('i'); fill.style.width = (d.count ? d.avg / 5 * 100 : 0) + '%'; bar.appendChild(fill); r.appendChild(bar);
        }
        var n = el('span', 'twc-asp-n'); if (d.count) n.append(el('b', '', d.avg.toFixed(1)), ' (' + d.count + ')'); else n.textContent = '–';
        r.appendChild(n); wrap.appendChild(r);
      });
      box.appendChild(wrap);
      if (key) { var back = box.querySelector('[data-k="' + key + '"][data-n="' + num + '"]'); if (back) back.focus(); }
    }
  };
})();
