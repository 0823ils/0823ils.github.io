// 共同編集のAI用（MCPコネクタ）。作品のブロックを、短いコードの形で読み書きする。collab.mjs と同じフォルダに置く。
//   sb3 の JSON → ノード（toChain） → コード（print）
//   コード → 構文（parse） → ノード（resolve） → 前との差分だけを、共同編集の操作（create / move / delete）にする（plan）
import { randomBytes } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import vm from 'node:vm';

export function zipEntry(buf, want) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('sb3を読めません');
  let p = buf.readUInt32LE(e + 16);
  for (let i = buf.readUInt16LE(e + 10); i > 0; i--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), n = buf.readUInt16LE(p + 28), x = buf.readUInt16LE(p + 30), c = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + n) === want) {
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), data = buf.subarray(start, start + size);
      return method === 8 ? inflateRawSync(data, { maxOutputLength: 128 * 1024 * 1024 }) : data;
    }
    p += 46 + n + x + c;
  }
  throw new Error('project.json がありません');
}

// GLB の中身のまとめ（三角形・材質・画像・骨・動き）
export function glbInfo(b) {
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67 || b.readUInt32LE(4) !== 2) throw new Error('GLBではありません'); const n = b.readUInt32LE(12); if (b.readUInt32LE(16) !== 0x4e4f534a || 20 + n > b.length) throw new Error('GLBが壊れています');
  let g; try { g = JSON.parse(b.toString('utf8', 20, 20 + n)); } catch { throw new Error('GLBが壊れています'); } const A = Array.isArray(g.accessors) ? g.accessors : [], use = {}; for (const x of g.nodes || []) if (x.mesh != null) use[x.mesh] = (use[x.mesh] || 0) + 1;
  let tris = 0; (g.meshes || []).forEach((m, i) => { for (const p of m.primitives || []) { const a = A[p.indices ?? (p.attributes || {}).POSITION]; if (a && (p.mode == null || p.mode === 4)) tris += a.count / 3 * (use[i] || 0); } });
  const nm = (l, k) => (Array.isArray(l) ? l : []).slice(0, k).map((x, i) => String(x && x.name || i + 1).slice(0, 40));
  return { tris: Math.round(tris), parts: nm((g.nodes || []).filter(x => x.mesh != null), 40), mats: nm(g.materials, 30), images: (g.images || []).length, bones: (g.skins || []).reduce((s, x) => Math.max(s, (x.joints || []).length), 0), moves: (g.animations || []).slice(0, 30).map((x, i) => [String(x.name || i + 1).slice(0, 40), Math.round(Math.max(0, ...(x.samplers || []).map(s => A[s.input] && A[s.input].max ? Number(A[s.input].max[0]) || 0 : 0)) * 100) / 100]) };
}

// ---------- 標準ブロックの表。種類: n数 a角度 w0以上の整数 p正の数 i整数 s文字 c色 b条件 f選択欄 V変数 L リスト B メッセージの選択欄、それ以外はメニューのブロック名（:のあとは欄の名前） ----------
const SPEC = {};
for (const line of `data_recby LIST=L INDEX=i VALUE=n
data_recaget LIST=L INDEX=i SUB=i
data_recaset LIST=L INDEX=i SUB=i ITEM=s
data_recaby LIST=L INDEX=i SUB=i VALUE=n
data_recdel ST=T INDEX=i
data_recclear ST=T
data_reccopy ST=T TO=T
data_recload ST=T INDEX=i TO=T
data_recstore ST=T TO=T INDEX=i
data_recsweep LIST=L OP=f VALUE=s
data_recseek VARIABLE=V LIST=L OP=f VALUE=s
data_recwith ST=T TO=T
data_recwithat ST=T INDEX=i TO=T
data_structlload NAME=f ST=T
data_structlstore NAME=f ST=T
data_structlloadat NAME=f ST=T INDEX=i
data_structlstoreat NAME=f ST=T INDEX=i
data_structlget NAME=f FIELD=f
data_structlset NAME=f FIELD=f VALUE=s
data_structlchange NAME=f FIELD=f VALUE=n
data_structget ID=s FIELD=f
data_structset ID=s FIELD=f VALUE=s
data_structchange ID=s FIELD=f VALUE=n
data_structdelete ID=s
data_structexists ID=s
data_structcount
data_structclear
motion_movesteps STEPS=n
motion_turnright DEGREES=n
motion_turnleft DEGREES=n
motion_goto TO=motion_goto_menu
motion_gotoxy X=n Y=n
motion_glideto SECS=n TO=motion_glideto_menu
motion_glidesecstoxy SECS=n X=n Y=n
motion_pointindirection DIRECTION=a
motion_pointtowards TOWARDS=motion_pointtowards_menu
motion_changexby DX=n
motion_setx X=n
motion_changeyby DY=n
motion_sety Y=n
motion_ifonedgebounce
motion_setrotationstyle STYLE=f
motion_xposition
motion_yposition
motion_direction
looks_sayforsecs MESSAGE=s SECS=n
looks_say MESSAGE=s
looks_thinkforsecs MESSAGE=s SECS=n
looks_think MESSAGE=s
looks_switchcostumeto COSTUME=looks_costume
looks_nextcostume
looks_switchbackdropto BACKDROP=looks_backdrops
looks_switchbackdroptoandwait BACKDROP=looks_backdrops
looks_nextbackdrop
looks_changesizeby CHANGE=n
looks_setsizeto SIZE=n
looks_changeeffectby EFFECT=f CHANGE=n
looks_seteffectto EFFECT=f VALUE=n
looks_cleargraphiceffects
looks_show
looks_hide
looks_gotofrontback FRONT_BACK=f
looks_goforwardbackwardlayers FORWARD_BACKWARD=f NUM=i
looks_costumenumbername NUMBER_NAME=f
looks_backdropnumbername NUMBER_NAME=f
looks_size
sound_playuntildone SOUND_MENU=sound_sounds_menu
sound_play SOUND_MENU=sound_sounds_menu
sound_stopallsounds
sound_changeeffectby EFFECT=f VALUE=n
sound_seteffectto EFFECT=f VALUE=n
sound_cleareffects
sound_changevolumeby VOLUME=n
sound_setvolumeto VOLUME=n
sound_volume
event_whenflagclicked
event_whenkeypressed KEY_OPTION=f
event_whenthisspriteclicked
event_whenstageclicked
event_whenbackdropswitchesto BACKDROP=f
event_whengreaterthan WHENGREATERTHANMENU=f VALUE=n
event_whenbroadcastreceived BROADCAST_OPTION=B
event_broadcast BROADCAST_INPUT=event_broadcast_menu:BROADCAST_OPTION
event_broadcastandwait BROADCAST_INPUT=event_broadcast_menu:BROADCAST_OPTION
control_wait DURATION=p
control_repeat TIMES=w
control_forever
control_if CONDITION=b
control_if_else CONDITION=b
control_wait_until CONDITION=b
control_repeat_until CONDITION=b
control_while CONDITION=b
control_for_each VARIABLE=V VALUE=w
control_all_at_once
control_stop STOP_OPTION=f
control_start_as_clone
control_create_clone_of CLONE_OPTION=control_create_clone_of_menu
control_delete_this_clone
control_get_counter
control_incr_counter
control_clear_counter
sensing_touchingobject TOUCHINGOBJECTMENU=sensing_touchingobjectmenu
sensing_touchingcolor COLOR=c
sensing_coloristouchingcolor COLOR=c COLOR2=c
sensing_distanceto DISTANCETOMENU=sensing_distancetomenu
sensing_askandwait QUESTION=s
sensing_answer
sensing_keypressed KEY_OPTION=sensing_keyoptions
sensing_mousedown
sensing_mousex
sensing_mousey
sensing_setdragmode DRAG_MODE=f
sensing_loudness
sensing_timer
sensing_resettimer
sensing_of PROPERTY=f OBJECT=sensing_of_object_menu
sensing_current CURRENTMENU=f
sensing_dayssince2000
sensing_username
operator_add NUM1=n NUM2=n
operator_subtract NUM1=n NUM2=n
operator_multiply NUM1=n NUM2=n
operator_divide NUM1=n NUM2=n
operator_mod NUM1=n NUM2=n
operator_random FROM=n TO=n
operator_gt OPERAND1=s OPERAND2=s
operator_lt OPERAND1=s OPERAND2=s
operator_equals OPERAND1=s OPERAND2=s
operator_and OPERAND1=b OPERAND2=b
operator_or OPERAND1=b OPERAND2=b
operator_not OPERAND=b
operator_join STRING1=s STRING2=s
operator_letter_of LETTER=w STRING=s
operator_length STRING=s
operator_contains STRING1=s STRING2=s
operator_round NUM=n
operator_mathop OPERATOR=f NUM=n
data_setvariableto VARIABLE=V VALUE=s
data_changevariableby VARIABLE=V VALUE=n
data_showvariable VARIABLE=V
data_hidevariable VARIABLE=V
data_addtolist LIST=L ITEM=s
data_deleteoflist LIST=L INDEX=i
data_deletealloflist LIST=L
data_insertatlist LIST=L INDEX=i ITEM=s
data_replaceitemoflist LIST=L INDEX=i ITEM=s
data_itemoflist LIST=L INDEX=i
data_itemnumoflist LIST=L ITEM=s
data_lengthoflist LIST=L
data_listcontainsitem LIST=L ITEM=s
data_showlist LIST=L
data_hidelist LIST=L
pen_clear
pen_stamp
pen_penDown
pen_penUp
pen_setPenColorToColor COLOR=c
pen_changePenColorParamBy COLOR_PARAM=pen_menu_colorParam:colorParam VALUE=n
pen_setPenColorParamTo COLOR_PARAM=pen_menu_colorParam:colorParam VALUE=n
pen_changePenSizeBy SIZE=n
pen_setPenSizeTo SIZE=n
procedures_return VALUE=s`.split('\n')) {
  const [op, ...a] = line.split(' ');
  SPEC[op] = a.map(x => { const [name, kind] = x.split('='); return { name, kind }; });
}
const PRIM = { n: ['math_number', 'NUM'], a: ['math_angle', 'NUM'], w: ['math_whole_number', 'NUM'], p: ['math_positive_number', 'NUM'], i: ['math_integer', 'NUM'], s: ['text', 'TEXT'], c: ['colour_picker', 'COLOUR'] };
const MENU_DEF = { motion_goto_menu: '_random_', motion_glideto_menu: '_random_', motion_pointtowards_menu: '_mouse_', sensing_touchingobjectmenu: '_mouse_', sensing_distancetomenu: '_mouse_', sensing_keyoptions: 'space', control_create_clone_of_menu: '_myself_', sensing_of_object_menu: '_stage_', pen_menu_colorParam: 'color' };
const BIN = { '||': ['operator_or', 1], '&&': ['operator_and', 2], '==': ['operator_equals', 3], '<': ['operator_lt', 3], '>': ['operator_gt', 3], '+': ['operator_add', 4], '-': ['operator_subtract', 4], '*': ['operator_multiply', 5], '/': ['operator_divide', 5], '%': ['operator_mod', 5] };
const BIN_OF = Object.fromEntries(Object.entries(BIN).map(([s, [op, p]]) => [op, [s, p]]));
const MATH = { abs: 'abs', floor: 'floor', ceil: 'ceiling', sqrt: 'sqrt', sin: 'sin', cos: 'cos', tan: 'tan', asin: 'asin', acos: 'acos', atan: 'atan', ln: 'ln', log: 'log', exp: 'e ^', pow10: '10 ^' };
const MATH_OF = Object.fromEntries(Object.entries(MATH).map(([a, b]) => [b, a]));
const FN = { random: 'operator_random', join: 'operator_join', letter: 'operator_letter_of', length: 'operator_length', contains: 'operator_contains', round: 'operator_round', broadcast: 'event_broadcast', broadcastAndWait: 'event_broadcastandwait', wait: 'control_wait', waitUntil: 'control_wait_until', stop: 'control_stop', key: 'sensing_keypressed', timer: 'sensing_timer', whenFlag: 'event_whenflagclicked', whenReceive: 'event_whenbroadcastreceived', whenKey: 'event_whenkeypressed' };
const FN_OF = Object.fromEntries(Object.entries(FN).map(([a, b]) => [b, a]));
const KW = new Set(['if', 'else', 'repeat', 'forever', 'until', 'while', 'for', 'define', 'slow', 'call', 'list', 'return']);
const LISTM = { push: ['data_addtolist', ['ITEM']], clear: ['data_deletealloflist', []], delete: ['data_deleteoflist', ['INDEX']], insert: ['data_insertatlist', ['INDEX', 'ITEM']] };
const LISTR = { indexOf: ['data_itemnumoflist', ['ITEM']], contains: ['data_listcontainsitem', ['ITEM']] };
// 構造体。中身は「名前.項目」の変数・リストで、IDが twrc_<構造体>_<番号>（番号の前の a=中の配列、b=配列の中の配列）
const RID = /^twrc_([a-z0-9]+)_([ab]?)(\d+)$/;
function structsOf(cx) {
  const o = {};
  for (const t of [cx.tg, cx.stage]) for (const [k, l] of [['variables', 0], ['lists', 1]]) for (const [id, v] of Object.entries(t[k] || {})) {
    const m = RID.exec(id); if (!m) continue; const i = String(v[0]).indexOf('.'), e = o[m[1]] || (o[m[1]] = { sid: m[1], name: i < 0 ? v[0] : v[0].slice(0, i), list: false, fields: [] });
    if (l && m[2] !== 'a') e.list = true; if (!e.fields.some(f => f.n === +m[3])) e.fields.push({ n: +m[3], label: i < 0 ? v[0] : v[0].slice(i + 1), full: v[0] });
  }
  for (const e of Object.values(o)) e.fields.sort((a, b) => a.n - b.n); return o;
}
const stName = (cx, v) => { const [sid, sub] = String(v).split(':'), e = structsOf(cx)[sid]; return e ? e.name + (sub ? '.' + sub : '') : String(v); };
const stFind = (cx, n) => { const all = Object.values(structsOf(cx)); let e = all.find(x => x.name === n); if (e) return { e, key: e.sid }; const i = String(n).indexOf('.'); if (i > 0) { e = all.find(x => x.name === n.slice(0, i)); const p = n.slice(i + 1); if (e && e.fields.some(f => f.label.startsWith(p + '.'))) return { e, key: e.sid + ':' + p }; } return null; };
const HOLES = /^data_rec(add|fill|fillat)$/, WITH = /^data_recwith(at)?$/;   // 構造体の項目に値を入れるもの / 構造体を渡して実行するもの
const MADE = { data_recadd: 1, data_recfill: 1, data_recfillat: 1, data_structlocal: 1, data_structlfill: 1, data_structnew: 1 };   // 項目の数だけ、値の穴があるブロック
const IDENT = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const HAT = (op) => /^(event_when|control_start_as_clone$|procedures_definition$)/.test(op);

// ---------- ノード → コード ----------
const nm = (s) => IDENT.test(s) && !KW.has(s) ? s : '`' + String(s).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\n/g, '\\n') + '`';
const isNum = (v) => /^-?\d+(\.\d+)?$/.test(v) && String(Number(v)) === v;
const str = (v) => isNum(v) ? v : JSON.stringify(v);
const simpleProc = (pc) => { const m = /^(\S+)((?: %[sbn])*)$/.exec(pc); return m && IDENT.test(m[1]) && !KW.has(m[1]) && !FN[m[1]] && !MATH[m[1]] && !SPEC[m[1]] ? m[1] : null; };
function expr(e, prec = 0) {
  if (!e) return '_';
  if (e.lit != null) return str(e.lit);
  if (e.v != null) return nm(e.v);
  if (e.l != null) return `list(${nm(e.l)})`;
  if (e.g != null) return '@' + nm(e.g);
  const b = BIN_OF[e.op], i = e.in || {};
  if (b) { const s = `${expr(i[SPEC[e.op][0].name], b[1])} ${b[0]} ${expr(i[SPEC[e.op][1].name], b[1] + 1)}`; return prec > b[1] ? `(${s})` : s; }
  if (e.op === 'operator_not') return '!' + expr(i.OPERAND, 9);
  if (e.op === 'operator_mathop' && MATH_OF[e.f.OPERATOR]) return `${MATH_OF[e.f.OPERATOR]}(${expr(i.NUM)})`;
  if (e.op === 'data_itemoflist') return `${nm(e.f.LIST)}[${expr(i.INDEX)}]`;
  if (e.op === 'data_lengthoflist') return `${nm(e.f.LIST)}.length`;
  for (const k in LISTR) if (LISTR[k][0] === e.op) return `${nm(e.f.LIST)}.${k}(${expr(i.ITEM)})`;
  return call(e);
}
function call(e) {
  const i = e.in || {}, f = e.f || {};
  if (e.op === 'procedures_call') { const s = !e.amb && simpleProc(e.proc); return (s ? s : 'call ' + JSON.stringify(e.proc)) + '(' + e.args.map(x => expr(x)).join(', ') + ')'; }
  if (SPEC[e.op]) return (FN_OF[e.op] || e.op) + '(' + SPEC[e.op].map(a => a.kind === 'V' || a.kind === 'L' ? nm(f[a.name] || '') : /^[fBT]$/.test(a.kind) ? JSON.stringify(f[a.name] || '') : expr(i[a.name])).join(', ') + ')';
  if (MADE[e.op] && e.lab) return e.op + '(' + [...Object.values(f).map(v => JSON.stringify(v)), ...Object.keys(e.lab).map(k => nm(e.lab[k]) + ': ' + (i[k] ? expr(i[k]) : '""'))].join(', ') + ')';
  return e.op + '(' + [...Object.entries(f).map(([k, v]) => k + ': ' + JSON.stringify(v)), ...Object.entries(i).filter(([, v]) => v).map(([k, v]) => k + ': ' + expr(v))].join(', ') + ')';
}
function head(s) {
  const i = s.in || {}, f = s.f || {};
  switch (s.op) {
    case 'data_setvariableto': return `${nm(f.VARIABLE)} = ${expr(i.VALUE)}`;
    case 'data_changevariableby': if (i.VALUE && i.VALUE.lit != null && isNum(i.VALUE.lit) && i.VALUE.lit[0] === '-') return `${nm(f.VARIABLE)} -= ${i.VALUE.lit.slice(1)}`;
      return `${nm(f.VARIABLE)} += ${expr(i.VALUE)}`;
    case 'data_replaceitemoflist': return `${nm(f.LIST)}[${expr(i.INDEX)}] = ${expr(i.ITEM)}`;
    case 'control_if': case 'control_if_else': return `if (${expr(i.CONDITION)})`;
    case 'control_repeat': return `repeat (${expr(i.TIMES)})`;
    case 'control_forever': return 'forever';
    case 'control_repeat_until': return `until (${expr(i.CONDITION)})`;
    case 'control_while': return `while (${expr(i.CONDITION)})`;
    case 'control_for_each': return `for (${nm(f.VARIABLE)} in ${expr(i.VALUE)})`;
    case 'procedures_return': return `return ${expr(i.VALUE)}`;
    case 'procedures_definition': {
      const sp = !s.amb && simpleProc(s.proc);
      return (s.warp ? 'define ' : 'define slow ') + (sp || JSON.stringify(s.proc)) + '(' + s.names.map((n, k) => nm(n) + (s.types[k] === 'b' ? '?' : '')).join(', ') + ')';
    }
  }
  for (const k in LISTM) if (LISTM[k][0] === s.op) return `${nm(f.LIST)}.${k}(${LISTM[k][1].map(x => expr(i[x])).join(', ')})`;
  if (s.v != null || s.g != null || s.l != null) return expr(s);
  return BIN_OF[s.op] || s.op === 'operator_not' ? expr(s) : /^(data_itemoflist|data_lengthoflist|data_itemnumoflist|data_listcontainsitem|operator_mathop)$/.test(s.op) ? expr(s) : call(s);
}
// 見えない文字（ゼロ幅など）だけのコメントは、空とみなす
const seeC = (v) => { v = String(v == null ? '' : v); return /[^\s\u200b-\u200f\u2060-\u2064\ufeff\u00ad\u3164]/.test(v) ? v.trim() : ''; };
const cmt = (s) => s.c != null && s.c !== '' ? ' // ' + s.c.replace(/\\/g, '\\\\').replace(/\n/g, '\\n') : '';
function lines(chain, d = 0, out = [], ops = null, map = null) {   // map: ブロックのID → 行番号
  const mark = (e, n) => { if (!e || typeof e !== 'object') return; if (e.id) map.set(e.id, n); for (const x of Object.values(e.in || {})) mark(x, n); for (const x of e.args || []) mark(x, n); };   // ops: 使うブロックの名前も付ける（dry_run の確認用）
  const pad = '  '.repeat(d), tag = (s) => ops ? '   ← ' + blockNames(s) : '';
  for (const s of chain) {
    if (map) mark(s, out.length + 1);
    if (!s.sub) { out.push(pad + head(s) + cmt(s) + tag(s)); continue; }
    out.push(pad + head(s) + ' {' + cmt(s) + tag(s));
    lines(s.sub[0], d + 1, out, ops, map);
    for (const x of s.sub.slice(1)) { out.push(pad + '} else {'); lines(x, d + 1, out, ops, map); }
    out.push(pad + '}');
  }
  return out;
}
function blockNames(s) {
  const o = [], go = (e) => { if (!e || e.lit != null) return; o.push(e.v != null ? '変数' : e.l != null ? 'リスト' : e.g != null ? '引数' : e.op); for (const x of Object.values(e.in || {})) go(x); for (const x of e.args || []) go(x); };
  go(s); return o.join(' ');
}
// 行ごとの違い。- 前 / + 後
function diffText(a, b, max = 60) {
  const A = String(a).split('\n'), B = String(b).split('\n'); let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let t = 0; while (t < A.length - s && t < B.length - s && A[A.length - 1 - t] === B[B.length - 1 - t]) t++;
  const x = A.slice(s, A.length - t), y = B.slice(s, B.length - t), o = [];
  if (x.length * y.length > 1e6) { x.forEach((l, i) => o.push(`-${s + i + 1}: ${l}`)); y.forEach((l, i) => o.push(`+${s + i + 1}: ${l}`)); }
  else {
    const L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0; while (i < x.length || j < y.length) { if (i < x.length && j < y.length && x[i] === y[j]) { i++; j++; } else if (j >= y.length || (i < x.length && L[i + 1][j] >= L[i][j + 1])) { o.push(`-${s + i + 1}: ${x[i]}`); i++; } else { o.push(`+${s + j + 1}: ${y[j]}`); j++; } }
  }
  return o.slice(0, max).map(l => l.slice(0, 300)).join('\n') + (o.length > max ? `\n…ほか${o.length - max}行` : '');
}
function diffStat(a, b) {   // 「+2行 -1行、3〜8行目」
  if (a == null) return `${b.split('\n').length}行`; if (b == null) return `${a.split('\n').length}行`;
  const l = diffText(a, b, 1e9).split('\n'), p = l.filter(x => x[0] === '+'), m = l.filter(x => x[0] === '-'), n = (p.length ? p : m).map(x => parseInt(x.slice(1), 10));
  return `+${p.length}行 -${m.length}行、${n[0]}${n.length > 1 ? '〜' + n[n.length - 1] : ''}行目`;
}
const xsText = (xs) => xs.map(x => `${x.after == null ? '削除' : x.before == null ? '追加' : '変更'} ${(x.after || x.before).split('\n')[0].replace(/ \{.*$/, '').slice(0, 60)}${/^define /.test(x.after || x.before) ? '' : ' #' + x.root.slice(0, 8)}（${diffStat(x.before, x.after)}）`);
const one = (s) => lines([s]).join('\n');
// define は、下につながるブロックを { } の中に入れて見せる
const viewOf = (chain) => chain.length && chain[0].op === 'procedures_definition' ? [{ ...chain[0], sub: [chain.slice(1)] }] : chain;
const print = (chain) => lines(viewOf(chain)).join('\n');

