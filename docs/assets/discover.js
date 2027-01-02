/* 作品を見つけるための機能と、この端末だけに残る設定。index.html から読む（読み込んだ時点では、関数を用意するだけ）。
     ・自動ジャンル / 検索語の言いかえ / おすすめの選び方 / 似た作品
     ・あそぶ: 今日の1作品、どっちがすごい？、お題ガチャ、技術マップ
     ・この端末に残すもの: 最近見た作品、フォロー、ログイン前の保存、ブロック
     ・作品リストの共有リンク、ログインの自動延長 */

function dt(ja, en) { return currentLang === 'en' ? en : ja; }

// ===== アイコン =====
// 絵文字は使わない（端末によって見た目が変わる）。ホームのボタンと同じ、線の図形で描く
var DC_ICO = {
    duel: '<path d="M12 4v16M7 20h10M4 8h16"/><path d="M6 8l-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0z"/>',
    idea: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.6 8.6h.01M15.4 8.6h.01M12 12h.01M8.6 15.4h.01M15.4 15.4h.01" stroke-width="2.8"/>',
    map: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="9" r="2.5"/><circle cx="9" cy="18" r="2.5"/><path d="M8.4 6.6l7.2 1.8M16.3 10.9l-5.6 5.3"/>',
    win: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5.500H4V7a3 3 0 0 0 3.200 3M17 5.500h3V7a3 3 0 0 1-3.200 3M12 14v4M8.500 20h7"/>',
    play: '<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>'
};
function dcIco(k, n) { return '<svg class="dc-ico" viewBox="0 0 24 24" width="' + (n || 18) + '" height="' + (n || 18) + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + DC_ICO[k] + '</svg>'; }

// ===== この端末に残す配列 =====
function dcGet(key) {
    try { var v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}
function dcPut(key, list) { try { localStorage.setItem(key, JSON.stringify(list)); return true; } catch (e) { return false; } }
function dcIds(key) { return dcGet(key).map(Number).filter(function(n) { return Number.isInteger(n) && n > 0; }); }

// ===== データベースの列（enrich_db.py が足す。まだない間は、作品名だけで代わりをする） =====
var dcColsCache = null;
function dcHas(col) {
    if (!db) return false;
    if (!dcColsCache) { dcColsCache = {}; queryAll('PRAGMA table_info(projects)').forEach(function(r) { dcColsCache[r.name] = 1; }); }
    return !!dcColsCache[col];
}

// ===== 自動ジャンル =====
// enrich_db.py の matcher と同じ決まり。英数字の言葉は、単語の途中では当てない
function dcNorm(s) { return String(s || '').normalize('NFKC').toLowerCase(); }
function dcMatcher(words) {
    var ascii = [], other = [];
    words.map(dcNorm).forEach(function(w) {
        var x = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (/^[\x00-\x7f]+$/.test(w)) ascii.push(x.replace(/[ -]+/g, '[\\s_-]*')); else other.push(x);
    });
    var parts = other.slice();
    if (ascii.length) parts.push('(?:^|[^a-z0-9])(?:' + ascii.join('|') + ')s?(?![a-z0-9])');
    return parts.length ? new RegExp(parts.join('|')) : /$^/;
}
var dcGenreCache = null;   // { ジャンル: [作品ID] }。列がないときだけ使う
function dcGenreMap() {
    if (dcGenreCache) return dcGenreCache;
    var rules = window.TWC_GENRE_RULES || {}, keys = Object.keys(rules), re = {}, out = {};
    keys.forEach(function(k) { re[k] = dcMatcher(rules[k].title); out[k] = []; });
    queryAll('SELECT id, title FROM projects').forEach(function(p) {
        var t = dcNorm(p.title);
        keys.forEach(function(k) { if (re[k].test(t)) out[k].push(p.id); });
    });
    return dcGenreCache = out;
}
// 「id IN ( … )」の中に入れるSQL。votes は、みんなの投票で決まった作品
function dcGenreSql(g, votes) {
    var ids = (votes || []).filter(Number.isInteger);
    if (dcHas('genres')) return "SELECT id FROM projects WHERE genres LIKE '%," + String(g).replace(/[^a-z0-9]/g, '') + ",%'" + (ids.length ? ' OR id IN (' + ids.join(',') + ')' : '');
    ids = ids.concat(dcGenreMap()[g] || []);
    return ids.length ? ids.join(',') : 'NULL';
}
function dcGenresOf(p) {
    if (dcHas('genres')) return String(p.genres || '').split(',').filter(Boolean);
    var m = dcGenreMap();
    return Object.keys(m).filter(function(k) { return m[k].indexOf(p.id) >= 0; });
}
var DC_TECH = ['3d', 'physics', 'engine', 'render', 'algorithm', 'math', 'tool', 'ai'];
var dcTechCache = null;
function dcTechSql() {   // 技術作品らしい作品
    if (dcHas('genres')) return 'id IN (SELECT id FROM projects WHERE genres IS NOT NULL)';
    if (!dcTechCache) {
        var m = dcGenreMap(), seen = {};
        DC_TECH.forEach(function(k) { (m[k] || []).forEach(function(id) { seen[id] = 1; }); });
        dcTechCache = Object.keys(seen).join(',') || 'NULL';
    }
    return 'id IN (' + dcTechCache + ')';
}

// ===== 検索語の言いかえ =====
// 「3Dエンジン」で探したら「3D Engine」も一緒に探す。" " で囲んだ言葉は、そのまま探す
function dcSearchWords(q, tab) {
    if (!q || tab === 'author' || !window.TWC_TERMS) return null;
    if (/minecraft|マインクラフト/i.test(q)) return null;   // 表では「ボクセル」の仲間だが、作品を探す言葉としては別もの
    var g = TWC_TERMS.group(q);
    if (!g) return null;
    var out = [q];
    g.slice(0, 2).forEach(function(w) { if (TWC_TERMS.norm(w) !== TWC_TERMS.norm(q) && w.length > (/^[\x00-\x7f]+$/.test(w) ? 3 : 1)) out.push(w); });
    // 空白だけがちがう書き方（3DEngine と 3D Engine）も入れる
    g.forEach(function(w) { if (TWC_TERMS.norm(w) === TWC_TERMS.norm(q) && out.indexOf(w) < 0) out.push(w); });
    return out.length > 1 ? out : null;
}

// ===== おすすめの選び方 =====
// 技術作品と関係なさそうなもの（リミックス・試作・★2以下）をのぞく
function dcGoodCond() {
    return homeLowCond() + ' AND ' + ['%remix%', '%リミックス%', 'untitled%', '無題%', 'test', 'テスト'].map(function(w) { return "title NOT LIKE '" + w + "'"; }).join(' AND ') +
        (dcHas('remix') ? ' AND COALESCE(remix, 0) = 0' : '');
}
function dcShuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
// 評価の高い作品 3：技術作品 5：いいねのある作品 2。足りない分は、ふつうのランダム
function dcPick(n, skip) {
    var good = dcGoodCond(), seen = {}, out = [];
    var add = function(cond, count) {
        if (count <= 0) return;
        queryAll('SELECT * FROM projects WHERE ' + good + ' AND ' + cond + ' ORDER BY RANDOM() LIMIT ' + Math.ceil(count * 2 + 10)).some(function(p) {
            if (seen[p.id] || (skip && skip.has(p.id))) return false;
            seen[p.id] = 1; out.push(p);
            return --count <= 0;
        });
    };
    var high = (skillRank ? skillRank.ids : []).filter(function(id) { return skillRank.avg[id] >= 3.5; });
    high = high.concat(dcDuelTop());   // 「どっちがすごい？」で強い作品も
    if (high.length) add('id IN (' + high.join(',') + ')', Math.round(n * .3));
    add(dcTechSql(), Math.round(n * .8) - out.length);
    add('loves >= 10', n - out.length);
    add('1=1', n - out.length);
    return dcShuffle(out);
}

// ===== 似た作品 =====
var DC_STOP = ' the and for with from ver version scratch test new old fixed demo not pen fast super 100 ';
function dcTokens(title) {
    return (dcNorm(title).match(/[a-z][a-z0-9]{2,}|[\u3041-\u3096]{3,}|[\u30a1-\u30fa\u30fc]{3,}|[\u3400-\u9fff]{2,}/g) || []).filter(function(w, i, a) { return DC_STOP.indexOf(' ' + w + ' ') < 0 && a.indexOf(w) === i; });
}
function dcSimilar(id, n, pool) {   // pool: 何作品分も続けて調べるとき、読み込みを1回で済ませる
    var p = queryOne('SELECT * FROM projects WHERE id = ' + Number(id));
    if (!p) return null;
    var terms = window.TWC_TERMS ? TWC_TERMS.inTitle(p.title).map(function(g) { return dcMatcher(g); }) : [];
    var genres = dcGenresOf(p), inGenre = {}, words = dcTokens(p.title);
    if (!dcHas('genres')) genres.forEach(function(g) { inGenre[g] = new Set(dcGenreMap()[g]); });
    var kws = String(p.kw || '').split('|').filter(Boolean), perAuthor = {};
    return { base: p, rows: (pool || queryAll('SELECT * FROM projects WHERE ' + dcGoodCond() + ' AND id <> ' + Number(id))).map(function(r) {
        if (r.id === Number(id)) return null;
        var t = r.dcT || (r.dcT = dcNorm(r.title)), s = 0;
        terms.forEach(function(re) { if (re.test(t)) s += 4; });
        if (kws.length && r.kw) s += Math.min(6, kws.filter(function(k) { return r.kw.indexOf('|' + k + '|') >= 0; }).length * 1.5);
        genres.forEach(function(g) { if (dcHas('genres') ? String(r.genres).indexOf(',' + g + ',') >= 0 : inGenre[g].has(r.id)) s += 1.5; });
        s += Math.min(3, words.filter(function(w) { return t.indexOf(w) >= 0; }).length) * 2;
        if (!s) return null;
        r.dcScore = s + Math.log(r.loves + 1) / 6 + (skillRank && skillRank.avg[r.id] ? skillRank.avg[r.id] / 4 : 0);
        return r;
    }).filter(Boolean).sort(function(a, b) { return b.dcScore - a.dcScore; }).filter(function(r) {   // 1人の作品ばかりにならないように
        perAuthor[r.author_id] = (perAuthor[r.author_id] || 0) + 1;
        return perAuthor[r.author_id] <= 4;
    }).slice(0, n || 24) };
}

// ===== 一覧の画面（似た作品 / 共有された作品リスト） =====
var dcList = null;   // { kind: 'sim', id } / { kind: 'pub', title, ids }
function dcOpenSimilar(id) { dcList = { kind: 'sim', id: Number(id) }; setMode('list', true); window.scrollTo(0, 0); }
function dcListUrl(title, ids) {
    var p = new URLSearchParams();
    p.set('m', 'li'); if (title) p.set('n', title); p.set('ids', ids.map(function(i) { return i.toString(36); }).join('.'));
    return p;
}
function dcListFromUrl(p) {
    var ids = (p.get('ids') || '').split('.').slice(0, 60).map(function(x) { return /^[0-9a-z]{1,8}$/.test(x) ? parseInt(x, 36) : 0; }).filter(function(n, i, a) { return n > 0 && a.indexOf(n) === i; });
    return { kind: 'pub', title: (p.get('n') || '').slice(0, 40), ids: ids };
}
function dcEnterList() {
    var box = document.getElementById('list-section');
    if (!db || !dcList) return;
    var head = '', rows = [];
    if (dcList.kind === 'sim') {
        var s = dcSimilar(dcList.id, 24);
        rows = s ? s.rows : [];
        head = '<h2>' + esc(dt('似た作品', 'Similar projects')) + '</h2><p class="dc-lead">' + (s ? dt('「', '“') + '<a href="' + esc(projectUrl(s.base.id)) + '" onclick="return cardLink(event)||(goProject(' + Number(s.base.id) + '),false)">' + esc(s.base.title) + '</a>' + dt('」と、技術や題名が近い作品です。', '” shares techniques or title words with these.') : esc(nt('ppNotFound'))) + '</p>';
    } else {
        rows = homeByIds(dcList.ids);
        head = '<h2>' + esc(dcList.title || dt('作品リスト', 'Project list')) + '</h2><p class="dc-lead">' + esc(dt('作品リストです（' + rows.length + '作品）', 'A list of ' + rows.length + ' projects')) + '</p>';
    }
    box.innerHTML = '<button class="back-btn" onclick="dcListBack()">' + esc(nt('back')) + '</button>' + head + (rows.length ? '<div class="project-grid">' + rows.map(cardHTML).join('') + '</div>' : '<div class="status-text">' + esc(t('noResults')) + '</div>');
    loadRatings(box);
}
function dcListBack() { if (history.state && history.state.twc) history.back(); else setMode('browse', true); }
// 保存した作品を、1本のリンクにまとめる（サーバーには何も置かない。作品のIDがリンクに入る）
function dcShareSaved() {
    var ids = savedOrder.slice(0, 60);
    if (!ids.length) { showToast(t('savedEmpty')); return; }
    var name = prompt(dt('リストの名前（リンクを開いた人に見えます）', 'Name for this list (shown to anyone with the link)'), dt('おすすめ作品', 'My picks'));
    if (name === null) return;
    copyLinkText(withLang(siteBase() + '?' + dcListUrl(name.trim().slice(0, 40), ids).toString()));
    if (savedOrder.length > ids.length) showToast(dt('新しいほうから60作品をリンクにしました', 'The link includes your newest 60 projects'));
}

// ===== ログイン前の保存 =====
var DC_SAVES = 'twc_saves_local';
// ログインしたら、この端末の保存をアカウントへ移す。移せた分だけ、端末から消す
async function dcMergeSaves() {
    var left = dcIds(DC_SAVES);
    if (!left.length || !loginUser) return 0;
    var who = loginUser.username, moved = 0;
    while (left.length && loginUser && loginUser.username === who) {
        var id = left[left.length - 1];   // 古いものから入れて、並び順を保つ
        if (!savedSet[id]) {
            try { await apiCall('PUT', '/api/saves/' + id); }
            catch (e) { if (e.status === 404 || e.status === 400) { left.pop(); dcPut(DC_SAVES, left); continue; } break; }
            setSavedLocal(id, true); moved++;
        }
        left.pop(); dcPut(DC_SAVES, left);
    }
    return moved;
}

// ===== 最近見た作品・フォロー =====
var DC_SEEN = 'twc_seen', DC_FOLLOW = 'twc_follow';
function dcFollows(name) { var n = String(name).toLowerCase(); return dcGet(DC_FOLLOW).some(function(x) { return String(x).toLowerCase() === n; }); }
function dcToggleFollow(name) {
    var n = String(name), list = dcGet(DC_FOLLOW).filter(function(x) { return typeof x === 'string'; }), on = dcFollows(n);
    list = list.filter(function(x) { return x.toLowerCase() !== n.toLowerCase(); });
    if (!on) list.unshift(n);
    dcPut(DC_FOLLOW, list.slice(0, 200));
    dcPaintFollow();
    showToast(on ? dt('フォローをやめました', 'Unfollowed') : dt('フォローしました。新しい作品が、ホームに出ます（この端末だけ）', 'Following. New projects appear on Home (this device only)'));
}
function dcPaintFollow() {
    var b = document.getElementById('dc-follow'); if (!b || !profileUser) return;
    var on = dcFollows(profileUser);
    b.textContent = on ? dt('✓ フォロー中', '✓ Following') : dt('＋ フォロー', '+ Follow');
    b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on);
}
function dcClearSeen() { dcPut(DC_SEEN, []); dcPut(DC_PICKS, []); dcRenderMine(); }

