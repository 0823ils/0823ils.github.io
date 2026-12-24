// 共同編集の部屋: 一度入ったことのある部屋のチャットだけ、通知（ベル・未読数・端末への通知）を出すようにする。
// 使い方（そのあと再起動）:  node patch_co_visit.mjs ~/Downloads/twc-chat-host
// 変更するのは worker/index.js だけ。控えは .bak-covisit。何度流しても安全。1か所でも合わなければ、何も変えずに止まる。
import fs from 'node:fs';
import path from 'node:path';
const arg = process.argv[2] || '.';
const p = arg.endsWith('.js') ? arg : path.join(path.resolve(arg), 'worker/index.js');
if (!fs.existsSync(p)) { console.error('ありません:', p); process.exit(1); }
let s = fs.readFileSync(p, 'utf8');
if (s.includes('CO_VISIT_V1')) { console.log('すでに変更済み'); process.exit(0); }
const bad = [];
function rep(a, b, what, n = 1) { const c = s.split(a).length - 1; if (c !== n) { bad.push(`${what}（${c}か所）`); return; } s = s.split(a).join(b); }

// 1) 通知の対象: 共同編集の部屋は、入ったことのある部屋だけ
rep("    AND NOT (n.room GLOB 'co*' AND LENGTH(n.room) >= 8)`", "    AND (NOT (n.room GLOB 'co*' AND LENGTH(n.room) >= 8) OR EXISTS (SELECT 1 FROM notif_co_rooms c WHERE c.username = n.to_username AND c.room = n.room))`", 'NOTIF_VISIBLE');
rep("    AND NOT (m.room GLOB 'co*' AND LENGTH(m.room) >= 8)`", "    AND (NOT (m.room GLOB 'co*' AND LENGTH(m.room) >= 8) OR EXISTS (SELECT 1 FROM notif_co_rooms c WHERE c.username = ? AND c.room = m.room))`", 'NOTIF_MSG_WHERE');
rep('bind(me, me, me, ', 'bind(me, me, me, me, ', '未読数・一覧の引数', 3);
rep('bind(body.upto, me, me, me, body.room', 'bind(body.upto, me, me, me, me, body.room', '既読の引数');
// 2) 表（はじめてのときは、これまでに発言した人を、その部屋に入ったことのある人として入れる）
rep("PRIMARY KEY (username, room))').run();\n  muteReady = true;\n", "PRIMARY KEY (username, room))').run();\n  await coVisitInit(env);\n  muteReady = true;\n", 'muteInit');
rep('async function mutedRooms(env, me) {', `// ---- 共同編集の部屋の通知（CO_VISIT_V1）----
//   POST /api/chat/co-visit { room, title?, on?: true|false, left?: true } -> { ok }   (要ログイン)
//     部屋に入ったとき・入っている間（40秒おき）に送る。入っている間は、端末への通知を送らない。left: 部屋を出た / on:false: 通知をやめる
const CO_ROOM_RE = /^co[a-z0-9]{6,16}$/;
const CO_ACTIVE_MS = 100 * 1000;
async function coVisitInit(env) {
  const had = await env.DB.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'notif_co_rooms'").first();
  if (had) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS notif_co_rooms (username TEXT NOT NULL, room TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', joined_at INTEGER NOT NULL DEFAULT 0, active_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (username, room))").run();
  await env.DB.batch([
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_notif_co_rooms_room ON notif_co_rooms (room)'),
    env.DB.prepare("INSERT OR IGNORE INTO notif_co_rooms (username, room, joined_at) SELECT lower(username), room, MIN(created_at) FROM chat_messages WHERE room GLOB 'co*' AND LENGTH(room) >= 8 GROUP BY lower(username), room"),
    // 今までの発言は、読んだことにする（まとめて未読にならないように）
    env.DB.prepare('INSERT INTO notif_room_seen (username, room, seen_id) SELECT c.username, c.room, COALESCE((SELECT MAX(m.id) FROM chat_messages m WHERE m.room = c.room), 0) FROM notif_co_rooms c WHERE true ON CONFLICT(username, room) DO UPDATE SET seen_id = MAX(seen_id, excluded.seen_id)'),
  ]);
}
async function coVisit(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const me = user.u.toLowerCase(), room = body && body.room;
  if (typeof room !== 'string' || !CO_ROOM_RE.test(room)) throw new HttpError(400, 'bad_room');
  await muteInit(env);
  if (body.on === false) {
    await env.DB.prepare('DELETE FROM notif_co_rooms WHERE username = ? AND room = ?').bind(me, room).run();
    return json({ ok: true });
  }
  if (body.left === true) {
    await env.DB.prepare('UPDATE notif_co_rooms SET active_at = 0 WHERE username = ? AND room = ?').bind(me, room).run();
    return json({ ok: true });
  }
  const title = typeof body.title === 'string' ? body.title.replace(/\\s+/g, ' ').trim().slice(0, 60) : '', now = Date.now();
  const old = await env.DB.prepare('SELECT 1 AS x FROM notif_co_rooms WHERE username = ? AND room = ?').bind(me, room).first();
  if (!old) {   // はじめて入った部屋: 昔の発言は、読んだことにする
    const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM notif_co_rooms WHERE username = ?').bind(me).first();
    if (n && n.c >= 300) await env.DB.prepare('DELETE FROM notif_co_rooms WHERE username = ? AND room IN (SELECT room FROM notif_co_rooms WHERE username = ? ORDER BY MAX(joined_at, active_at) LIMIT 50)').bind(me, me).run();
    await env.DB.prepare('INSERT INTO notif_room_seen (username, room, seen_id) VALUES (?, ?, (SELECT COALESCE(MAX(id), 0) FROM chat_messages WHERE room = ?)) ON CONFLICT(username, room) DO UPDATE SET seen_id = MAX(seen_id, excluded.seen_id)').bind(me, room, room).run();
  }
  await env.DB.prepare("INSERT INTO notif_co_rooms (username, room, title, joined_at, active_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(username, room) DO UPDATE SET active_at = excluded.active_at, title = CASE WHEN excluded.title != '' THEN excluded.title ELSE title END").bind(me, room, title, now, now).run();
  return json({ ok: true });
}
// 入ったことのある部屋ごとの、読んでいないチャットの数（通知オフの部屋は除く。最大99）。{ 部屋: 数 }。0の部屋も入れる
async function coUnread(env, me) {
  await muteInit(env);
  const r = await env.DB.prepare(
    \`SELECT c.room AS room, (SELECT COUNT(*) FROM (SELECT 1 FROM chat_messages m WHERE m.room = c.room AND m.deleted = 0 AND m.hidden = 0 AND lower(m.username) != c.username
        AND m.id > COALESCE((SELECT s.seen_id FROM notif_room_seen s WHERE s.username = c.username AND s.room = c.room), 0) LIMIT 99)) AS n
       FROM notif_co_rooms c WHERE c.username = ? AND NOT EXISTS (SELECT 1 FROM notif_room_mute z WHERE z.username = c.username AND z.room = c.room)\`
  ).bind(me).all();
  const out = {};
  for (const x of r.results) out[x.room] = x.n;
  return out;
}
async function mutedRooms(env, me) {`, 'mutedRooms');
rep("  if (path === '/api/notifications/count' && method === 'GET')", "  if (path === '/api/chat/co-visit' && method === 'POST') return coVisit(request, env);\n  if (path === '/api/notifications/count' && method === 'GET')", 'ルート');
rep("  const ex = typeof room === 'string' && CHAT_ROOMS.includes(room) ? room : '';", "  const ex = typeof room === 'string' && (CHAT_ROOMS.includes(room) || CO_ROOM_RE.test(room)) ? room : '';", '見ている部屋');
rep("typeof body.room === 'string' && CHAT_ROOMS.includes(body.room) && Number.isInteger(body.upto)", "typeof body.room === 'string' && (CHAT_ROOMS.includes(body.room) || CO_ROOM_RE.test(body.room)) && Number.isInteger(body.upto)", '部屋の既読');
rep("      env.DB.prepare(`UPDATE notif_prefs SET all_seen_id = ${LATEST} WHERE username = ?`).bind(me),\n", "      env.DB.prepare(`UPDATE notif_prefs SET all_seen_id = ${LATEST} WHERE username = ?`).bind(me),\n      env.DB.prepare(`INSERT INTO notif_room_seen (username, room, seen_id) SELECT username, room, ${LATEST} FROM notif_co_rooms WHERE username = ? ON CONFLICT(username, room) DO UPDATE SET seen_id = MAX(seen_id, excluded.seen_id)`).bind(me),\n", 'すべて既読');
rep('  } else if (body.all === true) {\n', '  } else if (body.all === true) {\n    await muteInit(env);\n', 'すべて既読の準備');
// 3) 一覧に、部屋の名前を添える
rep('  return json({ items, unread: await unreadCount(env, user, prefs), mode: prefs.mode, muted: mu });', `  if (items.some(x => CO_ROOM_RE.test(x.room))) {
    const t = {};
    for (const x of (await env.DB.prepare('SELECT room, title FROM notif_co_rooms WHERE username = ?').bind(me).all()).results) t[x.room] = x.title;
    for (const x of items) if (CO_ROOM_RE.test(x.room)) x.room_title = t[x.room] || '';
  }
  return json({ items, unread: await unreadCount(env, user, prefs), mode: prefs.mode, muted: mu });`, '通知の一覧');
