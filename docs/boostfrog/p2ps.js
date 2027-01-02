/* 拡張機能「P2P通信」(twcp2p)を、保存するときに、クラウド変数を使う普通のブロックへ変える。BoostFrog で開くと、元のブロックに戻る。
   しくみ: 1人が1つのクラウド変数(☁ p2p1 〜)を受け持ち、数字にした中身を書く。受け取る側は、ほかの人の変数が変わるのを見る。
   1回分(255けたまで): 1 | 部屋4 | その回だけの番号5 | 0入るところ・1入ったばかり・2落ち着いた・9出る | 番号2 | 通し2 | かけらの数1 | かけら… | 共有の値…
   ・かけら(メッセージを100けたずつに分けた物)は、同じ物を4回送る。受け取る側は、通し番号で二重を捨てる
   ・共有の値は、変わったら4回送り、そのあとも1つずつ順に送り直す
   ちがう所: P2P で遊ぶ人とは、いっしょに遊べない / 全部の部屋を合わせて10人まで / 大文字は小文字になる / 遅れは調べられない(空になる) */
(function (root) {
  'use strict';
  var ID = 'twcp2p', P = '_p2p_', URL = 'https://0823ils.github.io/boostfrog/ext/p2p.js', CLOUD = '☁ p2p', SP = ' ';
  var HEAD = 15, MAX = 255, CUT = 100, TIMES = 4;
  var BASE = '0123456789 .-+/*=<>()[]{}abcdefghijklmnopqrstuvwxyz,:;!?"\'#$%&@^_`|~\\', KANA = 'ーぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろわをんァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロワヲンヴ、。「」！？・';
  var SIMPLE = { state: '状態', myNumber: '番号', count: '人数', lastNumber: '最大', entered: '入った', left: '出た' }, EV = { whenEnter: '入ったとき', whenLeave: '出たとき' };
  var CJOIN = P + ' 部屋 %s に入る', CLEAVE = P + ' 部屋から出る', CSHARE = P + ' 自分の %s を %s にして共有する', CSEND = P + ' %s %s を %s に送る', HEAR = P + '届いた ';
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function isP(b) { return b && !Array.isArray(b) && typeof b.opcode === 'string' && b.opcode.indexOf(ID + '_') === 0; }
  function stageOf(pj) { return (pj.targets || []).filter(function (t) { return t.isStage; })[0]; }

  /* ---------- ブロックの組み立て器 ----------
     式は、数・文字・変数のしるし $x・配列(ブロック)・{raw: 元の入力}。リストと変数は、どれもステージに置く */
  function builder(st, t, pre) {
    var B = t.blocks = t.blocks || {}, c = 0, y = 0;
    function nid() { var k; do k = pre + (++c).toString(36); while (B[k]); return k; }
    function V(n) { var id = 'p2p_v_' + n; st.variables = st.variables || {}; if (!st.variables[id]) st.variables[id] = [P + n, '']; return [P + n, id]; }
    function L(n) { var id = 'p2p_l_' + n; st.lists = st.lists || {}; if (!st.lists[id]) st.lists[id] = [P + n, []]; return [P + n, id]; }
    function E(n) { var id = 'p2p_b_' + n; st.broadcasts = st.broadcasts || {}; if (!st.broadcasts[id]) st.broadcasts[id] = P + n; return [P + n, id]; }
    function put(op, inp, fld, parent) {
      var id = nid(), o = B[id] = { opcode: op, next: null, parent: parent || null, inputs: {}, fields: fld || {}, shadow: false, topLevel: false };
      for (var k in inp || {}) { var e = inp[k]; if (e && e.bool) o.inputs[k] = [2, ex(e.bool, id)]; else if (e && typeof e === 'object' && e.sub) {   // 文字列にも sub がある
          if (e.sub.length) o.inputs[k] = [2, seq(e.sub, id)]; } else o.inputs[k] = val(e, id); }
      return id;
    }
    function val(e, p) {
      if (e && e.raw) return adopt(e.raw, p);
      if (e && e.msg) { var m = E(e.msg); return [1, [11, m[0], m[1]]]; }
      if (Array.isArray(e)) return [3, ex(e, p), [10, '']];
      if (typeof e === 'string' && e.length > 1 && e[0] === '$') { var v = V(e.slice(1)); return [3, [12, v[0], v[1]], [10, '']]; }
      return [1, [typeof e === 'number' ? 4 : 10, String(e)]];
    }
    function adopt(x, p) { x.forEach(function (i) { if (typeof i === 'string' && B[i]) B[i].parent = p; }); return x; }
    var TWO = { '+': ['operator_add', 'NUM'], '-': ['operator_subtract', 'NUM'], '*': ['operator_multiply', 'NUM'], '%': ['operator_mod', 'NUM'], '=': ['operator_equals', 'OPERAND'], '<': ['operator_lt', 'OPERAND'], '>': ['operator_gt', 'OPERAND'] };
    function ex(e, p) {
      var o = e[0], a = e[1], b = e[2], i = {}, r;
      if (TWO[o]) { i[TWO[o][1] + 1] = a; i[TWO[o][1] + 2] = b; return put(TWO[o][0], i, null, p); }
      if (o === '&') { r = e[e.length - 1]; for (var k = e.length - 2; k > 0; k--) r = ['join', e[k], r]; return ex(r, p); }   // いくつでもつなぐ
      if (o === 'join') return put('operator_join', { STRING1: a, STRING2: b }, null, p);
      if (o === 'and' || o === 'or') return put('operator_' + o, { OPERAND1: { bool: a }, OPERAND2: { bool: b } }, null, p);
      if (o === 'not') return put('operator_not', { OPERAND: { bool: a } }, null, p);
      if (o === 'at') return put('operator_letter_of', { LETTER: a, STRING: b }, null, p);
      if (o === 'size') return put('operator_length', { STRING: a }, null, p);
      if (o === 'floor') return put('operator_mathop', { NUM: a }, { OPERATOR: ['floor', null] }, p);
      if (o === 'rnd') return put('operator_random', { FROM: a, TO: b }, null, p);
      if (o === 'item') return put('data_itemoflist', { INDEX: a }, { LIST: L(b) }, p);
      if (o === 'len') return put('data_lengthoflist', {}, { LIST: L(a) }, p);
      if (o === 'find') return put('data_itemnumoflist', { ITEM: a }, { LIST: L(b) }, p);
      if (o === 'arg') return put('argument_reporter_string_number', {}, { VALUE: [a, null] }, p);
      if (o === 'now') return ex(['*', ['days'], 86400], p);
      if (o === 'days') return put('sensing_dayssince2000', {}, null, p);
      if (o === 'cloud') return put('operator_join', { STRING1: { raw: [3, [12, CLOUD + a, 'p2p_c_' + a], [10, '']] }, STRING2: '' }, null, p);
      if (o === 'two') return ex(['&', ['floor', ['*', a, 0.1]], ['%', a, 10]], p);   // 2けたの数字(0〜99)
      if (o === 'dig') { r = ['&']; for (var d = 0; d < e[3]; d++) r.push(['at', typeof a === 'number' ? a + d : d ? ['+', a, d] : a, b]); return ex(r, p); }   // a 文字目から e[3] 文字
      throw new Error('p2ps ' + o);
    }
    function seq(l, parent) { var first = null, prev = null; l.forEach(function (s) { var id = stm(s); B[id].parent = prev || parent; if (prev) B[prev].next = id; else first = id; prev = id; }); return first; }
    function stm(s) {
      var o = s[0];
      if (o === 'set') return put('data_setvariableto', { VALUE: s[2] }, { VARIABLE: V(s[1]) });
      if (o === 'inc') return put('data_changevariableby', { VALUE: s[2] === undefined ? 1 : s[2] }, { VARIABLE: V(s[1]) });
      if (o === 'cat') return stm(['set', s[1], ['join', '$' + s[1], s[2]]]);
      if (o === 'push') return put('data_addtolist', { ITEM: s[2] }, { LIST: L(s[1]) });
      if (o === 'put') return put('data_replaceitemoflist', { INDEX: s[2], ITEM: s[3] }, { LIST: L(s[1]) });
      if (o === 'del') return put('data_deleteoflist', { INDEX: s[2] }, { LIST: L(s[1]) });
      if (o === 'clear') return put('data_deletealloflist', {}, { LIST: L(s[1]) });
      if (o === 'if') return put(s[3] ? 'control_if_else' : 'control_if', s[3] ? { CONDITION: { bool: s[1] }, SUBSTACK: { sub: s[2] }, SUBSTACK2: { sub: s[3] } } : { CONDITION: { bool: s[1] }, SUBSTACK: { sub: s[2] } });
      if (o === 'until') return put('control_repeat_until', { CONDITION: { bool: s[1] }, SUBSTACK: { sub: s[2] } });
      if (o === 'repeat') return put('control_repeat', { TIMES: s[1], SUBSTACK: { sub: s[2] } });
      if (o === 'forever') return put('control_forever', { SUBSTACK: { sub: s[1] } });
      if (o === 'wait') return put('control_wait', { DURATION: s[1] });
      if (o === 'waituntil') return put('control_wait_until', { CONDITION: { bool: s[1] } });
      if (o === 'say') return put('event_broadcast', { BROADCAST_INPUT: { msg: s[1] } });
      if (o === 'saywait') return put('event_broadcastandwait', { BROADCAST_INPUT: { msg: s[1] } });
      if (o === 'setcloud') return put('data_setvariableto', { VALUE: s[2] }, { VARIABLE: [CLOUD + s[1], 'p2p_c_' + s[1]] });
      if (o === 'call') return call(nid(), s[1], s.slice(2), true);
      throw new Error('p2ps ' + o);
    }
    var defs = {};
    function call(id, code, args, warp, keep) {
      var ids = args.map(function (_, i) { return 'p2pa' + (i + 1); }), b = B[id] = { opcode: 'procedures_call', next: keep ? keep.next : null, parent: keep ? keep.parent : null, inputs: {}, fields: {}, shadow: false, topLevel: !!(keep && keep.topLevel), mutation: { tagName: 'mutation', children: [], proccode: code, argumentids: JSON.stringify(ids), warp: String(!!warp) } };
      if (keep && keep.topLevel) { b.x = keep.x; b.y = keep.y; } if (keep && keep.comment) b.comment = keep.comment;
      args.forEach(function (a, i) { b.inputs[ids[i]] = val(a, id); }); return id;
    }
    function place(b) { b.topLevel = true; b.x = 3200; b.y = 200 + 420 * y++; }
    function define(code, names, body, warp) {
      if (defs[code]) return; defs[code] = 1; var d = nid(), p = nid(), ids = names.map(function (_, i) { return 'p2pa' + (i + 1); });
      B[d] = { opcode: 'procedures_definition', next: null, parent: null, inputs: { custom_block: [1, p] }, fields: {}, shadow: false }; place(B[d]);
      B[p] = { opcode: 'procedures_prototype', next: null, parent: d, inputs: {}, fields: {}, shadow: true, topLevel: false, mutation: { tagName: 'mutation', children: [], proccode: code, argumentids: JSON.stringify(ids), argumentnames: JSON.stringify(names), argumentdefaults: JSON.stringify(names.map(function () { return ''; })), warp: String(warp !== false) } };
      names.forEach(function (n, i) { var s = nid(); B[s] = { opcode: 'argument_reporter_string_number', next: null, parent: p, inputs: {}, fields: { VALUE: [n, null] }, shadow: true, topLevel: false }; B[p].inputs[ids[i]] = [1, s]; });
      B[d].next = seq(body, d);
    }
    function on(name, body) { var h = nid(); B[h] = { opcode: name ? 'event_whenbroadcastreceived' : 'event_whenflagclicked', next: null, parent: null, inputs: {}, fields: name ? { BROADCAST_OPTION: E(name) } : {}, shadow: false }; place(B[h]); B[h].next = seq(body, h); }
    return { B: B, V: V, L: L, E: E, val: val, adopt: adopt, put: put, ex: ex, call: call, define: define, on: on };
  }

  /* ---------- 通信の本体(ステージに置く) ---------- */
  function engine(st, N, names, hears, chars) {
    var b = builder(st, st, 'p2pe_'), D = function (n, a, l) { b.define(P + ' ' + n, a, l); }, C = function (n) { return ['call', P + ' ' + n.replace(/ (?=%)/g, ' ')].concat([].slice.call(arguments, 1)); }, A = function (n) { return ['arg', n]; };
    b.L('文字'); st.lists.p2p_l_文字[1] = chars; b.L('名前'); st.lists.p2p_l_名前[1] = names; b.L('受け口'); st.lists.p2p_l_受け口[1] = hears;
    b.V('状態'); st.variables['p2p_v_状態'][1] = '切断'; b.V('番号'); ['番号', '人数', '最大', '親', '開始中'].forEach(function (n) { b.V(n); st.variables['p2p_v_' + n][1] = 0; });
    st.variables = st.variables || {}; for (var i = 1; i <= N; i++) st.variables['p2p_c_' + i] = [CLOUD + i, '0', true];
    var s = A('席'), Q = chars.indexOf('?') + 1, slots = ['前', '時刻', '使用', '相手', '回数', '番号列', '次', '貯め', '有効', '知らせた'];

    /* 文字 → 数字。頭に、種類と長さを付ける(1・2 数字だけ、3・4 文字。2・4 は100けた以上) */
    D('数字にする %s', ['文'], [['set', 'i', 1], ['set', '字', ''], ['set', '数だけ', 1], ['if', ['=', ['size', A('文')], 0], [['set', '数だけ', 0]]],
      ['repeat', ['size', A('文')], [['set', 'c', ['find', ['at', '$i', A('文')], '文字']], ['if', ['=', '$c', 0], [['set', 'c', Q]]], ['if', ['>', '$c', 10], [['set', '数だけ', 0]]],
        ['if', ['<', '$c', 90], [['cat', '字', ['+', '$c', 9]]], [['cat', '字', ['&', '99', ['+', '$c', 1000]]]]], ['inc', 'i']]],
      ['if', ['=', '$数だけ', 1], [['set', '字', A('文')]]], ['set', 'L', ['size', '$字']],
      ['if', ['<', '$L', 100], [['set', '出', ['&', ['-', 3, ['*', 2, '$数だけ']], ['two', '$L'], '$字']]], [['set', '出', ['&', ['-', 4, ['*', 2, '$数だけ']], ['+', '$L', 100000], '$字']]]]]);
    D('名前を数字にする %s', ['文'], [['set', 'c', ['find', A('文'), '名前']], ['if', ['and', ['>', '$c', 0], ['<', '$c', 100]], [['set', '出', ['two', '$c']]], [C('数字にする %s', A('文')), ['set', '出', ['&', '00', '$出']]]]]);
    /* 数字 → 文字。「本」の p けた目から読んで、「値」に入れる */
    D('読む', [], [['set', 'm', ['at', '$p', '$本']], ['if', ['or', ['=', '$m', 1], ['=', '$m', 3]], [['set', 'L', ['dig', ['+', '$p', 1], '$本', 2]], ['inc', 'p', 3]], [['set', 'L', ['-', ['dig', ['+', '$p', 1], '$本', 6], 100000]], ['inc', 'p', 7]]],
      ['set', '値', ''], ['if', ['<', '$m', 3], [['repeat', '$L', [['cat', '値', ['at', '$p', '$本']], ['inc', 'p']]]],
        [['set', 'L', ['+', '$L', '$p']], ['until', ['not', ['<', '$p', '$L']], [['set', 'c', ['dig', '$p', '$本', 2]], ['inc', 'p', 2], ['if', ['=', '$c', 99], [['set', 'c', ['-', ['dig', '$p', '$本', 4], 1000]], ['inc', 'p', 4]], [['inc', 'c', -9]]], ['cat', '値', ['item', '$c', '文字']]]]]]]);
    D('名前を読む', [], [['set', 'c', ['dig', '$p', '$本', 2]], ['inc', 'p', 2], ['if', ['=', '$c', 0], [C('読む')], [['set', '値', ['item', '$c', '名前']]]]]);

    /* 人ごとの共有の値。鍵は「番号|名前」 */
    D('覚える %s %s %s', ['番', '名', '値'], [['set', 'k', ['find', ['&', A('番'), '|', A('名')], '鍵']], ['if', ['=', '$k', 0], [['push', '鍵', ['&', A('番'), '|', A('名')]], ['push', '値', A('値')], ['push', '持ち主', A('番')]], [['put', '値', '$k', A('値')]]]]);
    D('忘れる %s', ['番'], [['set', 'k', ['len', '鍵']], ['repeat', '$k', [['if', ['=', ['item', '$k', '持ち主'], A('番')], [['del', '鍵', '$k'], ['del', '値', '$k'], ['del', '持ち主', '$k']]], ['inc', 'k', -1]]]]);
    D('全部送り直す', [], [['set', 'k', 1], ['repeat', ['len', '自分の鍵'], [['put', '自分の残り', '$k', TIMES], ['inc', 'k']]], ['set', '急ぐ', 1]]);

    /* 席(クラウド変数)と番号を選ぶ。入ったばかりの人どうしで番号が重なることがあるので、使う人がほかにいない番号の値だけを忘れる */
    D('番号をはなす %s', ['番'], [['if', ['and', ['=', ['find', A('番'), '番号列'], 0], ['not', ['=', A('番'), '$番号']]], [C('忘れる %s', A('番'))]]]);
    D('席を選ぶ', [], [['set', '席', 0], ['set', 'k', ['rnd', 1, N]], ['repeat', N, [['if', ['and', ['=', '$席', 0], ['=', ['item', '$k', '使用'], 0]], [['set', '席', '$k']]], ['set', 'k', ['+', ['%', '$k', N], 1]]]], ['set', '最後', 0], ['if', ['=', '$席', 0], [['set', '状態', '失敗'], ['set', '望み', 0]]]]);
    D('番号を選ぶ', [], [['set', 'n', '$番号'], ['set', '番号', 0], ['if', ['>', '$n', 0], [C('番号をはなす %s', '$n')]], ['set', '番号', 1], ['repeat', N, [['if', ['>', ['find', '$番号', '番号列'], 0], [['inc', '番号']]]]], ['set', 'j', 1], ['repeat', ['len', '自分の鍵'], [C('覚える %s %s %s', '$番号', ['item', '$j', '自分の鍵'], ['item', '$j', '自分の値']), ['inc', 'j']]], ['if', ['=', '$状態', '接続中'], [['set', '接続時', '$今']]], C('全部送り直す'), ['set', '最後', 0]]);
    D('いなくなる %s', ['席'], [['set', 'n', ['item', s, '番号列']], ['if', ['>', '$n', 0], [['put', '番号列', s, 0], C('番号をはなす %s', '$n'), ['if', ['=', ['item', s, '知らせた'], 1], [['put', '知らせた', s, 0], ['set', '出た', '$n'], ['say', '出たとき']]]]]]);

    /* 受け取る */
    D('メッセージ', [], [['set', '種類', ['at', 1, '$本']], ['set', '先', ['dig', 2, '$本', 2]], ['set', 'p', 4], C('名前を読む'), ['set', '名', '$値'], C('読む'),
      ['if', ['=', '$種類', 1], [C('覚える %s %s %s', '$相手番号', '$名', '$値')], [['if', ['and', ['>', ['find', '$名', '受け口'], 0], ['or', ['=', '$先', 0], ['=', '$先', '$番号']]], [['push', '届いた名前', '$名'], ['push', '届いた値', '$値'], ['push', '届いた人', '$相手番号']]]]]]);
    D('中身を読む %s', ['席'], [['set', '本', '$来た'], ['set', 'g', ['at', HEAD + 1, '$本']], ['set', 'p', HEAD + 2],
      ['repeat', '$g', [['set', 'q', ['dig', '$p', '$本', 2]], ['set', '形', ['at', ['+', '$p', 2], '$本']], ['set', 'L', ['dig', ['+', '$p', 3], '$本', 3]], ['inc', 'p', 6],
        ['if', ['=', ['item', s, '次'], ''], [['put', '次', s, '$q']]], ['set', '差', ['%', ['-', '$q', ['item', s, '次']], 100]],
        ['if', ['<', '$差', 50], [['if', ['>', '$差', 0], [['put', '有効', s, 0]]], ['if', ['or', ['=', '$形', 1], ['=', '$形', 3]], [['put', '貯め', s, ''], ['put', '有効', s, 1]]], ['put', '次', s, ['%', ['+', '$q', 1], 100]],
          ['if', ['=', ['item', s, '有効'], 1], [['set', '字', ''], ['repeat', '$L', [['cat', '字', ['at', '$p', '$本']], ['inc', 'p']]], ['put', '貯め', s, ['&', ['item', s, '貯め'], '$字']],
            ['if', ['>', '$形', 1], [['put', '有効', s, 0], ['set', '戻り', '$p'], ['set', '本', ['&', ['item', s, '貯め'], '']], C('メッセージ'), ['set', '本', '$来た'], ['set', 'p', '$戻り']]]], [['inc', 'p', '$L']]]], [['inc', 'p', '$L']]]]],
      ['until', ['>', '$p', ['size', '$本']], [C('名前を読む'), ['set', '名', '$値'], C('読む'), C('覚える %s %s %s', '$相手番号', '$名', '$値')]]]);
    /* 強いほう(長くいる人。同じなら、その回だけの番号が小さい人)が、席や番号に残る */
    var LOSE = ['or', ['>', '$f', '$落ち着き'], ['and', ['=', '$f', '$落ち着き'], ['<', '$d', '$身分']]];
    var conflict = ['if', ['not', ['=', '$d', '$身分']], [['if', LOSE, [['put', '使用', s, 1], ['put', '相手', s, '$d'], ['put', '回数', s, 1], C('席を選ぶ')], [['set', '最後', 0]]]]];
    var sameRoom = [
      ['set', 'n', ['item', s, '番号列']],
      ['if', ['not', ['=', '$n', '$相手番号']], [['put', '番号列', s, '$相手番号'], ['if', ['>', '$n', 0], [C('番号をはなす %s', '$n')]], C('全部送り直す')]],
      ['if', ['and', ['>', '$f', 0], ['=', ['item', s, '知らせた'], 0]], [['put', '知らせた', s, 1], ['set', '入った', '$相手番号'], ['say', '入ったとき'], C('全部送り直す')]],
      ['if', ['and', ['=', '$番号', '$相手番号'], LOSE], [C('番号を選ぶ')]], C('中身を読む %s', s)];
    var alive = [['put', '回数', s, ['+', ['item', s, '回数'], 1]],   // 残っている古い値と区別するため、2回変わったら、いることにする
      ['if', ['>', ['item', s, '回数'], 1], [['put', '使用', s, 1], ['if', ['=', ['dig', 2, '$来た', 4], '$部屋番号'], sameRoom]]]];
    var other = [
      ['if', ['not', ['=', '$d', ['item', s, '相手']]], [C('いなくなる %s', s), ['put', '相手', s, '$d'], ['put', '回数', s, 0], ['put', '次', s, ''], ['put', '有効', s, 0]]],
      ['if', ['=', '$f', 9], [C('いなくなる %s', s), ['put', '使用', s, 0], ['put', '回数', s, -1]], alive]];
    var changed = [['put', '前', s, ['&', 'x', '$来た']], ['put', '時刻', s, '$今'], ['set', 'd', ['dig', 6, '$来た', 5]], ['set', 'f', ['at', 11, '$来た']], ['set', '相手番号', ['+', ['dig', 12, '$来た', 2], 0]], ['if', ['=', s, '$席'], [conflict], other]];
    var quiet = [['if', ['and', ['=', ['item', s, '使用'], 1], ['>', ['-', '$今', ['item', s, '時刻']], 6]], [C('いなくなる %s', s), ['put', '使用', s, 0], ['put', '回数', s, 0], ['put', '相手', s, '']]]];
    D('見る %s', ['席'], [['if', ['and', ['>', ['size', '$来た'], HEAD], ['not', ['=', ['&', 'x', '$来た'], ['item', s, '前']]]], changed, quiet]]);
    var recv = [['set', '今', ['now']]]; for (i = 1; i <= N; i++) recv.push(['set', '来た', ['cloud', i]], C('見る %s', i));
    D('受け取る', [], recv.concat([['set', 'i', 1], ['repeat', N, [['put', 'いる', '$i', 0], ['inc', 'i']]], ['set', 'i', 1], ['repeat', N, [['if', ['=', ['item', '$i', '知らせた'], 1], [['put', 'いる', ['item', '$i', '番号列'], 1]]], ['inc', 'i']]], ['set', '人数', 0], ['set', '最大', 0], ['set', '親', 0],
      ['if', ['and', ['>', '$番号', 0], ['=', '$状態', '接続']], [['put', 'いる', '$番号', 1], ['set', 'i', 1], ['repeat', N, [['if', ['=', ['item', '$i', 'いる'], 1], [['inc', '人数'], ['set', '最大', '$i'], ['if', ['and', ['=', '$人数', 1], ['=', '$i', '$番号']], [['set', '親', 1]]]]], ['inc', 'i']]]]]]));

    /* 送る */
    D('分ける %s', ['文'], [['set', 'i', 1], ['until', ['>', '$i', ['size', A('文')]], [['set', 'L', ['+', 1, ['-', ['size', A('文')], '$i']]], ['if', ['>', '$L', CUT], [['set', 'L', CUT]]], ['set', '形', ['+', ['=', '$i', 1], ['*', 2, ['>', ['+', '$i', '$L'], ['size', A('文')]]]]],
      ['set', '字', ['&', ['two', '$通し'], '$形', ['floor', ['*', '$L', 0.01]], ['two', ['%', '$L', 100]]]], ['repeat', '$L', [['cat', '字', ['at', '$i', A('文')]], ['inc', 'i']]], ['push', '待ち', '$字'], ['push', '待ち回数', 0], ['set', '通し', ['%', ['+', '$通し', 1], 100]]]]]);
    var write = []; for (i = 1; i <= N; i++) write.push(['if', ['=', '$席', i], [['setcloud', i, '$束']]]);
    D('書く', [], [['set', '自分の前', ['&', 'x', '$束']]].concat(write, [['if', ['>', '$席', 0], [['put', '前', '$席', '$自分の前']]], ['set', '最後', '$今']]));
    var SEND = ['&', 1, '$部屋番号', '$身分', '$落ち着き', ['two', '$番号'], ['two', '$回'], '$束'];
    D('送る', [], [
      ['until', ['=', ['len', '出す名前'], 0], [C('名前を数字にする %s', ['item', 1, '出す名前']), ['set', '長い', ['&', 0, ['two', ['item', 1, '出す先']], '$出']], C('数字にする %s', ['item', 1, '出す値']), C('分ける %s', ['&', '$長い', '$出']), ['del', '出す名前', 1], ['del', '出す値', 1], ['del', '出す先', 1]]],
      ['set', '変わり', 0], ['set', 'j', 1], ['repeat', ['len', '自分の鍵'], [['if', ['>', ['item', '$j', '自分の残り'], 0], [['set', '変わり', 1]]], ['inc', 'j']]],
      ['set', '束', ''], ['set', 'g', 0], ['repeat', ['-', 2, '$変わり'], [['if', ['<', '$g', ['len', '待ち']], [['inc', 'g'], ['cat', '束', ['item', '$g', '待ち']], ['put', '待ち回数', '$g', ['+', 1, ['item', '$g', '待ち回数']]]]]]], ['set', '束', ['&', '$g', '$束']],
      ['repeat', 2, [['if', ['>', ['item', 1, '待ち回数'], TIMES - 1], [['del', '待ち', 1], ['del', '待ち回数', 1]]]]],
      ['set', 'おまけ', 1], ['set', 'j', '$順'], ['set', '残り', 0],
      ['repeat', ['len', '自分の鍵'], [['set', 'j', ['+', 1, ['%', '$j', ['len', '自分の鍵']]]], ['set', 'r', ['item', '$j', '自分の残り']],
        ['if', ['or', ['>', '$r', 0], ['=', '$おまけ', 1]], [C('名前を数字にする %s', ['item', '$j', '自分の鍵']), ['set', '長い', '$出'], C('数字にする %s', ['item', '$j', '自分の値']), ['cat', '長い', '$出'],
          ['if', ['>', ['size', '$長い'], 130], [['if', ['>', '$r', 0], [C('分ける %s', ['&', '100', '$長い']), ['put', '自分の残り', '$j', 0]]]],   // 長い値は、メッセージと同じ送り方で
            [['if', ['<', ['+', ['size', '$束'], ['size', '$長い']], MAX - HEAD + 1], [['cat', '束', '$長い'], ['set', '順', '$j'], ['if', ['>', '$r', 0], [['put', '自分の残り', '$j', ['-', '$r', 1]], ['if', ['>', '$r', 1], [['set', '残り', 1]]]], [['set', 'おまけ', 0]]]], [['if', ['>', '$r', 0], [['set', '残り', 1]]]]]]]]]]],
      ['set', '回', ['%', ['+', '$回', 1], 100]], ['set', '落ち着き', ['*', ['=', '$状態', '接続'], ['+', 1, ['>', ['-', '$今', '$接続時'], 3]]]], ['set', '束', SEND], C('書く'), ['set', '急ぐ', ['+', 0, ['or', ['=', '$残り', 1], ['>', ['len', '待ち'], 0]]]]]);

    /* 始める・続ける・終わる */
    var zero = [];
    slots.forEach(function (n) { zero.push(['clear', n]); }); zero.push(['clear', 'いる'], ['repeat', N, [['push', 'いる', 0]].concat(slots.map(function (n) { return ['push', n, n === '前' || n === '相手' || n === '次' || n === '貯め' ? '' : 0]; }))]);
    ['鍵', '値', '持ち主', '待ち', '待ち回数', '出す名前', '出す値', '出す先', '届いた名前', '届いた値', '届いた人'].forEach(function (n) { zero.push(['clear', n]); });
    ['席', '番号', '人数', '最大', '親', '回', '通し', '順', '最後', '急ぐ'].forEach(function (n) { zero.push(['set', n, 0]); });
    D('空にする', [], zero);
    D('始める', [], [['set', '開始中', 0], C('空にする'), ['set', '状態', '接続中'], ['set', '身分', ['rnd', 10000, 99999]], ['set', '落ち着き', 0], ['set', '今', ['now']], ['set', '始めた時', '$今'],
      ['set', 'i', 1], ['set', '部屋番号', 7], ['repeat', ['size', '$部屋'], [['set', '部屋番号', ['%', ['+', ['*', '$部屋番号', 31], ['find', ['at', '$i', '$部屋'], '文字']], 8999]], ['inc', 'i']]], ['inc', '部屋番号', 1000]]);
    D('進める', [], [['inc', '拍'], C('受け取る'), ['if', ['=', '$状態', '接続中'], [['if', ['=', '$番号', 0], [['if', ['>', ['-', '$今', '$始めた時'], 2.5], [C('席を選ぶ'), ['if', ['>', '$席', 0], [C('番号を選ぶ')]]]]],
        [['if', ['>', ['-', '$今', '$接続時'], 1.5], [['set', '接続時', '$今'], ['set', '状態', '接続'], C('全部送り直す')]]]]]],   // 番号を選んでから少し待ち、重なりがなくなったら、入ったことにする
      ['if', ['and', ['>', '$番号', 0], ['>', ['-', '$今', '$最後'], ['-', 0.7, ['*', 0.59, '$急ぐ']]]], [C('送る')]]]);
    D('終わる', [], [['if', ['>', '$席', 0], [['set', '落ち着き', 9], ['set', '束', 0], ['set', '束', SEND], C('書く')]], C('空にする'), ['if', ['not', ['=', '$状態', '失敗']], [['set', '状態', '切断']]]]);
    b.on('始める', [C('始める'), ['until', ['=', '$望み', 0], [C('進める')]], C('終わる')]);
    b.on(null, [['if', ['=', '$開始中', 0], [C('空にする'), ['set', '状態', '切断']]]]);   // 旗を押したとき。先に部屋に入り始めていたら、何もしない
    /* 届いたメッセージを、名前ごとに1つずつ渡す(前の処理が終わるのを待つ) */
    hears.forEach(function (n, i) { b.V('内容 ' + n); b.V('人 ' + n); b.on('始める', [['forever', [['set', 'h' + i, ['find', n, '届いた名前']], ['if', ['>', '$h' + i, 0], [['set', '内容 ' + n, ['item', '$h' + i, '届いた値']], ['set', '人 ' + n, ['item', '$h' + i, '届いた人']], ['set', '内容', '$内容 ' + n], ['set', '人', '$人 ' + n], ['del', '届いた名前', '$h' + i], ['del', '届いた値', '$h' + i], ['del', '届いた人', '$h' + i], ['saywait', '届いた ' + n]]]]]]); });
  }

  /* 使う側のスプライトに置く定義 */
  function useJoin(b) { b.define(CJOIN, ['部屋'], [['if', ['not', ['=', ['arg', '部屋'], '']], [['set', '同じ', 0], ['if', ['and', ['=', ['&', 'x', '$部屋'], ['&', 'x', ['arg', '部屋']]], ['or', ['=', '$状態', '接続'], ['=', '$状態', '接続中']]], [['set', '前の拍', '$拍'], ['wait', 0.1], ['if', ['not', ['=', '$拍', '$前の拍']], [['set', '同じ', 1]]]]],
    ['if', ['=', '$同じ', 0], [['set', '部屋', ['arg', '部屋']], ['set', '望み', 1], ['set', '開始中', 1], ['set', '状態', '接続中'], ['say', '始める']]], ['waituntil', ['not', ['=', '$状態', '接続中']]]]]], false); }
  function useLeave(b) { b.define(CLEAVE, [], [['set', '望み', 0], ['if', ['not', ['=', '$状態', '切断']], [['set', '状態', '切断']]]]); }
  function useShare(b) { b.define(CSHARE, ['名前', '値'], [['set', 'u', ['find', ['arg', '名前'], '自分の鍵']], ['if', ['or', ['=', '$u', 0], ['not', ['=', ['&', 'x', ['item', '$u', '自分の値']], ['&', 'x', ['arg', '値']]]]], [
    ['if', ['=', '$u', 0], [['push', '自分の鍵', ['arg', '名前']], ['push', '自分の値', ['arg', '値']], ['push', '自分の残り', TIMES]], [['put', '自分の値', '$u', ['arg', '値']], ['put', '自分の残り', '$u', TIMES]]], ['set', '急ぐ', 1],
    ['if', ['>', '$番号', 0], [['set', 'u', ['find', ['&', '$番号', '|', ['arg', '名前']], '鍵']], ['if', ['=', '$u', 0], [['push', '鍵', ['&', '$番号', '|', ['arg', '名前']]], ['push', '値', ['arg', '値']], ['push', '持ち主', '$番号']], [['put', '値', '$u', ['arg', '値']]]]]]]]]); }
  function useSend(b) { b.define(CSEND, ['名前', '内容', '相手'], [['if', ['=', '$状態', '接続'], [['if', ['or', ['=', ['arg', '相手'], '全員'], ['>', ['arg', '相手'], 0]], [['push', '出す名前', ['arg', '名前']], ['push', '出す値', ['arg', '内容']], ['if', ['=', ['arg', '相手'], '全員'], [['push', '出す先', 0]], [['push', '出す先', ['floor', ['arg', '相手']]]]], ['set', '急ぐ', 1]]]]]]); }

  /* ---------- 保存するとき ---------- */
  function literal(x) { return x && Array.isArray(x[1]) ? String(x[1][1]) : ''; }
  function transpile(pj0) {
    var pj = clone(pj0), st = stageOf(pj), n = 0, no = { projectJson: pj0, converted: 0 }; if (!st) return no;
    if (!pj.targets.some(function (t) { return Object.keys(t.blocks || {}).some(function (i) { return isP(t.blocks[i]); }); })) return no;
    var used = 0; for (var i in st.variables || {}) if (st.variables[i][2]) used++;
    var N = Math.min(10, 10 - used); if (N < 2) { console.warn('[p2ps] クラウド変数の空きがないので、P2P通信を変換できません'); return no; }
    var names = [], hears = [], all = BASE + KANA;
    function add(l, x) { if (x !== '' && !l.some(function (y) { return y.toLowerCase() === x.toLowerCase(); })) l.push(x); }
    pj.targets.forEach(function (t) { for (var i in t.blocks) { var q = t.blocks[i]; if (!isP(q)) continue; var o = q.opcode.slice(ID.length + 1); if (o === 'whenMessage') add(hears, literal(q.inputs.NAME)); if (o === 'whenMessage' || o === 'send') add(names, literal(q.inputs.NAME)); if (o === 'share' || o === 'peerValue') add(names, literal(q.inputs.KEY)); } });
    names = names.slice(0, 99);
    /* 作品の中に出てくる文字(漢字など)も、送れるようにする */
    pj.targets.forEach(function (t) { var s = JSON.stringify(t.blocks || {}); for (var i in t.lists || {}) if (t.lists[i][1].length < 20000) s += t.lists[i][1].join(''); for (i in t.variables || {}) s += t.variables[i][1]; all += s.replace(/[\x00-\x7f\ud800-\udfff]/g, ''); });
    var seen = Object.create(null), chars = []; Array.from(all).forEach(function (c) { var k = c.toLowerCase(); if (!seen[k] && k.length === 1 && chars.length < 8000) { seen[k] = 1; chars.push(k); } });
    engine(st, N, names, hears, chars);
    pj.targets.forEach(function (t) {
      var ids = Object.keys(t.blocks || {}).filter(function (i) { return isP(t.blocks[i]); }); if (!ids.length) return; var b = builder(st, t, 'p2pu_'), B = b.B, kill = [];
      /* どの「届いたとき」の中にあるか */
      function hat(i) { var q = B[i], k = 0; while (q && q.parent && k++ < 100000) q = B[q.parent]; return q && (q.opcode === ID + '_whenMessage' ? literal(q.inputs.NAME) : q.p2pName) || ''; }
      var under = {}; ids.forEach(function (i) { var o = B[i].opcode; if (o === ID + '_data' || o === ID + '_from') under[i] = hat(i); });
      ids.forEach(function (i) {
        var q = B[i]; if (!isP(q) || q.opcode.indexOf(ID + '_menu_') === 0) return; var o = q.opcode.slice(ID.length + 1), I = q.inputs || {}; n++;
        function raw(k) { var x = I[k]; if (!x) return ''; x = x.map(function (y, j) { var z = j && typeof y === 'string' && B[y]; if (z && z.shadow && z.opcode.indexOf(ID + '_menu_') === 0) { kill.push(y); var f = z.fields[Object.keys(z.fields)[0]]; return [10, String(f[0])]; } return y; }); return { raw: x }; }
        function asVar(name) {   // 変数1つに置きかえる
          var v = b.V(name); if (q.topLevel) { B[i] = [12, v[0], v[1], q.x || 0, q.y || 0]; return; } delete B[i];
          var p = B[q.parent]; for (var k in p && p.inputs || {}) p.inputs[k] = p.inputs[k].map(function (y, j) { return j && y === i ? [12, v[0], v[1]] : y; });
        }
        function asBlock(e) { var id = b.ex(e, q.parent), m = B[id]; delete B[id]; m.topLevel = q.topLevel; if (q.topLevel) { m.x = q.x; m.y = q.y; } m.parent = q.parent; if (q.comment) m.comment = q.comment; B[i] = m; for (var k in m.inputs) m.inputs[k].forEach(function (y) { if (typeof y === 'string' && B[y]) B[y].parent = i; }); }
        if (o === 'join') { useJoin(b); b.call(i, CJOIN, [raw('ROOM')], false, q); }
        else if (o === 'leave') { useLeave(b); b.call(i, CLEAVE, [], true, q); }
        else if (o === 'share') { useShare(b); b.call(i, CSHARE, [raw('KEY'), raw('VALUE')], true, q); }
        else if (o === 'send') { useSend(b); b.call(i, CSEND, [raw('NAME'), raw('DATA'), raw('TO')], true, q); }
        else if (SIMPLE[o]) asVar(SIMPLE[o]);
        else if (o === 'data' || o === 'from') asVar((o === 'data' ? '内容' : '人') + (under[i] ? SP + under[i] : ''));
        else if (o === 'has') asBlock(['=', ['item', raw('N'), 'いる'], 1]);
        else if (o === 'isHost') asBlock(['=', '$親', 1]);
        else if (o === 'delay') asBlock(['item', raw('N'), '遅れ']);
        else if (o === 'peerValue') asBlock(['item', ['find', ['join', raw('N'), ['join', '|', raw('KEY')]], '鍵'], '値']);
        else if (o === 'whenMessage' || EV[o]) { q.opcode = 'event_whenbroadcastreceived'; q.fields = { BROADCAST_OPTION: b.E(EV[o] || '届いた ' + literal(I.NAME)) }; q.inputs = {}; }
        else { delete B[i]; kill.push(i); }
      });
      kill.forEach(function (i) { if (B[i] && !Array.isArray(B[i])) delete B[i]; });
    });
    (pj.monitors || []).forEach(function (m) { var o = String(m.opcode || '').replace(ID + '_', ''); if (m.opcode === ID + '_' + o && SIMPLE[o]) { m.id = 'p2p_v_' + SIMPLE[o]; m.opcode = 'data_variable'; m.params = { VARIABLE: P + SIMPLE[o] }; m.spriteName = null; } });
    if (pj.monitors) pj.monitors = pj.monitors.filter(function (m) { return String(m.opcode).indexOf(ID + '_') !== 0; });
    pj.extensions = (pj.extensions || []).filter(function (e) { return e !== ID; }); if (pj.extensionURLs) delete pj.extensionURLs[ID];
    return { projectJson: pj, converted: n };
  }

  /* ---------- 開くとき: 元のブロックへ ---------- */
  function restore(pj0) {
    var st = stageOf(pj0), none = { projectJson: pj0, restored: 0 }; if (!st || !st.variables || !st.variables['p2p_v_状態'] && !Object.keys(st.variables).some(function (i) { return st.variables[i][0] === P + '状態'; })) return none;
    var pj = clone(pj0), n = 0; st = stageOf(pj); var back = {}; for (var k in SIMPLE) back[P + SIMPLE[k]] = k; var left = false;
    pj.targets.forEach(function (t) {
      var B = t.blocks || {}, c = 0, dead = {};
      function nid() { var k; do k = 'p2pr_' + (++c).toString(36); while (B[k]); return k; }
      function mine(b) { if (!b || Array.isArray(b)) return false; var x; if (b.opcode === 'procedures_definition') { x = B[b.inputs.custom_block[1]]; return !!x && /^_p2p_ /.test(x.mutation.proccode); } if (b.opcode === 'event_whenbroadcastreceived') return b.fields.BROADCAST_OPTION[0] === P + '始める'; return b.opcode === 'event_whenflagclicked' && !!B[b.next] && B[b.next].opcode === 'control_if' && /"_p2p_開始中"/.test(JSON.stringify(sub(B[b.next]))); }
      function sub(b) { return [b].concat(Object.keys(b.inputs || {}).map(function (k) { var y = b.inputs[k][1]; return k === 'CONDITION' && B[y] ? B[y] : null; })); }
      (function walk(l) { while (l.length) { var i = l.pop(); if (typeof i !== 'string' || !B[i] || dead[i]) continue; dead[i] = 1; var b = B[i]; l.push(b.next); for (var k in b.inputs || {}) l.push(b.inputs[k][1], b.inputs[k][2]); } })(Object.keys(B).filter(function (i) { return mine(B[i]); }));
      Object.keys(dead).forEach(function (i) { delete B[i]; });
      function rep(a) { var nm = a[1]; if (back[nm]) return back[nm]; if (nm === P + '内容' || nm.indexOf(P + '内容 ') === 0) return 'data'; if (nm === P + '人' || nm.indexOf(P + '人 ') === 0) return 'from'; return null; }
      function make(o, parent, inputs) { var id = nid(); B[id] = { opcode: ID + '_' + o, next: null, parent: parent, inputs: inputs || {}, fields: {}, shadow: false, topLevel: false }; n++; return id; }
      function lit(x, d, num) { if (!x) return [1, [num ? 4 : 10, d]]; var y = clone(x); if (y[0] === 1 && !Array.isArray(y[1])) return y; if (y[0] === 1) y[1] = [num ? 4 : 10, String(y[1][1])]; else if (y.length < 3) y = [3, y[1], [num ? 4 : 10, d]]; else if (Array.isArray(y[2]) && y[2][0] !== 12 && y[2][0] !== 13) y[2] = [num ? 4 : 10, String(y[2][1])]; return y; }
      function own(i) { for (var k in B[i].inputs) B[i].inputs[k].forEach(function (y) { if (typeof y === 'string' && B[y]) B[y].parent = i; }); }
      function isList(b, name) { return b && b.fields && b.fields.LIST && b.fields.LIST[0] === P + name; }
      Object.keys(B).forEach(function (i) {
        var b = B[i], I, x, y, z; if (!b) return;
        if (Array.isArray(b)) { if (b[0] === 12 && (x = rep(b))) { B[i] = { opcode: ID + '_' + x, next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: b[3], y: b[4] }; n++; } return; }
        I = b.inputs || {};
        for (var k in I) I[k] = I[k].map(function (v, j) { var r = j && Array.isArray(v) && v[0] === 12 && rep(v); return r ? make(r, i) : v; });
        function turn(o, inputs) { b.opcode = ID + '_' + o; b.inputs = inputs; b.fields = {}; delete b.mutation; own(i); n++; }
        if (b.opcode === 'procedures_call') {
          x = b.mutation.proccode; var A = []; try { A = JSON.parse(b.mutation.argumentids); } catch (_) {}
          if (x === CJOIN) turn('join', { ROOM: lit(I[A[0]], '') }); else if (x === CLEAVE) turn('leave', {}); else if (x === CSHARE) turn('share', { KEY: lit(I[A[0]], ''), VALUE: lit(I[A[1]], '') });
          else if (x === CSEND) { y = lit(I[A[2]], '全員'); z = nid(); var last = y[y.length - 1]; B[z] = { opcode: ID + '_menu_to', next: null, parent: i, inputs: {}, fields: { to: [Array.isArray(last) ? String(last[1]) : '全員', null] }, shadow: true, topLevel: false }; y[y.length - 1] = z; turn('send', { NAME: lit(I[A[0]], ''), DATA: lit(I[A[1]], ''), TO: y }); }
          else if (/^_p2p_ /.test(x)) left = true;
        } else if (b.opcode === 'event_whenbroadcastreceived') {
          x = b.fields.BROADCAST_OPTION[0]; if (x === P + EV.whenEnter) turn('whenEnter', {}); else if (x === P + EV.whenLeave) turn('whenLeave', {}); else if (x.indexOf(HEAR) === 0) turn('whenMessage', { NAME: [1, [10, x.slice(HEAR.length)]] });
        } else if (b.opcode === 'operator_equals') {
          x = I.OPERAND1; y = x && B[x[1]]; if (y && y.opcode === 'data_itemoflist' && isList(y, 'いる')) { z = y.inputs.INDEX; delete B[x[1]]; turn('has', { N: lit(z, '1', true) }); } else if (x && Array.isArray(x[1]) && x[1][1] === P + '親') turn('isHost', {});
        } else if (b.opcode === 'data_itemoflist' && isList(b, '遅れ')) turn('delay', { N: lit(I.INDEX, '1', true) });
        else if (b.opcode === 'data_itemoflist' && isList(b, '値')) {
          x = I.INDEX && I.INDEX[1]; y = B[x]; var j1 = y && y.inputs.ITEM && y.inputs.ITEM[1], q1 = B[j1], j2 = q1 && q1.inputs.STRING2[1], q2 = B[j2]; if (!isList(y, '鍵') || !q2) { left = true; return; }
          z = { N: lit(q1.inputs.STRING1, '1', true), KEY: lit(q2.inputs.STRING2, '') }; delete B[x]; delete B[j1]; delete B[j2]; turn('peerValue', z);
        }
      });
      /* 中に入っていた変数の形の入力(番号など)は、上で作った物の中にも残るので、もう一度見る */
      Object.keys(B).forEach(function (i) { var b = B[i]; if (!b || Array.isArray(b)) return; for (var k in b.inputs || {}) b.inputs[k] = b.inputs[k].map(function (v, j) { var r = j && Array.isArray(v) && v[0] === 12 && rep(v); return r ? make(r, i) : v; }); });
    });
    (pj.monitors || []).forEach(function (m) { var o = m.opcode === 'data_variable' && back[m.params && m.params.VARIABLE]; if (o) { m.id = ID + '_' + o; m.opcode = ID + '_' + o; m.params = {}; } });
    if (!left) { ['variables', 'lists', 'broadcasts'].forEach(function (k) { for (var i in st[k] || {}) { var nm = k === 'broadcasts' ? st[k][i] : st[k][i][0]; if (nm.indexOf(P) === 0 || k === 'variables' && /^☁ p2p\d+$/.test(nm)) delete st[k][i]; } }); if (pj.monitors) pj.monitors = pj.monitors.filter(function (m) { var v = m.params && (m.params.VARIABLE || m.params.LIST) || ''; return v.indexOf(P) !== 0 && !/^☁ p2p\d+$/.test(v); }); }
    pj.extensions = pj.extensions || []; if (pj.extensions.indexOf(ID) < 0) pj.extensions.push(ID); pj.extensionURLs = pj.extensionURLs || {}; if (!pj.extensionURLs[ID]) pj.extensionURLs[ID] = URL;
    return { projectJson: pj, restored: n };
  }
  root.__twP2pTranspile = transpile; root.__twP2pRestore = restore;
  if (typeof document === 'undefined') return;

  /* ---------- 読み込み・保存につなぐ(OBJ の変換より外側) ---------- */
  function uses(vm) { return vm.runtime.targets.some(function (t) { var B = t.blocks && t.blocks._blocks; for (var i in B) if (isP(B[i])) return true; return false; }); }
  function hook() {
    var vm = root.__scaf && root.__scaf.vm; if (!vm || !vm.saveProjectSb3 || !vm.loadProject || !vm.__twObjWrapped) return false; if (vm.__twP2pWrapped) return true; vm.__twP2pWrapped = true;
    var save = vm.saveProjectSb3.bind(vm), load = vm.loadProject.bind(vm);
    vm.saveProjectSb3 = async function (type) {
      var blob = await save(type); if (vm.__twNoConvert || !uses(vm)) return blob;
      try { var zip = await vm.exports.JSZip.loadAsync(blob), r = transpile(JSON.parse(await zip.file('project.json').async('string'))); if (!r.converted) return blob; zip.file('project.json', JSON.stringify(r.projectJson)); return zip.generateAsync({ type: type || 'blob', mimeType: 'application/x.scratch.sb3', compression: 'DEFLATE' }); } catch (e) { console.warn('[p2ps] 保存の変換:', e); return blob; }
    };
    vm.loadProject = async function (input) {
      try {
        if (input && typeof input !== 'string') { var zip = await vm.exports.JSZip.loadAsync(input), f = zip.file('project.json'), tx = f ? await f.async('string') : ''; if (tx.indexOf('_p2p_') >= 0) { var r = restore(JSON.parse(tx)); if (r.restored) { zip.file('project.json', JSON.stringify(r.projectJson)); input = await zip.generateAsync({ type: 'arraybuffer' }); } } }
      } catch (e) { console.warn('[p2ps] 読み込みの変換:', e); }
      return load(input);
    };
    return true;
  }
  if (!hook()) var tm = setInterval(function () { if (hook()) clearInterval(tm); }, 200);
})(typeof globalThis !== 'undefined' ? globalThis : this);
