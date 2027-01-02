// 進捗の通知: 「私の作品・進捗」が1週間止まったら、作った人の端末に「その後どう？」と知らせる（Web Push）。
// collab.mjs から起動する。ここで何か起きても、チャットや共同編集は止めない。
//   ・1回止まるごとに1度だけ。進捗を書くか、その部屋で発言すると、また1週間を数え直す
//   ・3週間より長く止まっている作品には送らない（入れた日に、昔の作品の通知がまとめて届かないように）
//   ・送るのは日本時間の16時〜20時だけ。1人に3日で1通まで
//   ・「端末への通知」をオンにしていて、その作品の部屋か「私の作品・進捗」の通知を切っていない人だけ
// 止めるとき: .env に PROGRESS_NUDGE=0
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DAY = 86400000;
export const NUDGE_AFTER = 7 * DAY;
export const NUDGE_UNTIL = 21 * DAY;
const PER_USER = 3 * DAY;
const SITE = 'https://0823ils.github.io/';

const hasTable = (db, name) => !!db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);

// いま知らせる作品。1人につき、いちばん最近まで動いていた1つ
export function dueThreads(db, now) {
  if (!hasTable(db, 'progress_threads') || !hasTable(db, 'push_subs')) return [];
  db.exec('CREATE TABLE IF NOT EXISTS progress_nudges (thread_id INTEGER PRIMARY KEY, base_at INTEGER NOT NULL, sent_at INTEGER NOT NULL)');
  const mute = hasTable(db, 'notif_room_mute') ? "AND NOT EXISTS (SELECT 1 FROM notif_room_mute r WHERE r.username = lower(t.username) AND r.room IN ('progress', 'pg' || t.id))" : '';
  const rows = db.prepare(`
    SELECT x.* FROM (
      SELECT t.id, t.title, lower(t.username) AS username,
             MAX(t.created_at, t.last_update_at, COALESCE((SELECT MAX(m.created_at) FROM chat_messages m WHERE m.room = 'pg' || t.id AND m.user_id = t.user_id AND m.deleted = 0), 0)) AS base_at
        FROM progress_threads t
       WHERE t.deleted = 0
         AND NOT EXISTS (SELECT 1 FROM chat_bans b WHERE b.user_id = t.user_id)
         AND EXISTS (SELECT 1 FROM push_subs s WHERE s.username = lower(t.username))
         AND NOT EXISTS (SELECT 1 FROM progress_nudges k JOIN progress_threads p ON p.id = k.thread_id WHERE p.user_id = t.user_id AND k.sent_at > ?)
         ${mute}) x
      LEFT JOIN progress_nudges n ON n.thread_id = x.id
     WHERE x.base_at <= ? AND x.base_at > ? AND COALESCE(n.base_at, 0) < x.base_at
     ORDER BY x.base_at DESC`).all(now - PER_USER, now - NUDGE_AFTER, now - NUDGE_UNTIL);
  const seen = new Set();
  return rows.filter(r => !seen.has(r.username) && seen.add(r.username));
}

export function nudgePayload(t) {
  const title = String(t.title || '').replace(/\s+/g, ' ').trim().slice(0, 30) || '作品';
  return { title: `「${title}」その後どう？`, body: 'スクショ1枚でも、ひとことでもOK。続きを見せてください！', url: `${SITE}?m=c&room=pg${t.id}`, tag: 'progress-' + t.id };
}

export const inHours = now => { const h = new Date(now + 9 * 3600000).getUTCHours(); return h >= 16 && h < 20; };

// send(sub, payload) は HTTP の番号を返す。届いた人の数を返す
export async function runNudge(db, send, now = Date.now()) {
  if (!inHours(now)) return 0;
  let sent = 0;
  for (const t of dueThreads(db, now)) {
    let ok = false;
    for (const s of db.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE username = ? LIMIT 5').all(t.username)) {
      try {
        const st = await send(s, nudgePayload(t));
        if (st === 404 || st === 410) db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(s.endpoint);   // もう使われていない端末
        else if (st >= 200 && st < 300) ok = true;
      } catch (e) { console.error('progress-nudge:', e.message); }
    }
    if (!ok) continue;   // 1台にも届かなかったら、次の回にまた試す
    db.prepare('INSERT INTO progress_nudges (thread_id, base_at, sent_at) VALUES (?, ?, ?) ON CONFLICT(thread_id) DO UPDATE SET base_at = excluded.base_at, sent_at = excluded.sent_at').run(t.id, t.base_at, now);
    sent++;
  }
  return sent;
}

// 通知の鍵は .env か、フォルダの vapid.json
function vapid(env, dir) {
  if (env.VAPID_PRIVATE_JWK) return env.VAPID_PRIVATE_JWK;
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'vapid.json'), 'utf8'));
    for (const k of [j, j.privateJwk, j.private_jwk, j.VAPID_PRIVATE_JWK, j.jwk, j.private]) {
      const o = typeof k === 'string' && k.startsWith('{') ? JSON.parse(k) : k;
      if (o && o.d && o.x && o.y) return JSON.stringify(o);
    }
  } catch { /* ない */ }
  return '';
}

export async function startProgressNudge(env = {}, dir = path.dirname(fileURLToPath(import.meta.url))) {
  // state は GET /api/collab/version に出る（動いているかどうかだけ。だれに送ったかは出さない）
  const no = why => { console.log('progress-nudge: 使えません（' + why + '）'); return { state: why, close() {} }; };
  if (env.PROGRESS_NUDGE === '0') return no('設定で止めています');
  const file = path.resolve(dir, env.DB_PATH || './data/chat.db');
  if (!fs.existsSync(file)) return no('チャットのデータベースが見つかりません');
  const key = vapid(env, dir);
  if (!key) return no('通知の鍵がありません');
  const pushFile = path.join(dir, 'worker', 'push.js');
  if (!fs.existsSync(pushFile)) return no('worker/push.js が見つかりません');
  const { sendPush } = await import(pathToFileURL(pushFile).href);
  const { DatabaseSync } = await import('node:sqlite');
  const penv = { ...env, VAPID_PRIVATE_JWK: key };
  let busy = false;
  const tick = async () => {
    if (busy) return; busy = true;
    let db;
    try {
      db = new DatabaseSync(file);
      db.exec('PRAGMA busy_timeout = 200');   // チャットの処理を待たせない。使用中なら、次の回に回す
      const n = await runNudge(db, (s, p) => sendPush(penv, s, p));
      if (n) console.log(`progress-nudge: ${n}人に知らせました`);
    } catch (e) { console.error('progress-nudge:', e.message); }
    finally { busy = false; try { if (db) db.close(); } catch { /* 閉じてある */ } }
  };
  setTimeout(tick, 2 * 60000).unref();
  const timer = setInterval(tick, 30 * 60000); timer.unref();
  console.log('progress-nudge: 進捗が1週間止まったら知らせます');
  return { state: '動いています', tick, close: () => clearInterval(timer) };
}
