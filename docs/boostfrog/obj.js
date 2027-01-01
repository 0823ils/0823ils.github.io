/* 拡張機能「OBJ」: OBJファイルの中身を、点・三角形・色のリストに分けるだけ。描くのは使う人が作る。
   保存すると、普通の定義ブロック(_obj_ で始まるもの)に変わるので、Scratch や TurboWarp でも動く。このエディタで開くと、元のブロックに戻る */
(function (root) {
  'use strict';
  var ID = 'twcobj', GEO = ['OBJ 点x', 'OBJ 点y', 'OBJ 点z', 'OBJ 三角形1', 'OBJ 三角形2', 'OBJ 三角形3', 'OBJ 色'], UVS = ['OBJ u', 'OBJ v', 'OBJ 三角形uv1', 'OBJ 三角形uv2', 'OBJ 三角形uv3'], TEX = ['OBJ 画像の色', 'OBJ 画像の幅', 'OBJ 画像の高さ', 'OBJ 画像の始まり', 'OBJ 三角形の画像'], GRAY = 13421772;

  /* ---------- エディタの中で動く本体 ---------- */
  function extension(Scratch) {
    var GEO = __GEO__, UVS = __UVS__, TEX = __TEX__, GRAY = __GRAY__, vm = Scratch.vm;
    function lists(t) { var o = {}, s = vm.runtime.getTargetForStage(); [s, t].forEach(function (x) { if (x) for (var i in x.variables) if (x.variables[i].type === 'list') o[x.variables[i].name] = x.variables[i]; }); return o; }
    function out(names, t) { var L = lists(t), st = vm.runtime.getTargetForStage(); return names.map(function (n) { if (!L[n]) { var id = 'twcobj_' + n.replace(/^OBJ /, ''); st.createVariable(id, n, 'list'); L[n] = st.variables[id]; } return L[n]; }); }
    /* コンパイルしない動かし方では、LIST という名前の欄は {id, name} の形で渡ってくる */
    function lname(x) { return String(x && typeof x === 'object' ? x.name : x); }
    class Obj {
      getInfo() {
        var S = Scratch.ArgumentType.STRING;
        return { id: '__ID__', name: 'OBJ', color1: '#b0632e', color2: '#955223', color3: '#7a421a',
          blocks: [
            { func: 'pick', blockType: Scratch.BlockType.BUTTON, text: 'OBJファイルを選ぶ' },
            { func: 'model', blockType: Scratch.BlockType.BUTTON, text: 'AIモデリングで作る' },
            { opcode: 'load', blockType: Scratch.BlockType.COMMAND, text: 'OBJ [LIST] の [WHAT] を [MODE]', arguments: { LIST: { type: S, menu: 'lists' }, WHAT: { type: S, menu: 'what', defaultValue: 'geo' }, MODE: { type: S, menu: 'mode', defaultValue: 'new' } } },
            { opcode: 'move', blockType: Scratch.BlockType.COMMAND, text: 'OBJ [LIST] の動き [MOVE] を [T] 秒の形に、点 [START] から', arguments: { LIST: { type: S, menu: 'mlists' }, MOVE: { type: S, menu: 'moves' }, T: { type: Scratch.ArgumentType.NUMBER, defaultValue: 0 }, START: { type: Scratch.ArgumentType.NUMBER, defaultValue: 1 } } }
          ],
          menus: { mlists: { acceptReporters: false, items: 'mnames' }, moves: { acceptReporters: true, items: 'mvs' }, lists: { acceptReporters: false, items: 'names' }, what: { acceptReporters: false, items: [{ text: '形と色', value: 'geo' }, { text: 'UV', value: 'uv' }, { text: '画像', value: 'tex' }] }, mode: { acceptReporters: false, items: [{ text: '読み込む', value: 'new' }, { text: '続けて読み込む', value: 'add' }] } }
        };
      }
      pick() { if (typeof window !== 'undefined' && window.__twObjPick) window.__twObjPick(); }
      model() { if (typeof window !== 'undefined' && window.__twObjModel) window.__twObjModel(); }
      names() { var n = Object.keys(lists(vm.editingTarget)), a = n.filter(function (x) { return /\.obj$/i.test(x); }), b = n.filter(function (x) { return !/\.(obj|動き)$/i.test(x) && GEO.indexOf(x) < 0 && UVS.indexOf(x) < 0 && TEX.indexOf(x) < 0; }); a = a.concat(b); return a.length ? a.map(function (x) { return { text: x, value: x }; }) : [{ text: '先にファイルを選ぶ', value: '' }]; }
      mnames() { var n = Object.keys(lists(vm.editingTarget)).filter(function (x) { return /\.動き$/.test(x); }).map(function (x) { x = x.replace(/\.動き$/, ''); return { text: x, value: x }; }); return n.length ? n : [{ text: '動きのあるモデルを作る', value: '' }]; }
      mvs() { var L = lists(vm.editingTarget), o = []; Object.keys(L).forEach(function (k) { if (!/\.動き$/.test(k)) return; var v = L[k].value, i = 0; while (i < v.length) { var n = String(v[i]); if (o.indexOf(n) < 0) o.push(n); i += 5 + (Number(v[i + 3]) * Number(v[i + 4]) * 3 || v.length); } }); return o.length ? o.map(function (x) { return { text: x, value: x }; }) : [{ text: '歩く', value: '歩く' }]; }
      /* 動きのリスト: 名前, 秒, くり返すか, コマ数, 点の数, そのあと コマごとに 点の x y z */
      move(a, u) {
        var t = u && u.target, L = lists(t)[lname(a.LIST) + '.動き'], O = out(GEO.slice(0, 3), t); if (!L) return; var v = L.value, i = 0, m = String(a.MOVE), num = function (x) { return Number(x) || 0; };
        while (i < v.length && String(v[i]) !== m) i += 5 + num(v[i + 3]) * num(v[i + 4]) * 3; if (i >= v.length) return;
        var T = num(a.T) / num(v[i + 1]), lp = String(v[i + 2]) === '1', F = num(v[i + 3]), N = num(v[i + 4]), f = lp ? (T - Math.floor(T)) * F : Math.max(0, Math.min(.99999, T)) * (F - 1), k = Math.floor(f), r = f - k, A = i + 5 + k * N * 3, B = i + 5 + ((k + 1) % F) * N * 3, s = Math.floor(num(a.START)) - 1, x = O[0].value, y = O[1].value, z = O[2].value;
        for (var j = 0; j < N; j++) { var q = s + j; if (q < 0 || q >= x.length) { A += 3; B += 3; continue; } x[q] = v[A] + (v[B] - v[A]) * r; y[q] = v[A + 1] + (v[B + 1] - v[A + 1]) * r; z[q] = v[A + 2] + (v[B + 2] - v[A + 2]) * r; A += 3; B += 3; }
        O.forEach(function (l) { l._monitorUpToDate = false; });
      }
      load(a, u) {
        /* 整数だけのリストは、作り始めから整数用にする。[] と書くと、前に小数を入れた場所では、はじめから小数用(1個8バイト)になる */
        var t = u && u.target, src = lists(t)[lname(a.LIST)], uv = a.WHAT === 'uv', tx = a.WHAT === 'tex', O = out(tx ? TEX : uv ? UVS : GEO, t), fresh = function () { return JSON.parse('[]'); }; if (a.MODE !== 'add') O.forEach(function (l) { l.value = fresh(); }); O.forEach(function (l) { l._monitorUpToDate = false; }); if (!src) return;
        var PK = typeof window !== 'undefined' && window.__twPack, FR = PK && PK.frames(src), rd = FR ? null : PK ? (PK.pack(src), PK.reader(src)) : { n: src.value.length, at: function (i) { return src.value[i]; } };
        var v = O.map(function (l) { return l.value; }), base = v[0].length, mat = Object.create(null), cur = null, col = GRAY, num = function (x) { return Number(x) || 0; }, h = function (x) { return Math.round(num(x) * 255); }, skip = 0, keep = false, at = 0, nt = tx ? v[1].length : 0, any = false;
        var v0 = v[0], v1 = v[1], v2 = v[2], v3 = v[3], v4 = v[4], v5 = v[5], v6 = v[6], add = function (v, x) { if (x === (x | 0)) v.push(x | 0); else v.push(x); };
        var tri = function (p, q, r) { add(v3, p); add(v4, q); add(v5, r); add(v6, col); }, zero = function () { v2.push(0); v3.push(0); v4.push(0); }, tex = function () { add(v4, at); };
        /* 「v x y z」「f a b c」(間は空白1つ、3つだけ)の行は、切り分けずに読む。形が違えば 0 を返し、下のふつうの読み方に任せる */
        var A1 = '', A2 = '', A3 = '', quick = function (s) {
          if (typeof s !== 'string' || s.charCodeAt(1) !== 32) return 0; var h0 = s.charCodeAt(0); if (h0 !== 118 && h0 !== 102) return 0;
          var p = s.indexOf(' ', 2), q = p > 2 ? s.indexOf(' ', p + 1) : -1; if (q <= p + 1 || q === s.length - 1 || s.indexOf(' ', q + 1) >= 0) return 0;
          if (tx) return h0; A1 = s.slice(2, p); A2 = s.slice(p + 1, q); A3 = s.slice(q + 1); return h0; };
        /* 1行を読む。skip は、このあと画像の色として飛ばす(keep なら入れる)行の数 */
        var line = function (ln) {
          if (skip > 0) { skip--; if (keep) v0.push(ln); return; } var h1 = quick(ln);
          if (tx) {
            if (h1 === 102) { tex(); return; } if (h1 === 118) return;
            var z = String(ln).split(' ').filter(Boolean), o = String(z[0] || '').toLowerCase();
            if (o === 'f') { for (var e = 3; e < z.length; e++) tex(); }
            else if (o === 'usemtl') at = mat[String(z[1]).toLowerCase()] || 0;
            else if (o === 'newmtl') { any = true; cur = String(z[1]).toLowerCase(); if (mat[cur] === undefined) mat[cur] = 0; else cur += ' '; }
            else if (o === 'map_kd') { var q0 = num(z[1]); if (q0) q0 += nt; if (any) mat[cur] = q0; else at = q0; }
            else if (o === '_tex') { skip = num(z[1]) * num(z[2]); keep = true; v1.push(num(z[1])); v2.push(num(z[2])); v3.push(v0.length + 1); }
            return;
          }
          if (h1 === 118) { if (!uv) { v0.push(num(A1)); v1.push(num(A2)); v2.push(num(A3)); } return; }
          if (h1 === 102 && A1.indexOf('/') < 0 && A2.indexOf('/') < 0 && A3.indexOf('/') < 0) {
            if (uv) { zero(); return; }
            var g1 = num(A1), g2 = num(A2), g3 = num(A3); if (g1 > 0 && g2 > 0 && g3 > 0) { tri(g1 + base, g2 + base, g3 + base); return; }
          }
          var w = String(ln).split(' ').filter(Boolean), k = String(w[0] || '').toLowerCase();
          if (k === '_tex') skip = num(w[1]) * num(w[2]);
          else if (k === (uv ? 'vt' : 'v')) { v0.push(num(w[1])); v1.push(num(w[2])); if (!uv) v2.push(num(w[3])); }
          else if (k === 'f') {
            var n = v0.length - base, c = function (s) { var x = num(String(s || '').split('/')[uv ? 1 : 0]); return x < 0 ? x + n + 1 + base : x ? x + base : 0; }, p = c(w[1]), q = c(w[2]);
            for (var j = 3; j < w.length; j++) { var r = c(w[j]); if (uv) { add(v2, p); add(v3, q); add(v4, r); } else tri(p, q, r); q = r; }
          } else if (uv) return;
          else if (k === 'usemtl') { var m = mat[String(w[1]).toLowerCase()]; col = m === undefined ? GRAY : m; }
          else if (k === 'newmtl') { cur = String(w[1]).toLowerCase(); if (mat[cur] === undefined) mat[cur] = GRAY; else cur = cur + ' '; }
          else if (k === 'kd' && cur !== null) mat[cur] = h(w[1]) * 65536 + h(w[2]) * 256 + h(w[3]);
        };
        if (FR) {
          /* 詰めたOBJ: 文字に戻さずに、数字を直接取り出す。「1.25」は 125÷100 で、文字から読んだ時と同じ値になる */
          var P10 = [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15], F, KD = [], PX = [], PY = [], PZ = [];
          var kind = function (t) { var y = F.info(t), s = y.s, d = y.d; if (d.length !== 3 || s[1] !== ' ' || s[2] !== ' ' || s[3] !== '') return 3; if (s[0] === 'v ') { PX[t] = P10[d[0]]; PY[t] = P10[d[1]]; PZ[t] = P10[d[2]]; return 1; } return s[0] === 'f ' && !d[0] && !d[1] && !d[2] ? 2 : 3; };
          while ((F = FR.frame())) {
            var CS = [], N = F.n; for (var i = 0; i < N; i++) {
              var t2 = F.type(i), kd = t2 < 3 ? 3 : KD[t2] || (KD[t2] = kind(t2)); if (kd === 3 || skip > 0) { line(F.row(i)); continue; }
              var cs = CS[t2] || (CS[t2] = F.cols(t2)), c0 = cs[0], c1 = cs[1], c2 = cs[2], d0 = c0.a[c0.i++], d1 = c1.a[c1.i++], d2 = c2.a[c2.i++];
              if (kd === 1) { if (!tx && !uv) { v0.push(d0 / PX[t2]); v1.push(d1 / PY[t2]); v2.push(d2 / PZ[t2]); } }
              else if (tx) tex(); else if (d0 > 0 && d1 > 0 && d2 > 0) { if (uv) zero(); else tri(d0 + base, d1 + base, d2 + base); }
              else line('f ' + d0 + ' ' + d1 + ' ' + d2);
            }
            F.end();
          }
        } else for (var i1 = 0, N1 = rd.n, get = rd.at, geo = !tx && !uv; i1 < N1; i1++) {
          var l1 = get(i1), q1 = geo && skip <= 0 ? quick(l1) : 0;   // 形の読み込みで、いちばん多い2つの形は、ここですませる
          if (q1 === 118) { v0.push(num(A1)); v1.push(num(A2)); v2.push(num(A3)); continue; }
          if (q1 === 102) { var e1 = +A1, e2 = +A2, e3 = +A3; if (e1 > 0 && e2 > 0 && e3 > 0) { tri(e1 + base, e2 + base, e3 + base); continue; } }
          line(l1);
        }
        O.forEach(function (l) { if (l.value.length > 200000) l.value = l.value.slice(); });   // 足していく間にできた余りを返す
      }
    }
    Scratch.extensions.register(new Obj());
  }
  var SRC = '(' + extension.toString().replace('__GEO__', JSON.stringify(GEO)).replace('__UVS__', JSON.stringify(UVS)).replace('__TEX__', JSON.stringify(TEX)).replace('__GRAY__', GRAY).replace('__ID__', ID) + ')(Scratch);\n';
  root.__twObjExtSource = SRC; root.__twObjNames = GEO.concat(UVS, TEX);

  /* ---------- Scratch の定義ブロックへ ---------- */
  function transpile(pj) {
    pj = JSON.parse(JSON.stringify(pj)); var n = 0, st = (pj.targets || []).filter(function (t) { return t.isStage; })[0]; if (!st) return { projectJson: pj, converted: 0 };
    function find(t, name) { var r = null; [t, st].forEach(function (x) { if (!r) for (var i in x.lists || {}) if (x.lists[i][0] === name) { r = [name, i]; break; } }); return r; }
    pj.targets.forEach(function (t) {
      var B = t.blocks || {}, ids = Object.keys(B).filter(function (i) { return B[i] && (B[i].opcode === ID + '_load' || B[i].opcode === ID + '_move'); }), procs = {}, c = 0; if (!ids.length) return;
      function nid() { var k; do k = 'obj_' + (++c).toString(36); while (B[k]); return k; }
      function V(name) { t.variables = t.variables || {}; for (var i in t.variables) if (t.variables[i][0] === name) return [name, i]; var id = nid() + 'v'; t.variables[id] = [name, 0]; return [name, id]; }
      function L(name, own) { var r = find(t, name); if (r) return r; var x = own ? t : st, id = own ? nid() + 'l' : 'twcobj_' + name.replace(/^OBJ /, ''); x.lists = x.lists || {}; x.lists[id] = [name, []]; return [name, id]; }
      /* 式と文の小さな組み立て器。式は、数・文字・変数名のしるし $x・配列(ブロック) */
      function put(op, inp, fld, parent) { var id = nid(), o = B[id] = { opcode: op, next: null, parent: parent || null, inputs: {}, fields: fld || {}, shadow: false, topLevel: false }; for (var k in inp || {}) { var e = inp[k]; if (e && typeof e === 'object' && e.bool) { var q = ex(e.bool, id); o.inputs[k] = [2, q]; } else if (e && typeof e === 'object' && !Array.isArray(e) && e.sub) { var h = seq(e.sub, id); if (h) o.inputs[k] = [2, h]; } else o.inputs[k] = val(e, id); } return id; }
      function val(e, p) { if (Array.isArray(e)) return [3, ex(e, p), [10, '']]; if (typeof e === 'string' && e[0] === '$') { var v = V('_obj_' + e.slice(1)); return [3, [12, v[0], v[1]], [10, '']]; } return [1, [typeof e === 'number' ? 4 : 10, String(e)]]; }
      function ex(e, p) {
        var o = e[0], a = e[1], b = e[2];
        if (o === '+' || o === '-' || o === '*' || o === '/' || o === '%') return put({ '+': 'operator_add', '-': 'operator_subtract', '*': 'operator_multiply', '/': 'operator_divide', '%': 'operator_mod' }[o], { NUM1: a, NUM2: b }, null, p);
        if (o === '=' || o === '<') return put({ '=': 'operator_equals', '<': 'operator_lt' }[o], { OPERAND1: a, OPERAND2: b }, null, p);
        if (o === 'or') return put('operator_or', { OPERAND1: { bool: a }, OPERAND2: { bool: b } }, null, p); if (o === 'not') return put('operator_not', { OPERAND: { bool: a } }, null, p);
        if (o === 'at') return put('operator_letter_of', { LETTER: a, STRING: b }, null, p); if (o === 'join') return put('operator_join', { STRING1: a, STRING2: b }, null, p); if (o === 'floor') return put('operator_mathop', { NUM: a }, { OPERATOR: ['floor', null] }, p); if (o === 'round') return put('operator_round', { NUM: a }, null, p);
        if (o === 'item') return put('data_itemoflist', { INDEX: a }, { LIST: b }, p); if (o === 'len') return put('data_lengthoflist', {}, { LIST: a }, p); if (o === 'find') return put('data_itemnumoflist', { ITEM: a }, { LIST: b }, p); if (o === 'arg') return put('argument_reporter_string_number', {}, { VALUE: [a, null] }, p);
        throw new Error(o);
      }
      function seq(l, parent) { var first = null, prev = null; l.forEach(function (s) { var id = stm(s); B[id].parent = prev || parent; if (prev) B[prev].next = id; else first = id; prev = id; }); return first; }
      function stm(s) {
        var o = s[0];
        if (o === 'set') return put('data_setvariableto', { VALUE: s[2] }, { VARIABLE: V('_obj_' + s[1]) }); if (o === 'inc') return put('data_changevariableby', { VALUE: 1 }, { VARIABLE: V('_obj_' + s[1]) });
        if (o === 'push') return put('data_addtolist', { ITEM: s[2] }, { LIST: s[1] }); if (o === 'clear') return put('data_deletealloflist', {}, { LIST: s[1] }); if (o === 'put') return put('data_replaceitemoflist', { INDEX: s[2], ITEM: s[3] }, { LIST: s[1] });
        if (o === 'if') return put(s[3] ? 'control_if_else' : 'control_if', s[3] ? { CONDITION: { bool: s[1] }, SUBSTACK: { sub: s[2] }, SUBSTACK2: { sub: s[3] } } : { CONDITION: { bool: s[1] }, SUBSTACK: { sub: s[2] } }); if (o === 'until') return put('control_repeat_until', { CONDITION: { bool: s[1] }, SUBSTACK: { sub: s[2] } }); if (o === 'repeat') return put('control_repeat', { TIMES: s[1], SUBSTACK: { sub: s[2] } });
        if (o === 'call') { var id = put('procedures_call', {}); B[id].mutation = { tagName: 'mutation', children: [], proccode: s[1].code, argumentids: JSON.stringify(s[1].arg ? [s[1].arg] : []), warp: 'true' }; if (s[1].arg) B[id].inputs[s[1].arg] = val(s[2], id); return id; }
        throw new Error(o);
      }
      function define(code, argn, body) {
        var many = Array.isArray(argn), an = many ? argn : argn ? [argn] : [], d = nid(), p = nid(), as = an.map(nid), a = as[0] || null; B[d] = { opcode: 'procedures_definition', next: null, parent: null, inputs: { custom_block: [1, p] }, fields: {}, shadow: false, topLevel: true, x: 2200, y: 200 + Object.keys(procs).length * 700 };
        B[p] = { opcode: 'procedures_prototype', next: null, parent: d, inputs: {}, fields: {}, shadow: true, topLevel: false, mutation: { tagName: 'mutation', children: [], proccode: code, argumentids: JSON.stringify(as), argumentnames: JSON.stringify(an), argumentdefaults: JSON.stringify(an.map(function () { return ''; })), warp: 'true' } };
        an.forEach(function (n, i) { var s = nid(); B[s] = { opcode: 'argument_reporter_string_number', next: null, parent: p, inputs: {}, fields: { VALUE: [n, null] }, shadow: true, topLevel: false }; B[p].inputs[as[i]] = [1, s]; });
        B[d].next = seq(body, d); return { code: code, arg: a, args: as };
      }
      function get(key, make) { return procs[key] || (procs[key] = make()); }
      function word() { return get('word', function () { return define('_obj_ 次の言葉', null, [['set', 'w', ''], ['until', ['not', ['=', ['at', '$i', '$行'], ' ']], [['inc', 'i']]], ['set', 'c', ['at', '$i', '$行']], ['until', ['or', ['=', '$c', ' '], ['=', '$c', '']], [['set', 'w', ['join', '$w', '$c']], ['inc', 'i'], ['set', 'c', ['at', '$i', '$行']]]]]); }); }
      /* 「頂点/UV/法線」から、いる番号だけを a に取り出す */
      function corner(uv) { return get('corner' + uv, function () { var eat = [['until', ['or', ['=', '$c', '/'], ['=', '$c', '']], [['set', 'a', ['join', '$a', '$c']], ['inc', 'j'], ['set', 'c', ['at', '$j', '$w']]]]], b = [['set', 'j', 1], ['set', 'a', ''], ['set', 'c', ['at', 1, '$w']]].concat(eat); if (uv) b = b.concat([['set', 'a', ''], ['inc', 'j'], ['set', 'c', ['at', '$j', '$w']]], eat); return define('_obj_ 番号' + (uv ? 'UV' : ''), null, b.concat([['if', ['=', '$a', ''], [['set', 'a', 0]], [['if', ['<', '$a', 0], [['set', 'a', ['+', '$a', ['+', '$数', 1]]]]], ['set', 'a', ['+', '$a', '$元']]]]])); }); }
      function each(src, W, face, rest) { return [['set', 'n', 0], ['until', ['not', ['<', '$n', ['len', src]]], [['inc', 'n'], ['set', '行', ['item', '$n', src]], ['set', 'i', 1], W, ['if', ['=', '$w', 'f'], face, rest]]]]; }
      function skip(W) { return ['if', ['=', '$w', '_tex'], [W, ['set', 'p', '$w'], W, ['set', 'n', ['+', '$n', ['*', '$p', '$w']]]]]; }
      function images(name) {
        return get('t' + name, function () {
          var src = find(t, name), O = TEX.map(function (x) { return L(x); }), W = ['call', word()], N = L('_obj_ 材質', 1), M = L('_obj_ 材質の画像', 1);
          var tex = [W, ['set', 'p', '$w'], ['push', O[1], ['*', '$w', 1]], W, ['push', O[2], ['*', '$w', 1]], ['push', O[3], ['+', ['len', O[0]], 1]], ['repeat', ['*', '$p', '$w'], [['inc', 'n'], ['push', O[0], ['item', '$n', src]]]]];
          var map = [W, ['set', 'p', ['*', '$w', 1]], ['if', ['=', '$p', 0], [], [['set', 'p', ['+', '$p', '$元']]]], ['if', ['=', ['len', N], 0], [['set', '色', '$p']], [['put', M, ['len', M], '$p']]]];
          var rest = [['if', ['=', '$w', 'usemtl'], [W, ['set', '色', ['*', ['item', ['find', '$w', N], M], 1]]], [['if', ['=', '$w', 'newmtl'], [W, ['push', N, '$w'], ['push', M, 0]], [['if', ['=', '$w', 'map_Kd'], map, [['if', ['=', '$w', '_tex'], tex]]]]]]]];
          var face = [W, W, W, ['until', ['=', '$w', ''], [['push', O[4], '$色'], W]]];
          return define('_obj_ 画像 ' + name.replace(/%/g, '％') + ' %s', '続ける', [['if', ['=', ['arg', '続ける'], 0], O.map(function (x) { return ['clear', x]; })], ['clear', N], ['clear', M], ['set', '元', ['len', O[1]]], ['set', '色', 0]].concat(each(src, W, face, rest)));
        });
      }
      function loader(name, uv) {
        return get((uv ? 'u' : 'g') + name, function () {
          var src = find(t, name), O = (uv ? UVS : GEO).map(function (x) { return L(x); }), W = ['call', word()], K = ['call', corner(uv)], N = uv ? null : L('_obj_ 材質', 1), M = uv ? null : L('_obj_ 材質の色', 1), num = function () { return ['*', '$w', 1]; }, h = function () { return ['round', ['*', '$w', 255]]; };
          var tri = uv ? [['push', O[2], '$p'], ['push', O[3], '$q'], ['push', O[4], '$a']] : [['push', O[3], '$p'], ['push', O[4], '$q'], ['push', O[5], '$a'], ['push', O[6], '$色']];
          var face = [['set', '数', ['-', ['len', O[0]], '$元']], W, K, ['set', 'p', '$a'], W, K, ['set', 'q', '$a'], W, ['until', ['=', '$w', ''], [K].concat(tri, [['set', 'q', '$a'], W])]];
          var pt = [W, ['push', O[0], num()], W, ['push', O[1], num()]]; if (!uv) pt.push(W, ['push', O[2], num()]);
          var mats = uv ? null : [['if', ['=', '$w', 'usemtl'], [W, ['set', '色', ['item', ['find', '$w', N], M]], ['if', ['=', '$色', ''], [['set', '色', GRAY]]]], [['if', ['=', '$w', 'newmtl'], [W, ['push', N, '$w'], ['push', M, GRAY]], [['if', ['=', '$w', 'Kd'], [W, ['set', 'p', ['*', h(), 65536]], W, ['set', 'p', ['+', '$p', ['*', h(), 256]]], W, ['put', M, ['len', M], ['+', '$p', h()]]], [skip(W)]]]]]]];
          var body = [['if', ['=', ['arg', '続ける'], 0], O.map(function (x) { return ['clear', x]; })], ['set', '元', ['len', O[0]]], ['set', '色', GRAY]]; if (!uv) body.push(['clear', N], ['clear', M]);
          body = body.concat(each(src, W, face, [mats ? ['if', ['=', '$w', 'v'], pt, mats] : ['if', ['=', '$w', 'vt'], pt, [skip(W)]]]));
          return define('_obj_ ' + (uv ? 'UV' : '形') + ' ' + name.replace(/%/g, '％') + ' %s', '続ける', body);
        });
      }
      function mover(name) {
        return get('m' + name, function () {
          var src = find(t, name + '.動き'), O = GEO.slice(0, 3).map(function (x) { return L(x); }), at = function (k) { return ['item', ['+', '$i', k], src]; }, mix = function (k) { return ['+', ['item', ['+', '$p', k], src], ['*', '$w', ['-', ['item', ['+', '$q', k], src], ['item', ['+', '$p', k], src]]]]; };
          return define('_obj_ 動き ' + name.replace(/%/g, '％') + ' %s を %s 秒 点 %s', ['動き', '秒', '点'], [['set', 'i', 1], ['until', ['or', ['<', ['len', src], '$i'], ['=', ['item', '$i', src], ['arg', '動き']]], [['set', 'i', ['+', '$i', ['+', 5, ['*', 3, ['*', at(3), at(4)]]]]]]],
            ['if', ['not', ['<', ['len', src], '$i']], [['set', 'c', ['/', ['arg', '秒'], at(1)]], ['if', ['=', at(2), 1], [['set', 'c', ['*', ['%', '$c', 1], at(3)]]], [['if', ['<', '$c', 0], [['set', 'c', 0]]], ['if', ['<', 0.99999, '$c'], [['set', 'c', 0.99999]]], ['set', 'c', ['*', '$c', ['-', at(3), 1]]]]], ['set', 'a', ['floor', '$c']], ['set', 'w', ['-', '$c', '$a']],
              ['set', 'p', ['+', ['+', '$i', 5], ['*', ['*', '$a', at(4)], 3]]], ['set', 'q', ['+', ['+', '$i', 5], ['*', ['*', ['%', ['+', '$a', 1], at(3)], at(4)], 3]]], ['set', 'n', ['arg', '点']],
              ['repeat', at(4), [['put', O[0], '$n', mix(0)], ['put', O[1], '$n', mix(1)], ['put', O[2], '$n', mix(2)], ['inc', 'n'], ['set', 'p', ['+', '$p', 3]], ['set', 'q', ['+', '$q', 3]]]]]]]);
        });
      }
      ids.filter(function (i) { return B[i].opcode === ID + '_move'; }).forEach(function (id) {
        var b = B[id], f = b.fields && b.fields.LIST, name = f ? String(f[0]) : ''; if (!name) { var li = b.inputs && b.inputs.LIST, sb = li && B[li[1]]; for (var j in sb && sb.fields || {}) name = String(sb.fields[j][0]); if (sb) delete B[li[1]]; } if (!find(t, name + '.動き')) return;
        var P = mover(name), inp = {}; ['MOVE', 'T', 'START'].forEach(function (k, i) { var x = (b.inputs || {})[k]; if (!x) { inp[P.args[i]] = [1, [10, k === 'START' ? '1' : k === 'T' ? '0' : '']]; return; } var y = x.slice(), sh = typeof y[y.length - 1] === 'string' && B[y[y.length - 1]], mv = sh && sh.shadow ? sh : null; if (mv) { var v = ''; for (var j in mv.fields || {}) v = String(mv.fields[j][0]); delete B[y[y.length - 1]]; y = y[0] === 1 || y.length < 3 ? [1, [10, v]] : [3, y[1], [10, v]]; } inp[P.args[i]] = y; });
        b.opcode = 'procedures_call'; b.fields = {}; b.inputs = inp; b.mutation = { tagName: 'mutation', children: [], proccode: P.code, argumentids: JSON.stringify(P.args), warp: 'true' }; n++;
      });
      ids.filter(function (i) { return B[i].opcode === ID + '_load'; }).forEach(function (id) {
        var b = B[id], f = b.fields || {}, g = function (k) { var x = f[k]; if (x) return String(x[0]); x = b.inputs && b.inputs[k]; if (!x) return ''; if (Array.isArray(x[1])) return String(x[1][1]); x = B[x[1]]; for (var j in x && x.fields || {}) return String(x.fields[j][0]); return ''; }, name = g('LIST'); if (!find(t, name)) return;
        var P = g('WHAT') === 'tex' ? images(name) : loader(name, g('WHAT') === 'uv'); Object.keys(b.inputs || {}).forEach(function (k) { var s = b.inputs[k][1]; if (typeof s === 'string') delete B[s]; });
        b.opcode = 'procedures_call'; b.fields = {}; b.inputs = {}; b.inputs[P.arg] = [1, [10, g('MODE') === 'add' ? '1' : '0']]; b.mutation = { tagName: 'mutation', children: [], proccode: P.code, argumentids: JSON.stringify([P.arg]), warp: 'true' }; n++;
      });
    });
    if (n) { pj.extensions = (pj.extensions || []).filter(function (e) { return e !== ID; }); if (pj.extensionURLs) delete pj.extensionURLs[ID]; }
    return { projectJson: pj, converted: n };
  }

  /* ---------- 元のブロックへ ---------- */
  var RE = /^_obj_ (形|UV|画像) ([\s\S]*) %s$/, RM = /^_obj_ 動き ([\s\S]*) %s を %s 秒 点 %s$/;
  function num(x, d) { if (!x) return [1, [4, d]]; var l = x[x.length - 1], v = [4, Array.isArray(l) ? String(l[1]) : d]; return x[0] === 1 || x.length < 3 ? (Array.isArray(x[1]) ? [1, v] : [3, x[1], v]) : [3, x[1], v]; }
  function restore(pj) {
    var n = 0; pj = JSON.parse(JSON.stringify(pj)); var st = (pj.targets || []).filter(function (t) { return t.isStage; })[0] || {};
    (pj.targets || []).forEach(function (t) {
      var B = t.blocks || {}, left = false, defs = Object.keys(B).filter(function (i) { var p = B[i].opcode === 'procedures_definition' && B[B[i].inputs.custom_block[1]]; return p && /^_obj_ /.test(p.mutation && p.mutation.proccode || ''); }); if (!defs.length) return;
      var inside = {}; (function walk(l) { while (l.length) { var i = l.pop(); if (typeof i !== 'string' || !B[i] || inside[i]) continue; inside[i] = 1; var b = B[i]; l.push(b.next); for (var k in b.inputs || {}) l.push(b.inputs[k][1], b.inputs[k][2]); } })(defs.slice());
      var names = {}; [t, st].forEach(function (x) { for (var i in x.lists || {}) names[x.lists[i][0].replace(/%/g, '％')] = x.lists[i][0]; });
      Object.keys(B).forEach(function (i) {
        var b = B[i]; if (inside[i] || b.opcode !== 'procedures_call' || !b.mutation) return; var w = RM.exec(b.mutation.proccode || '');
        if (w && names[w[1] + '.動き'] !== undefined) { var A = []; try { A = JSON.parse(b.mutation.argumentids); } catch (_) {} var I = b.inputs || {}, mv = I[A[0]] || [1, [10, '']], lit = mv[mv.length - 1], sid = 'objm' + i + '_', q = { LIST: null }; B[sid] = { opcode: ID + '_menu_moves', next: null, parent: i, inputs: {}, fields: { moves: [Array.isArray(lit) ? String(lit[1]) : '', null] }, shadow: true, topLevel: false }; b.inputs = { MOVE: mv[0] === 1 || mv.length < 3 ? [1, sid] : [3, mv[1], sid], T: num(I[A[1]], '0'), START: num(I[A[2]], '1') }; b.opcode = ID + '_move'; b.fields = { LIST: [names[w[1] + '.動き'].replace(/\.動き$/, ''), null] }; delete b.mutation; n++; return; }
        var m = RE.exec(b.mutation.proccode || ''); if (!m) { if (/^_obj_ /.test(b.mutation.proccode || '')) left = true; return; } var a = Object.keys(b.inputs || {}).map(function (k) { return b.inputs[k]; })[0]; if (names[m[2]] === undefined || a && !Array.isArray(a[1])) { left = true; return; }
        b.opcode = ID + '_load'; b.fields = { LIST: [names[m[2]], null], WHAT: [m[1] === '画像' ? 'tex' : m[1] === 'UV' ? 'uv' : 'geo', null], MODE: [a && String(a[1][1]) === '1' ? 'add' : 'new', null] }; b.inputs = {}; delete b.mutation; n++;
      });
      if (left) return; Object.keys(inside).forEach(function (i) { delete B[i]; });
      ['variables', 'lists'].forEach(function (k) { for (var i in t[k] || {}) if (/^_obj_/.test(t[k][i][0])) delete t[k][i]; });
    });
    if (n) { pj.extensions = pj.extensions || []; if (pj.extensions.indexOf(ID) < 0) pj.extensions.push(ID); }
    return { projectJson: pj, restored: n };
  }
  root.__twObjTranspile = transpile; root.__twObjRestore = restore;
  if (typeof document === 'undefined') return;

  /* ---------- 巨大なOBJのリストを、詰めて持つ ----------
     何十万行もの文字を1行ずつ別々に持つと、それだけで1GB近くになる。OBJを読むブロックは詰めたまま読み、ほかの処理が中身(value)に触った時は、ふつうのリストに戻す */
  var PACK = 1000000, STEP = 40000;
  var ENC = new TextEncoder();
  /* c(写し)を書きかえて、1かたまりにする。詰められない中身なら null */
  function chunk(c) {
    for (var j = 0; j < c.length; j++) if (typeof c[j] === 'string') { if (c[j].charCodeAt(0) === 1) return null; } else { if (typeof c[j] !== 'number') return null; c[j] = '\u0001' + (Object.is(c[j], -0) ? '-0' : c[j]); }
    var t = c.join('\n'); if (t.split('\n').length !== c.length || t.isWellFormed && !t.isWellFormed()) return null; return ENC.encode(t);
  }
  function packList(v) {
    var a = v.__pk ? null : v.value; if (!a || !Array.isArray(a) || a.length < PACK) return false;
    var parts = []; for (var i = 0; i < a.length; i += STEP) { var b = chunk(a.slice(i, Math.min(a.length, i + STEP))); if (!b) return false; parts.push(b); }
    attach(v, { n: a.length, parts: parts }); return true;
  }
  /* 詰めた中身を、リストに持たせる */
  function attach(v, k) {
    v.__pk = k;
    Object.defineProperty(v, 'value', { configurable: true, enumerable: true, get: function () { var x = rows(v); plain(v, x); return x; }, set: function (x) { plain(v, x); } });
  }
  function plain(v, x) { v.__pk = null; Object.defineProperty(v, 'value', { configurable: true, enumerable: true, writable: true, value: x }); }
  /* 詰めた形は2つある。enc: sb3pack.js の形(OBJなら文字の数十分の1) / parts: 文字のまま。chunks は、前から順に行の配列を返す(終わったら null) */
  function chunks(k) { if (k.enc) { var D = root.__twSb3Pack.decoder(k.enc); return function () { return D.nextSync(); }; } var P = k.parts, i = 0; return function () { return i < P.length ? part(P[i++]) : null; }; }
  function part(b) { var c = new TextDecoder().decode(b).split('\n'); for (var j = 0; j < c.length; j++) if (c[j].charCodeAt(0) === 1) c[j] = Number(c[j].slice(1)); return c; }
  function rows(v) { if (!v.__pk) return v.value; var o = [], g = chunks(v.__pk), c; while ((c = g())) for (var j = 0; j < c.length; j++) o.push(c[j]); return o; }
  /* 行を足していくと、STEP行ずつ詰める。最後が短すぎる時や、詰められない行がある時は、ふつうの配列を返す */
  function maker() {
    var parts = [], buf = [], n = 0, bad = null;
    function cut(c, ok) { if (bad) { for (var i = 0; i < c.length; i++) bad.push(c[i]); return; } var b = ok ? ENC.encode(c.join('\n')) : chunk(c.slice()); if (b) { parts.push(b); n += c.length; return; } bad = rows({ __pk: { parts: parts } }); parts = []; cut(c); }
    var dirty = false;
    return { push: function (x) { buf.push(x); dirty = true; if (buf.length === STEP) { cut(buf); buf = []; dirty = false; } },
      clean: function (x) { buf.push(x); if (buf.length === STEP) { cut(buf, !dirty); buf = []; dirty = false; } },   // 改行のない、ふつうの英数字の行だと分かっている時
      end: function () { if (buf.length) cut(buf); buf = []; return bad || (n < PACK ? rows({ __pk: { parts: parts } }) : { n: n, parts: parts }); } };
  }
  function put(v, x) { if (Array.isArray(x)) v.value = x; else attach(v, x); }
  /* ファイルから読む時に使う。20万行ごとに、文字を捨てて縮めた形にする。turn をときどき待つ */
  function squeezer() {
    var en = root.__twSb3Pack.encoder(), out = [], n = 0, wait = [], one = async function () { out = out.concat(await wait.shift()); }, go = async function () { n += en.size(); wait.push(en.flush()); if (wait.length > 3) await one(); };   // 縮めている間に、次の分を読む
    return { push: function (x) { en.add([x]); }, line: en.line, turn: async function () { if (en.size() >= 200000) await go(); }, end: async function () { if (en.size()) await go(); while (wait.length) await one(); var k = { n: n, enc: root.__twSb3Pack.join(out) }; return n < PACK ? rows({ __pk: k }) : k; } };
  }
  root.__twPack = { min: PACK, step: STEP, maker: maker, squeezer: squeezer, put: put, pack: packList, rows: rows, chunks: chunks, len: function (v) { return v.__pk ? v.__pk.n : v.value.length; },
    frames: function (v) { return v.__pk && v.__pk.enc ? root.__twSb3Pack.decoder(v.__pk.enc) : null; },
    /* 前から順に読む。詰めてある時は、読んでいる所だけを文字に戻す */
    reader: function (v) { if (!v.__pk) { var a = v.value; return { n: a.length, at: function (i) { return a[i]; } }; } var g = chunks(v.__pk), c = null, lo = 0, hi = 0; return { n: v.__pk.n, at: function (i) { while (i >= hi) { c = g(); lo = hi; hi += c.length; } return c[i - lo]; } }; } };

  /* ---------- 読み込み・保存につなぐ ---------- */
  function VM() { return root.__scaf && root.__scaf.vm; }
  function ensure(vm) { return vm.extensionManager.isExtensionLoaded(ID) ? Promise.resolve() : Promise.resolve(vm.extensionManager.loadExtensionURL(root.__twExtUrlOf(ID))); }
  function hook() {
    var vm = VM(); if (!vm || !vm.saveProjectSb3 || !vm.loadProject || !root.__twExtUrlOf) return false; if (vm.__twObjWrapped) return true; vm.__twObjWrapped = true;
    var save = vm.saveProjectSb3.bind(vm), load = vm.loadProject.bind(vm), Z = function () { return vm.exports.JSZip; };
    vm.saveProjectSb3 = async function (type) {
      var blob = await save(type); if (vm.__twNoConvert) return blob;
      try { var zip = await Z().loadAsync(blob), tx = await zip.file('project.json').async('string'); if (tx.indexOf('"' + ID + '_') < 0) return blob; var r = transpile(JSON.parse(tx)); if (!r.converted) return blob; zip.file('project.json', JSON.stringify(r.projectJson)); return zip.generateAsync({ type: type || 'blob', mimeType: 'application/x.scratch.sb3', compression: 'DEFLATE' }); } catch (e) { console.warn('[obj] 保存の変換:', e); return blob; }
    };
    vm.loadProject = async function (input) {
      try {
        if (input && typeof input !== 'string') { var zip = await Z().loadAsync(input), f = zip.file('project.json'), tx = f ? await f.async('string') : ''; if (tx.indexOf('_obj_ ') >= 0 || tx.indexOf('"' + ID) >= 0) { await ensure(vm); var r = restore(JSON.parse(tx)); if (r.restored) { zip.file('project.json', JSON.stringify(r.projectJson)); input = await zip.generateAsync({ type: 'arraybuffer' }); } } }
      } catch (e) { console.warn('[obj] 読み込みの変換:', e); }
      return load(input);
    };
    return true;
  }
  if (!hook()) var tm = setInterval(function () { if (hook()) clearInterval(tm); }, 200);

  /* ---------- ファイルを選ぶ ---------- */
  function say(t) { var o = document.getElementById('bfToast'); if (o) o.remove(); var n = document.createElement('div'); n.id = 'bfToast'; n.textContent = t; n.style.width = 'max-content'; n.style.maxWidth = '90vw'; document.body.appendChild(n); setTimeout(function () { n.remove(); }, 4200); }
  /* 使う行だけを残し、空白をそろえる。色のファイル(.mtl)が一緒なら、先頭に入れる */
  function slim(obj, mtl, tex) {
    var L = function (s) { return String(s).replace(/\\\r?\n/g, ' ').split(/\r\n|\r|\n/).map(function (x) { return x.replace(/\s+/g, ' ').trim(); }); }, nm = function (x) { var i = x.indexOf(' '); return i < 0 ? x : x.slice(0, i) + ' ' + x.slice(i + 1).replace(/ /g, '_'); }, o = [];
    if (mtl) L(mtl).forEach(function (x) { if (/^newmtl /i.test(x)) o.push(nm(x)); else if (/^kd /i.test(x)) o.push(x); else if (/^map_kd /i.test(x)) { var k = tex ? tex(x) : 0; if (k) o.push('map_Kd ' + k); } });
    L(obj).forEach(function (x) { if (/^(v|vt|f|kd) /i.test(x)) o.push(x); else if (/^(usemtl|newmtl) /i.test(x)) o.push(nm(x)); }); return o;
  }
  /* 画像を小さくして、色の数字にする。1個目が左下で、右へ、上へと進む(UVの向きと同じ)。透明な所は -1 */
  async function pixels(file, max) {
    var im = await createImageBitmap(file), w = im.width, h = im.height, p2 = function (x) { return Math.max(1, Math.min(max, Math.pow(2, Math.round(Math.log2(x))))); }, k = Math.min(1, max / Math.max(w, h)), W = p2(w * k), H = p2(h * k), c = im, x;
    do { w = Math.max(W, Math.ceil(w / 2)); h = Math.max(H, Math.ceil(h / 2)); var n = document.createElement('canvas'); n.width = w; n.height = h; x = n.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, w, h); c = n; } while (w > W || h > H);
    var d = x.getImageData(0, 0, W, H).data, o = ['_tex ' + W + ' ' + H]; for (var j = H - 1; j >= 0; j--) for (var i = 0; i < W; i++) { var q = (j * W + i) * 4; o.push(d[q + 3] < 128 ? -1 : d[q] * 65536 + d[q + 1] * 256 + d[q + 2]); } return o;
  }
  /* OBJ・材質・画像を、1つのリストの中身にまとめる */
  async function pack(obj, mtl, imgs) {
    var use = [], base = function (x) { return x.name.split('/').pop().toLowerCase().replace(/ /g, '_'); }, no = function (g) { var i = use.indexOf(g); if (i < 0) i = use.push(g) - 1; return i + 1; };
    var l = slim(obj, mtl, function (x) { x = x.toLowerCase().replace(/\\+/g, '/').replace(/ /g, '_'); var g = imgs.filter(function (g) { var b = base(g); return x.slice(-b.length) === b && /[\/_]/.test(x[x.length - b.length - 1]); })[0]; return g ? no(g) : 0; });
    var named = use.length > 0;
    if (!use.length && imgs.length) {   // 材質に画像が書かれていない時は、1枚なら全部に、何枚かなら名前が合う材質に貼る
      var names = {}, stem = function (g) { return base(g).replace(/\.[^.]+$/, ''); }; l.forEach(function (x) { var m = /^(?:usemtl|newmtl) (.*)/i.exec(x); if (m) names[m[1].toLowerCase()] = 1; });
      var of = function (n) { if (imgs.length === 1) return no(imgs[0]); var g = imgs.filter(function (g) { return stem(g).indexOf(n) >= 0 || n.indexOf(stem(g)) >= 0; })[0]; return g ? no(g) : 0; }, seen = {}, o = []; if (imgs.length === 1) o.push('map_Kd ' + no(imgs[0]));
      l.forEach(function (x) { o.push(x); var m = /^newmtl (.*)/i.exec(x); if (m) { var n = m[1].toLowerCase(), k = of(n); seen[n] = 1; if (k) o.push('map_Kd ' + k); } });
      var add = []; Object.keys(names).forEach(function (n) { if (seen[n]) return; var k = of(n); if (k) add.push('newmtl ' + n, 'map_Kd ' + k); }); var at = imgs.length === 1 ? 1 : 0; o.splice.apply(o, [at, 0].concat(add)); l = o;
    }
    var max = use.length > 16 ? 32 : use.length > 4 ? 64 : 128; for (var i = 0; i < use.length; i++) { var p = await pixels(use[i], max); for (var j = 0; j < p.length; j++) l.push(p[j]); } return { lines: l, images: use.length, named: named };
  }
  /* 大きいOBJは、全文を一度に文字にすると、それだけで何GBも使う。少し読んでは、使う行だけにして詰め、読んだ分は捨てる。できる中身は pack と同じ */
  var BIG = 2e7;
  async function packBig(file, mtl, imgs, tell) {
    var mk = root.__twSb3Pack && root.__twSb3Pack.ok ? root.__twPack.squeezer() : root.__twPack.maker(), v = 0, t = 0, images = 0, uv = false, rest = '', dec = new TextDecoder(), rd = file.stream().getReader(), got = 0, last = 0;
    var line = function (x) { if (typeof x === 'string') { var c = x.charCodeAt(0) | 32; if (c === 118 && x.charCodeAt(1) === 32) v++; else if (c === 102 && x.charCodeAt(1) === 32) { for (var i = 1, k = -2; i > 0; i = x.indexOf(' ', i + 1)) k++; t += k; } } mk.push(x); };
    /* 空白などがもうそろっている所は、そろえ直さずに読む */
    var ODD = /[^\n -~]|\\|  |\n |^ | \n| $/, quick = function (tx) {
      for (var a = 0, L = tx.length, z; a < L; a = z + 1) {
        z = tx.indexOf('\n', a); if (z < 0) z = L; if (z === a) continue; var c = tx.charCodeAt(a), d = z - a > 1 ? tx.charCodeAt(a + 1) : 0;
        if (d === 32 && (c === 102 || c === 118)) { if (c === 118) v++; else { var k = -1; for (var p = a + 2; p < z; p++) if (tx.charCodeAt(p) === 32) k++; t += k; } if (mk.line) mk.line(tx, a, z); else mk.clean(tx.slice(a, z)); }
        else { var w = slim(tx.slice(a, z), '', null); if (w.length) line(w[0]); }
      }
    };
    var head = await pack('', mtl, imgs), at = head.lines.findIndex(function (x) { return /^_tex /.test(x); }), tail = at < 0 ? [] : head.lines.splice(at); head.lines.forEach(line); images = head.images;
    for (;;) {
      var r = await rd.read(); rest += r.done ? dec.decode() : dec.decode(r.value, { stream: true }); if (r.value) got += r.value.length;
      if (!r.done && rest.length < 1 << 19) continue;   // 1かたまり(20万行)に、1回で足す行が多すぎると、読む側の上限(40万行)をこえる
      /* 行の切れ目で分ける。「\\」で次の行へ続いている所では切らない */
      var e = r.done ? rest.length : rest.length - 2; if (!r.done) for (; e >= 0; e--) { var c = rest.charCodeAt(e); if (c === 10) { var q = e - 1; if (rest.charCodeAt(q) === 13) q--; if (q >= 0 && rest.charCodeAt(q) !== 92) { e++; break; } } else if (c === 13 && rest.charCodeAt(e + 1) !== 10) { e++; break; } }
      if (e > 0) { var tx = rest.slice(0, e); rest = rest.slice(e); if (ODD.test(tx)) { var l = slim(tx, '', null); for (var i = 0; i < l.length; i++) line(l[i]); } else quick(tx); if (mk.turn) await mk.turn(); }
      if (r.done) break; if (tell && got - last > 3e7) { last = got; tell(Math.floor(got / file.size * 100)); }
    }
    uv = tail.length > 0; tail.forEach(function (x) { mk.push(x); }); return { lines: await mk.end(), images: images, v: v, t: t, tex: uv };
  }
  root.__twObjSlim = slim; root.__twObjPack = pack; root.__twObjPackBig = packBig;
  root.__twObjAdd = function (name, lines, moves, tex) {   // lines は、行の配列か、詰めた中身
    var vm = VM(), st = vm.runtime.getTargetForStage(), W = root.__inspWS; name = String(name).slice(0, 60);
    function list(n) { for (var i in st.variables) if (st.variables[i].type === 'list' && st.variables[i].name === n) return st.variables[i]; var id = null; try { if (W) id = W.createVariable(n, 'list', null, false).getId(); } catch (_) {} id = id || 'twcobj_' + n; if (!st.variables[id]) st.createVariable(id, n, 'list'); return st.variables[id]; }
    var mn = name.replace(/\.obj$/i, '') + '.動き', ml = null; if (moves && moves.length) { ml = list(mn); ml.value = moves; ml._monitorUpToDate = false; } else for (var i0 in st.variables) if (st.variables[i0].name === mn && st.variables[i0].type === 'list') { ml = st.variables[i0]; ml.value = []; ml._monitorUpToDate = false; }
    var l = list(name); root.__twPack.put(l, lines); l._monitorUpToDate = false; GEO.forEach(list); if (tex || Array.isArray(lines) && lines.some(function (x) { return /^_tex /.test(x); })) UVS.concat(TEX).forEach(list); try { vm.emitWorkspaceUpdate && !W && vm.emitWorkspaceUpdate(); vm.extensionManager.refreshBlocks && vm.extensionManager.refreshBlocks(); if (W && W.refreshToolboxSelection_) W.refreshToolboxSelection_(); } catch (_) {} if (root.__twxRefreshToolbox) root.__twxRefreshToolbox(ID); if (root.__twSendList) { root.__twSendList(st, l); if (ml) root.__twSendList(st, ml); } return l;
  };
  /* AIモデリングの画面から、作った物を直接入れる */
  root.__twObjPut = async function (name, lines, moves, tex) { await ensure(VM()); root.__twObjAdd(String(name || 'モデル').replace(/(\.obj)?$/i, '.obj'), lines, moves, tex); say('「' + name + '」を作品に入れました'); if (!Array.isArray(lines) && root.__raster && root.__raster.tight) setTimeout(function () { try { root.__twMd && root.__twMd.free(); } catch (_) {} }, 1500); };   // スマホで巨大なモデルを入れた時は、3Dモデルの画面の分のメモリを空ける
  var pg = null;
  root.__twObjModel = function () {
    if (pg) { pg.hidden = false; return; }
    pg = document.createElement('div'); pg.style.cssText = 'position:fixed;inset:0;z-index:2147483200;display:flex;flex-direction:column;background:var(--surface,#fff);color:var(--ink,#16241d)'; var st = document.createElement('style'); st.textContent = '#twObjM[hidden]{display:none!important}'; document.head.appendChild(st); pg.id = 'twObjM';
    var h = document.createElement('div'), t = document.createElement('b'), b = document.createElement('button'), f = document.createElement('iframe'); h.style.cssText = 'display:flex;align-items:center;padding:4px 6px 4px 14px;font:600 15px/1.3 system-ui,sans-serif'; t.textContent = 'AIモデリング'; t.style.flex = '1'; b.type = 'button'; b.textContent = '閉じる'; b.style.cssText = 'height:42px;padding:0 14px;border:0;border-radius:9px;background:transparent;color:inherit;font:inherit;cursor:pointer'; b.onclick = function () { pg.hidden = true; };
    f.title = 'AIモデリング'; if (location.protocol === 'boostfrog:') fetch('https://0823ils.github.io/boostfrog/w/model.html?v=31').then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) { f.src = URL.createObjectURL(new Blob([b], { type: 'text/html' })); }).catch(function () { pg.remove(); pg = null; alert('AIモデリングの画面を読み込めませんでした。インターネットにつないで、もう一度開いてください'); });   // パソコンのアプリ: 作品へ入れられるように、同じ出どころの画面として開く
    else f.src = 'w/model.html?v=31'; f.allow = 'clipboard-read; clipboard-write'; f.style.cssText = 'flex:1;width:100%;border:0;min-height:0'; h.append(t, b); pg.append(h, f); document.body.appendChild(pg);
  };
  root.__twObjPick = function () {
    var f = document.createElement('input'); f.type = 'file'; f.multiple = true; if (!/Android/i.test(navigator.userAgent)) f.accept = '.obj,.mtl,.png,.jpg,.jpeg,.webp,.bmp,.gif,.zip';
    f.onchange = async function () {
      var fs = []; for (var a of Array.from(f.files || [])) { if (!/\.zip$/i.test(a.name)) { fs.push(a); continue; } try { var z = await VM().exports.JSZip.loadAsync(a); for (var k of Object.keys(z.files)) if (!z.files[k].dir && !/(^|\/)(__MACOSX|\.)/.test(k)) fs.push(new File([await z.files[k].async('blob')], k.split('/').pop())); } catch (_) { say('ZIPを開けませんでした'); } }
      var IM = /\.(png|jpe?g|webp|bmp|gif)$/i, imgs = fs.filter(function (x) { return IM.test(x.name); }); fs = fs.filter(function (x) { return /\.(obj|mtl)$/i.test(x.name) || !/\.[a-z0-9]+$/i.test(x.name); });
      var T = function (x) { return new Response(x).text(); }, m = fs.filter(function (x) { return /\.mtl$/i.test(x.name); }), o = fs.filter(function (x) { return !/\.mtl$/i.test(x.name); }); if (!o.length) return say('OBJファイルを選んでください');
      var mt = ''; for (var i = 0; i < m.length; i++) mt += await T(m[i]) + '\n';
      for (i = 0; i < o.length; i++) {
        var pk; try {
          /* 画像があって材質に書かれていない時だけは、全部の材質の名前を見てから決めるので、今まで通り一度に読む */
          if (o[i].size > BIG && (!imgs.length || (await pack('', mt, imgs)).named)) {
            say('「' + o[i].name + '」を読み込んでいます…'); pk = await packBig(o[i], mt, imgs, function (p) { say('「' + o[i].name + '」を読み込んでいます… ' + p + '%'); });
            if (!pk.t) { say('「' + o[i].name + '」に、形のデータがありません'); continue; }
            root.__twObjAdd(o[i].name.replace(/(\.obj)?$/i, '.obj'), pk.lines, null, pk.tex); say('「' + o[i].name + '」を入れました。点 ' + pk.v + '、三角形 ' + pk.t + (pk.images ? '、画像 ' + pk.images + '枚' : '')); continue;
          }
          pk = await pack(await T(o[i]), mt, imgs);
        } catch (e) { console.warn('[obj]', e); say('画像を読み込めませんでした'); continue; } var l = pk.lines, v = 0, t = 0; l.forEach(function (x) { if (/^v /i.test(x)) v++; else if (/^f /i.test(x)) t += x.split(' ').length - 3; }); if (!t) { say('「' + o[i].name + '」に、形のデータがありません'); continue; }
        root.__twObjAdd(o[i].name.replace(/(\.obj)?$/i, '.obj'), l); say('「' + o[i].name + '」を入れました。点 ' + v + '、三角形 ' + t + (pk.images ? '、画像 ' + pk.images + '枚' : ''));
      }
    }; f.click();
  };
})(typeof window !== 'undefined' ? window : globalThis);