rep('out.by_room = await unreadByRoom(env, user); }', 'out.by_room = await unreadByRoom(env, user); out.co = await coUnread(env, String(user.u).toLowerCase()); }', '未読の確認');
// 4) 返信・メンションの通知: 入ったことのある人にだけ
const oldClear = s.match(/\n  if \(\/\^co\[a-z0-9\]\{6,16\}\$\/\.test\(room\)\) targets\.clear\(\);[^\n]*/);
if (oldClear) s = s.replace(oldClear[0], () => '');
rep('  targets.delete(me);\n', `  targets.delete(me);
  if (CO_ROOM_RE.test(room) && targets.size) {   // 共同編集の部屋: 入ったことのある人にだけ通知する
    await muteInit(env);
    const v = new Set((await env.DB.prepare('SELECT username FROM notif_co_rooms WHERE room = ?').bind(room).all()).results.map(x => x.username));
    for (const k of [...targets.keys()]) if (!v.has(k)) targets.delete(k);
  }
`, 'メンションの対象');
// 5) 端末への通知: 入ったことがあって、今その部屋にいない人にだけ
rep("  const names = targets ? [...targets.keys()] : [];\n  const jobs = [];", `  const co = CO_ROOM_RE.test(room);
  let coTitle = '';
  if (co) {
    await muteInit(env);
    const rows = (await env.DB.prepare('SELECT username, title, active_at FROM notif_co_rooms WHERE room = ?').bind(room).all()).results;
    const here = new Set(rows.filter(x => Date.now() - x.active_at < CO_ACTIVE_MS).map(x => x.username));
    targets = new Map([...(targets || [])].filter(([k]) => !here.has(k)));
    for (const x of rows) if (x.title) coTitle = x.title;
  }
  const CO_ONLY = co ? \` AND EXISTS (SELECT 1 FROM notif_co_rooms c WHERE c.username = s.username AND c.room = ? AND c.active_at < \${Date.now() - CO_ACTIVE_MS})\` : '';
  const names = targets ? [...targets.keys()] : [];
  const jobs = [];`, 'notifyPush');
