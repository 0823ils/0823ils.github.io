// 進捗の通知（homeserver/chat-host/progress-nudge.mjs）の確認（Node 22.13 以上）: node tests/nudge_test.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { dueThreads, runNudge, nudgePayload, startProgressNudge } from '../homeserver/chat-host/progress-nudge.mjs';

const DAY = 86400000, now = Date.UTC(2027, 0, 20, 8);   // 日本時間 17:00
const schema = readFileSync('worker/schema.sql', 'utf8');
const db = new DatabaseSync(':memory:');
assert.deepEqual(dueThreads(db, now), [], '表がまだないサーバーでも落ちない');
db.exec(schema);
db.exec('CREATE TABLE notif_room_mute (username TEXT, room TEXT, PRIMARY KEY (username, room))');
const th = db.prepare('INSERT INTO progress_threads (id, user_id, username, title, created_at, last_update_at, deleted) VALUES (?, ?, ?, ?, ?, ?, ?)');
const sub = name => db.prepare('INSERT INTO push_subs (endpoint, username, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)').run('https://fcm.googleapis.com/' + name, name, 'p', 'a', 0);
['ann', 'bob', 'cat', 'dan', 'eve', 'gus'].forEach(sub);
th.run(1, 1, 'Ann', '3DCity', now - 8 * DAY, 0, 0);               // 8日前から → 知らせる
th.run(2, 1, 'Ann', '古いほう', now - 12 * DAY, 0, 0);             // 同じ人の2つ目 → 1通にまとめる
th.run(3, 2, 'Bob', '更新した', now - 30 * DAY, now - 2 * DAY, 0);  // 最近更新した
th.run(4, 3, 'Cat', '昔のまま', now - 60 * DAY, 0, 0);             // 古すぎる
th.run(5, 4, 'Dan', '通知オフ', now - 9 * DAY, 0, 0);
db.prepare("INSERT INTO notif_room_mute VALUES ('dan', 'progress')").run();
th.run(6, 5, 'Eve', '話している', now - 9 * DAY, 0, 0);            // 部屋で本人が発言している
db.prepare("INSERT INTO chat_messages (user_id, username, content, created_at, room) VALUES (5, 'Eve', 'x', ?, 'pg6')").run(now - DAY);
th.run(7, 6, 'Fay', '端末の登録なし', now - 9 * DAY, 0, 0);
th.run(8, 7, 'Gus', '消した', now - 9 * DAY, 0, 1);
assert.deepEqual(dueThreads(db, now).map(r => r.id), [1]);

const sent = [], ok = async (s, p) => { sent.push([s.endpoint.split('/').pop(), p]); return 201; };
assert.equal(await runNudge(db, ok, now + 6 * 3600000), 0, '夜には送らない');
assert.equal(await runNudge(db, async () => 500, now), 0, '届かなければ、送ったことにしない');
assert.equal(await runNudge(db, ok, now), 1);
assert.equal(sent[0][0], 'ann');
assert.deepEqual([sent[0][1].title, sent[0][1].url], ['「3DCity」その後どう？', 'https://0823ils.github.io/?m=c&room=pg1']);
assert.equal(await runNudge(db, ok, now + 3600000), 0, '同じ人には続けて送らない');
assert.equal(await runNudge(db, ok, now + 3 * DAY + 3600000), 1, '2つ目の作品は、3日たってから');
assert.equal(sent[1][1].url, 'https://0823ils.github.io/?m=c&room=pg2');
await runNudge(db, ok, now + 7 * DAY);
assert.deepEqual(sent.slice(2).map(x => x[0]).sort(), ['bob', 'eve'], '同じ止まり方では、もう送らない（ほかの人の番）');
db.prepare('UPDATE progress_threads SET last_update_at = ? WHERE id = 1').run(now + DAY);
assert.deepEqual(dueThreads(db, now + 9 * DAY).map(r => r.id).includes(1), true, '更新してからまた1週間止まったら、もう一度');
await runNudge(db, async () => 410, now + 9 * DAY);
assert.equal(db.prepare("SELECT COUNT(*) AS c FROM push_subs WHERE username = 'ann'").get().c, 0, '使われていない端末は消す');
assert.ok(nudgePayload({ id: 1, title: 'あ'.repeat(60) }).title.length < 45);

// サーバーと同じ置き方で起動する
const dir = mkdtempSync(path.join(tmpdir(), 'nudge-'));
assert.match((await startProgressNudge({}, dir)).state, /見つかりません/);
mkdirSync(path.join(dir, 'data')); mkdirSync(path.join(dir, 'worker'));
new DatabaseSync(path.join(dir, 'data/chat.db')).exec(schema);
assert.match((await startProgressNudge({}, dir)).state, /鍵/);
writeFileSync(path.join(dir, 'vapid.json'), JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y', d: 'd' }));
copyFileSync('worker/src/push.js', path.join(dir, 'worker/push.js'));
writeFileSync(path.join(dir, 'worker/package.json'), '{"type":"module"}');
const run = await startProgressNudge({}, dir);
assert.equal(run.state, '動いています');
await run.tick(); run.close();
assert.match((await startProgressNudge({ PROGRESS_NUDGE: '0' }, dir)).state, /止めて/);

// 共同編集のサーバーは、この部品がなくても動く
const host = path.join(dir, 'host'); mkdirSync(host);
for (const f of ['collab.mjs', 'collab-ai.mjs', 'sb3pack.mjs']) copyFileSync('homeserver/chat-host/' + f, path.join(host, f));
const { createCollabHub } = await import(path.join(host, 'collab.mjs'));
const hub = createCollabHub({ env: { SESSION_SECRET: 's', COLLAB_SCAN: '0', COLLAB_BOT: '0' } });
await new Promise(r => setTimeout(r, 300));
hub.close();
rmSync(dir, { recursive: true, force: true });
console.log('PASS progress-nudge');
process.exit(0);
