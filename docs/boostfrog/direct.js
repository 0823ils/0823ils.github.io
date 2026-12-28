/* 演算・ローカル変数・ローカルリストのブロックを、関数の呼び出しを通さずに、直接コンパイルする。
   コンパイラ（tw-vm の compilerExtensions）に、ブロックごとの「コードの作り方」を渡す。動作は、拡張機能のもとの処理と同じ。
   ローカル変数・ローカルリストは、スレッドごとの入れ物 thread.__lv / thread.__ll に、名前（先頭に $）で入れる。範囲を抜けるときに、前の値に戻す。 */
(function () {
  'use strict';
  function isWhite(v) { return typeof v === 'string' && v.trim() === ''; }
  function same(a, b) {   // Scratchの = と同じ比べ方
    if (typeof a === 'number' && typeof b === 'number') return a === b || a !== a && b !== b;
    if (a === b && typeof a === 'string') return true;
    var n1 = Number(a), n2 = Number(b);
    if (n1 === 0 && isWhite(a)) n1 = NaN; else if (n2 === 0 && isWhite(b)) n2 = NaN;
    if (n1 !== n1 || n2 !== n2) return String(a).toLowerCase() === String(b).toLowerCase();
    return n1 === n2;
  }
  function idx(v, len) {   // リストの番号（1から）。範囲の外は 0
    if (typeof v !== 'number') { if (v === 'last') return len; if (v === 'random' || v === 'any') return len > 0 ? 1 + Math.floor(Math.random() * len) : 0; v = Number(v); }
    v = Math.floor(v); return v >= 1 && v <= len ? v : 0;
  }
  window.__twDirect = function (rt) {
    var C = rt.compilerExtensions || (rt.compilerExtensions = new Map()), P = rt._primitives;
    var set = function (op, type, compile, x) { C.set(op, Object.assign({ type: type, pure: true, compile: compile }, x)); };

    /* ---- 演算 ---- */
    var O = rt.__op = {
      min: function (a, b) { return a < b ? a : b; }, max: function (a, b) { return a > b ? a : b; }, atan2: window.__twAtan2Deg, pow: window.__twPow,
      substr: function (s, a, b) { return P.operator_substring({ S: s, A: a, B: b }); }, splitAt: function (s, d, n) { return P.operator_splitat({ S: s, D: d, N: n }); },
      round: function (x, n) { var f = Math.pow(10, Math.trunc(n)); return Math.round(x * f) / f; }
    };
    set('operator_power', 'numberOrNaN', function (u) { return 'runtime.__op.pow(' + u.input.number('NUM1') + ', ' + u.input.number('NUM2') + ')'; });
    set('operator_minmax', 'number', function (u) { return 'runtime.__op.' + (JSON.parse(u.field('OP')) === 'min' ? 'min' : 'max') + '(' + u.input.number('NUM1') + ', ' + u.input.number('NUM2') + ')'; });
    set('operator_ternary', 'any', function (u) { return '((' + u.input.boolean('CONDITION') + ') ? (' + u.input('TRUE_VAL') + ') : (' + u.input('FALSE_VAL') + '))'; });
    if (O.atan2) set('operator_atan2', 'numberOrNaN', function (u) { return 'runtime.__op.atan2(' + u.input.number('NUM1') + ', ' + u.input.number('NUM2') + ')'; });
    set('operator_substring', 'string', function (u) { return 'runtime.__op.substr(' + u.input.string('S') + ', ' + u.input.number('A') + ', ' + u.input.number('B') + ')'; });
    set('operator_splitat', 'string', function (u) { return 'runtime.__op.splitAt(' + u.input.string('S') + ', ' + u.input.string('D') + ', ' + u.input('N') + ')'; });
    set('extraMath_roundN', 'numberOrNaN', function (u) { return 'runtime.__op.round(' + u.input.number('X') + ', ' + u.input.number('N') + ')'; });

    /* ---- ローカル変数 ---- */
    var V = '(thread.__lv || (thread.__lv = {}))', L = '(thread.__ll || (thread.__ll = {}))';
    // 名前が決まっていれば、文字のまま埋め込む（速い）。式なら、その場で作る
    var key = function (u) { var s = u.input.string('NAME'); try { var k = JSON.parse(s); if (typeof k === 'string') return JSON.stringify('$' + k); } catch (_) {} return '("$" + ' + s + ')'; };
    var scope = function (box, u, init, body) { return 'const lb = ' + box + ', lk = ' + key(u) + ', ln = ' + init + ', lo = lb[lk];\nlb[lk] = ln;\ntry {\n' + body + '\n} finally { lb[lk] = lo; }'; };
    set('localVars_get', 'any', function (u) { return '(' + V + '[' + key(u) + '] ?? "")'; });
    set('localVars_set', 'command', function (u) { return V + '[' + key(u) + '] = ' + u.input('VALUE'); });
    set('localVars_change', 'command', function (u) { return 'const lb = ' + V + ', lk = ' + key(u) + ', ld = ' + u.input.number('DELTA') + ';\nlb[lk] = (+lb[lk] || 0) + ld'; });
    set('localVars_withScope', 'command', function (u) { return scope(V, u, u.input('VALUE'), u.branch(1)); });
    var step = function (u) { return 'const ls = ' + u.input.numberOrNaN('STEP') + ';\nlb[lk] = (+lb[lk] || 0) + (ls !== ls ? 0 : ls);\n'; };
    set('localVars_forLoop', 'command', function (u) { return 'const lc = Math.round(' + u.input.number('COUNT') + ');\n' + scope(V, u, u.input.number('START'), 'for (let li = 0; li < lc; li++) {\nif (li) {\n' + step(u) + '}\n{\n' + u.branch(1, { isLoop: true }) + '}\n' + u.yieldLoop() + '\n}'); }, { loop: true });
    set('localVars_forUntil', 'command', function (u) { return scope(V, u, u.input.number('START'), 'while (!(' + u.input.boolean('COND') + ')) {\n{\n' + u.branch(1, { isLoop: true }) + '}\n' + u.yieldLoop() + '\n{\n' + step(u) + '}\n}'); }, { loop: true });

    /* ---- ローカルリスト ---- */
    var frame = -1;
    var R = rt.__ll = {
      any: false,   // 「表示する」を使ったリスト（スプライトのリスト __ll_名前 に写す）が、作品にあるか
      scan: function () { if (window.__twFrame === frame && frame) return; frame = window.__twFrame; R.any = R.any || rt.targets.some(function (t) { for (var k in t.variables) if (t.variables[k].type === 'list' && t.variables[k].name.indexOf('__ll_') === 0) return true; return false; }); },
      sync: function (t, k, a) { var v = t.lookupVariableByNameAndType('__ll_' + k.slice(1), 'list'); if (v) { v.value = a.slice(); v._monitorUpToDate = false; } },
      show: function (t, k, a, on) {
        var name = '__ll_' + k.slice(1), v = t.lookupVariableByNameAndType(name, 'list'); if (!v) { if (!on) return; v = t.lookupOrCreateList(name, name); } R.any = true; R.sync(t, k, a);
        if (!rt.monitorBlocks.getBlock(v.id)) rt.monitorBlocks.createBlock({ id: v.id, opcode: 'data_listcontents', fields: { LIST: { name: 'LIST', id: v.id, value: name } }, inputs: {}, shadow: false, topLevel: true, next: null, parent: null, isMonitored: false, targetId: t.id, x: 0, y: 0 });
        P[on ? 'data_showlist' : 'data_hidelist']({ LIST: { id: v.id, name: name } }, { target: t });
      },
      item: function (a, v) { var i = idx(v, a.length); return i ? a[i - 1] : ''; },
      put: function (a, v, x) { var i = idx(v, a.length); if (i) a[i - 1] = x; },
      del: function (a, v) { if (v === 'all') { a.length = 0; return; } var i = idx(v, a.length); if (i === a.length) { if (i) a.pop(); } else if (i) a.splice(i - 1, 1); },
      ins: function (a, v, x) { var n = a.length + 1, i = v === 'last' ? n : idx(v, n); if (i === n) a.push(x); else if (i) a.splice(i - 1, 0, x); },
      find: function (a, x) { for (var i = 0; i < a.length; i++) if (same(a[i], x)) return i + 1; return 0; },
      fill: function (a, p) { a.length = 0; for (var i = 0; i < p.length; i++) a.push(p[i]); },
      words: function (s) { return window.__twSoSplit(s, ' ').filter(function (x) { return x !== ''; }); }, split: function (s, d) { return window.__twSoSplit(s, d); },
      join: function (a, d) { return a.map(String).join(d); },
      all: function (a) { for (var i = 0; i < a.length; i++) if (String(a[i]).length !== 1) return a.map(String).join(' '); return a.map(String).join(''); }
    };
    var arr = function (u) { var k = key(u); return '(' + L + '[' + k + '] ??= [])'; };
    var edit = function (op, f) { set(op, 'command', function (u) { R.scan(); return f(u, 'const lx = ' + arr(u) + ';\n') + ';\nif (runtime.__ll.any) { runtime.__ll.sync(target, ' + key(u) + ', lx); globalState.listsMayHaveChanged(); }'; }); };
    set('localLists_withScope', 'command', function (u) { return scope(L, u, '[]', u.branch(1)); });
    edit('localLists_add', function (u, a) { return 'const lv = ' + u.input('ITEM') + ';\n' + a + 'lx.push(lv)'; });
    edit('localLists_delete', function (u, a) { return 'const lv = ' + u.input('INDEX') + ';\n' + a + 'runtime.__ll.del(lx, lv)'; });
    edit('localLists_deleteAll', function (u, a) { return a + 'lx.length = 0'; });
    edit('localLists_insert', function (u, a) { return 'const lv = ' + u.input('ITEM') + ', lw = ' + u.input('INDEX') + ';\n' + a + 'runtime.__ll.ins(lx, lw, lv)'; });
    edit('localLists_replace', function (u, a) { return 'const lw = ' + u.input('INDEX') + ', lv = ' + u.input('ITEM') + ';\n' + a + 'runtime.__ll.put(lx, lw, lv)'; });
    edit('localLists_setText', function (u, a) { return 'const lv = ' + u.input.string('S') + ';\n' + a + 'runtime.__ll.fill(lx, runtime.__ll.words(lv))'; });
    edit('localLists_splitInto', function (u, a) { return 'const lv = ' + u.input.string('S') + ', lw = ' + u.input.string('D') + ';\n' + a + 'runtime.__ll.fill(lx, runtime.__ll.split(lv, lw))'; });
    [['show', true], ['hide', false]].forEach(function (x) { set('localLists_' + x[0], 'command', function (u) { return 'runtime.__ll.show(target, ' + key(u) + ', ' + arr(u) + ', ' + x[1] + ');\nglobalState.listsMayHaveChanged()'; }, { pure: false }); });
    set('localLists_item', 'any', function (u) { return 'runtime.__ll.item(' + arr(u) + ', ' + u.input('INDEX') + ')'; });
    set('localLists_indexOf', 'number', function (u) { return 'runtime.__ll.find(' + arr(u) + ', ' + u.input('ITEM') + ')'; });
    set('localLists_contains', 'boolean', function (u) { return '(runtime.__ll.find(' + arr(u) + ', ' + u.input('ITEM') + ') !== 0)'; });
    set('localLists_length', 'number', function (u) { return arr(u) + '.length'; });
    set('localLists_join', 'string', function (u) { return 'runtime.__ll.join(' + arr(u) + ', ' + u.input.string('D') + ')'; });
    set('localLists_all', 'string', function (u) { return 'runtime.__ll.all(' + arr(u) + ')'; });
  };
})();