// ---------- sb3 → ノード ----------
export function context(json, tg, ext) {
  const stage = json.targets.find(t => t.isStage), defs = new Map(), byName = new Map(), learned = {};
  for (const [id, b] of Object.entries(tg.blocks || {})) if (b.opcode === 'procedures_prototype' && b.mutation) {
    const m = b.mutation, P = (x) => { try { return JSON.parse(x || '[]'); } catch { return []; } };
    const def = { proc: m.proccode, ids: P(m.argumentids), names: P(m.argumentnames), defaults: m.argumentdefaults || '[]', warp: String(m.warp) === 'true', types: [...m.proccode.matchAll(/%([sbn])/g)].map(x => x[1]), root: b.parent, proto: id };
    if (!defs.has(def.proc)) defs.set(def.proc, def);
  }
  const addName = (pc) => { const s = simpleProc(pc); if (s) byName.set(s, byName.has(s) && byName.get(s) !== pc ? null : pc); };
  for (const pc of defs.keys()) addName(pc);
  // 定義が消えていて、呼び出しだけが残っているもの（そのスクリプトの、ほかの所は直せるように）
  for (const b of Object.values(tg.blocks || {})) if (b.opcode === 'procedures_call' && b.mutation && !defs.has(b.mutation.proccode)) {
    const pc = b.mutation.proccode, types = [...String(pc).matchAll(/%([sbn])/g)].map(x => x[1]); let ids = []; try { ids = JSON.parse(b.mutation.argumentids || '[]'); } catch {}
    if (ids.length !== types.length) continue;
    defs.set(pc, { proc: pc, ids, names: types.map((_, i) => '引数' + (i + 1)), types, defaults: JSON.stringify(types.map(t => t === 'b' ? 'false' : '')), warp: String(b.mutation.warp) === 'true' }); addName(pc);
  }
  // 作品の中の使われ方から、拡張ブロックの欄の種類を覚える
  for (const t of json.targets) for (const b of Object.values(t.blocks || {})) {
    if (!b.opcode || SPEC[b.opcode] || MADE[b.opcode] || /^(procedures|argument)_/.test(b.opcode)) continue;
    const o = learned[b.opcode] || (learned[b.opcode] = { f: {}, in: {} });
    if (b.mutation) o.mut = true;
    for (const k of Object.keys(b.fields || {})) o.f[k] = 1;
    for (const [k, v] of Object.entries(b.inputs || {})) {
      if (/^SUBSTACK/.test(k)) { o.sub = Math.max(o.sub || 0, k === 'SUBSTACK' ? 1 : 2); continue; }
      const sh = v[0] === 3 ? v[2] : v[1];
      if (Array.isArray(sh) && v[0] !== 2) o.in[k] = sh[0] === 10 ? 's' : sh[0] === 9 ? 'c' : sh[0] === 8 ? 'a' : sh[0] === 11 ? 'event_broadcast_menu:BROADCAST_OPTION' : 'n';
      else if (typeof sh === 'string' && t.blocks[sh] && t.blocks[sh].shadow) { const fl = Object.keys(t.blocks[sh].fields || {}); if (fl.length === 1) o.in[k] = t.blocks[sh].opcode + ':' + fl[0]; }
      else if (!o.in[k]) o.in[k] = 'b';
    }
  }
  return { json, tg, stage, defs, byName, learned, ext: ext || {} };
}
function toExpr(cx, v) {
  const B = cx.tg.blocks; if (!v) return null;
  const x = v[1]; if (x == null) return null;
  if (Array.isArray(x)) return x[0] === 12 ? { v: x[1] } : x[0] === 13 ? { l: x[1] } : { lit: String(x[1]) };
  const b = B[x]; if (!b) return null;
  if (Array.isArray(b)) return b[0] === 12 ? { v: b[1] } : { l: b[1] };
  if (b.shadow && !/^argument_/.test(b.opcode)) { const f = Object.values(b.fields || {}); if (f.length === 1) return { lit: String(f[0][0]) }; }
  return toNode(cx, x);
}
function toNode(cx, id) {
  const b = cx.tg.blocks[id], n = { id, op: b.opcode, in: {}, f: {} };
  if (b.opcode === 'data_variable') return { id, v: b.fields.VARIABLE[0] };
  if (b.opcode === 'data_listcontents') return { id, l: b.fields.LIST[0] };
  if (/^argument_reporter_/.test(b.opcode)) return { id, g: b.fields.VALUE[0], b: b.opcode === 'argument_reporter_boolean' };
  if (b.comment && cx.tg.comments && cx.tg.comments[b.comment]) n.c = seeC(cx.tg.comments[b.comment].text);
  if (b.opcode === 'procedures_definition') {
    const pr = b.inputs.custom_block && cx.tg.blocks[b.inputs.custom_block[1]], d = pr && pr.mutation && cx.defs.get(pr.mutation.proccode);
    if (d) return { ...n, proc: d.proc, names: d.names, types: d.types, warp: d.warp, amb: cx.byName.get(simpleProc(d.proc)) !== d.proc };
  }
  if (b.opcode === 'procedures_call' && b.mutation) {
    const ids = (() => { try { return JSON.parse(b.mutation.argumentids || '[]'); } catch { return []; } })();
    return { ...n, proc: b.mutation.proccode, args: ids.map(k => toExpr(cx, b.inputs[k])), amb: cx.byName.get(simpleProc(b.mutation.proccode)) !== b.mutation.proccode };
  }
  for (const [k, v] of Object.entries(b.fields || {})) n.f[k] = String(v[0]);
  if (/^data_(rec|structl(load|store))/.test(b.opcode)) for (const k of ['ST', 'TO']) if (n.f[k] != null) n.f[k] = stName(cx, n.f[k]);
  if (MADE[b.opcode] && b.mutation) { n.lab = {}; try { if (HOLES.test(b.opcode)) for (const [q, l] of JSON.parse(b.mutation.fields || '[]')) n.lab['V' + q] = String(l); else JSON.parse(b.mutation.names || '[]').forEach((l, q) => { n.lab['S' + q] = String(l); }); } catch {} n.mut = b.mutation; }
  for (const [k, v] of Object.entries(b.inputs || {})) if (!/^SUBSTACK/.test(k)) n.in[k] = toExpr(cx, v);
  const two = b.opcode === 'control_if_else' || (b.inputs && b.inputs.SUBSTACK2);
  if (two || (b.inputs && b.inputs.SUBSTACK) || /^control_(if|repeat|forever|repeat_until|while|for_each|all_at_once)$|^data_structlocal$|^data_recwith(at)?$/.test(b.opcode) || (extInfo(cx, b.opcode) || {}).sub)
    n.sub = (two ? ['SUBSTACK', 'SUBSTACK2'] : ['SUBSTACK']).map(k => b.inputs && b.inputs[k] ? toChain(cx, b.inputs[k][1]) : []);
  return n;
}
function toChain(cx, id) {
  const out = [];
  for (let g = 0; id && cx.tg.blocks[id] && g < 20000; g++) { if (Array.isArray(cx.tg.blocks[id])) break; out.push(toNode(cx, id)); id = cx.tg.blocks[id].next; }
  return out;
}
export function scripts(cx) {
  const r = [];
  for (const [id, b] of Object.entries(cx.tg.blocks || {})) if (!Array.isArray(b) && b.topLevel && !b.shadow) r.push({ id, x: b.x || 0, y: b.y || 0, chain: toChain(cx, id) });
  return r.filter(s => s.chain.length);
}
// 拡張ブロックの形: ブラウザから届いた情報があればそれを、なければ作品の中の使われ方を使う
function extInfo(cx, op) {
  const i = op.indexOf('_'), e = cx.ext[op.slice(0, i)], b = e && e.blocks.find(x => x.op === op), l = cx.learned[op];
  if (!b) return l || null;
  const o = { f: {}, in: {}, def: {}, sub: b.sub || 0, order: [], mut: b.dyn, bt: b.bt };
  for (const a of b.args) {
    o.order.push(a.n);
    if (a.field) o.f[a.n] = 1;
    else o.in[a.n] = a.menu ? `${e.id}_menu_${a.menu}:${a.menu}` : { number: 'n', angle: 'a', Boolean: 'b', color: 'c', string: 's', costume: 'looks_costume:COSTUME', sound: 'sound_sounds_menu:SOUND_MENU', matrix: 'matrix:MATRIX', note: 'note:NOTE' }[a.t] || 's';
    if (l && l.in[a.n] && !a.field) o.in[a.n] = l.in[a.n];
    if (a.d != null) o.def[a.n] = String(a.d);
  }
  return o;
}

// ---------- 正しい書き方の例 ----------
const OPTS = { EFFECT: { looks: ['color', 'fisheye', 'whirl', 'pixelate', 'mosaic', 'brightness', 'ghost'], sound: ['pitch', 'pan'] }, FRONT_BACK: ['front', 'back'], FORWARD_BACKWARD: ['forward', 'backward'], NUMBER_NAME: ['number', 'name'], STOP_OPTION: ['all', 'this script', 'other scripts in sprite'], DRAG_MODE: ['draggable', 'not draggable'], WHENGREATERTHANMENU: ['LOUDNESS', 'TIMER'], CURRENTMENU: ['YEAR', 'MONTH', 'DATE', 'DAYOFWEEK', 'HOUR', 'MINUTE', 'SECOND'], KEY_OPTION: ['space', 'up arrow', 'a', 'any'], OPERATOR: ['abs', 'floor', 'sqrt'], ROTATION_STYLE: ['left-right', "don't rotate", 'all around'], STYLE: ['left-right', "don't rotate", 'all around'], COLOR_PARAM: ['color', 'saturation', 'brightness', 'transparency'], PROPERTY: ['x position', 'y position', 'direction', 'costume #', 'size', 'volume'], BACKDROP: ['背景1'], BROADCAST_OPTION: ['メッセージ1'] };
const optsOf = (op, name) => { const o = OPTS[name]; return !o ? null : Array.isArray(o) ? o : o[op.split('_')[0]]; };
const EXV = { X: '0', Y: '100', SIZE: '1', TIMES: '10', SECS: '2', DURATION: '1', NUM1: 'a', NUM2: '2', OPERAND1: 'a', OPERAND2: '10', INDEX: '1', FROM: '1', TO: '10', VOLUME: '100', DEGREES: '15', STEPS: '10' };
function exArg(op, a) {
  const o = optsOf(op, a.name); if (o) return JSON.stringify(o[0]);
  if (a.kind === 'V') return 'x'; if (a.kind === 'L') return 'L'; if (a.kind === 'b') return 'x > 10'; if (a.kind === 'c') return '"#ff0000"';
  if (a.kind === 's') return EXV[a.name] || '"文字"'; if (/_menu|menu$|keyoptions|looks_costume|looks_backdrops/.test(a.kind)) return /key/.test(a.kind) ? '"space"' : /clone/.test(a.kind) ? '"_myself_"' : /sound/.test(a.kind) ? '"音の名前"' : /costume/.test(a.kind) ? '"コスチューム1"' : /backdrop/.test(a.kind) ? '"背景1"' : /broadcast/.test(a.kind) ? '"メッセージ1"' : /goto|glideto/.test(a.kind) ? '"_random_"' : '"_mouse_"';
  return EXV[a.name] || '10';
}
// 「motion_gotoxy(X, Y)　例: motion_gotoxy(0, 100)」
function usage(op) {
  const sp = Object.hasOwn(SPEC, op) && SPEC[op]; if (!sp) return '';
  const n = FN_OF[op] || op, ex = `${n}(${sp.map(a => exArg(op, a)).join(', ')})`; return `${n}(${sp.map(a => a.name).join(', ')})${sp.length ? `　例: ${ex}` : ''}${sp.map(a => optsOf(op, a.name) && !/^(BACKDROP|BROADCAST_OPTION)$/.test(a.name) ? `　${a.name} は ${optsOf(op, a.name).join(' / ')}` : '').join('')}`;
}
// ほかの言語や、短い名前で書かれたときの、正しい書き方
const ALIAS = { gotoxy: 'motion_gotoxy', goto: 'motion_gotoxy', setxy: 'motion_gotoxy', setx: 'motion_setx', sety: 'motion_sety', changex: 'motion_changexby', changey: 'motion_changeyby', move: 'motion_movesteps', hide: 'looks_hide', show: 'looks_show', say: 'looks_say', print: 'looks_say', setsize: 'looks_setsizeto', pendown: 'pen_penDown', penup: 'pen_penUp', clear: 'pen_clear', cls: 'pen_clear', erase: 'pen_clear', eraseall: 'pen_clear', penclear: 'pen_clear', stamp: 'pen_stamp', setpencolor: 'pen_setPenColorToColor', pencolor: 'pen_setPenColorToColor', setpensize: 'pen_setPenSizeTo', pensize: 'pen_setPenSizeTo', sleep: 'control_wait', setinterval: 'control_wait', mousex: 'sensing_mousex', mousey: 'sensing_mousey', mousedown: 'sensing_mousedown', keypressed: 'sensing_keypressed', ask: 'sensing_askandwait', answer: 'sensing_answer', clone: 'control_create_clone_of', createclone: 'control_create_clone_of', deleteclone: 'control_delete_this_clone', playsound: 'sound_play' };
const TIP = { pixel: 'gpu_pixel(x, y, 色)　例: gpu_pixel(i % 480 - 240, floor(i / 480) - 180, rgb(255, 0, 0))', triangle: 'pen_fillTriangle(x1, y1, x2, y2, x3, y3, 色)', pow: 'x の 2乗は x * x、a の b 乗は exp(ln(a) * b)（a > 0 のとき）', mod: 'a % b', min: 'if (a < b) { m = a } else { m = b }', max: 'if (a > b) { m = a } else { m = b }', len: 'length("文字") か、リストは L.length', str: 'そのままつなぐときは join(a, b)', int: 'floor(x)', ceiling: 'ceil(x)', log10: 'log(x)（log は常用対数、ln は自然対数）', atan2: 'atan(y / x)（x の符号で場合分け。x = 0 も分ける）' };
const TIP_OF = { setpixel: 'pixel', drawpixel: 'pixel', putpixel: 'pixel', plot: 'pixel', gpupixel: 'pixel', filltriangle: 'triangle', drawtriangle: 'triangle', power: 'pow', parseint: 'int', trunc: 'int', string: 'str', fmin: 'min', fmax: 'max' };
const hint = (name) => { const k = String(name).toLowerCase().replace(/^(motion|looks|pen|sound|sensing|operator|control|data|event|gpu|math)_/, '').replace(/_/g, ''), t = TIP[TIP_OF[k] || k]; return Object.hasOwn(ALIAS, k) ? `。正しい書き方: ${usage(ALIAS[k])}` : typeof t === 'string' ? `。正しい書き方: ${t}` : Object.hasOwn(WORD, name) ? '。' + WORD[name] : ''; };
// 文の始めの単語ごとの、よくある間違い
const WORD = { let: '変数は create_data で作ってから、x = 1 と書きます（let / var / const は付けない）', function: '定義は define 名前(a, b) { ... } と書きます。中では引数を @a と書きます', elif: 'else if (条件) { ... } と書きます', loop: '回数が決まっていれば repeat (10) { ... }、ずっとなら forever { ... }', begin: '{ } で囲みます', break: 'ループを途中で抜けるブロックはありません。until (条件) { ... } の条件に入れるか、定義の中なら stop("this script")', continue: 'continue はありません。続きを if (条件) { ... } で囲みます', switch: 'if (x == 1) { ... } else if (x == 2) { ... } と書きます', console: '値を見るには、run の read に変数名を入れます' };
for (const [k, v] of Object.entries({ var: 'let', const: 'let', int: 'let', float: 'let', local: 'let', set: 'let', def: 'function', func: 'function', fn: 'function', elseif: 'elif', do: 'loop', case: 'switch' })) WORD[k] = WORD[v];

// ---------- コード → 構文 ----------
class CodeError extends Error {}
function lex(src) {
  const T = []; let i = 0, ln = 1, nl = true;
  const push = (t, v) => { T.push({ t, v, ln, nl }); nl = false; };
  const bad = (m) => { throw new CodeError(`${ln}行目: ${m}`); };
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { ln++; i++; nl = true; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === ';') { i++; nl = true; continue; }
    if (c === '#' && nl) { let j = src.indexOf('\n', i); if (j < 0) j = src.length; push('#', src.slice(i + 1, j).trim()); i = j; continue; }
    if (src.startsWith('//', i)) { let j = src.indexOf('\n', i); if (j < 0) j = src.length; const k = nl; push('//', src.slice(i + 2, j).trim().replace(/\\(n|\\)/g, (_, x) => x === 'n' ? '\n' : '\\')); nl = k; i = j; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1; while (j < src.length && src[j] !== c) { if (src[j] === '\n') bad('文字列が閉じていません'); j += src[j] === '\\' ? 2 : 1; }
      if (j >= src.length) bad('文字列が閉じていません');
      const raw = src.slice(i, j + 1); let v;
      try { v = JSON.parse(c === '"' ? raw : '"' + raw.slice(1, -1).replace(/\\'/g, "'").replace(/\\?"/g, '\\"') + '"'); } catch { bad('文字列の書き方が正しくありません: ' + raw.slice(0, 40)); }
      push('s', v); i = j + 1; continue;
    }
    if (c === '`') { let j = i + 1, v = ''; while (j < src.length && src[j] !== '`') { if (src[j] === '\\') { j++; v += src[j] === 'n' ? '\n' : src[j]; } else v += src[j]; j++; } if (j >= src.length) bad('` が閉じていません'); push('id', v); T[T.length - 1].q = 1; i = j + 1; continue; }
    let m = /^(\d+(\.\d+)?|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i, i + 40)); if (m) { push('n', m[0]); i += m[0].length; continue; }
    m = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(i, i + 200)); if (m) { push('id', m[0]); i += m[0].length; continue; }
    m = /^(\+=|-=|\*=|\/=|==|!=|>=|<=|&&|\|\||[-+*/%=<>!(){}\[\],.:@?])/.exec(src.slice(i, i + 2)); if (m) { push(m[0], m[0]); i += m[0].length; continue; }
    bad(`使えない文字です: ${c}${{ '&': '。「かつ」は && と書きます', '|': '。「または」は || と書きます', '$': '。変数は名前だけを書きます', '^': '。べき乗は x * x か exp(ln(a) * b)、ビット演算はありません', '\\': '。改行の \\ は不要です' }[c] || (/[（）｛｝［］、。＝＋－＊／＜＞！；：　]/.test(c) ? '。記号は半角で書きます' : '')}`);
  }
  T.push({ t: 'eof', ln, nl: true }); return T;
}
function parse(src) {
  const T = lex(src); let p = 0, depth = 0, nest = 0;
  const pk = (k = 0) => T[p + k], is = (t, v) => pk().t === t && (v == null || pk().v === v), kw = (v) => pk().t === 'id' && !pk().q && pk().v === v;
  const bad = (m, t = pk()) => { throw new CodeError(`${t.ln}行目: ${m}`); };
  const eat = (t) => is(t) ? T[p++] : bad(`「${t}」が必要ですが、${is('eof') ? '終わり' : '「' + pk().v + '」'} でした${t === '{' ? '。中身は、同じ行から { } で囲みます。例: if (x > 10) { と書いて改行' : t === '(' ? '。条件や回数は ( ) で囲みます。例: repeat (10) { / if (x > 10) {' : t === ')' ? (is('=') ? '。比べるときは == と書きます。例: if (x == 10) {' : '。( の数と ) の数を確かめてください') : t === '}' ? '。{ の数と } の数を確かめてください' : ''}`);
  const wrap = (f) => { depth++; const r = f(); depth--; return r; };
  const binary = (prec) => {
    if (++nest > 400) bad('式が複雑すぎます');
    let a = unary();
    for (;;) {
      const t = pk(); if (t.nl && !depth) break;
      const neg = { '!=': '==', '>=': '<', '<=': '>' }[t.t], b = BIN[neg || t.t]; if (!b || b[1] < prec) break;
      p++; const r = binary(b[1] + 1), [x, y] = SPEC[b[0]];
      a = { op: b[0], in: { [x.name]: a, [y.name]: r }, f: {}, ln: t.ln };
      if (neg) a = { op: 'operator_not', in: { OPERAND: a }, f: {}, ln: t.ln };
    }
    nest--; return a;
  };
  const unary = () => {
    const t = pk();
    if (is('!')) { p++; return { op: 'operator_not', in: { OPERAND: unary() }, f: {}, ln: t.ln }; }
    if (is('-')) { p++; if (is('n')) return { lit: '-' + T[p++].v }; return { op: 'operator_subtract', in: { NUM1: { lit: '0' }, NUM2: unary() }, f: {}, ln: t.ln }; }
    return atom();
  };
  const args = () => { eat('('); return wrap(() => { const a = []; while (is('//')) p++; while (!is(')')) { let name = null; if (pk().t === 'id' && pk(1).t === ':') { name = pk().v; p += 2; } a.push({ name, e: binary(0) }); while (is('//')) p++; if (!is(')')) eat(','); while (is('//')) p++; } p++; return a; }); };
  const callOf = (t) => { if (t.v === 'call' && !t.q) { const s = eat('s'); return { k: 'proc', proc: s.v, a: args(), ln: t.ln }; } return { k: 'call', n: t.v, a: args(), ln: t.ln }; };
  const atom = () => {
    const t = pk(); if (t.nl && !depth && p && T[p - 1].t !== '{') bad('式が途中で終わっています', T[p - 1]);
    if (is('n') || is('s')) { p++; return { lit: String(t.v) }; }
    if (is('(')) { p++; const e = wrap(() => { const r = binary(0); eat(')'); return r; }); return e; }
    if (is('@')) { p++; return { g: eat('id').v, ln: t.ln }; }
    if (!is('id')) bad('式が必要ですが、「' + (t.v || '終わり') + '」でした' + (t.t === '=' ? '。比べるときは ==、「以上」は >= と書きます' : ''));
    p++;
    if (t.v === '_' && !t.q) return null;
    if (t.v === 'list' && !t.q && is('(')) { p++; const n = eat('id'); eat(')'); return { l: n.v, ln: t.ln }; }
    if ((t.v === 'call' && !t.q && is('s')) || (is('(') && !pk().nl)) return callOf(t);
    if (is('[') && !pk().nl) { p++; const i = wrap(() => { const r = binary(0); eat(']'); return r; }); return { op: 'data_itemoflist', in: { INDEX: i }, f: { LIST: t.v }, ln: t.ln }; }
    if (is('.') && !pk().nl) {
      p++; const m = eat('id').v;
      if (m === 'length') return { op: 'data_lengthoflist', in: {}, f: { LIST: t.v }, ln: t.ln };
      const k = Object.hasOwn(LISTR, m) && LISTR[m]; if (!k) bad(`リストの .${m} は、式では使えません。使えるのは ${t.v}.length / ${t.v}.indexOf(値) / ${t.v}.contains(値) / ${t.v}[番号]（番号は1から）${t.v === 'Math' ? '。Math. は付けずに sin(x)（角度は度）、floor(x) のように書きます' : ''}`, t);
      const a = args(); if (a.length !== 1) bad(`.${m} の引数は1つです。例: ${t.v}.${m}(5)`, t); return { op: k[0], in: { ITEM: a[0].e }, f: { LIST: t.v }, ln: t.ln };
    }
    return { v: t.v, ln: t.ln };
  };
  const cond = () => { eat('('); return wrap(() => { const r = binary(0); eat(')'); return r; }); };
  const takeC = (s) => { const v = seeC(T[p++].v); if (v) s.c = v; };   // 文字のない // は、空のコメントになってしまうので付けない
  const block = (s) => { eat('{'); if (s && is('//') && !pk().nl) takeC(s); const r = body('}'); eat('}'); return r; };
  const body = (end) => {
    const out = []; let note = null; if (++nest > 200) bad('入れ子が深すぎます');
    for (;;) {
      if (is('//')) { note = seeC(T[p++].v) || note; continue; }
      if (is(end) || is('eof') || is('#')) break;
      if (out.length && !pk().nl) bad('1行に1つずつ書いてください（「' + pk().v + '」の前で改行）');
      if (!end && out.length && (kw('define') || (out[0].op === 'procedures_definition'))) break;
      if (!end && out.length && pk().t === 'id' && !pk().q && pk(1).t === '(' && HAT(Object.hasOwn(FN, pk().v) ? FN[pk().v] : pk().v)) break;   // 先頭のブロックが来たら、次のスクリプト
      const s = stmt(); if (is('//') && !pk().nl) { if (!s.sub) takeC(s); else p++; }
      if (note != null && s.c == null) s.c = note; note = null; out.push(s);
    }
    nest--; return out;
  };
  const S = (op, i, f, ln) => ({ op, in: i || {}, f: f || {}, ln });
  const stmt = () => {
    const t = pk(), ln = t.ln; if (!is('id')) bad('文が必要ですが、「' + t.v + '」でした' + (t.t === '}' || t.t === 'else' ? '。{ } の数を確かめてください' : t.t === 'n' || t.t === 's' || t.t === '(' ? '。値だけの行は書けません。例: x = 10' : '')); 
    if (!t.q && Object.hasOwn(WORD, t.v) && !['=', '+=', '-=', '*=', '/=', '[', '('].includes(pk(1).t) && (pk(1).t !== '.' || t.v === 'console')) bad(`「${t.v}」は使えません。${WORD[t.v]}`);
    if (!t.q) switch (t.v) {
      case 'if': { p++; const s = S('control_if', { CONDITION: cond() }, {}, ln); s.sub = [block(s)]; if (kw('else')) { p++; s.op = 'control_if_else'; if (kw('if')) s.sub.push([stmt()]); else s.sub.push(block()); } return s; }
      case 'repeat': { p++; const s = S('control_repeat', { TIMES: cond() }, {}, ln); s.sub = [block(s)]; return s; }
      case 'forever': { p++; const s = S('control_forever', {}, {}, ln); s.sub = [block(s)]; return s; }
      case 'until': case 'while': { p++; const s = S(t.v === 'until' ? 'control_repeat_until' : 'control_while', { CONDITION: cond() }, {}, ln); s.sub = [block(s)]; return s; }
      case 'for': { p++; eat('('); const v = eat('id').v; if (!kw('in')) bad('for は for (i in 10) { ... } と書きます（i は 1〜10。変数 i は create_data で先に作る）。0 から数えたり、別の幅で数えるときは、i = 0 のあとに repeat (10) { ... i += 1 }'); p++; const e = wrap(() => { const r = binary(0); eat(')'); return r; }); const s = S('control_for_each', { VALUE: e }, { VARIABLE: v }, ln); s.sub = [block(s)]; return s; }
      case 'return': p++; return S('procedures_return', { VALUE: binary(0) }, {}, ln);
      case 'define': {
        p++; let warp = true; if (kw('slow')) { warp = false; p++; }
        const n = T[p++]; if (n.t !== 's' && n.t !== 'id') bad('define のあとに名前が必要です', n);
        eat('('); const names = [], types = []; while (!is(')')) { names.push(eat('id').v); if (is('?')) { p++; types.push('b'); } else types.push('s'); if (!is(')')) eat(','); } p++;
        const s = { op: 'procedures_definition', in: {}, f: {}, ln, proc: n.t === 's' ? n.v : null, short: n.t === 'id' ? n.v : null, names, types, warp }; s.sub = [block(s)]; return s;
      }
    }
    if ((t.v === 'call' && !t.q && pk(1).t === 's') || pk(1).t === '(') { p++; const c = callOf(t); c.stmt = 1; if (is('{') && !pk().nl) { c.sub = [block(c)]; if (kw('else')) { p++; c.sub.push(block()); } } return c; }
    p++;
    if (is('[')) { p++; const i = wrap(() => { const r = binary(0); eat(']'); return r; }); if (is('+=')) { p++; return S('data_replaceitemoflist', { INDEX: i, ITEM: { op: 'operator_add', in: { NUM1: { op: 'data_itemoflist', in: { INDEX: structuredClone(i) }, f: { LIST: t.v }, ln }, NUM2: binary(0) }, f: {}, ln } }, { LIST: t.v }, ln); } eat('='); return S('data_replaceitemoflist', { INDEX: i, ITEM: binary(0) }, { LIST: t.v }, ln); }
    if (is('.')) { p++; const m = eat('id').v, k = Object.hasOwn(LISTM, m) && LISTM[m]; if (!k) bad(`リストの .${m} はありません。使えるのは ${t.v}.push(値) / ${t.v}.insert(番号, 値) / ${t.v}.delete(番号) / ${t.v}.clear() / ${t.v}[番号] = 値（番号は1から）${/^(pop|shift|remove|splice)$/.test(m) ? `。最後を消すのは ${t.v}.delete(${t.v}.length)` : ''}`, t); const a = args(); if (a.length !== k[1].length) bad(`.${m} の引数は${k[1].length}個です。例: ${t.v}.${m}(${{ push: '5', delete: '1', insert: '1, 5', clear: '' }[m]})`, t); return S(k[0], Object.fromEntries(k[1].map((x, j) => [x, a[j].e])), { LIST: t.v }, ln); }
    if (is('=')) { p++; return S('data_setvariableto', { VALUE: binary(0) }, { VARIABLE: t.v }, ln); }
    if (is('+=')) { p++; return S('data_changevariableby', { VALUE: binary(0) }, { VARIABLE: t.v }, ln); }
    if (is('-=')) { p++; const e = binary(0); return S('data_changevariableby', { VALUE: e && e.lit != null && isNum(e.lit) ? { lit: String(-Number(e.lit)) } : { op: 'operator_subtract', in: { NUM1: { lit: '0' }, NUM2: e }, f: {}, ln } }, { VARIABLE: t.v }, ln); }
    if (is('*=') || is('/=')) { const o = T[p++].t === '*=' ? 'operator_multiply' : 'operator_divide'; return S('data_setvariableto', { VALUE: { op: o, in: { NUM1: { v: t.v, ln }, NUM2: binary(0) }, f: {}, ln } }, { VARIABLE: t.v }, ln); }
    if (is('+') || is('-')) bad(`「${t.v}${pk().v}${pk(1).v}」は使えません。1ずつ変えるのは ${t.v} ${pk().v}= 1 と書きます`);
    if (is('==')) bad(`代入は = 1つです。例: ${t.v} = 10`);
    bad(`「${t.v}」のあとが分かりません。文は ${t.v} = 値 / ${t.v} += 値 / ${t.v}[番号] = 値 / ${t.v}(引数) のどれかの形で書きます`);
  };
  const out = [];
  while (!is('eof')) {
    let id = null; if (is('#')) id = T[p++].v;
    while (is('//')) p++;
    if (is('eof')) break;
    const ln = pk().ln, c = body(null); if (!c.length) { if (is('}')) bad('「}」が余っています'); continue; }
    out.push({ id, chain: c, ln });
  }
  return out;
}

