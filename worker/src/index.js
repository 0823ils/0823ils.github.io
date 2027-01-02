// scratch-TWC API (Cloudflare Workers + D1)
//   POST   /api/auth/start      { username, verifier }  -> { code }   verifier = SHA-256(本人の画面だけが知る秘密)（base64url）
//   POST   /api/auth/verify     { code, secret }        -> { token, username, id, expires_at }   secret = 元の秘密。ハッシュが一致しないと完了できない
//   POST   /api/auth/refresh    (要ログイン) -> { token, username, id, expires_at }   期限を延ばす（最初のログインから180日まで）
//   GET    /api/ratings?ids=1,2,3              -> { ratings: { "1": { avg(RMS), count, mine } } }
//   GET    /api/ratings/ranking                -> { items: [{ id, score, avg(RMS), count }] } 技術力の高い順
//   PUT    /api/ratings/:projectId { score }   -> { avg(RMS), count, mine } (要ログイン。自分の作品・存在しない作品は不可)
//   DELETE /api/ratings/:projectId             -> { avg(RMS), count, mine } (要ログイン)
//   PUT    /api/ratings/:projectId/aspects { draw, speed, idea, code }  -> { aspects }  (要ログイン。1〜5、null で取り消し。先に全体の★が必要)
//   GET    /api/saves                          -> { ids: [新しい順の作品ID] }   (要ログイン)
//   PUT    /api/saves/:projectId               -> { saved: true }              (要ログイン)
//   DELETE /api/saves/:projectId               -> { saved: false }             (要ログイン)
//   POST   /api/applications { kind, target, message } -> { application }      (要ログイン。参加申請)
//   GET    /api/applications/mine              -> { items, is_admin }          (要ログイン)
//   GET    /api/applications/approved-users    -> { users: [{ id, username }], projects: [{ id }] } (公開。収集ツール用。users=ユーザーとして承認、projects=作品として承認)
//   GET    /api/admin/applications?status=pending -> { items }                 (管理者のみ)
//   POST   /api/admin/applications/:id { status } -> { application }           (管理者のみ。approved / rejected / pending)

const SCRATCH_API = 'https://api.scratch.mit.edu';
const CODE_TTL = 10 * 60 * 1000;            // コードの有効期限
const SESSION_TTL = 30 * 24 * 3600 * 1000;  // ログインの有効期間
const CLOCK_SKEW = 2 * 60 * 1000;           // 時計ずれの許容
const MAX_COMMENT_PAGES = 10;               // コメントを遡る最大ページ数(40件/ページ)
const SESSION_MAX = 180 * 24 * 3600 * 1000; // 自動延長できるのは、最初のログインからここまで
// 同一ユーザー名の同時発行数の上限。小さくすると、他人がコードを発行し続けるだけで本人がログインできなくなるので、
// ふだんの制限は発行する側（MAX_CODES_PER_IP）にかけ、こちらはDBを守るための大きめの値にする
const MAX_PENDING_PER_USER = 60;
const MAX_CODES_PER_IP = 10;                // 1つの接続元が10分間に発行できる数
const MAX_IDS = 100;
const MAX_SAVES = 1000;
const MAX_RANKING = 5000;                   // 順位表に載せる作品数の上限
const MAX_PENDING_APPLICATIONS = 10;        // 1ユーザーが同時に出せる未審査の申請数
const MAX_APP_MESSAGE = 300;

class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

let cachedOwner = null; // 認証用プロジェクトの作者名（Worker内でキャッシュ）

import { vapidPublicKey, sendPush, isAllowedEndpoint } from './push.js';
const CTX = new WeakMap();   // リクエストごとの waitUntil（通知を返事の後に送るため）

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let res;
    try {
      CTX.set(request, ctx);
      swStartLoop(env);
      res = await route(request, env);
    } catch (e) {
      if (e instanceof HttpError) res = json({ error: e.code }, e.status);
      else { console.error(e); res = json({ error: 'internal' }, 500); }
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  },
};

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = {
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function readJson(request) {
  try { return await request.json(); } catch { throw new HttpError(400, 'bad_json'); }
}




async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/auth/start' && method === 'POST') return authStart(request, env);
  if (path === '/api/auth/verify' && method === 'POST') return authVerify(request, env);
  if (path === '/api/auth/refresh' && method === 'POST') return authRefresh(request, env);
  if (path === '/api/ratings' && method === 'GET') return getRatings(request, env, url);
  if (path === '/api/ratings/ranking' && method === 'GET') return getRanking(env);
  if (path === '/api/ratings/mine' && method === 'GET') return myRatings(request, env);
  if (path === '/api/ratings/detail' && method === 'GET') return ratingDetail(request, env, url);
  if (path === '/api/scratch/project' && method === 'GET') return scratchProjectInfo(url);
  if (path === '/api/ratings/export' && method === 'GET') return exportRatings(request, env);
  if (path === '/api/ratings.csv' && method === 'GET') return exportRatingsCsv(request, env);

  if (path === '/api/saves' && method === 'GET') return listSaves(request, env);

  const m = path.match(/^\/api\/ratings\/(\d{1,12})$/);
  if (m) {
    const projectId = Number(m[1]);
    if (method === 'PUT') return putRating(request, env, projectId);
    if (method === 'DELETE') return deleteRating(request, env, projectId);
  }
  const ram = path.match(/^\/api\/ratings\/(\d{1,12})\/aspects$/);
  if (ram && method === 'PUT') return putAspects(request, env, Number(ram[1]));
  if (path === '/api/applications' && method === 'POST') return postApplication(request, env);
  if (path === '/api/applications/mine' && method === 'GET') return myApplications(request, env);
  if (path === '/api/applications/approved-users' && method === 'GET') return approvedUsers(env);
  if (path === '/api/admin/applications' && method === 'GET') return adminList(request, env, url);
  const am = path.match(/^\/api\/admin\/applications\/(\d{1,12})$/);
  if (am && method === 'POST') return adminReview(request, env, Number(am[1]));

  const sm = path.match(/^\/api\/saves\/(\d{1,12})$/);
  if (sm) {
    const projectId = Number(sm[1]);
    if (method === 'PUT') return putSave(request, env, projectId);
    if (method === 'DELETE') return deleteSave(request, env, projectId);
  }
  if (path === '/api/chat/presence' && method === 'POST') return chatPresence(request, env);
  if (path === '/api/chat/messages' && method === 'GET') return chatList(request, env, url);
  if (path === '/api/chat/messages' && method === 'POST') return chatPost(request, env);
  if (path === '/api/chat/translate' && method === 'POST') return translateChat(request, env);
  if (path === '/api/chat/translate-text' && method === 'POST') return translateText(request, env);
  if (path === '/api/chat/search' && method === 'GET') return chatSearch(request, env, url);
  const cm = path.match(/^\/api\/chat\/messages\/(\d{1,12})(\/report)?$/);
  if (cm) {
    const id = Number(cm[1]);
    if (cm[2] && method === 'POST') return chatReport(request, env, id);
    if (!cm[2] && method === 'DELETE') return chatDelete(request, env, id);
  }
  const em = path.match(/^\/api\/chat\/messages\/(\d{1,12})\/edit$/);
  if (em && method === 'POST') return chatEdit(request, env, Number(em[1]));
  const rm = path.match(/^\/api\/chat\/messages\/(\d{1,12})\/react$/);
  if (rm && method === 'POST') return chatReact(request, env, Number(rm[1]));
  if (path === '/api/chat/reactions' && method === 'GET') return chatReactions(request, env, url);
  const cam = path.match(/^\/api\/admin\/chat\/messages\/(\d{1,12})$/);
  if (cam && method === 'POST') return chatAdminAction(request, env, Number(cam[1]));
  if (path === '/api/admin/chat/bans' && method === 'POST') return chatAdminBan(request, env);
  if (path.startsWith('/api/chat/guides')) { const gr = gdRoute(request, env, url, path, method); if (gr) return gr; }
  if (path.startsWith('/api/chat/progress/')) { const pr = pgRoute(request, env, path, method); if (pr) return pr; }
  if (path === '/api/chat/videos/start' && method === 'POST') return videoStart(request, env);
  const vm = path.match(/^\/api\/chat\/videos\/([a-f0-9]{32})(\/complete)?$/);
  if (vm && vm[2] && method === 'POST') return videoComplete(request, env, vm[1]);
  if (vm && !vm[2] && method === 'DELETE') return videoDiscard(request, env, vm[1]);
  if (path === '/api/admin/chat/reports' && method === 'GET') return adminReports(request, env);
  if (path === '/api/admin/chat/bans' && method === 'GET') return adminBans(request, env);
  if (path === '/api/chat/latest' && method === 'GET') return chatLatest(request, env);
  if (path === '/api/ranking/weekly' && method === 'GET') return weeklyRanking(env);
  if (path === '/api/ratings/stats' && method === 'POST') return ratingStats(request, env);
  if (path === '/api/genres' && method === 'GET') return genreIds(env, url);
  const gm = path.match(/^\/api\/genres\/project\/(\d{1,12})(?:\/([a-z0-9]{2,12}))?$/);
  if (gm) {
    const projectId = Number(gm[1]);
    if (!gm[2] && method === 'GET') return genreOfProject(request, env, projectId);
    if (gm[2] && method === 'PUT') return genreVote(request, env, projectId, gm[2], true);
    if (gm[2] && method === 'DELETE') return genreVote(request, env, projectId, gm[2], false);
  }
  const um = path.match(/^\/api\/users\/([A-Za-z0-9_-]{3,20})\/profile$/);
  if (um && method === 'GET') return userProfile(env, um[1]);
  if (path === '/api/notifications' && method === 'GET') return notifList(request, env);
  if (path === '/api/chat/co-visit' && method === 'POST') return coVisit(request, env);
  if (path === '/api/notifications/count' && method === 'GET') return notifCount(request, env);
  if (path === '/api/notifications/read' && method === 'POST') return notifRead(request, env);
  if (path === '/api/chat/studio-watch') {
    if (method === 'GET') return swList(request, env);
    if (method === 'POST') return swAdd(request, env);
    if (method === 'PUT') return swUpdate(request, env);
    if (method === 'DELETE') return swRemove(request, env, url);
  }
  if (path === '/api/chat/studio-watch/read' && method === 'POST') return swRead(request, env);
  if (path === '/api/chat/tutorials' && method === 'GET') return tutList(request, env, url);
  if (path === '/api/chat/tutorials' && method === 'POST') return tutAdd(request, env);
  if (path === '/api/chat/tutorials/collect' && method === 'POST') return tutCollectNow(request, env);
  { const m = /^\/api\/chat\/tutorials\/(\d+)\/(report|delete)$/.exec(path); if (m && method === 'POST') return tutAct(request, env, Number(m[1]), m[2]); }
  if (path === '/api/notifications/settings' && method === 'GET') return notifSettingsGet(request, env);
  if (path === '/api/notifications/settings' && method === 'PUT') return notifSettingsPut(request, env);
  if (path === '/api/push/key' && method === 'GET') return pushKey(env);
  if (path === '/api/push/subscribe' && method === 'POST') return pushSubscribe(request, env);
  if (path === '/api/push/unsubscribe' && method === 'POST') return pushUnsubscribe(request, env);
  if (path === '/api/push/test' && method === 'POST') return pushTest(request, env);
  if (path === '/api/scratchlink/mine' && method === 'GET') return slMine(request, env);
  if (path === '/api/scratchlink/notify' && method === 'PUT') return slNotify(request, env);
  if (path === '/api/scratchlink/subs' && method === 'GET') return scSubs(request, env);
  if (path === '/api/scratchlink/subs/start' && method === 'POST') return scSubStart(request, env);
  if (path === '/api/scratchlink/subs/verify' && method === 'POST') return scSubVerify(request, env);
  if (path === '/api/scratchlink/subs/remove' && method === 'POST') return scSubRemove(request, env);
  if (path === '/api/scratchlink/subs/switch' && method === 'POST') return scSwitch(request, env);
  if (path === '/api/cloudsave/register' && method === 'POST') return cvRegister(request, env);
  if (path === '/api/cloudsave/remove' && method === 'POST') return cvRemove(request, env);
  if (path === '/api/cloudsave/history' && method === 'GET') return cvHistory(request, env, url);
  if (path === '/api/cloudsave/rules' && method === 'GET') return cvRules(request, env, url);
  if (path === '/api/cloudsave/rule' && method === 'POST') return cvRuleAdd(request, env);
  if (path === '/api/cloudsave/rule/remove' && method === 'POST') return cvRuleRemove(request, env);
  if (path === '/api/cloudsave/store' && method === 'GET') return cvStore(request, env, url);
  if (path === '/api/cloudsave/ustore' && method === 'GET') return cvUStore(request, env, url);
  if (path === '/api/cloudsave/store/remove' && method === 'POST') return cvStoreRemove(request, env);
  if (path === '/api/home/jobs' && method === 'GET') return homeJobs(request, env);
  if (path === '/api/home/report' && method === 'POST') return homeReport(request, env);

  throw new HttpError(404, 'not_found');
}

// ---------- 認証 ----------

function genCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 紛らわしい文字を除く
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return 'TWC-' + s;
}

// コメントは誰でも読めるので、コードだけではログインを完了できないようにする。
// 本人の画面が作った秘密のSHA-256だけを、start で預かり、verify で元の秘密を確かめる。
async function sha256B64u(text) {
  return b64urlEncode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}
function timingSafeEqualStr(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// 接続元ごとの発行数。Workerのメモリの中だけで数える（IPアドレスは保存しない）
const CODE_BY_IP = new Map();
function countCodeFromIp(ip, now) {
  if (!ip) return;
  if (CODE_BY_IP.size > 5000) for (const [k, v] of CODE_BY_IP) if (now - v.at > CODE_TTL) CODE_BY_IP.delete(k);
  const e = CODE_BY_IP.get(ip);
  if (!e || now - e.at > CODE_TTL) { CODE_BY_IP.set(ip, { at: now, n: 1 }); return; }
  if (e.n >= MAX_CODES_PER_IP) throw new HttpError(429, 'too_many_requests');
  e.n++;
}

async function authStart(request, env) {
  const body = await readJson(request);
  const username = String(body.username || '');
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(username)) throw new HttpError(400, 'bad_username');
  const lower = username.toLowerCase();
  const verifier = String(body.verifier || '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(verifier)) throw new HttpError(400, 'bad_verifier');
  const now = Date.now();
  countCodeFromIp(request.headers.get('CF-Connecting-IP'), now);

  await env.DB.prepare('DELETE FROM auth_challenges WHERE created_at < ?').bind(now - CODE_TTL).run();
  const pending = await env.DB.prepare('SELECT COUNT(*) AS c FROM auth_challenges WHERE username = ?').bind(lower).first();
  if (pending && pending.c >= MAX_PENDING_PER_USER) throw new HttpError(429, 'too_many_requests');

  const code = genCode();
  await env.DB.prepare('INSERT INTO auth_challenges (code, username, created_at, verifier) VALUES (?, ?, ?, ?)')
    .bind(code, lower, now, verifier).run();
  return json({ code, expires_in: CODE_TTL / 1000 });
}

async function scratchJson(url) {
  let r;
  try { r = await fetch(url, { headers: { 'User-Agent': 'scratch-twc/1.0' } }); }
  catch { throw new HttpError(502, 'scratch_unreachable'); }
  if (!r.ok) throw new HttpError(502, 'scratch_error');
  try { return await r.json(); } catch { throw new HttpError(502, 'scratch_error'); }
}

async function getAuthOwner(env) {
  if (cachedOwner) return cachedOwner;
  const pj = await scratchJson(`${SCRATCH_API}/projects/${env.AUTH_PROJECT_ID}`);
  const owner = pj && pj.author && pj.author.username;
  if (!owner) throw new HttpError(502, 'scratch_error');
  cachedOwner = owner;
  return owner;
}

async function findComment(env, owner, usernameLower, code, minTime) {
  for (let page = 0; page < MAX_COMMENT_PAGES; page++) {
    const list = await scratchJson(
      `${SCRATCH_API}/users/${encodeURIComponent(owner)}/projects/${env.AUTH_PROJECT_ID}/comments?limit=40&offset=${page * 40}`
    );
    if (!Array.isArray(list) || list.length === 0) break;
    for (const c of list) {
      if (!c || !c.author || !c.author.username) continue;
      if (c.author.username.toLowerCase() !== usernameLower) continue;
      if (String(c.content || '').toUpperCase().indexOf(code) === -1) continue;
      if (Date.parse(c.created) < minTime) continue;
      return c;
    }
    if (list.length < 40) break;
  }
  return null;
}

async function authVerify(request, env) {
  const body = await readJson(request);
  const code = String(body.code || '').toUpperCase();
  if (!/^TWC-[A-Z2-9]{8}$/.test(code)) throw new HttpError(400, 'bad_code');

  const ch = await env.DB.prepare('SELECT username, created_at, verifier FROM auth_challenges WHERE code = ?').bind(code).first();
  if (!ch) throw new HttpError(404, 'no_challenge');
  if (Date.now() - ch.created_at > CODE_TTL) {
    await env.DB.prepare('DELETE FROM auth_challenges WHERE code = ?').bind(code).run();
    throw new HttpError(410, 'expired');
  }

  // ログインを始めた本人の画面だけが知る秘密。コメントを読んだだけの他人は、これを持っていない
  const secret = String(body.secret || '');
  if (!/^[A-Za-z0-9_-]{22,128}$/.test(secret)) throw new HttpError(403, 'bad_secret');
  if (!ch.verifier || !timingSafeEqualStr(await sha256B64u(secret), ch.verifier)) throw new HttpError(403, 'bad_secret');

  const owner = await getAuthOwner(env);
  const found = await findComment(env, owner, ch.username, code, ch.created_at - CLOCK_SKEW);
  if (!found) throw new HttpError(404, 'comment_not_found');

  // コードは1回使い切り
  await env.DB.prepare('DELETE FROM auth_challenges WHERE code = ?').bind(code).run();

  const expiresAt = Date.now() + SESSION_TTL;
  const token = await signToken({ uid: found.author.id, u: found.author.username, exp: expiresAt, first: Date.now() }, env.SESSION_SECRET);
  return json({ token, username: found.author.username, id: found.author.id, expires_at: expiresAt });
}

// 使っている人のログインを延ばす。盗まれたトークンがずっと使えないよう、最初のログインから SESSION_MAX で打ち切る
async function authRefresh(request, env) {
  const user = await requireUser(request, env);
  const now = Date.now();
  const first = Number(user.first) || user.exp - SESSION_TTL;   // 前の版のトークンには first がない
  const expiresAt = Math.min(now + SESSION_TTL, first + SESSION_MAX);
  if (expiresAt <= user.exp) throw new HttpError(403, 'relogin_required');
  const token = await signToken({ uid: user.uid, u: user.u, exp: expiresAt, first, ...(Array.isArray(user.g) ? { g: user.g } : {}) }, env.SESSION_SECRET);
  return json({ token, username: user.u, id: user.uid, expires_at: expiresAt });
}

// ---------- トークン (HMAC-SHA256) ----------

function b64urlEncode(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(s);
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
async function hmacKey(secret) {
  if (!secret) throw new HttpError(500, 'server_not_configured');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function signToken(payload, secret) {
  const body = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(body));
  return body + '.' + b64urlEncode(new Uint8Array(sig));
}
async function verifyToken(token, secret) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), b64urlDecode(parts[1]), new TextEncoder().encode(parts[0]));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
    if (!payload || !payload.uid || !payload.u || !(payload.exp > Date.now())) return null;
    return payload;
  } catch { return null; }
}

async function getUser(request, env) {
  const h = request.headers.get('Authorization') || '';
  const m = h.match(/^Bearer (.+)$/);
  if (!m) return null;
  return verifyToken(m[1], env.SESSION_SECRET);
}
async function requireUser(request, env) {
  const u = await getUser(request, env);
  if (!u) throw new HttpError(401, 'unauthorized');
  return u;
}

// ---------- 評価 ----------

function summarize(row, mine) {
  const count = row ? row.c : 0;
  // 表示は、つけられた点の普通の平均（順位用のスコアとは別）
  const avg = count ? Number(row.a) || 0 : 0;
  return { avg: Math.round(avg * 100) / 100, count, mine: mine ?? null };
}

async function summaryFor(env, projectId, userId) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS c, AVG(score) AS a FROM ratings WHERE project_id = ?').bind(projectId).first();
  let mine = null;
  if (userId) {
    const r = await env.DB.prepare('SELECT score FROM ratings WHERE project_id = ? AND user_id = ?').bind(projectId, userId).first();
    mine = r ? r.score : null;
  }
  return summarize(row && row.c ? row : null, mine);
}

async function getRatings(request, env, url) {
  const ids = [...new Set(String(url.searchParams.get('ids') || '').split(',')
    .map(s => s.trim()).filter(s => /^\d{1,12}$/.test(s)).map(Number))];
  if (ids.length === 0) return json({ ratings: {} });
  if (ids.length > MAX_IDS) throw new HttpError(400, 'too_many_ids');

  const ph = ids.map(() => '?').join(',');
  const rows = await env.DB.prepare(
    `SELECT project_id, COUNT(*) AS c, AVG(score) AS a FROM ratings WHERE project_id IN (${ph}) GROUP BY project_id`
  ).bind(...ids).all();

  const mineMap = new Map();
  const user = await getUser(request, env);
  if (user) {
    const mr = await env.DB.prepare(
      `SELECT project_id, score FROM ratings WHERE user_id = ? AND project_id IN (${ph})`
    ).bind(user.uid, ...ids).all();
    for (const r of mr.results) mineMap.set(r.project_id, r.score);
  }

  const byId = new Map(rows.results.map(r => [r.project_id, r]));
  const out = {};
  for (const id of ids) out[id] = summarize(byId.get(id) || null, mineMap.get(id));
  return json({ ratings: out });
}

// 作品ページ用：平均・件数・自分の評価と、★1〜5それぞれの人数
async function ratingDetail(request, env, url) {
  const id = String(url.searchParams.get('id') || '');
  if (!/^\d{1,12}$/.test(id)) throw new HttpError(400, 'bad_id');
  const pid = Number(id);
  const rows = await env.DB.prepare('SELECT score, COUNT(*) AS n FROM ratings WHERE project_id = ? GROUP BY score').bind(pid).all();
  const dist = [0, 0, 0, 0, 0];
  let c = 0, sq = 0;
  for (const r of rows.results) {
    if (r.score >= 1 && r.score <= 5) { dist[r.score - 1] = r.n; c += r.n; sq += r.n * r.score * r.score; }
  }
  const user = await getUser(request, env);
  let mine = null;
  if (user) {
    const m = await env.DB.prepare('SELECT score FROM ratings WHERE project_id = ? AND user_id = ?').bind(pid, user.uid).first();
    mine = m ? m.score : null;
  }
  return json({ ...summarize(c ? { c, a: sq / c } : null, mine), dist, aspects: await aspectSummary(env, pid, user ? user.uid : 0) });
}

// 作品の「使い方」「メモとクレジット」を Scratch から取って返す（ブラウザから直接取れないとき用）
async function scratchProjectInfo(url) {
  const id = String(url.searchParams.get('id') || '');
  if (!/^\d{1,12}$/.test(id)) throw new HttpError(400, 'bad_id');
  let r;
  try {
    r = await fetch(`${SCRATCH_API}/projects/${id}`, { headers: { 'User-Agent': 'scratch-TWC' }, cf: { cacheTtl: 3600, cacheEverything: true } });
  } catch (e) { throw new HttpError(502, 'scratch_unreachable'); }
  if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, 'scratch_error');
  const j = await r.json();
  const res = json({ instructions: String(j.instructions || ''), description: String(j.description || ''), title: String(j.title || ''), author: String((j.author && j.author.username) || '') });
  res.headers.set('Cache-Control', 'public, max-age=600');
  return res;
}

// 自分がつけた評価を全部返す（画面は、ここから「自分の評価」を知る。作品ごとに問い合わせない）
async function myRatings(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare('SELECT project_id, score FROM ratings WHERE user_id = ? LIMIT 5000').bind(user.uid).all();
  const out = {};
  for (const r of rows.results) out[r.project_id] = r.score;
  return json({ ratings: out });
}

// 全評価の書き出し（GitHub Actions が、スコアを計算して docs/ratings.json にするために使う）。
// EXPORT_TOKEN が合わなければ見せない。誰がどれをつけたかを含むので、公開はしない

// 評価データのCSVダウンロード（Excel向けUTF-8 BOM付き）。誰がどれをつけたかを含むので、管理者だけ
async function exportRatingsCsv(request, env) {
  await requireAdmin(request, env);
  const rows = await env.DB.prepare(
    'SELECT project_id, user_id, username, score, updated_at FROM ratings ORDER BY project_id, user_id'
  ).all();
  const quote = (value) => {
    let s = String(value ?? '');
    // CSVを開いた際の数式実行を防ぐ
    if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lines = [
    ['project_id', 'user_id', 'username', 'score', 'updated_at'].join(','),
    ...(rows.results || []).map(r => [r.project_id, r.user_id, r.username, r.score, r.updated_at].map(quote).join(','))
  ];
  return new Response('\uFEFF' + lines.join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="ratings.csv"',
      'Cache-Control': 'no-store'
    }
  });
}

async function exportRatings(request, env) {
  const token = String(env.EXPORT_TOKEN || '');
  if (token.length < 16) throw new HttpError(503, 'export_disabled');
  const given = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(token);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] || 0) ^ b[i];
  if (diff !== 0) throw new HttpError(403, 'forbidden');
  await ensureRatingCreatedCol(env);
  const rows = await env.DB.prepare('SELECT project_id, user_id, score, updated_at, COALESCE(created_at, updated_at) AS created_at FROM ratings').all();
  await ensureAspects(env);
  const asp = await env.DB.prepare(`SELECT project_id, user_id, ${ASPECTS.join(', ')} FROM rating_aspects`).all();
  return json({ ratings: rows.results.map(r => [r.project_id, r.user_id, r.score, r.updated_at, r.created_at]),
    aspect_keys: ASPECTS, aspects: asp.results.map(r => [r.project_id, r.user_id, ...ASPECTS.map(k => r[k])]) });
}

// 作品の作者のIDを返す。一度調べたらD1に覚えておく（作者は変わらない）。
// 公開されていない・存在しない作品は 404 にする。
async function getProjectAuthorId(env, projectId) {
  const cached = await env.DB.prepare('SELECT author_id FROM project_authors WHERE project_id = ?')
    .bind(projectId).first();
  if (cached) return cached.author_id;

  const pj = await scratchProject(projectId);
  const authorId = pj && pj.author && pj.author.id;
  if (!Number.isInteger(authorId)) throw new HttpError(502, 'scratch_error');
  await env.DB.prepare('INSERT OR IGNORE INTO project_authors (project_id, author_id) VALUES (?, ?)')
    .bind(projectId, authorId).run();
  return authorId;
}

async function scratchProject(projectId) {
  let r;
  try { r = await fetch(`${SCRATCH_API}/projects/${projectId}`, { headers: { 'User-Agent': 'scratch-twc/1.0' } }); }
  catch { throw new HttpError(502, 'scratch_unreachable'); }
  if (r.status === 404) throw new HttpError(404, 'no_such_project');
  if (!r.ok) throw new HttpError(502, 'scratch_error');
  try { return await r.json(); } catch { throw new HttpError(502, 'scratch_error'); }
}

// 評価に「最初につけた日時（created_at）」の列を、なければ足す。今週ランキングは、今週あたらしくついた評価だけを数える
let _ratingCreatedCol = false;
async function ensureRatingCreatedCol(env) {
  if (_ratingCreatedCol) return;
  try {
    const r = await env.DB.prepare('PRAGMA table_info(ratings)').all();
    if (!(r.results || []).some(c => c.name === 'created_at')) {
      await env.DB.prepare('ALTER TABLE ratings ADD COLUMN created_at INTEGER').run();
      await env.DB.prepare('UPDATE ratings SET created_at = updated_at WHERE created_at IS NULL').run();   // これまでの分は、最後に更新した日時で代用
    }
    _ratingCreatedCol = true;
  } catch (e) { /* 失敗しても、評価は今までどおり動く（今週ランキングは更新日時で代用） */ }
}

// 本垢・サブ垢としてつながっているアカウントのID。切り替えで入ったトークンの g と、sub_accounts テーブル（ある場合だけ）から調べる
async function linkedUids(env, user) {
  const ids = new Set([user.uid, ...(Array.isArray(user.g) ? user.g : [])]);
  try {
    const me = await env.DB.prepare('SELECT owner FROM sub_accounts WHERE sub = ?').bind(user.u.toLowerCase()).first();
    const rows = await env.DB.prepare('SELECT sub_uid, owner_uid FROM sub_accounts WHERE owner = ?').bind(me ? me.owner : user.u.toLowerCase()).all();
    for (const r of rows.results) { ids.add(r.sub_uid); ids.add(r.owner_uid); }
  } catch (e) { /* このDBに sub_accounts がない */ }
  return ids;
}