// --- あなたへのおすすめ ---
// 保存・★4以上・「どっちがすごい？」で選んだほう・最近見た作品をもとに、似た作品を出す。計算はこの端末の中だけでする
var DC_PICKS = 'twc_picks', dcYouCache = { key: '', rows: [], from: [] };
function dcPicked(id) { dcPut(DC_PICKS, [id].concat(dcIds(DC_PICKS).filter(function(x) { return x !== id; })).slice(0, 40)); }
function dcYouSeeds() {
    var w = {}, add = function(ids, n) { ids.forEach(function(id) { w[id] = (w[id] || 0) + n; }); };
    add(savedOrder.slice(0, 40), 3);
    if (loginUser && myRatings) add(Object.keys(myRatings).filter(function(id) { return myRatings[id] >= 4; }).map(Number), 3);
    add(dcIds(DC_PICKS), 2);
    add(dcIds(DC_SEEN).slice(0, 20), 1);
    if (loginUser && myRatings) Object.keys(myRatings).forEach(function(id) { if (myRatings[id] <= 2) delete w[id]; });
    return w;
}
async function dcForYou() {
    var w = dcYouSeeds(), ids = Object.keys(w).map(Number), day = dcDayNo();
    if (ids.length < 3) return null;
    // 強い手がかりを先に。同じ強さのものは日付で並びを変えて、毎日ちがうおすすめにする
    ids.sort(function(a, b) { return w[b] - w[a] || dcHash(day + ':' + a) - dcHash(day + ':' + b); });
    var seeds = homeByIds(ids.slice(0, 5)), key = day + '|' + seeds.map(function(p) { return p.id; }).join();
    if (dcYouCache.key === key) return dcYouCache;
    var used = {}, by = {}, rows = [], from = [];
    ids.concat(dcIds(DC_SEEN), loginUser && myRatings ? Object.keys(myRatings).map(Number) : [], savedOrder).forEach(function(id) { used[id] = 1; });
    var lists = [], rest = function() { return new Promise(function(ok) { setTimeout(ok, 0); }); };
    var pool = queryAll('SELECT * FROM projects WHERE ' + dcGoodCond());
    for (var i = 0; i < seeds.length; i++) { await rest(); lists.push(dcSimilar(seeds[i].id, 24, pool).rows); }   // 1作品ごとに手を止めて、画面を固めない
    for (var k = 0; k < 24 && rows.length < HOME_N; k++) lists.forEach(function(l, i) {   // 手がかりごとに、順番に1つずつ取る
        var r = l[k], me = loginUser && r && r.author_username.toLowerCase() === loginUser.username.toLowerCase();
        if (!r || me || used[r.id] || (by[r.author_id] || 0) >= 2 || rows.length >= HOME_N) return;
        used[r.id] = 1; by[r.author_id] = (by[r.author_id] || 0) + 1; rows.push(r);
        if (from.indexOf(seeds[i]) < 0) from.push(seeds[i]);
    });
    return dcYouCache = { key: key, rows: rows, from: from };
}
async function dcYouPaint() {
    try { await loadMyRatings(); } catch (e) {}
    await new Promise(function(ok) { setTimeout(ok, 60); });   // 先にホームを見せてから計算する
    var box = document.getElementById('home-you'); if (!box || !db || currentMode !== 'home') return;
    var y = await dcForYou();
    if (!box.isConnected) return;   // 待っている間に、ホームが描き直された
    if (!y || y.rows.length < 4) { box.innerHTML = ''; return; }
    var names = y.from.slice(0, 2).map(function(p) { return dt('「', '“') + (p.title.length > 26 ? p.title.slice(0, 25) + '…' : p.title) + dt('」', '”'); }).join(dt('', ', '));
    box.innerHTML = homeSec('home-you-sec', dt('あなたへのおすすめ', 'For you'), y.rows, '').replace('<div class="project-grid">', function() { return '<p class="dc-lead">' + esc(dt(names + 'など、保存・評価・閲覧した作品に近いものです。', 'Close to ' + names + ' and other projects you saved, rated or viewed.')) + '</p><div class="project-grid">'; });
    loadRatings(box);
}
function dcRenderMine() {
    var box = document.getElementById('home-mine'); if (!box || !db) return;
    var html = '', fol = dcGet(DC_FOLLOW).filter(function(x) { return typeof x === 'string' && /^[A-Za-z0-9_-]{1,30}$/.test(x); }).slice(0, 200);
    var seen = homeByIds(dcIds(DC_SEEN).slice(0, 12));
    if (seen.length) html += '<div class="home-sec" id="home-seen"><div class="home-sec-head"><h2>' + esc(dt('最近見た作品', 'Recently viewed')) + '</h2><div class="spacer"></div><button class="home-more" onclick="dcClearSeen()">' + esc(dt('履歴を消す', 'Clear')) + '</button></div><div class="project-grid">' + seen.map(cardHTML).join('') + '</div></div>';
    if (fol.length) {
        var rows = queryAll('SELECT * FROM projects WHERE author_username COLLATE NOCASE IN (' + fol.map(function() { return '?'; }).join(',') + ') ' + orderByClause('newest') + ' LIMIT ' + HOME_N, fol);
        if (rows.length) html += homeSec('home-follow', dt('フォロー中の人の新しい作品', 'New from people you follow'), rows, '');
    }
    box.innerHTML = '<div id="home-you"></div>' + html;
    if (html) loadRatings(box);
    dcYouPaint();
}