// ---------- 構文 → ノード（名前・引数・種類を確かめる） ----------
function resolver(cx) {
  const errs = [], newVars = [];
  const err = (ln, m) => { if (errs.length < 12) errs.push(`${ln || '?'}行目: ${m}`); };
  const T = [cx.tg, cx.stage];
  const near = (n, all) => { const l = n.toLowerCase(), c = [...new Set(all)].filter(x => x.toLowerCase() === l || x.toLowerCase().includes(l) || (x.length > 2 && l.includes(x.toLowerCase()))).slice(0, 4); return c.length ? `（近い名前: ${c.join(', ')}）` : ''; };
  const find = (k, n) => { for (const t of T) for (const [id, v] of Object.entries(t[k] || {})) if (v[0] === n) return id; return null; };
  const names = (k) => T.flatMap(t => Object.values(t[k] || {}).map(v => v[0]));
  const needV = (n, ln) => { if (!find('variables', n)) err(ln, `変数「${n}」がありません${near(n, names('variables'))}。create_data で作れます`); };
  const needL = (n, ln) => { if (!find('lists', n)) err(ln, `リスト「${n}」がありません${near(n, names('lists'))}。create_data で作れます`); };
  const bcast = (n) => { const e = Object.entries(cx.stage.broadcasts || {}).find(v => v[1] === n); if (e) return e[0]; const id = 'ai' + randomBytes(8).toString('hex'); (cx.stage.broadcasts || (cx.stage.broadcasts = {}))[id] = n; newVars.push({ id, name: n, type: 'broadcast_msg' }); return id; };
  const isBool = (e) => e && (e.g != null ? e.b : e.op === 'procedures_call' || /^(operator_(and|or|not|gt|lt|equals|contains)|sensing_(touching|coloris|keypressed|mousedown|online)|data_listcontainsitem|data_structexists)/.test(e.op || '') || (e.op && (extInfo(cx, e.op) || {}).bt === 'Boolean') || (e.op && !SPEC[e.op] && !(extInfo(cx, e.op) || {}).bt));
  const val = (e, kind, ln, D) => {
    const r = ex(e, D);
    if (kind === 'b' && r && !isBool(r)) err(ln, `条件の場所に、条件ではないもの（${expr(r).slice(0, 60)}）が入っています。${r.lit != null || r.v != null || r.op ? '「== 1」などで比べてください' : ''}`);
    return r;
  };
  const constant = (e, ln, what) => { if (e && e.lit != null) return e.lit; if (e && e.v != null) return e.v; err(ln, `${what} には、文字を直接書いてください（ブロックは入りません）`); return ''; };
  const callNode = (e, D) => {
    const ln = e.ln; let op, a = e.a;
    if (e.k === 'proc' || (!Object.hasOwn(FN, e.n) && !Object.hasOwn(MATH, e.n) && !SPEC[e.n] && (cx.byName.has(e.n)))) {
      const pc = e.k === 'proc' ? e.proc : cx.byName.get(e.n);
      if (pc === null) { err(ln, `「${e.n}」という定義が複数あります。call "名前 %s"(...) の形で書いてください`); return { lit: '' }; }
      const d = cx.defs.get(pc); if (!d) { err(ln, `定義「${pc}」がありません${near(pc, [...cx.defs.keys()])}`); return { lit: '' }; }
      if (a.length !== d.ids.length) err(ln, `「${pc}」の引数は${d.ids.length}個です（${d.names.join(', ')}）。${a.length}個書かれています。例: ${simpleProc(pc) || 'call ' + JSON.stringify(pc)}(${d.names.map((_, i) => d.types[i] === 'b' ? 'x > 0' : i + 1).join(', ')})`);
      return { op: 'procedures_call', proc: pc, args: d.ids.map((_, i) => a[i] ? val(a[i].e, d.types[i] === 'b' ? 'b' : 's', ln, D) : null), amb: cx.byName.get(simpleProc(pc)) !== pc, in: {}, f: {}, ln };
    }
    if (e.n === 'rgb' && e.k === 'call' && !cx.byName.has('rgb')) {   // rgb(r, g, b): 0〜255 の3つを、ペンの色の数にする
      if (a.length !== 3) { err(ln, 'rgb の引数は3個です（0〜255）。例: rgb(255, 128, 0)'); return { lit: '0' }; }
      if (a.every(x => x.e && x.e.lit != null && isNum(x.e.lit))) return { lit: String(a.reduce((v, x) => v * 256 + Math.max(0, Math.min(255, Math.floor(Number(x.e.lit)))), 0)) };
      const fl = (x) => ({ op: 'operator_mathop', f: { OPERATOR: 'floor' }, in: { NUM: x }, ln }), o = (op, x, y) => ({ op, f: {}, in: { NUM1: x, NUM2: y }, ln }), [R, G, B] = a.map(x => fl(ex(x.e, D)));
      return o('operator_add', o('operator_add', o('operator_multiply', R, { lit: '65536' }), o('operator_multiply', G, { lit: '256' })), B);
    }
    if (Object.hasOwn(MATH, e.n)) { if (a.length !== 1) err(ln, `${e.n} の引数は1つです。例: ${e.n}(x)`); return { op: 'operator_mathop', f: { OPERATOR: MATH[e.n] }, in: { NUM: a[0] ? ex(a[0].e, D) : null }, ln }; }
    op = Object.hasOwn(FN, e.n) ? FN[e.n] : e.n;
    const n = { op, in: {}, f: {}, ln }, sp = Object.hasOwn(SPEC, op) ? SPEC[op] : null;
    if (Object.hasOwn(MADE, op)) {
      const rest = [...a], lab = {}, first = () => { const q = rest.findIndex(x => !x.name || x.name === (HOLES.test(op) ? 'ST' : 'NAME')); return q < 0 ? null : rest.splice(q, 1)[0]; };
      if (HOLES.test(op)) {
        const one = op === 'data_recfill', h = first(), w = h && constant(h.e, ln, `${op} の構造体の名前`), q = w != null && stFind(cx, String(w)); if (!q || q.e.list === one) { err(ln, `${one ? '構造体' : '構造体の配列'}「${w ?? ''}」がありません。create_data の structs で作れます。例: ${op}("敵", ${op === 'data_recfillat' ? 'i, ' : ''}x: 1, y: 2)`); return n; }
        if (op === 'data_recfillat') { const k = rest.findIndex(x => !x.name || x.name === 'INDEX'); if (k < 0) err(ln, 'data_recfillat には番号が必要です。例: data_recfillat("敵", i, x: 1, y: 2)'); else n.in.INDEX = val(rest.splice(k, 1)[0].e, 'i', ln, D); }
        const pre = q.key.includes(':') ? q.key.slice(q.key.indexOf(':') + 1) + '.' : '', fields = q.e.fields.filter(f => op === 'data_recadd' || !/\[\d+\]\u200b?$/.test(f.label) && f.label.startsWith(pre)).map(f => ({ n: f.n, label: op === 'data_recadd' ? f.label : f.label.slice(pre.length) })); q.e = { ...q.e, sid: q.key, fields };
        if (op !== 'data_recadd') { const miss = fields.filter(f => !rest.some(y => y.name === f.label)); if (miss.length) err(ln, `${op} は、全部の項目を書いてください。足りないもの: ${miss.map(f => f.label).join(', ')}（1つだけ変えるなら、普通の代入で書く）`); }
        n.f.ST = String(w); for (const f of q.e.fields) { const x = rest.find(y => y.name === f.label); lab['V' + f.n] = f.label; n.in['V' + f.n] = x ? val(x.e, 's', ln, D) : { lit: '0' }; if (x) rest.splice(rest.indexOf(x), 1); }
        n.mut = { sid: q.e.sid, name: q.e.name, fields: JSON.stringify(q.e.fields.map(f => [f.n, f.label])) };
        if (rest.length) err(ln, `構造体「${q.e.name}」に、項目「${rest[0].name || '名前なし'}」はありません（${q.e.fields.map(f => f.label).join(', ')}）`);
      } else {
        if (/^data_structl/.test(op)) { const h = first(); if (!h) err(ln, `${op} には名前が必要です。例: ${op}("p", x: 0, y: 0)${op === 'data_structlocal' ? ' { }' : ''}`); else n.f.NAME = constant(h.e, ln, `${op} の名前`); if (op === 'data_structlocal') n.sub = []; }
        if (!rest.length || rest.some(x => !x.name)) err(ln, `${op} は、項目を「名前: 値」で書いてください。例: ${op}(${/^data_structl/.test(op) ? '"p", ' : ''}x: 0, y: 0)`);
        rest.forEach((x, q) => { lab['S' + q] = x.name || ''; n.in['S' + q] = val(x.e, 's', ln, D); }); n.mut = { names: JSON.stringify(rest.map(x => x.name || '')) };
        // 型から作ったローカル構造体は、名前と項目が同じなら、型とのつながりを残す
        if (op === 'data_structlocal') { const o = Object.values(cx.tg.blocks || {}).find(b => b.opcode === op && b.mutation && b.mutation.tid && b.fields.NAME[0] === n.f.NAME && b.mutation.names === n.mut.names); if (o) { n.mut.tid = o.mutation.tid; n.mut.nums = o.mutation.nums; } }
      }
      n.lab = lab; return n;
    }
    if (sp) {
      if (a.length !== sp.length) err(ln, `${e.n} の引数は${sp.length}個です。${a.length}個書かれています。正しい書き方: ${usage(op)}`);
      if (WITH.test(op)) n.sub = [];
      if (/^data_rec(sweep|seek)$/.test(op) && !/^(eq|lt|gt)$/.test(String(((a.find(y => y.name === 'OP') || a[sp.findIndex(s => s.name === 'OP')] || {}).e || {}).lit))) err(ln, `${op} の OP は "eq"（同じ）/ "lt"（小さい）/ "gt"（大きい）です`);
      sp.forEach((s, i) => {
        const x = a.find(y => y.name === s.name) || (a[i] && !a[i].name ? a[i] : null); if (!x) return;
        if (s.kind === 'V' || s.kind === 'L') { const v = x.e && (x.e.v ?? x.e.l ?? x.e.lit); (s.kind === 'V' ? needV : needL)(String(v), ln); n.f[s.name] = String(v); }
        else if (s.kind === 'T') { const v = String(constant(x.e, ln, `${e.n} の ${s.name}`)), q = stFind(cx, v); if (!q) err(ln, `構造体「${v}」がありません${near(v, Object.values(structsOf(cx)).map(z => z.name))}`); n.f[s.name] = v; }
        else if (s.kind === 'f' || s.kind === 'B') { n.f[s.name] = constant(x.e, ln, `${e.n} の ${s.name}`); if (s.kind === 'B') bcast(n.f[s.name]); }
        else { n.in[s.name] = val(x.e, s.kind, ln, D); if (/^event_broadcast_menu/.test(s.kind) && n.in[s.name] && n.in[s.name].lit != null) bcast(n.in[s.name].lit); }
      });
      return n;
    }
    const info = /^[A-Za-z0-9]+_\w+$/.test(op) && !/^(procedures|argument)_/.test(op) ? extInfo(cx, op) : null;
    if (!info) { err(ln, `「${e.n}」というブロックも定義もありません${/^twcobj_/.test(e.n) ? '。先に edit_assets の action: "add_extension", name: "twcobj" で拡張機能を入れてください' : near(e.n, [...Object.keys(SPEC), ...cx.byName.keys(), ...Object.values(cx.ext).flatMap(x => x.blocks.map(b => b.op))])}${hint(e.n)}`); return { lit: '' }; }
    const all = info.order || [...Object.keys(info.f), ...Object.keys(info.in)];
    a.forEach((x, i) => {
      const k = x.name || (info.order && info.order[i]); if (!k || !all.includes(k)) return err(ln, `${op} に「${x.name || (i + 1) + '番目'}」という欄はありません（${all.join(', ') || '欄なし'}）。例: ${op}(${all.map(k => k + ': ' + (info.f[k] ? '"' + ((info.def && info.def[k]) || '選ぶ名前') + '"' : '10')).join(', ')})`);
      if (info.f[k]) n.f[k] = constant(x.e, ln, `${op} の ${k}`); else n.in[k] = val(x.e, info.in[k], ln, D);
    });
    for (const k of all) { if (info.f[k]) { if (n.f[k] == null) { if (info.def && info.def[k] != null) n.f[k] = info.def[k]; else err(ln, `${op} の ${k} が必要です。例: ${op}(..., ${k}: "選ぶ名前")。選べるものは list_extension_blocks で見られます`); } } else if (!(k in n.in) && info.in[k] !== 'b') n.in[k] = { lit: (info.def && info.def[k]) || '' }; }
    // 印刷の順番を、いつも同じにする
    n.f = Object.fromEntries(Object.entries(n.f)); n.in = Object.fromEntries(all.filter(k => k in n.in).map(k => [k, n.in[k]]));
    if (info.sub) n.sub = [];
    return n;
  };
  const ex = (e, D) => {
    if (!e) return null;
    if (e.lit != null) return e;
    if (e.v != null) { if (!find('variables', e.v)) { if (find('lists', e.v)) return { l: e.v }; if (D && D.names.includes(e.v)) err(e.ln, `「${e.v}」は引数です。@${nm(e.v)} と書いてください`); else needV(e.v, e.ln); } return { v: e.v }; }
    if (e.l != null) { needL(e.l, e.ln); return e; }
    if (e.g != null) { if (D) { const i = D.names.indexOf(e.g); if (i >= 0) return { g: e.g, b: D.types[i] === 'b' }; } if (/^is (compiled|turbowarp|forkphorus)\?$/.test(e.g)) return { g: e.g, b: true }; err(e.ln, `引数「@${e.g}」は、この定義にありません${D ? '（' + D.names.join(', ') + '）' : ''}`); return { g: e.g }; }
    if (e.k) { const n = callNode(e, D); if (n.op === 'procedures_call') n.ret = 1; if (n.op && (n.sub || HAT(n.op))) err(e.ln, `「${n.op}」は、値としては使えません`); return n; }
    if (e.f.LIST != null) needL(e.f.LIST, e.ln);
    const n = { op: e.op, f: e.f, in: {}, ln: e.ln };
    for (const s of SPEC[e.op]) if (s.name in e.in) n.in[s.name] = val(e.in[s.name], s.kind, e.ln, D);
    return n;
  };
  // gpu_pixel(x, y, 色): 1点を描く、4つの標準ブロックに直す（Scratchでもそのまま動く）
  const isPx = (s) => s.k === 'call' && s.n === 'gpu_pixel' && !cx.byName.has('gpu_pixel');
  const pixels = (list) => !list.some(isPx) ? list : list.flatMap(s => {
    if (!isPx(s)) return [s];
    if (s.sub || s.a.length !== 3 || s.a.some(x => x.name)) { err(s.ln, 'gpu_pixel の引数は3個です。正しい書き方: ' + TIP.pixel); return []; }
    const c = (n, a = [], x) => ({ k: 'call', n, a: a.map(e => ({ name: null, e })), ln: s.ln, stmt: 1, ...x });
    return [c('pen_setPenColorToColor', [s.a[2].e], s.c != null ? { c: s.c } : {}), c('motion_gotoxy', [s.a[0].e, s.a[1].e]), c('pen_penDown'), c('pen_penUp')];
  });
  const chain = (list0, D) => { const list = pixels(list0); return list.map((s, i) => {
    let n;
    if (s.k) {
      n = callNode(s, D);
      const want = n.sub || /^control_all_at_once$/.test(n.op || '');
      if (s.sub && !want) err(s.ln, `「${s.n || s.proc}」は { } を持てません`);
      if (want) n.sub = (s.sub || [[]]).map(c => chain(c, D));
      if (HAT(n.op || '') && (i || D)) err(s.ln, `「${s.n}」は、スクリプトの先頭にしか置けません`);
      if (n.op && /^(operator_|sensing_(touching|coloris|distanceto|answer|keypressed|mouse|loudness|timer|of|current|days|username)|motion_(x|y)position|motion_direction|looks_(size|costumenumber|backdropnumber)|sound_volume)/.test(n.op)) err(s.ln, `「${s.n}」は値のブロックなので、単独の文にはできません`);
    } else {
      n = { op: s.op, f: s.f, in: {}, ln: s.ln };
      if (s.op === 'procedures_definition') err(s.ln, 'define は、ほかのブロックの中には書けません');
      if (s.f.VARIABLE != null) needV(s.f.VARIABLE, s.ln);
      if (s.f.LIST != null) needL(s.f.LIST, s.ln);
      for (const x of SPEC[s.op] || []) if (x.name in s.in) n.in[x.name] = val(s.in[x.name], x.kind, s.ln, D);
      if (s.sub) n.sub = s.sub.map(c => chain(c, D));
    }
    if (s.c != null) n.c = s.c;
    if (i < list.length - 1 && (/^control_(forever|delete_this_clone)$/.test(n.op) || (n.op === 'control_stop' && n.f.STOP_OPTION !== 'other scripts in sprite') || n.op === 'procedures_return')) err(list[i + 1].ln, `${head(n)} の下には、つなげません`);
    return n;
  }); };
  // 新しい define を先に登録しておく（あとの行・ほかのスクリプトから呼べるように）
  const declare = (items) => {
    for (const it of items) {
      const s = it.chain[0]; if (s.op !== 'procedures_definition') continue;
      let pc = s.proc; const known = s.short && cx.byName.get(s.short);
      if (pc == null) { const d = known && cx.defs.get(known); pc = d && d.types.length === s.names.length && d.types.every((t, i) => (t === 'b') === (s.types[i] === 'b')) ? known : [s.short, ...s.types.map(t => '%' + t)].join(' '); }
      const types = [...pc.matchAll(/%([sbn])/g)].map(x => x[1]);
      if (types.length !== s.names.length) { err(s.ln, `定義名の %s / %b の数（${types.length}）と、引数の数（${s.names.length}）が違います`); }
      if (new Set(s.names).size !== s.names.length) err(s.ln, '引数の名前が重なっています');
      const old = cx.defs.get(pc);
      const d = { proc: pc, types, names: s.names, warp: s.warp, ids: old ? old.ids : types.map(() => 'ai' + randomBytes(8).toString('hex')), defaults: old ? old.defaults : JSON.stringify(types.map(t => t === 'b' ? 'false' : '')), root: old && old.root };
      cx.defs.set(pc, d); const sm = simpleProc(pc); if (sm && !cx.byName.has(sm)) cx.byName.set(sm, pc); else if (sm && cx.byName.get(sm) !== pc) cx.byName.set(sm, null);
      it.def = d;
    }
  };
  const script = (it) => {
    if (!it.def) return chain(it.chain, null);
    const s = it.chain[0], d = it.def;
    return [{ op: 'procedures_definition', proc: d.proc, names: d.names, types: d.types, warp: d.warp, in: {}, f: {}, ...(s.c != null ? { c: s.c } : {}), amb: cx.byName.get(simpleProc(d.proc)) !== d.proc, def: d }, ...chain(s.sub[0], d)];
  };
  return { errs, newVars, find, bcast, declare, script };
}

// ---------- ノード → Blockly の XML ----------
const X = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function builder(cx, R) {
  let ids = [];
  const id = () => { const x = 'ai' + randomBytes(8).toString('hex'); ids.push(x); return x; };
  const fV = (k, n) => `<field name="${k}" id="${X(R.find(k === 'LIST' ? 'lists' : 'variables', n))}" variabletype="${k === 'LIST' ? 'list' : ''}">${X(n)}</field>`;
  const fB = (n) => `<field name="BROADCAST_OPTION" id="${X(R.bcast(n))}" variabletype="broadcast_msg">${X(n)}</field>`;
  const shadow = (kind, v) => {
    if (kind === 'b') return '';
    if (PRIM[kind]) return `<shadow type="${PRIM[kind][0]}" id="${id()}"><field name="${PRIM[kind][1]}">${X(v ?? (kind === 'c' ? '#ff0000' : ''))}</field></shadow>`;
    const [op, f0] = kind.split(':'), f = f0 || { motion_goto_menu: 'TO', motion_glideto_menu: 'TO', motion_pointtowards_menu: 'TOWARDS', looks_costume: 'COSTUME', looks_backdrops: 'BACKDROP', sound_sounds_menu: 'SOUND_MENU', control_create_clone_of_menu: 'CLONE_OPTION', sensing_touchingobjectmenu: 'TOUCHINGOBJECTMENU', sensing_distancetomenu: 'DISTANCETOMENU', sensing_keyoptions: 'KEY_OPTION', sensing_of_object_menu: 'OBJECT' }[op];
    if (v == null) { v = MENU_DEF[op]; if (v == null) return ''; }
    return `<shadow type="${X(op)}" id="${id()}">${f === 'BROADCAST_OPTION' ? fB(v) : `<field name="${X(f)}">${X(v)}</field>`}</shadow>`;
  };
  const value = (k, kind, e) => { if (!e) return ''; return `<value name="${X(k)}">${e.lit != null ? shadow(kind === 'b' ? 's' : kind, e.lit) : shadow(kind) + block(e, '')}</value>`; };
  const block = (n, next) => {
    const me = id();
    if (n.v != null) return `<block type="data_variable" id="${me}">${fV('VARIABLE', n.v)}</block>`;
    if (n.l != null) return `<block type="data_listcontents" id="${me}">${fV('LIST', n.l)}</block>`;
    if (n.g != null) return `<block type="argument_reporter_${n.b ? 'boolean' : 'string_number'}" id="${me}"><field name="VALUE">${X(n.g)}</field></block>`;
    let s = '';
    if (n.op === 'procedures_definition') {
      const d = n.def || cx.defs.get(n.proc);
      s += `<statement name="custom_block"><shadow type="procedures_prototype" id="${id()}"><mutation proccode="${X(d.proc)}" argumentids="${X(JSON.stringify(d.ids))}" argumentnames="${X(JSON.stringify(d.names))}" argumentdefaults="${X(d.defaults)}" warp="${d.warp}"></mutation>${d.ids.map((a, i) => `<value name="${X(a)}"><shadow type="argument_reporter_${d.types[i] === 'b' ? 'boolean' : 'string_number'}" id="${id()}"><field name="VALUE">${X(d.names[i])}</field></shadow></value>`).join('')}</shadow></statement>`;
    } else if (n.op === 'procedures_call') {
      const d = cx.defs.get(n.proc);
      s += `<mutation proccode="${X(d.proc)}" argumentids="${X(JSON.stringify(d.ids))}" warp="${d.warp}"${n.ret ? ' return="1"' : ''}></mutation>` + d.ids.map((a, i) => value(a, d.types[i] === 'b' ? 'b' : 's', n.args[i])).join('');
    } else {
      if (n.op === 'control_stop') s += `<mutation hasnext="${n.f.STOP_OPTION === 'other scripts in sprite'}"></mutation>`;
      const sp = SPEC[n.op], info = sp ? null : extInfo(cx, n.op);
      if (n.mut && MADE[n.op]) s += `<mutation ${(HOLES.test(n.op) ? ['sid', 'name', 'fields'] : n.mut.tid ? ['names', 'tid', 'nums'] : ['names']).map(k => `${k}="${X(n.mut[k] || '')}"`).join(' ')}></mutation>`;
      else if (info && info.mut) throw new CodeError(`書き込みませんでした。${n.ln || '?'}行目: 「${n.op}」は形が変わる特別なブロックなので、AIからは作れません（このブロックがある行は、変えないでください）`);
      const xid = !sp ? n.op.slice(0, n.op.indexOf('_')) : /^pen_/.test(n.op) ? 'pen' : null;
      if (xid && !MADE[n.op] && !cx.ext[xid] && !(cx.json.extensions || []).includes(xid)) throw new CodeError(`書き込みませんでした。${n.ln || '?'}行目: 拡張機能「${xid}」が、この作品にまだ入っていません。先に edit_assets の action: "add_extension", name: "${xid}" で自分で追加してください（部屋を開いている人が必要）`);
      for (const [k, v] of Object.entries(n.f)) { const kd = sp && (sp.find(x => x.name === k) || {}).kind; s += kd === 'V' || kd === 'L' ? fV(k, v) : kd === 'B' ? fB(v) : (kd === 'T' || HOLES.test(n.op)) ? `<field name="${k}">${X((stFind(cx, v) || { key: v }).key)}</field>` : `<field name="${X(k)}">${X(v)}</field>`; }
      for (const [k, v] of Object.entries(n.in)) s += value(k, sp ? sp.find(x => x.name === k).kind : (info && info.in[k]) || 's', v);
    }
    if (n.c != null && n.c !== '') s = s.replace(/^((?:<mutation[^>]*><\/mutation>)?)/, (m) => m + `<comment pinned="false" h="60" w="200">${X(n.c)}</comment>`);
    (n.sub || []).forEach((c, i) => { if (c.length) s += `<statement name="SUBSTACK${i ? i + 1 : ''}">${chain(c).xml}</statement>`; });
    n.nid = me;
    return `<block type="${X(n.op)}" id="${me}">${s}${next ? `<next>${next}</next>` : ''}</block>`;
  };
  const chain = (c) => { let xml = ''; for (let i = c.length - 1; i >= 0; i--) xml = block(c[i], xml); return { xml, first: c[0].nid, last: c[c.length - 1].nid }; };
  const make = (c, x, y) => { ids = []; const r = chain(c); return { ev: { type: 'create', blockId: r.first, xml: r.xml.replace('<block ', `<block x="${Math.round(x)}" y="${Math.round(y)}" `), ids }, first: r.first, last: r.last }; };
  return { make };
}

