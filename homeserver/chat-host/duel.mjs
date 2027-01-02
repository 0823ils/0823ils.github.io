// 「どっちがすごい？」の結果を集めて、みんなの選択と、対戦ランキングを作る。collab.mjs から使う（/api/collab/duel）。
//   POST { a, b, pick, day, tok?, dev? } -> { counted, a: 人数, b: 人数 }
//     day: 今日の5番勝負なら 20270102 のような日付、自由に選ぶときは 0
//     tok: ログインの署名。ログインした人の分だけがランキングに入る
//     dev: ログインしていない人の端末の番号（画面が作った乱数）。今日の5番勝負の「みんなの選択」だけに入る
//   GET  ?day=20270102 -> { ranks: [{ id, win, lose, s }], votes, pairs: [[小さいID, 大きいID, 人数, 人数]] }
//     s は、平均的な作品と当たったときに選ばれる見込み（0〜100）。だれが何を選んだかは返さない
// 結果は chat.db と同じフォルダの duel.db に入れる（チャットのデータには触らない）
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DAY = 86400000, MAX_ID = 1e12;
const PER_DAY = 200;        // 1人が1日に送れる数
const SAME_WIN = 5;         // 同じ作品を、1人が1日にランキングへ入れられる勝ちの数
const MIN_GAMES = 3, MIN_VOTERS = 2;   // ランキングに出るのに要る、対戦の数と、選んだ人の数
const NEW_DEV = 20;         // 1つの接続元から、1日に新しく増やせる端末の数

export const jstDay = ms => { const d = new Date(ms + 9 * 3600000); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };

// 勝ち負けから強さを出す（Bradley–Terry）。強い相手に勝つほど上がる。
// 平均的な相手に1勝1敗したことにして始めるので、少ない対戦で極端な順位にならない
export function strengths(games) {
  const win = new Map(), vs = new Map();
  const add = (x, y) => { if (!vs.has(x)) { vs.set(x, new Map()); win.set(x, 0); } vs.get(x).set(y, (vs.get(x).get(y) || 0) + 1); };
  for (const [w, l] of games) { add(w, l); add(l, w); win.set(w, win.get(w) + 1); }
  let p = new Map([...vs.keys()].map(k => [k, 1]));
  for (let i = 0; i < 60; i++) {
    const q = new Map();
    for (const [x, foes] of vs) {
      let d = 2 / (p.get(x) + 1);
      for (const [y, n] of foes) d += n / (p.get(x) + p.get(y));
      q.set(x, (win.get(x) + 1) / d);
    }
    p = q;
  }
  return p;
}