async function putRating(request, env, projectId) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const score = body.score;
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new HttpError(400, 'bad_score');
  // 自分の作品には付けられない（存在しない作品への書き込みも、ここで止まる）
  const authorId = await getProjectAuthorId(env, projectId);
  if ((await linkedUids(env, user)).has(authorId)) throw new HttpError(403, 'own_project');   // つないだサブ垢・本垢の作品も、自分の作品
  await ensureRatingCreatedCol(env);
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO ratings (project_id, user_id, username, score, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(project_id, user_id) DO UPDATE SET score = excluded.score, username = excluded.username, updated_at = excluded.updated_at`
  ).bind(projectId, user.uid, user.u, score, now, now).run();
  return json(await summaryFor(env, projectId, user.uid));
}

async function deleteRating(request, env, projectId) {
  const user = await requireUser(request, env);
  await ensureAspects(env);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ratings WHERE project_id = ? AND user_id = ?').bind(projectId, user.uid),
    env.DB.prepare('DELETE FROM rating_aspects WHERE project_id = ? AND user_id = ?').bind(projectId, user.uid),
  ]);
  return json(await summaryFor(env, projectId, user.uid));
}

// ---------- 項目別の評価 ----------
// 全体の★（技術力）をつけた人だけが、好きな項目に足せる。全部つけなくてよい。画面の名前は docs/assets/aspects.js
const ASPECTS = ['draw', 'speed', 'idea', 'code'];   // 描画 / 速さ / 発想 / 読みやすさ
let _aspectsReady = false;
async function ensureAspects(env) {
  if (_aspectsReady) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS rating_aspects (project_id INTEGER NOT NULL, user_id INTEGER NOT NULL, ${ASPECTS.map(k => k + ' INTEGER').join(', ')}, updated_at INTEGER NOT NULL, PRIMARY KEY (project_id, user_id))`).run();
  _aspectsReady = true;
}
async function aspectSummary(env, projectId, userId) {
  await ensureAspects(env);
  const all = await env.DB.prepare(`SELECT ${ASPECTS.map(k => `COUNT(${k}) AS ${k}_n, AVG(${k}) AS ${k}_a`).join(', ')} FROM rating_aspects WHERE project_id = ?`).bind(projectId).first();
  const mine = userId ? await env.DB.prepare('SELECT * FROM rating_aspects WHERE project_id = ? AND user_id = ?').bind(projectId, userId).first() : null;
  const out = {};
  for (const k of ASPECTS) out[k] = { avg: Math.round((all[k + '_a'] || 0) * 100) / 100, count: all[k + '_n'] || 0, mine: mine ? mine[k] : null };
  return out;
}
async function putAspects(request, env, projectId) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const set = ASPECTS.filter(k => body[k] !== undefined);
  if (!set.length || set.some(k => body[k] !== null && !(Number.isInteger(body[k]) && body[k] >= 1 && body[k] <= 5))) throw new HttpError(400, 'bad_score');
  // 自分の作品かどうか・作品があるかどうかは、全体の★をつけたときに確かめてある
  const rated = await env.DB.prepare('SELECT 1 AS x FROM ratings WHERE project_id = ? AND user_id = ?').bind(projectId, user.uid).first();
  if (!rated) throw new HttpError(409, 'rate_first');
  await ensureAspects(env);
  await env.DB.prepare(
    `INSERT INTO rating_aspects (project_id, user_id, ${set.join(', ')}, updated_at) VALUES (?, ?, ${set.map(() => '?').join(', ')}, ?)
     ON CONFLICT(project_id, user_id) DO UPDATE SET ${set.map(k => `${k} = excluded.${k}`).join(', ')}, updated_at = excluded.updated_at`
  ).bind(projectId, user.uid, ...set.map(k => body[k]), Date.now()).run();
  return json({ aspects: await aspectSummary(env, projectId, user.uid) });
}

// ---------- 保存（ブックマーク） ----------

async function listSaves(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare(
    'SELECT project_id FROM saves WHERE user_id = ? ORDER BY created_at DESC, project_id DESC LIMIT ?'
  ).bind(user.uid, MAX_SAVES).all();
  return json({ ids: rows.results.map(r => r.project_id) });
}

async function putSave(request, env, projectId) {
  const user = await requireUser(request, env);
  const exists = await env.DB.prepare('SELECT 1 AS x FROM saves WHERE user_id = ? AND project_id = ?')
    .bind(user.uid, projectId).first();
  if (!exists) {
    const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM saves WHERE user_id = ?').bind(user.uid).first();
    if (cnt && cnt.c >= MAX_SAVES) throw new HttpError(409, 'too_many_saves');
    await env.DB.prepare('INSERT OR IGNORE INTO saves (user_id, project_id, created_at) VALUES (?, ?, ?)')
      .bind(user.uid, projectId, Date.now()).run();
  }
  return json({ saved: true });
}

async function deleteSave(request, env, projectId) {
  const user = await requireUser(request, env);
  await env.DB.prepare('DELETE FROM saves WHERE user_id = ? AND project_id = ?').bind(user.uid, projectId).run();
  return json({ saved: false });
}

// ---------- 技術力の順位表 ----------

function displayRatingValue(value) {
  return Math.sqrt(Math.max(value, 0) / 5) * 5;
}

// 評価者ごとの平均・標準偏差に、「★3をつけた、標準偏差1.0の評価作品1件ぶん」を、あらかじめ混ぜておく。
//   ・評価の少ない人は、平均や標準偏差が当てにならない（1件だと標準偏差が0になる）ので、これで安定させる
//   ・評価が多い人は、混ぜた1件の影響がほとんどなくなる
// 値は、評価（(★/5)^2*5 に直したあとの値）と同じ尺度で扱う。
const USER_PRIOR_STARS = 3;
const USER_PRIOR_MEAN = (USER_PRIOR_STARS / 5) ** 2 * 5;
const USER_PRIOR_SD = 1.0;
const USER_PRIOR_COUNT = 1;   // 評価作品数として数える件数

// message.txt の calculate_scores と同じアルゴリズム。
// raw rating -> (rating / 5)^2 * 5 -> 評価者補正・相関重み -> helper2。
function calculateRatingRanking(rows, only) {   // only: 「作品ID:ユーザーID」の集合。あれば、その評価だけを作品の点数にする（評価者の補正は全評価から）
  const projects = new Map();
  for (const row of rows) {
    const projectId = Number(row.project_id);
    const userId = Number(row.user_id);
    const rawRating = Number(row.score);
    if (!Number.isFinite(projectId) || !Number.isFinite(userId) || !Number.isFinite(rawRating)) continue;
    if (!projects.has(projectId)) projects.set(projectId, new Map());
    projects.get(projectId).set(userId, (rawRating / 5) ** 2 * 5);
  }

  const projectAverages = new Map();
  const users = new Map();
  for (const [projectId, ratings] of projects) {
    let sum = 0;
    for (const [userId, rating] of ratings) {
      sum += rating;
      if (!users.has(userId)) users.set(userId, new Map());
      users.get(userId).set(projectId, rating);
    }
    projectAverages.set(projectId, sum / ratings.size);
  }

  const userStats = new Map();
  for (const [userId, ratings] of users) {
    const values = [...ratings.values()];
    // 仮の評価（★3・標準偏差1.0）を USER_PRIOR_COUNT 件ぶん足して、平均と分散を出す
    const total = values.length + USER_PRIOR_COUNT;
    const mean = (values.reduce((a, b) => a + b, 0) + USER_PRIOR_MEAN * USER_PRIOR_COUNT) / total;
    const variance = (
      values.reduce((sum, x) => sum + (x - mean) ** 2, 0)
      + USER_PRIOR_COUNT * ((USER_PRIOR_MEAN - mean) ** 2 + USER_PRIOR_SD ** 2)
    ) / total;
    userStats.set(userId, { mean, sd: Math.sqrt(variance), count: values.length });
  }

  const correlations = new Map();
  for (const [userId, ratings] of users) {
    const pairs = [];
    for (const [projectId, rating] of ratings) {
      const projectRatings = projects.get(projectId);
      const n = projectRatings.size;
      if (n < 2) continue;
      const otherAverage = (projectAverages.get(projectId) * n - rating) / (n - 1);
      pairs.push([rating, otherAverage]);
    }

    const xs = pairs.map(pair => pair[0]);
    const ys = pairs.map(pair => pair[1]);
    if (pairs.length < 2 || new Set(xs).size < 2 || new Set(ys).size < 2) {
      correlations.set(userId, 0);
      continue;
    }
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let numerator = 0, dx2 = 0, dy2 = 0;
    for (const [x, y] of pairs) {
      numerator += (x - mx) * (y - my);
      dx2 += (x - mx) ** 2;
      dy2 += (y - my) ** 2;
    }
    correlations.set(userId, numerator / (Math.sqrt(dx2) * Math.sqrt(dy2)));
  }

  const items = [];
  for (const [projectId, ratings] of projects) {
    let weightedSum = 0;
    let importanceSum = 0;
    let used = 0, rawSum = 0;
    for (const [userId, rating] of ratings) {
      if (only && !only.has(projectId + ':' + userId)) continue;
      used++; rawSum += rating;
      const stats = userStats.get(userId);
      const hensachi = stats.sd === 0
        ? 50
        : 50 + 10 * (rating - stats.mean) / stats.sd;
      const adjusted = (
        rating / 2
        + Math.atan((hensachi - 50) / 6) * (5 / Math.PI)
        + 2.5
      ) / 1.5;
      // 重み: 相関による重みに、評価数が多い人ほど大きくなる係数（3 + √評価数）をかける
      const importance = Math.max(correlations.get(userId) + 0.3, 0.1) * (3 + Math.sqrt(stats.count));
      weightedSum += adjusted * importance;
      importanceSum += importance;
    }
    if (!used) continue;
    const internalScore = weightedSum / importanceSum;
    items.push({
      id: projectId,
      score: Math.round(displayRatingValue(internalScore) * 100) / 100,
      avg: Math.round(displayRatingValue(only ? rawSum / used : projectAverages.get(projectId)) * 100) / 100,
      count: used,
    });
  }

  items.sort((a, b) => (b.score - a.score) || (b.count - a.count) || (b.id - a.id));
  return items.slice(0, MAX_RANKING);
}

async function getRanking(env) {
  const rows = await env.DB.prepare(
    'SELECT project_id, user_id, score FROM ratings'
  ).all();
  return json({ items: calculateRatingRanking(rows.results) });
}


// ---------- 参加申請 ----------