rep("COALESCE(p.mode, 'all') = 'all'${MUTED.replace('SUBJ', 's.username')}\n", "COALESCE(p.mode, 'all') = 'all'${MUTED.replace('SUBJ', 's.username')}${CO_ONLY}\n", '送り先');
rep('    ).bind(...skip, room).all();', '    ).bind(...skip, room, ...(co ? [room] : [])).all();', '送り先の引数');
rep("(ROOM_LABELS[room] || room) + '）';", "(co ? '共同編集' + (coTitle ? ': ' + coTitle : '') : ROOM_LABELS[room] || room) + '）';", '通知の部屋名');
rep("      url: '/?m=c&room=' + encodeURIComponent(room),\n      // 通常の", "      url: co ? '/?m=c&room=collab&join=' + room.slice(2) : '/?m=c&room=' + encodeURIComponent(room),\n      // 通常の", '通知のURL');

if (bad.length) { console.error('変更する場所が合いません。何も変えていません:\n  ' + bad.join('\n  ')); process.exit(1); }
if (!process.argv.includes('--nobak')) fs.copyFileSync(p, p + '.bak-covisit');
fs.writeFileSync(p, s);
console.log('できました。再起動してください:\n  launchctl kickstart -k gui/$(id -u)/com.twc.chathost');
