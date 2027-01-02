// 「どっちがすごい？」の集計（homeserver/chat-host/duel.mjs）の確認（Node 22.13 以上）: node tests/duel_test.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHmac } from 'node:crypto';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { createDuel, strengths, jstDay } from '../homeserver/chat-host/duel.mjs';
import { createCollabHub } from '../homeserver/chat-host/collab.mjs';

// 強さ: 強い相手に勝ったほうが上。1勝だけでは、たくさん勝った作品を抜けない
const p = strengths([[1, 2], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [5, 4]]);
assert.ok(p.get(1) > p.get(2) && p.get(2) > p.get(3) && p.get(1) > p.get(5));
assert.ok(strengths([[1, 2]]).get(1) < 3, '1勝で極端な強さにならない');

const dir = mkdtempSync(path.join(tmpdir(), 'duel-'));
let t = Date.UTC(2027, 0, 2, 3);   // 日本時間 1/2 12:00
const today = jstDay(t);
assert.equal(today, 20270102);
const d = await createDuel({}, { dir, now: () => t, author: async id => id === 404 ? '' : id === 77 ? 'ann' : 'someone' });
const dev = n => String(n).padStart(32, '0');

assert.deepEqual(d.vote({ a: 2, b: 1, pick: 2, day: today }, 'ann')[1], { counted: true, a: 1, b: 0 });
assert.deepEqual(d.vote({ a: 1, b: 2, pick: 1, day: today, dev: dev(1) }, '', '1.1.1.1')[1], { counted: false, a: 1, b: 1 }, 'ログインなしは、みんなの選択だけに入る');
assert.deepEqual(d.vote({ a: 1, b: 2, pick: 2, day: today, dev: dev(1) }, '', '1.1.1.1')[1], { counted: false, a: 1, b: 1 }, '同じ人の2回目は数えない');
assert.deepEqual(d.vote({ a: 1, b: 2, pick: 2, day: 0, dev: dev(9) }, '')[1], { counted: false, a: 0, b: 0 }, '自由に選ぶときは、ログインした人だけ');
for (const bad of [null, {}, { a: 1, b: 1, pick: 1 }, { a: 1, b: 2, pick: 3 }, { a: '1', b: 2, pick: 2 }, { a: 1, b: -2, pick: 1 }]) assert.equal(d.vote(bad, 'ann')[0], 400);
assert.equal(d.vote({ a: 1, b: 2, pick: 1, day: 20270101 }, 'bob')[0], 400, '昔の日付には入れられない');
assert.deepEqual(d.list(today).pairs, [[1, 2, 1, 1]]);
assert.deepEqual(d.list(today).ranks, [], '対戦が少ないうちは出さない');

// 自分の作品・ない作品に入れた票は、ランキングに入らない
d.vote({ a: 77, b: 3, pick: 77, day: 0 }, 'ann'); await d.last;
d.vote({ a: 404, b: 3, pick: 404, day: 0 }, 'bob'); await d.last;
assert.equal(d.list(0).votes, 1);
// 1人が同じ作品ばかり勝たせても、1日5勝まで。1人だけの票では、ランキングに出ない
for (let i = 0; i < 20; i++) d.vote({ a: 500, b: 600 + i, pick: 500, day: 0 }, 'cat');
await d.last;
assert.equal(d.list(0).votes, 6);
assert.equal(d.list(0).ranks.length, 0);
d.vote({ a: 500, b: 700, pick: 500, day: 0 }, 'bob'); await d.last;
const top = d.list(0).ranks;
assert.deepEqual([top.length, top[0].id, top[0].win, top[0].lose], [1, 500, 6, 0]);
assert.ok(top[0].s > 60 && top[0].s < 100);
// 1つの接続元から、端末の番号を変えて何度も入れられない
let n = 0; for (let i = 100; i < 160; i++) if (d.vote({ a: 1, b: 2, pick: 1, day: today, dev: dev(i) }, '', '9.9.9.9')[0] === 200) n++;
assert.equal(n, 20);
for (let i = 0; i < 250; i++) d.vote({ a: 1, b: 1000 + i, pick: 1000 + i, day: 0 }, 'dan');
assert.equal(d.vote({ a: 1, b: 5000, pick: 1, day: 0 }, 'dan')[0], 429);
t = Date.UTC(2027, 0, 2, 15, 5);   // 日付が変わって5分
assert.equal(d.vote({ a: 8, b: 9, pick: 8, day: 20270102 }, 'eve')[0], 200);
d.close();

// 本物と同じ道（/api/collab/duel）で、ログインの署名も確かめる
const hubDir = mkdtempSync(path.join(tmpdir(), 'hub-'));
const hub = createCollabHub({ env: { SESSION_SECRET: 'sec', COLLAB_SCAN: '0', COLLAB_BOT: '0' }, dir: path.join(hubDir, 'rooms'), duel: { dir: hubDir, author: async () => 'x' } });
const srv = http.createServer((req, res) => hub.handle(req, res, new URL(req.url, 'http://x'), '', { cors: () => ({ 'Access-Control-Allow-Origin': '*' }) }));
await new Promise(r => srv.listen(0, r)); await new Promise(r => setTimeout(r, 300));
const u = `http://127.0.0.1:${srv.address().port}/api/collab/`;
const body = Buffer.from(JSON.stringify({ uid: 1, u: 'Ann', exp: Date.now() + 1e6 })).toString('base64url');
const tok = body + '.' + createHmac('sha256', 'sec').update(body).digest('base64url');
const post = b => fetch(u + 'duel', { method: 'POST', body: JSON.stringify(b) }).then(async r => [r.status, await r.json()]);
assert.deepEqual(await post({ a: 1, b: 2, pick: 1, day: 0, tok }), [200, { counted: true, a: 0, b: 0 }]);
assert.deepEqual(await post({ a: 1, b: 3, pick: 1, day: 0, tok: body + '.bad' }), [200, { counted: false, a: 0, b: 0 }], '署名がちがう人は、ログインしていない扱い');
assert.equal((await fetch(u + 'duel?day=1').then(r => r.json())).votes, 1);
assert.equal((await fetch(u + 'version').then(r => r.json())).duel, '動いています');
srv.close(); hub.close();
rmSync(dir, { recursive: true, force: true }); rmSync(hubDir, { recursive: true, force: true });
console.log('PASS duel');
process.exit(0);