function isAdmin(user, env) {
  const admins = String(env.ADMIN_USERS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return admins.includes(String(user.u).toLowerCase());
}
async function requireAdmin(request, env) {
  const user = await requireUser(request, env);
  if (!isAdmin(user, env)) throw new HttpError(403, 'forbidden');
  return user;
}

async function scratchUser(name) {
  let r;
  try { r = await fetch(`${SCRATCH_API}/users/${encodeURIComponent(name)}`, { headers: { 'User-Agent': 'scratch-twc/1.0' } }); }
  catch { throw new HttpError(502, 'scratch_unreachable'); }
  if (r.status === 404) throw new HttpError(404, 'no_such_user');
  if (!r.ok) throw new HttpError(502, 'scratch_error');
  let u;
  try { u = await r.json(); } catch { throw new HttpError(502, 'scratch_error'); }
  if (!u || !Number.isInteger(u.id) || !u.username) throw new HttpError(502, 'scratch_error');
  return u;
}

function appRow(r) {
  return {
    id: r.id, kind: r.kind,
    target_user_id: r.target_user_id, target_username: r.target_username,
    project_id: r.project_id, project_title: r.project_title,
    applicant_username: r.applicant_username,
    message: r.message, status: r.status,
    created_at: r.created_at, reviewed_at: r.reviewed_at,
  };
}

async function postApplication(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const kind = body.kind;
  if (kind !== 'user' && kind !== 'project') throw new HttpError(400, 'bad_kind');
  const message = String(body.message || '').trim().slice(0, MAX_APP_MESSAGE);
  const target = String(body.target || '').trim();

  const pending = await env.DB.prepare(
    "SELECT COUNT(*) AS c FROM applications WHERE applicant_id = ? AND status = 'pending'"
  ).bind(user.uid).first();
  if (pending && pending.c >= MAX_PENDING_APPLICATIONS) throw new HttpError(429, 'too_many_applications');

  let targetId, targetName, projectId = null, projectTitle = null;
  if (kind === 'user') {
    const name = target.replace(/^.*\/users\//, '').replace(/\/.*$/, '');
    if (!/^[A-Za-z0-9_-]{3,20}$/.test(name)) throw new HttpError(400, 'bad_target');
    const u = await scratchUser(name);
    targetId = u.id; targetName = u.username;
  } else {
    const m = target.match(/^(\d{1,12})$/) || target.match(/\/projects\/(\d{1,12})/);
    if (!m) throw new HttpError(400, 'bad_target');
    projectId = Number(m[1]);
    const pj = await scratchProject(projectId);
    if (!pj || !pj.author || !Number.isInteger(pj.author.id) || !pj.author.username) throw new HttpError(502, 'scratch_error');
    targetId = pj.author.id; targetName = pj.author.username;
    projectTitle = String(pj.title || '').slice(0, 200);
  }

  // 同じ内容の申請が審査待ち・承認済みなら重複させない
  const dup = await env.DB.prepare(
    `SELECT id FROM applications
      WHERE kind = ? AND target_user_id = ? AND COALESCE(project_id, 0) = ? AND status IN ('pending', 'approved') LIMIT 1`
  ).bind(kind, targetId, projectId || 0).first();
  if (dup) throw new HttpError(409, 'already_applied');

  const now = Date.now();
  const res = await env.DB.prepare(
    `INSERT INTO applications (kind, target_user_id, target_username, project_id, project_title,
                               applicant_id, applicant_username, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(kind, targetId, targetName, projectId, projectTitle, user.uid, user.u, message, now).run();
  const row = await env.DB.prepare('SELECT * FROM applications WHERE id = ?').bind(res.meta.last_row_id).first();
  return json({ application: appRow(row) }, 201);
}

async function myApplications(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare(
    'SELECT * FROM applications WHERE applicant_id = ? ORDER BY created_at DESC, id DESC LIMIT 50'
  ).bind(user.uid).all();
  return json({ items: rows.results.map(appRow), is_admin: isAdmin(user, env) });
}

async function adminList(request, env, url) {
  await requireAdmin(request, env);
  const status = url.searchParams.get('status') || 'pending';
  if (!['pending', 'approved', 'rejected'].includes(status)) throw new HttpError(400, 'bad_status');
  const rows = await env.DB.prepare(
    'SELECT * FROM applications WHERE status = ? ORDER BY created_at ASC, id ASC LIMIT 200'
  ).bind(status).all();
  return json({ items: rows.results.map(appRow) });
}

async function adminReview(request, env, id) {
  await requireAdmin(request, env);
  const body = await readJson(request);
  if (!['pending', 'approved', 'rejected'].includes(body.status)) throw new HttpError(400, 'bad_status');
  const res = await env.DB.prepare('UPDATE applications SET status = ?, reviewed_at = ? WHERE id = ?')
    .bind(body.status, Date.now(), id).run();
  if (!res.meta.changes) throw new HttpError(404, 'not_found');
  const row = await env.DB.prepare('SELECT * FROM applications WHERE id = ?').bind(id).first();
  return json({ application: appRow(row) });
}

// 承認済みのもの（収集ツールが、フォロー先と合わせて集める）
//   users    : ユーザーとして承認された人（その人の公開作品を全部集める）
//   projects : 作品として承認されたもの（その作品だけを載せる）
async function approvedUsers(env) {
  const rows = await env.DB.prepare(
    "SELECT DISTINCT target_user_id AS id, target_username AS username FROM applications WHERE status = 'approved' AND kind = 'user'"
  ).all();
  const pj = await env.DB.prepare(
    "SELECT DISTINCT project_id AS id FROM applications WHERE status = 'approved' AND kind = 'project' AND project_id IS NOT NULL"
  ).all();
  return json({ users: rows.results, projects: pj.results });
}


// ---------- チャット ----------
//   GET    /api/chat/messages?room=3d|math|physics|triangle|spec|music|lite  -> { messages: [...最新50件、古い順], is_admin }  (公開。管理者は非表示のものも見える)
//   POST   /api/chat/messages { content }        -> { message }       (要ログイン。禁止ユーザー・連投は不可)
//   DELETE /api/chat/messages/:id                -> { deleted }       (本人 or 管理者)
//   POST   /api/chat/messages/:id/edit { content } -> { id, content, edited_at }  (本人のみ)
//   POST   /api/chat/messages/:id/report         -> { reported }      (要ログイン。通報が3件で自動的に非表示)
//   POST   /api/admin/chat/messages/:id { action: hide | restore | delete }   (管理者のみ)
//   POST   /api/admin/chat/bans { username, banned }                          (管理者のみ。投稿禁止/解除)
const CHAT_MAX_LEN = 300;
const CHAT_PAGE = 50;
const CHAT_REPORT_HIDE = 3;       // この件数の通報で自動的に非表示にする
const CHAT_MIN_INTERVAL = 2000;   // 連投の最短間隔(ms)
const CHAT_PER_MINUTE = 15;       // 1分あたりの投稿数の上限
const CHAT_ROOMS = ['general', '3d', 'math', 'physics', 'triangle', 'spec', 'music', 'lite', 'video', 'progress', 'feedback', 'voice'];  // 部屋（一般 / 3D / 数学 / 物理 / 三角形 / 進捗 / 意見 / 通話）。progress は一覧の画面で、メッセージは pg<ID> の部屋に入る

function chatRoom(v) {
  const r = String(v || '3d');
  if (!CHAT_ROOMS.includes(r) && !/^pg\d{1,9}$/.test(r) && !/^co[a-z0-9]{6,16}$/.test(r)) throw new HttpError(400, 'bad_room');   // pg<ID> は、進捗スレッドの部屋
  return r;
}

// スタジオのキュレター・マネージャーに付けるタグ（スタジオID -> タグ名）
//   51603915 -> TWC / 32030084 -> GAS
const STUDIO_TAGS = { '51603915': 'TWC', '32030084': 'GAS' };
const STUDIO_TTL = 60 * 60 * 1000;          // 取り直す間隔
const STUDIO_RETRY = 5 * 60 * 1000;         // 取得に失敗したときの再試行までの間隔
const STUDIO_MAX_PAGES = 25;                // 1種類につき最大 25 × 40 = 1000人
const NOTIF_PAGE = 50;
const NOTIF_KEEP = 30 * 24 * 3600 * 1000;   // 通知を残す期間
const MAX_MENTIONS = 5;

function chatRow(r, env) {
  const o = { id: r.id, user_id: r.user_id, username: r.username, content: r.content,
              created_at: r.created_at, hidden: !!r.hidden, tags: r.tags || [] };
  if (r.reactions && r.reactions.length) o.reactions = r.reactions;
  if (r.edited_at) o.edited_at = r.edited_at;
  if (r.video_id) {
    if (isImageType(r.video_type)) o.image = videoInfo(r, env);
    else if (isFileType(r.video_type)) o.file = Object.assign(videoInfo(r, env), { name: r.video_name || (isSb3Type(r.video_type) ? 'project.sb3' : 'file'), size: r.video_size || 0 });
    else o.video = videoInfo(r, env);
  }
  if (r.reply_to) {
    o.reply = (r.reply_username && !r.reply_deleted && !r.reply_hidden)
      ? { id: r.reply_to, username: r.reply_username, content: String(r.reply_content).slice(0, 80) || '[添付]' }
      : { id: r.reply_to, gone: true };
  }
  return o;
}

async function scratchList(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'scratch-twc/1.0' } });
  if (!r.ok) throw new Error('http ' + r.status);
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error('bad json');
  return j;
}

// スタジオのキュレター・マネージャーを取り直す（古いときだけ）。失敗したら、前の結果をそのまま使う
async function syncStudioRoles(env) {
  const now = Date.now();
  for (const studio of Object.keys(STUDIO_TAGS)) {
    const st = await env.DB.prepare('SELECT synced_at FROM studio_sync WHERE studio_id = ?').bind(studio).first();
    if (st && now - st.synced_at < STUDIO_TTL) continue;
    try {
      const names = new Set();
      for (const kind of ['curators', 'managers']) {
        for (let page = 0; page < STUDIO_MAX_PAGES; page++) {
          const list = await scratchList(`${SCRATCH_API}/studios/${studio}/${kind}/?limit=40&offset=${page * 40}`);
          for (const u of list) if (u && u.username) names.add(String(u.username).toLowerCase());
          if (list.length < 40) break;
        }
      }
      const stmts = [env.DB.prepare('DELETE FROM studio_roles WHERE studio_id = ?').bind(studio)];
      for (const n of names) {
        stmts.push(env.DB.prepare('INSERT OR IGNORE INTO studio_roles (studio_id, username) VALUES (?, ?)').bind(studio, n));
      }
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO studio_sync (studio_id, synced_at) VALUES (?, ?)').bind(studio, now));
      await env.DB.batch(stmts);
    } catch (e) {
      console.error('studio sync failed', studio, e);
      await env.DB.prepare('INSERT OR REPLACE INTO studio_sync (studio_id, synced_at) VALUES (?, ?)')
        .bind(studio, now - STUDIO_TTL + STUDIO_RETRY).run();
    }
  }
}

// ユーザー名（小文字）の配列 -> { 小文字名: [タグ...] }
async function tagsFor(env, namesLower) {
  const out = {};
  if (!namesLower.length) return out;
  const ph = namesLower.map(() => '?').join(',');
  const rows = await env.DB.prepare(`SELECT studio_id, username FROM studio_roles WHERE username IN (${ph})`)
    .bind(...namesLower).all();
  for (const r of rows.results) {
    const tag = STUDIO_TAGS[r.studio_id];
    if (!tag) continue;
    (out[r.username] = out[r.username] || []);
    if (!out[r.username].includes(tag)) out[r.username].push(tag);
  }
  for (const k of Object.keys(out)) out[k].sort();
  return out;
}

async function chatList(request, env, url) {
  const room = chatRoom(url.searchParams.get('room'));
  const user = await getUser(request, env);
  const admin = !!(user && isAdmin(user, env));
  // since=<最後に見たID> のときは、それより新しいメッセージだけを返す（読み取りが軽い）
  const sinceRaw = url.searchParams.get('since');
  const since = sinceRaw !== null && /^\d{1,12}$/.test(sinceRaw) ? Number(sinceRaw) : null;
  // before=<表示中の先頭のID> のときは、それより古いメッセージを返す（「以前のメッセージを読み込む」用）
  const beforeRaw = url.searchParams.get('before');
  const before = since === null && beforeRaw !== null && /^\d{1,12}$/.test(beforeRaw) ? Number(beforeRaw) : null;
  if (since === null && before === null) await syncStudioRoles(env);
  await ensureEditedCol(env);
  await ensureVideoThumbnailColumn(env);
  // around=<メッセージID> のときは、そのメッセージの前後25件ずつを返す（リンクから古いメッセージを開くため）
  const aroundRaw = url.searchParams.get('around');
  const around = since === null && aroundRaw !== null && /^\d{1,12}$/.test(aroundRaw) ? Number(aroundRaw) : null;
  let lo = null, hi = null;
  if (around !== null) {
    const vis = `room = ? AND deleted = 0 ${admin ? '' : 'AND hidden = 0'}`;
    const a = await env.DB.prepare(`SELECT MIN(id) AS x FROM (SELECT id FROM chat_messages WHERE ${vis} AND id <= ? ORDER BY id DESC LIMIT 25)`).bind(room, around).first();
    const b = await env.DB.prepare(`SELECT MAX(id) AS x FROM (SELECT id FROM chat_messages WHERE ${vis} AND id >= ? ORDER BY id ASC LIMIT 25)`).bind(room, around).first();
    if (a && a.x && b && b.x) { lo = a.x; hi = b.x; }
  }
  const rows = await env.DB.prepare(
    `SELECT m.id, m.user_id, m.username, m.content, m.created_at, m.hidden${_editedCol ? ', m.edited_at' : ''},
            rp.reply_to, p.username AS reply_username, p.content AS reply_content,
            p.deleted AS reply_deleted, p.hidden AS reply_hidden,
            v.id AS video_id, v.object_key AS video_key, v.content_type AS video_type, v.created_at AS video_created,
            v.size AS video_size, n.name AS video_name, vt.object_key AS video_thumbnail_key
       FROM chat_messages m
       LEFT JOIN chat_replies rp ON rp.message_id = m.id
       LEFT JOIN chat_messages p ON p.id = rp.reply_to
       LEFT JOIN chat_videos v ON v.message_id = m.id AND v.state = 'ready'
       LEFT JOIN chat_videos vt ON vt.id = v.thumbnail_id AND vt.state = 'ready'
       LEFT JOIN chat_video_names n ON n.video_id = v.id
      WHERE m.room = ? ${since !== null ? 'AND m.id > ?' : ''} ${before !== null ? 'AND m.id < ?' : ''} ${lo !== null ? 'AND m.id BETWEEN ? AND ?' : ''} AND m.deleted = 0 ${admin ? '' : 'AND m.hidden = 0'}
      ORDER BY m.id ${since !== null ? 'ASC' : 'DESC'} LIMIT ?`
  ).bind(room, ...(since !== null ? [since] : []), ...(before !== null ? [before] : []), ...(lo !== null ? [lo, hi] : []), CHAT_PAGE).all();
  const list = since !== null ? rows.results : rows.results.reverse();
  const tags = await tagsFor(env, [...new Set(list.map(r => r.username.toLowerCase()))]);
  for (const r of list) { r.tags = tags[r.username.toLowerCase()] || []; }
  const reacts = await reactionsFor(env, list.map(r => r.id), user ? user.uid : 0);
  for (const r of list) { r.reactions = reacts[r.id] || []; }
  return json({ messages: await attachMediaUrls(env, list.map(r => chatRow(r, env))), is_admin: admin, partial: since !== null, has_more: since === null && list.length >= CHAT_PAGE, video_enabled: videoEnabled(env), file_max_mb: Math.round((env.LOCAL_FILES ? fileMaxBytes(env) : VIDEO_MAX_BYTES) / 1048576) });
}

// ---------- チャットの翻訳（全端末共通・GAS） ----------
// Google Apps Script の LanguageApp.translate（Google翻訳）を呼ぶ。GAS側の無料枠は、翻訳の呼び出し 1日5,000回まで。
//   ・ログインしている人だけが使える。失敗時は画面側に理由を返し、端末内翻訳へ自動で切り替えない
//   ・訳すのは、チャットに実際にあるメッセージだけ（ID で指定。自由な文章を訳すAPIにはしない）
//   ・訳文は D1 に保存して、同じメッセージを二度訳さない（他の人が押したときも、保存済みの訳を返す）
//   ・env.TRANSLATE_URL（GASのウェブアプリのURL）と env.TRANSLATE_SECRET（合言葉）は、wrangler secret で設定する
const TRANSLATE_LANGS = ['ja', 'en'];
const TRANSLATE_USER_PER_HOUR = 60;   // 1人が、1時間に新しく訳せる件数（保存済みの訳を見るだけなら数えない）
const TRANSLATE_DAILY_MAX = 1500;     // サイト全体で、24時間に新しく訳す件数の上限。1件は最大3回ほどGASを呼ぶので、GASの 5,000回/日 を超えない値にしてある
const TRANSLATE_WORDS = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

// 訳さない部分（URL と @メンション）で、本文を区切る
function translateSplit(text) {
  const re = /https?:\/\/[^\s<>"']+|@[A-Za-z0-9_-]{3,20}/g;
  const parts = [];
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ keep: false, s: text.slice(last, m.index) });
    parts.push({ keep: true, s: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ keep: false, s: text.slice(last) });
  return parts;
}

async function translateChat(request, env) {
  const user = await requireUser(request, env);
  if (!env.TRANSLATE_URL || !env.TRANSLATE_SECRET) throw new HttpError(503, 'translate_unavailable');
  const body = await readJson(request);
  const id = body.id, lang = body.lang;
  if (!Number.isInteger(id) || id < 1 || !TRANSLATE_LANGS.includes(lang)) throw new HttpError(400, 'bad_request');

  const msg = await env.DB.prepare('SELECT content, hidden FROM chat_messages WHERE id = ? AND deleted = 0').bind(id).first();
  if (!msg || !msg.content || (msg.hidden && !isAdmin(user, env))) throw new HttpError(404, 'not_found');

  const hit = await env.DB.prepare('SELECT text FROM chat_translations WHERE message_id = ? AND lang = ?').bind(id, lang).first();
  if (hit) return json({ text: hit.text, cached: true });

  const parts = translateSplit(msg.content);
  const todo = parts.filter((p) => !p.keep && TRANSLATE_WORDS.test(p.s));
  if (!todo.length) return json({ text: msg.content });   // 訳すところが無い（URLだけ、など）

  const now = Date.now();
  const mine = await env.DB.prepare('SELECT COUNT(*) AS c FROM chat_translations WHERE user_id = ? AND created_at > ?').bind(user.uid, now - 3600000).first();
  if (mine && mine.c >= TRANSLATE_USER_PER_HOUR) throw new HttpError(429, 'too_many');
  const day = await env.DB.prepare('SELECT COUNT(*) AS c FROM chat_translations WHERE created_at > ?').bind(now - 86400000).first();
  if (day && day.c >= TRANSLATE_DAILY_MAX) throw new HttpError(503, 'translate_quota');

  let data;
  try {
    const res = await fetch(env.TRANSLATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // GASのウェブアプリは、この形なら事前確認なしで受け取れる
      body: JSON.stringify({ secret: env.TRANSLATE_SECRET, to: lang, texts: todo.map((p) => p.s.trim()) }),
      redirect: 'follow',
    });
    data = await res.json();
  } catch {
    throw new HttpError(502, 'translate_failed');
  }
  if (!data || data.ok !== true) throw new HttpError(data && data.error === 'quota' ? 503 : 502, data && data.error === 'quota' ? 'translate_quota' : 'translate_failed');
  if (!Array.isArray(data.texts) || data.texts.length !== todo.length || data.texts.some((t) => typeof t !== 'string')) throw new HttpError(502, 'translate_failed');

  let k = 0;
  const text = parts.map((p) => {
    if (p.keep || !TRANSLATE_WORDS.test(p.s)) return p.s;
    const lead = p.s.match(/^\s*/)[0], trail = p.s.match(/\s*$/)[0];
    return lead + data.texts[k++] + trail;
  }).join('').slice(0, CHAT_MAX_LEN * 4);

  await env.DB.prepare('INSERT OR IGNORE INTO chat_translations (message_id, lang, text, user_id, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, lang, text, user.uid, now).run();
  return json({ text });
}

// 通話の字幕など、保存しない短い文を訳す。POST { text, lang } -> { text }（要ログイン。1人あたり1分に40回まで）
const CAP_TR_PER_MIN = 40, CAP_TR_MAX = 240;
const _capTr = new Map();
async function translateText(request, env) {
  const user = await requireUser(request, env);
  if (!env.TRANSLATE_URL || !env.TRANSLATE_SECRET) throw new HttpError(503, 'translate_unavailable');
  const body = await readJson(request);
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, CAP_TR_MAX) : '', lang = body.lang;
  if (!text || !TRANSLATE_LANGS.includes(lang)) throw new HttpError(400, 'bad_request');
  if (!TRANSLATE_WORDS.test(text)) return json({ text });
  const now = Date.now();
  const hits = (_capTr.get(user.uid) || []).filter((t) => t > now - 60000);
  if (hits.length >= CAP_TR_PER_MIN) throw new HttpError(429, 'too_many');
  hits.push(now); _capTr.set(user.uid, hits);
  if (_capTr.size > 2000) for (const [k, v] of _capTr) if (!v.some((t) => t > now - 60000)) _capTr.delete(k);
  let data;
  try {
    const res = await fetch(env.TRANSLATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ secret: env.TRANSLATE_SECRET, to: lang, texts: [text] }),
      redirect: 'follow',
    });
    data = await res.json();
  } catch { throw new HttpError(502, 'translate_failed'); }
  if (!data || data.ok !== true) throw new HttpError(data && data.error === 'quota' ? 503 : 502, data && data.error === 'quota' ? 'translate_quota' : 'translate_failed');
  if (!Array.isArray(data.texts) || data.texts.length !== 1 || typeof data.texts[0] !== 'string') throw new HttpError(502, 'translate_failed');
  return json({ text: data.texts[0].slice(0, CAP_TR_MAX * 4) });
}

// ---------- 投稿の検索 ----------
// 本文か名前に、検索語が含まれる投稿を、新しい順に返す（削除・非表示は除く。管理者は非表示も探せる）
//   GET /api/chat/search?q=&room=&before=  -> { items: [{ id, room, user_id, username, content, created_at }], has_more }
//   room=all で全部屋。before=ID で、それより古いものの続き
const CHAT_SEARCH_PAGE = 30;
async function chatSearch(request, env, url) {
  const user = await requireUser(request, env);
  const admin = isAdmin(user, env);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  if ([...q].length < 2) throw new HttpError(400, 'query_too_short');
  const roomParam = url.searchParams.get('room');
  const rooms = roomParam === 'all' ? CHAT_ROOMS : [chatRoom(roomParam)];
  const beforeRaw = url.searchParams.get('before');
  const before = beforeRaw !== null && /^\d{1,12}$/.test(beforeRaw) ? Number(beforeRaw) : null;
  const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';          // % と _ は、ふつうの文字として探す
  const rows = await env.DB.prepare(
    `SELECT id, room, user_id, username, content, created_at FROM chat_messages
      WHERE room IN (${rooms.map(() => '?').join(',')}) AND deleted = 0 ${admin ? '' : 'AND hidden = 0'}
        AND (content LIKE ? ESCAPE '\\' OR username LIKE ? ESCAPE '\\') ${before !== null ? 'AND id < ?' : ''}
      ORDER BY id DESC LIMIT ?`
  ).bind(...rooms, like, like, ...(before !== null ? [before] : []), CHAT_SEARCH_PAGE + 1).all();
  const list = rows.results.slice(0, CHAT_SEARCH_PAGE);
  return json({
    items: list.map(r => ({ id: r.id, room: r.room, user_id: r.user_id, username: r.username, content: String(r.content || '').slice(0, 300), created_at: r.created_at })),
    has_more: rows.results.length > CHAT_SEARCH_PAGE,
  });
}

async function chatPost(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const content = String(body.content || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, CHAT_MAX_LEN);
  const room = chatRoom(body.room);
  const clientId = body.client_id == null || body.client_id === '' ? '' : String(body.client_id);
  if (clientId && !/^[a-f0-9]{32}$/.test(clientId)) throw new HttpError(400, 'bad_client_id');

  // 同じ送信要求の再送は、投稿済みのメッセージを返すだけにする。
  // ネットワーク切断後にブラウザが再試行しても、同じコメントを二重登録しない。
  if (clientId) {
    const existing = await env.DB.prepare(
      'SELECT id, user_id, username, content, created_at, hidden FROM chat_messages WHERE user_id = ? AND client_id = ?'
    ).bind(user.uid, clientId).first();
    if (existing) {
      return json({ message: { id: existing.id, user_id: existing.user_id, username: existing.username,
        content: existing.content, created_at: existing.created_at, hidden: !!existing.hidden, tags: [] } });
    }
  }

  // 動画（先にアップロードして確認済みのものだけ）
  let video = null;
  if (body.video_id !== undefined && body.video_id !== null) {
    if (!/^[a-f0-9]{32}$/.test(String(body.video_id))) throw new HttpError(400, 'bad_video');
    video = await env.DB.prepare(
      "SELECT id FROM chat_videos WHERE id = ? AND user_id = ? AND state = 'ready' AND message_id IS NULL"
    ).bind(body.video_id, user.uid).first();
    if (!video) throw new HttpError(404, 'video_not_found');
  }
  if (!content && !video) throw new HttpError(400, 'empty');

  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');

  if (/^pg\d+$/.test(room)) {
    const th = await env.DB.prepare('SELECT 1 AS x FROM progress_threads WHERE id = ? AND deleted = 0').bind(Number(room.slice(2))).first();
    if (!th) throw new HttpError(404, 'thread_not_found');
  }
  const now = Date.now();
  const recent = await env.DB.prepare(
    'SELECT COUNT(*) AS c, MAX(created_at) AS m FROM chat_messages WHERE user_id = ? AND created_at > ?'
  ).bind(user.uid, now - 60000).first();
  if (recent && ((recent.m && now - recent.m < CHAT_MIN_INTERVAL) || recent.c >= CHAT_PER_MINUTE)) {
    throw new HttpError(429, 'too_fast');
  }

  // 返信先（同じ部屋の、削除されていないメッセージだけ）
  let parent = null;
  if (body.reply_to !== undefined && body.reply_to !== null) {
    if (!Number.isInteger(body.reply_to) || body.reply_to < 1) throw new HttpError(400, 'bad_reply');
    parent = await env.DB.prepare(
      'SELECT id, username FROM chat_messages WHERE id = ? AND room = ? AND deleted = 0 AND hidden = 0'
    ).bind(body.reply_to, room).first();
    if (!parent) throw new HttpError(404, 'reply_not_found');
  }

  let res;
  if (clientId) {
    res = await env.DB.prepare(
      'INSERT INTO chat_messages (user_id, username, content, created_at, room, client_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, client_id) DO NOTHING'
    ).bind(user.uid, user.u, content, now, room, clientId).run();
    if (!res.meta.changes) {
      // 別リクエストと同時に同じIDが届いた場合も、先に作られた1件だけを返す。
      const existing = await env.DB.prepare(
        'SELECT id, user_id, username, content, created_at, hidden FROM chat_messages WHERE user_id = ? AND client_id = ?'
      ).bind(user.uid, clientId).first();
      if (!existing) throw new HttpError(503, 'post_retry');
      return json({ message: { id: existing.id, user_id: existing.user_id, username: existing.username,
        content: existing.content, created_at: existing.created_at, hidden: !!existing.hidden, tags: [] } });
    }
  } else {
    res = await env.DB.prepare(
      'INSERT INTO chat_messages (user_id, username, content, created_at, room) VALUES (?, ?, ?, ?, ?)'
    ).bind(user.uid, user.u, content, now, room).run();
  }
  const id = res.meta.last_row_id;
  if (/^pg\d+$/.test(room)) await env.DB.prepare('UPDATE progress_threads SET last_msg_at = ? WHERE id = ?').bind(now, Number(room.slice(2))).run();   // 一覧の並びに使う
  if (parent) await env.DB.prepare('INSERT INTO chat_replies (message_id, reply_to) VALUES (?, ?)').bind(id, parent.id).run();
  if (video) await env.DB.prepare('UPDATE chat_videos SET message_id = ? WHERE id = ?').bind(id, video.id).run();

  // 通知: 返信先の人（返信）と、@で呼ばれた人（メンション）。自分宛て・同じ人への重複は作らない
  const me = user.u.toLowerCase();
  const targets = new Map();
  if (parent) targets.set(parent.username.toLowerCase(), 'reply');
  for (const m of new Set([...content.matchAll(/@([A-Za-z0-9_-]{3,20})/g)].map(x => x[1].toLowerCase()))) {
    if (targets.size >= MAX_MENTIONS + 1) break;
    if (!targets.has(m)) targets.set(m, 'mention');
  }
  targets.delete(me);
  if (CO_ROOM_RE.test(room) && targets.size) {   // 共同編集の部屋: 入ったことのある人にだけ通知する
    await muteInit(env);
    const v = new Set((await env.DB.prepare('SELECT username FROM notif_co_rooms WHERE room = ?').bind(room).all()).results.map(x => x.username));
    for (const k of [...targets.keys()]) if (!v.has(k)) targets.delete(k);
  }
  const snippet = (content || '[添付]').replace(/\s+/g, ' ').slice(0, 80);
  const stmts = [];
  for (const [to, kind] of targets) {
    stmts.push(env.DB.prepare(
      `INSERT INTO chat_notifications (to_username, kind, message_id, room, from_username, snippet, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(to, kind, id, room, user.u, snippet, now));
  }
  stmts.push(env.DB.prepare('DELETE FROM chat_notifications WHERE created_at < ?').bind(now - NOTIF_KEEP));
  await env.DB.batch(stmts);

  // 端末への通知（Web Push）。返事を待たせないよう、あとで送る
  const pushJob = notifyPush(env, targets, user.u, snippet, room).catch(e => console.error('push', e));
  const pctx = CTX.get(request);
  if (pctx) pctx.waitUntil(pushJob); else await pushJob;

  return json({ message: { id, user_id: user.uid, username: user.u, content, created_at: now, hidden: false, tags: [] } }, 201);
}

// ---------- 絵文字リアクション ----------
//   POST /api/chat/messages/:id/react { emoji }   -> { reactions: [{e, n, me}] }  (要ログイン。同じ絵文字をもう一度送ると取り消し)
//   GET  /api/chat/reactions?ids=1,2,3             -> { reactions: { "1": [{e, n, me}], ... } }  (公開。最大100件)
// どの絵文字でもよい。ただし「絵文字1つ」だけ（文字や、2つ以上は受け付けない）。1つのメッセージにつく絵文字は種類を限る
const REACTION_MAX_KINDS = 24;
const EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)/u;
function isReactionEmoji(e) {
  if (typeof e !== 'string' || !e || e.length > 32) return false;
  if (!EMOJI_RE.test(e)) return false;
  // 見た目で1つ分（結合文字・肌の色・ZWJでつないだものを含む）だけ
  try {
    let n = 0;
    for (const _ of new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(e)) if (++n > 1) return false;
  } catch (err) { return /^[^\s\w]{1,12}$/u.test(e); }
  // 文字・数字・空白・制御が混ざっていないか（キーキャップの数字、ZWJ・異体字セレクタは除く）
  return !/[\p{L}\p{Zs}\p{Cc}]/u.test(e.replace(/^[#*0-9]\uFE0F?\u20E3$/u, '').replace(/[\u200D\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, ''));
}
const REACT_PER_MINUTE = 40;

// ids のメッセージごとのリアクション一覧。me は、いまのユーザーが付けたか
async function reactionsFor(env, ids, uid) {
  const out = {};
  const list = [...new Set(ids.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 100);
  if (!list.length) return out;
  const rows = await env.DB.prepare(
    `SELECT message_id, emoji, COUNT(*) AS n, SUM(CASE WHEN user_id = ? THEN 1 ELSE 0 END) AS me, MIN(created_at) AS first
       FROM chat_reactions WHERE message_id IN (${list.map(() => '?').join(',')})
      GROUP BY message_id, emoji ORDER BY message_id, first, emoji`
  ).bind(uid || 0, ...list).all();
  for (const r of rows.results) (out[r.message_id] = out[r.message_id] || []).push({ e: r.emoji, n: Number(r.n), me: Number(r.me) > 0 });
  if (rows.results.length && await reactionsHaveUsername(env)) {   // u: 付けた人（早い順に [ID, 名前]。1つの絵文字につき50人まで）
    const who = await env.DB.prepare(
      `SELECT message_id, emoji, user_id, username FROM chat_reactions WHERE message_id IN (${list.map(() => '?').join(',')}) ORDER BY created_at, user_id LIMIT 5000`
    ).bind(...list).all();
    for (const w of who.results) {
      const x = (out[w.message_id] || []).find((y) => y.e === w.emoji);
      if (x && w.username && (x.u || (x.u = [])).length < 50) x.u.push([w.user_id, w.username]);
    }
  }
  return out;
}

// chat_reactions に username 列がある作り（別の版のスキーマ）でも、ない作りでも動くようにする
let reactHasUsername = null;
async function reactionsHaveUsername(env) {
  if (reactHasUsername === null) {
    try {
      const r = await env.DB.prepare('PRAGMA table_info(chat_reactions)').all();
      reactHasUsername = (r.results || []).some((c) => c.name === 'username');
      if (!reactHasUsername) {   // REACT_NAMES_V1
        await env.DB.prepare("ALTER TABLE chat_reactions ADD COLUMN username TEXT NOT NULL DEFAULT ''").run();
        reactHasUsername = true;
        await env.DB.prepare("UPDATE chat_reactions SET username = COALESCE((SELECT m.username FROM chat_messages m WHERE m.user_id = chat_reactions.user_id ORDER BY m.id DESC LIMIT 1), (SELECT t.username FROM ratings t WHERE t.user_id = chat_reactions.user_id LIMIT 1), '') WHERE username = ''").run();
      }
    } catch { reactHasUsername = false; }
  }
  return reactHasUsername;
}

async function chatReact(request, env, id) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const emoji = body && body.emoji;
  if (!isReactionEmoji(emoji)) throw new HttpError(400, 'bad_emoji');
  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');
  const msg = await env.DB.prepare('SELECT id FROM chat_messages WHERE id = ? AND deleted = 0 AND hidden = 0').bind(id).first();
  if (!msg) throw new HttpError(404, 'not_found');
  const now = Date.now();
  const recent = await env.DB.prepare('SELECT COUNT(*) AS c FROM chat_reactions WHERE user_id = ? AND created_at > ?').bind(user.uid, now - 60000).first();
  const mine = await env.DB.prepare('SELECT 1 AS x FROM chat_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').bind(id, user.uid, emoji).first();
  if (!mine) {
    const kinds = await env.DB.prepare('SELECT COUNT(DISTINCT emoji) AS c, SUM(emoji = ?) AS has FROM chat_reactions WHERE message_id = ?').bind(emoji, id).first();
    if (kinds && !kinds.has && kinds.c >= REACTION_MAX_KINDS) throw new HttpError(400, 'too_many_emoji');
  }
  if (mine) {
    await env.DB.prepare('DELETE FROM chat_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').bind(id, user.uid, emoji).run();
  } else {
    if (recent && recent.c >= REACT_PER_MINUTE) throw new HttpError(429, 'too_fast');
    if (await reactionsHaveUsername(env)) {
      await env.DB.prepare('INSERT OR IGNORE INTO chat_reactions (message_id, user_id, username, emoji, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, user.uid, user.u, emoji, now).run();
    } else {
      await env.DB.prepare('INSERT OR IGNORE INTO chat_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)').bind(id, user.uid, emoji, now).run();
    }
  }
  const r = await reactionsFor(env, [id], user.uid);
  return json({ reactions: r[id] || [] });
}

async function chatReactions(request, env, url) {
  const user = await getUser(request, env);
  const ids = String(url.searchParams.get('ids') || '').split(',').filter(s => /^\d{1,12}$/.test(s)).map(Number).slice(0, 100);
  return json({ reactions: await reactionsFor(env, ids, user ? user.uid : 0) });
}

// 編集した印（edited_at）の列。なければ、最初に使うときに足す（D1にもホストの自前DBにも、そのまま効く）
let _editedCol = false;
async function ensureEditedCol(env) {
  if (_editedCol) return;
  try {
    const r = await env.DB.prepare('PRAGMA table_info(chat_messages)').all();
    if (!(r.results || []).some(c => c.name === 'edited_at')) await env.DB.prepare('ALTER TABLE chat_messages ADD COLUMN edited_at INTEGER').run();
    _editedCol = true;
  } catch (e) { /* 失敗しても、チャットは今までどおり動く（編集だけ使えない） */ }
}

// POST /api/chat/messages/:id/edit { content } -> { id, content, edited_at }  (本人のみ。削除・非表示のものは不可)
async function chatEdit(request, env, id) {
  const user = await requireUser(request, env);
  await ensureEditedCol(env);
  if (!_editedCol) throw new HttpError(503, 'edit_unavailable');
  const body = await readJson(request);
  const content = String(body.content || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, CHAT_MAX_LEN);
  const row = await env.DB.prepare(
    `SELECT m.user_id, m.hidden, m.content, (SELECT 1 FROM chat_videos v WHERE v.message_id = m.id AND v.state = 'ready' LIMIT 1) AS has_media
       FROM chat_messages m WHERE m.id = ? AND m.deleted = 0`
  ).bind(id).first();
  if (!row) throw new HttpError(404, 'not_found');
  if (row.user_id !== user.uid) throw new HttpError(403, 'forbidden');
  if (row.hidden) throw new HttpError(403, 'forbidden');
  if (!content && !row.has_media) throw new HttpError(400, 'empty');
  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');
  if (content === row.content) return json({ id, content, edited_at: null });   // 変更なし
  const now = Date.now();
  await env.DB.prepare('UPDATE chat_messages SET content = ?, edited_at = ? WHERE id = ?').bind(content, now, id).run();
  return json({ id, content, edited_at: now });
}

async function chatDelete(request, env, id) {
  const user = await requireUser(request, env);
  const row = await env.DB.prepare('SELECT user_id FROM chat_messages WHERE id = ? AND deleted = 0').bind(id).first();
  if (!row) throw new HttpError(404, 'not_found');
  if (row.user_id !== user.uid && !isAdmin(user, env)) throw new HttpError(403, 'forbidden');
  await env.DB.prepare('UPDATE chat_messages SET deleted = 1 WHERE id = ?').bind(id).run();
  await deleteVideosOfMessage(env, id);
  return json({ deleted: true });
}

async function chatReport(request, env, id) {
  const user = await requireUser(request, env);
  const row = await env.DB.prepare('SELECT user_id FROM chat_messages WHERE id = ? AND deleted = 0').bind(id).first();
  if (!row) throw new HttpError(404, 'not_found');
  if (row.user_id === user.uid) throw new HttpError(400, 'own_message');
  await env.DB.prepare('INSERT OR IGNORE INTO chat_reports (message_id, reporter_id, created_at) VALUES (?, ?, ?)')
    .bind(id, user.uid, Date.now()).run();
  const c = await env.DB.prepare('SELECT COUNT(*) AS c FROM chat_reports WHERE message_id = ?').bind(id).first();
  if (c && c.c >= CHAT_REPORT_HIDE) {
    await env.DB.prepare('UPDATE chat_messages SET hidden = 1 WHERE id = ?').bind(id).run();
  }
  return json({ reported: true });
}

async function chatAdminAction(request, env, id) {
  await requireAdmin(request, env);
  const body = await readJson(request);
  const action = body.action;
  let sql;
  if (action === 'hide') sql = 'UPDATE chat_messages SET hidden = 1 WHERE id = ?';
  else if (action === 'restore') sql = 'UPDATE chat_messages SET hidden = 0 WHERE id = ?';
  else if (action === 'delete') sql = 'UPDATE chat_messages SET deleted = 1 WHERE id = ?';
  else throw new HttpError(400, 'bad_action');
  const res = await env.DB.prepare(sql).bind(id).run();
  if (!res.meta.changes) throw new HttpError(404, 'not_found');
  // 再表示したら通報をリセットする（残すと、次の1件でまた非表示になるため）
  if (action === 'restore') await env.DB.prepare('DELETE FROM chat_reports WHERE message_id = ?').bind(id).run();
  if (action === 'delete') await deleteVideosOfMessage(env, id);
  return json({ ok: true });
}

async function chatAdminBan(request, env) {
  await requireAdmin(request, env);
  const body = await readJson(request);
  const name = String(body.username || '').trim();
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(name)) throw new HttpError(400, 'bad_username');
  const u = await scratchUser(name);
  if (isAdmin({ u: u.username }, env)) throw new HttpError(400, 'cannot_ban_admin');
  const banned = body.banned !== false;
  if (banned) {
    await env.DB.prepare('INSERT OR REPLACE INTO chat_bans (user_id, username, created_at) VALUES (?, ?, ?)')
      .bind(u.id, u.username, Date.now()).run();
  } else {
    await env.DB.prepare('DELETE FROM chat_bans WHERE user_id = ?').bind(u.id).run();
  }
  return json({ username: u.username, banned });
}


// ---------- 通知（返信・メンション・すべてのメッセージ） ----------
//   GET  /api/notifications         -> { items: [...新しい順50件], unread, mode }  (要ログイン)
//   GET  /api/notifications/count   -> { unread }                                   (要ログイン)
//   POST /api/notifications/read { id } か { upto: メッセージID } か { all: true }  -> { unread }  (要ログイン)
//   GET  /api/notifications/settings -> { mode }                                    (要ログイン)
//   PUT  /api/notifications/settings { mode: 'all' | 'mentions' } -> { mode, unread } (要ログイン)
// 通知の範囲（mode）:
//   all      … すべてのメッセージ（初期設定）。返信・メンションに加えて、自分以外の全部屋の発言が通知される
//   mentions … 返信・メンションだけ
// 「all」の発言は、人数分の通知の行を書かない（無料枠の節約）。notif_prefs.all_seen_id から後の発言を、未読として数える。
//   返信・メンションの通知がすでにある発言は、そちらで数えるので、二重にはしない。
// 削除・非表示になったメッセージの通知は出さない。

const NOTIF_VISIBLE = `FROM chat_notifications n
   JOIN chat_messages m ON m.id = n.message_id AND m.deleted = 0 AND m.hidden = 0
  WHERE n.to_username = ?
    AND (NOT (n.room GLOB 'co*' AND LENGTH(n.room) >= 8) OR EXISTS (SELECT 1 FROM notif_co_rooms c WHERE c.username = n.to_username AND c.room = n.room))`;

// 「すべてのメッセージ」の対象: 自分以外の発言で、返信・メンションの通知が別にないもの
const NOTIF_MSG_WHERE = `FROM chat_messages m
  WHERE m.deleted = 0 AND m.hidden = 0 AND lower(m.username) != ?
    AND NOT EXISTS (SELECT 1 FROM chat_notifications n WHERE n.message_id = m.id AND n.to_username = ?)
    AND (NOT (m.room GLOB 'co*' AND LENGTH(m.room) >= 8) OR EXISTS (SELECT 1 FROM notif_co_rooms c WHERE c.username = ? AND c.room = m.room))`;   // 共同編集の部屋のチャットは、通知に出さない
// 部屋ごとの既読位置（その部屋を開いて読んだところまで）。「すべて」の既読位置は1つだけで、他の部屋の未読を越えられないので、部屋ごとにも持つ（ROOMSEEN）
const NOTIF_ROOMSEEN = ` AND m.id > COALESCE((SELECT s.seen_id FROM notif_room_seen s WHERE s.username = ? AND s.room = m.room), 0)`;
const NOTIF_MODES = ['all', 'mentions'];
const NOTIF_UNREAD_CAP = 100;
// 部屋ごとの通知オフ。オフにした部屋は、未読数・一覧・プッシュのどれにも出さない
let muteReady = false;
async function muteInit(env) {
  if (muteReady) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS notif_room_mute (username TEXT NOT NULL, room TEXT NOT NULL, PRIMARY KEY (username, room))').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS notif_room_seen (username TEXT NOT NULL, room TEXT NOT NULL, seen_id INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (username, room))').run();
  await coVisitInit(env);
  muteReady = true;
}
// ---- 共同編集の部屋の通知（CO_VISIT_V1）----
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
  const title = typeof body.title === 'string' ? body.title.replace(/\s+/g, ' ').trim().slice(0, 60) : '', now = Date.now();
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
    `SELECT c.room AS room, (SELECT COUNT(*) FROM (SELECT 1 FROM chat_messages m WHERE m.room = c.room AND m.deleted = 0 AND m.hidden = 0 AND lower(m.username) != c.username
        AND m.id > COALESCE((SELECT s.seen_id FROM notif_room_seen s WHERE s.username = c.username AND s.room = c.room), 0) LIMIT 99)) AS n
       FROM notif_co_rooms c WHERE c.username = ? AND NOT EXISTS (SELECT 1 FROM notif_room_mute z WHERE z.username = c.username AND z.room = c.room)`
  ).bind(me).all();
  const out = {};
  for (const x of r.results) out[x.room] = x.n;
  return out;
}
async function mutedRooms(env, me) {
  await muteInit(env);
  const r = await env.DB.prepare('SELECT room FROM notif_room_mute WHERE username = ?').bind(me).all();
  return r.results.map(x => x.room);
}
const inList = a => a.length ? a.map(() => '?').join(',') : "''";
   // 数えるのは100件まで（画面は 99+）

async function notifPrefs(env, user) {
  const me = user.u.toLowerCase();
  const sel = 'SELECT mode, all_seen_id FROM notif_prefs WHERE username = ?';
  let p = await env.DB.prepare(sel).bind(me).first();
  if (!p) {
    // はじめての人は「all」で始める。いまの最新までを既読にして、過去の発言がまとめて未読にならないようにする
    await env.DB.prepare(
      `INSERT OR IGNORE INTO notif_prefs (username, mode, all_seen_id, updated_at)
       VALUES (?, 'all', (SELECT COALESCE(MAX(id), 0) FROM chat_messages), ?)`
    ).bind(me, Date.now()).run();
    p = await env.DB.prepare(sel).bind(me).first();
  }
  return { mode: p && p.mode === 'mentions' ? 'mentions' : 'all', seen: p ? p.all_seen_id : 0 };
}

// room を渡したときは、その部屋（いま開いて読んでいる部屋）の分は数えない
async function unreadCount(env, user, prefs, room) {
  const me = user.u.toLowerCase();
  const ex = typeof room === 'string' && (CHAT_ROOMS.includes(room) || CO_ROOM_RE.test(room)) ? room : '';
  const mu = await mutedRooms(env, me);
  const r = await env.DB.prepare(`SELECT COUNT(*) AS c ${NOTIF_VISIBLE} AND n.is_read = 0 AND n.room != ? AND n.room NOT IN (${inList(mu)})`).bind(me, ex, ...mu).first();
  let n = r ? r.c : 0;
  prefs = prefs || await notifPrefs(env, user);
  if (prefs.mode === 'all') {
    const q = await env.DB.prepare(
      `SELECT COUNT(*) AS c FROM (SELECT 1 ${NOTIF_MSG_WHERE}${NOTIF_ROOMSEEN} AND m.room != ? AND m.room NOT IN (${inList(mu)}) AND m.id > ? LIMIT ${NOTIF_UNREAD_CAP})`
    ).bind(me, me, me, me, ex, ...mu, prefs.seen).first();
    n += q ? q.c : 0;
  }
  return n;
}

// 部屋ごとの未読の通知の数（ベルの数字の内訳。通知オフの部屋は含めない）
async function unreadByRoom(env, user, prefs) {
  const me = user.u.toLowerCase();
  const mu = await mutedRooms(env, me);
  const out = {};
  const a = await env.DB.prepare(`SELECT n.room AS room, COUNT(*) AS c ${NOTIF_VISIBLE} AND n.is_read = 0 AND n.room NOT IN (${inList(mu)}) GROUP BY n.room`).bind(me, ...mu).all();
  for (const r of a.results) out[r.room] = r.c;
  prefs = prefs || await notifPrefs(env, user);
  if (prefs.mode === 'all') {
    const b = await env.DB.prepare(`SELECT m.room AS room, COUNT(*) AS c ${NOTIF_MSG_WHERE}${NOTIF_ROOMSEEN} AND m.room NOT IN (${inList(mu)}) AND m.id > ? GROUP BY m.room`).bind(me, me, me, me, ...mu, prefs.seen).all();
    for (const r of b.results) out[r.room] = (out[r.room] || 0) + r.c;
  }
  return out;
}

async function notifList(request, env) {
  const user = await requireUser(request, env);
  const me = user.u.toLowerCase();
  const prefs = await notifPrefs(env, user);
  const mu = await mutedRooms(env, me);
  const rows = await env.DB.prepare(
    `SELECT n.id, n.kind, n.message_id, n.room, n.from_username, n.snippet, n.created_at, n.is_read
       ${NOTIF_VISIBLE} AND n.room NOT IN (${inList(mu)}) ORDER BY n.id DESC LIMIT ?`
  ).bind(me, ...mu, NOTIF_PAGE).all();
  let items = rows.results.map(r => ({ id: r.id, kind: r.kind, message_id: r.message_id, room: r.room,
    from_username: r.from_username, snippet: r.snippet, created_at: r.created_at, read: !!r.is_read }));

  if (prefs.mode === 'all') {
    const msgs = await env.DB.prepare(
      `SELECT m.id, m.room, m.username, m.content, m.created_at ${NOTIF_MSG_WHERE}${NOTIF_ROOMSEEN} AND m.created_at > ? AND m.room NOT IN (${inList(mu)})
        ORDER BY m.id DESC LIMIT ?`
    ).bind(me, me, me, me, Date.now() - NOTIF_KEEP, ...mu, NOTIF_PAGE).all();
    for (const r of msgs.results) {
      items.push({ id: 0, kind: 'message', message_id: r.id, room: r.room, from_username: r.username,
        snippet: String(r.content || '').replace(/\s+/g, ' ').slice(0, 80) || '[添付]',
        created_at: r.created_at, read: r.id <= prefs.seen });
    }
    items.sort((a, b) => (b.created_at - a.created_at) || (b.message_id - a.message_id));
    items = items.slice(0, NOTIF_PAGE);
  }
  if (items.some(x => CO_ROOM_RE.test(x.room))) {
    const t = {};
    for (const x of (await env.DB.prepare('SELECT room, title FROM notif_co_rooms WHERE username = ?').bind(me).all()).results) t[x.room] = x.title;
    for (const x of items) if (CO_ROOM_RE.test(x.room)) x.room_title = t[x.room] || '';
  }
  return json({ items, unread: await unreadCount(env, user, prefs), mode: prefs.mode, muted: mu });
}

async function notifCount(request, env) {
  const user = await requireUser(request, env);
  return json({ unread: await unreadCount(env, user, undefined, new URL(request.url).searchParams.get('room')) });
}

async function notifRead(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const me = user.u.toLowerCase();
  await notifPrefs(env, user);   // 行がなければ作る（既読位置を持つ行）
  const LATEST = '(SELECT COALESCE(MAX(id), 0) FROM chat_messages)';
  if (typeof body.room === 'string' && (CHAT_ROOMS.includes(body.room) || CO_ROOM_RE.test(body.room)) && Number.isInteger(body.upto) && body.upto > 0) {
    // その部屋を開いて、upto までのメッセージを読んだとき。
    //   ・その部屋の返信・メンションの通知を、upto までは既読にする
    //   ・「すべてのメッセージ」の既読位置は、他の部屋に未読の発言があるときは、その手前までしか進めない（他の部屋の未読を消さないため）
    await muteInit(env);
    await env.DB.prepare('INSERT INTO notif_room_seen (username, room, seen_id) VALUES (?, ?, ?) ON CONFLICT(username, room) DO UPDATE SET seen_id = MAX(seen_id, excluded.seen_id)').bind(me, body.room, body.upto).run();
    await env.DB.batch([
      env.DB.prepare('UPDATE chat_notifications SET is_read = 1 WHERE to_username = ? AND room = ? AND message_id <= ? AND is_read = 0').bind(me, body.room, body.upto),
      env.DB.prepare(
        `UPDATE notif_prefs SET all_seen_id = MAX(all_seen_id, MIN(?, ${LATEST}, COALESCE((SELECT MIN(m.id) - 1 ${NOTIF_MSG_WHERE}${NOTIF_ROOMSEEN} AND m.room != ? AND m.id > notif_prefs.all_seen_id), ?))) WHERE username = ?`
      ).bind(body.upto, me, me, me, me, body.room, body.upto, me),
    ]);
    return json({ unread: await unreadCount(env, user, undefined, body.room) });
  } else if (body.all === true) {
    await muteInit(env);
    await env.DB.batch([
      env.DB.prepare('UPDATE chat_notifications SET is_read = 1 WHERE to_username = ? AND is_read = 0').bind(me),
      env.DB.prepare(`UPDATE notif_prefs SET all_seen_id = ${LATEST} WHERE username = ?`).bind(me),
      env.DB.prepare(`INSERT INTO notif_room_seen (username, room, seen_id) SELECT username, room, ${LATEST} FROM notif_co_rooms WHERE username = ? ON CONFLICT(username, room) DO UPDATE SET seen_id = MAX(seen_id, excluded.seen_id)`).bind(me),
    ]);
  } else if (Number.isInteger(body.upto) && body.upto > 0) {
    // 「すべてのメッセージ」の発言を開いたとき。そのメッセージまでを既読にする（戻ることはない）
    await env.DB.prepare(
      `UPDATE notif_prefs SET all_seen_id = MAX(all_seen_id, MIN(?, ${LATEST})) WHERE username = ?`
    ).bind(body.upto, me).run();
  } else if (Number.isInteger(body.id)) {
    await env.DB.prepare('UPDATE chat_notifications SET is_read = 1 WHERE id = ? AND to_username = ?').bind(body.id, me).run();
  } else {
    throw new HttpError(400, 'bad_request');
  }
  return json({ unread: await unreadCount(env, user) });
}

async function notifSettingsGet(request, env) {
  const user = await requireUser(request, env);
  const prefs = await notifPrefs(env, user);
  return json({ mode: prefs.mode, muted: await mutedRooms(env, user.u.toLowerCase()) });
}

async function notifSettingsPut(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  if (body && typeof body.room === 'string' && typeof body.muted === 'boolean') {
    // 部屋ごとの通知オン/オフ
    if (!(CHAT_ROOMS.includes(body.room) || /^progress-/.test(body.room) || body.room.length <= 40 && /^[a-z0-9_-]+$/.test(body.room))) throw new HttpError(400, 'bad_room');
    const me = user.u.toLowerCase();
    await muteInit(env);
    if (body.muted) await env.DB.prepare('INSERT OR IGNORE INTO notif_room_mute (username, room) VALUES (?, ?)').bind(me, body.room).run();
    else await env.DB.prepare('DELETE FROM notif_room_mute WHERE username = ? AND room = ?').bind(me, body.room).run();
    const prefs = await notifPrefs(env, user);
    return json({ mode: prefs.mode, muted: await mutedRooms(env, me), unread: await unreadCount(env, user, prefs) });
  }
  if (!body || !NOTIF_MODES.includes(body.mode)) throw new HttpError(400, 'bad_mode');
  // 「mentions」から「all」に変えた瞬間は、いまの最新までを既読にする（昔の発言がまとめて未読にならないように）。
  // 同じ設定のまま送られたときは、既読位置を動かさない。
  await env.DB.prepare(
    `INSERT INTO notif_prefs (username, mode, all_seen_id, updated_at)
     VALUES (?, ?, (SELECT COALESCE(MAX(id), 0) FROM chat_messages), ?)
     ON CONFLICT(username) DO UPDATE SET
       all_seen_id = CASE WHEN notif_prefs.mode != excluded.mode THEN excluded.all_seen_id ELSE notif_prefs.all_seen_id END,
       mode = excluded.mode,
       updated_at = excluded.updated_at`
  ).bind(user.u.toLowerCase(), body.mode, Date.now()).run();
  return json({ mode: body.mode, muted: await mutedRooms(env, user.u.toLowerCase()), unread: await unreadCount(env, user) });
}



// ---------- スタジオ通知 ----------
// 好きなスタジオのIDを登録すると、コメント・フォロー（フォロワーの増加）・作品の追加を通知する。
//   GET    /api/chat/studio-watch            -> { watches: [{ studio_id, title, on_comment, on_follow, on_project }], events: [...], unread }
//   POST   /api/chat/studio-watch { studio_id }                      -> { watch }  （登録。いまの状態を基準にするので、昔のものは通知しない）
//   PUT    /api/chat/studio-watch { studio_id, on_comment?, on_follow?, on_project? } -> { ok }
//   DELETE /api/chat/studio-watch?studio_id=                         -> { ok }
//   POST   /api/chat/studio-watch/read                               -> { ok }     （すべて既読）
// Scratch の API は、一覧が開かれたとき（30秒に1回まで）に見に行く。cron は要らない。
// Scratch は、だれがフォローしたかを公開していないので、フォローは「フォロワーが+N人」で知らせる。
const SW_INTERVAL = 30 * 1000;   // Scratch には「変わったら知らせる」仕組みがないので、30秒ごとに見に行く
const SW_MAX = 10;
const SW_KEEP = 30 * 24 * 60 * 60 * 1000;
const SW_MAX_EVENTS_PER_CHECK = 10;
let swReady = false;
async function swInit(env) {
  if (swReady) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS studio_watch (username TEXT NOT NULL, studio_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT \'\', on_comment INTEGER NOT NULL DEFAULT 1, on_follow INTEGER NOT NULL DEFAULT 1, on_project INTEGER NOT NULL DEFAULT 1, last_comment_id INTEGER NOT NULL DEFAULT 0, followers INTEGER NOT NULL DEFAULT 0, projects TEXT NOT NULL DEFAULT \'[]\', checked_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (username, studio_id))').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS studio_events (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, studio_id TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT NOT NULL DEFAULT \'\', snippet TEXT NOT NULL DEFAULT \'\', created_at INTEGER NOT NULL, is_read INTEGER NOT NULL DEFAULT 0)').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_studio_events_user ON studio_events (username, id)').run();
  swReady = true;
}
function swId(v) { const t = String(v || '').trim().match(/(?:studios\/)?(\d{1,12})/); return t ? t[1] : ''; }
async function swFetchJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'scratch-twc/1.0' } });
  if (r.status === 404) throw new HttpError(404, 'studio_not_found');
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
}
// スタジオの、いまの様子を取る（必要なものだけ）
async function swSnapshot(id, need) {
  const info = await swFetchJson(`${SCRATCH_API}/studios/${id}`);
  const out = { title: String(info.title || '').slice(0, 100), followers: Number(info.stats && info.stats.followers) || 0, comments: null, projects: null };
  if (need.comment) {
    try { const l = await swFetchJson(`${SCRATCH_API}/studios/${id}/comments?limit=20`); if (Array.isArray(l)) out.comments = l; } catch (e) { if (e instanceof HttpError) throw e; }
  }
  if (need.project) {
    try { const l = await swFetchJson(`${SCRATCH_API}/studios/${id}/projects/?limit=40`); if (Array.isArray(l)) out.projects = l; } catch (e) { if (e instanceof HttpError) throw e; }
  }
  return out;
}
function swTrim(t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 80); }
// 1つの登録を見に行って、新しいことがあれば通知を作る。first=true のときは、基準を決めるだけ
async function swCheck(env, w, first) {
  const need = { comment: !!w.on_comment || first, project: !!w.on_project || first };
  const snap = await swSnapshot(w.studio_id, need);
  const now = Date.now();
  const me = w.username;
  const ev = [];
  let lastC = w.last_comment_id, seen = [];
  try { seen = JSON.parse(w.projects || '[]'); } catch (e) { seen = []; }
  if (snap.comments) {
    const maxC = snap.comments.reduce((m, c) => Math.max(m, Number(c.id) || 0), 0);
    if (!first && w.on_comment) {
      const fresh = snap.comments.filter(c => Number(c.id) > lastC && String(c.author && c.author.username || '').toLowerCase() !== me).sort((a, b) => a.id - b.id);
      for (const c of fresh.slice(-SW_MAX_EVENTS_PER_CHECK)) ev.push(['comment', c.author && c.author.username || '', swTrim(c.content)]);
    }
    if (maxC > lastC) lastC = maxC;
  }
  if (snap.projects) {
    const ids = snap.projects.map(p => String(p.id));
    if (!first && w.on_project) {
      const known = new Set(seen);
      for (const p of snap.projects.filter(p => !known.has(String(p.id))).slice(0, SW_MAX_EVENTS_PER_CHECK)) {
        ev.push(['project', String(p.username || p.author && p.author.username || p.actor_id || ''), swTrim(p.title) || String(p.id)]);
      }
    }
    seen = Array.from(new Set(ids.concat(seen))).slice(0, 200);
  }
  if (!first && w.on_follow && snap.followers > w.followers && w.followers > 0) ev.push(['follow', '', '+' + (snap.followers - w.followers) + ' / ' + snap.followers]);
  const stmts = [env.DB.prepare('UPDATE studio_watch SET title = ?, last_comment_id = ?, followers = ?, projects = ?, checked_at = ? WHERE username = ? AND studio_id = ?')
    .bind(snap.title || w.title, lastC, snap.followers, JSON.stringify(seen), now, me, w.studio_id)];
  for (const [kind, actor, snippet] of ev) {
    stmts.push(env.DB.prepare('INSERT INTO studio_events (username, studio_id, kind, actor, snippet, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(me, w.studio_id, kind, actor, snippet, now));
  }
  await env.DB.batch(stmts);
  if (ev.length) await swPush(env, me, w.studio_id, snap.title || w.title, ev).catch(e => console.error('studio push', e));
  return snap.title;
}
// 新しいことがあったら、その人の端末にプッシュ通知を送る（アプリを閉じていても届く）
async function swPush(env, me, studioId, title, ev) {
  if (!env.VAPID_PRIVATE_JWK) return;
  const subs = (await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE username = ? LIMIT 10').bind(me).all()).results || [];
  if (!subs.length) return;
  const LB = { comment: 'コメント', project: '作品追加', follow: 'フォロー' };
  const first = ev[0];
  const body = ev.length === 1
    ? (first[0] === 'follow' ? 'フォロワーが増えました ' + first[2] : (first[1] || '?') + ' さんの' + LB[first[0]] + '\n' + first[2])
    : ev.length + '件の新着（' + [...new Set(ev.map(e => LB[e[0]]))].join('・') + '）';
  await Promise.allSettled(subs.map(async (sub) => {
    const status = await sendPush(env, sub, { title: title || 'スタジオ通知', body, url: 'https://scratch.mit.edu/studios/' + studioId + '/', tag: 'studio-' + studioId });
    if (status === 404 || status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).run();
  }));
}
// 家のサーバー（Node）では、画面を開いていなくても、30秒ごとに見に行く。Cloudflare 上では動かさない
let swLoop = false;
function swStartLoop(env) {
  if (swLoop || typeof process === 'undefined' || !process.versions || !process.versions.node || typeof setInterval !== 'function') return;
  swLoop = true;
  const tick = async () => {
    try {
      await swInit(env);
      const rows = (await env.DB.prepare('SELECT * FROM studio_watch WHERE checked_at < ? ORDER BY checked_at LIMIT 30').bind(Date.now() - SW_INTERVAL).all()).results || [];
      for (const w of rows) {
        try { await swCheck(env, w, false); }
        catch (e) { await env.DB.prepare('UPDATE studio_watch SET checked_at = ? WHERE username = ? AND studio_id = ?').bind(Date.now() - SW_INTERVAL + 60 * 1000, w.username, w.studio_id).run(); }
      }
    } catch (e) { console.error('studio loop', e); }
  };
  const t = setInterval(tick, SW_INTERVAL);
  if (t && t.unref) t.unref();
}
async function swEnsureFresh(env, me) {
  const now = Date.now();
  const rows = (await env.DB.prepare('SELECT * FROM studio_watch WHERE username = ? AND checked_at < ?').bind(me, now - SW_INTERVAL).all()).results || [];
  await Promise.all(rows.map(async (w) => {
    try { await swCheck(env, w, false); }
    catch (e) { await env.DB.prepare('UPDATE studio_watch SET checked_at = ? WHERE username = ? AND studio_id = ?').bind(now - SW_INTERVAL + 60 * 1000, me, w.studio_id).run(); }   // 失敗したら、1分後にまた
  }));
}
async function swList(request, env) {
  const user = await requireUser(request, env);
  const me = user.u.toLowerCase();
  await swInit(env);
  await swEnsureFresh(env, me);
  const watches = ((await env.DB.prepare('SELECT studio_id, title, on_comment, on_follow, on_project FROM studio_watch WHERE username = ? ORDER BY rowid').bind(me).all()).results || [])
    .map(w => ({ studio_id: w.studio_id, title: w.title, on_comment: !!w.on_comment, on_follow: !!w.on_follow, on_project: !!w.on_project }));
  const events = ((await env.DB.prepare('SELECT id, studio_id, kind, actor, snippet, created_at, is_read FROM studio_events WHERE username = ? ORDER BY id DESC LIMIT 50').bind(me).all()).results || [])
    .map(e => ({ id: e.id, studio_id: e.studio_id, kind: e.kind, actor: e.actor, snippet: e.snippet, created_at: e.created_at, read: !!e.is_read }));
  const unread = (await env.DB.prepare('SELECT COUNT(*) AS c FROM studio_events WHERE username = ? AND is_read = 0').bind(me).first()).c;
  await env.DB.prepare('DELETE FROM studio_events WHERE created_at < ?').bind(Date.now() - SW_KEEP).run();
  return json({ watches, events, unread });
}
async function swAdd(request, env) {
  const user = await requireUser(request, env);
  const me = user.u.toLowerCase();
  const body = await readJson(request);
  const id = swId(body && body.studio_id);
  if (!id) throw new HttpError(400, 'bad_studio');
  await swInit(env);
  const n = (await env.DB.prepare('SELECT COUNT(*) AS c FROM studio_watch WHERE username = ?').bind(me).first()).c;
  const ex = await env.DB.prepare('SELECT 1 FROM studio_watch WHERE username = ? AND studio_id = ?').bind(me, id).first();
  if (ex) throw new HttpError(409, 'already');
  if (n >= SW_MAX) throw new HttpError(400, 'too_many');
  try { await swSnapshot(id, {}); } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(502, 'scratch_unreachable'); }
  await env.DB.prepare('INSERT INTO studio_watch (username, studio_id) VALUES (?, ?)').bind(me, id).run();
  let title = '';
  try { title = await swCheck(env, { username: me, studio_id: id, title: '', on_comment: 1, on_follow: 1, on_project: 1, last_comment_id: 0, followers: 0, projects: '[]' }, true); }
  catch (e) { await env.DB.prepare('DELETE FROM studio_watch WHERE username = ? AND studio_id = ?').bind(me, id).run(); throw (e instanceof HttpError ? e : new HttpError(502, 'scratch_unreachable')); }
  return json({ watch: { studio_id: id, title, on_comment: true, on_follow: true, on_project: true } }, 201);
}
async function swUpdate(request, env) {
  const user = await requireUser(request, env);
  const me = user.u.toLowerCase();
  const body = await readJson(request);
  const id = swId(body && body.studio_id);
  if (!id) throw new HttpError(400, 'bad_studio');
  await swInit(env);
  for (const k of ['on_comment', 'on_follow', 'on_project']) {
    if (typeof body[k] === 'boolean') await env.DB.prepare(`UPDATE studio_watch SET ${k} = ? WHERE username = ? AND studio_id = ?`).bind(body[k] ? 1 : 0, me, id).run();
  }
  return json({ ok: true });
}
async function swRemove(request, env, url) {
  const user = await requireUser(request, env);
  const me = user.u.toLowerCase();
  const id = swId(url.searchParams.get('studio_id'));
  if (!id) throw new HttpError(400, 'bad_studio');
  await swInit(env);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM studio_watch WHERE username = ? AND studio_id = ?').bind(me, id),
    env.DB.prepare('DELETE FROM studio_events WHERE username = ? AND studio_id = ?').bind(me, id),
  ]);
  return json({ ok: true });
}
async function swRead(request, env) {
  const user = await requireUser(request, env);
  await swInit(env);
  await env.DB.prepare('UPDATE studio_events SET is_read = 1 WHERE username = ? AND is_read = 0').bind(user.u.toLowerCase()).run();
  return json({ ok: true });
}