export async function createDuel(env = {}, deps = {}) {
  const now = deps.now || Date.now;
  const dir = deps.dir || path.dirname(path.resolve(path.dirname(fileURLToPath(import.meta.url)), env.DB_PATH || './data/chat.db'));
  if (!fs.existsSync(dir)) throw new Error('データのフォルダがありません');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(dir, 'duel.db'));
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 200;
    CREATE TABLE IF NOT EXISTS votes (voter TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, pick INTEGER NOT NULL, day INTEGER NOT NULL, at INTEGER NOT NULL, ok INTEGER NOT NULL, PRIMARY KEY (voter, x, y));
    CREATE INDEX IF NOT EXISTS idx_votes_day ON votes (day, x, y);
    CREATE INDEX IF NOT EXISTS idx_votes_at ON votes (voter, at);
    CREATE TABLE IF NOT EXISTS authors (id INTEGER PRIMARY KEY, name TEXT NOT NULL);`);
  const q = {
    put: db.prepare('INSERT OR IGNORE INTO votes VALUES (?, ?, ?, ?, ?, ?, ?)'),
    today: db.prepare('SELECT COUNT(*) AS c FROM votes WHERE voter = ? AND at > ?'),
    wins: db.prepare('SELECT COUNT(*) AS c FROM votes WHERE voter = ? AND at > ? AND pick = ? AND ok = 1'),
    pair: db.prepare('SELECT SUM(pick = x) AS x, SUM(pick = y) AS y FROM votes WHERE day = ? AND x = ? AND y = ?'),
    pairs: db.prepare('SELECT x, y, SUM(pick = x) AS cx, SUM(pick = y) AS cy FROM votes WHERE day = ? GROUP BY x, y ORDER BY COUNT(*) DESC LIMIT 20'),
    games: db.prepare('SELECT voter, x, y, pick FROM votes WHERE ok = 1'),
    known: db.prepare('SELECT 1 AS x FROM votes WHERE voter = ? LIMIT 1'),
    author: db.prepare('SELECT name FROM authors WHERE id = ?'),
    setAuthor: db.prepare('INSERT OR REPLACE INTO authors VALUES (?, ?)'),
    drop: db.prepare('UPDATE votes SET ok = 0 WHERE voter = ? AND x = ? AND y = ?'),
  };

  // 自分の作品を選んだ票と、Scratchにない作品の票は、ランキングから外す。返事を待たせないよう、あとで確かめる
  const lookup = deps.author || (async id => {
    const r = await fetch('https://api.scratch.mit.edu/projects/' + id, { headers: { 'User-Agent': 'scratch-twc/1.0' }, signal: AbortSignal.timeout(8000) });
    if (r.status === 404) return '';
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return String(((await r.json()).author || {}).username || '').toLowerCase();
  });
  const check = async (voter, x, y, pick) => {
    try {
      let a = q.author.get(pick);
      if (!a) { a = { name: await lookup(pick) }; q.setAuthor.run(pick, a.name); }
      if (!a.name || 'u:' + a.name === voter) { q.drop.run(voter, x, y); cache = null; }
    } catch { /* 確かめられないときは、そのまま数える */ }
  };

  let cache = null;
  const ranks = () => {
    if (cache && now() - cache.at < 60000) return cache;
    const games = [], rec = new Map();
    for (const v of q.games.all()) {
      const lose = v.pick === v.x ? v.y : v.x;
      games.push([v.pick, lose]);
      for (const [id, k] of [[v.pick, 'win'], [lose, 'lose']]) { const r = rec.get(id) || { win: 0, lose: 0, who: new Set() }; r[k]++; r.who.add(v.voter); rec.set(id, r); }
    }
    const p = strengths(games);
    const list = [...rec].filter(([, r]) => r.win + r.lose >= MIN_GAMES && r.who.size >= MIN_VOTERS)
      .map(([id, r]) => ({ id, win: r.win, lose: r.lose, s: Math.round(p.get(id) / (p.get(id) + 1) * 1000) / 10 }))
      .sort((a, b) => b.s - a.s || (b.win + b.lose) - (a.win + a.lose) || b.id - a.id).slice(0, 200);
    return cache = { at: now(), list, votes: games.length };
  };

  let devs = { day: 0, n: new Map() };
  const tooManyDevs = (ip, voter) => {   // 端末の番号を作り直して、何度も入れるのを防ぐ
    if (!ip || q.known.get(voter)) return false;
    const d = jstDay(now()); if (devs.day !== d) devs = { day: d, n: new Map() };
    const k = createHash('sha256').update(ip).digest('hex').slice(0, 16), c = (devs.n.get(k) || 0) + 1;
    devs.n.set(k, c);
    return c > NEW_DEV;
  };

  return {
    vote(b, user, ip) {
      const id = v => Number.isInteger(v) && v > 0 && v < MAX_ID;
      if (!b || !id(b.a) || !id(b.b) || b.a === b.b || (b.pick !== b.a && b.pick !== b.b)) return [400, { error: 'bad_vote' }];
      const t = now(), day = Number(b.day) || 0;
      if (day && day !== jstDay(t) && day !== jstDay(t - 10 * 60000)) return [400, { error: 'bad_day' }];   // 日付が変わった直後の10分は、前の日の分も受け取る
      const dev = /^[a-f0-9]{32}$/.test(String(b.dev || '')) ? b.dev : '';
      const voter = user ? 'u:' + user : day && dev ? 'd:' + createHash('sha256').update(dev).digest('hex').slice(0, 24) : '';
      const x = Math.min(b.a, b.b), y = Math.max(b.a, b.b);
      const count = () => { const r = q.pair.get(day, x, y) || {}; return { a: (b.a === x ? r.x : r.y) || 0, b: (b.a === x ? r.y : r.x) || 0 }; };
      if (!voter) return [200, { counted: false, a: 0, b: 0 }];
      if (q.today.get(voter, t - DAY).c >= PER_DAY || (!user && tooManyDevs(ip, voter))) return [429, { error: 'too_many' }];
      const ok = user && q.wins.get(voter, t - DAY, b.pick).c < SAME_WIN ? 1 : 0;
      const r = q.put.run(voter, x, y, b.pick, day, t, ok);
      if (r.changes && ok) { cache = null; this.last = check(voter, x, y, b.pick); }
      return [200, { counted: !!(r.changes && ok), ...(day ? count() : { a: 0, b: 0 }) }];
    },
    list(day) {
      const r = ranks();
      return { ranks: r.list, votes: r.votes, pairs: day ? q.pairs.all(day).map(p => [p.x, p.y, p.cx, p.cy]) : [] };
    },
    async handle(req, url, json, body, whoIs) {
      if (req.method === 'GET') return json(200, this.list(Number(url.searchParams.get('day')) || 0));
      if (req.method !== 'POST') return json(405, { error: 'method' });
      let b; try { b = JSON.parse((await body(4096)).toString()); } catch (e) { if (e.status) throw e; return json(400, { error: 'bad_json' }); }
      const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
      return json(...this.vote(b, whoIs(b && b.tok), ip));
    },
    close() { try { db.close(); } catch { /* 閉じてある */ } },
  };
}