// ---------- 差分 → 共同編集の操作 ----------
function allIds(tg, id, withNext) {
  const out = [], go = (i, nx) => { const b = tg.blocks[i]; if (!b) return; out.push(i); if (Array.isArray(b)) return; for (const v of Object.values(b.inputs || {})) for (const c of v.slice(1)) if (typeof c === 'string') go(c, true); if (nx && b.next) go(b.next, true); };
  go(id, withNext); return [...new Set(out)];
}
function planChain(cx, W, o, m, parent, ev) {   // parent: {id, input} 中身の先頭をつなぐ場所
  const A = o.map(one), C = m.map(one), n = A.length, k = C.length;
  let s = 0; while (s < n && s < k && A[s] === C[s]) s++;
  let t = 0; while (t < n - s && t < k - s && A[n - 1 - t] === C[k - 1 - t]) t++;
  const a = A.slice(s, n - t), b = C.slice(s, k - t), gaps = [];
  if (a.length * b.length > 4e6) gaps.push([s, n - t, s, k - t]);
  else {
    const L = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0, i0 = 0, j0 = 0; const cut = () => { if (i > i0 || j > j0) gaps.push([s + i0, s + i, s + j0, s + j]); };
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { cut(); i++; j++; i0 = i; j0 = j; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
    i = a.length; j = b.length; cut();
  }
  for (const [i0, i1, j0, j1] of gaps.reverse()) {
    if (i1 - i0 === j1 - j0 && i1 > i0) {   // 頭が同じ C型ブロックなら、中だけを直す
      const pairs = o.slice(i0, i1).map((x, q) => [x, m[j0 + q]]);
      if (pairs.every(([x, y]) => x.op === y.op && x.sub && y.sub && x.sub.length === y.sub.length && head(x) + cmt(x) === head(y) + cmt(y))) { for (const [x, y] of pairs) x.sub.forEach((c, q) => planChain(cx, W, c, y.sub[q], { id: x.id, input: q ? 'SUBSTACK' + (q + 1) : 'SUBSTACK' }, ev)); continue; }
    }
    const before = i0 ? { id: o[i0 - 1].id } : parent, rest = i1 < n ? o[i1].id : null;
    const mv = (id, from, to) => ev.push({ type: 'move', blockId: id, ...(from ? { oldParentId: from.id, ...(from.input ? { oldInputName: from.input } : {}) } : {}), ...(to ? { newParentId: to.id, ...(to.input ? { newInputName: to.input } : {}) } : { newCoordinate: '-600,-600' }) });
    if (rest) mv(rest, i1 > i0 ? { id: o[i1 - 1].id } : before, null);
    if (i1 > i0) { mv(o[i0].id, before, null); const ids = []; for (const x of o.slice(i0, i1)) ids.push(...allIds(cx.tg, x.id, false)); ev.push({ type: 'delete', blockId: o[i0].id, ids }); }
    let last = before;
    if (j1 > j0) { const r = W.make(m.slice(j0, j1), -600, -600); ev.push(r.ev); mv(r.first, null, before); last = { id: r.last }; }
    if (rest) mv(rest, null, last);
  }
}
const del = (cx, id) => ({ type: 'delete', blockId: id, ids: allIds(cx.tg, id, true) });

// 書き込みの中心。items = parse() の結果。返り値: { ev, done:[{root, before, after, x, y}] }
function planWrite(cx, items) {
  const R = resolver(cx), old = scripts(cx), byId = new Map(old.map(s => [s.id, s]));
  const oldText = new Map(old.map(s => [s.id, print(s.chain)]));   // 名前の登録が変わる前の見え方
  const oldDefs = new Map(cx.defs);
  R.declare(items);
  const plans = items.map(it => {
    let cur = null;
    if (it.id) { cur = byId.get(it.id); if (!cur) R.errs.push(`${it.ln}行目: スクリプト #${it.id} がありません。read_code で読み直してください`); }
    else if (it.def && it.def.root) cur = byId.get(it.def.root);
    return { cur, chain: R.script(it), def: it.def };
  });
  if (R.errs.length) throw new CodeError('書き込みませんでした。\n' + R.errs.join('\n'));
  const W = builder(cx, R), ev = R.newVars.map(v => ({ type: 'var_create', varId: v.id, varName: v.name, varType: v.type, isLocal: false, isCloud: false })), done = [];
  let ny = old.reduce((q, s) => Math.max(q, s.y + 60 + 40 * lines(s.chain).length), 0) + 60;
  for (const { cur, chain, def } of plans) {
    const after = print(chain);
    if (cur && print(cur.chain) === after) { done.push({ root: cur.id, same: 1, after }); continue; }
    const od = def && oldDefs.get(def.proc), sameHead = cur && one({ ...cur.chain[0], sub: undefined }) === one({ ...chain[0], sub: undefined }) && (!od || (od.warp === def.warp && JSON.stringify(od.names) === JSON.stringify(def.names)));
    const wasFirst = cur && !!cur.chain[0].sub === !!chain[0].sub;
    if (cur && sameHead && wasFirst) {
      const head0 = { ...chain[0] };
      if (cur.chain[0].sub) planChain(cx, W, [cur.chain[0]], [head0], null, ev);
      planChain(cx, W, cur.chain.slice(1), chain.slice(1), { id: cur.id }, ev);
      done.push({ root: cur.id, before: oldText.get(cur.id), after, chain, x: cur.x, y: cur.y });
    } else {
      if (cur) ev.push(del(cx, cur.id));
      const r = W.make(chain, cur ? cur.x : 40, cur ? cur.y : ny); if (!cur) ny += 100 + 40 * lines(chain).length;
      ev.push(r.ev); done.push({ root: r.first, was: cur && cur.id, before: cur ? oldText.get(cur.id) : null, after, chain, x: cur ? cur.x : 40, y: cur ? cur.y : ny });
    }
  }
  // 名前を変えた・引数を変えた定義の、古い呼び出しが残っていないか
  const gone = plans.filter(p => p.cur && p.cur.chain[0].op === 'procedures_definition' && (!p.def || p.def.proc !== p.cur.chain[0].proc)).map(p => p.cur.chain[0].proc).filter(pc => !plans.some(p => p.def && p.def.proc === pc));
  const rest = [...old.filter(s => !plans.some(p => p.cur === s)).map(s => s.chain), ...plans.map(p => p.chain)];
  for (const pc of gone) if (rest.some(c => usesProc(c, pc))) throw new CodeError(`書き込みませんでした。定義「${pc}」がなくなりますが、まだ呼び出している所があります。呼び出し側も同じ edits / code の中で直してください（search で探せます）`);
  return { ev, done };
}

// ---------- 保存済みの作品（project.json）に、AIの操作を重ねる。画面を開いた人のブラウザがするのと同じ変更を、ここでもする ----------
const unX = (s) => s.replace(/&(lt|gt|quot|amp);/g, (_, c) => ({ lt: '<', gt: '>', quot: '"', amp: '&' })[c]);
function xmlBlocks(t, xml, x, y) {
  let root = null; const st = [], attr = (s) => Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], unX(m[2])]));
  for (const m of xml.matchAll(/<(\/?)(\w+)([^>]*)>([^<]*)/g)) {
    const [, end, tag, as, txt] = m;
    if (end) { st.pop(); continue; }
    const a = attr(as), top = st[st.length - 1], cur = [...st].reverse().find(q => q.b); let e = { tag, a };
    if (tag === 'block' || tag === 'shadow') {
      const b = { opcode: a.type, next: null, parent: cur ? cur.id : null, inputs: {}, fields: {}, shadow: tag === 'shadow', topLevel: !cur }; if (!cur) { b.x = x; b.y = y; root = a.id; }
      t.blocks[a.id] = b; e = { tag, id: a.id, b };
      if (top && top.tag === 'next') cur.b.next = a.id;
      else if (top) { const k = top.a.name, v = cur.b.inputs[k]; cur.b.inputs[k] = tag === 'shadow' ? [1, a.id] : v ? [3, a.id, v[1]] : [2, a.id]; }
    } else if (tag === 'field') cur.b.fields[a.name] = [unX(txt), a.id || null];
    else if (tag === 'mutation') cur.b.mutation = { tagName: 'mutation', children: [], ...a };
    else if (tag === 'comment') { const id = 'twc_' + cur.id; cur.b.comment = id; (t.comments || (t.comments = {}))[id] = { blockId: cur.id, x: null, y: null, width: 200, height: 60, minimized: false, text: unX(txt) }; }
    st.push(e);
  }
  return root;
}
// 変数の名前を変えたあと、ブロックの中には古い名前の文字が残ることがある。IDから、今の名前にそろえる
export function fixNames(json) {
  const N = new Map(); for (const t of json.targets) for (const k of ['variables', 'lists']) for (const [id, v] of Object.entries(t[k] || {})) N.set(id, v[0]);
  for (const t of json.targets) for (const b of Object.values(t.blocks || {})) {
    if (Array.isArray(b)) { if (N.has(b[2])) b[1] = N.get(b[2]); continue; }
    for (const f of ['VARIABLE', 'LIST']) { const v = b.fields && b.fields[f]; if (v && N.has(v[1])) v[0] = N.get(v[1]); }
    for (const v of Object.values(b.inputs || {})) for (const x of v) if (Array.isArray(x) && (x[0] === 12 || x[0] === 13) && N.has(x[2])) x[1] = N.get(x[2]);
  }
  return json;
}
export function applyEvent(json, key, e) {
  const stage = json.targets.find(t => t.isStage), t = key && !key.s ? json.targets.find(q => !q.isStage && q.name === key.n) : stage; if (!t) return;
  const B = t.blocks;
  if (e.type === 'create') xmlBlocks(t, e.xml, ...(/x="(-?\d+)" y="(-?\d+)"/.exec(e.xml) || [0, 0, 0]).slice(1).map(Number));
  else if (e.type === 'move') {
    const b = B[e.blockId], p = B[b && b.parent]; if (!b) return;
    if (p) { if (p.next === e.blockId) p.next = null; else for (const [k, v] of Object.entries(p.inputs)) if (v[1] === e.blockId) { if (v[0] === 3) p.inputs[k] = [1, v[2]]; else delete p.inputs[k]; } }
    const q = B[e.newParentId]; b.parent = q ? e.newParentId : null; b.topLevel = !q;
    if (q) { delete b.x; delete b.y; if (e.newInputName) q.inputs[e.newInputName] = [2, e.blockId]; else q.next = e.blockId; }
    else { const [x, y] = String(e.newCoordinate || '0,0').split(',').map(Number); b.x = x; b.y = y; }
  } else if (e.type === 'delete') { for (const id of e.ids) { delete B[id]; for (const [c, v] of Object.entries(t.comments || {})) if (v.blockId === id) delete t.comments[c]; } }
  else if (e.type === 'var_create') { const o = e.isLocal ? t : stage; if (e.varType === 'broadcast_msg') (stage.broadcasts || (stage.broadcasts = {}))[e.varId] = e.varName; else if (e.varType === 'list') o.lists[e.varId] = [e.varName, []]; else o.variables[e.varId] = [e.varName, 0]; }
  else if (e.type === 'var_rename') {
    for (const q of json.targets) { for (const k of ['variables', 'lists']) if (q[k] && q[k][e.varId]) q[k][e.varId][0] = e.newName;
      for (const b of Object.values(q.blocks || {})) { if (Array.isArray(b)) { if (b[2] === e.varId) b[1] = e.newName; continue; } for (const v of Object.values(b.fields || {})) if (v[1] === e.varId) v[0] = e.newName; for (const v of Object.values(b.inputs || {})) for (const x of v) if (Array.isArray(x) && x[0] >= 12 && x[2] === e.varId) x[1] = e.newName; } }
  }
  else if (e.type === 'var_delete') for (const q of [t, stage]) { delete q.variables[e.varId]; delete q.lists[e.varId]; }
  else if (e.type === 'vm' && e.k === 'var_val') for (const i of e.items) for (const q of json.targets) for (const k of ['variables', 'lists']) if (q[k] && q[k][i.id]) q[k][i.id][1] = i.v;
}

export const GUIDE = `コードの書き方（Scratchのブロックと1対1）
x = 式 / x += 式 …変数。空白や記号のある名前は \`my var\`
L[i] = v / L.push(v) / L.insert(i, v) / L.delete(i) / L.clear() / 式で L[i], L.length, L.indexOf(v), L.contains(v), list(L)
if (条件) { } else { } / repeat (回数) { } / forever { } / until (条件) { }（条件が真になるまで） / while / for (x in 回数) { }
演算 + - * / % == < > && || ! 、random(a,b) join(a,b) letter(i,s) length(s) contains(s,t) round abs floor ceil sqrt sin cos tan asin acos atan ln log exp pow10（角度は度）
define 名前(a, b) { } …定義ブロック（画面を再描画せずに実行）。define slow は再描画あり。条件の引数は a?。中では @a と書く。呼び出しは 名前(1, 2)。記号入りの名前は define "abc %s 番"(n) { } と call "abc %s 番"(1)
whenFlag() whenReceive("m") whenKey("space") broadcast("m") broadcastAndWait("m") wait(秒) waitUntil(条件) stop("all"|"this script"|"other scripts in sprite") key("space") timer()
ほかの標準ブロックは opcode(値, …) の順番どおり: motion_gotoxy(0, 10), looks_seteffectto("ghost", 50), sensing_mousex()
拡張ブロックは opcode(欄の名前: 値)。list_extension_blocks で調べる
_ は空の欄。行の終わりの // 文字 は、そのブロックに付いたコメント。1行に1文
#ID の行は、すぐ下のスクリプトのID。書くときに付けると、そのスクリプトを置き換え、付けないと新しく追加する。define は、名前で見分けるのでIDはなく、名前が同じなら置き換わる
GPU: repeat (回数) { // gpu …と書くと、各回をGPUで同時に実行する（until / while / for も可）。中で書く変数は回ごとに別で、外には残らない。合計は L[1] += v、深度は if (Z[k] < v) { Z[k] = v }。1点を描くのは gpu_pixel(x, y, rgb(r, g, b))。使えるブロックと詳しい決まりは、書く前に guide の topic: "gpu"。書いたら gpu_check。gpu のコメントは消さない
3Dモデル（人、アニメの女の子、動物、建物、物）は、自分でOBJを書かずに edit_assets の action: "model" で作る。まず action だけで呼ぶと書き方が返る。props に {"obj": true} を付けると、作品のリスト「名前.obj」に入る。OBJを読み込むのは拡張機能 twcobj（edit_assets の add_extension で入れる）の twcobj_load。くわしくは list_extension_blocks の 3d-model-maker と obj-loader
拡張機能は、人に頼まず edit_assets の add_extension で自分で入れる
構造体は create_data の structs で作る。\`敵.x\` = 5、配列なら \`敵.x\`[i] や data_recadd("敵", x: 1, y: 2)
詳しい構文は guide の topic: "syntax"、標準ブロックの引数は topic: "blocks"`;