// ---------- 外部チュートリアル（YouTube・サイトのリンクを集めて表示） ----------
//   GET  /api/chat/tutorials?q=&offset=   -> { items: [{ id, url, kind, yt_id, title, thumb, source, origin }], more }
//   POST /api/chat/tutorials { url }      -> { item }   (要ログイン。URLからタイトルとサムネイルを自動で取る。承認は不要)
//   POST /api/chat/tutorials/:id/report   -> { hidden } (要ログイン。3人が報告すると自動で非表示)
//   POST /api/chat/tutorials/:id/delete   -> { ok }     (追加した本人だけ)
// 自動収集: 一覧が開かれたとき、前回から1日たっていれば裏で実行する（cron は要らない）。
//   YouTube … env.YT_API_KEY があれば、キーワード検索して、再生数・高評価率・長さで自動で絞る
//   サイト … env.BRAVE_API_KEY か、env.GOOGLE_CSE_KEY と env.GOOGLE_CSE_CX があれば、検索で見つけたページのタイトルと画像だけ取る
// 保存するのは、リンク・タイトル・サムネイルのURL・サイト名だけ（本文や動画は保存しない）。
const TUT_PAGE = 24;   // TUT_V3 TUT_V4
const TUT_REPORT_HIDE = 3;
const TUT_INTERVAL = 24 * 3600 * 1000;   // 1日1回（TUT_V2）
const TUT_QUERIES = ['Scratch 使い方', 'スクラッチ プログラミング 作り方', 'Scratch ゲーム 作り方', 'Scratch 3D 作り方', 'Scratch 変数 解説', 'Scratch 拡張機能 使い方', 'Scratch tutorial', 'Scratch game tutorial', 'Scratch 数学 グラフ', 'Scratch 物理 シミュレーション', 'Scratch クローン 使い方', 'Scratch リスト 配列 解説', 'Scratch 関数 ブロック定義 作り方', 'Scratch 当たり判定 作り方', 'Scratch アクションゲーム 作り方', 'Scratch RPG 作り方', 'Scratch シューティング 作り方', 'Scratch クラウド変数 使い方', 'Scratch ペン 描画 作り方', 'Scratch 高速化 テクニック'];
let tutReady = false;
async function tutInit(env) {
  if (tutReady) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS tutorials (id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, yt_id TEXT, title TEXT NOT NULL, thumb TEXT, source TEXT, origin TEXT NOT NULL, added_by TEXT, created_at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS tutorial_reports (tutorial_id INTEGER NOT NULL, username TEXT NOT NULL, PRIMARY KEY (tutorial_id, username))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS tutorial_meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)'),
  ]);
  tutReady = true;
}

function tutHostOK(h) {
  h = String(h || '').toLowerCase();
  if (!h || !h.includes('.') || h === 'localhost' || /\.(local|internal|localdomain|lan|home|arpa)$/.test(h)) return false;
  if (/^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return false;   // IPアドレス直指定は不可
  return true;
}
function tutYtId(u) {
  const h = u.hostname.replace(/^www\.|^m\./, '');
  let id = '';
  if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (h === 'youtube.com' || h === 'music.youtube.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
    else { const m = /^\/(shorts|embed|live)\/([\w-]{11})/.exec(u.pathname); if (m) id = m[2]; }
  }
  return /^[\w-]{11}$/.test(id) ? id : '';
}
const tutDecode = t => String(t || '').replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39);/gi, (m, e) => {
  e = e.toLowerCase();
  if (e === 'amp') return '&'; if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'quot') return '"'; if (e === 'apos' || e === '#39') return "'";
  const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
}).trim();

// ページのタイトル・画像・サイト名だけを取る（本文は使わない）。リダイレクトは1回ずつホストを確かめて追う
async function tutFetchMeta(rawUrl) {
  let u = new URL(rawUrl), html = '';
  for (let i = 0; i < 4; i++) {
    if (u.protocol !== 'https:' || u.port || !tutHostOK(u.hostname)) return null;
    const r = await fetch(u.href, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; scratch-TWC link preview)', Accept: 'text/html' }, signal: AbortSignal.timeout(7000) });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u); continue; }
    if (!r.ok || !/html/i.test(r.headers.get('content-type') || '')) return null;
    const reader = r.body.getReader(); let got = 0;
    const dec = new TextDecoder('utf-8', { fatal: false });
    while (got < 300000) { const { done, value } = await reader.read(); if (done) break; got += value.length; html += dec.decode(value, { stream: true }); if (/<\/head>/i.test(html)) break; }
    reader.cancel().catch(() => {});
    break;
  }
  if (!html) return null;
  const meta = name => {
    const re = new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]*>', 'i');
    const m = re.exec(html); if (!m) return '';
    const c = /content=(?:"([^"]*)"|'([^']*)')/i.exec(m[0]);
    return c ? tutDecode(c[1] || c[2] || '') : '';
  };
  const t = meta('og:title') || meta('twitter:title') || tutDecode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '');
  let img = meta('og:image') || meta('twitter:image');
  try { img = img ? new URL(img, u).href : ''; if (!/^https:/.test(img)) img = ''; } catch (e) { img = ''; }
  return { url: u.href.split('#')[0], title: t.replace(/\s+/g, ' ').slice(0, 140), thumb: img.slice(0, 500), source: (meta('og:site_name') || u.hostname.replace(/^www\./, '')).slice(0, 60) };
}

async function tutResolve(rawUrl) {
  let u; try { u = new URL(rawUrl); } catch (e) { throw new HttpError(400, 'bad_url'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new HttpError(400, 'bad_url');
  u.protocol = 'https:';
  const yt = tutYtId(u);
  if (yt) {
    const o = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + yt), { signal: AbortSignal.timeout(7000) });
    if (!o.ok) throw new HttpError(400, 'tut_not_found');
    const j = await o.json();
    return { url: 'https://www.youtube.com/watch?v=' + yt, kind: 'youtube', yt_id: yt, title: String(j.title || '').slice(0, 140), thumb: 'https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg', source: 'YouTube' + (j.author_name ? ' · ' + String(j.author_name).slice(0, 40) : '') };
  }
  if (!tutHostOK(u.hostname) || u.port) throw new HttpError(400, 'bad_url');
  let m = null; try { m = await tutFetchMeta(u.href); } catch (e) {}
  if (!m || !m.title) throw new HttpError(400, 'tut_not_found');
  return { url: m.url, kind: 'web', yt_id: null, title: m.title, thumb: m.thumb, source: m.source };
}