// ===== ホーム =====
function dcRenderHome() {
    var g = document.getElementById('home-genres');
    if (g) g.innerHTML = Object.keys(window.TWC_GENRE_RULES || {}).map(function(k) { return '<button type="button" class="filter-chip" data-genre="' + k + '" onclick="browseGenre(this.dataset.genre)">' + esc(nt('g_' + k)) + '</button>'; }).join('');
    var box = document.getElementById('home-today'), p = dcToday();
    if (box) box.innerHTML = (p ? '<div class="dc-today"><a class="dc-today-pic" href="' + esc(projectUrl(p.id)) + '" onclick="return cardLink(event)||(goProject(' + Number(p.id) + '),false)"><img alt="' + esc(p.title) + '" src="https://cdn2.scratch.mit.edu/get_image/project/' + Number(p.id) + '_480x360.png"></a>' +
        '<div class="dc-today-txt"><small>' + esc(dt('今日の1作品', 'Project of the day')) + '</small><b>' + esc(p.title) + '</b><span>by ' + esc(p.author_username) + '</span><span>' + statHTML(p.loves) + '</span>' +
        '<div class="dc-btns"><button type="button" class="dc-btn" onclick="goProject(' + Number(p.id) + ')">' + esc(dt('見てみる', 'Open')) + '</button>' + (apiEnabled() ? '<button type="button" class="dc-btn line" onclick="dcRateToday(event)">' + esc(t('rateCta')) + '</button>' : '') + '<button type="button" class="dc-btn line" onclick="dcPast()">' + esc(dt('これまでの7日', 'Last 7 days')) + '</button></div></div></div>' : '') +
        '<div class="dc-play-row">' + [['duel', dt('どっちがすごい？', 'Which is better?')], ['idea', dt('お題ガチャ', 'Idea dice')], ['map', dt('技術マップ', 'Skill map')]].map(function(x) { return '<button type="button" onclick="dcPlay(\'' + x[0] + '\')">' + dcIco(x[0], 24) + esc(x[1]) + '</button>'; }).join('') + '</div>';
    dcRenderMine();
    dcLangHint();
    dcNudge();
}
function dcRateToday(ev) { var p = dcToday(); if (!p) return; openRate(p.id, ev); document.getElementById('rate-project-title').innerText = p.title; }
// 前からあるけれど、最近このサイトに収録された作品
function dcLateRows() {
    if (!dcHas('added') || !dcHas('shared')) return [];
    var today = Math.floor(Date.now() / 864e5);
    return queryAll('SELECT * FROM projects WHERE ' + dcGoodCond() + ' AND added > ' + (today - 30) + ' AND shared < added - 14 ORDER BY loves DESC LIMIT ' + HOME_N);
}
// 日本語以外のブラウザで初めて来た人に、英語の表示があることを知らせる（勝手には切り替えない）
function dcLangHint() {
    var box = document.getElementById('lang-hint'); if (!box) return;
    var need = false;
    try { need = currentLang === 'ja' && !localStorage.getItem('lang_pref') && !/^ja/i.test(navigator.language || 'ja'); } catch (e) {}
    box.innerHTML = need ? '<span lang="en">This site is available in English.</span><button type="button" class="dc-btn" lang="en" onclick="setLang(\'en\')">View in English</button><button type="button" class="dc-btn line" onclick="setLang(\'ja\')">日本語のまま</button>' : '';
    box.style.display = need ? '' : 'none';
}

// ===== あそぶ =====
var dcTab = 'duel';
function dcPlay(tab) { dcTab = tab; setMode('play', true); window.scrollTo(0, 0); }
function dcEnterPlay() {
    var box = document.getElementById('play-section'); if (!box || !db) return;
    dcStopDuel();
    box.innerHTML = '<div class="rank-toggle dc-tabs">' + [['duel', dt('どっちがすごい？', 'Which is better?')], ['idea', dt('お題ガチャ', 'Idea dice')], ['map', dt('技術マップ', 'Skill map')]].map(function(x) { return '<button type="button" class="' + (dcTab === x[0] ? 'active' : '') + '" aria-pressed="' + (dcTab === x[0]) + '" onclick="dcPlay(\'' + x[0] + '\')">' + esc(x[1]) + '</button>'; }).join('') + '</div><div id="dc-body"></div>';
    if (dcTab === 'idea') dcIdeaPaint(); else if (dcTab === 'map') dcMapPaint(); else { if (dcDuelFree && !dcDuel) dcDuelNew(); else dcDuelPaint(); if (!dcDuelFree && dcDay && !dcDay.show && dcDay.i >= dcDay.pairs.length && !dcDay.fresh) { dcDay.fresh = true; dcDailyRefresh(); } }
}
function dcLeavePlay() { dcStopDuel(); }

// --- 今日の1作品: 日本時間の日付で決まるので、みんなに同じ作品が出る ---
function dcHash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822519); return (h ^ h >>> 13) >>> 0; }
function dcPast() {
    var d = Math.floor((Date.now() + 9 * 36e5) / 864e5), ids = [];
    for (var i = 1; i <= 7; i++) { var p = dcToday(d - i); if (p && ids.indexOf(p.id) < 0) ids.push(p.id); }
    dcList = { kind: 'pub', title: dt('今日の1作品 これまでの7日', 'Project of the day: last 7 days'), ids: ids };
    setMode('list', true); window.scrollTo(0, 0);
}
function dcToday(day) {
    if (!db) return null;
    day = day || Math.floor((Date.now() + 9 * 36e5) / 864e5);
    // 作品ごとの番号が一番大きいものを選ぶ。こうすると、候補が少し増減しても、その日の作品はほとんど変わらない
    var cond = dcGoodCond().replace(homeLowCond() + ' AND ', ''), best = null, top = -1;
    queryAll('SELECT id FROM projects WHERE ' + cond + ' AND loves >= 30 AND ' + dcTechSql()).forEach(function(r) { var h = dcHash(day + ':' + r.id); if (h > top) { top = h; best = r.id; } });
    return best ? queryOne('SELECT * FROM projects WHERE id = ' + best) : null;
}

