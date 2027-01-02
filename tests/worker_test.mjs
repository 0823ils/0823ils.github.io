// Worker のログイン・評価・CSV の確認（Node 22.13 以上）: node tests/worker_test.mjs
// D1 の代わりに node:sqlite、Scratch の代わりに作り物の返事を使う。外とは通信しない
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync('worker/schema.sql', 'utf8'));
const DB = { prepare(sql) {
  let args = [];
  const api = {
    bind(...a) { args = a; return api; },
    async first() { return db.prepare(sql).get(...args) ?? null; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  };
  return api;
}, async batch(l) { const out = []; for (const x of l) out.push(await x.run()); return out; } };
const SECRET = 'test-secret';
const env = { DB, SESSION_SECRET: SECRET, ALLOWED_ORIGINS: 'http://localhost', ADMIN_USERS: 'Boss', AUTH_PROJECT_ID: '1' };
const AUTHORS = { 500: 10, 600: 20 };
globalThis.fetch = async u => {
  const m = String(u).match(/\/projects\/(\d+)$/);
  return new Response(m && AUTHORS[m[1]] ? JSON.stringify({ author: { id: AUTHORS[m[1]] } }) : '{}', { status: m && AUTHORS[m[1]] ? 200 : 404 });
};
globalThis.setInterval = () => 0;   // 見張りのタイマーで終わらなくなるのを防ぐ
const worker = (await import('../worker/src/index.js')).default;

const b64 = b => Buffer.from(b).toString('base64url');
async function token(p) {
  const body = b64(JSON.stringify(p));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return body + '.' + b64(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))));
}
async function call(method, path, { body, tok, ip } = {}) {
  const headers = { Origin: 'http://localhost' };
  if (tok) headers.Authorization = 'Bearer ' + tok;
  if (ip) headers['CF-Connecting-IP'] = ip;
  const r = await worker.fetch(new Request('http://x' + path, { method, headers, body: body && JSON.stringify(body) }), env, { waitUntil() {} });
  const text = await r.text();
  return { status: r.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}
const DAY = 86400000, now = Date.now();
const user = (uid, u, more = {}) => token({ uid, u, exp: now + 10 * DAY, first: now - 20 * DAY, ...more });

// 評価: 自分の作品と、つないだアカウントの作品にはつけられない
const alice = await user(10, 'Alice'), sub = await user(20, 'AliceSub'), other = await user(30, 'tom');
assert.equal((await call('PUT', '/api/ratings/500', { tok: alice, body: { score: 5 } })).json.error, 'own_project');
assert.equal((await call('PUT', '/api/ratings/500', { tok: sub, body: { score: 5 } })).status, 200, 'つながっていなければ評価できる');
assert.equal((await call('PUT', '/api/ratings/500', { tok: await user(20, 'AliceSub', { g: [10, 20] }), body: { score: 5 } })).json.error, 'own_project');
db.exec(readFileSync('homeserver/chat-host/migrate_scratchlink4.sql', 'utf8'));
db.prepare('INSERT INTO sub_accounts VALUES (?,?,?,?,?,?,?)').run('alicesub', 20, 'AliceSub', 'alice', 10, 'Alice', now);
assert.equal((await call('PUT', '/api/ratings/500', { tok: sub, body: { score: 5 } })).json.error, 'own_project');
assert.equal((await call('PUT', '/api/ratings/600', { tok: alice, body: { score: 5 } })).json.error, 'own_project', '本垢からサブ垢へも不可');
assert.equal((await call('PUT', '/api/ratings/500', { tok: other, body: { score: 4 } })).status, 200);

// CSV は管理者だけ
assert.equal((await call('GET', '/api/ratings.csv')).status, 401);
assert.equal((await call('GET', '/api/ratings.csv', { tok: other })).status, 403);
const csv = await call('GET', '/api/ratings.csv', { tok: await user(1, 'Boss') });
assert.equal(csv.status, 200);
assert.ok(csv.text.split('\r\n').length === 4 && csv.text.includes('"tom"') && !csv.text.includes('\\r'), csv.text);

// 項目別: 全体の★が先。一部だけでもよく、あとから変えたり消したりできる。全体を取り消すと、一緒に消える
const asp = (tok, body) => call('PUT', '/api/ratings/500/aspects', { tok, body });
const jerry = await user(40, 'Jerry');
assert.equal((await call('PUT', '/api/ratings/500/aspects', { body: { draw: 5 } })).status, 401);
assert.equal((await asp(jerry, { draw: 5 })).json.error, 'rate_first');
for (const bad of [{}, { draw: 6 }, { draw: '5' }, { other: 3 }]) assert.equal((await asp(other, bad)).status, 400, JSON.stringify(bad));
assert.deepEqual((await asp(other, { draw: 5, idea: 3 })).json.aspects.draw, { avg: 5, count: 1, mine: 5 });
await call('PUT', '/api/ratings/500', { tok: jerry, body: { score: 3 } });
const two = (await asp(jerry, { draw: 4 })).json.aspects;
assert.deepEqual([two.draw, two.idea, two.speed], [{ avg: 4.5, count: 2, mine: 4 }, { avg: 3, count: 1, mine: null }, { avg: 0, count: 0, mine: null }]);
assert.equal((await asp(other, { idea: null })).json.aspects.idea.count, 0);
assert.equal((await call('GET', '/api/ratings/detail?id=500')).json.aspects.draw.avg, 4.5, 'ログインしていなくても平均は見える');
env.EXPORT_TOKEN = 'export-token-for-test';
assert.deepEqual((await call('GET', '/api/ratings/export', { tok: env.EXPORT_TOKEN })).json.aspects, [[500, 30, 5, null, null, null], [500, 40, 4, null, null, null]]);
await call('DELETE', '/api/ratings/500', { tok: jerry });
assert.equal((await call('GET', '/api/ratings/detail?id=500')).json.aspects.draw.count, 1);

// ログインの延長
const ext = await call('POST', '/api/auth/refresh', { tok: alice });
assert.ok(ext.status === 200 && ext.json.expires_at > now + 29 * DAY && ext.json.id === 10);
assert.equal((await call('GET', '/api/saves', { tok: ext.json.token })).status, 200);
const capped = await call('POST', '/api/auth/refresh', { tok: await user(10, 'Alice', { first: now - 165 * DAY }) });
assert.ok(capped.json.expires_at <= now + 15 * DAY + 1000, '最初のログインから180日まで');
assert.equal((await call('POST', '/api/auth/refresh', { tok: await user(10, 'Alice', { first: now - 175 * DAY }) })).status, 403);
assert.equal((await call('POST', '/api/auth/refresh', { tok: await token({ uid: 10, u: 'Alice', exp: now + 5 * DAY }) })).status, 200, '前の版のトークン');
assert.equal((await call('POST', '/api/auth/refresh')).status, 401);

// 切り替えたあとのトークンは、つながりを覚えている
const sw = await call('POST', '/api/scratchlink/subs/switch', { tok: alice, body: { name: 'alicesub' } });
assert.equal(sw.status, 200, sw.text);
assert.deepEqual(JSON.parse(Buffer.from(sw.json.token.split('.')[0], 'base64url')).g.sort(), [10, 20]);

// コードの発行: 1つの接続元から出しすぎると止まるが、ほかの接続元の本人は発行できる
const start = ip => call('POST', '/api/auth/start', { ip, body: { username: 'victim', verifier: 'a'.repeat(43) } });
for (let i = 0; i < 10; i++) assert.equal((await start('1.1.1.1')).status, 200);
assert.equal((await start('1.1.1.1')).status, 429);
assert.equal((await start('2.2.2.2')).status, 200);
console.log('PASS worker');