async function tutSave(env, r, origin, by) {
  const res = await env.DB.prepare(
    'INSERT OR IGNORE INTO tutorials (url, kind, yt_id, title, thumb, source, origin, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(r.url, r.kind, r.yt_id, r.title, r.thumb || '', r.source || '', origin, by || null, Date.now()).run();
  const row = await env.DB.prepare('SELECT id, url, kind, yt_id, title, thumb, source, origin, hidden FROM tutorials WHERE url = ?').bind(r.url).first();
  return { row, created: !!(res.meta && res.meta.changes) };
}
const tutItem = r => ({ id: r.id, url: r.url, kind: r.kind, yt_id: r.yt_id, title: r.title, thumb: r.thumb, source: r.source, origin: r.origin });

async function tutList(request, env, url) {
  await tutInit(env);
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 60);
  const off = Math.max(0, Math.min(5000, parseInt(url.searchParams.get('offset') || '0', 10) || 0));
  const where = q ? "WHERE hidden = 0 AND (title LIKE ? ESCAPE '\\' OR source LIKE ? ESCAPE '\\')" : 'WHERE hidden = 0';
  const like = '%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%';
  const me = await getUser(request, env).catch(() => null);
  const rows = await env.DB.prepare(`SELECT id, url, kind, yt_id, title, thumb, source, origin, added_by FROM tutorials ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .bind(...(q ? [like, like] : []), TUT_PAGE + 1, off).all();
  const mu = me ? String(me.u).toLowerCase() : '';
  const items = rows.results.slice(0, TUT_PAGE).map(r => ({ ...tutItem(r), mine: !!mu && r.added_by === mu }));
  // 前回の自動収集から時間がたっていたら、裏で実行する（先に時刻を書いて、重複して走らないようにする）
  if (off === 0 && !q) {
    const meta = await env.DB.prepare("SELECT v FROM tutorial_meta WHERE k = 'collected'").first();
    if ((!meta || Date.now() - meta.v > TUT_INTERVAL) && (env.YT_API_KEY || env.BRAVE_API_KEY || env.GOOGLE_CSE_KEY)) {   // キーがないときは、時刻を進めない
      await env.DB.prepare("INSERT INTO tutorial_meta (k, v) VALUES ('collected', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(Date.now()).run();
      const job = tutCollect(env).catch(e => console.error('tutorial collect', e));
      const ctx = CTX.get(request);
      if (ctx && ctx.waitUntil) ctx.waitUntil(job);
    }
  }
  const out = { items, more: rows.results.length > TUT_PAGE };
  if (me && isAdmin(me, env)) {   // 管理者には、収集の状態も返す
    const m2 = await env.DB.prepare("SELECT v FROM tutorial_meta WHERE k = 'collected'").first();
    const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM tutorials WHERE hidden = 0').first();
    out.admin = { keys: !!(env.YT_API_KEY || env.BRAVE_API_KEY || env.GOOGLE_CSE_KEY), youtube: !!env.YT_API_KEY, web: !!(env.BRAVE_API_KEY || (env.GOOGLE_CSE_KEY && env.GOOGLE_CSE_CX)), collected: m2 ? m2.v : 0, total: n ? n.c : 0 };
  }
  return json(out);
}

// 管理者が、いますぐ自動収集を始める（終わるのを待たずに返す）
async function tutCollectNow(request, env) {
  await requireAdmin(request, env);
  await tutInit(env);
  if (!(env.YT_API_KEY || env.BRAVE_API_KEY || env.GOOGLE_CSE_KEY)) throw new HttpError(400, 'tut_no_keys');
  await env.DB.prepare("INSERT INTO tutorial_meta (k, v) VALUES ('collected', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(Date.now()).run();
  const job = tutCollect(env).catch(e => console.error('tutorial collect', e));
  const ctx = CTX.get(request);
  if (ctx && ctx.waitUntil) ctx.waitUntil(job);
  return json({ started: true });
}

async function tutAdd(request, env) {
  const user = await requireUser(request, env);
  await tutInit(env);
  const body = await readJson(request);
  const raw = String((body && body.url) || '').trim().slice(0, 600);
  if (!raw) throw new HttpError(400, 'bad_url');
  const r = await tutResolve(raw);
  const { row, created } = await tutSave(env, r, 'user', user.u.toLowerCase());
  if (!created && row && row.hidden) throw new HttpError(409, 'tut_hidden');   // 報告で非表示になったものは、出し直さない
  return json({ item: tutItem(row), created });
}

async function tutAct(request, env, id, act) {
  const user = await requireUser(request, env);
  await tutInit(env);
  const me = user.u.toLowerCase();
  const row = await env.DB.prepare('SELECT id, added_by, origin FROM tutorials WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'not_found');
  if (act === 'delete') {
    if (row.added_by !== me) throw new HttpError(403, 'forbidden');
    await env.DB.prepare('DELETE FROM tutorials WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }
  await env.DB.prepare('INSERT OR IGNORE INTO tutorial_reports (tutorial_id, username) VALUES (?, ?)').bind(id, me).run();
  const c = await env.DB.prepare('SELECT COUNT(*) AS c FROM tutorial_reports WHERE tutorial_id = ?').bind(id).first();
  const hidden = c.c >= TUT_REPORT_HIDE ? 1 : 0;
  await env.DB.prepare('UPDATE tutorials SET reports = ?, hidden = MAX(hidden, ?) WHERE id = ?').bind(c.c, hidden, id).run();
  return json({ hidden: !!hidden });
}

// ---- 自動収集 ----
const tutIsoSec = d => { const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d || ''); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
const TUT_SCRATCH = /scratch|スクラッチ/i;

async function tutCollect(env) {
  await tutInit(env);
  let added = 0;
  if (env.YT_API_KEY) {
    for (const q of TUT_QUERIES) {   // 全部のキーワードで検索する
      try {
        const s = await (await fetch('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({ part: 'snippet', type: 'video', q, maxResults: '50', videoEmbeddable: 'true', safeSearch: 'strict', relevanceLanguage: /[ぁ-んァ-ン一-龥]/.test(q) ? 'ja' : 'en', key: env.YT_API_KEY }), { signal: AbortSignal.timeout(8000) })).json();
        const ids = (s.items || []).map(i => i.id && i.id.videoId).filter(Boolean);
        if (!ids.length) continue;
        const v = await (await fetch('https://www.googleapis.com/youtube/v3/videos?' + new URLSearchParams({ part: 'snippet,statistics,contentDetails', id: ids.join(','), key: env.YT_API_KEY }), { signal: AbortSignal.timeout(8000) })).json();
        for (const it of v.items || []) {
          const views = +((it.statistics || {}).viewCount || 0), likes = +((it.statistics || {}).likeCount || 0);
          const sec = tutIsoSec((it.contentDetails || {}).duration);
          const title = String((it.snippet || {}).title || '');
          if (!TUT_SCRATCH.test(title) || sec < 120 || sec > 2400 || views < 500) continue;   // 関係ない・短すぎ・長すぎ・ほぼ見られていないものは入れない
          if (likes && views && likes / views < 0.008) continue;                              // 評価の低いものは入れない
          const r = { url: 'https://www.youtube.com/watch?v=' + it.id, kind: 'youtube', yt_id: it.id, title: title.slice(0, 140), thumb: 'https://i.ytimg.com/vi/' + it.id + '/hqdefault.jpg', source: 'YouTube · ' + String((it.snippet || {}).channelTitle || '').slice(0, 40) };
          if ((await tutSave(env, r, 'auto', null)).created) added++;
        }
      } catch (e) { console.error('tutorial youtube', e); }
    }
  }
  const links = [];
  try {
    if (env.BRAVE_API_KEY) {
      for (const q of TUT_QUERIES) {
        const j = await (await fetch('https://api.search.brave.com/res/v1/web/search?' + new URLSearchParams({ q: q + ' チュートリアル', count: '20', country: 'jp' }), { headers: { 'X-Subscription-Token': env.BRAVE_API_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })).json();
        for (const x of (j.web && j.web.results) || []) links.push(x.url);
        await new Promise(r => setTimeout(r, 1100));   // 無料プランは1秒に1回まで
      }
    } else if (env.GOOGLE_CSE_KEY && env.GOOGLE_CSE_CX) {
      for (const q of TUT_QUERIES.slice(0, 10)) {
        const j = await (await fetch('https://www.googleapis.com/customsearch/v1?' + new URLSearchParams({ key: env.GOOGLE_CSE_KEY, cx: env.GOOGLE_CSE_CX, q: q + ' チュートリアル', num: '10', lr: 'lang_ja' }), { signal: AbortSignal.timeout(8000) })).json();
        for (const x of j.items || []) links.push(x.link);
      }
    }
  } catch (e) { console.error('tutorial search', e); }
  let fetched = 0;
  for (const l of [...new Set(links)]) {
    if (fetched >= 120) break;
    try {
      const u = new URL(l);
      if (tutYtId(u) || /(^|\.)(scratch\.mit\.edu|twitter\.com|x\.com|facebook\.com|instagram\.com|tiktok\.com)$/.test(u.hostname)) continue;
      const known = await env.DB.prepare('SELECT 1 FROM tutorials WHERE url = ?').bind(u.href.split('#')[0]).first();
      if (known) continue;
      fetched++;
      const m = await tutFetchMeta(u.href);
      if (!m || !m.title || !m.thumb || !TUT_SCRATCH.test(m.title)) continue;   // タイトルとサムネイルがあり、Scratch の話のものだけ
      if ((await tutSave(env, { url: m.url, kind: 'web', yt_id: null, title: m.title, thumb: m.thumb, source: m.source }, 'auto', null)).created) added++;
    } catch (e) {}
  }
  // 古い自動収集分は消す（1年）
  await env.DB.prepare("DELETE FROM tutorials WHERE origin = 'auto' AND created_at < ?").bind(Date.now() - 365 * 86400000).run();
  return added;
}

// ---------- 動画（Backblaze B2 / S3互換API） ----------
//   POST   /api/chat/videos/start { size, type }  -> { id, upload_url, headers }   (要ログイン。動画(mp4/webm)・写真(jpeg/png/webp)を、B2へ直接アップロードするための一時URL)
//   POST   /api/chat/videos/:id/complete          -> { id, url, type }             (アップロード後に確認。大きすぎたら消す)
//   DELETE /api/chat/videos/:id                   -> { deleted }                   (投稿前の動画を取り消す)
// 投稿は POST /api/chat/messages に video_id を付ける。メッセージを削除すると、動画も消える。
// 設定（worker/B2_SETUP.md）: 変数 B2_ENDPOINT, B2_BUCKET, VIDEO_BASE_URL, VIDEO_TTL_DAYS、
//   シークレット B2_KEY_ID, B2_APP_KEY。未設定なら動画機能は無効（video_enabled: false）。
const VIDEO_MAX_BYTES = 20 * 1024 * 1024;   // B2を使うときの上限。このPCに保存するときは FILE_MAX_MB（既定50）
const VIDEO_PER_DAY = 3;
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;     // ブラウザ側で縮小してから送るので、実際は数百KB程度
const VIDEO_THUMB_MAX_BYTES = 256 * 1024;   // 動画の冒頭から作る小さなJPEGサムネイル
const IMAGE_PER_DAY = 10;
const SB3_TYPE = 'application/x.scratch.sb3';
const SB3_PER_DAY = 5;
const isSb3Type = (t) => t === SB3_TYPE;
// sb3 以外の「その他のファイル」（zip・pdf・音声・txt など）。いつも「ダウンロード」として配る（ページとしては開かせない）
const FILE_TYPE = 'application/x.twc.file';
const FILE_PER_DAY = 10;
const isFileType = (t) => t === SB3_TYPE || t === FILE_TYPE;       // 添付のうち、ダウンロード形式のもの
// 送れない拡張子: 実行ファイル・スクリプト・ページとして開けるもの
const FILE_DENY = new Set(['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'ps1', 'psm1', 'vbs', 'vbe', 'wsf', 'wsh', 'hta', 'jar', 'apk', 'dmg', 'app', 'pkg', 'deb', 'rpm', 'lnk', 'reg', 'dll', 'sys', 'cpl', 'msc', 'html', 'htm', 'xhtml', 'svg', 'swf']);
const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', [SB3_TYPE]: 'sb3', [FILE_TYPE]: 'bin', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// 表示用のファイル名。制御文字と、長すぎる分は落とす
function cleanFileName(raw, fallback) {
  return String(raw || fallback).replace(/[\u0000-\u001f\u007f<>"\\/:*?|]/g, '').trim().slice(0, 100) || fallback;
}
function fileExt(name) {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name);
  return m ? m[1].toLowerCase() : '';
}
function fileMaxBytes(env) {
  const m = Number(env.FILE_MAX_MB);
  return (Number.isFinite(m) && m > 0 ? m : (env.LOCAL_FILES ? 50 : 20)) * 1048576;
}
const isImageType = (t) => String(t).startsWith('image/');
const VIDEO_PRESIGN_SECONDS = 600;

function videoEnabled(env) {
  // VIDEO_BASE_URL が空なら「非公開バケット」。見るときは期限つきの閲覧URLを都度つくる
  if (env.LOCAL_FILES) return !!env.PUBLIC_URL;     // このPC（server.mjs）に保存する
  return !!(env.B2_ENDPOINT && env.B2_BUCKET && env.B2_KEY_ID && env.B2_APP_KEY);
}
function requireVideo(env) {
  if (!videoEnabled(env)) throw new HttpError(503, 'video_disabled');
}
function videoTtlMs(env) {
  const d = Number(env.VIDEO_TTL_DAYS);
  return (Number.isFinite(d) && d > 0 ? d : (env.LOCAL_FILES ? 30 : 14)) * 24 * 3600 * 1000;
}
// B2のライフサイクル設定で消えた後は、再生できないことを知らせる
let _videoThumbColumn = false;
async function ensureVideoThumbnailColumn(env) {
  if (_videoThumbColumn) return;
  const info = await env.DB.prepare('PRAGMA table_info(chat_videos)').all();
  if (!(info.results || []).some(c => c.name === 'thumbnail_id')) {
    try {
      await env.DB.prepare('ALTER TABLE chat_videos ADD COLUMN thumbnail_id TEXT').run();
    } catch (e) {
      const check = await env.DB.prepare('PRAGMA table_info(chat_videos)').all();
      if (!(check.results || []).some(c => c.name === 'thumbnail_id')) throw e;
    }
  }
  _videoThumbColumn = true;
}
function videoInfo(r, env) {
  if (Date.now() - r.video_created > videoTtlMs(env)) return { id: r.video_id, type: r.video_type, expired: true };
  const o = { id: r.video_id, type: r.video_type, _key: r.video_key };
  if (r.video_thumbnail_key) o._thumbnail_key = r.video_thumbnail_key;
  return o;
}

// 閲覧URL。公開バケットならそのまま、非公開なら署名つき。
// 署名の時刻を3日ごとに区切るので、同じファイルのURLは3日間変わらない＝ブラウザが保存したものを使い回せる
// （毎時間変わると、見るたびにB2から取り直すことになり、転送量を食う）。
// 署名の有効期間は6日なので、どの時点でも最低3日は使える。
const VIEW_WINDOW = 3 * 24 * 3600 * 1000;
const VIEW_EXPIRES = 6 * 24 * 3600;
async function mediaUrl(env, key) {
  if (env.LOCAL_FILES) return String(env.PUBLIC_URL).replace(/\/+$/, '') + '/f/' + key.replace(/^v\//, '');
  if (env.VIDEO_BASE_URL) return String(env.VIDEO_BASE_URL).replace(/\/+$/, '') + '/' + key;
  const now = Math.floor(Date.now() / VIEW_WINDOW) * VIEW_WINDOW;
  // ブラウザに長く覚えさせる指定。うまく働かないときは VIEW_CACHE_SECONDS = "0" にすると外れる
  const cache = Number(env.VIEW_CACHE_SECONDS === undefined || env.VIEW_CACHE_SECONDS === '' ? 604800 : env.VIEW_CACHE_SECONDS);
  return presignUrl({
    method: 'GET', host: `${env.B2_BUCKET}.${env.B2_ENDPOINT}`, path: '/' + key,
    region: regionOf(env.B2_ENDPOINT), keyId: env.B2_KEY_ID, secret: env.B2_APP_KEY,
    now, expires: VIEW_EXPIRES,
    extraQuery: cache > 0 ? { 'response-cache-control': `private, max-age=${Math.floor(cache)}, immutable` } : undefined,
  });
}
async function attachMediaUrls(env, rows) {
  for (const m of rows) {
    for (const k of ['video', 'image', 'file']) {
      const x = m[k];
      if (x && x._key) { x.url = await mediaUrl(env, x._key); delete x._key; }
      if (x && x._thumbnail_key) { x.thumbnail_url = await mediaUrl(env, x._thumbnail_key); delete x._thumbnail_key; }
    }
  }
  return rows;
}

// --- AWS Signature V4（S3互換。B2用） ---
const enc = new TextEncoder();
function hex(buf) { return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function sha256Hex(data) { return hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data)); }
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
async function signingKey(secret, date, region) {
  let k = await hmac(enc.encode('AWS4' + secret), date);
  k = await hmac(k, region);
  k = await hmac(k, 's3');
  return hmac(k, 'aws4_request');
}
function rfc3986(s) { return encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()); }
function amzDates(now) {
  const iso = new Date(now).toISOString().replace(/[:-]|\.\d{3}/g, '');   // 20130524T000000Z
  return { amzDate: iso, date: iso.slice(0, 8) };
}
function regionOf(endpoint) {                       // s3.us-west-004.backblazeb2.com -> us-west-004
  const m = String(endpoint).match(/^s3\.([^.]+)\./);
  return m ? m[1] : 'us-east-1';
}

// 署名付きURL（クエリ方式）。signHeaders は署名に含めるヘッダー（host以外）
async function presignUrl({ method, host, path, region, keyId, secret, now, expires, signHeaders, extraQuery }) {
  const { amzDate, date } = amzDates(now);
  const scope = `${date}/${region}/s3/aws4_request`;
  const headers = { host, ...(signHeaders || {}) };
  const names = Object.keys(headers).map(h => h.toLowerCase()).sort();
  const signedHeaders = names.join(';');
  const q = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${keyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': signedHeaders,
    ...(extraQuery || {}),
  };
  const canonicalQuery = Object.keys(q).sort().map(k => `${rfc3986(k)}=${rfc3986(q[k])}`).join('&');
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  const canonicalHeaders = names.map(n => `${n}:${lower[n]}\n`).join('');
  const canonicalRequest = [method, path, canonicalQuery, canonicalHeaders, signedHeaders, 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest)].join('\n');
  const sig = hex(await hmac(await signingKey(secret, date, region), toSign));
  return `https://${host}${path}?${canonicalQuery}&X-Amz-Signature=${sig}`;
}

// HEAD / DELETE も、アップロードと同じ「署名つきURL」で送る（実際に通ることを確認済みの方式）
async function s3Fetch(env, method, key, extraHeaders) {
  const url = await presignUrl({
    method,
    host: `${env.B2_BUCKET}.${env.B2_ENDPOINT}`,
    path: '/' + key,
    region: regionOf(env.B2_ENDPOINT),
    keyId: env.B2_KEY_ID, secret: env.B2_APP_KEY,
    now: Date.now(), expires: 120,
  });
  return fetch(url, { method, headers: extraHeaders || {} });
}

async function b2Delete(env, key) {
  if (env.LOCAL_FILES) { try { await env.LOCAL_FILES.remove(key); } catch (e) { console.error('file delete failed', key, e); } return; }
  try { await s3Fetch(env, 'DELETE', key); } catch (e) { console.error('b2 delete failed', key, e); }
}

async function deleteVideoThumbnail(env, id) {
  if (!id) return;
  const t = await env.DB.prepare("SELECT object_key FROM chat_videos WHERE id = ?").bind(id).first();
  if (t && videoEnabled(env)) await b2Delete(env, t.object_key);
  await env.DB.prepare("UPDATE chat_videos SET state = 'deleted' WHERE id = ?").bind(id).run();
}
async function deleteVideosOfMessage(env, messageId) {
  if (!videoEnabled(env)) return;
  await ensureVideoThumbnailColumn(env);
  const rows = await env.DB.prepare("SELECT id, object_key, thumbnail_id FROM chat_videos WHERE message_id = ? AND state != 'deleted'").bind(messageId).all();
  for (const v of rows.results) {
    await b2Delete(env, v.object_key);
    if (v.thumbnail_id) await deleteVideoThumbnail(env, v.thumbnail_id);
    await env.DB.prepare("UPDATE chat_videos SET state = 'deleted', thumbnail_id = NULL WHERE id = ?").bind(v.id).run();
  }
}

async function videoStart(request, env) {
  const user = await requireUser(request, env);
  requireVideo(env);
  await ensureVideoThumbnailColumn(env);
  const body = await readJson(request);
  const type = String(body.type || '');
  const size = body.size;
  if (!VIDEO_TYPES[type]) throw new HttpError(400, 'bad_video_type');
  const image = isImageType(type), sb3 = isSb3Type(type), gen = type === FILE_TYPE;
  const hasThumbnail = ['video/mp4', 'video/webm', 'video/quicktime'].includes(type);
  if (!Number.isInteger(size) || size < 1) throw new HttpError(400, 'bad_video_size');
  const maxBytes = image ? IMAGE_MAX_BYTES : (env.LOCAL_FILES ? fileMaxBytes(env) : VIDEO_MAX_BYTES);
  if (size > maxBytes) throw new HttpError(413, image ? 'image_too_big' : sb3 ? 'sb3_too_big' : gen ? 'file_too_big' : 'video_too_big');
  // その他のファイル: 元の名前と拡張子を確かめる
  let fname = '', ext = VIDEO_TYPES[type];
  if (gen) {
    fname = cleanFileName(body.name, 'file');
    ext = fileExt(fname) || 'bin';
    if (FILE_DENY.has(ext)) throw new HttpError(400, 'bad_file_type');
  }

  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');

  const now = Date.now();
  const used = await env.DB.prepare(
    `SELECT COUNT(*) AS c FROM chat_videos WHERE user_id = ? AND created_at > ? AND state != 'deleted'
       AND ${image ? "content_type LIKE 'image/%' AND id NOT IN (SELECT thumbnail_id FROM chat_videos WHERE thumbnail_id IS NOT NULL)" : sb3 ? `content_type = '${SB3_TYPE}'` : gen ? `content_type = '${FILE_TYPE}'` : `content_type NOT LIKE 'image/%' AND content_type != '${SB3_TYPE}' AND content_type != '${FILE_TYPE}'`}`
  ).bind(user.uid, now - 24 * 3600 * 1000).first();
  if (used && used.c >= (image ? IMAGE_PER_DAY : sb3 ? SB3_PER_DAY : gen ? FILE_PER_DAY : VIDEO_PER_DAY)) throw new HttpError(429, image ? 'image_limit' : sb3 ? 'sb3_limit' : gen ? 'file_limit' : 'video_limit');

  const id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const key = `v/${id}.${ext}`;
  const thumbnailId = hasThumbnail ? [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('') : null;
  const thumbnailKey = thumbnailId ? `v/${thumbnailId}.jpg` : '';
  await env.DB.prepare(
    'INSERT INTO chat_videos (id, user_id, username, object_key, content_type, created_at, thumbnail_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, user.uid, user.u, key, type, now, thumbnailId).run();
  if (thumbnailId) {
    await env.DB.prepare(
      'INSERT INTO chat_videos (id, user_id, username, object_key, content_type, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(thumbnailId, user.uid, user.u, thumbnailKey, 'image/jpeg', now).run();
  }
  if (sb3 || gen) {
    // 元のファイル名（表示用・ダウンロード時の名前）
    let name = gen ? fname : cleanFileName(body.name, 'project.sb3');
    if (sb3 && !/\.sb3$/i.test(name)) name = (name || 'project') + '.sb3';
    await env.DB.prepare('INSERT OR REPLACE INTO chat_video_names (video_id, name) VALUES (?, ?)').bind(id, name).run();
  }
  let thumbnailUploadUrl = '';
  if (env.LOCAL_FILES) {
    const t = await signToken({ up: key, ty: type, mx: maxBytes, exp: now + VIDEO_PRESIGN_SECONDS * 1000 }, env.SESSION_SECRET);
    if (thumbnailId) {
      const tt = await signToken({ up: thumbnailKey, ty: 'image/jpeg', mx: VIDEO_THUMB_MAX_BYTES, exp: now + VIDEO_PRESIGN_SECONDS * 1000 }, env.SESSION_SECRET);
      thumbnailUploadUrl = String(env.PUBLIC_URL).replace(/\/+$/, '') + '/api/chat/upload?t=' + encodeURIComponent(tt);
    }
    return json({
      id, upload_url: String(env.PUBLIC_URL).replace(/\/+$/, '') + '/api/chat/upload?t=' + encodeURIComponent(t),
      headers: { 'Content-Type': type }, max_bytes: maxBytes,
      ...(thumbnailUploadUrl ? { thumbnail_upload_url: thumbnailUploadUrl, thumbnail_headers: { 'Content-Type': 'image/jpeg' }, thumbnail_max_bytes: VIDEO_THUMB_MAX_BYTES } : {}),
    });
  }

  const uploadUrl = await presignUrl({
    method: 'PUT', host: `${env.B2_BUCKET}.${env.B2_ENDPOINT}`, path: '/' + key,
    region: regionOf(env.B2_ENDPOINT), keyId: env.B2_KEY_ID, secret: env.B2_APP_KEY,
    now, expires: VIDEO_PRESIGN_SECONDS, signHeaders: { 'content-type': type },
  });
  if (thumbnailId) {
    thumbnailUploadUrl = await presignUrl({
      method: 'PUT', host: `${env.B2_BUCKET}.${env.B2_ENDPOINT}`, path: '/' + thumbnailKey,
      region: regionOf(env.B2_ENDPOINT), keyId: env.B2_KEY_ID, secret: env.B2_APP_KEY,
      now, expires: VIDEO_PRESIGN_SECONDS, signHeaders: { 'content-type': 'image/jpeg' },
    });
  }
  return json({
    id, upload_url: uploadUrl, headers: { 'Content-Type': type }, max_bytes: maxBytes,
    ...(thumbnailUploadUrl ? { thumbnail_upload_url: thumbnailUploadUrl, thumbnail_headers: { 'Content-Type': 'image/jpeg' }, thumbnail_max_bytes: VIDEO_THUMB_MAX_BYTES } : {}),
  });
}

// アップロードされたものを確認する。署名ではサイズを縛れないので、ここで実サイズを調べる
async function videoComplete(request, env, id) {
  const user = await requireUser(request, env);
  requireVideo(env);
  await ensureVideoThumbnailColumn(env);
  const v = await env.DB.prepare("SELECT * FROM chat_videos WHERE id = ? AND user_id = ? AND state != 'deleted'").bind(id, user.uid).first();
  if (!v) throw new HttpError(404, 'not_found');
  // 大きさと種類を確かめる（B2: 先頭だけ読む。HEADが拒否されたため、GETの範囲指定で代用 / このPC: ファイルを直接調べる）
  let size = 0, type = '', head = new Uint8Array(0);
  if (env.LOCAL_FILES) {
    const st = await env.LOCAL_FILES.stat(v.object_key);
    if (!st) throw new HttpError(409, 'not_uploaded');
    size = st.size; type = v.content_type;            // 種類は、アップロードの受け口が合鍵と照らして確かめ済み
    head = await env.LOCAL_FILES.head(v.object_key, 4);
  } else {
    let r;
    try { r = await s3Fetch(env, 'GET', v.object_key, { Range: 'bytes=0-3' }); } catch { throw new HttpError(502, 'storage_unreachable'); }
    if (r.status === 404) throw new HttpError(409, 'not_uploaded');
    if (!r.ok) {
      let body = ''; try { body = (await r.text()).slice(0, 300); } catch {}
      console.error('b2 check failed', r.status, body);
      throw new HttpError(502, 'storage_error');
    }
    const cr = String(r.headers.get('content-range') || '').match(/\/(\d+)$/);
    size = cr ? Number(cr[1]) : Number(r.headers.get('content-length') || 0);
    type = String(r.headers.get('content-type') || '').split(';')[0].trim();
    head = new Uint8Array(await r.arrayBuffer());
  }
  const image = isImageType(v.content_type), sb3 = isSb3Type(v.content_type), gen = v.content_type === FILE_TYPE;
  const maxBytes = image ? IMAGE_MAX_BYTES : (env.LOCAL_FILES ? fileMaxBytes(env) : VIDEO_MAX_BYTES);
  // sb3 は zip なので、先頭が "PK\x03\x04" であることも確かめる
  let magicOk = true;
  if (sb3) magicOk = head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4;
  if (!size || size > maxBytes || type !== v.content_type || !magicOk) {
    await b2Delete(env, v.object_key);
    if (v.thumbnail_id) await deleteVideoThumbnail(env, v.thumbnail_id);
    await env.DB.prepare("UPDATE chat_videos SET state = 'deleted', thumbnail_id = NULL WHERE id = ?").bind(id).run();
    throw new HttpError(size > maxBytes ? 413 : 400, size > maxBytes ? (image ? 'image_too_big' : sb3 ? 'sb3_too_big' : gen ? 'file_too_big' : 'video_too_big') : 'bad_video');
  }

  let thumbnailReady = false, thumbnailUrl = '';
  if (v.thumbnail_id && v.content_type.indexOf('video/') === 0) {
    const thumb = await env.DB.prepare("SELECT * FROM chat_videos WHERE id = ? AND user_id = ? AND state = 'pending'")
      .bind(v.thumbnail_id, user.uid).first();
    if (thumb && thumb.content_type === 'image/jpeg') {
      let ts = 0, th = new Uint8Array(0), ttype = 'image/jpeg';
      try {
        if (env.LOCAL_FILES) {
          const st = await env.LOCAL_FILES.stat(thumb.object_key);
          if (st) { ts = st.size; th = await env.LOCAL_FILES.head(thumb.object_key, 3); }
        } else {
          const tr = await s3Fetch(env, 'GET', thumb.object_key, { Range: 'bytes=0-2' });
          if (tr.ok) {
            const total = String(tr.headers.get('content-range') || '').split('/').pop();
            ts = Number(total) || Number(tr.headers.get('content-length') || 0);
            ttype = String(tr.headers.get('content-type') || '').split(';')[0].trim();
            th = new Uint8Array(await tr.arrayBuffer());
          }
        }
      } catch (e) { console.warn('video thumbnail check failed', e); }
      thumbnailReady = ts > 0 && ts <= VIDEO_THUMB_MAX_BYTES && ttype === 'image/jpeg' && th.length >= 3 && th[0] === 0xff && th[1] === 0xd8 && th[2] === 0xff;
      if (thumbnailReady) {
        await env.DB.prepare("UPDATE chat_videos SET state = 'ready', size = ? WHERE id = ?").bind(ts, thumb.id).run();
        thumbnailUrl = await mediaUrl(env, thumb.object_key);
      } else {
        await b2Delete(env, thumb.object_key);
        await env.DB.prepare("UPDATE chat_videos SET state = 'deleted' WHERE id = ?").bind(thumb.id).run();
      }
    }
    if (!thumbnailReady && thumb) await env.DB.prepare("UPDATE chat_videos SET state = 'deleted' WHERE id = ?").bind(thumb.id).run();
  }
  await env.DB.prepare("UPDATE chat_videos SET state = 'ready', size = ?, thumbnail_id = ? WHERE id = ?")
    .bind(size, thumbnailReady ? v.thumbnail_id : null, id).run();
  return json({ id, type, url: await mediaUrl(env, v.object_key), ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}) });
}

async function videoDiscard(request, env, id) {
  const user = await requireUser(request, env);
  await ensureVideoThumbnailColumn(env);
  const v = await env.DB.prepare("SELECT object_key, thumbnail_id FROM chat_videos WHERE id = ? AND user_id = ? AND message_id IS NULL AND state != 'deleted'")
    .bind(id, user.uid).first();
  if (!v) throw new HttpError(404, 'not_found');
  if (videoEnabled(env)) await b2Delete(env, v.object_key);
  if (v.thumbnail_id) await deleteVideoThumbnail(env, v.thumbnail_id);
  await env.DB.prepare("UPDATE chat_videos SET state = 'deleted', thumbnail_id = NULL WHERE id = ?").bind(id).run();
  return json({ deleted: true });
}


// ---------- 進捗スレッド（#進捗） ----------
//   GET    /api/chat/progress/threads                -> { threads: [...], video_enabled }     （公開。進捗の更新・メッセージ・作成のうち、一番新しいものが新しい順）
//   POST   /api/chat/progress/threads { title, description, link_url?, image_id? } -> { thread }   （要ログイン。旧 scratch? も互換）
//   GET    /api/chat/progress/threads/:id            -> { thread, updates: [...] }
//   DELETE /api/chat/progress/threads/:id            -> { deleted }                           （作った本人 or 管理者）
//   POST   /api/chat/progress/threads/:id/updates { content, file_ids?: [最大2] }  -> { update }   （スレッドを作った本人だけ。画像 / .sb3）
//   DELETE /api/chat/progress/updates/:id            -> { deleted }                           （本人 or 管理者）
// スレッド内のチャットは、部屋 "pg<スレッドID>" の普通のチャット（/api/chat/messages?room=pg12）。
// 添付のファイルは、チャットの添付と同じ手順（/api/chat/videos/start → PUT → complete）で先にアップロードして、そのIDを渡す。
const PG_TITLE_MAX = 60, PG_DESC_MAX = 600, PG_UPDATE_MAX = 1000, PG_FILES_MAX = 2;
const PG_THREADS_PER_DAY = 5, PG_UPDATES_PER_HOUR = 20, PG_LIST_MAX = 200;
const PG_ROOM_RE = /^pg(\d{1,9})$/;
const pgClaim = (kind, id) => kind === 'thread' ? -(1000000000 + id) : -id;   // 添付ファイルの持ち主の印（負の数にしておくと、期限切れの掃除から外れる）

let _pgLinkCol = false;
async function pgEnsureLinkCol(env) {
  if (_pgLinkCol) return;
  const info = await env.DB.prepare('PRAGMA table_info(progress_threads)').all();
  if (!(info.results || []).some(c => c.name === 'link_url')) {
    try {
      await env.DB.prepare("ALTER TABLE progress_threads ADD COLUMN link_url TEXT NOT NULL DEFAULT ''").run();
    } catch (e) {
      // 別リクエストが同時に追加した場合だけは許容し、列が本当にあるか再確認する
      const check = await env.DB.prepare('PRAGMA table_info(progress_threads)').all();
      if (!(check.results || []).some(c => c.name === 'link_url')) throw e;
    }
  }
  _pgLinkCol = true;
}
function pgLinkUrl(v) {
  let s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (s.length > 500) throw new HttpError(400, 'bad_link');
  // 以前のScratch作品IDだけが送られてきた場合も、そのまま移行できる
  if (/^\d{3,12}$/.test(s)) s = 'https://scratch.mit.edu/projects/' + s + '/';
  else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { throw new HttpError(400, 'bad_link'); }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password) {
    throw new HttpError(400, 'bad_link');
  }
  return u.href;
}
function pgScratchIdFromUrl(value) {
  const m = /^(?:https?:\/\/)?(?:www\.)?scratch\.mit\.edu\/projects\/(\d{1,12})(?:[\/?#].*)?$/i.exec(String(value || '').trim());
  return m ? Number(m[1]) : 0;
}
const pgIsVideo = (ty) => /^video\/(mp4|webm|quicktime)$/.test(String(ty || ''));   // 進捗の更新に付けられる動画
const pgUpdateFileOk = (ty) => isImageType(ty) || isSb3Type(ty) || pgIsVideo(ty);
async function pgFilesOf(env, ids) {
  const out = {};
  if (!ids.length) return out;
  await ensureVideoThumbnailColumn(env);
  const rows = await env.DB.prepare(
    `SELECT f.update_id AS uid, f.pos, v.id, v.object_key, v.content_type, v.size, v.thumbnail_id, vt.object_key AS thumbnail_key, n.name
       FROM progress_files f JOIN chat_videos v ON v.id = f.video_id AND v.state = 'ready'
       LEFT JOIN chat_videos vt ON vt.id = v.thumbnail_id AND vt.state = 'ready'
       LEFT JOIN chat_video_names n ON n.video_id = v.id
      WHERE f.update_id IN (${ids.map(() => '?').join(',')}) ORDER BY f.update_id, f.pos`
  ).bind(...ids).all();
  const items = [];
  for (const r of rows.results) {
    const o = { _uid: r.uid };
    const info = { id: r.id, type: r.content_type, _key: r.object_key, ...(r.thumbnail_key ? { _thumbnail_key: r.thumbnail_key } : {}) };
    if (isImageType(r.content_type)) o.image = info;
    else if (pgIsVideo(r.content_type)) o.video = info;
    else o.file = Object.assign(info, { name: r.name || 'project.sb3', size: r.size || 0 });
    items.push(o);
  }
  await attachMediaUrls(env, items);
  for (const o of items) {
    const f = o.image ? { kind: 'image', id: o.image.id, url: o.image.url }
      : o.video ? { kind: 'video', id: o.video.id, url: o.video.url, ...(o.video.thumbnail_url ? { thumbnail_url: o.video.thumbnail_url } : {}) }
      : { kind: isSb3Type(o.file.type) ? 'sb3' : 'file', id: o.file.id, url: o.file.url, name: o.file.name, size: o.file.size };
    (out[o._uid] = out[o._uid] || []).push(f);
  }
  return out;
}
async function pgImageOf(env, imageId) {
  if (!imageId) return null;
  const r = await env.DB.prepare("SELECT object_key, content_type FROM chat_videos WHERE id = ? AND state = 'ready'").bind(imageId).first();
  if (!r || !isImageType(r.content_type)) return null;
  const o = { image: { _key: r.object_key } };
  await attachMediaUrls(env, [o]);
  return o.image.url;
}
async function pgThreadRow(env, t, withLast) {
  const legacyScratch = Number(t.scratch_id) || 0;
  const linkUrl = String(t.link_url || '').trim() || (legacyScratch ? 'https://scratch.mit.edu/projects/' + legacyScratch + '/' : '');
  const o = { id: t.id, user_id: t.user_id, username: t.username, title: t.title, description: t.description,
    scratch_id: legacyScratch, link_url: linkUrl, created_at: t.created_at, last_msg_at: t.last_msg_at, last_update_at: t.last_update_at,
    cover: await pgImageOf(env, t.image_id) };
  if (withLast) {
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM progress_updates WHERE thread_id = ? AND deleted = 0').bind(t.id).first();
    o.update_count = c ? c.n : 0;
    const u = await env.DB.prepare('SELECT id, content, created_at FROM progress_updates WHERE thread_id = ? AND deleted = 0 ORDER BY id DESC LIMIT 1').bind(t.id).first();
    if (u) {
      const f = (await pgFilesOf(env, [u.id]))[u.id] || [];
      o.last = { id: u.id, content: String(u.content).slice(0, 200), created_at: u.created_at, files: f };
    }
  }
  return o;
}
async function pgListThreads(request, env) {
  await pgEnsureLinkCol(env);
  const rows = await env.DB.prepare(
    `SELECT * FROM progress_threads WHERE deleted = 0
      ORDER BY MAX(COALESCE(last_update_at, 0), COALESCE(last_msg_at, 0), created_at) DESC, id DESC LIMIT ?`
  ).bind(PG_LIST_MAX).all();
  const threads = [];
  for (const t of rows.results) threads.push(await pgThreadRow(env, t, true));
  return json({ threads, video_enabled: videoEnabled(env) });
}
async function pgGetThread(request, env, id) {
  await pgEnsureLinkCol(env);
  const t = await env.DB.prepare('SELECT * FROM progress_threads WHERE id = ? AND deleted = 0').bind(id).first();
  if (!t) throw new HttpError(404, 'not_found');
  const rows = await env.DB.prepare('SELECT id, user_id, username, content, created_at FROM progress_updates WHERE thread_id = ? AND deleted = 0 ORDER BY id DESC LIMIT 100').bind(id).all();
  const files = await pgFilesOf(env, rows.results.map(r => r.id));
  const updates = rows.results.map(r => ({ id: r.id, user_id: r.user_id, username: r.username, content: r.content, created_at: r.created_at, files: files[r.id] || [] }));
  return json({ thread: await pgThreadRow(env, t, false), updates, video_enabled: videoEnabled(env) });
}
async function pgTakeFiles(env, user, ids, okType) {
  if (!Array.isArray(ids)) throw new HttpError(400, 'bad_files');
  const list = [...new Set(ids.map(String))];
  if (list.length > PG_FILES_MAX) throw new HttpError(400, 'too_many_files');
  const out = [];
  for (const id of list) {
    if (!/^[a-f0-9]{32}$/.test(id)) throw new HttpError(400, 'bad_video');
    const v = await env.DB.prepare("SELECT id, content_type FROM chat_videos WHERE id = ? AND user_id = ? AND state = 'ready' AND message_id IS NULL").bind(id, user.uid).first();
    if (!v) throw new HttpError(404, 'video_not_found');
    if (!okType(v.content_type)) throw new HttpError(400, 'bad_video_type');
    out.push(v.id);
  }
  return out;
}
async function pgCreateThread(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, PG_TITLE_MAX);
  const desc = String(body.description || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, PG_DESC_MAX);
  if (!title) throw new HttpError(400, 'empty_title');
  await pgEnsureLinkCol(env);
  const linkUrl = pgLinkUrl(body.link_url != null ? body.link_url : body.scratch);
  const scratch = pgScratchIdFromUrl(linkUrl);
  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');
  const now = Date.now();
  const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM progress_threads WHERE user_id = ? AND created_at > ?').bind(user.uid, now - 86400000).first();
  if (n && n.c >= PG_THREADS_PER_DAY) throw new HttpError(429, 'too_fast');
  const img = body.image_id ? await pgTakeFiles(env, user, [body.image_id], isImageType) : [];
  const res = await env.DB.prepare(
    'INSERT INTO progress_threads (user_id, username, title, description, scratch_id, link_url, image_id, created_at, last_msg_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(user.uid, user.u, title, desc, scratch, linkUrl, img[0] || null, now, now).run();
  const id = res.meta.last_row_id;
  if (img[0]) await env.DB.prepare('UPDATE chat_videos SET message_id = ? WHERE id = ?').bind(pgClaim('thread', id), img[0]).run();
  const t = await env.DB.prepare('SELECT * FROM progress_threads WHERE id = ?').bind(id).first();
  return json({ thread: await pgThreadRow(env, t, true) }, 201);
}
async function pgDeleteFilesWhere(env, where, bind) {
  await ensureVideoThumbnailColumn(env);
  const rows = await env.DB.prepare(`SELECT id, object_key, thumbnail_id FROM chat_videos WHERE state != 'deleted' AND ${where}`).bind(...bind).all();
  for (const v of rows.results) {
    if (videoEnabled(env)) await b2Delete(env, v.object_key);
    if (v.thumbnail_id) await deleteVideoThumbnail(env, v.thumbnail_id);
    await env.DB.prepare("UPDATE chat_videos SET state = 'deleted', thumbnail_id = NULL WHERE id = ?").bind(v.id).run();
  }
}
async function pgDeleteThread(request, env, id) {
  const user = await requireUser(request, env);
  const t = await env.DB.prepare('SELECT * FROM progress_threads WHERE id = ? AND deleted = 0').bind(id).first();
  if (!t) throw new HttpError(404, 'not_found');
  if (t.user_id !== user.uid && !isAdmin(user, env)) throw new HttpError(403, 'forbidden');
  await env.DB.prepare('UPDATE progress_threads SET deleted = 1 WHERE id = ?').bind(id).run();
  await env.DB.prepare('UPDATE progress_updates SET deleted = 1 WHERE thread_id = ?').bind(id).run();
  await env.DB.prepare('UPDATE chat_messages SET deleted = 1 WHERE room = ?').bind('pg' + id).run();
  await pgDeleteFilesWhere(env, 'message_id = ?', [pgClaim('thread', id)]);
  await pgDeleteFilesWhere(env, 'id IN (SELECT f.video_id FROM progress_files f JOIN progress_updates u ON u.id = f.update_id WHERE u.thread_id = ?)', [id]);
  return json({ deleted: true });
}
async function pgPostUpdate(request, env, id) {
  const user = await requireUser(request, env);
  const t = await env.DB.prepare('SELECT * FROM progress_threads WHERE id = ? AND deleted = 0').bind(id).first();
  if (!t) throw new HttpError(404, 'not_found');
  if (t.user_id !== user.uid) throw new HttpError(403, 'forbidden');
  const body = await readJson(request);
  const content = String(body.content || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, PG_UPDATE_MAX);
  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');
  const files = await pgTakeFiles(env, user, body.file_ids == null ? [] : body.file_ids, pgUpdateFileOk);
  if (!content && !files.length) throw new HttpError(400, 'empty');
  const now = Date.now();
  const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM progress_updates WHERE user_id = ? AND created_at > ?').bind(user.uid, now - 3600000).first();
  if (n && n.c >= PG_UPDATES_PER_HOUR) throw new HttpError(429, 'too_fast');
  const res = await env.DB.prepare('INSERT INTO progress_updates (thread_id, user_id, username, content, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, user.uid, user.u, content, now).run();
  const uid = res.meta.last_row_id;
  let pos = 0;
  for (const f of files) {
    await env.DB.prepare('INSERT INTO progress_files (update_id, video_id, pos) VALUES (?, ?, ?)').bind(uid, f, pos++).run();
    await env.DB.prepare('UPDATE chat_videos SET message_id = ? WHERE id = ?').bind(pgClaim('update', uid), f).run();
  }
  await env.DB.prepare('UPDATE progress_threads SET last_update_at = ? WHERE id = ?').bind(now, id).run();
  const fl = (await pgFilesOf(env, [uid]))[uid] || [];
  return json({ update: { id: uid, user_id: user.uid, username: user.u, content, created_at: now, files: fl } }, 201);
}
// 進捗の更新を直す（本人だけ）。file_ids は、残すもの＋新しく付けるもの（順番どおり）。外したファイルは消す
async function pgEditUpdate(request, env, id) {
  const user = await requireUser(request, env);
  const u = await env.DB.prepare('SELECT * FROM progress_updates WHERE id = ? AND deleted = 0').bind(id).first();
  if (!u) throw new HttpError(404, 'not_found');
  if (u.user_id !== user.uid) throw new HttpError(403, 'forbidden');
  const body = await readJson(request);
  const content = String(body.content || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, PG_UPDATE_MAX);
  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');
  const want = body.file_ids == null ? [] : body.file_ids;
  if (!Array.isArray(want)) throw new HttpError(400, 'bad_files');
  const ids = [...new Set(want.map(String))];
  if (ids.length > PG_FILES_MAX) throw new HttpError(400, 'too_many_files');
  const cur = (await env.DB.prepare('SELECT video_id FROM progress_files WHERE update_id = ?').bind(id).all()).results.map(r => r.video_id);
  const added = await pgTakeFiles(env, user, ids.filter(x => !cur.includes(x)), pgUpdateFileOk);
  const keep = ids.filter(x => cur.includes(x));
  if (!content && !keep.length && !added.length) throw new HttpError(400, 'empty');
  for (const x of cur) if (!ids.includes(x)) await pgDeleteFilesWhere(env, 'id = ?', [x]);
  await env.DB.prepare('DELETE FROM progress_files WHERE update_id = ?').bind(id).run();
  let pos = 0;
  for (const f of ids.filter(x => keep.includes(x) || added.includes(x))) {
    await env.DB.prepare('INSERT INTO progress_files (update_id, video_id, pos) VALUES (?, ?, ?)').bind(id, f, pos++).run();
    if (added.includes(f)) await env.DB.prepare('UPDATE chat_videos SET message_id = ? WHERE id = ?').bind(pgClaim('update', id), f).run();
  }
  await env.DB.prepare('UPDATE progress_updates SET content = ? WHERE id = ?').bind(content, id).run();
  const fl = (await pgFilesOf(env, [id]))[id] || [];
  return json({ update: { id, user_id: u.user_id, username: u.username, content, created_at: u.created_at, files: fl } });
}
async function pgDeleteUpdate(request, env, id) {
  const user = await requireUser(request, env);
  const u = await env.DB.prepare('SELECT * FROM progress_updates WHERE id = ? AND deleted = 0').bind(id).first();
  if (!u) throw new HttpError(404, 'not_found');
  if (u.user_id !== user.uid && !isAdmin(user, env)) throw new HttpError(403, 'forbidden');
  await env.DB.prepare('UPDATE progress_updates SET deleted = 1 WHERE id = ?').bind(id).run();
  await pgDeleteFilesWhere(env, 'message_id = ?', [pgClaim('update', id)]);
  const last = await env.DB.prepare('SELECT MAX(created_at) AS m FROM progress_updates WHERE thread_id = ? AND deleted = 0').bind(u.thread_id).first();
  await env.DB.prepare('UPDATE progress_threads SET last_update_at = ? WHERE id = ?').bind((last && last.m) || 0, u.thread_id).run();
  return json({ deleted: true });
}
function pgRoute(request, env, path, method) {
  if (path === '/api/chat/progress/threads' && method === 'GET') return pgListThreads(request, env);
  if (path === '/api/chat/progress/threads' && method === 'POST') return pgCreateThread(request, env);
  let m = path.match(/^\/api\/chat\/progress\/threads\/(\d{1,9})$/);
  if (m && method === 'GET') return pgGetThread(request, env, Number(m[1]));
  if (m && method === 'DELETE') return pgDeleteThread(request, env, Number(m[1]));
  m = path.match(/^\/api\/chat\/progress\/threads\/(\d{1,9})\/updates$/);
  if (m && method === 'POST') return pgPostUpdate(request, env, Number(m[1]));
  m = path.match(/^\/api\/chat\/progress\/updates\/(\d{1,9})$/);
  if (m && method === 'DELETE') return pgDeleteUpdate(request, env, Number(m[1]));
  if (m && method === 'PUT') return pgEditUpdate(request, env, Number(m[1]));
  return null;
}


// ---------- 作り方・解説（note風の記事） ----------
//   GET    /api/chat/guides?sort=new|hot&tag=&q=&author=&before=   -> { items: [...], has_more }          （公開。公開済みの記事だけ）
//   GET    /api/chat/guides/mine                                    -> { items: [...] }                     （要ログイン。下書きも）
//   GET    /api/chat/guides/:id                                     -> { guide }                            （公開済み。下書きは本人・管理者だけ）
//   POST   /api/chat/guides { title, body, tags, cover_id, published }  -> { guide }                         （要ログイン）
//   PUT    /api/chat/guides/:id { title, body, tags, cover_id, published }  -> { guide }                     （本人のみ）
//   DELETE /api/chat/guides/:id                                     -> { deleted }                          （本人 or 管理者）
//   PUT / DELETE /api/chat/guides/:id/like                          -> { liked, likes }                     （要ログイン）
//   PUT / DELETE /api/chat/guides/:id/bookmark                      -> { bookmarked }                       （要ログイン。保存＝ブックマーク）
//   GET    /api/chat/guides/saved                                   -> { items, has_more }                  （要ログイン。保存した記事）
//   GET    /api/chat/guides/:id/comments                            -> { comments: [...] }                  （公開）
//   POST   /api/chat/guides/:id/comments { content }                -> { comment }                          （要ログイン）
//   DELETE /api/chat/guides/comments/:id                            -> { deleted }                          （本人・記事の作者・管理者）
// 本文は Markdown の文字列のまま保存する（表示はブラウザ側で、安全な部分だけ変換する）。
// 本文中の画像は ![説明](img:<画像ID>) と書く。画像は、チャットの添付と同じ手順（/api/chat/videos/start → PUT → complete）で先に上げて、そのIDを使う。
const GD_TITLE_MAX = 80, GD_BODY_MAX = 30000, GD_TAGS_MAX = 5, GD_TAG_LEN = 20, GD_IMAGES_MAX = 20, GD_COMMENT_MAX = 500;
const GD_NEW_PER_DAY = 10, GD_SAVES_PER_HOUR = 120, GD_COMMENTS_PER_HOUR = 30, GD_LIST_N = 20;
const gdClaim = (id) => -(2000000000 + id);   // 画像の持ち主の印（負の数にしておくと、期限切れの掃除から外れる）
let _gdTables = false;
async function ensureGuideTables(env) {
  if (_gdTables) return;
  const ddl = [
    `CREATE TABLE IF NOT EXISTS guides (
       id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, username TEXT NOT NULL,
       title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', excerpt TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '',
       cover_id TEXT, published INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
       published_at INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0,
       likes INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0)`,
    'CREATE INDEX IF NOT EXISTS idx_guides_pub ON guides(deleted, published, published_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_guides_user ON guides(user_id, deleted)',
    'CREATE TABLE IF NOT EXISTS guide_likes (guide_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (guide_id, user_id))',
    `CREATE TABLE IF NOT EXISTS guide_comments (
       id INTEGER PRIMARY KEY AUTOINCREMENT, guide_id INTEGER NOT NULL, user_id INTEGER NOT NULL, username TEXT NOT NULL,
       content TEXT NOT NULL, created_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0)`,
    'CREATE INDEX IF NOT EXISTS idx_guide_comments ON guide_comments(guide_id, id)',
    'CREATE TABLE IF NOT EXISTS guide_images (guide_id INTEGER NOT NULL, video_id TEXT NOT NULL, PRIMARY KEY (guide_id, video_id))',
    'CREATE TABLE IF NOT EXISTS guide_bookmarks (guide_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (guide_id, user_id))',
    'CREATE INDEX IF NOT EXISTS idx_guide_bm_user ON guide_bookmarks(user_id, created_at DESC)',
  ];
  for (const q of ddl) await env.DB.prepare(q).run();
  _gdTables = true;
}
function gdClean(body) {
  const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, GD_TITLE_MAX);
  const text = String(body.body == null ? '' : body.body).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\n{4,}/g, '\n\n\n').trim();
  if (text.length > GD_BODY_MAX) throw new HttpError(400, 'body_too_long');
  const raw = Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(/[,\s、，]+/);
  const tags = [];
  for (const t of raw) {
    const s = String(t || '').replace(/^#+/, '').replace(/[\s,]+/g, '').slice(0, GD_TAG_LEN).toLowerCase();
    if (s && !tags.includes(s)) tags.push(s);
  }
  return { title, text, tags: tags.slice(0, GD_TAGS_MAX) };
}
// 一覧に出す短い抜粋（記法を除いた先頭の文章）
function gdExcerpt(md) {
  return String(md).replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[#>\-*+\d.\s]+/gm, '').replace(/[*_`~]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
}
// 本文中の添付: ![説明](img:ID)=画像  ![説明](vid:ID)=動画・アニメ  ![名前](sb3:ID)=Scratchの作品。IDは、先にアップロードしたファイル
const gdImgIds = (md) => [...new Set([...String(md).matchAll(/!\[[^\]\n]*\]\((?:img|vid|sb3):([a-f0-9]{32})\)/g)].map(m => m[1]))];
const gdMediaOk = (ty) => isImageType(ty) || isSb3Type(ty) || /^video\/(mp4|webm|quicktime)$/.test(String(ty || ''));
async function gdImageUrls(env, ids) {
  const out = {};
  if (!ids.length) return out;
  await ensureVideoThumbnailColumn(env);
  const rows = await env.DB.prepare(
    `SELECT v.id, v.object_key, v.content_type, v.size, v.thumbnail_id, vt.object_key AS thumbnail_key, n.name
       FROM chat_videos v
       LEFT JOIN chat_videos vt ON vt.id = v.thumbnail_id AND vt.state = 'ready'
       LEFT JOIN chat_video_names n ON n.video_id = v.id
      WHERE v.state = 'ready' AND v.id IN (${ids.map(() => '?').join(',')})`
  ).bind(...ids).all();
  const items = rows.results.filter(r => gdMediaOk(r.content_type)).map(r => ({
    _r: r, file: { _key: r.object_key, ...(r.thumbnail_key ? { _thumbnail_key: r.thumbnail_key } : {}) }
  }));
  await attachMediaUrls(env, items);
  for (const o of items) {
    const ty = o._r.content_type;
    out[o._r.id] = {
      kind: isImageType(ty) ? 'image' : isSb3Type(ty) ? 'sb3' : 'video',
      url: o.file.url, ...(o.file.thumbnail_url ? { thumbnail_url: o.file.thumbnail_url } : {}),
      name: o._r.name || '', size: o._r.size || 0
    };
  }
  return out;
}
async function gdRow(env, g, user, opts) {
  const o = {
    id: g.id, user_id: g.user_id, username: g.username, title: g.title, excerpt: g.excerpt,
    tags: g.tags ? g.tags.split(',').filter(Boolean) : [], likes: g.likes, comments: g.comments,
    published: !!g.published, published_at: g.published_at, updated_at: g.updated_at, created_at: g.created_at,
    cover: await pgImageOf(env, g.cover_id), cover_id: g.cover_id || '',
  };
  if (opts && opts.full) {
    o.body = g.body;
    o.files = await gdImageUrls(env, gdImgIds(g.body));
    o.images = {}; for (const k of Object.keys(o.files)) if (o.files[k].kind === 'image') o.images[k] = o.files[k].url;   // 古い版の画面との互換
    if (user) {
      const l = await env.DB.prepare('SELECT 1 AS x FROM guide_likes WHERE guide_id = ? AND user_id = ?').bind(g.id, user.uid).first();
      o.liked = !!l;
      const bm = await env.DB.prepare('SELECT 1 AS x FROM guide_bookmarks WHERE guide_id = ? AND user_id = ?').bind(g.id, user.uid).first();
      o.bookmarked = !!bm;
    }
  }
  return o;
}
const gdLike = (s) => '%' + String(s).replace(/[\\%_]/g, c => '\\' + c) + '%';
async function gdList(request, env, url) {
  await ensureGuideTables(env);
  const sort = url.searchParams.get('sort') === 'hot' ? 'hot' : 'new';
  const tag = String(url.searchParams.get('tag') || '').replace(/^#+/, '').toLowerCase().slice(0, GD_TAG_LEN);
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 60);
  const author = String(url.searchParams.get('author') || '').slice(0, 40);
  const before = Number(url.searchParams.get('before') || 0);
  const offset = Number(url.searchParams.get('offset') || 0);
  const where = ['deleted = 0', 'published = 1'], bind = [];
  if (tag) { where.push("(',' || tags || ',') LIKE ? ESCAPE '\\'"); bind.push(gdLike(',' + tag + ',')); }
  if (q) { where.push("(title LIKE ? ESCAPE '\\' OR excerpt LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')"); const l = gdLike(q); bind.push(l, l, l); }
  if (author) { where.push('username = ? COLLATE NOCASE'); bind.push(author); }
  let order = 'published_at DESC, id DESC';
  if (sort === 'new') { if (Number.isFinite(before) && before > 0) { where.push('id < ?'); bind.push(before); } order = 'id DESC'; }
  else order = '(likes * 3 + comments * 2) DESC, published_at DESC, id DESC';
  const lim = GD_LIST_N + 1, off = sort === 'hot' && Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
  const rows = await env.DB.prepare(`SELECT * FROM guides WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${lim} OFFSET ${off}`).bind(...bind).all();
  const list = rows.results.slice(0, GD_LIST_N);
  const items = [];
  for (const g of list) items.push(await gdRow(env, g, null, null));
  return json({ items, has_more: rows.results.length > GD_LIST_N });
}
async function gdMine(request, env) {
  await ensureGuideTables(env);
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare('SELECT * FROM guides WHERE user_id = ? AND deleted = 0 ORDER BY updated_at DESC LIMIT 100').bind(user.uid).all();
  const items = [];
  for (const g of rows.results) items.push(await gdRow(env, g, null, null));
  return json({ items });
}
async function gdGet(request, env, id) {
  await ensureGuideTables(env);
  const user = await getUser(request, env);
  const g = await env.DB.prepare('SELECT * FROM guides WHERE id = ? AND deleted = 0').bind(id).first();
  if (!g) throw new HttpError(404, 'not_found');
  if (!g.published && !(user && (user.uid === g.user_id || isAdmin(user, env)))) throw new HttpError(404, 'not_found');
  return json({ guide: await gdRow(env, g, user, { full: true }), can_edit: !!(user && user.uid === g.user_id), can_delete: !!(user && (user.uid === g.user_id || isAdmin(user, env))) });
}
// 本文と表紙で使っている画像を確かめて、この記事のものにする（使わなくなった画像は消す）
async function gdSyncImages(env, user, gid, bodyText, coverId) {
  const want = gdImgIds(bodyText);
  if (coverId && !want.includes(coverId)) want.push(coverId);
  if (want.length > GD_IMAGES_MAX) throw new HttpError(400, 'too_many_images');
  const have = new Set((await env.DB.prepare('SELECT video_id FROM guide_images WHERE guide_id = ?').bind(gid).all()).results.map(r => r.video_id));
  for (const id of want) {
    if (have.has(id)) continue;
    const v = await env.DB.prepare("SELECT id, content_type FROM chat_videos WHERE id = ? AND user_id = ? AND state = 'ready' AND message_id IS NULL").bind(id, user.uid).first();
    if (!v || !gdMediaOk(v.content_type)) throw new HttpError(404, 'image_not_found');
  }
  for (const id of want) {
    if (have.has(id)) continue;
    await env.DB.prepare('INSERT OR IGNORE INTO guide_images (guide_id, video_id) VALUES (?, ?)').bind(gid, id).run();
    await env.DB.prepare('UPDATE chat_videos SET message_id = ? WHERE id = ?').bind(gdClaim(gid), id).run();
  }
  for (const id of have) {
    if (want.includes(id)) continue;
    await env.DB.prepare('DELETE FROM guide_images WHERE guide_id = ? AND video_id = ?').bind(gid, id).run();
    await pgDeleteFilesWhere(env, 'id = ?', [id]);
  }
}
async function gdSave(request, env, id) {
  await ensureGuideTables(env);
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const c = gdClean(body);
  const publish = !!body.published;
  if (!c.title) throw new HttpError(400, 'empty_title');
  if (publish && c.text.length < 10) throw new HttpError(400, 'body_too_short');
  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');
  const coverId = body.cover_id ? String(body.cover_id) : '';
  if (coverId && !/^[a-f0-9]{32}$/.test(coverId)) throw new HttpError(400, 'bad_image');
  if (coverId) { const cv = await env.DB.prepare('SELECT content_type FROM chat_videos WHERE id = ?').bind(coverId).first(); if (cv && !isImageType(cv.content_type)) throw new HttpError(400, 'bad_image'); }
  const now = Date.now();
  const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM guides WHERE user_id = ? AND created_at > ?').bind(user.uid, now - 86400000).first();
  let g = null;
  if (id) {
    g = await env.DB.prepare('SELECT * FROM guides WHERE id = ? AND deleted = 0').bind(id).first();
    if (!g) throw new HttpError(404, 'not_found');
    if (g.user_id !== user.uid) throw new HttpError(403, 'forbidden');
  } else if (n && n.c >= GD_NEW_PER_DAY) throw new HttpError(429, 'too_fast');
  const saves = await env.DB.prepare('SELECT COUNT(*) AS c FROM guides WHERE user_id = ? AND updated_at > ?').bind(user.uid, now - 3600000).first();
  if (saves && saves.c >= GD_SAVES_PER_HOUR) throw new HttpError(429, 'too_fast');
  const tags = c.tags.length ? ',' + c.tags.join(',') + ',' : '';
  let gid = id;
  if (!g) {
    const res = await env.DB.prepare(
      'INSERT INTO guides (user_id, username, title, body, excerpt, tags, cover_id, published, created_at, updated_at, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(user.uid, user.u, c.title, c.text, gdExcerpt(c.text), tags.replace(/^,|,$/g, ''), null, publish ? 1 : 0, now, now, publish ? now : 0).run();
    gid = res.meta.last_row_id;
  }
  try { await gdSyncImages(env, user, gid, c.text, coverId); }
  catch (e) { if (!g) await env.DB.prepare('DELETE FROM guides WHERE id = ?').bind(gid).run(); throw e; }
  const pubAt = publish ? (g && g.published_at ? g.published_at : now) : (g ? g.published_at : 0);
  await env.DB.prepare('UPDATE guides SET title = ?, body = ?, excerpt = ?, tags = ?, cover_id = ?, published = ?, updated_at = ?, published_at = ? WHERE id = ?')
    .bind(c.title, c.text, gdExcerpt(c.text), c.tags.join(','), coverId || null, publish ? 1 : 0, now, pubAt, gid).run();
  const row = await env.DB.prepare('SELECT * FROM guides WHERE id = ?').bind(gid).first();
  return json({ guide: await gdRow(env, row, user, { full: true }) }, id ? 200 : 201);
}
async function gdDelete(request, env, id) {
  await ensureGuideTables(env);
  const user = await requireUser(request, env);
  const g = await env.DB.prepare('SELECT * FROM guides WHERE id = ? AND deleted = 0').bind(id).first();
  if (!g) throw new HttpError(404, 'not_found');
  if (g.user_id !== user.uid && !isAdmin(user, env)) throw new HttpError(403, 'forbidden');
  await env.DB.prepare('UPDATE guides SET deleted = 1 WHERE id = ?').bind(id).run();
  await env.DB.prepare('UPDATE guide_comments SET deleted = 1 WHERE guide_id = ?').bind(id).run();
  await pgDeleteFilesWhere(env, 'id IN (SELECT video_id FROM guide_images WHERE guide_id = ?)', [id]);
  await env.DB.prepare('DELETE FROM guide_images WHERE guide_id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM guide_bookmarks WHERE guide_id = ?').bind(id).run();
  return json({ deleted: true });
}
async function gdLikeSet(request, env, id, on) {
  await ensureGuideTables(env);
  const user = await requireUser(request, env);
  const g = await env.DB.prepare('SELECT id FROM guides WHERE id = ? AND deleted = 0 AND published = 1').bind(id).first();
  if (!g) throw new HttpError(404, 'not_found');
  if (on) await env.DB.prepare('INSERT OR IGNORE INTO guide_likes (guide_id, user_id, created_at) VALUES (?, ?, ?)').bind(id, user.uid, Date.now()).run();
  else await env.DB.prepare('DELETE FROM guide_likes WHERE guide_id = ? AND user_id = ?').bind(id, user.uid).run();
  const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM guide_likes WHERE guide_id = ?').bind(id).first();
  await env.DB.prepare('UPDATE guides SET likes = ? WHERE id = ?').bind(c.n, id).run();
  return json({ liked: on, likes: c.n });
}
async function gdComments(request, env, id) {
  await ensureGuideTables(env);
  const user = await getUser(request, env);
  const g = await env.DB.prepare('SELECT user_id, published FROM guides WHERE id = ? AND deleted = 0').bind(id).first();
  if (!g || (!g.published && !(user && (user.uid === g.user_id || isAdmin(user, env))))) throw new HttpError(404, 'not_found');
  const rows = await env.DB.prepare('SELECT id, user_id, username, content, created_at FROM guide_comments WHERE guide_id = ? AND deleted = 0 ORDER BY id ASC LIMIT 300').bind(id).all();
  return json({ comments: rows.results });
}
async function gdCommentPost(request, env, id) {
  await ensureGuideTables(env);
  const user = await requireUser(request, env);
  const g = await env.DB.prepare('SELECT id FROM guides WHERE id = ? AND deleted = 0 AND published = 1').bind(id).first();
  if (!g) throw new HttpError(404, 'not_found');
  const body = await readJson(request);
  const content = String(body.content || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, GD_COMMENT_MAX);
  if (!content) throw new HttpError(400, 'empty');
  const ban = await env.DB.prepare('SELECT 1 AS x FROM chat_bans WHERE user_id = ?').bind(user.uid).first();
  if (ban) throw new HttpError(403, 'banned');
  const now = Date.now();
  const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM guide_comments WHERE user_id = ? AND created_at > ?').bind(user.uid, now - 3600000).first();
  if (n && n.c >= GD_COMMENTS_PER_HOUR) throw new HttpError(429, 'too_fast');
  const res = await env.DB.prepare('INSERT INTO guide_comments (guide_id, user_id, username, content, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, user.uid, user.u, content, now).run();
  const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM guide_comments WHERE guide_id = ? AND deleted = 0').bind(id).first();
  await env.DB.prepare('UPDATE guides SET comments = ? WHERE id = ?').bind(c.n, id).run();
  return json({ comment: { id: res.meta.last_row_id, user_id: user.uid, username: user.u, content, created_at: now } }, 201);
}
async function gdCommentDelete(request, env, cid) {
  await ensureGuideTables(env);
  const user = await requireUser(request, env);
  const c = await env.DB.prepare('SELECT c.*, g.user_id AS owner FROM guide_comments c JOIN guides g ON g.id = c.guide_id WHERE c.id = ? AND c.deleted = 0').bind(cid).first();
  if (!c) throw new HttpError(404, 'not_found');
  if (c.user_id !== user.uid && c.owner !== user.uid && !isAdmin(user, env)) throw new HttpError(403, 'forbidden');
  await env.DB.prepare('UPDATE guide_comments SET deleted = 1 WHERE id = ?').bind(cid).run();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM guide_comments WHERE guide_id = ? AND deleted = 0').bind(c.guide_id).first();
  await env.DB.prepare('UPDATE guides SET comments = ? WHERE id = ?').bind(n.n, c.guide_id).run();
  return json({ deleted: true });
}
async function gdBookmarkSet(request, env, id, on) {
  await ensureGuideTables(env);
  const user = await requireUser(request, env);
  const g = await env.DB.prepare('SELECT id FROM guides WHERE id = ? AND deleted = 0 AND published = 1').bind(id).first();
  if (!g) throw new HttpError(404, 'not_found');
  if (on) {
    const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM guide_bookmarks WHERE user_id = ?').bind(user.uid).first();
    if (n && n.c >= 500) throw new HttpError(400, 'too_many_saved');
    await env.DB.prepare('INSERT OR IGNORE INTO guide_bookmarks (guide_id, user_id, created_at) VALUES (?, ?, ?)').bind(id, user.uid, Date.now()).run();
  } else await env.DB.prepare('DELETE FROM guide_bookmarks WHERE guide_id = ? AND user_id = ?').bind(id, user.uid).run();
  return json({ bookmarked: on });
}
// 保存（ブックマーク）した記事。保存した新しい順
async function gdSaved(request, env, url) {
  await ensureGuideTables(env);
  const user = await requireUser(request, env);
  const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset') || 0)) || 0);
  const rows = await env.DB.prepare(
    `SELECT g.* FROM guide_bookmarks b JOIN guides g ON g.id = b.guide_id AND g.deleted = 0 AND g.published = 1
      WHERE b.user_id = ? ORDER BY b.created_at DESC LIMIT ${GD_LIST_N + 1} OFFSET ${offset}`
  ).bind(user.uid).all();
  const items = [];
  for (const g of rows.results.slice(0, GD_LIST_N)) items.push(await gdRow(env, g, null, null));
  return json({ items, has_more: rows.results.length > GD_LIST_N });
}
function gdRoute(request, env, url, path, method) {
  if (path === '/api/chat/guides' && method === 'GET') return gdList(request, env, url);
  if (path === '/api/chat/guides' && method === 'POST') return gdSave(request, env, 0);
  if (path === '/api/chat/guides/mine' && method === 'GET') return gdMine(request, env);
  if (path === '/api/chat/guides/saved' && method === 'GET') return gdSaved(request, env, url);
  let m = path.match(/^\/api\/chat\/guides\/comments\/(\d{1,12})$/);
  if (m && method === 'DELETE') return gdCommentDelete(request, env, Number(m[1]));
  m = path.match(/^\/api\/chat\/guides\/(\d{1,9})$/);
  if (m && method === 'GET') return gdGet(request, env, Number(m[1]));
  if (m && method === 'PUT') return gdSave(request, env, Number(m[1]));
  if (m && method === 'DELETE') return gdDelete(request, env, Number(m[1]));
  m = path.match(/^\/api\/chat\/guides\/(\d{1,9})\/like$/);
  if (m && method === 'PUT') return gdLikeSet(request, env, Number(m[1]), true);
  if (m && method === 'DELETE') return gdLikeSet(request, env, Number(m[1]), false);
  m = path.match(/^\/api\/chat\/guides\/(\d{1,9})\/bookmark$/);
  if (m && method === 'PUT') return gdBookmarkSet(request, env, Number(m[1]), true);
  if (m && method === 'DELETE') return gdBookmarkSet(request, env, Number(m[1]), false);
  m = path.match(/^\/api\/chat\/guides\/(\d{1,9})\/comments$/);
  if (m && method === 'GET') return gdComments(request, env, Number(m[1]));
  if (m && method === 'POST') return gdCommentPost(request, env, Number(m[1]));
  return null;
}


// ---------- ジャンル（みんなで付ける） ----------
//   GET    /api/genres?genre=3d                    -> { ids: [...] }                       (確定したものだけ。公開)
//   GET    /api/genres/project/:id                 -> { confirmed, votes, mine }           (mine はログイン時のみ)
//   PUT    /api/genres/project/:id/:genre          -> { ... }                              (要ログイン。投票)
//   DELETE /api/genres/project/:id/:genre          -> { ... }                              (要ログイン。自分の投票を取り消す)
// 確定: 2票以上、または管理者・キュレター（TWC/GASタグの人）の1票。
const GENRES = ['3d', 'physics', 'engine', 'render', 'algorithm', 'math', 'tool', 'media', 'audio', 'ai', 'other'];
const MAX_GENRE_IDS = 3000;
const MAX_GENRE_VOTES_PER_USER = 500;
const GENRE_CONFIRMED = 'COUNT(*) >= 2 OR SUM(trusted) >= 1';

async function genreIds(env, url) {
  const g = url.searchParams.get('genre') || '';
  if (!GENRES.includes(g)) throw new HttpError(400, 'bad_genre');
  const rows = await env.DB.prepare(
    `SELECT project_id FROM project_genres WHERE genre = ? GROUP BY project_id HAVING ${GENRE_CONFIRMED}
      ORDER BY project_id DESC LIMIT ?`
  ).bind(g, MAX_GENRE_IDS).all();
  return json({ ids: rows.results.map(r => r.project_id) });
}

async function genreSummary(env, projectId, user) {
  const rows = await env.DB.prepare(
    'SELECT genre, COUNT(*) AS c, SUM(trusted) AS t FROM project_genres WHERE project_id = ? GROUP BY genre'
  ).bind(projectId).all();
  const votes = {}, confirmed = [];
  for (const r of rows.results) {
    votes[r.genre] = r.c;
    if (r.c >= 2 || r.t >= 1) confirmed.push(r.genre);
  }
  let mine = [];
  if (user) {
    const m = await env.DB.prepare('SELECT genre FROM project_genres WHERE project_id = ? AND user_id = ?').bind(projectId, user.uid).all();
    mine = m.results.map(r => r.genre);
  }
  return { confirmed, votes, mine };
}

async function genreOfProject(request, env, projectId) {
  const user = await getUser(request, env);
  return json(await genreSummary(env, projectId, user));
}

async function genreVote(request, env, projectId, genre, on) {
  const user = await requireUser(request, env);
  if (!GENRES.includes(genre)) throw new HttpError(400, 'bad_genre');
  if (on) {
    const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM project_genres WHERE user_id = ?').bind(user.uid).first();
    if (n && n.c >= MAX_GENRE_VOTES_PER_USER) throw new HttpError(429, 'too_many_votes');
    await syncStudioRoles(env);
    const tg = await tagsFor(env, [user.u.toLowerCase()]);
    const trusted = isAdmin(user, env) || (tg[user.u.toLowerCase()] || []).length > 0 ? 1 : 0;
    await env.DB.prepare(
      'INSERT OR IGNORE INTO project_genres (project_id, genre, user_id, username, trusted, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(projectId, genre, user.uid, user.u, trusted, Date.now()).run();
  } else {
    await env.DB.prepare('DELETE FROM project_genres WHERE project_id = ? AND genre = ? AND user_id = ?')
      .bind(projectId, genre, user.uid).run();
  }
  return json(await genreSummary(env, projectId, user));
}

// ---------- 今週のランキング ----------
//   GET /api/ranking/weekly -> { items: [{ id, avg, count, saves }], since }
// 直近7日間につけられた評価で並べる（評価が少ない作品が、1件の★5だけで1位にならないよう、全体の平均に寄せる）
const WEEK_MS = 7 * 24 * 3600 * 1000;
const WEEKLY_LIMIT = 30;

// 今週ランキング: 今週あたらしくついた評価だけを数える（前につけた★を直しただけでは入らない）。
//   点数は、技術力ランキングと同じ計算（評価者の偏差値補正・信頼度の重み）。評価が少ないほど3.0へ寄せ、
//   評価の数が多いほど少し上に来るようにする。
const WEEKLY_PRIOR = 3.0, WEEKLY_PRIOR_W = 2, WEEKLY_ATTN = 0.35;
function weeklyOrder(score, count) {
  const shrunk = (score * count + WEEKLY_PRIOR * WEEKLY_PRIOR_W) / (count + WEEKLY_PRIOR_W);
  return shrunk + WEEKLY_ATTN * Math.log(count);
}
async function weeklyRanking(env) {
  const since = Date.now() - WEEK_MS;
  await ensureRatingCreatedCol(env);
  let rows;
  try { rows = await env.DB.prepare('SELECT project_id, user_id, score, COALESCE(created_at, updated_at) AS made FROM ratings').all(); }
  catch (e) { rows = await env.DB.prepare('SELECT project_id, user_id, score, updated_at AS made FROM ratings').all(); }
  const only = new Set();
  for (const r of rows.results) if (r.made >= since) only.add(Number(r.project_id) + ':' + Number(r.user_id));
  const calc = only.size ? calculateRatingRanking(rows.results, only) : [];
  calc.sort((a, b) => (weeklyOrder(b.score, b.count) - weeklyOrder(a.score, a.count)) || (b.count - a.count) || (b.id - a.id));
  const items = calc.slice(0, WEEKLY_LIMIT).map(r => ({ id: r.id, avg: r.avg, count: r.count, saves: 0 }));
  if (items.length) {
    const ph = items.map(() => '?').join(',');
    const sv = await env.DB.prepare(
      `SELECT project_id, COUNT(*) AS c FROM saves WHERE created_at >= ? AND project_id IN (${ph}) GROUP BY project_id`
    ).bind(since, ...items.map(i => i.id)).all();
    const m = new Map(sv.results.map(r => [r.project_id, r.c]));
    for (const it of items) it.saves = m.get(it.id) || 0;
  }
  return json({ items, since });
}

// ---------- プロフィール ----------
//   POST /api/ratings/stats { ids: [...] }  -> { count, avg, projects }   指定した作品が受けた評価のまとめ（最大500作品）
//   GET  /api/users/:name/profile           -> { username, tags, chat_posts, ratings_given }
async function ratingStats(request, env) {
  const body = await readJson(request);
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).filter(n => Number.isInteger(n) && n > 0))];
  if (ids.length > 500) throw new HttpError(400, 'too_many_ids');
  if (!ids.length) return json({ count: 0, avg: 0, projects: 0 });
  const ph = ids.map(() => '?').join(',');
  const r = await env.DB.prepare(
    `SELECT COUNT(*) AS c, AVG(score) AS a, COUNT(DISTINCT project_id) AS p FROM ratings WHERE project_id IN (${ph})`
  ).bind(...ids).first();
  return json({ count: r.c || 0, avg: r.c ? Math.round(r.a * 100) / 100 : 0, projects: r.p || 0 });
}

async function userProfile(env, name) {
  await syncStudioRoles(env);
  const lower = name.toLowerCase();
  const tags = (await tagsFor(env, [lower]))[lower] || [];
  const posts = await env.DB.prepare('SELECT COUNT(*) AS c FROM chat_messages WHERE lower(username) = ? AND deleted = 0 AND hidden = 0').bind(lower).first();
  const given = await env.DB.prepare('SELECT COUNT(*) AS c FROM ratings WHERE lower(username) = ?').bind(lower).first();
  return json({ username: name, tags, chat_posts: posts ? posts.c : 0, ratings_given: given ? given.c : 0 });
}

// ---------- チャットの未読 ----------
//   GET /api/chat/latest -> { rooms: { "3d": 最新ID, ... }, unread? }   （部屋ごとの最新のメッセージID。公開。ログイン中は通知の未読数 unread も返す）
async function chatLatest(request, env) {
  const rooms = {};
  for (const r of CHAT_ROOMS) {
    const row = await env.DB.prepare(
      'SELECT MAX(id) AS m FROM chat_messages WHERE room = ? AND deleted = 0 AND hidden = 0'
    ).bind(r).first();
    rooms[r] = row && row.m ? row.m : 0;
  }
  // ログインしていれば、通知の未読数も一緒に返す（通知の確認を別に行わなくて済む）
  const out = { rooms };
  const user = await getUser(request, env);
  if (user) { out.unread = await unreadCount(env, user, undefined, new URL(request.url).searchParams.get('room')); out.by_room = await unreadByRoom(env, user); out.co = await coUnread(env, String(user.u).toLowerCase()); }
  // 部屋ごとの未読の数（seen=部屋:最後に見たID,... を渡されたとき。自分の投稿は数えない。最大99）
  const seenQ = new URL(request.url).searchParams.get('seen');
  if (seenQ) {
    const me = user ? String(user.u).toLowerCase() : '';
    const counts = {};
    for (const part of seenQ.slice(0, 400).split(',')) {
      const [r, v] = part.split(':'); const seen = parseInt(v, 10);
      if (!CHAT_ROOMS.includes(r) || !(seen >= 0) || !(rooms[r] > seen)) continue;
      const row = await env.DB.prepare(
        'SELECT COUNT(*) AS c FROM (SELECT 1 FROM chat_messages WHERE room = ? AND id > ? AND deleted = 0 AND hidden = 0 AND LOWER(username) != ? LIMIT 99)'
      ).bind(r, seen, me).first();
      if (row && row.c) counts[r] = row.c;
    }
    out.counts = counts;
  }
  return json(out);
}

// ---------- 管理者用の一覧 ----------
//   GET /api/admin/chat/reports -> { items: [{ id, room, username, content, hidden, reports, created_at, attachment }] }
//   GET /api/admin/chat/bans    -> { items: [{ user_id, username, created_at }] }
async function adminReports(request, env) {
  await requireAdmin(request, env);
  const rows = await env.DB.prepare(
    `SELECT m.id, m.room, m.username, m.content, m.hidden, m.created_at, COUNT(r.reporter_id) AS c,
            v.content_type AS vtype
       FROM chat_reports r
       JOIN chat_messages m ON m.id = r.message_id AND m.deleted = 0
       LEFT JOIN chat_videos v ON v.message_id = m.id AND v.state = 'ready'
      GROUP BY m.id ORDER BY c DESC, m.id DESC LIMIT 100`
  ).all();
  return json({ items: rows.results.map(r => ({
    id: r.id, room: r.room, username: r.username, content: r.content, hidden: !!r.hidden,
    reports: r.c, created_at: r.created_at,
    attachment: r.vtype ? (isImageType(r.vtype) ? 'image' : isFileType(r.vtype) ? 'file' : 'video') : null,
  })) });
}

async function adminBans(request, env) {
  await requireAdmin(request, env);
  const rows = await env.DB.prepare('SELECT user_id, username, created_at FROM chat_bans ORDER BY created_at DESC LIMIT 200').all();
  return json({ items: rows.results });
}


// ---------- 端末への通知（Web Push） ----------
//   GET  /api/push/key                      -> { enabled, key }   （公開。ブラウザが購読するときの公開鍵）
//   POST /api/push/subscribe   { endpoint, keys:{p256dh,auth} } -> { ok }   (要ログイン)
//   POST /api/push/unsubscribe { endpoint }                      -> { ok }   (要ログイン)
// 設定: シークレット VAPID_PRIVATE_JWK（worker/gen_vapid.mjs で作る）。未設定なら通知は無効。
const MAX_PUSH_SUBS = 5;       // 1人が登録できる端末の数
const MAX_PUSH_SEND = 40;      // 1回の投稿で送る最大件数（無料枠の通信回数の範囲に収める）

async function pushKey(env) {
  const key = await vapidPublicKey(env);
  return json(key ? { enabled: true, key } : { enabled: false });
}

async function pushSubscribe(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const ep = body && body.endpoint, k = body && body.keys;
  if (typeof ep !== 'string' || ep.length > 700 || !isAllowedEndpoint(ep) ||
      !k || typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 60) {
    throw new HttpError(400, 'bad_subscription');
  }
  const me = user.u.toLowerCase();
  await env.DB.prepare(
    `INSERT INTO push_subs (endpoint, username, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET username = excluded.username, p256dh = excluded.p256dh, auth = excluded.auth, created_at = excluded.created_at`
  ).bind(ep, me, k.p256dh, k.auth, Date.now()).run();
  await env.DB.prepare(
    'DELETE FROM push_subs WHERE username = ? AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE username = ? ORDER BY created_at DESC LIMIT ?)'
  ).bind(me, me, MAX_PUSH_SUBS).run();
  return json({ ok: true });
}

async function pushUnsubscribe(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  if (!body || typeof body.endpoint !== 'string') throw new HttpError(400, 'bad_request');
  await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND username = ?').bind(body.endpoint, user.u.toLowerCase()).run();
  return json({ ok: true });
}

const ROOM_LABELS = { general: '一般', '3d': '3D', math: '数学', physics: '物理', triangle: '三角形', spec: '仕様', music: '音楽', lite: '軽量化', video: '動画', feedback: '意見・要望' };

// targets: Map(小文字のユーザー名 -> 'reply' | 'mention')（自分宛ては除いてある）
// 送り先は、(1) 返信・メンションされた人（設定に関係なく届く）、(2) 通知の範囲が「すべてのメッセージ」の人（設定がない人も含む）。
// 1回の投稿で送る数は MAX_PUSH_SEND まで。(1) を先に入れ、残りの枠を (2) にあてる。
async function notifyPush(env, targets, from, snippet, room) {
  if (!env.VAPID_PRIVATE_JWK) return;
  const me = String(from).toLowerCase();
  const co = CO_ROOM_RE.test(room);
  let coTitle = '';
  if (co) {
    await muteInit(env);
    const rows = (await env.DB.prepare('SELECT username, title, active_at FROM notif_co_rooms WHERE room = ?').bind(room).all()).results;
    const here = new Set(rows.filter(x => Date.now() - x.active_at < CO_ACTIVE_MS).map(x => x.username));
    targets = new Map([...(targets || [])].filter(([k]) => !here.has(k)));
    for (const x of rows) if (x.title) coTitle = x.title;
  }
  const CO_ONLY = co ? ` AND EXISTS (SELECT 1 FROM notif_co_rooms c WHERE c.username = s.username AND c.room = ? AND c.active_at < ${Date.now() - CO_ACTIVE_MS})` : '';
  const names = targets ? [...targets.keys()] : [];
  const jobs = [];   // { sub, kind: 'reply' | 'mention' | 'message' }

  await muteInit(env);
  const MUTED = ' AND NOT EXISTS (SELECT 1 FROM notif_room_mute z WHERE z.username = SUBJ AND z.room = ?)';
  if (names.length) {
    const rows = await env.DB.prepare(
      `SELECT endpoint, username, p256dh, auth FROM push_subs WHERE username IN (${names.map(() => '?').join(',')})${MUTED.replace('SUBJ', 'push_subs.username')} LIMIT ${MAX_PUSH_SEND}`
    ).bind(...names, room).all();
    for (const s of rows.results) jobs.push({ sub: s, kind: targets.get(s.username) });
  }

  const left = MAX_PUSH_SEND - jobs.length;
  if (left > 0) {
    const skip = [me, ...names];
    // RANDOM(): 登録が多くて上限を超えるときに、いつも同じ人が外れないようにする
    const rows = await env.DB.prepare(
      `SELECT s.endpoint, s.username, s.p256dh, s.auth FROM push_subs s
         LEFT JOIN notif_prefs p ON p.username = s.username
        WHERE s.username NOT IN (${skip.map(() => '?').join(',')}) AND COALESCE(p.mode, 'all') = 'all'${MUTED.replace('SUBJ', 's.username')}${CO_ONLY}
        ORDER BY RANDOM() LIMIT ${left}`
    ).bind(...skip, room, ...(co ? [room] : [])).all();
    for (const s of rows.results) jobs.push({ sub: s, kind: 'message' });
  }
  if (!jobs.length) return;

  const results = await Promise.allSettled(jobs.map(async ({ sub, kind }) => {
    const label = kind === 'reply' ? ' さんが返信しました'
      : kind === 'mention' ? ' さんがあなたをメンションしました'
      : ' さんが発言しました（' + (co ? '共同編集' + (coTitle ? ': ' + coTitle : '') : ROOM_LABELS[room] || room) + '）';
    const status = await sendPush(env, sub, {
      title: 'scratch-TWC',
      body: from + label + '\n' + snippet,
      url: co ? '/?m=c&room=collab&join=' + room.slice(2) : '/?m=c&room=' + encodeURIComponent(room),
      // 通常の発言は別のタグにして、あとから来た発言が、返信・メンションの通知を置き換えないようにする
      tag: (kind === 'message' ? 'chat-all-' : 'chat-') + room,
    });
    if (status === 404 || status === 410) {   // その端末の登録が無効になった
      await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).run();
    } else if (status >= 300) {
      console.error('push rejected', status, new URL(sub.endpoint).hostname);   // 401/403: 鍵の不一致など
    }
  }));
  for (const r of results) if (r.status === 'rejected') console.error('push error', r.reason);
}

// 自分の端末に、テストの通知を送る。届かないときの原因（鍵・登録・配信サービスの応答）を調べるためのもの
//   POST /api/push/test -> { enabled, devices, results: [{ host, status }] }   (要ログイン)
async function pushTest(request, env) {
  const user = await requireUser(request, env);
  if (!env.VAPID_PRIVATE_JWK) return json({ enabled: false, devices: 0, results: [] });
  const rows = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE username = ? LIMIT ?').bind(user.u.toLowerCase(), MAX_PUSH_SUBS).all();
  const results = await Promise.all(rows.results.map(async sub => {
    const host = new URL(sub.endpoint).hostname;
    try {
      const status = await sendPush(env, sub, { title: 'scratch-TWC', body: 'テスト通知です。これが見えれば、通知は届いています', url: '/', tag: 'push-test' });
      if (status === 404 || status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).run();
      return { host, status };
    } catch (e) { console.error('push test', e); return { host, status: 0 }; }
  }));
  return json({ enabled: true, devices: rows.results.length, results });
}


// ---------- オンラインのユーザー ----------
//   POST /api/chat/presence -> { users:[{username}], count }   (要ログイン。開いている間、30秒ごとに呼ぶ。75秒途絶えたら、オフライン扱い)
// 記憶は、サーバーのメモリだけ（DBに書かない）。家のサーバーのように、1つのプロセスで動くときに正確。
const ONLINE_TTL = 75000;
const ONLINE = new Map();   // 小文字のユーザー名 -> { name, at }
async function chatPresence(request, env) {
  const user = await requireUser(request, env);
  const now = Date.now();
  ONLINE.set(user.u.toLowerCase(), { name: user.u, at: now });
  for (const [k, v] of ONLINE) if (now - v.at > ONLINE_TTL) ONLINE.delete(k);
  const users = [...ONLINE.values()].sort((x, y) => x.name.localeCompare(y.name)).slice(0, 200).map(v => ({ username: v.name }));
  return json({ users, count: ONLINE.size });
}

// ---------- Scratchの通知・クラウド変数の保存（家のサーバーと連携） ----------
// 家のサーバーが、外向きの通信だけでこのAPIと話す（ポート開放は要らない）。
//   GET  /api/scratchlink/mine                 -> { notify, projects:[{ id, last_sync, vars:[{name,value,updated_at}] }] }  (要ログイン)
//   PUT  /api/scratchlink/notify { enabled }   -> { ok }                          (要ログイン。Scratchの通知を知らせる/やめる)
//   POST /api/cloudsave/register { id }        -> { ok }                          (要ログイン。自分の作品だけ登録できる)
//   POST /api/cloudsave/remove   { id }        -> { ok }                          (要ログイン)
//   GET  /api/home/jobs                        -> { watchers:[{u,last}], projects:[{id,owner}] }   (家のサーバー用。HOME_SECRET)
//   POST /api/home/report { counts, vars }     -> { ok, notified }                (家のサーバー用)
// 設定: シークレット HOME_SECRET（長いランダムな文字列）。未設定なら家のサーバー用APIは使えない。
const MAX_CV_PER_USER = 10;     // 1人が登録できる作品の数
const MAX_CV_TOTAL = 300;       // 全体の上限
const MAX_CV_VARS = 40;         // 1作品あたり保存する変数の数
const MAX_HOME_WATCH = 300;

// ---------- サブアカウント連携 ----------
// 1つの本垢に、Scratchのサブ垢をひも付ける。サブ垢が自分のものであることは、ログインと同じ「コードをコメントする」方法で確かめる。
//   GET  /api/scratchlink/subs          -> { me, is_sub, owner, subs:[{name}] }
//   POST /api/scratchlink/subs/start    { username, verifier } -> { code }        （本垢でログイン中）
//   POST /api/scratchlink/subs/verify   { code, secret }       -> { ok, name }
//   POST /api/scratchlink/subs/remove   { name }               -> { ok }          （本垢、または、そのサブ垢本人）
//   POST /api/scratchlink/subs/switch   { name }               -> { token, username, id, expires_at }   （同じグループの垢へ切り替える）
// グループ（本垢+サブ垢）は、Scratch連携の作品の登録・履歴・書き込みルール・通知で、まとめて「自分」として扱われる。
const MAX_SUBS = 5;
async function scGroup(env, uLower) {
  let owner = uLower;
  try {
    const row = await env.DB.prepare('SELECT owner FROM sub_accounts WHERE sub = ?').bind(uLower).first();
    if (row) owner = row.owner;
    const subs = await env.DB.prepare('SELECT sub FROM sub_accounts WHERE owner = ?').bind(owner).all();
    return { owner, names: [owner, ...subs.results.map(r => r.sub)] };
  } catch (e) { return { owner, names: [uLower] }; }
}
const scIn = names => names.map(() => '?').join(',');

async function scSubs(request, env) {
  const user = await requireUser(request, env);
  const me = user.u.toLowerCase();
  const g = await scGroup(env, me);
  const rows = await env.DB.prepare('SELECT sub_name, owner_name, created_at FROM sub_accounts WHERE owner = ? ORDER BY created_at').bind(g.owner).all();
  return json({
    me: user.u, is_sub: g.owner !== me,
    owner: rows.results[0] ? rows.results[0].owner_name : user.u,
    subs: rows.results.map(r => ({ name: r.sub_name, created_at: r.created_at })),
  });
}

async function scSubStart(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request) || {};
  const username = String(body.username || '');
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(username)) throw new HttpError(400, 'bad_username');
  const lower = username.toLowerCase();
  const verifier = String(body.verifier || '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(verifier)) throw new HttpError(400, 'bad_verifier');
  const me = user.u.toLowerCase();
  if (lower === me) throw new HttpError(400, 'same_account');
  const g = await scGroup(env, me);
  if (g.owner !== me) throw new HttpError(403, 'sub_cannot_link');            // サブ垢からは足せない（本垢でログインして足す）
  if (g.names.length - 1 >= MAX_SUBS) throw new HttpError(409, 'too_many_subs');
  const taken = await env.DB.prepare('SELECT 1 AS x FROM sub_accounts WHERE sub = ? OR owner = ?').bind(lower, lower).first();
  if (taken) throw new HttpError(409, 'already_linked');
  const now = Date.now();
  await env.DB.prepare('DELETE FROM auth_challenges WHERE created_at < ?').bind(now - CODE_TTL).run();
  const pending = await env.DB.prepare('SELECT COUNT(*) AS c FROM auth_challenges WHERE username = ?').bind(lower).first();
  if (pending && pending.c >= MAX_PENDING_PER_USER) throw new HttpError(429, 'too_many_requests');
  const code = genCode();
  await env.DB.prepare('INSERT INTO auth_challenges (code, username, created_at, verifier) VALUES (?, ?, ?, ?)').bind(code, lower, now, verifier).run();
  return json({ code, expires_in: CODE_TTL / 1000 });
}

async function scSubVerify(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request) || {};
  const code = String(body.code || '').toUpperCase();
  if (!/^TWC-[A-Z2-9]{8}$/.test(code)) throw new HttpError(400, 'bad_code');
  const ch = await env.DB.prepare('SELECT username, created_at, verifier FROM auth_challenges WHERE code = ?').bind(code).first();
  if (!ch) throw new HttpError(404, 'no_challenge');
  if (Date.now() - ch.created_at > CODE_TTL) { await env.DB.prepare('DELETE FROM auth_challenges WHERE code = ?').bind(code).run(); throw new HttpError(410, 'expired'); }
  const secret = String(body.secret || '');
  if (!/^[A-Za-z0-9_-]{22,128}$/.test(secret)) throw new HttpError(403, 'bad_secret');
  if (!ch.verifier || !timingSafeEqualStr(await sha256B64u(secret), ch.verifier)) throw new HttpError(403, 'bad_secret');
  const me = user.u.toLowerCase();
  const g = await scGroup(env, me);
  if (g.owner !== me) throw new HttpError(403, 'sub_cannot_link');
  if (g.names.length - 1 >= MAX_SUBS) throw new HttpError(409, 'too_many_subs');
  const e2 = env.AUTH_PROJECT_ID ? env : { ...env, AUTH_PROJECT_ID: '1410118669' };   // 家のサーバーには、認証用の作品IDの設定が無いので、既定の値を使う
  const owner = await getAuthOwner(e2);
  const found = await findComment(e2, owner, ch.username, code, ch.created_at - CLOCK_SKEW);
  if (!found) throw new HttpError(404, 'comment_not_found');
  await env.DB.prepare('DELETE FROM auth_challenges WHERE code = ?').bind(code).run();
  const sub = found.author.username.toLowerCase();
  if (sub === me) throw new HttpError(400, 'same_account');
  const taken = await env.DB.prepare('SELECT 1 AS x FROM sub_accounts WHERE sub = ? OR owner = ?').bind(sub, sub).first();
  if (taken) throw new HttpError(409, 'already_linked');
  await env.DB.prepare('INSERT INTO sub_accounts (sub, sub_uid, sub_name, owner, owner_uid, owner_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(sub, found.author.id, found.author.username, me, user.uid, user.u, Date.now()).run();
  const w = await env.DB.prepare('SELECT enabled FROM sl_watch WHERE username = ?').bind(me).first();   // 本垢が通知をオンにしていたら、サブ垢の通知も見る
  if (w && w.enabled) await env.DB.prepare('INSERT INTO sl_watch (username, last_count, enabled, updated_at) VALUES (?, NULL, 1, ?) ON CONFLICT(username) DO UPDATE SET enabled = 1').bind(sub, Date.now()).run();
  return json({ ok: true, name: found.author.username });
}

async function scSubRemove(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request) || {};
  const sub = String(body.name || '').toLowerCase();
  const row = await env.DB.prepare('SELECT owner FROM sub_accounts WHERE sub = ?').bind(sub).first();
  if (!row) throw new HttpError(404, 'not_found');
  const me = user.u.toLowerCase();
  if (me !== row.owner && me !== sub) throw new HttpError(403, 'forbidden');
  await env.DB.prepare('DELETE FROM sub_accounts WHERE sub = ?').bind(sub).run();
  return json({ ok: true });
}