const DOC_GPU = `# GPUの仕様（BoostFrog）
繰り返しに「gpu」のコメントを付けると、その繰り返しの各回をGPUで同時に実行する。Scratchや、GPUのない画面では、普通の繰り返しとして1回ずつ順番に動く。

## 形
i = 0
repeat (回数) { // gpu
  （i を使う計算）
  i += 1
}
- 使えるのは repeat / until / while / for。forever は不可
- 回数・終わりの値・増分は、繰り返しに入る前に決まる値なら、変数や計算でもよい（定義の引数、マウスの値も可）。中で書き換える変数は使えない
- until / while の条件は、「中で変えている変数」を含めば、< > == >= <= != && || や計算も書ける。(i < n) のような素直な形が一番速い
- 数える変数を変える文は、中身の最初か最後に1つだけ。量は i += 1 や i += 幅（中で変わらない値）。ほかに同じ量ずつ変える変数があってもよい（x += 2 など）
- gpu の中に、さらに gpu を付けない（中の繰り返しは、各回の中で普通に動く）

## 中で使えるもの
文: x = / x += 、L[i] = 、L[i] += 、L.push / L.delete / L.clear（下の「中だけのリスト」）、if / else、repeat、until、while、定義の呼び出し（値を返す定義も可。定義の中の「このスクリプトを止める」も可。再帰は不可）、構造体の配列、ローカル変数・ローカルリスト・ローカル構造体
動き: motion_gotoxy motion_setx motion_sety motion_changexby motion_changeyby motion_movesteps motion_turnright motion_turnleft motion_pointindirection motion_goto motion_pointtowards（ペンの位置と向きだけが動く。動かすブロックがあれば、始めはスプライトの場所と向き）
ペン: pen_penDown pen_penUp pen_setPenColorToColor pen_setPenColorParamTo pen_changePenColorParamBy pen_setPenSizeTo pen_changePenSizeBy pen_fillTriangle（三角形を塗りつぶす）、gpu_pixel(x, y, 色)
値: + - * / % 、random、round abs floor ceil sqrt sin cos tan asin acos atan ln log exp pow10、変数、引数、L[i]、L.length、L.indexOf(v)、< > == >= <= != && || !、L.contains(v)、BoostFrogの追加ブロック（三項・最大/最小・べき乗・atan2・ビット演算・小数第n位で四捨五入）
繰り返しの中で変わらない値なら、ほとんど何でも読める: マウス、キー、タイマー、大きさ、音量、文字の操作、文字どうしの比較、拡張機能の値。始める直前に1回だけ計算して渡す
## 使えないもの（1つでもあると、繰り返し全体が普通の実行に戻る）
回ごとに変わる文字の操作（i を使う join など）、待つ、メッセージ、クローン、音、言う・隠す・表示、質問、色に触れたか、forever、作品やスクリプト全体を止める

## スタンプ・辞書・文字
- pen_stamp は使える。同じ繰り返しの中で、場所・向き・大きさ・コスチューム・画像効果も変えられる。ただし、変える物は毎回、スタンプより先に「〜にする」で決める（「〜ずつ変える」「次のコスチューム」だけだと前の回の続きになり、普通の実行に戻る）。重なりは1回目から順番どおり
- スタンプと、ペンの線・点・三角形は、同じGPUの繰り返しに入れない（2つに分ける）。軽い繰り返しで1500個より少ない時は、普通の実行の方が速いので、自動でそちらになる
- 連想配列は読むだけなら使える（キーが数の時）。カウンターの値も使える
- 繰り返しの中で変わらない文字の「i 番目の文字」は使える（数として読む、1文字と = で比べる）
- 文字の入ったリストを写す・比べる・探す・書きかえる時は、普通の実行に戻る
pen_clear は中では何もしない（書いてもエラーにはならない）

## 変数
- 中で書く変数は、各回が自分専用のコピーを持つ。始めの値は、どの回も「繰り返しに入る前の値」。ほかの回が書いた値は見えない
- 終わっても、元の変数は変わらない。数える変数だけは、普通の実行と同じ終わりの値になる
- だから s += i のような合計は、変数ではできない。リストに足し込む: S[1] += i
## リスト
- 読むのは、どの回からでも自由。範囲の外は 0、文字は 0
- L[番号] = 値 は、全部の回で共有のリストに書く。範囲の外への書き込みは無視。長さは変わらないので、先に push で埋めておく
- 同じ番号に違う回が書くと、どれが残るかは決まらない。番号は回ごとに別にする（L[i] = ...）
- ほかの回が書く番号を読むと、書く前か後か決まらない。前の状態を読みたいときは、リストを2本用意して、読む側と書く側を交代する
- 競合しても正しい書き方は2つだけ:
  足し込み: L[k] += v（L[k] = L[k] + v も同じ）
  最大・最小の更新: if (Z[k] < v) { Z[k] = v 改行 C[k] = 色 }（> なら最小）。一番大きい v を書いた回の値だけが C に残る（v が同点だと、どちらか決まらない）。深度バッファはこれで書く。if の中は、同じ番号への代入だけにする
- 中だけのリスト: L.push / L.insert / L.delete / L.clear を中で使うリストは、各回専用の空のリスト（64個まで）になる。元のリストとは関係なく、終わると消える
- みんなで追加するリスト: 中で L.push だけをして、中では L を読まない（L[i] も L.length も使わない）なら、全部の回が同じ L に追加する（順番は決まらない）。次の GPU ループの回数に L.length や L.length * 16 を使うと、その数だけ動く（弾・パーティクル・見えている物だけを処理するときに速い）。毎コマ使うなら、先に普通の L.clear() で空にする。CPU のブロックから長さや中身が見えるのは、次のコマ以降
- GPUが書いたリストを、繰り返しの外のブロックで読むと、少し遅れて届く（直後に読むと前の値のことがある）。次のGPUの繰り返しから読むなら遅れない。run の read は、届くのを待ってから読む
## 数
- 32ビットの小数（有効数字は約7桁）。整数は 16777216 まで正確。普通の実行（約16桁）とは、最後の桁が少し違う
- random は、各回で別の値。リストの合計は 1600万個まで。角度は度、% は Scratch と同じ（負の数は、割る数の符号に合わせる）
## 描画
- 描く先は 480×360。x は -240〜239、y は -180〜179。gpu_pixel や太さ1の点は、floor(x), floor(y) の1マス
- 繰り返しの前に決めたペンの色・太さ・透明度は、各回の始めの値になる。ペンの上げ下げは、各回とも「上がっている」から始まる。線は、1回の中で pen_penDown() のあとに動いたときだけ引かれる（回をまたいでつながらない）
- 同じマスに違う回が描くと、不透明なら、どれが残るかは決まらない。ただし、中に pen_fillTriangle がある繰り返しは、番号の大きい回が上になる（普通の実行と同じ。奥から順に描けばよい）
- 半透明は、全部の回の分が混ざるが、混ざる順番は決まらない（同じ色なら結果は同じ）
- 深度で前後を決めるなら、(1) 上の「最大・最小の更新」で Z と色のリストを作る gpu の繰り返し、(2) マスごとに gpu_pixel で色のリストを描く gpu の繰り返し、の2つに分ける
- pen_fillTriangle と、リストへの書き込みは、同じ繰り返しに入れられない
- GPUの絵は、普通のペンの絵とは別の1枚。いつも、普通のペンより手前、スプライトより奥に出る。ペンで描くgpuの繰り返しが動くたびに、前のGPUの絵は全部消える。1コマの中で描くgpuの繰り返しは1つにまとめる
## 例: 全部のマスを別々に計算する（レイマーチングなど）
pen_setPenSizeTo(1)
i = 0
repeat (172800) { // gpu
  x = i % 480 - 240
  y = floor(i / 480) - 180
  明るさ = 128 + 127 * sin(x + y)
  gpu_pixel(x, y, rgb(明るさ, 0, 255 - 明るさ))
  i += 1
}
## 確かめ方
write_code → gpu_check（○か、× と理由）→ run（fps、値、screenshot か screen_text）。遅いときは、中の繰り返しの回数と、リストを読む回数を減らす`;
const DOC_SYNTAX = `# 構文の仕様（Scratchのブロックと1対1）
## 構造体
作る: create_data の structs。[{name: "敵", fields: ["x", "y", "hp"], array: true}, {name: "自分", fields: ["x", "y", "持ち物[10]"]}]。保存すると、Scratchの普通の変数・リストに変わる
1個だけの構造体: \`自分.x\` = 5、\`自分.x\` += 1。中の配列は \`自分.持ち物[10]\`[3] = 1
構造体の配列（番号は1から）: \`敵.x\`[i] = 5、\`敵.x\`[i]、data_recby(\`敵.x\`, i, 1)（ずつ変える）、\`敵.x\`.length（数）
data_recadd("敵", x: 1, y: 2, hp: 3) 最後に追加（書かない項目は0） / data_recdel("敵", i) i番目を削除 / data_recclear("敵") 全部削除
data_recload("敵", i, "自分") 取り出す / data_recstore("自分", "敵", i) 入れる / data_reccopy("自分", "相手") コピー（同じ名前の項目だけ）
data_recfill("自分", x: 1, y: 2, hp: 3) 全部の項目にまとめて入れる / data_recfillat("敵", i, x: 1, y: 2, hp: 3) i番目に入れる（中の配列は除く。全部の項目を書く）
data_recsweep(\`敵.hp\`, "lt", 1) 条件に合うものを全部削除（"eq" 同じ / "lt" 小さい / "gt" 大きい） / data_recseek(k, \`敵.hp\`, "eq", 0) 最初の番号を変数 k に入れる（なければ0）
定義に構造体を渡す: data_recwith("自分", "受け取り") { 定義の呼び出し } は、自分を「受け取り」に入れて中を実行し、終わったら自分へ戻す。配列の i番目なら data_recwithat("敵", i, "受け取り") { }。定義の中では「受け取り」を使う。自分を呼び出す定義では使わない
「型 名前 {…}」という変数は、構造体の形の覚え書き。消したり変えたりしない
配列の中の配列: data_recaget(\`敵.弾[5]\`, i, j) / data_recaset(\`敵.弾[5]\`, i, j, 値) / data_recaby(\`敵.弾[5]\`, i, j, 増やす量)
この中だけの構造体: data_structlocal("p", x: 0, y: 0) { data_structlset("p", "x", 5) 改行 data_structlchange("p", "x", 1) 改行 a = data_structlget("p", "x") }
その中で: data_structlfill("p", x: 1, y: 2) まとめて入れる / data_structlload("p", "自分") 普通の構造体から、同じ名前の項目を取り出す / data_structlstore("p", "自分") 入れる / 配列の i番目は data_structlloadat("p", "敵", i)、data_structlstoreat("p", "敵", i)。呼び出しごとに別々なので、自分を呼び出す定義でも使える
構造体の追加・項目の変更は、項目の名前がそのまま引数の名前になる
## 決まり
- 1行に1文。; は改行と同じ。{ は文と同じ行に書く。記号は半角。大文字と小文字は区別する
- 値は、数 10 -0.5 1e3、文字 "abc"（\\" \\n が使える）、式。型の宣言はない。Scratchと同じく、数と文字は必要に応じて変わる（文字を計算に使うと 0）
- 名前は、文字・数字・_。空白や記号のある名前は \`my var\`。変数とリストは create_data で先に作る。ない名前を書くとエラー
- コメントは // 。行の終わりに書くと、そのブロックに付く。_ は空の欄
## 文
x = 値 / x += 値 / x -= 値 / x *= 値 / x /= 値
L[番号] = 値 / L[番号] += 値 / L.push(値) / L.insert(番号, 値) / L.delete(番号) / L.clear()　番号は1から
if (条件) { } / if (条件) { } else if (条件) { } else { }
repeat (回数) { } / forever { } / until (条件) { }（条件が真になるまで） / while (条件) { }
for (x in 回数) { }（x は 1〜回数。x は先に作った変数）
名前(値, 値) …定義の呼び出し / ブロック名(値, 値)
stop("this script") …定義の中では、その定義だけを終える
使えないもの: let var function、x++、? :、break、continue、配列 [1, 2]、文字列のテンプレート
## 式（優先順位の低い順）
|| → && → == != < > <= >= → + - → * / % → ! と - → ( )
関数: random(a, b) round(x) abs floor ceil sqrt sin cos tan asin acos atan ln log exp pow10（1引数。角度は度。log は常用対数、exp は e のx乗、pow10 は 10のx乗）
文字: join(a, b) letter(番号, 文字) length(文字) contains(文字, 文字)
リスト: L[番号] L.length L.indexOf(値)（なければ 0） L.contains(値) list(L)（中身を全部つないだ文字）
条件の欄には、比べる式・&& || !・L.contains・key(...)・sensing_mousedown() などを書く。数や変数だけは不可（x == 1 と書く）
a >= b は !(a < b)、a != b は !(a == b) のブロックになる
rgb(r, g, b): 0〜255 の3つを、ペンの色の数にする計算（r*65536 + g*256 + b）に置き換わる
gpu_pixel(x, y, 色): 1点を描く4つのブロック（色を決める・動く・ペンを下ろす・上げる）に置き換わる。GPUでなくても、Scratchでも動く。読み直すと4行で見える。太さは pen_setPenSizeTo(1) で先に決める
## スクリプトと定義
whenFlag() / whenKey("space") / whenReceive("m") / control_start_as_clone() / event_whenthisspriteclicked() のどれかを1行目に書き、続きをその下に書く
define 名前(a, b?) { } …引数。b? は条件の引数。中では @a と書く。画面を途中で更新しない。define slow は更新する。引数には代入できない。定義の中だけの変数はない
スクリプトの間は、空行か separate の行。#ID の行を上に書くと、そのスクリプトを置き換える
## 例
define 円を描く(半径, 色) {
  pen_setPenColorToColor(@色)
  角度 = 0
  motion_gotoxy(@半径, 0)
  pen_penDown()
  repeat (36) {
    角度 += 10
    motion_gotoxy(@半径 * cos(角度), @半径 * sin(角度))
  }
  pen_penUp()
}

whenFlag()
pen_clear()
円を描く(100, "#ff0000")
if (score >= 10 && !(L.contains("終わり"))) {
  broadcast("クリア")
} else {
  L.push(score)
}`;
const docBlocks = () => '# 標準ブロックの一覧（名前(欄, ...)　例）\n拡張機能のブロックは list_extension_blocks。変数・リスト・演算・繰り返しは、guide の syntax の書き方を使う\n' + Object.keys(SPEC).filter(op => !/^(data_|operator_|procedures_)|^control_(repeat|forever|if|if_else|while|repeat_until|for_each|all_at_once)$/.test(op)).map(op => usage(op) + (HAT(op) ? '（1行目だけ）' : '')).join('\n') + '\npen_fillTriangle(x1, y1, x2, y2, x3, y3, 色)　例: pen_fillTriangle(0, 50, -50, -50, 50, -50, "#00ffbb")';
// GPUで動かない理由ごとの、直し方
const GPU_FIX = [[/未対応(の文)?: (looks_|sound_|event_|control_(wait|create|delete))|「止める」/, '見た目・音・メッセージ・待つ・クローン・止めるは、繰り返しの外に出す'], [/未対応(の条件)?: operator_(join|letter|length|contains)/, '回ごとに変わる文字の操作は使えません。数だけで計算する'], [/未対応の文: control_forever/, '中では repeat / until / while / for を使う'], [/だけです$|まで繰り返す」をGPU|途中|先頭の/, 'i を変える文は、中身の最後に1つだけ書く。例: i += 1'], [/中身で書き換えられて/, '終わりの値を、繰り返しの前に別の変数へ入れておく'], [/条件/, '例: until (i > 100) { // gpu'], [/数えるため/, '回数を変数に入れておく。例: n = 計算 改行 repeat (n) { // gpu'], [/再帰/, '自分を呼ぶ定義は使えません。repeat に直す'], [/リストへの書き込みは/, '1つ目の gpu の繰り返しでリストに書き、2つ目で塗る']];
const gpuFix = (why) => { const f = GPU_FIX.find(([re]) => re.test(why)); return '\n    直し方: ' + (f ? f[1] : '使えるブロックは guide の topic: "gpu" で見られます'); };
// たまにしか使わない細かい決まりは、毎回送る道具の説明には入れず、guide で読む
const DOC_RUN = `# run のくわしい使い方（道具の欄にないものは more: {...} の中に書く）
seconds: 最大で何秒動かすか（初め3、最大30）。先に終われば、すぐ返る。速さも自動で測り、同じ動かし方の前回と比べて返す。「処理」は計算が進んだ回数、「絵の描き直し」は絵が新しくなった回数。何コマもかけて1枚を描く作品では、作品の中のFPSは「絵の描き直し」に近い。速くする作業では、直す前と後に、同じ秒数（5以上がよい）で動かす
script: このIDのスクリプトだけを動かす。省略すると旗を押す
broadcast: 旗の代わりに、このメッセージを送る
read: 終わったときに値を読む変数・リスト
expect: 終わったときの期待。合っているかと、違う所を返す。値そのものか、条件の文字（">=10" "<3" "!=0" "1..5"。記号で始まる文字と比べるときは "==" を前に付ける）か、リスト全体の配列。例 {"out[4]": "15", "L.length": ">=3", "L": [1, 2, 3]}
during: 途中で一度でも成り立ったかを調べる条件。書き方は expect と同じ（配列以外）
until: この条件がすべて成り立った瞬間に止めて、その瞬間の値を返す。例 {"top": 16}
steps: この回数だけ画面を更新したら止める（1回は約1/60秒。ブロックの数ではない）。定義の中や、待ちのない処理は、1回の更新の間に全部進む。その途中で止めたいときは until を使う
pause: true なら、until / steps / 時間切れで止まったとき、終わらせずに一時停止しておく。次に resume: true で続きを動かす。止まる前に最後まで終わったときは、続きはない
resume: true なら、旗を押さずに、一時停止したところから続ける
repeat: 同じ実行を何回も繰り返す（最大1000、時間内）。profile と一緒に使うと、速い定義の時間も1回あたりで細かく分かる
watch: 変わるたびに値を記録する変数・リスト（10個まで）
watch_mode: changes: 値が変わったときだけ（初め）。ends: 最初と最後だけ。all: 同じ値を入れたときも
heat: true なら、行ごとの重さを返す（どの行に時間がかかっているか。割合は目安）。速くする作業では、profile より先にこれで場所を探す。limit で行の数（初め15）
break: この行の直前で一時停止して、その瞬間の変数・引数・呼び出しの順を返す。[{"script": "定義の名前かID", "line": 3}]。line は read_code の行の番号。代わりに "text": "hp = " でその文字がある行。"when": {"i": ">=5", "@x": "3"} で条件（@ は引数）、"times": 10 で、その回数目に止まる
step: 止まったあと、"in" で1つ進む、"over" で定義の中に入らず進む、"out" で今の定義を出るまで進む。続けて動かすだけなら resume: true
profile: true なら、定義ごとの呼び出し回数と時間を返す（fast: true と一緒に使うと、本当の速さに近い）
report: true なら、すべての変数・リストの値と、gpu_check の結果も一緒に返す
only_changed: true なら、report に、変わった変数・リストだけを出す
sprite: read で優先するスプライト
limit: リストを何個まで読むか
keys: 動かしている間、押し続けるキー（例 right arrow, space, w）
input: 決まった時間に、順番に行う操作（60個まで）。at は動かし始めてからの秒。{at, key: "space", hold?: 押す秒（初め0.1）} / {at, mouse: [x, y]}（動かす）/ {at, click: [x, y], hold?}（押して離す）/ {at, drag: [[x1, y1], [x2, y2]], hold?: かける秒} / {at, answer: "文字"}（「聞いて待つ」に答える。質問が出るまで待つ）。x, y はステージの座標。例 [{"at": 1, "key": "space"}, {"at": 2, "click": [0, 50]}]
screenshot: true なら、最後の画面の画像も返す。画像を受け取れないAI（Web版のGeminiなど）は、代わりに screen_text を使う
screen_text: true なら、最後の画面を文字で返す（32×24マスの色の並び、色のかたまりの位置、見えているスプライトの範囲）。画像を見られないAI向け
screen_area: screen_text で、画面の一部だけを細かく見る。[左x, 下y, 右x, 上y]（Scratchの座標）。例 [-60, -40, 60, 40]
fast: 速さを測るとき true。終わらない定義があると画面が固まるので、正しく動くと分かっているときだけ使う
keep_running: true なら、終わったあとも止めない`;
const DOC_SOUND = `# 音の作り方
add_sound の音の指示。{seconds: 長さ(30まで), loop?: true ならくり返しの継ぎ目を消す, gain?: 一番大きい所(0〜1), rate?: 22050, echo?: {time, feedback, mix}, layers: [重ねる音]}。重ねる音は {wave: sine|triangle|square|saw|noise|pink|brown, freq: 440 か "C4" か [[秒, 高さ], ...], volume: 数か [[秒, 大きさ], ...], start?, seconds?, attack?, decay?: 減る速さの秒, release?, lowpass?/highpass?: Hz か [[秒, Hz], ...], q?, vibrato?: {rate, depth: 半音}, tremolo?: {rate, depth}, fm?: {ratio, index, decay}, duty?, seed?, notes?: [{at, seconds, freq, volume}]（メロディー。freq の秒は音符の始めから、layer の volume の秒は layer の始めから）}。例 波の音: {"seconds":8,"loop":true,"layers":[{"wave":"pink","highpass":120,"volume":[[0,0.2],[3,1],[8,0.2]],"lowpass":[[0,500],[3,3000],[8,500]]}]}`;
const S = (description) => ({ type: 'string', description }), KEY = { room_key: S('部屋の合言葉') };
const tool = (name, description, props, required, ro, extra) => ({ name, description, inputSchema: { type: 'object', properties: { ...KEY, ...props }, required: ['room_key', ...required] }, annotations: { readOnlyHint: !!ro, ...extra } });
const SP = S('スプライト名。ステージは Stage');
const AI_TOOLS = [
  tool('overview', 'Scratch作品の目次と、部屋のメモ（部屋の人が書いた決まり・目標）。スプライト、変数、リスト、定義とスクリプトの一覧（ID・行数）、使っている拡張機能、コードの書き方を返す。最初に1回だけ呼ぶ。', { sprite: S('大きな作品で、このスプライトだけをくわしく見る') }, [], true),
  tool('guide', '書き方の仕様。gpu: GPUの繰り返し（GPUのコードを書く前に1回読む）。syntax: 文・式・ループ・リスト・定義。blocks: 標準ブロックの一覧。run: run のくわしい使い方。sound: 音の作り方。tools: 道具の引数', { topic: { type: 'string', enum: ['gpu', 'syntax', 'blocks', 'run', 'sound', 'tools'] } }, ['topic'], true),
  tool('read_code', 'スクリプトを短いコードの形で読む。必要なものだけ scripts で選ぶ。', { sprite: SP, scripts: { type: 'array', items: { type: 'string' }, description: 'IDか定義の名前。省略すると全部（長いスプライトは目次だけ。それでも全部なら ["*"]）' }, offset: { type: 'number', description: '長くて途中で切れたとき、続きの位置' } }, ['sprite'], true),
  tool('search', '作品全体のコードから、文字や正規表現に合う行、または変数を使っている行を探す。場所が分からないときは、全部読むより先にこれ。', { text: S('探す文字'), regex: { type: 'boolean', description: 'text は正規表現' }, variable: S('この変数・リストを使う行を、読み／書きつきで探す（text の代わり）'), sprite: S('省略すると全スプライト') }, [], true),
  tool('edit_code', '今あるスクリプトの一部を書き換える。old は read_code で見えたとおりの文字で、そのスクリプトの中に1か所だけあること。edits は、全部まとめて確かめてから反映する。小さい直しは write_code よりこちら。反映は確認ずみなので、読み直さなくてよい。', { sprite: SP, edits: { type: 'array', items: { type: 'object', properties: { script: S('IDか定義の名前'), old: S('今のコードの一部'), new: S('新しいコード') }, required: ['script', 'old', 'new'] } }, dry_run: { type: 'boolean', description: '反映せずに確かめるだけ' } }, ['sprite', 'edits'], false),
  tool('write_code', 'スクリプトを追加、または丸ごと書き換える（書き方は overview）。間違いがあれば何も反映せず、行番号つきで知らせる。変わったブロックだけを差し替える。', { sprite: SP, code: S('コード。複数のスクリプトを並べて書ける（whenFlag など、define、#ID、separate の行で分かれる）'), dry_run: { type: 'boolean', description: '反映せずに確かめるだけ' } }, ['sprite', 'code'], false),
  tool('delete_scripts', 'スクリプトや定義を丸ごと削除する。', { sprite: SP, scripts: { type: 'array', items: { type: 'string' }, description: 'IDか定義の名前' } }, ['sprite', 'scripts'], false, { destructiveHint: true }),
  tool('create_data', '変数・リスト・構造体を作る。', { variables: { type: 'array', items: { type: 'string' } }, lists: { type: 'array', items: { type: 'string' } }, structs: { type: 'array', items: { type: 'object' }, description: '構造体。{name: "敵", fields: ["x", "y", "持ち物[10]"], array: true} の形。array: true で、たくさん並べる配列。中身は `敵.x` という変数（配列ならリスト）として、普通の書き方で読み書きできる。くわしくは guide の syntax' }, sprite: S('指定すると、このスプライト専用') }, [], false),
  tool('delete_data', '変数・リストを消す。使っているブロックが残っているものは消さずに、場所を知らせる。undo では戻せない。', { unused: { type: 'boolean', description: '使っていないものを全部まとめて消す（sprite を省略すると全スプライト）' }, keep: { type: 'array', items: { type: 'string' }, description: 'unused のとき、残す名前' }, dry_run: { type: 'boolean', description: '消えるものを見るだけ' }, variables: { type: 'array', items: { type: 'string' } }, lists: { type: 'array', items: { type: 'string' } }, sprite: S('このスプライト専用のものを消すとき') }, [], false, { destructiveHint: true }),
  tool('get_data', '変数・リストの今の値を読む。部屋を開いている人がいれば、その画面の値。names を省略すると、名前と個数の一覧。', { names: { type: 'array', items: { type: 'string' } }, sprite: S('スプライト専用のものを優先して探す'), offset: { type: 'number', description: 'リストの何個目から（0から）' }, limit: { type: 'number', description: 'リストを何個まで（初め100、最大2000）' } }, [], true),
  tool('set_data', '変数・リストに値を入れる（テスト用の入力など）。', { name: S('変数かリストの名前'), value: { description: '変数なら文字か数、リストなら配列' }, sprite: S('スプライト専用のもののとき') }, ['name', 'value'], false),
  tool('run', '作品を、部屋を開いている人の画面で実際に動かして結果を返す（時間、エラー、変わった変数、せりふ）。直したら、これで確かめる。expect で合否だけ調べるのが一番短い。', { seconds: { type: 'number', description: '最大の秒数（初め3、最大30）' }, script: S('このIDだけを動かす。省略すると旗'), broadcast: S('旗の代わりに送るメッセージ'), read: { type: 'array', items: { type: 'string' }, description: '終わりに値を読む変数・リスト' }, expect: { type: 'object', description: '終わったときの期待。例 {"score": ">=10", "out[4]": "15", "L": [1, 2]}' }, keys: { type: 'array', items: { type: 'string' }, description: '押し続けるキー（right arrow, space, w）' }, input: { type: 'array', items: { type: 'object' }, description: '時間を決めた操作。例 [{"at": 1, "key": "space"}, {"at": 2, "click": [0, 50]}]。ほかに mouse, drag, answer' }, screenshot: { type: 'boolean', description: '最後の画面の画像。見た目を確かめるときだけ' }, screen_text: { type: 'boolean', description: '画像を見られないAI向けに、画面を文字で返す' }, fast: { type: 'boolean', description: '速さを測るとき。終わらない定義があると画面が固まるので、正しく動くと分かっているときだけ' }, more: { type: 'object', description: 'ほかの指定（guide の topic: "run"）: heat 重い行を調べる, break この行で止めて変数・引数を見る [{"script": "名前", "line": 3, "when": {"i": 5}}], step 止まったあと in/over/out で進む, until 条件で止める, during, steps, pause, resume, repeat, watch 変化の記録, watch_mode, profile 定義ごとの時間, report 全変数, only_changed, sprite, limit, screen_area, keep_running。例 {"until": {"top": 16}, "watch": ["x"]}' } }, [], false),
  tool('gpu_check', '「gpu」コメント付きの繰り返しが、GPUで動く形になっているかを調べて、動かない理由を返す。', { sprite: S('省略すると全スプライト') }, [], true),
  tool('edit_assets', 'スプライト・コスチューム・音・拡張機能の操作。action: add_sprite(name, svg?) / rename_sprite(sprite, name) / delete_sprite(sprite) / set_sprite(sprite, props) / add_costume(sprite, name, svg か url（PNG・JPGなど）, target?)（target は入れ替える絵）/ rename_costume(sprite, target, name) / delete_costume(sprite, target) / add_sound(sprite, name, sound か url（MP3など）, target?)（target は入れ替える音）/ import(url, name)（OBJ・GLB・ZIP・SB3）/ duplicate_sprite(sprite, name) / reorder_sprites(props: {order: [名前]}) / set_monitor(name, props: {x, y, mode, visible})（画面に出す変数）/ save_sb3（保存してリンクを返す）/ room(name?, props: {memo})（部屋の名前・メモ）/ undo（この道具でした変更を1つ戻す）/ rename_sound(sprite, target, name) / delete_sound(sprite, target) / add_extension(name: pen, music, twcobj（OBJの読み込み）などのID か、https://extensions.turbowarp.org/ のURL) / model(name, svg, props?) は、3Dモデル（人・アニメ・動物・建物・物）を作り、props の {"obj": true} で作品のリストに入れる。先に model だけで呼ぶと、書き方が返る / models（部屋にある3Dモデルの一覧）/ get_model(name, props: {format: "glb" か "obj"})（モデルのファイルのリンクと中身のまとめ。glb は骨・動き・材質つき、obj は OBJ・MTL・PNG の ZIP。作品のリスト「名前.obj」も obj で取り出せる）/ delete_model(name)', { action: S('操作の名前'), sprite: SP, name: S('新しい名前'), target: S('今のコスチューム・音の名前'), url: S('https のファイルのURL。絵・音・3D・SB3'), data: S('url の代わりの、短い base64'), svg: S('コスチュームの絵（SVG）。中心は center_x, center_y で変えられる'), sound: { type: 'object', description: 'add_sound の音の指示。書く前に guide の topic: "sound" を読む。例 {"seconds":0.3,"layers":[{"wave":"square","freq":[[0,400],[0.3,900]],"decay":0.2}]}' }, center_x: { type: 'number' }, center_y: { type: 'number' }, props: { type: 'object', description: 'x, y, size, direction, visible, costume, rotationStyle, draggable, volume' } }, ['action'], false, { destructiveHint: true }),
  tool('view_costume', '今あるコスチュームの絵を見る。画像・大きさ・中心・主な色と、SVGの文字を返す。直したSVGは edit_assets の add_costume（target に今の名前）で入れ替える。', { sprite: SP, name: S('コスチュームの名前。省略すると一覧（1つだけのときは、その絵）') }, ['sprite'], true),
  tool('history', 'いつ・だれが・どこを変えたかの一覧。AIの編集には番号が付き、undo の to に使える。', { number: { type: 'number', description: 'この番号のAIの編集で、変わった行を見る' } }, [], true),
  tool('undo', 'AIの編集を元に戻す。省略すると最後の1回分。to に番号（history）を入れると、その編集より前の状態まで、AIの編集をまとめて戻す。人が同じスクリプトを直したあとは、上書きせずに止まって、違う行を見せる。', { to: { type: 'number' } }, [], false),
  tool('bulk_edit', 'いくつものスプライト・スクリプトを、まとめて直す。全部確かめて、1つでも間違いがあれば何も反映しない。items（スプライトごとの編集）、replace（作品全体の文字の置きかえ）、rename（変数・リストの名前を、使っている所も全部変える）のどれか。先に dry_run: true で、変わる行を見られる。', { items: { type: 'array', items: { type: 'object' }, description: '[{"sprite": "敵", "edits": [{"script", "old", "new"}], "code": "追加・書き換えるコード", "delete": ["消す定義の名前かID"]}]。edits と code は edit_code / write_code と同じ書き方' }, replace: { type: 'object', description: '{"text": "探す文字", "with": "新しい文字", "word"?: true なら単語が丸ごと同じときだけ, "regex"?: true, "sprites"?: ["名前"]}。コードの文字（read_code の見え方）を置きかえる' }, rename: { type: 'array', items: { type: 'object' }, description: '[{"from": "hp", "to": "体力", "list"?: true, "sprite"?: "専用の変数のとき"}]' }, dry_run: { type: 'boolean', description: '反映せずに確かめるだけ' } }, [], false),
  tool('project', '作品全体の操作。action: settings（作品の設定を見る。props を付けると変える）/ backup（name を付けて、今の作品を丸ごと残す）/ backups（一覧。AIが書き換える前の自動の分もある）/ diff（from のバックアップと、今（か to）の違い。from を省略すると最新のバックアップ）/ restore（number に戻す。sprite や scripts を付けると、そのコードだけ戻し、付けないと絵・音も全部戻す。全部戻すときは、先に今の状態も自動で残す）/ delete_backup（number）。大きな変更の前に backup、終わったら diff で確かめる。', { action: { type: 'string', enum: ['settings', 'backup', 'backups', 'diff', 'restore', 'delete_backup'] }, props: { type: 'object', description: 'settings で変えるもの。framerate, turbo, interpolation（なめらか表示）, maxClones（無制限は "infinity"）, miscLimits（Scratchと同じ制限）, fencing（画面の外に出さない）, highQualityPen' }, name: S('backup の名前'), number: { type: 'number', description: 'バックアップの番号' }, from: { type: 'number' }, to: { type: 'number' }, sprite: S('diff / restore を、このスプライトだけにする'), scripts: { type: 'array', items: { type: 'string' }, description: 'restore で、この定義・IDだけを戻す' }, dry_run: { type: 'boolean', description: 'restore で、変わる所を見るだけ' } }, ['action'], false, { destructiveHint: true }),
  tool('todo', '部屋のToDoリスト（部屋の人と共有）。残りは overview にも出る。頼まれた作業がToDoにあるときは、始めるときに start、run などで確かめてから done にする。見つけた別の問題は、勝手に直さず add で残す。action を省略すると一覧。', { action: { type: 'string', enum: ['list', 'add', 'start', 'done', 'reopen'] }, ids: { type: 'array', items: { type: 'number' }, description: 'start / done / reopen する番号' }, items: { type: 'array', items: { type: 'string' }, description: 'add する内容。1つに1文で短く' }, who: S('add のときの担当の人（省略できる。AI も可）') }, [], false),
  tool('list_extension_blocks', '拡張機能で使えるブロックと、欄・メニューの選択肢を調べる。', { extension: S('拡張機能のID。省略すると一覧') }, [], true),
];

