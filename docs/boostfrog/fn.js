/* 拡張機能「関数とポインタ」: 関数を値にする / リストをまとめて加工する(map・filter) / ポインタ
   しくみ: どのブロックも「ふつうのブロックと定義ブロック」に開いてから動かす。
     ・動かす時 … スクリプトをコンパイルする直前に、ブロックの写しを作って開く(元のブロックはそのまま)
     ・保存する時 … project.json を同じやり方で開く。そのあとは「返す」やローカル変数の変換に任せるので、Scratch でも動く
   開く処理(expand)は1つだけなので、エディタと Scratch で動きが変わらない。
   値の形: 関数は「ƒ 名前 ( )」、変数のポインタは「@名前」、リストのポインタは「番号@名前」、新しいポインタは「番号#」 */
(function (root) {
  'use strict';
  var ID = 'twcfn', PRE = ID + '_', MEM = 'twcfn_mem', MEMNAME = 'ポインタのメモリ', HID = /^_(so|op|xm|cp|rc|bit|st|fn|obj|ll|lv|tw)[a-z]*_ ?/;

  /* ---------- エディタの中のブロック(形と選ぶ欄だけ) ---------- */
  function extension(Scratch) {
    var BT = Scratch.BlockType, S = Scratch.ArgumentType.STRING, N = Scratch.ArgumentType.NUMBER, FN = function () { return typeof window !== 'undefined' && window.__twFn; };
    var warned = false, no = function () { if (!warned) { warned = true; console.warn('[fn] このスクリプトは変換(コンパイル)できなかったため、「関数とポインタ」のブロックを動かせません'); } return ''; };
    var menu = function (kind) { return function () { var l = FN() ? FN().names(kind) : []; return l.length ? l : [{ text: kind === 'fn' ? '先に定義を作る' : kind === 'list' ? '先にリストを作る' : '先に変数を作る', value: '' }]; }; };
    class Fn {
      getInfo() {
        var L = { type: S, menu: 'lists' }, A = function (d) { return { type: S, defaultValue: d === undefined ? '' : d }; }, C = BT.COMMAND, R = BT.REPORTER;
        return { id: '__ID__', name: '関数とポインタ', color1: '#4b5bd6', color2: '#3f4dbd', color3: '#333f9f',
          blocks: [
            { blockType: BT.LABEL, text: '関数を値にする' },
            { opcode: 'f', blockType: R, text: '関数 [DEF]', disableMonitor: true, arguments: { DEF: { type: S, menu: 'fns' } } },
            { opcode: 'run0', blockType: C, text: '[F] を実行', arguments: { F: A() } },
            { opcode: 'run', blockType: C, text: '[F] に [A] [B] [C] を渡して実行', arguments: { F: A(), A: A(), B: A(), C: A() } },
            { opcode: 'call', blockType: R, text: '[F] に [A] [B] [C] を渡した答え', arguments: { F: A(), A: A(), B: A(), C: A() } },
            { blockType: BT.LABEL, text: 'ポインタ' },
            { opcode: 'pv', blockType: R, text: '変数 [V] のポインタ', disableMonitor: true, arguments: { V: { type: S, menu: 'vars' } } },
            { opcode: 'pl', blockType: R, text: 'リスト [L] の [N] 番目のポインタ', arguments: { L: L, N: { type: N, defaultValue: 1 } } },
            { opcode: 'get', blockType: R, text: 'ポインタ [P] の値', arguments: { P: A() } },
            { opcode: 'set', blockType: C, text: 'ポインタ [P] の値を [X] にする', arguments: { P: A(), X: A('0') } },
            { opcode: 'chg', blockType: C, text: 'ポインタ [P] の値を [X] ずつ変える', arguments: { P: A(), X: { type: N, defaultValue: 1 } } },
            { opcode: 'add', blockType: R, text: 'ポインタ [P] の [N] つ先', arguments: { P: A(), N: { type: N, defaultValue: 1 } } },
            { opcode: 'alloc', blockType: R, text: '新しいポインタを [N] 個作る', arguments: { N: { type: N, defaultValue: 1 } } },
            { opcode: 'free', blockType: C, text: '新しいポインタを全部消す' },
            /* 中だけで使う(開いたあとの、繰り返しと入れ物) */
            { opcode: '_vscope', blockType: BT.CONDITIONAL, branchCount: 1, text: '_', hideFromPalette: true },
            { opcode: '_lscope', blockType: BT.CONDITIONAL, branchCount: 1, text: '_', hideFromPalette: true }
          ],
          menus: { fns: { acceptReporters: false, items: 'mFn' }, lists: { acceptReporters: false, items: 'mList' }, vars: { acceptReporters: false, items: 'mVar' } } };
      }
    }
    var P = Fn.prototype; P.mFn = menu('fn'); P.mList = menu('list'); P.mVar = menu('var');
    ['f', 'run0', 'run', 'call', 'pv', 'pl', 'get', 'set', 'chg', 'add', 'alloc', 'free', '_vscope', '_lscope'].forEach(function (k) { P[k] = no; });
    Scratch.extensions.register(new Fn());
  }
  root.__twFnExtSource = '(' + extension.toString().replace(/__ID__/g, ID) + ')(Scratch);';

  /* このファイルで開くブロック: 拡張機能の twcfn_〜 と、リストの標準ブロック(全部を加工・取り出す・値・番号) */
  var STD = { data_listmap: 'map', data_listfilter: 'filter', data_listval: 'val', data_listidx: 'idx' };
  function kind(op) { op = String(op); return STD[op] || (op.slice(0, PRE.length) === PRE ? op.slice(PRE.length) : ''); }

  /* ---------- 名前 ---------- */
  function label(code) { return String(code).replace(/%b/g, '<>').replace(/%[sn]/g, '( )'); }
  /* Scratch の「=」は大文字と小文字を区別しないので、そこだけが違う名前には番号を付けて、必ず見分けられるようにする */
  function uniq(names) {
    var o = Object.create(null), used = Object.create(null);
    names.slice().sort().forEach(function (n) { if (o[n] !== undefined) return; var x = n, k = 1; while (used[x.toLowerCase()]) x = n + '~' + (++k); used[x.toLowerCase()] = 1; o[n] = x; });
    return o;
  }

  /* ---------- ブロックの作り方の違い(エディタの中の形 / project.json の形)を吸収する ---------- */
  function RT(B, run) {   // エディタの中の形
    var n = 0, me = { B: B, live: true,
      id: function () { var i; do { i = 'twfn' + (++n).toString(36) + (run || ''); } while (B[i]); return i; },
      put: function (id, op, inputs, fields, mut, x) { var b = { id: id, opcode: op, next: null, parent: null, shadow: false, topLevel: false, inputs: {}, fields: {} }; for (var k in inputs || {}) { var q = inputs[k]; if (!q) continue; b.inputs[k] = { name: k, block: q.block, shadow: q.shadow === undefined ? null : q.shadow }; [q.block, q.shadow].forEach(function (y) { if (y && B[y]) B[y].parent = id; }); } for (k in fields || {}) b.fields[k] = { name: k, value: fields[k][0], id: fields[k][1] }; if (mut) b.mutation = mut; for (k in x || {}) b[k] = x[k]; B[id] = b; return id; },
      lit: function (v) { var i = me.put(me.id(), 'text', {}, { TEXT: [String(v)] }, null, { shadow: true }); return { block: i, shadow: i }; },
      blk: function (i) { return { block: i, shadow: null }; }, bool: function (i) { return { block: i, shadow: null }; },
      vr: function (v) { return me.blk(me.put(me.id(), 'data_variable', {}, { VARIABLE: [v[0], v[1]] })); },
      inp: function (b, k) { return b.inputs[k] && (b.inputs[k].block || b.inputs[k].shadow) ? { block: b.inputs[k].block || b.inputs[k].shadow, shadow: b.inputs[k].shadow } : null; },
      has: function (b, k) { var q = b.inputs[k]; return q && q.block && B[q.block] ? q.block : null; },
      fld: function (b, k) { return b.fields[k] ? String(b.fields[k].value) : ''; }, fid: function (b, k) { return b.fields[k] && b.fields[k].id; },
      kids: function (b) { var o = []; for (var k in b.inputs) { [b.inputs[k].block, b.inputs[k].shadow].forEach(function (y) { if (y && B[y] && o.indexOf(y) < 0) o.push(y); }); } return o; } };
    return me;
  }
  function JS(B) {   // project.json の形
    var n = 0, me = { B: B, live: false,
      id: function () { var i; do { i = 'twfn_' + (++n).toString(36); } while (B[i]); return i; },
      put: function (id, op, inputs, fields, mut, x) { var b = { opcode: op, next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: false }; for (var k in inputs || {}) { var q = inputs[k]; if (!q) continue; b.inputs[k] = q; for (var j = 1; j < q.length; j++) if (typeof q[j] === 'string' && B[q[j]]) B[q[j]].parent = id; } for (k in fields || {}) b.fields[k] = [fields[k][0], fields[k][1] === undefined ? null : fields[k][1]]; if (mut) b.mutation = mut; for (k in x || {}) b[k] = x[k]; B[id] = b; return id; },
      lit: function (v) { return [1, [10, String(v)]]; }, blk: function (i) { return [3, i, [10, '']]; }, bool: function (i) { return [2, i]; },
      vr: function (v) { return [3, [12, v[0], v[1]], [10, '']]; },
      inp: function (b, k) { return b.inputs[k] && b.inputs[k][1] ? b.inputs[k].slice() : null; },
      has: function (b, k) { var q = b.inputs[k]; return q && q[1] && (typeof q[1] !== 'string' || B[q[1]]) ? q[1] : null; },
      fld: function (b, k) { return b.fields[k] ? String(b.fields[k][0]) : ''; }, fid: function (b, k) { return b.fields[k] && b.fields[k][1]; },
      kids: function (b) { var o = []; for (var k in b.inputs || {}) for (var j = 1; j < b.inputs[k].length; j++) if (typeof b.inputs[k][j] === 'string' && B[b.inputs[k][j]]) o.push(b.inputs[k][j]); return o; } };
    return me;
  }

  /* ---------- 作品全体から集める情報 ----------
     targets: [{ stage, blocks, vars: {id: [名前, 種類]} , api }] */
  function survey(targets) {
    var fns = [], vars = [], lists = [], mem = false, any = false;
    targets.forEach(function (t) {
      t.used = false; t.codes = [];
      for (var i in t.blocks) {
        var b = t.blocks[i]; if (!b || Array.isArray(b)) continue;
        if (b.opcode === 'procedures_prototype' && b.mutation && !HID.test(b.mutation.proccode)) { fns.push(b.mutation.proccode); if (!t.codes.some(function (c) { return c.code === b.mutation.proccode; })) t.codes.push({ code: b.mutation.proccode, ids: JSON.parse(b.mutation.argumentids || '[]') }); continue; }
        if (!kind(b.opcode)) continue; any = t.used = true;
        if (b.opcode === PRE + 'pv') vars.push(t.api.fld(b, 'V')); else if (b.opcode === PRE + 'pl') lists.push(t.api.fld(b, 'L')); else if (b.opcode === PRE + 'alloc' || b.opcode === PRE + 'free') mem = true;
      }
    });
    return { any: any, mem: mem, fn: uniq(fns.map(label)), v: uniq(vars.filter(Boolean)), l: uniq(lists.filter(Boolean)) };
  }

  /* ---------- 開く ---------- */
  function expand(t, stage, info) {
    var A = t.api, B = A.B, made = {}, site = 0, count = 0, y0 = 0;
    var find = function (name, type) { var a = [t, stage]; for (var j = 0; j < 2; j++) for (var i in a[j].vars) if (a[j].vars[i][0] === name && a[j].vars[i][1] === type) return [name, i]; return null; };
    /* 式: 文字と数 / ['in', 入力] / ['v', 変数] / ['arg', 名前] / ['lv', ローカル変数] / [演算, …] */
    var OPS = { '+': ['operator_add', 'NUM1', 'NUM2'], '-': ['operator_subtract', 'NUM1', 'NUM2'], join: ['operator_join', 'STRING1', 'STRING2'], letter: ['operator_letter_of', 'LETTER', 'STRING'], len: ['operator_length', 'STRING'], '=': ['operator_equals', 'OPERAND1', 'OPERAND2'], '>': ['operator_gt', 'OPERAND1', 'OPERAND2'], or: ['operator_or', 'OPERAND1', 'OPERAND2'], not: ['operator_not', 'OPERAND'] }, BOOL = { '=': 1, '>': 1, or: 1, not: 1 };
    var LF = function (l) { return { LIST: [l[0], l[1]] }; }, lname = function (n) { return A.lit(n); };
    function ex(e) {
      if (!Array.isArray(e)) return A.lit(e);
      var k = e[0], o = OPS[k], i = {};
      if (k === 'in') return e[1] || A.lit('');
      if (k === 'v') return A.vr(e[1]);
      if (k === 'arg') return A.blk(A.put(A.id(), 'argument_reporter_string_number', {}, { VALUE: [e[1]] }));
      if (k === 'lv') return A.blk(A.put(A.id(), 'localVars_get', { NAME: lname(e[1]) }));
      if (k === 'lli') return A.blk(A.put(A.id(), 'localLists_item', { NAME: lname(e[1]), INDEX: ex(e[2]) }));
      if (k === 'lll') return A.blk(A.put(A.id(), 'localLists_length', { NAME: lname(e[1]) }));
      if (k === 'floor') return A.blk(A.put(A.id(), 'operator_mathop', { NUM: ex(e[1]) }, { OPERATOR: ['floor'] }));
      if (k === 'item') return A.blk(A.put(A.id(), 'data_itemoflist', { INDEX: ex(e[2]) }, LF(e[1])));
      if (k === 'llen') return A.blk(A.put(A.id(), 'data_lengthoflist', {}, LF(e[1])));
      if (k === 'call') return A.blk(callOf(e[1], e.slice(2), true));
      for (var j = 1; j < o.length; j++) i[o[j]] = ex(e[j]);
      return A[BOOL[k] ? 'bool' : 'blk'](A.put(A.id(), o[0], i));
    }
    /* 定義 name を呼ぶブロック。answer: 答えを使う */
    function callOf(d, args, answer, id) {
      var i = {}; d.ids.forEach(function (a, k) { i[a] = args[k] === undefined ? A.lit('') : ex(args[k]); });
      var m = { tagName: 'mutation', children: [], proccode: d.code, argumentids: JSON.stringify(d.ids), warp: d.warp ? 'true' : 'false' }; if (answer) m.return = '1';
      return A.put(id || A.id(), 'procedures_call', i, {}, m);
    }
    /* 文 */
    function st(s) {
      var k = s[0], sub = function (l) { var f = seq(l); return f ? { SUBSTACK: A.bool(f) } : {}; }, a;
      if (k === 'raw') return s[1];
      if (k === 'ret') return A.put(A.id(), 'procedures_return', { VALUE: ex(s[1]) });
      if (k === 'if') { a = sub(s[2]); a.CONDITION = ex(s[1]); return A.put(A.id(), 'control_if', a); }
      if (k === 'until') { a = sub(s[2]); a.CONDITION = ex(s[1]); return A.put(A.id(), 'control_repeat_until', a); }
      if (k === 'rep') { a = sub(s[2]); a.TIMES = ex(s[1]); return A.put(A.id(), 'control_repeat', a); }
      if (k === 'let') { a = sub(s[3]); a.NAME = lname(s[1]); a.VALUE = ex(s[2]); return A.put(A.id(), A.live ? PRE + '_vscope' : 'localVars_withScope', a); }
      if (k === 'lets') { a = sub(s[2]); a.NAME = lname(s[1]); return A.put(A.id(), A.live ? PRE + '_lscope' : 'localLists_withScope', a); }
      if (k === 'lset') return A.put(A.id(), 'localVars_set', { NAME: lname(s[1]), VALUE: ex(s[2]) });
      if (k === 'lchg') return A.put(A.id(), 'localVars_change', { NAME: lname(s[1]), DELTA: ex(s[2]) });
      if (k === 'lladd') return A.put(A.id(), 'localLists_add', { NAME: lname(s[1]), ITEM: ex(s[2]) });
      if (k === 'set') return A.put(A.id(), 'data_setvariableto', { VALUE: ex(s[2]) }, { VARIABLE: [s[1][0], s[1][1]] });
      if (k === 'chg') return A.put(A.id(), 'data_changevariableby', { VALUE: ex(s[2]) }, { VARIABLE: [s[1][0], s[1][1]] });
      if (k === 'add') return A.put(A.id(), 'data_addtolist', { ITEM: ex(s[2]) }, LF(s[1]));
      if (k === 'put') return A.put(A.id(), 'data_replaceitemoflist', { INDEX: ex(s[2]), ITEM: ex(s[3]) }, LF(s[1]));
      if (k === 'clr') return A.put(A.id(), 'data_deletealloflist', {}, LF(s[1]));
      throw Error('fn: ' + k);
    }
    function seq(l) { var first = null, prev = null; l.forEach(function (s) { var i = st(s); if (prev) { B[prev].next = i; B[i].parent = prev; } else first = i; prev = i; }); return first; }
    /* 定義を1つ作る。同じ名前のものは1回だけ */
    function def(name, args, warp, body) {
      if (made[name]) return made[name];
      var ids = args.map(function (_, i) { return 'a' + i; }), code = '_fn_ ' + name + args.map(function () { return ' %s'; }).join(''), d = made[name] = { code: code, ids: ids, warp: warp }, inn = {}, p = A.id(), top = A.id();
      B[p] = B[top] = {};
      args.forEach(function (a, i) { inn[ids[i]] = A.live ? (function () { var x = A.put(A.id(), 'argument_reporter_string_number', {}, { VALUE: [a] }, null, { shadow: true }); return { block: x, shadow: x }; })() : [1, A.put(A.id(), 'argument_reporter_string_number', {}, { VALUE: [a] }, null, { shadow: true })]; });
      A.put(p, 'procedures_prototype', inn, {}, { tagName: 'mutation', children: [], proccode: code, argumentids: JSON.stringify(ids), argumentnames: JSON.stringify(args), argumentdefaults: JSON.stringify(args.map(function () { return ''; })), warp: warp ? 'true' : 'false' }, { shadow: true });
      A.put(top, 'procedures_definition', { custom_block: A.live ? { block: p, shadow: p } : [1, p] }, {}, null, { topLevel: true, x: 4200, y: (y0 += 700) }); t.tops.push(top);
      var f = seq(body(d)); if (f) { B[top].next = f; B[f].parent = top; } return d;
    }

    /* 関数の呼び出し: 名前で分かれる定義 */
    function dispatch() {
      return def('実行', ['関数', '1', '2', '3'], false, function () {
        return t.codes.map(function (c) {
          var slot = String(c.code).match(/%[bsn]/g) || [], args = c.ids.map(function (_, i) { var a = i < 3 ? ['arg', String(i + 1)] : ''; return slot[i] === '%b' ? ['not', ['or', ['=', a, ''], ['or', ['=', a, '0'], ['=', a, 'false']]]] : a; });
          return ['if', ['=', ['arg', '関数'], 'ƒ ' + info.fn[label(c.code)]], [['ret', ['call', { code: c.code, ids: c.ids, warp: false }].concat(args)]]];
        });
      });
    }
    var AT = function (f) { return ['=', ['letter', 1, ['arg', 'ポインタ']], '@']; };
    function vlist() { return Object.keys(info.v).map(function (n) { return [find(n, ''), '@' + info.v[n]]; }).filter(function (x) { return x[0]; }); }
    function llist() { var o = Object.keys(info.l).map(function (n) { return [find(n, 'list'), '@' + info.l[n]]; }).filter(function (x) { return x[0]; }); if (info.mem) o.push([[MEMNAME, stage.mem], '#']); return o; }
    /* 「12@名前」の 12 を取り出す。ポインタでなければ空 */
    function numOf() {
      return def('ポインタの番号', ['ポインタ'], true, function () {
        var at = ['letter', ['lv', '_fn_i'], ['arg', 'ポインタ']];
        return [['let', '_fn_i', 1, [['let', '_fn_n', '', [
          ['until', ['or', ['or', ['=', at, '@'], ['=', at, '#']], ['>', ['lv', '_fn_i'], ['len', ['arg', 'ポインタ']]]], [['lset', '_fn_n', ['join', ['lv', '_fn_n'], at]], ['lchg', '_fn_i', 1]]],
          ['if', ['>', ['lv', '_fn_i'], ['len', ['arg', 'ポインタ']]], [['ret', '']]],
          ['ret', ['lv', '_fn_n']]]]]]];
      });
    }
    /* ポインタの種類ごとに分かれる: v(変数, 名前) と l(リスト, 印) が、それぞれの時の文を返す */
    function place(v, l) {
      var o = [['if', AT(), vlist().map(function (x) { return ['if', ['=', ['arg', 'ポインタ'], x[1]], v(x[0])]; }).concat([['ret', '']])]], ls = llist(); if (!ls.length) return o;
      return o.concat([['let', '_fn_k', ['call', numOf(), ['arg', 'ポインタ']], [['if', ['not', ['=', ['lv', '_fn_k'], '']], ls.map(function (x) { return ['if', ['=', ['arg', 'ポインタ'], ['join', ['lv', '_fn_k'], x[1]]], l(x[0], x[1])]; })]]]]);
    }
    var K = ['lv', '_fn_k'], OPD = {
      get: function () { return def('ポインタの値', ['ポインタ'], true, function () { return place(function (v) { return [['ret', ['v', v]]]; }, function (l) { return [['ret', ['item', l, K]]]; }); }); },
      set: function () { return def('ポインタに入れる', ['ポインタ', '値'], true, function () { return place(function (v) { return [['set', v, ['arg', '値']], ['ret', '']]; }, function (l) { return [['put', l, K, ['arg', '値']], ['ret', '']]; }); }); },
      chg: function () { return def('ポインタを変える', ['ポインタ', '値'], true, function () { return place(function (v) { return [['chg', v, ['arg', '値']], ['ret', '']]; }, function (l) { return [['put', l, K, ['+', ['item', l, K], ['arg', '値']]], ['ret', '']]; }); }); },
      add: function () { return def('ポインタを進める', ['ポインタ', '数'], true, function () { return place(function (v) { return [['if', ['=', ['floor', ['arg', '数']], 0], [['ret', ['arg', 'ポインタ']]]]]; }, function (l, s) { return [['ret', ['join', ['+', K, ['floor', ['arg', '数']]], s]]]; }); }); },
      alloc: function () { return def('新しいポインタ', ['数'], true, function () { var m = [MEMNAME, stage.mem]; return [['let', '_fn_k', ['+', ['llen', m], 1], [['rep', ['floor', ['arg', '数']], [['add', m, 0]]], ['ret', ['join', K, '#']]]]]; }); } };

    /* 元のブロックを、同じ場所・同じIDのまま、別のブロックに変える */
    function swap(id, make) {
      var o = B[id], keep = { next: o.next, parent: o.parent, topLevel: o.topLevel, x: o.x, y: o.y, comment: o.comment }; make(o);
      for (var k in keep) if (keep[k] !== undefined) B[id][k] = keep[k]; count++;
    }
    var nothing = function (id) { swap(id, function () { A.put(id, 'control_if', { CONDITION: ex(['=', '', '1']) }); }); }, text = function (id, a, b) { swap(id, function () { A.put(id, 'operator_join', { STRING1: ex(a), STRING2: ex(b) }); }); };

    /* 標準のリスト欄: IDで探し、無ければ名前で探す */
    function listOf(o, k) { var i = A.fid(o, k), a = [t, stage]; for (var j = 0; i && j < 2; j++) if (a[j].vars[i] && a[j].vars[i][1] === 'list') return [a[j].vars[i][0], i]; return find(A.fld(o, k), 'list'); }
    /* リストの加工。計算の部分は、専用の定義の中へ移す(1つ終わるごとに画面を待たないように) */
    function work(id, o, filter) {
      var L = listOf(o, 'LIST'), OUT = listOf(o, 'LIST2'), root0 = A.has(o, 'X'), n, caps = [], names = [];
      if (!L || !OUT) return nothing(id);
      n = ++site; var V = '_fn_v' + n, I = '_fn_i' + n, R = '_fn_r' + n, C = '_fn_c' + n, X = A.inp(o, 'X'), todo = typeof root0 === 'string' ? [root0] : [];
      while (todo.length) {
        var i = todo.pop(), b = B[i]; if (!b) continue;
        if (kind(b.opcode) === 'val' || kind(b.opcode) === 'idx') { (function (i, nm) { swap(i, function () { A.put(i, 'localVars_get', { NAME: lname(nm) }); }); })(i, kind(b.opcode) === 'val' ? V : I); continue; }
        if (/^argument_reporter_/.test(b.opcode) && !b.shadow) {   // 囲んでいる定義の引数は、渡して持っていく
          var q = A.fld(b, 'VALUE'), bo = b.opcode === 'argument_reporter_boolean', key = (bo ? 'b:' : 's:') + q, at = names.indexOf(key);
          if (at < 0) { at = names.push(key) - 1; caps.push(['in', A.blk(A.put(A.id(), b.opcode, {}, { VALUE: [q] }))]); }
          (function (i, at, bo) { swap(i, function () { if (bo) A.put(i, 'operator_equals', { OPERAND1: ex(['arg', '渡す' + (at + 1)]), OPERAND2: ex('true') }); else A.put(i, 'argument_reporter_string_number', {}, { VALUE: ['渡す' + (at + 1)] }); }); })(i, at, bo); continue;
        }
        todo.push.apply(todo, A.kids(b));
      }
      var push = ['lladd', R, filter ? ['lv', V] : ['in', X]];
      var d = def('加工' + n, names.map(function (_, i) { return '渡す' + (i + 1); }), true, function () {
        return [['lets', R, [['let', I, 0, [['rep', ['llen', L], [['lchg', I, 1], ['let', V, ['item', L, ['lv', I]], filter ? X ? [['if', ['in', X], [push]]] : [] : [push]]]]]], ['clr', OUT], ['let', C, 0, [['rep', ['lll', R], [['lchg', C, 1], ['add', OUT, ['lli', R, ['lv', C]]]]]]]]]];
      });
      swap(id, function () { callOf(d, caps, false, id); });
    }

    var mine = Object.keys(B).filter(function (i) { return B[i] && !Array.isArray(B[i]) && kind(B[i].opcode); }), arg = function (o, k) { return ['in', A.inp(o, k)]; };
    mine.forEach(function (id) { var o = B[id]; var k = kind(o.opcode); if (k === 'map' || k === 'filter') work(id, o, k === 'filter'); });
    mine.forEach(function (id) {
      var o = B[id], k = kind(o.opcode), nm;
      if (!k) return;
      if (k === 'f') { nm = info.fn[A.fld(o, 'DEF')]; return text(id, A.fld(o, 'DEF') ? 'ƒ ' + (nm === undefined ? A.fld(o, 'DEF') : nm) : '', ''); }
      if (k === 'val' || k === 'idx') return text(id, '', '');
      if (k === 'run0' || k === 'run' || k === 'call') return swap(id, function () { callOf(dispatch(), [arg(o, 'F')].concat(k === 'run0' ? [] : [arg(o, 'A'), arg(o, 'B'), arg(o, 'C')]), k === 'call', id); });
      if (k === 'pv') { nm = info.v[A.fld(o, 'V')]; return text(id, nm === undefined ? '' : '@' + nm, ''); }
      if (k === 'pl') { nm = info.l[A.fld(o, 'L')]; return nm === undefined ? text(id, '', '') : text(id, ['floor', arg(o, 'N')], '@' + nm); }
      if (k === 'free') return swap(id, function () { A.put(id, 'data_deletealloflist', {}, { LIST: [MEMNAME, stage.mem] }); });
      if (k === 'get') return swap(id, function () { callOf(OPD.get(), [arg(o, 'P')], true, id); });
      if (k === 'alloc') return swap(id, function () { callOf(OPD.alloc(), [arg(o, 'N')], true, id); });
      if (k === 'add') return swap(id, function () { callOf(OPD.add(), [arg(o, 'P'), arg(o, 'N')], true, id); });
      if (k === 'set' || k === 'chg') return swap(id, function () { callOf(OPD[k](), [arg(o, 'P'), arg(o, 'X')], false, id); });
      nothing(id);
    });
    return count;
  }

  /* ---------- 保存する時: project.json を開く ---------- */
  root.__twFnConvert = function (pj) {
    if (!pj || !Array.isArray(pj.targets)) return 0;
    var ts = pj.targets.map(function (t) { var v = {}, i; for (i in t.variables || {}) v[i] = [t.variables[i][0], '']; for (i in t.lists || {}) v[i] = [t.lists[i][0], 'list']; return { stage: !!t.isStage, t: t, blocks: t.blocks || {}, vars: v, api: JS(t.blocks || {}), tops: [] }; });
    var info = survey(ts); if (!info.any) return 0;
    var s = ts.filter(function (t) { return t.stage; })[0], n = 0;
    if (info.mem) { s.mem = Object.keys(s.vars).filter(function (i) { return s.vars[i][1] === 'list' && s.vars[i][0] === MEMNAME; })[0] || MEM; s.t.lists = s.t.lists || {}; if (!s.t.lists[s.mem]) s.t.lists[s.mem] = [MEMNAME, []]; }
    ts.forEach(function (t) { if (t.used) n += expand(t, s, info); });
    pj.extensions = (pj.extensions || []).filter(function (e) { return e !== ID; }); if (pj.extensionURLs) delete pj.extensionURLs[ID];
    return n;
  };
  if (typeof document === 'undefined') return;

  /* ---------- 動かす時: ブロックの写しを開く ---------- */
  function VM() { return root.__scaf && root.__scaf.vm; }
  var ver = 0, seen = -1, cur = null;   // ブロック・変数・定義が変わるたびに ver を進めて、作り直す
  var due = 0;
  function touch() { ver++; if (!due) due = setTimeout(function () { due = 0; try { palette(); } catch (e) { console.warn('[fn]', e); } }, 120); }
  /* 名前が変わったり、別のスプライトに移ったりして、もう無い名前を選んでいるパレットのブロックを、今ある名前に直す */
  function palette() {
    var W = root.__inspWS, f = W && W.getFlyout && W.getFlyout(), w = f && (f.getWorkspace ? f.getWorkspace() : f.workspace_), KIND = { DEF: 'fn', V: 'var', L: 'list' }, have = {};
    if (!w || !VM().editingTarget) return;
    w.getAllBlocks().forEach(function (b) {
      if (String(b.type).slice(0, PRE.length) !== PRE) return;
      for (var k in KIND) { if (!b.getField(k)) continue; var l = have[KIND[k]] || (have[KIND[k]] = root.__twFn.names(KIND[k])), v = b.getFieldValue(k); if (l.length ? !l.some(function (x) { return x.value === v; }) : v !== '') b.setFieldValue(l.length ? l[0].value : '', k); }
    });
  }
  function isMine(B) { for (var i in B) if (kind(B[i].opcode)) return true; return false; }
  function varsOf(t) { var o = {}; for (var i in t.variables) o[i] = [t.variables[i].name, t.variables[i].type]; return o; }
  function look(rt) {
    if (cur && seen === ver && cur.rt === rt) return cur;
    var o = rt.targets.filter(function (t) { return t.isOriginal; }), ts = o.map(function (t) { return { stage: t.isStage, t: t, blocks: t.blocks._blocks, vars: varsOf(t), api: RT(t.blocks._blocks) }; }), info = survey(ts), s = ts.filter(function (t) { return t.stage; })[0];
    if (info.mem && s) { var st = s.t, m = null; for (var i in st.variables) if (st.variables[i].type === 'list' && st.variables[i].name === MEMNAME) m = i; if (!m) { st.createVariable(MEM, MEMNAME, 'list'); m = MEM; s.vars = varsOf(st); } s.mem = m; }
    cur = { rt: rt, ts: ts, info: info, stage: s, made: new Map() }; seen = ver; return cur;
  }
  function copy(B) { var o = {}; for (var i in B) { var b = B[i], c = Object.assign({}, b); c.inputs = {}; for (var k in b.inputs) c.inputs[k] = Object.assign({}, b.inputs[k]); c.fields = Object.assign({}, b.fields); o[i] = c; } return o; }
  /* box: 元の入れ物(スプライトのブロック、またはブロックの一覧)。開いた写しを返す。使っていなければ null */
  function shadow(box, target, rt) {
    var main = target.blocks, fly = box !== main; if (!fly && !(look(rt).ts.some(function (t) { return t.t.blocks === main && t.used; }))) return null;
    if (fly && !isMine(box._blocks)) return null;
    var c = look(rt), had = !fly && c.made.get(main); if (had) return had;
    var B = copy(main._blocks); if (fly) Object.assign(B, copy(box._blocks));
    var info = c.info, t = { stage: target.isStage, blocks: B, vars: varsOf(target.sprite && target.sprite.clones[0] || target), tops: [], api: RT(B) }, s = c.stage;
    if (fly) { var all = c.ts.map(function (q) { return q; }).concat([t]); info = survey(all); if (info.mem && !s.mem) { touch(); s.t.createVariable(MEM, MEMNAME, 'list'); s.vars = varsOf(s.t); s.mem = MEM; } cur = null; } else survey([t]);
    var st = t.stage ? Object.assign(t, { mem: s.mem }) : s; expand(t, st, info);
    var box2 = new main.constructor(rt, true); box2._blocks = B; box2._scripts = main._scripts.concat(t.tops); box2.__twFnOf = box; if (!fly) c.made.set(main, box2); return box2;
  }
  function hook() {
    var vm = VM(), rt = vm && vm.runtime, t = rt && rt.targets && rt.targets[0]; if (!t || !t.blocks || !rt._pushThread) return false; if (rt.__twFn) return true;
    var P = Object.getPrototypeOf(t.blocks), rc = P.resetCache; P.resetCache = function () { touch(); return rc.apply(this, arguments); };
    var T = t; while (T && !Object.prototype.hasOwnProperty.call(T, 'createVariable')) T = Object.getPrototypeOf(T);
    ['createVariable', 'renameVariable', 'deleteVariable'].forEach(function (k) { var o = T[k]; T[k] = function (id) { var v = k === 'renameVariable' && this.variables[id], old = v && v.name, r = o.apply(this, arguments); if (!this.isOriginal && k === 'createVariable') return r; touch(); if (v && old !== v.name) renamed(this, v.type === 'list' ? ['L'] : ['V'], v.type, old, v.name); return r; }; });
    /* 定義の名前を変えたら、「関数 〜」の欄も合わせる */
    var cb = P.changeBlock; P.changeBlock = function (a) {
      var b = a && this._blocks[a.id], p = b && a.element === 'mutation' && b.opcode === 'procedures_prototype' && b.mutation, old = p && label(b.mutation.proccode), r = cb.apply(this, arguments);
      if (p) { var now = label(this._blocks[a.id].mutation.proccode), me = this; if (now !== old) rt.targets.forEach(function (t) { if (t.isOriginal && t.blocks === me && !Object.keys(me._blocks).some(function (i) { var q = me._blocks[i]; return q.opcode === 'procedures_prototype' && label(q.mutation.proccode) === old; })) refield(t, ['DEF'], old, now); }); }
      return r;
    };
    rt.on('PROJECT_LOADED', touch); vm.on('workspaceUpdate', touch);
    /* スレッドを動かす前に、入れ物を写しに取りかえる */
    var th = rt._pushThread, proto = null;
    var patch = function (x) {
      proto = Object.getPrototypeOf(x); var tc = proto.tryCompile; proto.tryCompile = function () {
        var box = this.blockContainer, w = null; if (box && box.__twFnOf) box = this.blockContainer = box.__twFnOf;
        if (box && this.target && !this.updateMonitor) { var in_ = box._blocks && box._blocks[this.topBlock] ? box : rt.flyoutBlocks; try { w = shadow(in_, this.target, rt); } catch (e) { console.warn('[fn] ブロックを開けませんでした:', e); } if (w) this.blockContainer = w; }
        return tc.apply(this, arguments);
      };
    };
    var Th = null; rt._pushThread = function () { if (!Th) { try { var on = rt.compilerOptions.enabled; rt.compilerOptions.enabled = false; var x = th.apply(this, arguments); rt.compilerOptions.enabled = on; Th = x; patch(x); if (!x.updateMonitor && on) x.tryCompile(); return x; } finally { rt.compilerOptions.enabled = on; } } return th.apply(this, arguments); };
    /* コンパイルできなかった時のための、何もしない動き */
    Object.keys(STD).forEach(function (k) { if (!rt._primitives[k]) rt._primitives[k] = function () { console.warn('[fn] このスクリプトは変換(コンパイル)できなかったため、リストの加工を動かせません'); return ''; }; });
    rt.__twFn = true;
    var dir = function () { var C = rt.compilerExtensions; if (!C || !C.get('localVars_withScope')) return setTimeout(dir, 200); C.set(PRE + '_vscope', C.get('localVars_withScope')); C.set(PRE + '_lscope', C.get('localLists_withScope')); }; if (!rt.compilerExtensions) rt.compilerExtensions = new Map(); if (!rt.__op && root.__twDirect) root.__twDirect(rt); dir();
    return true;
  }
  function refield(t, keys, from, to, type) {
    var B = t.blocks._blocks, W = root.__inspWS, ed = VM().editingTarget, n = 0;
    Object.keys(B).forEach(function (i) { var b = B[i]; if (!b || b.opcode.slice(0, PRE.length) !== PRE) return; keys.forEach(function (k) {
      if (!b.fields[k] || b.fields[k].value !== from) return; b.fields[k].value = to; n++;
      var w = t === ed && W && W.getBlockById && W.getBlockById(i); if (w && root.Blockly) { root.Blockly.Events.disable(); try { w.setFieldValue(to, k); } finally { root.Blockly.Events.enable(); } } }); });
    if (n) t.blocks.resetCache();
  }
  function renamed(owner, keys, type, from, to) {
    owner.runtime.targets.forEach(function (t) { if (!t.isOriginal || (owner.isStage ? t !== owner && Object.keys(t.variables).some(function (i) { var v = t.variables[i]; return v.type === type && v.name === from; }) : t !== owner)) return; refield(t, keys, from, to); });
  }
  root.__twFn = {
    names: function (kind) {
      var vm = VM(), t = vm.editingTarget, st = vm.runtime.getTargetForStage(), o = [], add = function (x) { if (x && o.indexOf(x) < 0) o.push(x); };
      if (!t) return [];
      if (kind === 'fn') { for (var i in t.blocks._blocks) { var b = t.blocks._blocks[i]; if (b.opcode === 'procedures_prototype' && b.mutation && !HID.test(b.mutation.proccode)) add(label(b.mutation.proccode)); } }
      else [t, st].forEach(function (x) { for (var i in x.variables) { var v = x.variables[i]; if (v.type === (kind === 'list' ? 'list' : '') && !/^twrt_/.test(i) && i !== MEM) add(v.name); } });
      return o.map(function (x) { return { text: x, value: x }; });
    }, shadow: function (t) { return shadow(t.blocks, t, t.runtime); }
  };
  if (!hook()) var tm = setInterval(function () { if (hook()) clearInterval(tm); }, 100);
})(typeof window !== 'undefined' ? window : globalThis);