async function scSwitch(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request) || {};
  const target = String(body.name || '').toLowerCase();
  const me = user.u.toLowerCase();
  if (!target || target === me) throw new HttpError(400, 'same_account');
  const g = await scGroup(env, me);
  let t = null;
  const s = await env.DB.prepare('SELECT sub_uid, sub_name FROM sub_accounts WHERE sub = ? AND owner = ?').bind(target, g.owner).first();
  if (s) t = { uid: s.sub_uid, u: s.sub_name };
  else {
    const o = await env.DB.prepare('SELECT owner, owner_uid, owner_name FROM sub_accounts WHERE owner = ? LIMIT 1').bind(g.owner).first();
    if (o && target === o.owner) t = { uid: o.owner_uid, u: o.owner_name };
  }
  if (!t) throw new HttpError(404, 'not_found');
  const first = Number(user.first) || user.exp - SESSION_TTL;
  const expiresAt = Math.min(Date.now() + SESSION_TTL, first + SESSION_MAX);
  const token = await signToken({ uid: t.uid, u: t.u, exp: expiresAt, first, g: [...await linkedUids(env, user)] }, env.SESSION_SECRET);
  return json({ token, username: t.u, id: t.uid, expires_at: expiresAt });
}


async function slMine(request, env) {
  const user = await requireUser(request, env);
  const me = user.u.toLowerCase();
  const w = await env.DB.prepare('SELECT enabled, last_count, updated_at FROM sl_watch WHERE username = ?').bind(me).first();
  const g = await scGroup(env, me);
  const ps = await env.DB.prepare('SELECT project_id, last_sync, owner FROM cv_projects WHERE owner IN (' + scIn(g.names) + ') ORDER BY created_at').bind(...g.names).all();
  const projects = [];
  for (const p of ps.results) {
    const vs = await env.DB.prepare('SELECT name, value, updated_at FROM cv_vars WHERE project_id = ? ORDER BY name LIMIT ?').bind(p.project_id, MAX_CV_VARS).all();
    projects.push({ id: p.project_id, last_sync: p.last_sync, owner: p.owner, vars: vs.results });
  }
  return json({ notify: !!(w && w.enabled), last_count: w ? w.last_count : null, checked_at: w ? w.updated_at : null, projects });
}