// 合言葉入りのURLで接続しているときは、room_key を求めない
// 2つの作品の違い。スクリプトはID、なければ定義の名前で対応させる
function codeDiff(cA, cB) {
  const A = scripts(cA), B = scripts(cB), ids = new Map(B.map(s => [s.id, s])), used = new Set(), r = [], def = (s) => s.chain[0].op === 'procedures_definition' ? s.chain[0].proc : null, late = [];
  const add = (x, y) => { const p = x && print(x.chain), q = y && print(y.chain); if (p !== q) r.push({ x, y, before: p ?? null, after: q ?? null }); };
  for (const s of A) { const t = ids.get(s.id); if (t) { used.add(t); add(s, t); } else late.push(s); }
  for (const s of late) { const t = B.find(y => !used.has(y) && (def(s) != null ? def(y) === def(s) : print(y.chain) === print(s.chain))); if (t) used.add(t); add(s, t); }
  for (const t of B) if (!used.has(t)) add(null, t); return r;
}
function projectDiff(A, B, ext, only) {
  const o = [], nm = (t) => t.isStage ? 'Stage' : t.name, get = (J, n) => J.targets.find(t => nm(t) === n), names = [...new Set([...A.targets, ...B.targets].map(nm))].filter(n => !only || n === only); let n = 0;
  for (const k of names) {
    const a = get(A, k), b = get(B, k), l = []; if (!a || !b) { n++; o.push(`## ${k}: ${a ? 'なくなりました' : '増えました（スクリプト' + scripts(context(B, b, ext)).length + '個）'}`); continue; }
    for (const d of codeDiff(context(A, a, ext), context(B, b, ext))) { const s = d.y || d.x; l.push(`${d.before == null ? '追加' : d.after == null ? '削除' : '変更'} ${title(s)}${title(s).startsWith('define') ? '' : ' #' + s.id.slice(0, 8)}（${diffStat(d.before, d.after)}）${d.before != null && d.after != null ? '\n' + diffText(d.before, d.after, only ? 200 : 25).replace(/^/gm, '    ') : ''}`); }
    for (const [f, w] of [['variables', '変数'], ['lists', 'リスト']]) { const x = Object.entries(a[f] || {}), y = b[f] || {}, z = a[f] || {}; for (const [i, v] of x) if (!y[i]) l.push(`${w}「${v[0]}」がなくなりました`); else if (y[i][0] !== v[0]) l.push(`${w}の名前: ${v[0]} → ${y[i][0]}`); const p = Object.entries(y).filter(([i]) => !z[i]).map(([, v]) => v[0]); if (p.length) l.push(`${w}が増えました: ${p.slice(0, 40).join(', ')}${p.length > 40 ? ` ほか${p.length - 40}個` : ''}`); }
    for (const [f, w] of [['costumes', '絵'], ['sounds', '音']]) { const m = (t) => new Map((t[f] || []).map(c => [c.name, c.assetId])), x = m(a), y = m(b); for (const [i, v] of x) if (!y.has(i)) l.push(`${w}「${i}」がなくなりました`); else if (y.get(i) !== v) l.push(`${w}「${i}」の中身が変わりました`); for (const i of y.keys()) if (!x.has(i)) l.push(`${w}「${i}」が増えました`); if (l.length < 1 && [...x.keys()].join('\n') !== [...y.keys()].join('\n')) l.push(`${w}の並び順が変わりました`); }
    const pr = ['x', 'y', 'size', 'direction', 'visible', 'rotationStyle', 'draggable', 'volume', 'currentCostume'].filter(f => a[f] !== b[f] && (a[f] != null || b[f] != null)).map(f => `${f} ${a[f]} → ${b[f]}`); if (pr.length) l.push('位置・大きさなど: ' + pr.join('、'));
    if (a.isStage) { const c = (t) => { const x = Object.values(t.comments || {}).find(q => /_twconfig_/.test(q.text)); return x ? (/^\{.*\}/m.exec(x.text) || [''])[0] : 'なし'; }; if (c(a) !== c(b)) l.push(`作品の設定: ${c(a)} → ${c(b)}`); }
    if (l.length) { n += l.length; o.push(`## ${k}\n` + l.map(x => '- ' + x).join('\n')); }
  }
  if (!only) { const e = (J) => J.extensions || [], p = e(B).filter(x => !e(A).includes(x)), m = e(A).filter(x => !e(B).includes(x)); if (p.length) { n++; o.push('拡張機能が増えました: ' + p.join(', ')); } if (m.length) { n++; o.push('拡張機能がなくなりました: ' + m.join(', ')); } }
  return { n, text: o.join('\n\n') };
}
// 長い処理で止まらないように、時間を限って置きかえる。→ [[置きかえた文字, 個数], ...]
function replacer(p) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), W = '[\\p{L}\\p{N}_]'; let src = p.regex ? String(p.text) : esc(String(p.text)); if (p.word) src = `(?<!${W})(?:${src})(?!${W})`; try { new RegExp(src, 'gu'); } catch (e) { throw new CodeError('正規表現が正しくありません: ' + e.message); }
  return (L) => { try { return JSON.parse(vm.runInNewContext('JSON.stringify(JSON.parse(l).map(x => { let n = 0; for (const q of x.matchAll(new RegExp(r, "gu"))) n++; return n ? [x.replace(new RegExp(r, "gu"), g ? w : () => w), n] : [x, 0]; }))', { l: JSON.stringify(L), r: src, w: String(p.with ?? ''), g: !!p.regex }, { timeout: 1500 })); } catch { throw new CodeError('その置きかえは重すぎます。もっと単純にしてください'); } };
}
const obj1 = (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length ? v : undefined;
export function toolList(hasKey) { return hasKey ? AI_TOOLS.map(t => { const { room_key, ...properties } = t.inputSchema.properties; return { ...t, inputSchema: { ...t.inputSchema, properties, required: t.inputSchema.required.filter(k => k !== 'room_key') } }; }) : AI_TOOLS; }
const when = (t) => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
// 正規表現は、重いものでサーバーが止まらないように、時間を限って調べる
function matcher(src) {
  try { new RegExp(src, 'iu'); } catch (e) { throw new CodeError('正規表現が正しくありません: ' + e.message); }
  return (L) => { try { return vm.runInNewContext('JSON.stringify(JSON.parse(l).map(x => new RegExp(r, "iu").test(x)))', { l: JSON.stringify(L), r: src }, { timeout: 500 }); } catch { throw new CodeError('その正規表現は重すぎます。もっと単純にしてください'); } };
}
const dataItem = (x) => x.missing ? `${x.name}: ありません` : x.list ? `${x.name}（リスト ${x.len}個${x.from || x.list.length < x.len ? `、${x.from + 1}〜${x.from + x.list.length}個目` : ''}）: ${JSON.stringify(x.list)}` : `${x.name} = ${JSON.stringify(x.value)}`;

function findSprite(json, name) {
  const t = json.targets.find(x => !x.isStage && x.name === name) || (/^(stage|ステージ)$/i.test(String(name)) ? json.targets.find(x => x.isStage) : null);
  if (!t) throw new CodeError('スプライトがありません: ' + name + '（あるもの: ' + json.targets.map(x => x.isStage ? 'Stage' : x.name).join(', ') + '）');
  return t;
}
// IDは長くて使用量を使うので、AIには見分けがつく長さの先頭だけを見せる。名前だけで決まる定義には、IDを付けない
const sid = (s, all) => { let n = 7; while (n < s.id.length && all.some(x => x !== s && x.id.startsWith(s.id.slice(0, n)))) n++; return s.id.slice(0, n); };
const full = (all, k) => { if (all.some(x => x.id === k) || k.length < 4) return k; const l = all.filter(x => x.id.startsWith(k)); if (l.length > 1) throw new CodeError(`#${k} で始まるスクリプトが${l.length}個あります。もっと長く書いてください: ${l.map(x => '#' + x.id).join(', ')}`); return l.length ? l[0].id : k; };
const isDef = (s) => s.chain[0].op === 'procedures_definition' && s.chain[0].proc != null;
const tagId = (s, all) => isDef(s) && !all.some(x => x !== s && isDef(x) && simpleProc(x.chain[0].proc) === simpleProc(s.chain[0].proc)) ? '' : ' #' + sid(s, all);
function pick(cx, all, key) {
  const k = String(key).replace(/^#/, '').trim();
  const s = all.find(x => x.id === k) || all.find(x => x.chain[0].proc != null && (x.chain[0].proc === k || simpleProc(x.chain[0].proc) === k)) || all.find(x => x.id === full(all, k));
  if (!s) throw new CodeError(`スクリプト「${key}」がありません。overview で確かめてください`);
  return s;
}
const title = (s) => head(s.chain[0]);
const page = (s, off) => {
  const from = Math.max(0, Math.floor(Number(off)) || 0); let end = Math.min(s.length, from + 60000);
  if (end < s.length) { const nl = s.lastIndexOf('\n', end); if (nl > from) end = nl + 1; }
  return s.slice(from, end) + (end < s.length ? `\n…（全${s.length}文字の${end}文字目まで。続きは offset: ${end}）` : '');
};
const keyOf = (t) => t.isStage ? { s: 1, n: '' } : { s: 0, n: t.name };

// host: { load() -> {json, note}, push(t, events), ext() , undoList, saveUndo() }
const todoAct = (a) => String(a && a.action || 'list');
export const kindOf = (name, a) => name === 'run' || name === 'gpu_check' ? 'run' : a && a.dry_run || name === 'todo' && todoAct(a) === 'list' || name === 'edit_assets' && /^(models|get_model|save_sb3|list_extensions)$/.test(a && a.action) || name === 'project' && (a.action !== 'restore' && a.action !== 'settings' || a.action === 'settings' && !(a.props && Object.keys(a.props).length)) || /^(overview|guide|read_code|search|get_data|view_costume|history|list_extension_blocks)$/.test(name) ? 'read' : 'edit';
export const undoDiff = (u) => (u.xs || []).slice(0, 40).map(x => ({ root: x.root, kind: x.after == null ? '削除' : x.before == null ? '追加' : '変更', name: String(x.after || x.before || '').split('\n')[0].replace(/ \{.*$/, '').slice(0, 60), text: (x.before == null || x.after == null ? String(x.after ?? x.before ?? '').split('\n').slice(0, 200).map(l => (x.before == null ? '+ ' : '- ') + l).join('\n') : diffText(x.before, x.after, 200)).slice(0, 20000) }));
const VERSION = 'v7.25';
// 部屋の人のバーに出す言葉
const ASSET_JA = { add_sprite: 'スプライトを追加', rename_sprite: 'スプライトの名前を変更', delete_sprite: 'スプライトを削除', set_sprite: 'スプライトの位置や大きさを変更', add_costume: 'コスチュームを追加', rename_costume: 'コスチュームの名前を変更', delete_costume: 'コスチュームを削除', add_sound: '音を作成', rename_sound: '音の名前を変更', delete_sound: '音を削除', add_extension: '拡張機能を追加', import: 'ファイルを読み込み', duplicate_sprite: 'スプライトを複製', reorder_sprites: 'スプライトの並び順を変更', set_monitor: '画面の変数の位置を変更', save_sb3: 'SB3に保存', undo: '素材の変更を取り消し', model: '3Dモデルを作成', get_model: '3Dモデルを受け取り', delete_model: '3Dモデルを削除' };
const DOING = { guide: '書き方を確かめています', view_costume: 'コスチュームを見ています', overview: '作品を見ています', read_code: 'コードを読んでいます', search: 'コードを探しています', edit_code: 'コードを直しています', write_code: 'コードを書いています', delete_scripts: 'スクリプトを消しています', create_data: '変数を作っています', delete_data: '変数を消しています', get_data: '値を読んでいます', set_data: '値を入れています', run: '作品を動かしています', gpu_check: 'GPUを確認しています', edit_assets: '素材を変えています', history: '履歴を見ています', undo: '編集を戻しています', bulk_edit: 'まとめて直しています', project: '作品全体を見ています', todo: 'ToDoを見ています', list_extension_blocks: '拡張機能を調べています' };
// AI側に古い道具の一覧しか見えていなくても、新しい道具を使えるようにする: code や scripts に「!道具の名前 {引数}」と書く。
// 消す・壊すおそれのある道具は、同じ注意が付いている delete_scripts からだけ呼べる
function viaOld(name, a) {
  const src = name === 'write_code' ? a.code : name === 'delete_scripts' && Array.isArray(a.scripts) && String(a.scripts[0]).trim()[0] === '!' ? a.scripts.join('\n') : null; if (!/^\s*![a-z_]/.test(src || '')) return null;
  return String(src).trim().split(/\n(?=\s*![a-z_]+)/).map(x => {
    const m = /^\s*!([a-z_]+)\s*([\s\S]*)$/.exec(x), t = AI_TOOLS.find(y => y.name === m[1]); if (!t) throw new CodeError('その道具はありません: ' + m[1] + '（あるもの: ' + AI_TOOLS.map(y => y.name).join(', ') + '）');
    let args = {}; if (m[2].trim()) try { args = JSON.parse(m[2]); } catch { throw new CodeError(`!${t.name} の引数は JSON で書いてください。例: !run {"seconds": 3}`); }
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new CodeError('引数は {...} の形で書いてください');
    if (t.annotations.destructiveHint && args.dry_run !== true && name !== 'delete_scripts') throw new CodeError(`${t.name} は、消す操作を含むので、delete_scripts の scripts に ["!${t.name} {...}"] と書いて呼んでください（dry_run: true なら、ここでも呼べます）。どれも実行していません`);
    return [t.name, args];
  });
}
const toolHelp = () => `サーバー: BoostFrog ${VERSION}、道具は${AI_TOOLS.length}個: ${AI_TOOLS.map(t => t.name).join(', ')}
見えない道具があるとき（一覧が古い）は、write_code の code に「!道具の名前 {引数のJSON}」だけを書くと呼べる（sprite は Stage でよい。例: !run {"seconds": 3, "read": ["x"]}）。何行か並べると、上から順に実行する。${AI_TOOLS.filter(t => t.annotations.destructiveHint && t.name !== 'delete_scripts').map(t => t.name).join(' / ')} は、delete_scripts の scripts に ["!edit_assets {...}"] のように書く。引数は !guide {"topic": "tools"} で見られる`;
const toolArgs = () => `引数（? は省略できる）:
${AI_TOOLS.filter(t => /^(guide|run|get_data|set_data|delete_data|view_costume|gpu_check|history|undo|edit_assets|search|todo|project|bulk_edit)$/.test(t.name)).map(t => `  ${t.name}(${Object.entries(t.inputSchema.properties).filter(([k]) => k !== 'room_key').map(([k, v]) => k + (t.inputSchema.required.includes(k) ? '' : '?') + ': ' + (v.type || '値')).join(', ')})${/^(edit_assets|project|bulk_edit)$/.test(t.name) ? ' …' + t.description : ''}`).join('\n')}`;

const todoText = (l) => { l = l.filter(x => x.st !== 2); return l.slice(0, 40).map(x => `${x.id}: ${x.t}${x.st === 1 ? `（${x.sby || '？'}が作業中）` : ''}${x.who ? `（担当 ${x.who}）` : ''}`).join('\n') + (l.length > 40 ? `\nほか${l.length - 40}個` : ''); };
// 拡張機能の「◯が届いたとき」のようなブロック（twcp2p_whenMessage など）は、新しいスクリプトの始まり。前のスクリプトの下に、つなげない
const splitHats = (it) => { const r = [{ ...it, chain: [] }]; it.chain.forEach((b, i) => { if (i && /^[A-Za-z0-9]+_when[A-Z]/.test(b.k === 'call' && b.n || b.op || '')) r.push({ chain: [], ln: b.ln }); r[r.length - 1].chain.push(b); }); return r; };
// ブロック・モニター・「◯の△」で使われている変数・リストのID
function usedIds(json) {
  const u = new Set(), names = new Set();
  for (const t of json.targets) for (const b of Object.values(t.blocks || {})) { if (Array.isArray(b)) { u.add(b[2]); continue; } for (const f of ['VARIABLE', 'LIST', 'VAR']) if (b.fields && b.fields[f]) u.add(b.fields[f][1]); if (b.opcode === 'sensing_of' && b.fields && b.fields.PROPERTY) names.add(b.fields.PROPERTY[0]); for (const v of Object.values(b.inputs || {})) for (const x of v) if (Array.isArray(x) && x[0] >= 12) u.add(x[2]); }
  for (const t of json.targets) for (const [id, v] of Object.entries(t.variables || {})) if (names.has(v[0])) u.add(id);
  for (const m of json.monitors || []) if (m.visible) u.add(m.id);
  // 構造体: 1つでも使っていれば、全部の項目を使っていることにする。型の覚え書きは消さない
  const sids = new Set(); for (const id of u) { const m = RID.exec(id || ''); if (m) sids.add(m[1]); } for (const t of json.targets) for (const b of Object.values(t.blocks || {})) for (const k of ['ST', 'TO']) if (b.fields && b.fields[k] && /^data_(rec|structl)/.test(b.opcode)) sids.add(String(b.fields[k][0]).split(':')[0]);
  for (const t of json.targets) for (const k of ['variables', 'lists']) for (const id of Object.keys(t[k] || {})) { const m = RID.exec(id); if (/^twrt_/.test(id) || (m && sids.has(m[1]))) u.add(id); }
  return u;
}
// バーに出す短い文。名前は2つまで
const short = (l) => { const u = [...new Set(l.map(x => String(x).trim().replace(/\s+/g, ' ').slice(0, 28)).filter(Boolean))]; return u.length > 2 ? `${u[0]} など${u.length}か所` : u.join(' と '); };
const headName = (x) => { const h = x.chain[0]; return h.op === 'event_whenflagclicked' ? '旗のスクリプト' : h.proc != null && h.op === 'procedures_definition' ? simpleProc(h.proc) : title(x); };
function doing(name, a) {   // 引数だけから分かる、いましていること。[文, 対象の名前が入っているか]
  if (name === 'write_code') { const c = String(a.code || ''), n = [...c.matchAll(/^\s*define\s+(?:slow\s+)?(?:"([^"]+)"|([^\s("]+))/gm)].map(m => m[1] || m[2]); if (/^\s*whenFlag\b/m.test(c)) n.push('旗のスクリプト'); if (n.length) return [`${short(n)} を${a.dry_run ? '確認しています' : '書いています'}`, 1]; }
  if (name === 'search' && (a.variable || a.text)) return [`「${String(a.variable || a.text).slice(0, 24)}」を探しています`, 1];
  if (name === 'create_data') { const n = [...(Array.isArray(a.variables) ? a.variables : []), ...(Array.isArray(a.lists) ? a.lists : [])]; if (n.length) return [n.length > 2 ? `変数を${n.length}個作っています` : `${short(n)} を作っています`, 1]; }
  if (name === 'get_data' && Array.isArray(a.names) && a.names.length) return [`${short(a.names)} の値を読んでいます`, 1];
  if (name === 'set_data' && a.name) return [`${short([a.name])} に値を入れています`, 1];
  if (name === 'project') return [{ settings: a.props ? '作品の設定を変えています' : '作品の設定を見ています', backup: 'バックアップを作っています', restore: a.dry_run ? 'バックアップとくらべています' : 'バックアップに戻しています', diff: '前との違いを調べています' }[a.action] || 'バックアップを見ています', 0];
  if (name === 'todo' && todoAct(a) !== 'list') return [{ add: 'ToDoを追加しています', start: 'ToDoを始めています', done: 'ToDoを完了にしています', reopen: 'ToDoを戻しています' }[todoAct(a)] || 'ToDoを変えています', 0];
  if (name === 'edit_assets' && /^(models|get_model)$/.test(a.action)) return ['3Dモデルを調べています', 0];
  if (name === 'edit_assets' && a.action === 'add_sound') return ['音「' + String(a.name || a.target || '').slice(0, 20) + '」を作っています', 0];
  return [a.dry_run ? 'コードを確認しています' : DOING[name], 0];
}
export async function runTool(host, name, a) {
  const via = viaOld(name, a);
  if (via) {
    const out = []; let image;
    for (const [n, x] of via) {
      const h = `【${n} ${JSON.stringify(x).slice(0, 300)}】`;
      try { const r = await runTool(host, n, x); out.push(h + '\n' + (typeof r === 'string' ? r : r.text)); if (r.image) image = r.image; }
      catch (e) { out.push(h + '\nエラー: ' + e.message); throw new CodeError(out.join('\n\n')); }   // 途中で失敗したら、残りは実行しない
    }
    return { text: out.join('\n\n'), image };
  }
  const sp = a.sprite ? String(a.sprite).slice(0, 40) : '', act = (what, x) => { if (host.act) host.act(what, sp, x); }, fin = (t, ok = 1, x) => { if (host.fin) host.fin(t, ok, x); };
  if (Object.hasOwn(DOING, name)) { const [t, nm] = doing(name, a); act(t, nm ? { nm: 1 } : {}); }
  if (name === 'todo') {
    if (!host.todo) throw new CodeError('サーバーの collab.mjs が古いので、ToDoは使えません');
    const k = todoAct(a), done = [];
    if (k === 'add') {
      const l = (Array.isArray(a.items) ? a.items : [a.items]).map(x => String(x == null ? '' : x).trim()).filter(Boolean).slice(0, 30); if (!l.length) throw new CodeError('items に、追加する内容を入れてください');
      for (const t of l) done.push(host.todo({ act: 'add', t, who: a.who }).id);
    } else if (k !== 'list') {
      const st = { start: 1, done: 2, reopen: 0 }[k]; if (st == null) throw new CodeError('action は list / add / start / done / reopen です');
      const ids = [...new Set((Array.isArray(a.ids) ? a.ids : [a.ids]).map(Number).filter(Boolean))]; if (!ids.length) throw new CodeError('ids に、ToDoの番号を入れてください');
      const no = ids.filter(id => !host.todos().some(x => x.id === id)); if (no.length) throw new CodeError(`ToDo ${no.join(', ')} はありません（消されたかもしれません）。どれも変えていません\n${todoText(host.todos())}`);
      for (const id of ids) { host.todo({ act: 'set', id, st }); done.push(id); }
    }
    if (k !== 'list') fin(`ToDoを${done.length}個、${{ add: '追加しました', start: '始めました', done: '完了にしました', reopen: '戻しました' }[k]}`);
    return (k === 'list' ? '' : `${done.join(', ')} を${{ add: '追加', start: '作業中に', done: '完了に', reopen: 'まだの状態に' }[k]}しました\n`) + (todoText(host.todos()) || 'ToDoはありません') + (k === 'list' ? '\n' + host.todos().filter(x => x.st === 2).slice(-10).map(x => `済 ${x.id}: ${x.t}`).join('\n') : '');
  }
  if (name === 'list_extension_blocks') {
    const ext = host.ext(), list = Object.values(ext);
    if (!a.extension) {
      if (list.length) return list.map(e => `${e.id}（${e.name}）: ${e.blocks.length}ブロック`).join('\n');
      return '拡張機能の情報がまだありません。部屋に編集できる人が入ると届きます。作品で使われている拡張ブロックは、read_code の書き方をまねれば使えます。';
    }
    const e = ext[a.extension] || list.find(x => x.name === a.extension); if (!e) throw new CodeError('その拡張機能はありません。あるもの: ' + (list.map(x => x.id).join(', ') || 'なし'));
    const used = new Set(e.blocks.flatMap(b => b.args.map(x => x.menu).filter(Boolean)));
    return page([`${e.name}（${e.id}）`, ...e.blocks.map(b => `${b.op}(${b.args.map(x => `${x.n}: ${x.menu ? 'メニュー<' + x.menu + '>' : x.t}${x.d != null && x.d !== '' ? ' = ' + str(String(x.d)) : ''}`).join(', ')})${b.sub ? ' { }' : ''} …${b.bt}「${b.text}」${b.dyn ? '（AIからは作れません）' : ''}`), ...Object.entries(e.menus).filter(([k]) => used.has(k)).map(([k, v]) => `メニュー ${k}: ${v.items ? v.items.map(x => JSON.stringify(x)).join(', ') : '（実行時に決まる）'}`)].join('\n'));
  }
  // 画面から返ったブロックIDを、「どのスプライトの、どのスクリプトの、何行目」に直す
  const locate = async () => {
    const m = new Map(); try { const { json } = await host.load(); for (const t of json.targets) for (const s of scripts(context(json, t, host.ext()))) { const x = new Map(), L = lines(viewOf(s.chain), 0, [], null, x), w = `[${t.isStage ? 'Stage' : t.name}] ${title(s)} #${s.id}`; for (const [id, n] of x) m.set(id, `${w} の ${n}行目「${(L[n - 1] || '').trim().slice(0, 120)}」`); m.set(s.id, w); } } catch {}
    return (id) => m.get(id) || '#' + id;
  };
  const gpuText = (r, at) => `${r.gpu ? 'この部屋の人の画面では、GPUが使えます。' : `この部屋の人の画面では、GPUが使えません（${r.no || '理由は不明'}）。普通の処理で動きます。下は、GPUで動く形かどうかだけの判定です。`}\n` + (r.items.length ? r.items.map(x => `${x.ok ? '○ GPUで動く形です' : '× GPUで動きません。理由: ' + x.why + gpuFix(x.why)}\n    ${at(x.id)}${x.last ? '\n    前回の実行: ' + x.last : ''}`).join('\n') : '「gpu」コメントの付いた繰り返しはありません。');
  const cond = (c) => typeof c === 'string' && /^(>=|<=|!=|==|>|<)|\.\./.test(c) ? c : '= ' + JSON.stringify(c);
  if (name === 'run') {
    if (a.more && typeof a.more === 'object' && !Array.isArray(a.more)) { const { more, ...rest } = a; a = { ...more, ...rest }; }
    if (a.script) { try { const { json } = await host.load(), k = String(a.script).replace(/^#/, ''), l = json.targets.flatMap(t => scripts(context(json, t, host.ext()))), hit = l.some(x => x.id === k) ? [] : l.filter(x => k.length >= 4 && x.id.startsWith(k)); if (hit.length === 1) a = { ...a, script: hit[0].id }; } catch {} }
    const sec = Math.max(0.1, Math.min(30, Number(a.seconds) || 3));
    // 止める所: スクリプトと行 → ブロック。行は read_code で見える番号
    let brk; const bl = a.break == null ? [] : Array.isArray(a.break) ? a.break : [a.break];
    if (Array.isArray(a.break) && !bl.length && a.resume) brk = [];
    if (bl.length) {
      const { json } = await host.load(); brk = bl.slice(0, 20).map((x, i) => {
        const bad = (m) => { throw new CodeError(`break の${i + 1}個目: ${m}`); }; if (!x || typeof x !== 'object' || !x.script) bad('{"script": "定義の名前かID", "line": 行} の形で書いてください');
        let hit = null, e0 = null; for (const t of x.sprite ? [findSprite(json, x.sprite)] : json.targets) { const cx = context(json, t, host.ext()); try { hit = { t, s: pick(cx, scripts(cx), x.script) }; break; } catch (e) { e0 = e; } } if (!hit) throw e0;
        const v = viewOf(hit.s.chain), L = lines(v), stm = new Map(); let n = 0; const go = (c) => { for (const s of c) { n++; stm.set(n, s.id); if (!s.sub) continue; go(s.sub[0]); for (const q of s.sub.slice(1)) { n++; go(q); } n++; } }; go(v);
        let at = Number(x.line); if (x.line == null) { if (x.text == null) at = 2; else { const f = L.map((q, k) => [q, k + 1]).filter(([q, k]) => q.includes(String(x.text)) && stm.has(k)); if (f.length !== 1) bad(`text「${x.text}」の行が${f.length ? f.length + '個あります。line で選んでください（' + f.slice(0, 8).map(q => q[1]).join('、') + '行目）' : 'ありません'}`); at = f[0][1]; } }
        if (hit.s.chain[0].op === 'procedures_definition' && at === 1) at = 2; if (!stm.get(at)) bad(`${at}行目には、止まれるブロックがありません（全部で${L.length}行。「}」だけの行では止まれません）`);
        return { s: hit.t.isStage ? '' : hit.t.name, b: stm.get(at), when: obj1(x.when), times: x.times };
      });
    }
    const stp = a.step === true ? 'in' : a.step; if (stp != null && !/^(in|over|out)$/.test(stp)) throw new CodeError('step は in（1つ進む）/ over（定義を飛ばす）/ out（定義を出る）のどれかです'); if (stp) a.resume = true;
    if (a.broadcast || a.script) a.script = a.script && String(a.script).replace(/^#/, '');
    const obj = (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length ? v : null;
    act(DOING.run, { sec: Math.round(sec * 10) / 10 });
    const r = await host.ask('run', { seconds: sec, script: a.script, broadcast: a.broadcast, read: Array.isArray(a.read) ? a.read.map(String) : [], sprite: a.sprite, limit: a.limit, keys: Array.isArray(a.keys) ? a.keys : [], input: Array.isArray(a.input) ? a.input.slice(0, 60) : undefined, screenshot: !!a.screenshot, screen_text: !!a.screen_text, screen_area: Array.isArray(a.screen_area) ? a.screen_area.map(Number) : undefined, watch: Array.isArray(a.watch) ? a.watch.map(String) : [], expect: obj(a.expect), during: obj(a.during), until: obj(a.until), steps: a.steps, pause: !!a.pause, resume: !!a.resume, repeat: a.repeat, watch_mode: a.watch_mode, only_changed: !!a.only_changed, profile: !!a.profile, report: !!a.report, fast: !!a.fast, keep_running: !!a.keep_running, heat: !!a.heat || undefined, breaks: brk, step: stp }, sec * 1000 + 40000);
    if (r.heat == null && a.heat || (brk || stp) && !r.dbg) throw new CodeError('部屋を開いている人のページが古いので、使えません。ページを再読み込みしてもらってください');
    const o = [r.stop === 'break' ? `${stp ? '進めて、' : ''}止まりました（${r.ms}ms）。下の行を動かす直前です` : r.stop === 'end' ? '進めていたスクリプトは、最後まで動いて終わりました（ほかのスクリプトは一時停止しています）' : brk && brk.length && r.done ? `止まらずに最後まで動きました。break の所を${bl.some(x => x.when || x.times) ? '、条件どおりには' : ''}一度も通っていません（${r.ms}ms）` : r.stop === 'until' ? `until の条件が成り立ったので、その瞬間（${r.ms}ms）で止めました。値は、その瞬間のものです` : r.stop === 'steps' && !r.done ? `画面を${r.frames}回更新したので止めました（${r.ms}ms）` : r.done ? `最後まで動いて終わりました（${r.ms}ms${r.rep > 1 ? `。${r.runs}回くり返しました` : ''}）` : r.rep > 1 && r.runs > 1 ? `${sec}秒の間に、${r.runs}回くり返しました（指定は${r.rep}回。増やすなら seconds を長くする）` : `${sec}秒たったので${a.keep_running ? '結果を読みました（動いたままです）' : '止めました'}。まだ動いていたスクリプト: ${r.threads}個`];
    if (a.steps && r.done) o.push(`画面を${a.steps}回更新する前に、最後まで終わったので、止めていません。途中で止めるには until を使ってください`); else if (a.pause && r.done) o.push('止まる前に最後まで終わったので、resume で続ける分はありません');
    const at0 = r.at || r.heat ? await locate() : null, row0 = (s) => s.replace(/^\[.*?\] .*? の (\d+行目「)/, '$1');
    if (r.at) o.push('止まった所: ' + at0(r.at.b) + (r.at.clone ? `（クローン。x ${Math.round(r.at.x)}、y ${Math.round(r.at.y)}）` : ''), ...(r.at.st.length ? ['呼び出しの順（内側から）:', ...r.at.st.map(q => `  ${simpleProc(q.p) || q.p}(${q.a.map(([n, v]) => `${n}: ${JSON.stringify(v)}`).join(', ')})${q.b ? ' ← ' + at0(q.b) : ''}`)] : []));
    if (r.heat) {
      const g = new Map(); for (const [, b, ms, n] of r.heat.list) { const k = at0(b), e = g.get(k) || { ms: 0, n: 0 }; e.ms += ms; e.n = Math.max(e.n, n); g.set(k, e); }
      const T = r.heat.total || 1, F0 = Math.max(1, r.heat.frames), l = [...g].sort((x, y) => y[1].ms - x[1].ms), sc = new Map(); for (const [k, e] of l) { const s = k.replace(/ の \d+行目「.*$/, ''); sc.set(s, (sc.get(s) || 0) + e.ms); }
      o.push(`重い所（1コマの計算 約${(T / F0).toFixed(2)}ms のうち。割合は目安。描く時間とGPUの時間は入っていない）`, 'スクリプトごと:', ...[...sc].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k, ms]) => `  ${(ms / T * 100).toFixed(1)}% ${k}`), '行ごと:', ...l.filter(x => x[1].ms / T >= .0005).slice(0, Math.max(5, Math.min(60, Number(a.limit) || 15))).map(([k, e]) => `  ${(e.ms / T * 100).toFixed(1)}%（${(e.ms / F0).toFixed(3)}ms/コマ、${Math.round(e.n / F0 * 10) / 10}回/コマ） ${k}`), ...(T < 20 ? ['  計算が短いので、割合はあまり当てになりません。seconds を長くするか、repeat を付けてください'] : []));
    }
    if (brk && brk.length && r.stop === 'time') o.push('break の所を、まだ通っていません（条件がある時は、条件どおりには）');
    if (r.paused) o.push('一時停止しています。' + (r.dbg && r.at ? 'step: "in"（1つ進む）/ "over"（定義を飛ばす）/ "out"（定義を出る）で少しずつ、' : '') + 'resume: true で続きを動かせます' + (r.dbg ? '（break を付け直すと、止める所を変えられる。[] で全部やめる）' : ''));
    const sp = r.speed && host.speed ? host.speed(r.speed, [a.script || a.broadcast || 'flag', !!a.fast, Array.isArray(a.keys) ? a.keys : [], Array.isArray(a.input) ? a.input : []]) : null;
    if (sp) o.push(sp.text + (a.fast ? '' : '（安全のための制限つき。本当の速さは fast: true で測る）')); else if (r.frames && r.ms > 500) o.push(`画面の更新: 1秒に約${Math.round(r.frames / r.ms * 1000)}回${a.fast ? '' : '（安全のための制限つき。本当の速さは fast: true で測る）'}`);
    const at = r.errors.length || r.gpu ? await locate() : null;
    if (r.expect) {
      const eq = (x, y) => String(x) === String(y) || (String(x).trim() !== '' && String(y).trim() !== '' && Number.isFinite(Number(x)) && Number.isFinite(Number(y)) && Math.abs(Number(x) - Number(y)) <= 1e-9 * Math.max(1, Math.abs(Number(x)), Math.abs(Number(y)))), j = (v) => JSON.stringify(v) === undefined ? '' : JSON.stringify(v).slice(0, 300);
      const res = r.expect.map(([k, got, missing, ok]) => {
        const want = a.expect[k]; if (missing) return `× ${k}: その変数・リストがありません`;
        if (Array.isArray(want)) { if (!Array.isArray(got)) return `× ${k}: リストではありません（今 ${j(got)}）`; const n = Math.max(want.length, got.length), bad = []; for (let i = 0; i < n; i++) if (i >= want.length || i >= got.length || !eq(want[i], got[i])) bad.push(i); return bad.length ? `× ${k}: ${bad.length}か所違います（個数 期待${want.length}・今${got.length}）。${bad.slice(0, 8).map(i => `[${i + 1}] 期待 ${i < want.length ? j(want[i]) : 'なし'}・今 ${i < got.length ? j(got[i]) : 'なし'}`).join('、')}` : `○ ${k}`; }
        return !Array.isArray(got) && ok ? `○ ${k} = ${j(got)}${typeof want === 'string' && /^(>|<|!=)|\.\./.test(want) ? `（${want}）` : ''}` : `× ${k}: 期待 ${j(want)}・今 ${j(got)}`;
      }), ng = res.filter(x => x[0] === '×').length;
      r.ng = ng; r.nx = res.length;
      o.unshift(ng ? `不合格: ${res.length}個のうち${ng}個が違います` : `合格: ${res.length}個すべて期待どおり`, ...res.map(x => '  ' + x));
    }
    if (r.errors.length) o.push('エラー・注意:', ...r.errors.map(x => '  ' + x.m + (x.script ? '\n    場所: ' + at(x.script) + (x.def ? ` → 定義「${x.def}」の中` : '') : '') + (x.block && x.block !== x.script ? '\n    直前に動いたブロック: ' + at(x.block) : ''))); else o.push('エラーはありません');
    if (r.input) o.push('した操作:', ...r.input.map(x => '  ' + x)); else if (Array.isArray(a.input) && a.input.length) o.push('input の操作はできませんでした。部屋を開いている人に、ページを再読み込みしてもらってください');
    if (r.asked) o.push('質問して、答えを待っています: ' + r.asked);
    if (r.during && r.during.length) o.push('途中の条件:', ...r.during.map(([k, h]) => `  ${h.missing ? `× ${k}: その変数・リストがありません` : h.hit ? `○ ${k} ${cond(a.during[k])}: ${h.hit[0]}ms に ${JSON.stringify(h.hit[1])}` : `× ${k} ${cond(a.during[k])}: 一度も成り立ちませんでした（${h.seen.length ? `動いた範囲 ${JSON.stringify(h.seen[0])} 〜 ${JSON.stringify(h.seen[1])}` : '一度も変わっていません'}）`}`));
    const row = ([t, v, w]) => `  ${t}: ${w ? v : JSON.stringify(v)}`;
    for (const w of r.watch || []) o.push(w.missing ? `${w.name} の記録: ありません` : `${w.name} の記録（${w.n}回${w.start !== undefined ? `、始まりは ${JSON.stringify(w.start)}` : ''}。左は開始からのms）:${w.first.length ? '' : ' 変わりませんでした'}`, ...w.first.map(row), ...(w.n > w.first.length + w.last.length ? [`  …${w.n - w.first.length - w.last.length}回分を省略…`] : []), ...w.last.map(row));
    const R1 = Math.max(1, r.runs || 1), D1 = R1 >= 10 ? 4 : 2; if (a.profile) o.push(...(R1 > 1 ? [`（${R1}回の平均。1回あたり）`] : ['（ブラウザの時計は0.1ms刻みです。速い定義を比べるときは、repeat: 200 などを付けると細かく分かります）']), r.prof.length ? '定義ごとの時間（「自分」は、中で呼んだ定義の分を除いた時間。遅い順）:' : '定義の記録はありません。', ...r.prof.filter(x => x.calls).map(x => `  [${x.sprite}] ${x.proc}: 自分 ${(x.self / R1).toFixed(D1)}ms、合計 ${(x.total / R1).toFixed(D1)}ms、${+(x.calls / R1).toFixed(1)}回`), '  ここに出ない定義は、呼ばれていません。測っている間は、短い定義の自動の組み込みを止めるので、全体は普段より少し遅くなります。');
    if (r.data.length) o.push('値:', ...r.data.map(x => '  ' + dataItem(x)));
    const brief = r.nx && !r.ng && !r.errors.length;   // 期待どおりなら、ほかの情報は省く
    if (!brief && r.changed.length) o.push('変わった変数・リスト:', ...r.changed.slice(0, 40).map(([n, b, c, bl, cl]) => cl != null ? `  ${n}: ${bl}個 → ${cl}個${bl === cl ? '（中身が変わりました）' : ''}` : `  ${n}: ${JSON.stringify(b).slice(0, 120)} → ${JSON.stringify(c).slice(0, 120)}`), ...(r.changed.length > 40 ? [`  …ほか${r.changed.length - 40}個（値は read で読めます）`] : []));
    if (r.says.length) o.push('せりふ:', ...r.says.map(x => '  ' + x));
    if (!brief) o.push('スプライト:', ...r.sprites.slice(0, 20).map(([n, x, y, d, z, v, c, k]) => `  ${n}: (${x}, ${y}) 向き${d} 大きさ${z} ${v ? '表示' : '非表示'} コスチューム「${c}」${k ? ` クローン${k}個` : ''}`), ...(r.sprites.length > 20 ? [`  …ほか${r.sprites.length - 20}個`] : []));
    if (r.all) o.push(a.only_changed ? '変わった変数・リストの値（リストは最初の10個）:' : 'すべての変数・リスト（リストは最初の10個）:', ...r.all.map(x => '  ' + dataItem(x)));
    if (r.gpu) o.push('GPU:', gpuText(r.gpu, at));
    const spd = sp && sp.short ? '、' + sp.short : ''; fin(r.errors.length ? `動かした結果: エラー${r.errors.length}個` : r.nx ? (r.ng ? `動かした結果: ${r.nx}個のうち${r.ng}個が不合格` : `動かした結果: ${r.nx}個すべて合格`) : '動かした結果: エラーなし' + spd, r.errors.length || r.ng ? 0 : 1);
    if (r.shotErr) o.push('画面を取れませんでした: ' + r.shotErr);
    if (r.screenText) o.push(r.screenText); else if (a.screen_text && !r.shotErr) o.push('画面を文字で返せませんでした。部屋を開いている人に、ページを再読み込みしてもらってください');
    if (r.image && !a.screen_text) o.push('画面の画像を付けました。画像が見えないときは、screen_text: true を付けると、画面を文字で返します');
    return { text: page(o.join('\n')), image: r.image };
  }
  if (name === 'guide') return a.topic === 'gpu' ? DOC_GPU : a.topic === 'run' ? DOC_RUN : a.topic === 'sound' ? DOC_SOUND : a.topic === 'tools' ? toolArgs() : a.topic === 'blocks' ? docBlocks() : a.topic === 'syntax' || a.topic == null ? DOC_SYNTAX : (() => { throw new CodeError('topic は gpu / syntax / blocks / run / sound / tools のどれかです'); })();
  if (name === 'view_costume') {
    const r = await host.ask('costume', { sprite: a.sprite, name: a.name }, 20000), f = (c) => `${c.name}${c.cur ? '（今出ている絵）' : ''}: ${c.fmt === 'svg' ? 'SVG' : c.fmt.toUpperCase()} ${c.w}×${c.h}、中心 (${c.cx}, ${c.cy})`;
    if (!r.one) return `${r.list.length}個あります。name で選ぶと、絵を見られます\n` + r.list.slice(0, 200).map(f).join('\n');
    const o = [f(r.one)]; if (r.colors) o.push(`主な色（見えている部分の割合）: ${r.colors.map(([c, n]) => c + ' ' + n + '%').join('、') || 'なし'}${r.clear ? `。透明な部分 ${r.clear}%` : ''}`);
    if (r.svg) o.push(r.svgLen > r.svg.length ? `SVG（長いので始めの${r.svg.length}文字だけ。全部で${r.svgLen}文字。これをそのまま入れ替えに使うと絵が欠ける）:` : 'SVG:', r.svg); else o.push('この絵は点の絵（ビットマップ）なので、SVGの文字はありません');
    o.push(r.image ? '絵の画像を付けました。市松模様の所は透明です' : '画像にできませんでした');
    return { text: o.join('\n'), image: r.image };
  }
  if (name === 'gpu_check') {
    const r = await host.ask('gpu', { sprite: a.sprite }, 20000);
    return gpuText(r, await locate());
  }
  if (name === 'edit_assets' && a.action === 'room') {
    const x = a.props || {}; if (a.name == null && x.title == null && x.memo == null) { const q = host.room(); return `部屋の名前: ${q.title}\nメモ: ${q.memo || '（なし）'}\n変えるには、name に新しい部屋の名前、props に {"memo": "..."}。入れる人・公開の範囲・削除は、AIからは変えられません（部屋を作った人が設定で変える）`; }
    const q = host.room({ title: a.name ?? x.title, memo: x.memo }); host.journal({ ai: 1, who: 'AI', sprite: '', text: '部屋の名前・メモを変更' }); return `変えました。部屋の名前: ${q.title}` + (x.memo != null ? '\nメモも変えました' : '');
  }
  if (name === 'edit_assets' && /^(models|get_model|delete_model)$/.test(a.action)) {
    const MB = (n) => n >= 104858 ? (n / 1048576).toFixed(1) + 'MB' : Math.ceil(n / 1024) + 'KB', row = (x) => `${x.n}: 三角形 ${x.tris}${x.size ? '、大きさ ' + x.size.join('×') + 'm' : ''}${x.moves.length ? '、動き ' + x.moves.map(m => m[0]).join('・') : ''}、GLB ${MB(x.bytes)}（${when(x.at)} ${x.by}）`;
    if (a.action === 'models') {
      const l = host.md.list(); let ls = []; try { ls = (await host.load()).json.targets.flatMap(t => Object.values(t.lists || {})).filter(v => /\.obj$/i.test(v[0])).map(v => `${v[0]}（${v[1].length}項目）`); } catch {}
      return `部屋にある3Dモデル（新しい順）:\n${l.slice().reverse().map(row).join('\n') || 'まだありません'}${ls.length ? '\n\n作品の中のOBJのリスト: ' + ls.join(', ') : ''}\n\nファイルで受け取る: action: "get_model", name, props: {"format": "glb"}。コードを見る: action: "model", name`;
    }
    const n = String(a.name || a.target || '').trim(); if (!n) throw new CodeError('name（モデルの名前）が必要です。action: "models" で一覧を見られます');
    if (a.action === 'delete_model') { if (!host.md.del(n)) throw new CodeError(`モデル「${n}」は、部屋にありません`); return `モデル「${n}」を、部屋から消しました（作品に入れた分と、作った人の端末にある分は残ります）`; }
    const fm = String(a.props && a.props.format || 'glb').toLowerCase(), NOTE = '\nリンクを知っている人は、だれでもダウンロードできます';
    if (fm === 'obj' || fm === 'zip') {
      const r = JSON.parse((await host.ask('asset', { action: 'model_file', name: n, props: a.props }, 90000)).msg); fin('モデルのファイルを用意しました'); return `${r.from}を、OBJ（OBJ・MTL・PNG の ZIP、${MB(r.bytes)}）にしました。三角形 ${r.tris}、材質 ${r.mats}、画像 ${r.images}枚。骨と動きは、OBJには入りません\n${host.md.link(r.key, n)}${NOTE}。新しく3つ書き出すと、このリンクは使えなくなります`;
    }
    if (fm !== 'glb') throw new CodeError('format は glb か obj です');
    let x = host.md.get(n); if (!x) { let why = ''; try { await host.ask('asset', { action: 'model_share', name: n }, 60000); } catch (e) { why = e.message; } x = host.md.get(n); if (!x) throw new CodeError(`モデル「${n}」のGLBはありません${why ? '（' + why + '）' : ''}。部屋にあるもの: ${host.md.list().map(q => q.n).join(', ') || 'なし'}。作品のリストに入れた分は format: "obj" で取り出せます`); }
    fin('モデルのファイルを用意しました'); const small = a.props && a.props.data === true; if (small && x.bytes > 45000) throw new CodeError(`このGLBは${MB(x.bytes)}あるので、文字では返せません（45KBまで）。data を外して、リンクから受け取ってください`);
    return `${row(x)}\n部品: ${x.parts.join(', ') || 'なし'}\n材質: ${x.mats.join(', ') || 'なし'}、画像 ${x.images}枚、骨 ${x.bones}本${x.moves.length ? '\n動き: ' + x.moves.map(m => `${m[0]} ${m[1]}秒`).join('、') : ''}\nGLB: ${host.md.link(x.key)}${NOTE}。モデルを作り直すと、リンクは新しくなります${small ? '\nbase64:\n' + host.md.bytes(x).toString('base64') : ''}`;
  }
  if (name === 'edit_assets') { let { room_key, ...p } = a; if (a.action === 'undo') { const u = host.unote('pop'); if (!u) throw new CodeError('元に戻せる、絵・音・スプライトの変更はありません（コードは undo の道具で戻します）'); p = { action: 'undo', inv: u.inv, inv_text: u.text }; }
    const slow = /^(import|save_sb3|undo|duplicate_sprite)$/.test(a.action) || a.url, r = await host.ask('asset', p, slow ? 90000 : 40000); if (r.inv && a.action !== 'undo') host.unote({ inv: r.inv, text: /^(削除|変え)/.test(String(r.msg)) ? `${ASSET_JA[a.action] || a.action}（${a.target || a.name || a.sprite || ''}）` : String(r.msg).split('\n')[0].slice(0, 120) }); host.journal({ ai: 1, who: 'AI', sprite: a.sprite || a.name || '', text: ASSET_JA[a.action] ? ASSET_JA[a.action] + (a.target || a.name ? '「' + String(a.target || a.name).slice(0, 40) + '」' : '') : a.action }); if (a.action === 'add_sound') { const m = /^音「(.+?)」を/.exec(r.msg || ''); if (m) fin(m[0].slice(0, -1) + (a.target ? 'を作り直しました' : 'を追加しました'), 1, { snd: { t: /^(stage|ステージ)$/i.test(a.sprite || '') ? '' : String(a.sprite || ''), n: m[1] } }); } return r.msg; }
  if (name === 'project' && a.action === 'settings') {
    const p = obj1(a.props), r = await host.ask('asset', { action: 'settings', props: p }, 40000); if (!p) return r.msg;
    if (r.inv) host.unote({ inv: r.inv, text: '作品の設定を変更' }); host.journal({ ai: 1, who: 'AI', sprite: '', text: '作品の設定を変更: ' + JSON.stringify(p).slice(0, 150) }); fin('設定を変えました'); return r.msg + '\n（戻すときは edit_assets の action: "undo"）';
  }
  if (name === 'project' && (a.action === 'backups' || a.action === 'delete_backup')) {
    if (a.action === 'delete_backup') { const x = host.bk.drop(a.number); return `バックアップ [${x.n}]${x.name ? '「' + x.name + '」' : ''} を消しました`; }
    const l = host.bk.list(); return l.length ? 'バックアップ（新しい順）:\n' + l.slice().reverse().map(x => `[${x.n}] ${when(x.at)} ${x.name || '（名前なし）'}${x.auto ? '（自動）' : ''} ${(x.bytes / 1048576).toFixed(1)}MB`).join('\n') : 'バックアップはまだありません。action: "backup" で作れます';
  }
  if (name === 'history') {
    if (a.number != null) { const u = host.undo.find(x => x.n === Number(a.number)); if (!u) throw new CodeError('その番号の編集は、残っていません（元に戻したか、古すぎます）'); return u.xs.map(x => `[${u.t}] #${x.root}\n` + diffText(x.before || '', x.after || '', 200)).join('\n\n'); }
    const U = '\n\nundo で戻せるAIの編集（undo の to に番号。行の中身は history の number で見られる）:\n' + (host.undo.slice(-15).reverse().map(x => `[${x.n}] ${x.at ? when(x.at) : '（日時の記録なし。番号の機能ができる前に、AIが書いた編集）'} ${x.t}: ${xsText(x.xs).join('\n    ')}`).join('\n') || 'なし');
    const l = host.log(); const sl = host.speeds ? host.speeds() : ''; return sl + (l.length ? l.slice(-30).reverse().map(x => x.ai ? `${when(x.at)} AI${x.no ? ' [' + x.no + ']' : ''} ${x.sprite}: ${x.text}` : `${when(x.at)}${x.end ? '〜' + when(x.end).split(' ')[1] : ''} ${x.who} ${x.sprite}: ${x.n}回の操作${x.k ? '（' + Object.entries(x.k).map(([k, n]) => k + n).join('、') + '）' : ''}`).join('\n') + U : '記録はまだありません。' + U);
  }
  const { json, note, offline } = await host.load(), N = note ? note + '\n\n' : '';
  const J0 = json, cxOf = (t) => context(json, t, host.ext());
  if (name === 'overview') {
    const o = [], used = usedIds(json), only = a.sprite ? findSprite(json, a.sprite) : null;
    const big = !only && json.targets.reduce((n, t) => n + Object.values(t.blocks || {}).filter(b => b.topLevel).length, 0) > 150;   // 大きな作品は、IDを省いて名前だけ
    if (big) o.push('（大きな作品なので、短い目次です。ID・行数は overview の sprite で。定義は名前だけで読み書きできます）');
    for (const t of only ? [only] : json.targets) {
      const cx = cxOf(t), v = Object.values(t.variables || {}).map(x => x[0]), l = Object.values(t.lists || {}).map(x => `${x[0]}(${(x[1] || []).length})`), all = scripts(cx);
      o.push(`## ${t.isStage ? 'Stage' : t.name}`);
      if (v.length) o.push((t.isStage ? '共通の変数: ' : 'このスプライトの変数: ') + v.join(', '));
      if (l.length) o.push((t.isStage ? '共通のリスト(個数): ' : 'このスプライトのリスト(個数): ') + l.join(', '));
      const un = ['variables', 'lists'].flatMap(k => Object.entries(t[k] || {}).filter(([id]) => !used.has(id)).map(([, x]) => x[0])); if (un.length) o.push('そのうち、どこでも使っていないもの（delete_data の unused: true で消せる）: ' + un.join(', '));
      o.push('コスチューム: ' + t.costumes.map(c => c.name).slice(0, 30).join(', ') + (t.sounds.length ? ' / 音: ' + t.sounds.map(c => c.name).slice(0, 30).join(', ') : ''));
      if (big) { const c = new Map(); for (const s of all) { const k = headName(s); c.set(k, (c.get(k) || 0) + 1); } o.push('スクリプト: ' + [...c].map(([k, n]) => k + (n > 1 ? `×${n}` : '')).join(', ')); }
      else for (const s of all) o.push(`${title(s)}${tagId(s, all)} ${lines(s.chain).length}行`);
      for (const c of Object.values(t.comments || {})) if (!c.blockId) o.push('メモ: ' + String(c.text).slice(0, 200).replace(/\n/g, ' '));
      o.push('');
    }
    const e = Object.values(host.ext());
    o.push('拡張機能: ' + ([...new Set([...(json.extensions || []), ...e.map(x => x.id)])].join(', ') || 'なし'), ...(only ? [] : ['', GUIDE]));
    const pp = host.people(), ed = pp.filter(x => x.edit && x.ready);
    let st = `部屋にいる人: ${pp.length ? pp.map(x => x.name + (x.edit ? '' : '（閲覧のみ）')).join('、') : 'いません'}\nいまできること: 読む ○ / 書く ${note ? '×（' + note + '）' : '○' + (ed.length ? '' : '（次に部屋を開いた人の画面に反映）')} / run・gpu_check・edit_assets ${ed.length ? '○' : host.bot && host.bot() ? '○（人がいないので、自動の画面を開いて行う。最初の1回は20秒ほどかかる）' : '×（編集できる人が部屋を開くと使えます）'}\n`;
    const td = host.todos ? todoText(host.todos()) : ''; if (td) st = `【ToDo】残っている作業。番号は todo で使う。頼まれていないものは、始めない\n${td}\n\n` + st;
    const memo = host.memo ? host.memo() : ''; if (memo) st = `【部屋のメモ】部屋の人が書いた決まりや目標。作業の間は、これに合わせる\n${memo}\n【メモここまで】\n\n` + st;
    return page(st + (only ? '' : toolHelp()) + '\n\n' + o.join('\n'), a.offset);
  }
  if (name === 'search') {
    const V = a.variable != null ? String(a.variable) : null, q = V != null ? nm(V) : String(a.text || ''), o = []; let n = 0; if (!q) throw new CodeError('text か variable に、探すものを入れてください');
    const esc = q.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&'), use = new RegExp(`(?<![\\p{L}\\p{N}_\`@])${esc}(?![\\p{L}\\p{N}_\`(])`, 'u'), wr = new RegExp(`^\\s*(${esc}(\\s*[-+]?=(?!=)|\\[.*\\]\\s*=(?!=)|\\.(push|insert|delete|clear)\\()|for \\(${esc} in )`, 'u');
    const re = V == null && a.regex ? matcher(q) : null, low = q.toLowerCase();
    for (const t of a.sprite ? [findSprite(json, a.sprite)] : json.targets) { const all = scripts(cxOf(t)); for (const s of all) {
      const L = print(s.chain).split('\n'), hit = re ? JSON.parse(re(L)) : L.map(x => V != null ? use.test(x.replace(/"(\\.|[^"\\])*"/g, '""')) : x.toLowerCase().includes(low)); let h = 0;
      L.forEach((x, i) => { if (!hit[i] || ++n > 80) return; if (!h++) o.push(`[${t.isStage ? 'Stage' : t.name}] ${title(s)}${tagId(s, all)}`); o.push(`  ${i + 1}: ${V != null ? (wr.test(x) ? '書く ' : '読む ') : ''}${x.trim().slice(0, 200)}`); });
    } }
    return N + (n ? `${n}件${n > 80 ? '（最初の80件。sprite や言葉でしぼれます）' : ''}\n${o.join('\n')}` : '見つかりませんでした');
  }
  if (name === 'get_data') {
    const names = Array.isArray(a.names) ? a.names.map(String) : [];
    if (!names.length) { const o = []; for (const t of json.targets) for (const [k, w] of [['variables', '変数'], ['lists', 'リスト']]) { const v = Object.values(t[k] || {}); if (v.length) o.push(`${t.isStage ? '共通' : t.name} の${w}: ` + v.map(x => k === 'lists' ? `${x[0]}(${(x[1] || []).length})` : x[0]).join(', ')); } return N + (o.join('\n') || '変数もリストもありません'); }
    if (!offline) return page((await host.ask('data', { names, sprite: a.sprite, offset: a.offset, limit: a.limit }, 20000)).items.map(dataItem).join('\n'));
    const from = Math.max(0, Math.floor(Number(a.offset)) || 0), lim = Math.max(1, Math.min(2000, Number(a.limit) || 100)), stage = json.targets.find(x => x.isStage), order = a.sprite ? [findSprite(json, a.sprite), stage] : [stage, ...json.targets.filter(x => !x.isStage)];
    return '（部屋に人がいないので、保存されている値です）\n' + page(names.map(n => { for (const t of order) { const v = Object.values(t.variables || {}).find(x => x[0] === n); if (v) return dataItem({ name: n, value: v[1] }); const l = Object.values(t.lists || {}).find(x => x[0] === n); if (l) return dataItem({ name: n, len: l[1].length, from, list: l[1].slice(from, from + lim) }); } return dataItem({ name: n, missing: 1 }); }).join('\n'));
  }
  if (name === 'read_code') {
    const cx = cxOf(findSprite(json, a.sprite)), all = scripts(cx), every = Array.isArray(a.scripts) && a.scripts.length === 1 && a.scripts[0] === '*', want = !every && Array.isArray(a.scripts) && a.scripts.length ? a.scripts.map(k => pick(cx, all, k)) : all;
    if (!every && Array.isArray(a.scripts) && a.scripts.length) act(`${short(want.map(headName))} を読んでいます`, { nm: 1 });
    if (!every && a.offset == null && want === all) {   // 長いスプライトを丸ごと返すと、AIの使用量を大きく使うので、目次だけにする
      const n = all.map(s => print(s.chain)), sum = n.reduce((x, y) => x + y.length, 0);
      if (all.length > 1 && sum > 12000) return N + page(`長いので（全部で${sum}文字）、目次だけです。必要なものを scripts で選んでください（全部なら scripts: ["*"]）\n` + all.map((s, i) => `${title(s)}${tagId(s, all)} ${n[i].split('\n').length}行`).join('\n'));
    }
    for (const w of want) host.seen.set(w.id, print(w.chain));
    return N + (want.length ? page(want.map(s => { const g = tagId(s, all).trim(); return (g ? g + '\n' : '') + print(s.chain); }).join('\n\n'), a.offset) : 'スクリプトはありません');
  }
  // ---- 書き込み ----
  if (note) throw new CodeError('いまは編集できません。' + note);
  const same = (t, xs) => async () => {   // 反映されたかを、もう一度読んで確かめる
    const r = await host.load(); if (r.note) return `\n（反映は確認できませんでした: ${r.note}）`;
    const tg = findSprite(r.json, t.isStage ? 'Stage' : t.name), cx = context(r.json, tg, host.ext()), now = new Map(scripts(cx).map(s => [s.id, print(s.chain)])), ng = xs.filter(x => x.after != null && now.get(x.root) !== x.after);
    for (const x of xs) { if (x.was) host.seen.delete(x.was); if (now.has(x.root)) host.seen.set(x.root, x.after); }
    return ng.length ? '\n注意: 次のスクリプトは、書いた内容と今の内容が違います（人が同時に直した可能性があります）。- が書いた内容、+ が今の内容:\n' + ng.map(x => '#' + x.root + '\n' + (now.has(x.root) ? diffText(x.after, now.get(x.root)) : '（スクリプトがなくなっています）')).join('\n') : r.offline ? '\n保存しました。部屋に人がいないので、次に開いた人の画面に反映されます。' : '\n反映を確認しました。';
  };
  const apply = async (t, r, what) => {
    const ch = r.done.filter(x => !x.same); if (!ch.length) { fin('変更はありませんでした'); return '変更はありません（今と同じコードです）。'; }
    if (a.dry_run) fin('確認しました。間違いはありません'); if (a.dry_run) return page(`間違いはありません（まだ反映していません）。変わるスクリプト: ${ch.length}個\n` + r.done.filter(x => !x.same).map(x => `\n${x.before == null ? '追加' : x.after == null ? '削除' : '変更'} ${(x.after ?? x.before).split('\n')[0]}${x.before != null && x.after != null ? '\n変わる行:\n' + diffText(x.before, x.after) : ''}${x.chain ? '\nできるブロック:\n' + lines(viewOf(x.chain), 0, [], 1).join('\n') : ''}`).join('\n'));
    host.push(keyOf(t), r.ev);
    const no = what === 'undo' ? 0 : 1 + Math.max(0, ...host.undo.map(x => x.n || 0), ...host.log().map(x => x.no || 0)), sum = xsText(ch).join('\n    ').slice(0, 1500);
    host.journal({ ai: 1, who: 'AI', ...(no ? { no } : {}), sprite: t.isStage ? 'Stage' : t.name, text: (no ? '' : '元に戻す: ') + sum });
    if (what !== 'undo') { host.undo.push({ n: no, at: Date.now(), t: t.isStage ? 'Stage' : t.name, xs: ch.map(({ chain, ...x }) => x) }); while (host.undo.length > 60) host.undo.shift(); }
    host.saveUndo();
    { let p = 0, m = 0; for (const x of ch) { if (x.before == null) p += x.after.split('\n').length; else if (x.after == null) m += x.before.split('\n').length; else for (const l of diffText(x.before, x.after, 1e9).split('\n')) { if (l[0] === '+') p++; else if (l[0] === '-') m++; } } fin(`${what === 'undo' ? '戻しました' : ch.every(x => x.after == null) ? '消しました' : ch.every(x => x.before == null) ? '書きました' : '直しました'} +${p}行 -${m}行`); }
    return `${no ? `編集番号 [${no}]\n` : ''}${xsText(ch).join('\n')}${what === 'bulk' ? '' : await same(t, ch)()}`;
  };
  const itemsOf = (cx, code) => { const items = String(code || '').split(/^\s*separate\s*$/m).flatMap(c => parse(c)).flatMap(splitHats); if (!items.length) throw new CodeError('コードが空です');
    const all = scripts(cx); for (const it of items) if (it.id) it.id = full(all, it.id);   // AIが読んだあとに、人が直したスクリプトを、知らずに上書きしない
    for (const it of items) {
      const d = it.chain[0], k = d.op === 'procedures_definition' ? d.proc || d.short : null, cur = it.id ? all.find(x => x.id === it.id) : k && all.find(x => x.chain[0].proc != null && x.chain[0].op === 'procedures_definition' && (x.chain[0].proc === k || simpleProc(x.chain[0].proc) === k)); if (!cur) continue;
      const seen = host.seen.get(cur.id), text = print(cur.chain); if (seen == null || seen === text) continue;
      if (!a.dry_run) host.seen.set(cur.id, text);
      throw new CodeError(`#${cur.id} は、最後に読んだあとに、ほかの人が直しています。何も反映していません。変わった行（- 前 / + 今）:\n${diffText(seen, text)}\nこの変更を残したコードにして、もう一度書いてください`);
    }
    return items; };
  if (name === 'write_code') { const t = findSprite(json, a.sprite), cx = cxOf(t); return apply(t, planWrite(cx, itemsOf(cx, a.code))); }
  if (name === 'edit_code') {
    const t = findSprite(json, a.sprite), cx = cxOf(t), all = scripts(cx); if (!Array.isArray(a.edits) || !a.edits.length) throw new CodeError('edits が空です');
    act(`${short(a.edits.map(e => headName(pick(cx, all, e.script))))} を${a.dry_run ? '確認しています' : '直しています'}`, { nm: 1 });
    return apply(t, planWrite(cx, editsOf(cx, all, a.edits)));
  }
  function editsOf(cx, all, edits) {
    const txt = new Map(); edits.forEach((e, i) => {
      const s = pick(cx, all, e.script), cur = txt.get(s.id) ?? print(s.chain), old = String(e.old || ''), n = old ? cur.split(old).length - 1 : 0;
      if (n !== 1) throw new CodeError(`${i + 1}番目の編集: old が${n ? n + 'か所あります。前後の行も含めて、1か所に決まるようにしてください' : '見つかりません。read_code で今のコードを確かめてください'}。何も反映していません`);
      txt.set(s.id, cur.replace(old, () => String(e.new ?? '')));
    });
    const items = [...txt].flatMap(([id, code]) => { const p = parse(code); if (p.length !== 1) throw new CodeError('編集後のコードが、1つのスクリプトになっていません。何も反映していません'); p[0].id = id; return p; });
    return items;
  }
  // いくつものスプライトの変更を、全部確かめてから、続けて反映する。l: [[スプライト, 計画]]
  const applyAll = async (l) => {
    l = l.filter(([, r]) => r.done.some(x => !x.same)); if (!l.length) { fin('変更はありませんでした'); return '変更はありません。'; }
    const o = []; let from = 0; for (const [t, r] of l) { o.push(`## ${t.isStage ? 'Stage' : t.name}\n` + await apply(t, r, 'bulk')); if (!from && !a.dry_run) from = host.undo[host.undo.length - 1].n; }
    if (a.dry_run) return page(o.join('\n\n')); fin(`${l.length}個のスプライトを、まとめて直しました`);
    const r = await host.load(), bad = []; if (!r.note) for (const [t, p] of l) { const tg = findSprite(r.json, t.isStage ? 'Stage' : t.name), now = new Map(scripts(context(r.json, tg, host.ext())).map(s => [s.id, print(s.chain)])); for (const x of p.done) if (!x.same) { if (x.after != null && now.get(x.root) !== x.after) bad.push(`[${tg.isStage ? 'Stage' : tg.name}] #${x.root}`); else if (x.after != null) host.seen.set(x.root, x.after); } }
    return page(o.join('\n\n') + (r.note ? '\n\n（反映は確認できませんでした: ' + r.note + '）' : bad.length ? '\n\n注意: 書いた内容と違います（人が同時に直した可能性があります）: ' + bad.join(', ') : '\n\n反映を確認しました。') + `\n全部戻すときは undo の to: ${from}`);
  };
  if (name === 'bulk_edit') {
    const kinds = [a.items, a.replace, a.rename].filter(x => x != null).length; if (kinds !== 1) throw new CodeError('items / replace / rename のどれか1つを書いてください');
    if (a.rename) {
      const stage = json.targets.find(x => x.isStage), l = (Array.isArray(a.rename) ? a.rename : [a.rename]).slice(0, 200).map((x, i) => {
        const bad = (m) => { throw new CodeError(`rename の${i + 1}個目: ${m}。何も変えていません`); }, to = String(x && x.to || '').trim().slice(0, 100), t = x && x.sprite ? findSprite(json, x.sprite) : stage, ks = x && x.list === true ? ['lists'] : x && x.list === false ? ['variables'] : ['variables', 'lists'], f = ks.flatMap(k => Object.entries(t[k] || {}).filter(([, v]) => v[0] === x.from).map(([id, v]) => ({ id, k, v })));
        if (!to) bad('to が空です'); if (!f.length) bad(`「${x && x.from}」がありません${x && x.sprite ? '' : '（スプライト専用のものは sprite を書く）'}`); if (f.length > 1) bad(`「${x.from}」は変数とリストの両方にあります。list に true か false を書いてください`); if (/^twrc_/.test(f[0].id)) bad('構造体の項目の名前は、ここでは変えられません');
        for (const q of t.isStage ? json.targets : [t, stage]) if (Object.values(q[f[0].k] || {}).some(v => v[0] === to)) bad(`「${to}」は、もう使われています`); f[0].v[0] = to; return { t, id: f[0].id, from: x.from, to, w: f[0].k === 'lists' ? 'リスト' : '変数' };
      });
      const of = json.targets.flatMap(t => Object.values(t.blocks || {}).filter(b => b.opcode === 'sensing_of' && b.fields && b.fields.PROPERTY && l.some(x => x.from === b.fields.PROPERTY[0])).map(b => `[${t.isStage ? 'Stage' : t.name}] 「${b.fields.PROPERTY[0]}」`));
      const msg = l.map(x => `${x.w} ${x.from} → ${x.to}${x.t.isStage ? '' : `（${x.t.name}専用）`}`).join('\n') + (of.length ? `\n注意: 「〜の△」のブロックは、名前で探すので変わりません。直してください: ${of.slice(0, 10).join(', ')}` : ''); if (a.dry_run) return 'まだ変えていません:\n' + msg;
      for (const x of l) host.push(keyOf(x.t), [{ type: 'var_rename', varId: x.id, oldName: x.from, newName: x.to }]); host.journal({ ai: 1, who: 'AI', sprite: '', text: '名前を変更: ' + l.map(x => x.from + '→' + x.to).join(', ').slice(0, 200) }); fin(`${l.length}個の名前を変えました`);
      for (const u of host.undo) for (const y of u.xs) host.seen.delete(y.root); return '変えました（使っているブロックも、全部新しい名前になります。戻すときは、逆向きに rename する）:\n' + msg;
    }
    const plans = [], plan = (t, make) => { const cx = cxOf(t); let r; try { r = make(cx); } catch (e) { if (e instanceof CodeError) throw new CodeError(`[${t.isStage ? 'Stage' : t.name}] ${e.message}\n（ほかのスプライトも、何も反映していません）`); throw e; } for (const e of r.ev) if (e.type === 'var_create') applyEvent(json, keyOf(t), e); plans.push([t, r]); };   // 新しい変数を、次のスプライトでもう一度作らないように
    if (a.replace) {
      const p = a.replace; if (!p || !p.text) throw new CodeError('replace には text（探す文字）が必要です'); const rep = replacer(p); let n = 0;
      for (const t of Array.isArray(p.sprites) && p.sprites.length ? p.sprites.map(s => findSprite(json, s)) : json.targets) plan(t, (cx) => { const all = scripts(cx), T = all.map(s => print(s.chain)), items = rep(T).flatMap(([x, c], i) => { if (!c || x === T[i]) return []; n += c; const q = parse(x); if (q.length !== 1) throw new CodeError(`#${all[i].id} は、置きかえると1つのスクリプトになりません`); q[0].id = all[i].id; return q; }); return items.length ? planWrite(cx, items) : { ev: [], done: [] }; });
      return n ? `${n}か所\n` + await applyAll(plans) : '合う所はありませんでした。何も変えていません。';
    }
    const by = new Map(); for (const x of Array.isArray(a.items) ? a.items.slice(0, 200) : []) { const t = findSprite(json, x && x.sprite), q = by.get(t) || { edits: [], code: [], del: [] }; by.set(t, q); q.edits.push(...(Array.isArray(x.edits) ? x.edits : [])); if (x.code) q.code.push(String(x.code)); q.del.push(...(Array.isArray(x.delete) ? x.delete : [])); } if (!by.size) throw new CodeError('items が空です');
    for (const [t, q] of by) plan(t, (cx) => {
      const all = scripts(cx), items = [...(q.edits.length ? editsOf(cx, all, q.edits) : []), ...(q.code.length ? itemsOf(cx, q.code.join('\nseparate\n')) : [])], xs = [...new Set(q.del.map(k => pick(cx, all, k)))]; if (!items.length && !xs.length) throw new CodeError('edits / code / delete のどれかを書いてください');
      const ids = items.map(i => i.id).filter(Boolean); if (new Set(ids).size !== ids.length || xs.some(s => ids.includes(s.id))) throw new CodeError('同じスクリプトを、edits と code と delete で重ねて変えています。1つにまとめてください');
      const r = items.length ? planWrite(cx, items) : { ev: [], done: [] };
      const gone = new Set(xs.map(s => s.id)), txt = new Map(all.filter(s => !gone.has(s.id)).map(s => [s.id, s.chain])); for (const d of r.done) if (d.chain) txt.set(d.was || d.root, d.chain);
      for (const s of xs) if (s.chain[0].proc != null && s.chain[0].op === 'procedures_definition') { const u = [...txt].find(([, c]) => usesProc(c, s.chain[0].proc)); if (u) throw new CodeError(`定義「${s.chain[0].proc}」は、#${u[0]} で使われているので削除できません`); }
      return { ev: [...r.ev, ...xs.map(s => del(cx, s.id))], done: [...r.done, ...xs.map(s => ({ root: s.id, before: print(s.chain), after: null, x: s.x, y: s.y }))] };
    });
    return applyAll(plans);
  }
  if (name === 'project') {
    if (a.action === 'backup') { const x = await host.bk.make(a.name || ''); fin('バックアップを作りました'); return `バックアップ [${x.n}]${x.name ? '「' + x.name + '」' : ''} を作りました（${(x.bytes / 1048576).toFixed(1)}MB。コード・絵・音の全部）`; }
    if (a.action === 'diff') {
      const l = host.bk.list(), f = a.from ?? a.number ?? (l.length ? l[l.length - 1].n : null); if (f == null) throw new CodeError('くらべるバックアップがありません。先に action: "backup" で作ってください');
      const A = await host.bk.json(f), B = a.to != null ? await host.bk.json(a.to) : null, d = projectDiff(A.json, B ? B.json : json, host.ext(), a.sprite ? (/^(stage|ステージ)$/i.test(a.sprite) ? 'Stage' : String(a.sprite)) : ''); return page(`[${A.x.n}] ${when(A.x.at)}${A.x.name ? '「' + A.x.name + '」' : ''} → ${B ? `[${B.x.n}] ${when(B.x.at)}` : '今'}（- 前 / + 後）\n` + (d.n ? d.text : '違いはありません'));
    }
    if (a.action === 'restore') {
      if (a.number == null) throw new CodeError('number（戻すバックアップの番号）が必要です'); const A = await host.bk.json(a.number);
      if (!a.sprite && !(a.scripts && a.scripts.length)) {
        if (a.dry_run) { const d = projectDiff(json, A.json, host.ext(), ''); return page('まだ戻していません。戻すと変わる所（- 今 / + 戻したあと）:\n' + (d.n ? d.text : '違いはありません')); }
        const r = await host.bk.restore(a.number); host.seen.clear(); host.journal({ ai: 1, who: 'AI', sprite: '', text: `バックアップ [${r.x.n}] に、作品を丸ごと戻した` }); fin('バックアップに戻しました'); return `作品を丸ごと、バックアップ [${r.x.n}]（${when(r.x.at)}${r.x.name ? '「' + r.x.name + '」' : ''}）に戻しました。\n戻す前の状態は [${r.pre.n}] に残してあります。${r.people ? `部屋にいる${r.people}人の画面は、自動で読み込み直します` : ''}`;
      }
      if (!a.sprite) throw new CodeError('scripts で一部だけ戻すときは、sprite も書いてください'); const t = findSprite(json, a.sprite), nm = t.isStage ? 'Stage' : t.name, old = A.json.targets.find(q => t.isStage ? q.isStage : !q.isStage && q.name === t.name); if (!old) throw new CodeError(`バックアップ [${a.number}] に、スプライト「${nm}」はありません`);
      const cN = cxOf(t), cO = context(A.json, old, host.ext()); let d = codeDiff(cN, cO); if (a.scripts && a.scripts.length) { const aO = scripts(cO), aN = scripts(cN), want = new Set(a.scripts.flatMap(k => { const r = [[cO, aO], [cN, aN]].flatMap(([c, l]) => { try { return [pick(c, l, k).id]; } catch { return []; } }); if (!r.length) throw new CodeError(`スクリプト「${k}」がありません`); return r; })); d = d.filter(q => q.x && want.has(q.x.id) || q.y && want.has(q.y.id)); }
      if (!d.length) return '今と同じなので、戻す所はありません。'; const items = d.filter(q => q.y).map(q => { const p = parse(q.after); if (p.length !== 1) throw new CodeError(`「${title(q.y)}」は、コードの形では戻せません。丸ごと戻すか、個別に書き直してください`); if (q.x) p[0].id = q.x.id; return p[0]; }), r = items.length ? planWrite(cN, items) : { ev: [], done: [] };
      for (const q of d) if (!q.y) { r.ev.push(del(cN, q.x.id)); r.done.push({ root: q.x.id, before: q.before, after: null, x: q.x.x, y: q.x.y }); } return `バックアップ [${a.number}] のコードに戻します（絵・音・変数の値はそのまま）\n` + await apply(t, r);
    }
    throw new CodeError('action は settings / backup / backups / diff / restore / delete_backup のどれかです');
  }
  if (name === 'delete_scripts') {
    const t = findSprite(json, a.sprite), cx = cxOf(t), all = scripts(cx), xs = [...new Set((a.scripts || []).map(k => pick(cx, all, k)))]; if (xs.length) act(`${short(xs.map(headName))} を消しています`, { nm: 1 });
    for (const s of xs) if (s.chain[0].proc != null && s.chain[0].op === 'procedures_definition') { const u = all.find(o => !xs.includes(o) && JSON.stringify(o.chain).includes('"op":"procedures_call"') && usesProc(o.chain, s.chain[0].proc)); if (u) throw new CodeError(`定義「${s.chain[0].proc}」は、#${u.id}（${title(u)}）で使われているので削除できません`); }
    return apply(t, { ev: xs.map(s => del(cx, s.id)), done: xs.map(s => ({ root: s.id, before: print(s.chain), after: null, x: s.x, y: s.y })) });
  }
  if (name === 'create_data') {
    const t = a.sprite ? findSprite(json, a.sprite) : json.targets.find(x => x.isStage), stage = json.targets.find(x => x.isStage), ev = [], made = [];
    const have = [];
    for (const [k, type] of [['variables', ''], ['lists', 'list']]) for (const raw of a[k] || []) {
      const n = String(raw).trim().slice(0, 100); if (!n || made.includes(type + n)) continue;
      const w = [t, stage].find(q => Object.values(q[k] || {}).some(v => v[0] === n)); if (w) { have.push(`${n}（${type ? 'リスト' : '変数'}・${w.isStage ? 'すべてのスプライト用' : w.name + ' 専用'}${type ? '・' + Object.values(w[k]).find(v => v[0] === n)[1].length + '個' : ''}）`); continue; }
      made.push(type + n); ev.push({ type: 'var_create', varId: 'ai' + randomBytes(8).toString('hex'), varName: n, varType: type, isLocal: !t.isStage, isCloud: false });
    }
    for (const q of Array.isArray(a.structs) ? a.structs.slice(0, 30) : []) {
      const n = String(q && q.name || '').replace(/[,、，=＝.%\[\]]/g, '').trim().slice(0, 40), sid = randomBytes(5).toString('hex').slice(0, 8), fs = (Array.isArray(q && q.fields) ? q.fields : []).map(x => String(x && x.name || x).trim()).filter(Boolean).slice(0, 60); if (!n || !fs.length) throw new CodeError('structs は {name: "敵", fields: ["x", "y"], array: true} の形で書いてください');
      if (Object.values(structsOf({ tg: t, stage })).some(e => e.name === n)) { have.push(`${n}（構造体）`); continue; }
      const parts = fs.map(f => { const m = /^(.*?)(?:\[(\d+)\])?$/.exec(f), z = m[2] ? Math.max(1, Math.min(1e7, +m[2])) : 1, l = m[1].replace(/[,、，=＝%\[\]]/g, '').split('.').map(x => x.trim()).filter(Boolean).join('.'); return { l, z }; }); if (parts.some(x => !x.l) || new Set(parts.map(x => x.l)).size !== parts.length) throw new CodeError(`構造体「${n}」の項目の名前が空か、同じ名前が2つあります`); if (q.array && !parts.some(x => x.z === 1)) throw new CodeError('構造体の配列には、個数が1の項目が1つ以上必要です');
      parts.forEach((x, i) => { const full = `${n}.${x.l}${x.z > 1 ? `[${x.z}]` : ''}`; if ([t, stage].some(w => ['variables', 'lists'].some(k => Object.values(w[k] || {}).some(v => v[0] === full)))) throw new CodeError(`「${full}」はもう使われています`); ev.push({ type: 'var_create', varId: `twrc_${sid}_${x.z > 1 ? (q.array ? 'b' : 'a') : ''}${i + 1}`, varName: full, varType: q.array || x.z > 1 ? 'list' : '', isLocal: !t.isStage, isCloud: false }); });
    }
    if (ev.length) { host.push(keyOf(t), ev); host.journal({ ai: 1, who: 'AI', sprite: t.isStage ? 'Stage' : t.name, text: 'データを作成: ' + ev.map(e => e.varName).join(', ').slice(0, 200) }); }
    return [ev.length ? `作りました: ${ev.map(e => e.varName).join(', ')}` : '', have.length ? `すでにあります: ${have.join(', ')}` : ''].filter(Boolean).join('\n') || '名前がありません。';
  }
  if (name === 'delete_data' && a.unused) {
    const used = usedIds(json), keep = new Set((a.keep || []).map(String)), out = [];
    for (const t of a.sprite ? [findSprite(json, a.sprite)] : json.targets) {
      const ev = [['variables', ''], ['lists', 'list']].flatMap(([k, type]) => Object.entries(t[k] || {}).filter(([id, v]) => !used.has(id) && !keep.has(v[0]) && !v[2]).map(([id, v]) => ({ type: 'var_delete', varId: id, varName: v[0], varType: type, isLocal: !t.isStage, isCloud: false }))); if (!ev.length) continue;
      out.push(`${t.isStage ? '共通' : t.name}: ${ev.map(e => e.varName + (e.varType ? `（リスト${t.lists[e.varId][1].length}個）` : '')).join(', ')}`);
      if (!a.dry_run) { host.push(keyOf(t), ev); host.journal({ ai: 1, who: 'AI', sprite: t.isStage ? 'Stage' : t.name, text: '使っていないデータを削除: ' + ev.map(e => e.varName).join(', ').slice(0, 300) }); }
    }
    return out.length ? (a.dry_run ? '消えるもの（まだ消していません）:\n' : '消しました:\n') + out.join('\n') : '使っていない変数・リストはありません。';
  }
  if (name === 'delete_data') {
    const t = a.sprite ? findSprite(json, a.sprite) : json.targets.find(x => x.isStage), ev = [], no = [];
    for (const [k, type] of [['variables', ''], ['lists', 'list']]) for (const n of new Set((a[k] || []).map(String))) {
      const e = Object.entries(t[k] || {}).find(([, v]) => v[0] === n); if (!e) { no.push(`${n}: ありません`); continue; }
      const id = e[0], at = [];
      for (const q of t.isStage ? json.targets : [t]) for (const [bid, b] of Object.entries(q.blocks || {})) {
        const hit = Array.isArray(b) ? b[2] === id : ['VARIABLE', 'LIST'].some(f => b.fields && b.fields[f] && b.fields[f][1] === id) || Object.values(b.inputs || {}).some(v => v.some(x => Array.isArray(x) && (x[0] === 12 || x[0] === 13) && x[2] === id)); if (!hit) continue;
        let r = bid; for (let g = 0; g < 9999 && q.blocks[r] && !Array.isArray(q.blocks[r]) && q.blocks[r].parent; g++) r = q.blocks[r].parent; const w = `[${q.isStage ? 'Stage' : q.name}] #${r}`; if (!at.includes(w)) at.push(w);
      }
      if (at.length) no.push(`${n}: 使っているブロックがあるので消しません → ${at.slice(0, 8).join(', ')}`); else ev.push({ type: 'var_delete', varId: id, varName: n, varType: type, isLocal: !t.isStage, isCloud: false });
    }
    if (ev.length) { host.push(keyOf(t), ev); host.journal({ ai: 1, who: 'AI', sprite: t.isStage ? 'Stage' : t.name, text: 'データを削除: ' + ev.map(e => e.varName).join(', ').slice(0, 200) }); }
    return [ev.length ? `消しました: ${ev.map(e => e.varName).join(', ')}` : '', ...no].filter(Boolean).join('\n') || '名前がありません。';
  }
  if (name === 'set_data') {
    const stage = json.targets.find(x => x.isStage), t = a.sprite ? findSprite(json, a.sprite) : stage, L = Array.isArray(a.value), k = L ? 'lists' : 'variables', f = [t, stage].map(q => [q, Object.entries(q[k] || {}).find(([, v]) => v[0] === a.name)]).find(x => x[1]);
    if (!f) throw new CodeError(`${L ? 'リスト' : '変数'}「${a.name}」がありません`);
    const one1 = (v) => typeof v === 'number' || typeof v === 'boolean' ? v : String(v ?? '').slice(0, 10000); if (L && a.value.length > 5e6) throw new CodeError('一度に入れられるのは500万個までです。分けて入れてください');
    host.push(keyOf(f[0]), [{ type: 'vm', k: 'var_val', items: [{ t: keyOf(f[0]), id: f[1][0], n: a.name, ty: L ? 'list' : '', v: L ? a.value.map(one1) : one1(a.value) }] }]);
    return L ? `${a.name} に${a.value.length}個入れました` : `${a.name} = ${JSON.stringify(one1(a.value))}`;
  }
  if (name === 'undo') {
    const list = a.to != null ? host.undo.filter(x => (x.n || 0) >= Number(a.to)).reverse() : host.undo.slice(-1); if (!list.length) return a.to != null ? 'その番号の編集は、残っていません。history で確かめてください。' : '元に戻せるAIの編集はありません。';
    const out = [];
    for (const u of list) {
      const { json, note } = out.length ? await host.load() : { json: J0 }; if (note) { out.push('途中で止めました: ' + note); break; }
      const t = findSprite(json, u.t), cx = cxOf(t), all = new Map(scripts(cx).map(s => [s.id, s])), bad = u.xs.find(x => x.after != null && (!all.get(x.root) || print(all.get(x.root).chain) !== x.after));
      if (bad) { out.push(`[${u.n || ''}] #${bad.root} は、AIの編集のあとに変えられているので、ここで止めました。${all.get(bad.root) ? '変わった行（- AIが書いた内容 / + 今）:\n' + diffText(bad.after, print(all.get(bad.root).chain)) : '（スクリプトがなくなっています）'}`); if (out.length === 1) throw new CodeError(out[0]); break; }
      const back = u.xs.filter(x => { if (x.before == null) return false; try { return parse(x.before).length === 1; } catch { return false; } }), items = back.flatMap(x => { const p = parse(x.before); if (x.after != null) p[0].id = x.root; return p; });
      const r = items.length ? planWrite(cx, items) : { ev: [], done: [] };
      r.done.forEach((d, i) => { const x = back[i]; for (const v of host.undo) if (v !== u) for (const y of v.xs) if (y.root === x.root || (x.was && y.root === x.was)) y.root = d.root; });   // さらに前へ戻せるように、IDを付け替える
      for (const x of u.xs) if (x.before == null) { r.ev.push(del(cx, x.root)); r.done.push({ root: x.root, before: x.after, after: null }); }
      const m = await apply(t, r, 'undo'); host.undo.splice(host.undo.indexOf(u), 1); host.saveUndo();
      out.push(`${u.n ? '[' + u.n + '] ' : ''}元に戻しました。\n${m}`);
    }
    return out.join('\n');
  }
  throw new CodeError('その機能はありません: ' + name);
}
function usesProc(v, pc) { if (!v || typeof v !== 'object') return false; if (v.op === 'procedures_call' && v.proc === pc) return true; return Object.values(v).some(x => usesProc(x, pc)); }
export const _test = { parse, print, scripts, context, planWrite };