// --- どっちがすごい？ ---
//   今日の5番: 日付で決まる5組。みんなが同じ組を選ぶので、選んだあとに「みんなの選択」が見られる
//   自由に選ぶ: ジャンルを決めて、勝ち残りで5回
// 結果はチャットのサーバー（duel.mjs）が集める。ログインした人の分は、ランキングの「対戦」に入る。サーバーが使えないときも、遊ぶことはできる
var DC_ROUNDS = 5, DC_DAILY = 'twc_duel_day', DC_TOP = 'twc_duel_top';
var dcDuel = null;        // 自由に選ぶ: { g, rows, i, king, done }
var dcDuelFree = false;
var dcDay = null;         // 今日の5番: { day, pairs: [[作品, 作品]], i, got: [{ a, b, pick, ca, cb }], wait }
function dcDayNo() { var d = new Date(Date.now() + 9 * 36e5); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); }
function dcDev() {   // ログインしていない人の、2回目を数えないための番号（この端末で作った乱数）
    try { var v = localStorage.getItem('twc_dev'); if (!/^[a-f0-9]{32}$/.test(v || '')) { v = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); localStorage.setItem('twc_dev', v); } return v; } catch (e) { return ''; }
}
async function dcVote(a, b, pick, day) {
    if (!TWC_CHAT_API || (!day && !loginUser)) return null;
    try {
        var r = await fetch(TWC_CHAT_API + '/api/collab/duel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: a, b: b, pick: pick, day: day, tok: loginUser ? loginUser.token : undefined, dev: loginUser ? undefined : dcDev() }), signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined });
        return r.ok ? await r.json() : null;
    } catch (e) { return null; }
}
// 今日の5組。ジャンルを日付で選び、その中から日付と作品の番号で1組を決める（計算だけなので、みんな同じになる）
function dcDailyPairs(day) {
    var used = {}, out = [], cond = dcGoodCond().replace(homeLowCond() + ' AND ', '');
    ['3d', 'physics', 'render', 'algorithm', 'math', 'engine', 'tool', 'ai'].sort(function(x, y) { return dcHash(day + x) - dcHash(day + y); }).forEach(function(g) {
        if (out.length >= DC_ROUNDS) return;
        var rows = queryAll('SELECT * FROM projects WHERE ' + cond + ' AND loves >= 10 AND id IN (' + dcGenreSql(g, []) + ')').filter(function(r) { return !used[r.author_id]; });
        rows.forEach(function(r) { r.h = dcHash(day + ':' + g + ':' + r.id); });
        rows.sort(function(x, y) { return y.h - x.h; });
        var a = rows[0], other = rows.filter(function(r) { return a && r.author_id !== a.author_id; });
        // 人気の近い作品どうしにする（いいねが5倍以上ちがう組は、なるべくさける）
        var b = other.filter(function(r) { return r.loves <= a.loves * 5 && a.loves <= r.loves * 5; })[0] || other[0];
        if (!b) return;
        used[a.author_id] = used[b.author_id] = 1;
        out.push([a, b]);
    });
    return out;
}
function dcDailyLoad() {
    var day = dcDayNo();
    if (dcDay && dcDay.day === day) return;
    var memo = null; try { memo = JSON.parse(localStorage.getItem(DC_DAILY) || 'null'); } catch (e) {}
    dcDay = { day: day, got: memo && memo.day === day && Array.isArray(memo.got) ? memo.got : [], pairs: dcDailyPairs(day), wait: false };
    dcDay.got.forEach(function(x, i) {   // 途中でデータが新しくなっても、選んだ組はそのまま見せる
        var two = homeByIds([x.a, x.b]); if (two.length === 2) dcDay.pairs[i] = two;
    });
    dcDay.i = Math.min(dcDay.got.length, dcDay.pairs.length);
}
function dcDailySave() { try { localStorage.setItem(DC_DAILY, JSON.stringify({ day: dcDay.day, got: dcDay.got })); } catch (e) {} }
function dcDuelMode(free) { dcDuelFree = free; if (free && !dcDuel) dcDuelNew(); else dcDuelPaint(); window.scrollTo(0, 0); }
function dcDuelTabs() {
    return '<div class="dc-seg" role="group">' + [[false, dt('今日の5番', 'Today’s five')], [true, dt('自由に選ぶ', 'Free play')]].map(function(x) { return '<button type="button" aria-pressed="' + (dcDuelFree === x[0]) + '" onclick="dcDuelMode(' + x[0] + ')">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
}
function dcDuelCard(p, o) {
    o = o || {};
    return '<div class="dc-duel-card' + (o.mine ? ' mine' : '') + '"><div class="dc-duel-pic" data-id="' + Number(p.id) + '"><img alt="" src="https://cdn2.scratch.mit.edu/get_image/project/' + Number(p.id) + '_480x360.png"><button type="button" class="dc-run" onclick="dcDuelRun(' + Number(p.id) + ')">' + dcIco('play', 16) + esc(dt('動かす', 'Run')) + '</button></div>' +
        '<b>' + esc(p.title) + '</b><span>by ' + esc(p.author_username) + '</span>' + (o.end || '<button type="button" class="dc-btn" onclick="' + (o.fn || 'dcDuelWin') + '(' + Number(p.id) + ')">' + esc(dt('こっち！', 'This one!')) + '</button>') + '</div>';
}
function dcShare(x, side) {   // その作品を選んだ人の割合。だれも数えられていなければ null
    var n = x.ca + x.cb; return n ? Math.round((side === 'a' ? x.ca : x.cb) / n * 100) : null;
}
function dcShareBar(x, side) {
    var s = dcShare(x, side), mine = x.pick === x[side];
    if (s === null) return '<div class="dc-share">' + (mine ? '<em>' + esc(dt('あなたの選択', 'Your pick')) + '</em>' : '') + '</div>';
    return '<div class="dc-share"><div><i style="width:' + s + '%"></i></div><b>' + s + '%</b>' + (mine ? '<em>' + esc(dt('あなたの選択', 'Your pick')) + '</em>' : '') + '</div>';
}
function dcDuelPaint() {
    var box = document.getElementById('dc-body'); if (!box) return;
    dcStopDuel();
    if (dcDuelFree) { if (dcDuel) dcFreePaint(box); return; }
    dcDailyLoad();
    var d = dcDay;
    if (!d.pairs.length) { box.innerHTML = dcDuelTabs() + '<div class="status-text">' + esc(t('noResults')) + '</div>'; return; }
    if (d.i >= d.pairs.length && !d.show) { dcDailyEnd(box); return; }
    var i = d.show ? d.i - 1 : d.i, two = d.pairs[i], x = d.show && d.got[i], n = x ? x.ca + x.cb : 0;
    box.innerHTML = dcDuelTabs() + '<p class="dc-lead">' + esc(x ? n > 1 ? dt(n + '人の選択です', 'Picks from ' + n + ' people') : n === 1 ? dt('あなたが最初の1人です', 'You are the first to pick') : dt('みんなの選択を読み込めませんでした', 'Could not load what others picked') : dt('技術がすごいと思うほうを選んでください', 'Pick the one with more impressive technique')) + ' <b>' + (i + 1) + ' / ' + d.pairs.length + '</b></p>' +
        '<div class="dc-duel">' + two.map(function(p, k) { var side = x && (p.id === x.a ? 'a' : 'b'); return dcDuelCard(p, { fn: 'dcDailyPick', mine: x && x.pick === p.id, end: x ? dcShareBar(x, side) : '' }); }).join('<i aria-hidden="true">VS</i>') + '</div>' +
        (x ? '<div class="dc-btns dc-next"><button type="button" class="dc-btn" onclick="dcDailyNext()">' + esc(d.i >= d.pairs.length ? dt('結果を見る', 'See results') : dt('次の組へ', 'Next pair')) + '</button></div>' : '<p class="dc-note">' + esc(dt('5組は毎日変わります。みんな同じ組を選ぶので、選んだあとに、みんなの選択が見られます。', 'Five new pairs every day. Everyone gets the same ones, so you can compare after you pick.')) + '</p>');
}
async function dcDailyPick(id) {
    var d = dcDay; if (!d || d.wait || d.show || d.i >= d.pairs.length) return;
    var two = d.pairs[d.i], x = { a: two[0].id, b: two[1].id, pick: id, ca: 0, cb: 0 };
    d.wait = true;
    document.querySelectorAll('.dc-duel-card .dc-btn').forEach(function(b) { b.disabled = true; });
    var r = await dcVote(x.a, x.b, id, d.day);
    d.wait = false;
    if (r) { x.ca = r.a; x.cb = r.b; }
    d.got[d.i++] = x; d.show = true;
    dcPicked(id);
    dcDailySave();
    if (currentMode === 'play' && dcTab === 'duel' && !dcDuelFree) { dcDuelPaint(); var nx = document.querySelector('.dc-next .dc-btn'); if (nx) nx.focus({ preventScroll: true }); }
}
function dcDailyNext() { dcDay.show = false; dcDuelPaint(); window.scrollTo(0, 0); if (dcDay.i >= dcDay.pairs.length) dcDailyRefresh(); }
// 終わった日に開き直したときも、いまの人数にする
async function dcDailyRefresh() {
    var d = dcDay; if (!TWC_CHAT_API || !d) return;
    try {
        var r = await (await fetch(TWC_CHAT_API + '/api/collab/duel?day=' + d.day)).json();
        (r.pairs || []).forEach(function(p) { d.got.forEach(function(x) { if (Math.min(x.a, x.b) === p[0] && Math.max(x.a, x.b) === p[1]) { x.ca = x.a === p[0] ? p[2] : p[3]; x.cb = x.a === p[0] ? p[3] : p[2]; } }); });
        dcDailySave();
    } catch (e) { return; }
    if (dcDay === d && currentMode === 'play' && dcTab === 'duel' && !dcDuelFree && !d.show && d.i >= d.pairs.length) dcDuelPaint();
}
function dcDailySame() {   // みんなと同じほうを選んだ数。同じ人数なら、どちらでも「同じ」
    var k = dcDay.got.filter(function(x) { return x.ca + x.cb > 1; });
    return { n: k.length, same: k.filter(function(x) { return x.pick === x.a ? x.ca >= x.cb : x.cb >= x.ca; }).length };
}
function dcDailyEnd(box) {
    var d = dcDay, s = dcDailySame();
    box.innerHTML = dcDuelTabs() + '<h2 class="dc-h">' + dcIco('win', 24) + esc(s.n ? dt('みんなと同じ: ' + s.same + ' / ' + s.n, 'Same as most people: ' + s.same + ' / ' + s.n) : dt('今日の5番、おわり', 'That’s today’s five')) + '</h2>' +
        '<p class="dc-lead">' + esc(dt('明日は新しい5組です。', 'Five new pairs tomorrow.')) + '</p>' +
        '<div class="dc-results">' + d.got.map(function(x, i) {
            return '<div class="dc-result">' + (d.pairs[i] || []).map(function(p) { var side = p.id === x.a ? 'a' : 'b'; return '<div class="' + (x.pick === p.id ? 'mine' : '') + '"><a href="' + esc(projectUrl(p.id)) + '" onclick="return cardLink(event)||(goProject(' + Number(p.id) + '),false)"><img alt="" loading="lazy" src="https://cdn2.scratch.mit.edu/get_image/project/' + Number(p.id) + '_480x360.png"><b>' + esc(p.title) + '</b></a>' + dcShareBar(x, side) + (apiEnabled() ? '<div class="project-rating" data-rate-id="' + Number(p.id) + '" onclick="openRate(' + Number(p.id) + ',event)"></div>' : '') + '</div>'; }).join('') + '</div>';
        }).join('') + '</div>' +
        (loginUser ? '' : '<div class="dc-hint"><span>' + esc(dt('ログインすると、選んだ結果がランキングの「対戦」にも入ります。', 'Log in and your picks also count toward the Matchups ranking.')) + '</span><button type="button" class="dc-btn" onclick="openLogin()">' + esc(t('loginBtn')) + '</button></div>') +
        '<div class="dc-btns"><button type="button" class="dc-btn" onclick="dcDuelMode(true)">' + esc(dt('自由に選ぶ', 'Free play')) + '</button><button type="button" class="dc-btn line" onclick="dcGoDuelRank()">' + esc(dt('対戦ランキング', 'Matchups ranking')) + '</button><button type="button" class="dc-btn line" onclick="dcDailyCopy()">' + esc(dt('結果をコピー', 'Copy result')) + '</button></div>';
    loadRatings(box);
}
function dcDailyCopy() {
    var s = dcDailySame(), d = String(dcDay.day), when = Number(d.slice(4, 6)) + '/' + Number(d.slice(6));
    var text = dt('どっちがすごい？ 今日の5番（' + when + '）' + (s.n ? ' みんなと同じ ' + s.same + '/' + s.n : ''), 'Which is better? Today’s five (' + when + ')' + (s.n ? ' same as most people ' + s.same + '/' + s.n : ''));
    copyLinkText(text + '\n' + withLang(siteBase() + '?m=y&tab=duel'));
}
function dcGoDuelRank() { rankPeriod = 'duel'; setMode('rank', true); window.scrollTo(0, 0); }

// 自由に選ぶ: 勝ち残り。最後に、見比べた作品を評価できる
function dcDuelNew(g) {
    var all = ['3d', 'physics', 'render', 'algorithm', 'math', 'engine', 'tool'];
    g = g || (dcDuel && dcDuel.g) || all[Math.floor(Math.random() * all.length)];
    var me = loginUser ? String(loginUser.username).toLowerCase() : '';
    var rows = queryAll('SELECT * FROM projects WHERE ' + dcGoodCond() + ' AND loves >= 3 AND id IN (' + dcGenreSql(g, genreIdCache[g]) + ') ORDER BY RANDOM() LIMIT 80'), used = {};
    rows = rows.filter(function(r) { if (used[r.author_id] || String(r.author_username).toLowerCase() === me) return false; used[r.author_id] = 1; return true; });   // 同じ作者どうしにしない。自分の作品は出さない
    // 評価の少ない作品を先に出す（評価が集まるように）
    var cnt = function(r) { return skillRank && skillRank.cnt[r.id] || 0; };
    rows = dcShuffle(rows.sort(function(a, b) { return cnt(a) - cnt(b); }).slice(0, DC_ROUNDS + 1));
    dcDuel = { g: g, rows: rows, i: 1, king: rows[0], done: rows.length < 2 };
    dcDuelPaint();
}
function dcFreePaint(box) {
    var d = dcDuel, sel = dcDuelTabs() + '<label class="dc-sel">' + esc(nt('genreTitle').split(/[（(]/)[0]) + ' <select class="sort-select" onchange="dcDuelNew(this.value)">' + Object.keys(window.TWC_GENRE_RULES || {}).map(function(k) { return '<option value="' + k + '"' + (k === d.g ? ' selected' : '') + '>' + esc(nt('g_' + k)) + '</option>'; }).join('') + '</select></label>';
    if (d.done) {
        box.innerHTML = sel + (d.rows.length < 2 ? '<div class="status-text">' + esc(t('noResults')) + '</div>' :
            '<h2 class="dc-h">' + dcIco('win', 24) + esc(d.king.title) + '</h2><p class="dc-lead">' + esc(dt('あなたが選んだ、いちばんの作品です。見比べた作品の技術力も評価してみませんか？', 'Your winner! Now rate the projects you compared.')) + '</p><div class="dc-btns"><button type="button" class="dc-btn" onclick="dcDuelNew()">' + esc(dt('もう1回', 'Play again')) + '</button><button type="button" class="dc-btn line" onclick="dcGoDuelRank()">' + esc(dt('対戦ランキング', 'Matchups ranking')) + '</button></div>' +
            '<div class="project-grid">' + [d.king].concat(d.rows.filter(function(r) { return r !== d.king; })).map(cardHTML).join('') + '</div>');
        loadRatings(box);
        return;
    }
    box.innerHTML = sel + '<p class="dc-lead">' + esc(dt('技術がすごいと思うほうを選んでください（' + d.i + ' / ' + (d.rows.length - 1) + '）', 'Pick the one with more impressive technique (' + d.i + ' / ' + (d.rows.length - 1) + ')')) + '</p><div class="dc-duel">' + dcDuelCard(d.king) + '<i aria-hidden="true">VS</i>' + dcDuelCard(d.rows[d.i]) + '</div><p class="dc-note">' + esc(loginUser ? dt('選んだ結果は、ランキングの「対戦」に入ります。だれが選んだかは出しません。', 'Your picks count toward the Matchups ranking. Nobody sees who picked what.') : dt('ログインすると、選んだ結果がランキングの「対戦」に入ります。今は記録されません。', 'Log in to make your picks count toward the Matchups ranking. They are not recorded now.')) + '</p>';
}
function dcDuelWin(id) {
    var d = dcDuel; if (!d || d.done) return;
    dcVote(d.king.id, d.rows[d.i].id, id, 0);   // 返事は待たない
    dcPicked(id);
    if (d.rows[d.i].id === id) d.king = d.rows[d.i];
    if (++d.i >= d.rows.length) d.done = true;
    dcDuelPaint();
    window.scrollTo(0, 0);
}
function dcStopDuel() { document.querySelectorAll('.dc-duel-pic iframe').forEach(function(f) { f.parentNode.classList.remove('run'); f.remove(); }); }
function dcDuelRun(id) {
    dcStopDuel();   // 2つ同時に動かすと重いので、片方だけ
    var pic = document.querySelector('.dc-duel-pic[data-id="' + Number(id) + '"]'); if (!pic) return;
    pic.classList.add('run'); pic.appendChild(bfEmbedFrame(id, { autoplay: true }));
}
// 対戦ランキング。{ id, win, lose, s }
async function dcDuelRanks() {
    var r = await fetch(TWC_CHAT_API + '/api/collab/duel');
    if (!r.ok) throw new Error(t('skillErr'));
    var list = (await r.json()).ranks || [];
    try { localStorage.setItem(DC_TOP, JSON.stringify({ at: Date.now(), ids: list.filter(function(x) { return x.s >= 60; }).slice(0, 60).map(function(x) { return x.id; }) })); } catch (e) {}
    return list;
}
// 対戦で強い作品。おすすめとショートに、少し多めに出す。取りに行くのは6時間に1回まで
function dcDuelTop() {
    var m = null; try { m = JSON.parse(localStorage.getItem(DC_TOP) || 'null'); } catch (e) {}
    if (TWC_CHAT_API && (!m || !(Date.now() - m.at < 6 * 36e5)) && !dcDuelTop.busy) { dcDuelTop.busy = true; dcDuelRanks().catch(function() {}); }
    return m && Array.isArray(m.ids) ? m.ids.filter(Number.isInteger) : [];
}
function dcRankNote() {
    return '<div class="status-text">' + esc(dt('「どっちがすごい？」で、ログインした人が選んだ結果です。3回以上対戦し、2人以上が選んだ作品が入ります。数字は、平均的な作品と当たったときに選ばれる見込みです。', 'Based on picks by logged-in people in “Which is better?”. Projects need at least 3 matchups and 2 voters. The percentage is the chance of beating an average project.')) + '</div><div class="dc-btns dc-rank-play"><button type="button" class="dc-btn" onclick="dcPlay(\'duel\')">' + esc(dt('どっちがすごい？で選ぶ', 'Play “Which is better?”')) + '</button></div>';
}

// --- お題ガチャ ---
var DC_THEME = [['魚眼カメラ', 'fisheye camera'], ['水の中', 'underwater'], ['宇宙', 'space'], ['夜の街', 'a city at night'], ['時計', 'a clock'], ['雪', 'snow'], ['花火', 'fireworks'], ['電車', 'trains'], ['迷いこんだ森', 'a strange forest'], ['ミニチュア', 'a miniature world'], ['音に合わせて動く', 'reacting to sound'], ['巨大な生きもの', 'a giant creature'], ['古いゲーム機', 'a retro console'], ['虫めがね', 'a magnifying glass'], ['重力が逆', 'reversed gravity'], ['1色だけ', 'a single color']];
var DC_RULE = [['100ブロック以内', 'within 100 blocks'], ['ペンだけで', 'pen only'], ['スプライト1つで', 'one sprite only'], ['クローンなし', 'no clones'], ['30分で作る', 'in 30 minutes'], ['マウスだけで操作', 'mouse only'], ['ターボモードなしで30fps', '30 fps without turbo mode'], ['リスト1つまで', 'one list at most'], ['だれかと共同編集で', 'together with a friend'], ['しばりなし', 'no limits']];
var DC_TECHS = ['パーリンノイズ', 'レイキャスト', 'レイマーチング', '三角形塗り', 'テクスチャ', 'シェーダー', '物理演算', '流体', '布', '経路探索', 'ライフゲーム', 'フラクタル', '迷路生成', '逆運動学', 'ベジェ曲線', 'ボクセル', '地形生成', 'ニューラルネットワーク', 'マルチプレイ', 'レイトレーシング'];
var dcIdea = null, dcIdeaFit = false;   // dcIdeaFit: 技術マップの「次の技術」から引く
function dcRand(a, not) { var i; do { i = Math.floor(Math.random() * a.length); } while (a.length > 1 && i === not); return i; }
function dcIdeaRoll(k) {
    var n = dcIdea || { a: '', b: -1, c: -1 }, techs = dcIdeaFit ? dcMapNext().map(function(x) { return x[0]; }) : DC_TECHS;
    if (!techs.length) techs = DC_TECHS;
    dcIdea = { a: !k || k === 'a' ? techs[dcRand(techs, techs.indexOf(n.a))] : n.a, b: !k || k === 'b' ? dcRand(DC_THEME, n.b) : n.b, c: !k || k === 'c' ? dcRand(DC_RULE, n.c) : n.c };
    dcIdeaPaint();
}
function dcIdeaParts() {
    var g = window.TWC_TERMS && TWC_TERMS.group(dcIdea.a), en = currentLang === 'en' ? 1 : 0;
    return [g ? TWC_TERMS.label(g, !!en) : dcIdea.a, DC_THEME[dcIdea.b][en], DC_RULE[dcIdea.c][en]];
}
function dcIdeaPaint() {
    var box = document.getElementById('dc-body'); if (!box) return;
    if (!dcIdea) { dcIdeaRoll(); return; }
    var x = dcIdeaParts(), lab = [dt('技術', 'Technique'), dt('テーマ', 'Theme'), dt('しばり', 'Rule')];
    box.innerHTML = '<div class="dc-seg" role="group">' + [[false, dt('おまかせ', 'Anything')], [true, dt('次の技術から', 'My next skills')]].map(function(m) { return '<button type="button" aria-pressed="' + (dcIdeaFit === m[0]) + '" onclick="dcIdeaSet(' + m[0] + ')">' + esc(m[1]) + '</button>'; }).join('') + '</div><p class="dc-lead">' + esc(dcIdeaFit ? dt('技術マップでまだチェックしていない、次の技術から引きます。', 'Drawn from the next unchecked steps on your skill map.') : dt('作るものに迷ったら。カードを押すと、そこだけ引き直します。', 'Stuck for ideas? Tap a card to reroll just that one.')) + '</p><div class="dc-idea">' + x.map(function(v, i) { return '<button type="button" onclick="dcIdeaRoll(\'' + 'abc'[i] + '\')"><small>' + esc(lab[i]) + '</small><b>' + esc(v) + '</b></button>'; }).join('<i aria-hidden="true">×</i>') + '</div>' +
        '<div class="dc-btns">' + (apiEnabled() ? '<button type="button" class="dc-btn" onclick="dcIdeaMake()">' + esc(dt('これを作る', 'Make this')) + '</button>' : '') + '<button type="button" class="dc-btn line" onclick="dcIdeaRoll()">' + dcIco('idea') + esc(dt('全部引き直す', 'Roll all')) + '</button><button type="button" class="dc-btn line" onclick="dcIdeaChat()">' + esc(dt('チャットに書く', 'Post to chat')) + '</button><button type="button" class="dc-btn line" data-w="' + esc(x[0]) + '" onclick="gdFind(this.dataset.w)">' + esc(dt('解説を探す', 'Find guides')) + '</button></div>' +
        (apiEnabled() ? '<p class="dc-hint">' + esc(dt('「これを作る」を押すと、「私の作品・進捗」の下書きになります。まだ投稿はされません。', '“Make this” fills in a draft in My projects. Nothing is posted yet.')) + '</p>' : '') + dcExamples(x[0]);
    loadRatings(box);
}
function dcIdeaSet(fit) { dcIdeaFit = fit; dcIdeaRoll('a'); }
// お題を、そのまま「私の作品・進捗」の下書きにする（作るボタンは本人が押す）
function dcIdeaMake() {
    if (!loginUser) { openLogin(); return; }
    var x = dcIdeaParts();
    setChatRoom('progress'); setMode('chat', true);
    pgFormOpen('thread');
    if (!pgForm) return;
    pgForm.title = dt(x[1] + 'の' + x[0], x[0] + ': ' + x[1]).slice(0, 60);
    pgForm.desc = dt('お題ガチャで出た「' + x[0] + '」×「' + x[1] + '」×「' + x[2] + '」に挑戦中。', 'Working on an idea dice prompt: ' + x.join(' × '));
    pgFormPaint();
}
// 送信はしない。入力欄に入れるだけ
function dcIdeaChat() {
    var x = dcIdeaParts(), text = dt('お題ガチャ: 「' + x[0] + '」×「' + x[1] + '」×「' + x[2] + '」', 'Idea dice: ' + x.join(' × '));
    if (chatRoom === 'collab' && !coIn()) setChatRoom('general');
    setMode('chat', true);
    if (!loginUser) { openLogin(); return; }
    var ta = document.getElementById('chat-text');
    if (ta) { ta.value = (ta.value ? ta.value + '\n' : '') + text; ta.focus(); }
}

// --- 技術マップ ---
var DC_MAP = [
    [['絵を描く', 'Drawing'], ['三角形塗り', 'ペンで三角形をすき間なく塗る。3Dの土台になる', 'Fill a triangle with the pen. The base of most 3D'], ['ラスタライズ', '図形を点や線の集まりに分けて、画面に出す', 'Turn shapes into pixels or lines on screen'], ['テクスチャ', '面に画像を貼る。奥行きの補正が山場', 'Put images on surfaces, with perspective correction'], ['シェーダー', '点ごとに色を計算して、光や質感を出す', 'Compute each pixel’s color for light and material']],
    [['3Dを見せる', 'Showing 3D'], ['レイキャスト', '視点から線を飛ばして、壁までの距離で描く', 'Cast rays and draw walls by distance'], ['3Dエンジン', '点を回転・投影して、立体を組み立てる', 'Rotate and project points to build solid scenes'], ['レイマーチング', '距離の式を使って、なめらかな形を描く', 'March along rays using distance functions'], ['レイトレーシング', '光の道筋をたどって、影や反射を出す', 'Trace light paths for shadows and reflections']],
    [['物を動かす', 'Motion'], ['当たり判定', 'ぶつかったかどうかを、座標の計算で調べる', 'Detect contact by calculation'], ['物理演算', '速度・重力・反発で、物らしく動かす', 'Velocity, gravity and bounce'], ['布', '点をひもでつないで、布やロープを作る', 'Connect points to simulate cloth and rope'], ['流体', '水や煙の流れを計算する', 'Compute flowing water and smoke']],
    [['世界を作る', 'World building'], ['迷路生成', 'ルールにそって、毎回ちがう迷路を作る', 'Generate a new maze every time'], ['パーリンノイズ', 'なめらかな乱数。山や雲のもとになる', 'Smooth randomness for hills and clouds'], ['地形生成', 'ノイズを高さにして、広い地形を作る', 'Turn noise into terrain'], ['ボクセル', '立方体を並べて、掘ったり置いたりできる世界にする', 'Worlds made of cubes']],
    [['考えさせる', 'Thinking'], ['並べ替え', '並べる順番と速さを考える、最初の一歩', 'The first step into efficient algorithms'], ['経路探索', '障害物をよけて、最短の道を見つける', 'Find the shortest path around obstacles'], ['ライフゲーム', '簡単なルールから、複雑な動きが生まれる', 'Complex behavior from simple rules'], ['ニューラルネットワーク', '例から学んで、答えを出せるようにする', 'Learn from examples']]
];
var DC_DONE = 'twc_map_done';
function dcMapCount(w) {
    var c = buildWhere('title', w, '', '', '', null, null, dcSearchWords(w, 'title'));
    return queryOne('SELECT COUNT(*) AS c FROM projects ' + c.where, c.params).c;
}
// それぞれの道の、まだチェックしていない最初の技術。進んでいる道を先にする
function dcMapNext() {
    var done = dcGet(DC_DONE);
    return DC_MAP.map(function(path) {
        var s = path.slice(1).filter(function(x) { return done.indexOf(x[0]) < 0; });
        return s.length ? { s: s[0], n: path.length - 1 - s.length } : null;
    }).filter(Boolean).sort(function(a, b) { return b.n - a.n; }).map(function(x) { return x.s; });
}
function dcTechName(k) { var g = window.TWC_TERMS && TWC_TERMS.group(k); return g ? TWC_TERMS.label(g, currentLang === 'en') : k; }
// その技術のお手本（いいねの多い順。1人1作品まで）
function dcExamples(name) {
    var c = buildWhere('title', name, '', '', '', null, null, dcSearchWords(name, 'title')), by = {};
    var rows = queryAll('SELECT * FROM projects ' + c.where + (c.where ? ' AND ' : 'WHERE ') + dcGoodCond() + ' ORDER BY loves DESC LIMIT 40', c.params).filter(function(r) { return !by[r.author_id] && (by[r.author_id] = 1); }).slice(0, 4);
    return rows.length ? '<div class="home-sec dc-ex"><div class="home-sec-head"><h2>' + esc(dt('お手本: ', 'Examples: ') + name) + '</h2><div class="spacer"></div><button class="home-more" data-w="' + esc(name) + '" onclick="searchWord(this.dataset.w)">' + esc(t('homeMore')) + '</button></div><div class="project-grid">' + rows.map(cardHTML).join('') + '</div></div>' : '';
}
function dcMapIdea() { dcIdeaFit = true; dcIdea = null; dcPlay('idea'); }
function dcMapNextPaint() {
    var box = document.getElementById('dc-next'); if (!box) return;
    var s = dcMapNext()[0], any = dcGet(DC_DONE).length;
    if (!s) { box.innerHTML = '<div class="dc-nextup"><b>' + esc(dt('全部チェックできました！', 'You checked off everything!')) + '</b></div>'; return; }
    var name = dcTechName(s[0]);
    box.innerHTML = '<div class="dc-nextup"><small>' + esc(any ? dt('次はこれ', 'Up next') : dt('まずはここから', 'Start here')) + '</small><b>' + esc(name) + '</b><span>' + esc(dt(s[1], s[2])) + '</span><div class="dc-btns"><button type="button" class="dc-btn" data-w="' + esc(name) + '" onclick="gdFind(this.dataset.w)">' + esc(dt('解説を探す', 'Find guides')) + '</button><button type="button" class="dc-btn line" onclick="dcMapIdea()">' + esc(dt('お題を引く', 'Roll an idea')) + '</button></div></div>' + dcExamples(name);
    loadRatings(box);
}
function dcMapPaint() {
    var box = document.getElementById('dc-body'); if (!box) return;
    var done = dcGet(DC_DONE), total = 0;
    var html = DC_MAP.map(function(path) {
        return '<section class="dc-path"><h3>' + esc(dt(path[0][0], path[0][1])) + '</h3><ol>' + path.slice(1).map(function(s) {
            var g = window.TWC_TERMS && TWC_TERMS.group(s[0]), name = g ? TWC_TERMS.label(g, currentLang === 'en') : s[0], on = done.indexOf(s[0]) >= 0; total++;
            return '<li class="' + (on ? 'done' : '') + '"><label><input type="checkbox" data-k="' + esc(s[0]) + '"' + (on ? ' checked' : '') + ' onchange="dcMapDone(this)"><b>' + esc(name) + '</b></label><p>' + esc(dt(s[1], s[2])) + '</p><div class="dc-btns"><button type="button" class="filter-chip" data-w="' + esc(name) + '" onclick="searchWord(this.dataset.w)">' + esc(dt('作品 ', 'Projects ') + dcMapCount(name)) + '</button><button type="button" class="filter-chip" data-w="' + esc(name) + '" onclick="gdFind(this.dataset.w)">' + esc(dt('解説', 'Guides')) + '</button></div></li>';
        }).join('') + '</ol></section>';
    }).join('');
    box.innerHTML = '<p class="dc-lead">' + esc(dt('上から順に作っていくと、次の技術が分かりやすくなります。作れたらチェック！', 'Each step builds on the one before. Check it off when you have made one!')) + ' <b id="dc-map-n">' + done.length + ' / ' + total + '</b></p><div id="dc-next"></div><div class="dc-map">' + html + '</div>';
    dcMapNextPaint();
}
function dcMapDone(cb) {
    var k = cb.dataset.k, done = dcGet(DC_DONE).filter(function(x) { return x !== k; });
    if (cb.checked) done.push(k);
    dcPut(DC_DONE, done);
    cb.closest('li').classList.toggle('done', cb.checked);
    var n = document.getElementById('dc-map-n'); if (n) n.textContent = done.length + ' / ' + document.querySelectorAll('.dc-map li').length;
    var y = cb.getBoundingClientRect().top;   // 上の「次はこれ」の高さが変わっても、押した場所がずれないように
    dcMapNextPaint();
    window.scrollBy(0, cb.getBoundingClientRect().top - y);
}

// ===== チャット =====
function dcDayKey(ts) { var d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
// 前の投稿と日付がちがうときに、日付の線を出す
function dcDayHTML(m, prev) {
    if (!m || !m.created_at || (prev && dcDayKey(prev.created_at) === dcDayKey(m.created_at))) return '';
    var d = new Date(m.created_at), now = new Date(), o = { month: 'short', day: 'numeric', weekday: 'short' };
    if (d.getFullYear() !== now.getFullYear()) o.year = 'numeric';
    var y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    var s = dcDayKey(d) === dcDayKey(now) ? dt('今日', 'Today') : dcDayKey(d) === dcDayKey(y) ? dt('昨日', 'Yesterday') : d.toLocaleDateString(currentLang === 'en' ? 'en-US' : 'ja-JP', o);
    return '<div class="chat-day" role="separator"><span>' + esc(s) + '</span></div>';
}
var DC_BLOCK = 'twc_blocked', dcShown = {};
function dcBlocked(name) { var n = String(name || '').toLowerCase(); return !!n && dcGet(DC_BLOCK).indexOf(n) >= 0; }
function dcBlock(name) {
    if (!confirm(dt(name + ' さんをブロックしますか？\nこの端末では、チャットの投稿と通知の一覧に出なくなります。相手には知らされません。', 'Block ' + name + '?\nTheir chat posts and entries in your notification list are hidden on this device. They will not be told.'))) return;
    dcPut(DC_BLOCK, dcGet(DC_BLOCK).filter(function(x) { return x !== name.toLowerCase(); }).concat(name.toLowerCase()));
    dcChatRedraw();
    showToast(dt('ブロックしました', 'Blocked'));
}
function dcUnblock(name) {
    dcPut(DC_BLOCK, dcGet(DC_BLOCK).filter(function(x) { return x !== String(name).toLowerCase(); }));
    dcChatRedraw();
    showToast(dt('ブロックを解除しました', 'Unblocked'));
}
function dcReveal(id) { dcShown[id] = true; dcChatRedraw(); }
function dcChatRedraw() { if (currentMode === 'chat' && chatMsgs.length) renderChat(chatMsgs); }
function dcBlockedHTML(m) {
    return '<div class="chat-msg dc-blocked" id="chat-msg-' + Number(m.id) + '">' + esc(dt('ブロック中の人の投稿', 'Post from someone you blocked')) + ' <button type="button" onclick="dcReveal(' + Number(m.id) + ')">' + esc(dt('見る', 'Show')) + '</button> <button type="button" data-u="' + esc(m.username) + '" onclick="dcUnblock(this.dataset.u)">' + esc(dt('ブロックを解除', 'Unblock')) + '</button></div>';
}
// チャットは、ログインしていない人にも見える。最初に1回だけ知らせる
function dcPublicNote() {
    try { if (localStorage.getItem('twc_public_ok')) return ''; } catch (e) { return ''; }
    return '<div class="dc-public"><span>' + esc(dt('チャットは、ログインしていない人にも見えます。本名・学校・連絡先は書かないでください。', 'Anyone can read this chat, even without logging in. Do not post your real name, school or contact details.')) + ' <a href="/terms.html" target="_blank" rel="noopener">' + esc(dt('ルール', 'Rules')) + '</a></span><button type="button" onclick="dcPublicOk(this)">OK</button></div>';
}
function dcPublicOk(b) { try { localStorage.setItem('twc_public_ok', '1'); } catch (e) {} b.closest('.dc-public').remove(); }
// チャットに貼られた作品を、参加申請の画面へ
function dcSuggestHTML(id) {
    if (!apiEnabled() || (db && queryOne('SELECT 1 AS x FROM projects WHERE id = ' + Number(id)))) return '';
    return '<a class="sc-sub" role="button" href="#" onclick="dcSuggest(' + Number(id) + ');return false">＋ ' + esc(dt('収録を申請', 'Suggest')) + '</a>';
}
function dcSuggest(id) {
    if (db && queryOne('SELECT 1 AS x FROM projects WHERE id = ' + Number(id))) { showToast(t('applyAlready')); return; }
    setApplyKind('project'); openApply();
    document.getElementById('apply-target').value = 'https://scratch.mit.edu/projects/' + Number(id) + '/';
}

// ===== ログインの自動延長 =====
// 期限（30日）が近づいたら、使っている人の分だけ延ばす。サーバーがまだ対応していないときは、何も起きない
async function dcRefreshLogin() {
    if (!loginUser || !apiEnabled() || loginUser.expires_at - Date.now() > 23 * 864e5) return;
    try {
        if (Date.now() - Number(localStorage.getItem('twc_refresh_at') || 0) < 864e5) return;
        localStorage.setItem('twc_refresh_at', String(Date.now()));
        var before = loginUser, d = await apiCall('POST', '/api/auth/refresh');
        if (loginUser !== before || !d || !d.token || d.id !== before.id || !(d.expires_at > before.expires_at)) return;
        loginUser = { username: d.username, id: d.id, token: d.token, expires_at: d.expires_at };
        localStorage.setItem('twc_user', JSON.stringify(loginUser));
    } catch (e) {}
}

// ===== 項目別の評価（部品は aspects.js） =====
var dcAspData = {}, dcAspBusy = false;   // 作品ID -> サーバーの { 項目: { avg, count, mine } }
function dcAspPaint(id) {
    [['rate-aspects', currentRateId], ['pp-aspects', ppId]].forEach(function(x) {
        var box = document.getElementById(x[0]);
        if (!box || !window.TWC_ASPECTS || Number(x[1]) !== Number(id)) return;
        TWC_ASPECTS.paint(box, { data: dcAspData[id], en: currentLang === 'en', canRate: !!loginUser, rated: !!(ratingCache[id] && ratingCache[id].mine), busy: dcAspBusy, onRate: function(k, n) { dcAspRate(Number(id), k, n); } });
    });
}
async function dcAspLoad(id) {
    var box = document.getElementById('rate-aspects'); if (box) box.textContent = '';
    if (!apiEnabled() || !id) return;
    try { var d = await apiCall('GET', '/api/ratings/detail?id=' + Number(id)); dcAspData[id] = d.aspects; } catch (e) { return; }
    dcAspPaint(id);
}
async function dcAspRate(id, key, score) {
    if (dcAspBusy) return;
    var msg = document.getElementById(currentRateId === id ? 'rate-msg' : 'pp-msg'), body = {}; body[key] = score;
    dcAspBusy = true; dcAspPaint(id);
    try {
        dcAspData[id] = (await apiCall('PUT', '/api/ratings/' + id + '/aspects', body)).aspects;
        if (msg) { msg.className = 'login-msg ok'; msg.innerText = score ? t('rateSaved') : t('rateRemoved'); }
    } catch (e) { if (msg) { msg.className = 'login-msg error'; msg.innerText = t('rateErr'); } }
    dcAspBusy = false; dcAspPaint(id);
}
// 一覧のカードに出す、その作品の得意なところ
function dcAspBadge(id) {
    var k = snapData && window.TWC_ASPECTS && TWC_ASPECTS.best((snapData.aspects || {})[id]);
    return k ? '<span class="dc-best">' + esc(dt(TWC_ASPECTS.label(k) + 'がすごい', 'Great ' + TWC_ASPECTS.label(k, true).toLowerCase())) + '</span>' : '';
}
// ランキングの項目。'' は技術力（全体）
var rankAspect = '';
function dcSetRankAspect(k) { rankAspect = k; enterRank(); updateUrl(); }
function dcRankTabs() {
    var box = document.getElementById('rank-aspects'); if (!box || !window.TWC_ASPECTS) return;
    var show = rankPeriod === 'all' && snapData && snapData.aspects && Object.keys(snapData.aspects).length;
    box.style.display = show ? '' : 'none';
    box.innerHTML = show ? [''].concat(TWC_ASPECTS.keys).map(function(k) { return '<button type="button" class="filter-chip' + (k === rankAspect ? ' on' : '') + '" aria-pressed="' + (k === rankAspect) + '" onclick="dcSetRankAspect(\'' + k + '\')">' + esc(k ? TWC_ASPECTS.label(k, currentLang === 'en') : t('rateLabel')) + '</button>'; }).join('') : '';
}
// 評価が少ない作品は★3へ寄せる（1人だけの★5が、いつも1位にならないように）
function dcRankRows(k) {
    var all = (snapData && snapData.aspects) || {};
    return Object.keys(all).filter(function(id) { return all[id][k]; }).map(function(id) { var v = all[id][k]; return { id: Number(id), avg: v[0], count: v[1], s: (v[0] * v[1] + 3 * 2) / (v[1] + 2) }; })
        .sort(function(a, b) { return (b.s - a.s) || (b.count - a.count) || (b.id - a.id); }).slice(0, 60);
}

// ===== 進捗の「その後どう？」 =====
// 自分の作品の進捗が1週間止まっていたら、ホームと進捗の一覧で声をかける。端末への通知は、サーバーの progress-nudge.mjs が送る
var DC_NUDGE = 'twc_nudge', DC_STALE = 7 * 864e5, dcWriteFor = 0;
function dcStaleDays(th) {   // 止まっている日数。7日たっていなければ 0
    var d = Date.now() - Math.max(Number(th.created_at) || 0, Number(th.last_update_at) || 0);
    return d >= DC_STALE ? Math.floor(d / 864e5) : 0;
}
function dcNudgeMemo() { try { return JSON.parse(localStorage.getItem(DC_NUDGE) || '{}') || {}; } catch (e) { return {}; } }
async function dcNudge() {
    var box = document.getElementById('home-nudge'); if (!box) return;
    box.textContent = '';
    if (!loginUser || !apiEnabled()) return;
    var who = loginUser.id, memo = dcNudgeMemo();
    try {
        if (memo.user !== who || !(Date.now() - memo.at < 6 * 36e5)) {   // 一覧を取りに行くのは、6時間に1回まで
            var d = await apiCall('GET', '/api/chat/progress/threads');
            if (!d || !Array.isArray(d.threads)) return;
            memo = { user: who, at: Date.now(), off: memo.user === who && memo.off || {}, own: d.threads.filter(function(x) { return x.user_id === who; }).map(function(x) { return { id: x.id, title: x.title, created_at: x.created_at, last_update_at: x.last_update_at }; }) };
            localStorage.setItem(DC_NUDGE, JSON.stringify(memo));
        }
    } catch (e) { return; }
    if (!loginUser || loginUser.id !== who || currentMode !== 'home') return;
    var off = memo.off || {}, x = (memo.own || []).filter(function(th) { return dcStaleDays(th) && !(off[th.id] > Date.now()); })
        .sort(function(a, b) { return dcStaleDays(a) - dcStaleDays(b); })[0];
    if (!x) return;
    box.innerHTML = '<div class="dc-nudge"><div><b>' + esc(dt('「' + x.title + '」その後どう？', 'How is “' + x.title + '” going?')) + '</b><span>' + esc(dt('最後の進捗から' + dcStaleDays(x) + '日たちました。スクショ1枚でも、ひとことでもOK！', dcStaleDays(x) + ' days since your last update. A screenshot or one line is enough!')) + '</span></div><div class="dc-btns"><button type="button" class="dc-btn" onclick="dcNudgeWrite(' + Number(x.id) + ')">' + esc(dt('続きを書く', 'Post an update')) + '</button>' +
        '<button type="button" class="dc-btn line" onclick="dcNudgeOff(' + Number(x.id) + ',14)">' + esc(dt('あとで', 'Later')) + '</button><button type="button" class="dc-btn line" onclick="dcNudgeOff(' + Number(x.id) + ',0)">' + esc(dt('もう聞かない', 'Don’t ask again')) + '</button></div></div>';
}
function dcNudgeOff(id, days) {
    var m = dcNudgeMemo(); m.off = m.off || {}; m.off[id] = days ? Date.now() + days * 864e5 : 9e15;
    try { localStorage.setItem(DC_NUDGE, JSON.stringify(m)); } catch (e) {}
    dcNudge();
}
// 進捗のページを開いて、書く欄まで出す
function dcNudgeWrite(id) {
    dcWriteFor = Number(id);
    setChatRoom('pg' + dcWriteFor);
    setMode('chat', true);
    dcNudgeForm();
}
function dcNudgeForm() {   // 作品を読み込み終えるたびに呼ばれる
    if (!dcWriteFor || !pgThread || pgThread.thread.id !== dcWriteFor || pgRoomId(chatRoom) !== dcWriteFor) return;
    dcWriteFor = 0;
    if (pgOwner(pgThread.thread)) pgFormOpen('update');
}
function dcNudgeDone() { var m = dcNudgeMemo(); m.at = 0; try { localStorage.setItem(DC_NUDGE, JSON.stringify(m)); } catch (e) {} }   // 進捗を書いたら、次にホームを開いたときに取り直す
function dcStaleHTML(th) {
    var d = pgOwner(th) ? dcStaleDays(th) : 0;
    return d ? '<div class="dc-stale"><span>' + esc(dt(d + '日お休み中。その後どう？', d + ' days quiet. How is it going?')) + '</span><button type="button" class="dc-btn line" onclick="dcNudgeWrite(' + Number(th.id) + ')">' + esc(dt('続きを書く', 'Post an update')) + '</button></div>' : '';
}