async function slNotify(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const me = user.u.toLowerCase();
  const g = await scGroup(env, me);   // 本垢とサブ垢の通知を、まとめてオン・オフする
  if (body && body.enabled) {
    for (const nm of g.names) await env.DB.prepare(
      `INSERT INTO sl_watch (username, last_count, enabled, updated_at) VALUES (?, NULL, 1, ?)
       ON CONFLICT(username) DO UPDATE SET enabled = 1, last_count = NULL, updated_at = excluded.updated_at`
    ).bind(nm, Date.now()).run();
  } else {
    for (const nm of g.names) await env.DB.prepare('DELETE FROM sl_watch WHERE username = ?').bind(nm).run();
  }
  return json({ ok: true });
}

async function cvRegister(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const id = String(body && body.id || '').trim();
  if (!/^\d{1,12}$/.test(id)) throw new HttpError(400, 'bad_id');
  const me = user.u.toLowerCase();
  const g = await scGroup(env, me);
  const mine = await env.DB.prepare('SELECT COUNT(*) AS c FROM cv_projects WHERE owner IN (' + scIn(g.names) + ')').bind(...g.names).first();
  if (mine && mine.c >= MAX_CV_PER_USER) throw new HttpError(409, 'too_many_projects');
  const all = await env.DB.prepare('SELECT COUNT(*) AS c FROM cv_projects').first();
  if (all && all.c >= MAX_CV_TOTAL) throw new HttpError(409, 'full');
  const exists = await env.DB.prepare('SELECT owner FROM cv_projects WHERE project_id = ?').bind(Number(id)).first();
  if (exists) { if (g.names.includes(exists.owner)) return json({ ok: true }); throw new HttpError(409, 'already_registered'); }
  // 自分の作品だけ登録できる（作者をScratchに問い合わせる）
  let r;
  try { r = await fetch(`${env.SCRATCH_API || SCRATCH_API}/projects/${id}`, { headers: { 'User-Agent': 'scratch-TWC' } }); }
  catch (e) { throw new HttpError(502, 'scratch_unreachable'); }
  if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, 'scratch_error');
  const j = await r.json();
  const author = String(j && j.author && j.author.username || '').toLowerCase();
  if (!g.names.includes(author)) throw new HttpError(403, 'not_your_project');   // 本垢か、ひも付けたサブ垢の作品なら登録できる
  await env.DB.prepare('INSERT INTO cv_projects (project_id, owner, created_at) VALUES (?, ?, ?)').bind(Number(id), author, Date.now()).run();
  return json({ ok: true });
}

// 1つの変数の変更履歴（新しい順）。自分の作品だけ。history は、家のサーバーの cv_log テーブルにある
async function cvHistory(request, env, url) {
  const user = await requireUser(request, env);
  const id = Number(url.searchParams.get('id')), name = String(url.searchParams.get('name') || '');
  const limit = Math.max(1, Math.min(5000, Number(url.searchParams.get('limit')) || 200));
  if (!Number.isInteger(id) || !name || name.length > 100) throw new HttpError(400, 'bad_request');
  await cvOwned(env, user, id);
  let rows;
  try { rows = await env.DB.prepare('SELECT ts, value, user FROM cv_log WHERE project_id = ? AND name = ? ORDER BY ts DESC LIMIT ?').bind(id, name, limit).all(); }
  catch (e) { return json({ rows: [] }); }
  return json({ rows: rows.results.map(r => ({ ts: r.ts, value: r.value, user: r.user })) });
}


// 安全な計算（eval は使わない）。v = 受け取った値。+ - * / % ^ と ( )、floor ceil round abs sqrt min max mod が使える
function cvCalc(src, v) {
  const s = String(src || '');
  if (!s || s.length > 120) throw new Error('bad_formula');
  const tk = []; const re = /\s*(\d+\.?\d*|[A-Za-z_]\w*|[-+*\/%^(),])/y; let pos = 0, m;
  while (pos < s.length && /\S/.test(s.slice(pos))) { re.lastIndex = pos; m = re.exec(s); if (!m) throw new Error('bad_formula'); tk.push(m[1]); pos = re.lastIndex; }
  let i = 0;
  const F = { floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs, sqrt: Math.sqrt, min: Math.min, max: Math.max, mod: (a, b) => ((a % b) + b) % b };
  const peek = () => tk[i], eat = t => { if (tk[i] !== t) throw new Error('bad_formula'); i++; };
  function expr() { let a = term(); while (peek() === '+' || peek() === '-') { const o = tk[i++], b = term(); a = o === '+' ? a + b : a - b; } return a; }
  function term() { let a = unary(); while (peek() === '*' || peek() === '/' || peek() === '%') { const o = tk[i++], b = unary(); a = o === '*' ? a * b : o === '/' ? a / b : a % b; } return a; }
  function unary() { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return pow(); }
  function pow() { const a = atom(); if (peek() === '^') { i++; return Math.pow(a, unary()); } return a; }
  function atom() {
    const t = tk[i++];
    if (t === undefined) throw new Error('bad_formula');
    if (/^\d/.test(t)) return Number(t);
    if (t === '(') { const a = expr(); eat(')'); return a; }
    if (t === 'v') return v;
    if (F[t] && peek() === '(') { i++; const args = []; if (peek() !== ')') { args.push(expr()); while (peek() === ',') { i++; args.push(expr()); } } eat(')'); return F[t](...args); }
    throw new Error('bad_formula');
  }
  const r = expr(); if (i !== tk.length) throw new Error('bad_formula');
  return r;
}

const MAX_CV_RULES = 20;      // 1作品あたりのルールの数
const CV_KINDS = ['load', 'save', 'calc', 'usave', 'uload', 'user'];
function cvVarName(s) {
  s = String(s || '').replace(/^☁\s*/, '').trim();
  if (!s || s.length > 100 || /[\u0000-\u001f]/.test(s)) throw new HttpError(400, 'bad_var');
  return s;
}
async function cvOwned(env, user, id) {
  if (!Number.isInteger(id)) throw new HttpError(400, 'bad_id');
  const row = await env.DB.prepare('SELECT owner FROM cv_projects WHERE project_id = ?').bind(id).first();
  const g = await scGroup(env, user.u.toLowerCase());
  if (!row || !g.names.includes(row.owner)) throw new HttpError(404, 'not_found');
}

// 書き込みルール。「変数Aが変わったら、変数Bに○○を書く」
//   load: A=ID → B=「IDの桁数(1桁)+ID+保存してあるデータ」   save: A=「IDの桁数+ID+データ」→ データだけをIDごとに保存（Bがあれば同じ値を返事に書く）
//   calc: A=値 → B=式（vは受け取った値）の結果。echo をオンにすると、先頭に「桁数+受け取った値」を付ける
async function cvRules(request, env, url) {
  const user = await requireUser(request, env);
  const id = Number(url.searchParams.get('id'));
  await cvOwned(env, user, id);
  const rs = await env.DB.prepare('SELECT id, kind, trigger_var, target_var, formula, echo, hits, last_at FROM cv_rules WHERE project_id = ? ORDER BY id').bind(id).all();
  const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM cv_store WHERE project_id = ?').bind(id).first();
  return json({ rules: rs.results, store_count: n ? n.c : 0, writer: !!(env.SCRATCH_SESSION || (env.SCRATCH_USER && env.SCRATCH_PASS)) });
}

async function cvRuleAdd(request, env) {
  const user = await requireUser(request, env);
  const b = await readJson(request) || {};
  const id = Number(b.id);
  await cvOwned(env, user, id);
  const kind = String(b.kind || '');
  if (!CV_KINDS.includes(kind)) throw new HttpError(400, 'bad_kind');
  const trig = cvVarName(b.trigger);
  const optTarget = kind === 'save' || kind === 'usave' || kind === 'uload';   // 返事の変数は、空でもよい
  const target = (optTarget && !String(b.target || '').trim()) ? null : cvVarName(b.target);
  if (target === trig && kind !== 'uload') throw new HttpError(400, 'same_var');
  let formula = null;
  if (kind === 'uload') formula = cvVarName(b.formula);   // 取り出す元の変数（変数A）の名前
  if (kind === 'calc') {
    formula = String(b.formula || '').trim();
    try { const r = cvCalc(formula, 7); if (!Number.isFinite(r)) { /* 0で割るなど。式の形は正しい */ } } catch (e) { throw new HttpError(400, 'bad_formula'); }
  }
  const all = await env.DB.prepare('SELECT kind, trigger_var, target_var FROM cv_rules WHERE project_id = ?').bind(id).all();
  if (all.results.length >= MAX_CV_RULES) throw new HttpError(409, 'too_many_rules');
  // 返事の変数を、別のルールの受付にしてもよい（変数2つで、セーブもロードもできる）。ぐるぐる回らないよう、家のサーバー側で守っている
  const names = kind === 'user' ? [trig, target] : [trig];   // ユーザー別セーブは、変数AもBも受付になる
  if (all.results.some(r => names.includes(r.trigger_var) || (r.kind === 'user' && names.includes(r.target_var)))) throw new HttpError(409, 'dup_trigger');
  await env.DB.prepare('INSERT INTO cv_rules (project_id, kind, trigger_var, target_var, formula, echo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, kind, trig, target, formula, b.echo ? 1 : 0, Date.now()).run();
  return json({ ok: true });
}

async function cvRuleRemove(request, env) {
  const user = await requireUser(request, env);
  const b = await readJson(request) || {};
  const r = await env.DB.prepare('SELECT project_id FROM cv_rules WHERE id = ?').bind(Number(b.rid)).first();
  if (!r) throw new HttpError(404, 'not_found');
  await cvOwned(env, user, r.project_id);
  await env.DB.prepare('DELETE FROM cv_rules WHERE id = ?').bind(Number(b.rid)).run();
  return json({ ok: true });
}

async function cvStore(request, env, url) {
  const user = await requireUser(request, env);
  const id = Number(url.searchParams.get('id'));
  await cvOwned(env, user, id);
  const rows = await env.DB.prepare('SELECT store_key, data, updated_at FROM cv_store WHERE project_id = ? ORDER BY updated_at DESC LIMIT 200').bind(id).all();
  return json({ items: rows.results.map(r => ({ key: r.store_key, data: r.data, updated_at: r.updated_at })) });
}

async function cvUStore(request, env, url) {
  const user = await requireUser(request, env);
  const id = Number(url.searchParams.get('id'));
  await cvOwned(env, user, id);
  const rows = await env.DB.prepare('SELECT var_name, username, data, updated_at FROM cv_ustore WHERE project_id = ? ORDER BY updated_at DESC LIMIT 200').bind(id).all();
  const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM cv_ustore WHERE project_id = ?').bind(id).first();
  return json({ items: rows.results.map(r => ({ name: r.var_name, user: r.username, data: r.data, updated_at: r.updated_at })), count: n ? n.c : 0 });
}

async function cvStoreRemove(request, env) {
  const user = await requireUser(request, env);
  const b = await readJson(request) || {};
  const id = Number(b.id);
  await cvOwned(env, user, id);
  await env.DB.prepare('DELETE FROM cv_store WHERE project_id = ? AND store_key = ?').bind(id, String(b.key || '')).run();
  return json({ ok: true });
}

async function cvRemove(request, env) {
  const user = await requireUser(request, env);
  const body = await readJson(request);
  const id = Number(body && body.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'bad_id');
  await cvOwned(env, user, id);
  await env.DB.prepare('DELETE FROM cv_projects WHERE project_id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM cv_vars WHERE project_id = ?').bind(id).run();
  try { await env.DB.prepare('DELETE FROM cv_rules WHERE project_id = ?').bind(id).run(); await env.DB.prepare('DELETE FROM cv_store WHERE project_id = ?').bind(id).run(); } catch (e) { /* 表がまだ無いとき */ }
  return json({ ok: true });
}

// 家のサーバーだけが呼べる。シークレットが合わなければ、存在も教えない
function homeAuth(request, env) {
  const h = request.headers.get('Authorization') || '';
  const m = h.match(/^Bearer (.+)$/);
  const secret = env.HOME_SECRET;
  if (!secret || secret.length < 24 || !m || m[1].length !== secret.length) throw new HttpError(404, 'not_found');
  let diff = 0;
  for (let i = 0; i < secret.length; i++) diff |= secret.charCodeAt(i) ^ m[1].charCodeAt(i);
  if (diff) throw new HttpError(404, 'not_found');
}

async function homeJobs(request, env) {
  homeAuth(request, env);
  const w = await env.DB.prepare('SELECT username, last_count FROM sl_watch WHERE enabled = 1 LIMIT ?').bind(MAX_HOME_WATCH).all();
  const p = await env.DB.prepare('SELECT project_id, owner FROM cv_projects LIMIT ?').bind(MAX_CV_TOTAL).all();
  return json({
    watchers: w.results.map(r => ({ u: r.username, last: r.last_count })),
    projects: p.results.map(r => ({ id: r.project_id, owner: r.owner })),
  });
}

async function homeReport(request, env) {
  homeAuth(request, env);
  const body = await readJson(request);
  const now = Date.now();
  let notified = 0;
  const counts = body && typeof body.counts === 'object' && body.counts ? body.counts : {};
  for (const [u, nRaw] of Object.entries(counts).slice(0, MAX_HOME_WATCH)) {
    const n = Number(nRaw);
    if (!Number.isInteger(n) || n < 0 || n > 1e6) continue;
    const row = await env.DB.prepare('SELECT last_count FROM sl_watch WHERE username = ? AND enabled = 1').bind(String(u).toLowerCase()).first();
    if (!row) continue;
    await env.DB.prepare('UPDATE sl_watch SET last_count = ?, updated_at = ? WHERE username = ?').bind(n, now, String(u).toLowerCase()).run();
    if (row.last_count != null && n > row.last_count) {
      const who = String(u).toLowerCase(), grp = await scGroup(env, who);   // 本垢・サブ垢のどの端末にも届ける
      const payload = {
        title: 'Scratch', body: (grp.names.length > 1 ? who + ': ' : '') + 'Scratchに新しい通知が ' + (n - row.last_count) + ' 件あります（合計 ' + n + ' 件）',
        url: 'https://scratch.mit.edu/messages/', tag: 'scratch-messages-' + who,
      };
      for (const nm of grp.names) notified += await pushToUser(env, nm, payload);
    }
  }
  const vars = body && typeof body.vars === 'object' && body.vars ? body.vars : {};
  for (const [pidRaw, kv] of Object.entries(vars).slice(0, MAX_CV_TOTAL)) {
    const pid = Number(pidRaw);
    if (!Number.isInteger(pid) || !kv || typeof kv !== 'object') continue;
    const reg = await env.DB.prepare('SELECT 1 AS x FROM cv_projects WHERE project_id = ?').bind(pid).first();
    if (!reg) continue;
    const stmts = Object.entries(kv).slice(0, MAX_CV_VARS).filter(([k, v]) => k.length <= 100 && /^-?\d{1,256}$/.test(String(v))).map(([k, v]) =>
      env.DB.prepare('INSERT INTO cv_vars (project_id, name, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(project_id, name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(pid, k, String(v), now));
    stmts.push(env.DB.prepare('UPDATE cv_projects SET last_sync = ? WHERE project_id = ?').bind(now, pid));
    await env.DB.batch(stmts);
  }
  return json({ ok: true, notified });
}

async function pushToUser(env, username, payload) {
  if (!env.VAPID_PRIVATE_JWK) return 0;
  const rows = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE username = ? LIMIT ?').bind(username, MAX_PUSH_SUBS).all();
  let ok = 0;
  await Promise.all(rows.results.map(async sub => {
    try {
      const status = await sendPush(env, sub, payload);
      if (status === 404 || status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).run();
      else if (status < 300) ok++;
    } catch (e) { console.error('push user', e); }
  }));
  return ok;
}
