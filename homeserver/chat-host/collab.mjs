// 共同編集（みんなで同じScratchプロジェクトのブロックを、リアルタイムに組む部屋）の、中継役。
//   ブロックの操作（Blocklyのイベント）を、部屋の全員に、順番をそろえて配る。ログインは不要（誰でも入れる）。
//   新しく入った人には、すでに部屋にいる人が「いまのプロジェクト（sb3）」を渡す。サーバーは、それを仲介するだけ。
//   API（すべて /api/collab/ の下）:
//     GET  rooms[?name=名前&ok=部屋ID:鍵,…] -> { rooms:[{id,title,access,count,names}], max }   （「特定の人だけ」の部屋は、名前が入れる人に入っている人と、鍵を持つ作った人にだけ出る）
//     POST create { title }               -> { id }
//     GET  stream?room&cid&name[&since]   -> SSE。event: hello / join / left / op / snap_req / snap_ready / snap_fail / resync
//     POST snapshot?room&cid&req&seq&own  -> （本文: sb3のバイト列）部屋の人が、新しい人のために、いまの状態を渡す
//     GET  snapshot?req                   -> sb3のバイト列（ヘッダー X-Seq / X-Own / X-Donor）
//     POST op { room, cid, ops:[{ln,t,e}] } -> { ok, seq }   （受け取った順に番号を付けて、全員（本人も）に配る）
//     POST asset?room&cid&key             -> （本文: 画像・音・スプライトのバイト列）部屋の素材置き場に入れる（最大160MB）
//     GET  asset?room&key                 -> 素材のバイト列
//     POST presence { room, cid, p }      -> { ok }   （カーソル・いま見ているスプライト・選択中のブロック。保存せず、他の全員に event: pres で配るだけ）
//     POST leave { room, cid }            -> { ok }
//     GET  todo?room&cid / POST todo { room, cid, act: add|set|del|clear, id?, t?, st?, who? } -> { items }   （部屋のToDo。todo.json に保存。変わると event: todo）
//   部屋での権限: 作った人（部屋の鍵 key か、作った人のログイン）> 管理者（ログイン）> 編集できる人 > 見るだけの人
//     作った人・管理者かどうかは、名前ではなく、ログインの署名（tok）を確かめて決める。.env の SESSION_SECRET（ログインと同じもの）が要る
//     POST room-info { room, name, user, key, tok } -> GET と同じ中身と、admin / can_admin / owner_user / admins
//     POST settings  { room, key, tok, title?, access?, allow?, viewers?, admins?（作った人だけ） }
//   部屋と作品は、パソコン（このサーバー）のフォルダ data-collab/ に、ずっと保存される（再起動しても消えない）。
//     data-collab/<部屋ID>/meta.json  部屋の名前など / snap.sb3  最新の保存 / log.jsonl  保存のあとの操作 / assets/  素材
//   誰かが編集すると、20秒後に、部屋の誰かから、いまのプロジェクトを受け取って保存する。受け取る前でも、操作は log.jsonl に残るので失われない。
//   全員がいなくなっても、部屋は残る。次に入った人は、保存された作品から始まる。
import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

// AI用の部品。ファイルがないときは、AIの機能だけが使えなくなる
const AI = await import('./collab-ai.mjs').catch((e) => { console.warn('[collab] AIの機能は使えません:', e.message); return null; });

// 大きいリストを小さく詰めた作品を読む部品。ファイルがないときは、詰めた作品を受け取らない（画面側は、今まで通りの形で送る）
const PK = await import('./sb3pack.mjs').then(m => m.default).catch((e) => { console.warn('[collab] 詰めた作品は扱えません:', e.message); return null; });
const PK_OPEN = 3e6;   // これより多い行は、サーバーでは文字に戻さない（メモリが足りなくなるため）
const pkInfo = async (buf) => { const l = PK.list(buf), i = await PK.info(l); return { l, key: i.key, n: i.n, sum: i.n.reduce((a, b) => a + b, 0) }; };
// 受け取った作品が、ちゃんと元に戻せるか確かめる
async function pkCheck(buf) {
  const f = await pkInfo(buf), tx = Buffer.from(await PK.read(PK.find(f.l, 'project.json'))).toString(); JSON.parse(tx);
  for (let i = 0; i < f.n.length; i++) {
    const e = PK.find(f.l, 'twpack/' + i); if (!e || !tx.includes(PK.mark(f.key, i))) throw new Error('リストが足りない'); const u = await PK.read(e); if (f.sum > PK_OPEN) continue;
    const d = PK.decoder(u); let n = 0, r; while ((r = await d.next())) { n += r.length; if (n > f.n[i]) throw new Error('リストの長さが違う'); await new Promise(ok => setImmediate(ok)); } if (n !== f.n[i]) throw new Error('リストの長さが違う');
  }
}
// AIが読む時: リストの中身は、読まれた時にだけ元に戻す
async function pkLists(buf) {
  const f = await pkInfo(buf), m = new Map(); for (let i = 0; i < f.n.length; i++) m.set(f.key + i + '_', { u: await PK.read(PK.find(f.l, 'twpack/' + i)), n: f.n[i] }); return m;
}
function pkFill(json, m) {
  for (const t of json.targets || []) for (const k in t.lists || {}) {
    const l = t.lists[k], x = Array.isArray(l[1]) && l[1].length === 1 && m.get(l[1][0]); if (!x) continue; let a = null;
    const get = () => { if (a) return a; if (x.n > PK_OPEN) return a = ['（大きすぎるため、部屋を開いている人がいる時だけ読めます。' + x.n + '個）']; a = []; const d = PK.decoder(x.u); let r; while ((r = d.nextSync(u => inflateRawSync(u, { maxOutputLength: 1e8 })))) { if (a.length + r.length > x.n) throw new Error('リストの長さが違う'); for (const y of r) a.push(y); } return a; };
    l[1] = new Proxy([], { get: (_, p) => p === 'length' && !a ? x.n : Reflect.get(get(), p), set: (_, p, v) => Reflect.set(get(), p, v), has: (_, p) => Reflect.has(get(), p), ownKeys: () => Reflect.ownKeys(get()), getOwnPropertyDescriptor: (o, p) => p === 'length' ? { ...Reflect.getOwnPropertyDescriptor(o, p), value: get().length } : Reflect.getOwnPropertyDescriptor(get(), p), deleteProperty: (_, p) => Reflect.deleteProperty(get(), p) });
  }
}

const ID_RE = /^[a-z0-9]{6,16}$/;
const CID_RE = /^[A-Za-z0-9_-]{6,40}$/;
const SNAP_MAX = 64 * 1024 * 1024;
const OP_BODY_MAX = 512 * 1024;
const LOG_MAX = 20000;
const ASSET_MAX = 160 * 1024 * 1024;
const ROOM_ASSETS_MAX = 4 * 1024 * 1024 * 1024;
const KEY_RE = /^[A-Za-z0-9_.-]{1,90}$/;

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);

export function createCollabHub(deps = {}) {
  const env = deps.env || {};
  const now = deps.now || (() => Date.now());
  const maxPeers = Math.max(2, Math.min(20, Number(env.COLLAB_MAX) || 8));
  const maxRooms = Math.max(1, Math.min(2000, Number(env.COLLAB_ROOMS) || 300));
  const dir = deps.dir || env.COLLAB_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data-collab');
  const saveDelayMs = Number(deps.saveDelayMs) || 20 * 1000;
  const rdir = (id) => path.join(dir, id);
  const writeAtomic = (file, buf) => { const t = file + '.tmp'; fs.writeFileSync(t, buf); fs.renameSync(t, file); };
  const metaOf = (r) => ({ id: r.id, title: r.title, created: r.created, seq: r.seq, snapSeq: r.snapSeq, snapDonor: r.snapDonor, snapOwn: r.snapOwn, hasSnap: !!r.hasSnap, ownerKey: r.ownerKey || '', access: r.access || 'open', allow: r.allow || [], viewers: r.viewers || [], admins: r.admins || [], ownerUser: r.ownerUser || '', aiKey: r.aiKey || '', memo: r.memo || null, updated: r.updated || r.created });
  const saveMeta = (r) => { if (r.deleted) return; try { fs.mkdirSync(path.join(rdir(r.id), 'assets'), { recursive: true }); writeAtomic(path.join(rdir(r.id), 'meta.json'), JSON.stringify(metaOf(r))); } catch (e) { console.warn('[collab] 保存できません', e.message); } };
  const idleMs = Number(deps.idleMs) || 30 * 60 * 1000;
  const graceMs = Number(deps.graceMs) || 20 * 1000;
  const ghostMs = Number(deps.ghostMs) || 120 * 1000;
  const donorWaitMs = Number(deps.donorWaitMs) || 8 * 1000;
  const rooms = new Map();      // id -> room
  const snaps = new Map();      // req -> { buf, seq, own, donor, room, at }

  const send = (peer, event, data) => {
    if (!peer || !peer.res) return false;
    try { peer.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); return true; } catch { peer.res = null; return false; }
  };
  const live = (room) => [...room.peers.values()].filter(p => p.res && !p.stale);   // stale: 中身が古くて、読み込み直してもらう人
  const names = (room) => live(room).map(p => ({ cid: p.cid, name: p.name, user: p.user }));
  // 他の人の「いまの様子」（カーソルなど）。入ってきた人に、すでにある分を渡すために持っておく
  const presOf = (room, exceptCid) => { const o = {}; for (const p of live(room)) if (p.cid !== exceptCid && p.pres) o[p.cid] = p.pres; return o; };
  const num = (v) => { if (v == null || v === '') return null; v = Number(v); return Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, Math.round(v))) : null; };
  const cleanPres = (p) => {
    p = p && typeof p === 'object' ? p : {};
    const t = p.t && typeof p.t === 'object' ? { s: p.t.s ? 1 : 0, n: clean(p.t.n, 80) } : null;
    return { t, x: num(p.x), y: num(p.y), sel: p.sel ? clean(p.sel, 100) : null, drag: !!p.drag, did: p.drag && p.did ? clean(p.did, 100) : null, dx: p.drag ? num(p.dx) : null, dy: p.drag ? num(p.dy) : null, tab: clean(p.tab, 12) };
  };
  const toAll = (room, event, data, exceptCid) => { for (const p of live(room)) if (p.cid !== exceptCid) send(p, event, data); };

  function dropPeer(room, cid) {
    const p = room.peers.get(cid);
    if (!p) return;
    room.peers.delete(cid);
    if (p.timer) clearTimeout(p.timer);
    toAll(room, 'left', { cid, name: p.name });
    if (!room.peers.size) room.emptyAt = now();
  }

  // 保存されている作品（ディスク）を、入ってきた人に渡す。渡せたら true
  function giveStored(room, peer) {
    if (!room.hasSnap) return false;
    let buf = null; try { buf = fs.readFileSync(path.join(rdir(room.id), 'snap.sb3')); } catch {}
    if (!buf) return false;
    const rq = randomBytes(8).toString('hex');
    snaps.set(rq, { buf, seq: room.snapSeq, own: room.snapOwn, donor: room.snapDonor, room: room.id, at: now() });
    if (peer.wait) clearTimeout(peer.wait);
    peer.needsSnap = true; peer.req = rq;
    send(peer, 'snap_ready', { req: rq, seq: room.snapSeq, own: room.snapOwn, donor: room.snapDonor, bytes: peer.pk || !PK || !PK.packed(buf) ? buf.length : 0 });
    for (const o of room.log) if (o.seq > room.snapSeq) send(peer, 'op', o);
    return true;
  }

  // 新しく入った人のために、すでにいる人に、いまの状態を頼む。答えがなければ、次の人に頼む
  // 保存してある作品が今と同じなら、だれにも頼まずに渡す。少し進んでいる時は、2.5秒だけ頼んでみて、返事がなければ「保存＋そのあとの操作」を渡す
  const whole = (room) => room.hasSnap && (room.snapSeq === room.seq || (room.log.length > 0 && room.log[0].seq <= room.snapSeq + 1 && room.log[room.log.length - 1].seq === room.seq));
  function askDonor(room, joiner) {
    if (whole(room) && (room.snapSeq === room.seq || joiner.tried?.size) && giveStored(room, joiner)) return;
    const tried = joiner.tried || (joiner.tried = new Set());
    const donors = live(room).filter(p => p.cid !== joiner.cid && !p.needsSnap && !tried.has(p.cid))
      .sort((a, b) => (a.role === 'view') - (b.role === 'view') || a.joined - b.joined);
    const donor = donors[0];
    if (!donor) {
      // 答えてくれる人がいない（いなくなった人が残っていた等）。保存済みの作品があればそれを、なければ「最初の人」として始める
      if (giveStored(room, joiner)) return;
      joiner.needsSnap = false; send(joiner, 'snap_none', { seq: room.seq }); return;
    }
    tried.add(donor.cid);
    const req = randomBytes(8).toString('hex');
    joiner.req = req;
    send(donor, 'snap_req', { req, for: joiner.cid });
    joiner.wait = setTimeout(() => { if (joiner.needsSnap && joiner.req === req) askDonor(room, joiner); }, whole(room) ? Math.min(2500, donorWaitMs) : donorWaitMs);
    if (joiner.wait.unref) joiner.wait.unref();
  }

  // 部屋での役割: edit（編集できる）/ view（見るだけ）/ none（入れない）
  //   open: 誰でも編集  view: 誰でも見られる・allowの人と作った人だけ編集  private: allow=編集, viewers=見るだけ, それ以外は入れない
  // 部屋に人がいない時に、AIのために開く画面の鍵。画面を閉じると無効になる
  const isBot = (r, key) => !!r.botKey && !!key && key === r.botKey;
  const roleFor = (r, name, owner) => {
    if (owner) return 'edit';
    const nm = clean(name, 20).toLowerCase();
    if (nm && (r.admins.includes(nm) || r.ownerUser === nm)) return 'edit';
    if (r.access === 'open') return 'edit';
    if (nm && r.allow.includes(nm)) return 'edit';
    if (r.access === 'view') return 'view';
    if (nm && r.viewers.includes(nm)) return 'view';
    return 'none';
  };
  // ログインの署名（worker の signToken と同じ形）を確かめて、ログイン名を返す。確かめられなければ ''
  const secret = String(env.SESSION_SECRET || '');
  const whoIs = (tok) => {
    const p = String(tok || '').split('.');
    if (!secret || p.length !== 2 || tok.length > 2000) return '';
    try {
      const a = createHmac('sha256', secret).update(p[0]).digest(), b = Buffer.from(p[1], 'base64url');
      if (a.length !== b.length || !timingSafeEqual(a, b)) return '';
      const d = JSON.parse(Buffer.from(p[0], 'base64url').toString());
      return d && d.uid && typeof d.u === 'string' && d.exp > Date.now() ? clean(d.u, 20).toLowerCase() : '';
    } catch { return ''; }
  };
  const rightOf = (r, key, tok) => {   // 'owner' / 'admin' / ''
    if (r.ownerKey && key === r.ownerKey) return 'owner';
    const me = whoIs(tok);
    return !me ? '' : r.ownerUser === me ? 'owner' : r.admins.includes(me) ? 'admin' : '';
  };
  const names20 = (a) => [...new Set(a.map(x => clean(x, 20).toLowerCase()).filter(Boolean))].slice(0, 100);
  const mkRoom = (m) => ({ id: m.id, title: m.title, ownerKey: m.ownerKey || '', aiKey: m.aiKey || '', memo: m.memo && typeof m.memo.text === 'string' ? m.memo : null, access: m.access === 'private' || m.access === 'view' ? m.access : 'open', allow: Array.isArray(m.allow) ? m.allow : [], viewers: Array.isArray(m.viewers) ? m.viewers : [], admins: Array.isArray(m.admins) ? m.admins : [], ownerUser: typeof m.ownerUser === 'string' ? m.ownerUser : '', created: m.created, updated: m.updated || m.created, emptyAt: now(), seq: m.seq || 0, logStart: 1, log: [], lastLn: new Map(), peers: new Map(),
    assets: new Map(), assetBytes: 0, snapSeq: m.snapSeq || 0, snapDonor: m.snapDonor || '', snapOwn: m.snapOwn || 0, hasSnap: !!m.hasSnap, dirty: false, saveReq: null, saveAt: 0, saveTimer: null, tries: 0 });

  // ---- 保存 ----
  function scheduleSave(room, ms) {
    room.dirty = true;
    if (room.saveTimer) return;
    room.saveTimer = setTimeout(() => { room.saveTimer = null; requestSave(room); }, ms == null ? saveDelayMs : ms);
    if (room.saveTimer.unref) room.saveTimer.unref();
  }
  function requestSave(room, prefCid) {
    if (!room.dirty) return;
    const donor = (prefCid && live(room).find(p => p.cid === prefCid && !p.needsSnap && p.role !== 'view')) || live(room).filter(p => !p.needsSnap && p.role !== 'view').sort((a, b) => a.joined - b.joined)[0];
    if (!donor) return;                       // だれもいない。操作の記録(log.jsonl)は残っているので、次に誰か来たときに続きを保存する
    if (room.saveReq && now() - room.saveReq.at < 25000) return;
    const req = randomBytes(8).toString('hex');
    room.saveReq = { req, at: now() };
    send(donor, 'snap_req', { req, for: '', save: 1 });
    // 返事がなければ（プロジェクトをまだ開いていないなど）、あとでもう一度
    room.saveTimer = setTimeout(() => { room.saveTimer = null; if (room.dirty) requestSave(room); }, 30000);
    if (room.saveTimer.unref) room.saveTimer.unref();
  }
  function storeSnapshot(room, buf, seq, own, cid) {
    if (room.deleted) return false;
    try {
      fs.mkdirSync(rdir(room.id), { recursive: true });
      const cur = path.join(rdir(room.id), 'snap.sb3');
      if (PK && PK.packed(buf)) { const keep = path.join(rdir(room.id), 'snap-plain.sb3'); try { if (!fs.existsSync(keep) && fs.existsSync(cur) && !PK.packed(fs.readFileSync(cur))) fs.copyFileSync(cur, keep); } catch (e) { console.warn('[collab] 前の形を残せません', e.message); } }   // はじめて詰めた形になる時は、その前の普通のSB3を残しておく
      writeAtomic(cur, buf);
      room.snapSeq = seq; room.snapDonor = cid; room.snapOwn = own; room.hasSnap = true;
      room.log = room.log.filter(o => o.seq > seq); room.logStart = room.log.length ? room.log[0].seq : seq + 1;
      writeAtomic(path.join(rdir(room.id), 'log.jsonl'), room.log.map(o => JSON.stringify(o)).join('\n') + (room.log.length ? '\n' : ''));
      saveMeta(room);
      room.dirty = room.seq > seq; room.saveReq = null; room.savedAt = now();
      toAll(room, 'saved', { at: room.savedAt, by: cid || '' });
      if (room.saveWaiters) { for (const f of room.saveWaiters) f(room.savedAt); room.saveWaiters = null; }
      if (room.saveTimer) { clearTimeout(room.saveTimer); room.saveTimer = null; }
      if (room.dirty) scheduleSave(room);
      return true;
    } catch (e) { console.warn('[collab] 作品を保存できません', e.message); return false; }
  }
  function loadAll() {
    try { fs.mkdirSync(dir, { recursive: true }); } catch { return; }
    for (const id of fs.readdirSync(dir)) {
      if (!ID_RE.test(id)) continue;
      try {
        const m = JSON.parse(fs.readFileSync(path.join(rdir(id), 'meta.json'), 'utf8'));
        const room = mkRoom({ ...m, id });
        try {
          for (const line of fs.readFileSync(path.join(rdir(id), 'log.jsonl'), 'utf8').split('\n')) {
            if (!line) continue;
            try { const o = JSON.parse(line); if (o && o.cid && o.ln > (room.lastLn.get(o.cid) || 0)) room.lastLn.set(o.cid, o.ln);   // 再起動の直前に受け取った操作の再送を、二重に数えない
            if (o && o.seq > room.snapSeq) { room.log.push(o); room.seq = Math.max(room.seq, o.seq); } } catch {}
          }
        } catch {}
        room.logStart = room.log.length ? room.log[0].seq : room.snapSeq + 1;
        if (room.log.length > LOG_MAX) room.log.splice(0, room.log.length - LOG_MAX), room.logStart = room.log[0].seq;
        room.seq = Math.max(room.seq, room.snapSeq);
        // 更新の時刻を持っていない前からの部屋は、作品と操作の記録のファイルの時刻を使う
        if (!m.updated) for (const f of ['snap.sb3', 'log.jsonl']) { try { const st = fs.statSync(path.join(rdir(id), f)); if (st.size) room.updated = Math.max(room.updated || 0, Math.round(st.mtimeMs)); } catch {} }
        try { for (const f of fs.readdirSync(path.join(rdir(id), 'assets'))) { if (KEY_RE.test(f)) { const sz = fs.statSync(path.join(rdir(id), 'assets', f)).size; room.assets.set(f, sz); room.assetBytes += sz; } } } catch {}
        if (room.log.length) room.dirty = true;
        rooms.set(id, room);
      } catch {}
    }
  }
  loadAll();
  // 置いてあるSB3が、詰めるとどれだけ小さくなるかを、1回だけ調べる(読むだけ)。結果は GET version に出る
  const SCAN = 1, scanFile = path.join(dir, 'pack-scan.json'), scanRead = () => { try { return JSON.parse(fs.readFileSync(scanFile, 'utf8')); } catch { return null; } };
  if (PK && env.COLLAB_SCAN !== '0') setTimeout(() => {
    const old = scanRead(); if (old && old.v === SCAN) return;   // 途中で止まった時も、くり返さない
    try { const c = spawn(process.execPath, ['--max-old-space-size=350', path.join(path.dirname(fileURLToPath(import.meta.url)), 'sb3scan.mjs'), dir, scanFile, String(SCAN)], { stdio: 'ignore' }), t = setTimeout(() => c.kill('SIGKILL'), 45 * 60000); t.unref(); c.on('error', () => {}); c.on('exit', () => clearTimeout(t)); process.once('exit', () => { try { c.kill('SIGKILL'); } catch {} }); c.unref(); } catch (e) { console.warn('[collab] SB3を調べられません:', e.message); }
  }, Number(env.COLLAB_SCAN_MS) || 60000).unref();

  // 進捗が1週間止まった人に「その後どう？」と知らせる(progress-nudge.mjs)。ファイルがない・起動できないときも、共同編集はそのまま動く
  let nudge = { state: '準備中', close() {} };
  if (!deps.dir) import('./progress-nudge.mjs').then(m => m.startProgressNudge(env)).then(n => { nudge = n; }).catch(e => { nudge.state = '起動できません（' + (e.code || e.name) + '）'; console.error('progress-nudge:', e.message); });

  // 「どっちがすごい？」の結果を集める(duel.mjs)。なくても、共同編集は動く
  let duel = null, duelWhy = '準備中';
  if (!deps.dir || deps.duel) import('./duel.mjs').then(m => m.createDuel(env, deps.duel)).then(d => { duel = d; duelWhy = '動いています'; }).catch(e => { duelWhy = '起動できません（' + (e.code || e.message) + '）'; console.error('duel:', e.message); });

  const hub = {
    max: maxPeers,
    // who = { name, keys:{部屋ID:作成者の鍵} }。「特定の人だけ」の部屋は、作った人と、入れる人に決めた人にだけ、一覧に出す
    list(who) {
      const nm = clean(who && who.name, 20).toLowerCase(), keys = (who && who.keys) || {};
      const visible = (r) => r.access !== 'private' || (!!r.ownerKey && keys[r.id] === r.ownerKey) || (!!nm && (r.allow.includes(nm) || r.viewers.includes(nm) || r.admins.includes(nm) || r.ownerUser === nm));
      return [...rooms.values()].filter(visible).map(r => ({ id: r.id, title: r.title, access: r.access, role: roleFor(r, nm, !!r.ownerKey && keys[r.id] === r.ownerKey), saved: !!r.hasSnap, count: live(r).filter(p => !p.bot).length, names: live(r).filter(p => !p.bot).map(p => p.name).slice(0, 8), at: r.created, updated: r.updated || r.created }))
        .sort((a, b) => b.count - a.count || b.at - a.at);
    },
    create(title, user) {
      if (rooms.size >= maxRooms) {
        const e = new Error('too_many_rooms'); e.status = 429; throw e;   // 部屋は、ずっと残るので、自動では片付けない（フォルダ data-collab/ の部屋を消すと、減らせる）
      }
      let id; do { id = randomBytes(5).toString('hex'); } while (rooms.has(id));
      const room = mkRoom({ id, title: clean(title, 40) || '共同編集', created: now() });
      room.ownerKey = randomBytes(12).toString('hex'); room.ownerUser = user || '';
      rooms.set(id, room); saveMeta(room);
      return { id, key: room.ownerKey };
    },
    sweep() {
      const t = now();
      for (const r of rooms.values()) {
        for (const p of [...r.peers.values()]) {
          if (!p.res && t - p.gone > graceMs) { dropPeer(r, p.cid); continue; }
          // つながっているように見えて、実は相手がいない（スリープ・電波切れなど）人を片付ける
          const dead = p.res && (p.res.destroyed || p.res.writableEnded || (p.res.socket && p.res.socket.destroyed));
          const silent = p.res && p.pinged && t - (p.seen || p.joined) > ghostMs;
          if (dead || silent) { try { p.res.end(); } catch {} p.res = null; dropPeer(r, p.cid); }
        }
        if (r.dirty && live(r).length && !r.saveTimer) scheduleSave(r, 2000);
      }
      for (const [k, s] of snaps) if (t - s.at > 120000) snaps.delete(k);
    },
    close() { clearInterval(timer); nudge.close(); if (duel) duel.close(); for (const r of rooms.values()) if (r.bot) r.bot.stop(); for (const r of rooms.values()) for (const p of r.peers.values()) { try { p.res && p.res.end(); } catch {} } },

    async handle(req, res, url, origin, helpers) {
      const sub = url.pathname.slice('/api/collab/'.length);
      const cors = helpers.cors(origin);
      const h = { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
      const json = (status, obj) => { res.writeHead(status, h); res.end(JSON.stringify(obj)); return true; };
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
        res.end(); return true;
      }
      const roomOf = (id) => ID_RE.test(String(id || '')) ? rooms.get(String(id)) : null;
      const body = async (limit) => {
        const chunks = []; let n = 0;
        for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error('too_large'), { status: 413 }); chunks.push(c); }
        return Buffer.concat(chunks);
      };
      try {
        if (sub === 'ai_res' && req.method === 'POST') {
          let b; try { b = JSON.parse((await body(8 * 1024 * 1024)).toString()); } catch (e) { if (e.status) throw e; return json(400, { error: 'bad_json' }); }
          const w = aiWaits.get(String(b && b.req));
          if (!w || w.cid !== b.cid || w.room !== b.room) return json(410, { error: 'gone' });
          w.got(b.res && typeof b.res === 'object' ? b.res : { error: 'bad_response' });
          return json(200, { ok: true });
        }
        if (sub === 'duel') return duel ? await duel.handle(req, url, json, body, whoIs) : json(503, { error: 'no_duel' });
        const mk = /^mcp(?:\/([a-z0-9]{6,16}-[a-f0-9]{24}))?$/.exec(sub);
        if (mk) return AI ? await mcp(req, res, body, json, mk[1]) : json(503, { error: 'no_ai' });

        if (sub === 'ext' && req.method === 'POST') {
          let b; try { b = JSON.parse((await body(2 * 1024 * 1024)).toString()); } catch (e) { if (e.status) throw e; return json(400, { error: 'bad_json' }); }
          const room = roomOf(b && b.room), peer = room && room.peers.get(String(b.cid || ''));
          if (!peer) return json(403, { error: 'not_in_room' });
          if (peer.role === 'view') return json(403, { error: 'read_only' });
          room.aiExt = cleanExt(b.ext);
          try { writeAtomic(aiFile(room, 'ai-ext.json'), JSON.stringify(room.aiExt)); } catch {}
          return json(200, { ok: true });
        }

        if (sub === 'ai' && req.method === 'POST') {
          if (!AI) return json(503, { error: 'no_ai' });
          let b = {}; try { b = JSON.parse((await body(2048)).toString() || '{}'); } catch {}
          const room = roomOf(b.room);
          if (!room) return json(404, { error: 'no_room' });
          if (!rightOf(room, b.key, b.tok)) return json(403, { error: 'not_owner' });
          if (b.on === true && !room.aiKey) room.aiKey = randomBytes(12).toString('hex');
          if (b.on === false) room.aiKey = '';
          saveMeta(room);
          return json(200, { on: !!room.aiKey, roomKey: room.aiKey ? room.id + '-' + room.aiKey : '' });
        }

        // いま動いているプログラムの番号と、最後の入れ替えの結果(vps/twc-pull.sh が書く)
        if (sub === 'version' && req.method === 'GET') {
          const here = path.dirname(fileURLToPath(import.meta.url)), sum = (f) => { try { return createHash('sha256').update(fs.readFileSync(path.join(here, f))).digest('hex').slice(0, 12); } catch { return ''; } };
          let last = null; try { last = JSON.parse(fs.readFileSync(path.join(here, 'deploy-status.json'), 'utf8')); } catch {}
          return json(200, { collab: sum('collab.mjs'), ai: sum('collab-ai.mjs'), up: Math.round(process.uptime()), last, scan: scanRead(), nudge: nudge.state, duel: duelWhy });
        }
        if (sub === 'rooms' && req.method === 'GET') {
          const keys = {};
          for (const kv of String(url.searchParams.get('ok') || '').split(',').slice(0, 200)) { const m = /^([a-z0-9]{6,16}):([a-f0-9]{6,64})$/.exec(kv); if (m) keys[m[1]] = m[2]; }
          return json(200, { rooms: hub.list({ name: url.searchParams.get('user') || url.searchParams.get('name'), keys }), max: maxPeers, user: 1 });
        }

        if (sub === 'create' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(4096)).toString() || '{}'); } catch {}
          return json(200, hub.create(b.title, whoIs(b.tok)));
        }

        if (sub === 'room-info' && (req.method === 'GET' || req.method === 'POST')) {
          let b = null;
          if (req.method === 'POST') { try { b = JSON.parse((await body(8192)).toString() || '{}'); } catch { b = {}; } }
          const g = (k) => b ? b[k] : url.searchParams.get(k === 'key' ? 'ok' : k);
          const room = roomOf(g('room'));
          if (!room) return json(404, { error: 'no_room' });
          const tok = b ? b.tok : '', right = rightOf(room, g('key'), tok), owner = right === 'owner';
          // 鍵を持つ人が「自分が作った」と答えたときだけ（claim）、そのログインを、作った人として覚える。入っただけでは、変えない
          if (owner && b && b.claim === true && g('key') === room.ownerKey) { const me = whoIs(tok); if (me && me !== room.ownerUser) { room.ownerUser = me; room.admins = room.admins.filter(x => x !== me); saveMeta(room); } }
          const nm = clean(g('user') || g('name'), 20).toLowerCase(), role = isBot(room, g('key')) ? 'edit' : roleFor(room, nm, !!right);
          return json(200, { title: room.title, access: room.access, owner, admin: !!right, can_admin: !!secret, role, allowed: role !== 'none',
            ...(right ? { allow: room.allow, viewers: room.viewers, admins: room.admins, owner_user: room.ownerUser } : {}) });
        }
        if (sub === 'settings' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(8192)).toString() || '{}'); } catch {}
          const room = roomOf(b.room);
          if (!room) return json(404, { error: 'no_room' });
          const right = rightOf(room, b.key, b.tok);
          if (!right) return json(403, { error: 'not_owner' });
          if (typeof b.title === 'string') { const t = clean(b.title, 40); if (t) room.title = t; }
          if (b.access === 'open' || b.access === 'private' || b.access === 'view') room.access = b.access;
          if (Array.isArray(b.allow)) room.allow = names20(b.allow);
          if (Array.isArray(b.viewers)) room.viewers = names20(b.viewers);
          if (Array.isArray(b.admins) && right === 'owner') room.admins = names20(b.admins).filter(x => x !== room.ownerUser);   // 管理者を決められるのは、作った人だけ
          saveMeta(room);
          for (const p of [...room.peers.values()]) {   // いま入っている人の役割を、新しい決まりに合わせる
            if (p.bot) continue;
            const role = roleFor(room, p.user || p.name, !!p.owner);
            if (role === 'none') { send(p, 'kicked', { reason: 'private' }); try { p.res && p.res.end(); } catch {} dropPeer(room, p.cid); continue; }
            if (role !== p.role) { p.role = role; send(p, 'role', { role }); }
          }
          toAll(room, 'meta', { title: room.title, access: room.access });
          return json(200, { title: room.title, access: room.access, allow: room.allow, viewers: room.viewers, admins: room.admins });
        }

        if (sub === 'delete' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(2048)).toString() || '{}'); } catch {}
          const room = roomOf(b.room);
          if (!room) return json(404, { error: 'no_room' });
          if (rightOf(room, b.key, b.tok) !== 'owner') return json(403, { error: 'not_owner' });
          room.deleted = true; room.dirty = false;
          toAll(room, 'closed', { reason: 'deleted' });
          for (const p of room.peers.values()) { if (p.timer) clearTimeout(p.timer); if (p.wait) clearTimeout(p.wait); try { p.res && p.res.end(); } catch {} p.res = null; }
          if (room.saveTimer) { clearTimeout(room.saveTimer); room.saveTimer = null; }
          rooms.delete(room.id);
          try { fs.rmSync(rdir(room.id), { recursive: true, force: true }); } catch (e) { console.warn('[collab] 部屋のフォルダを消せません', e.message); }
          return json(200, { ok: true });
        }

        if (sub === 'stream' && req.method === 'GET') {
          const room = roomOf(url.searchParams.get('room'));
          const cid = url.searchParams.get('cid') || '';
          if (!room) return json(404, { error: 'no_room' });
          if (!CID_RE.test(cid)) return json(400, { error: 'bad_cid' });
          const name = clean(url.searchParams.get('name'), 20) || 'ゲスト';
          const isOwner = !!room.ownerKey && url.searchParams.get('ok') === room.ownerKey;
          const user = clean(url.searchParams.get('user'), 20) || name;   // 権限はログイン名（user）で決める。name は表示だけ
          const bot = isBot(room, url.searchParams.get('ok')), role = bot ? 'edit' : roleFor(room, user, isOwner);
          if (role === 'none') return json(403, { error: 'private' });
          const since = Number(url.searchParams.get('since'));
          const resumed = Number.isFinite(since) && since >= 0 && url.searchParams.has('since');
          let peer = room.peers.get(cid);
          if (!peer && !bot && live(room).filter(p => !p.bot).length >= maxPeers) return json(409, { error: 'full' });
          res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
          res.write('retry: 3000\n\n');
          const isNew = !peer;
          if (peer) { if (peer.res) { try { peer.res.end(); } catch {} } if (peer.timer) clearTimeout(peer.timer); peer.res = res; peer.name = name; peer.user = user; peer.gone = 0; peer.seen = now(); peer.owner = isOwner; peer.role = role; peer.bot = bot; }
          else { peer = { cid, name, user, res, joined: now(), seen: now(), gone: 0, needsSnap: false, owner: isOwner, role, bot }; room.peers.set(cid, peer); }
          room.emptyAt = now(); peer.stale = false; peer.pk = url.searchParams.get('pk') === '1';
          const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 20000);
          req.on('close', () => {
            clearInterval(ping);
            if (peer.res === res) { peer.res = null; peer.gone = now(); peer.timer = setTimeout(() => { if (!peer.res) dropPeer(room, cid); }, graceMs + 500); if (peer.timer.unref) peer.timer.unref(); }
          });
          const others = live(room).filter(p => p.cid !== cid);
          /* 再起動や長い切断で自分を忘れていても、続きの記録が残っていれば、そのまま再開させる */
          if (resumed) {
            // つなぎ直し: 取りこぼした分だけ送る（ログに残っていなければ、読み込み直してもらう）
            peer.needsSnap = false; if (peer.wait) { clearTimeout(peer.wait); peer.wait = null; }
            if ((since + 1 < room.logStart && since < room.seq) || since > room.seq) { peer.stale = true; send(peer, 'resync', since < (room.backSeq || 0) ? { r: 1 } : {}); }
            else {
              send(peer, 'hello', { pk: PK ? 1 : 0, role, access: room.access, seq: room.seq, peers: names(room), title: room.title, first: false, resumed: true, max: maxPeers, pres: presOf(room, cid), ai: room.aiNow ? { ...room.aiNow, ago: now() - room.aiNow.at } : null });
              for (const o of room.log) if (o.seq > since) send(peer, 'op', o);
              if (isNew) toAll(room, 'join', { cid, name, user }, cid);
            }
            return true;
          }
          const stored = !others.length && room.hasSnap && fs.existsSync(path.join(rdir(room.id), 'snap.sb3'));
          const needs = others.length > 0;
          // 最初の保存の前に全員が抜けた部屋: 記録(log)が最初から残っていれば、空の状態から全部やり直して復元する
          const replayAll = !needs && !stored && room.log.length > 0 && room.log[0].seq === 1;
          send(peer, 'hello', { pk: PK ? 1 : 0, role, access: room.access, seq: replayAll ? 0 : room.seq, peers: names(room), title: room.title, first: !needs && !stored, resumed: false, max: maxPeers, pres: presOf(room, cid), ai: room.aiNow ? { ...room.aiNow, ago: now() - room.aiNow.at } : null });
          if (stored && giveStored(room, peer)) return true;   // 保存されている作品から始める
          if (replayAll) for (const o of room.log) send(peer, 'op', o);
          if (!needs && !room.hasSnap) scheduleSave(room, 15000);   // 最初の人が始めたら、すぐ一度保存する
          toAll(room, 'join', { cid, name, user }, cid);
          if (needs) { peer.needsSnap = true; askDonor(room, peer); }
          return true;
        }

        if (sub === 'snapshot' && req.method === 'POST') {
          const room = roomOf(url.searchParams.get('room'));
          const cid = url.searchParams.get('cid') || '', reqId = url.searchParams.get('req') || '';
          if (!room || !CID_RE.test(cid) || !/^[a-f0-9]{16}$/.test(reqId)) return json(400, { error: 'bad_request' });
          const isSave = !!room.saveReq && room.saveReq.req === reqId;
          const joiner = [...room.peers.values()].find(p => p.req === reqId && p.needsSnap);
          const buf = await body(SNAP_MAX);
          if ((!joiner && !isSave) || !room.peers.has(cid)) return json(410, { error: 'gone' });
          const seq = Number(url.searchParams.get('seq')), own = Number(url.searchParams.get('own'));
          if (!Number.isFinite(seq) || !Number.isFinite(own) || !buf.length) return json(400, { error: 'bad_snapshot' });
          const packed = !!PK && PK.packed(buf);
          if (packed) { try { await pkCheck(buf); } catch (e) { console.warn('[collab] 詰めた作品を読めません:', e.message); return json(422, { error: 'bad_pack' }); } if (!room.peers.has(cid) || (isSave ? !room.saveReq || room.saveReq.req !== reqId : !joiner.needsSnap || joiner.req !== reqId)) return json(410, { error: 'gone' }); }
          if (isSave) { room.saveReq = null; return json(200, { ok: storeSnapshot(room, buf, seq, own, cid) }); }
          snaps.set(reqId, { buf, seq, own, donor: cid, room: room.id, at: now() });
          clearTimeout(joiner.wait);
          send(joiner, 'snap_ready', { req: reqId, seq, own, donor: cid, bytes: packed && !joiner.pk ? 0 : buf.length });
          return json(200, { ok: true });
        }

        if (sub === 'snapshot' && req.method === 'GET') {
          const s = snaps.get(url.searchParams.get('req') || '');
          if (!s) return json(404, { error: 'no_snapshot' });
          // 前の版の画面には、詰めた作品を普通のSB3に戻して渡す
          if (PK && url.searchParams.get('pk') !== '1' && PK.packed(s.buf)) { try { s.buf = Buffer.from(await PK.unpack(s.buf, PK_OPEN)); } catch (e) { console.warn('[collab] 普通のSB3に戻せません:', e.message); return json(409, { error: 'reload' }); } }
          res.writeHead(200, { ...cors, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': s.buf.length,
            'X-Seq': String(s.seq), 'X-Own': String(s.own), 'X-Donor': s.donor, 'Access-Control-Expose-Headers': 'X-Seq, X-Own, X-Donor' });
          res.end(s.buf);
          const p = [...(rooms.get(s.room)?.peers.values() || [])].find(x => x.req === url.searchParams.get('req'));
          if (p) { p.needsSnap = false; p.req = null; }
          setTimeout(() => snaps.delete(url.searchParams.get('req')), 30000).unref?.();
          return true;
        }

        if (sub === 'op' && req.method === 'POST') {
          let b; try { b = JSON.parse((await body(OP_BODY_MAX)).toString()); } catch { return json(400, { error: 'bad_json' }); }
          const room = roomOf(b && b.room);
          if (!room) return json(404, { error: 'no_room' });
          const cid = String(b.cid || '');
          const peer = room.peers.get(cid);
          if (!peer) return json(403, { error: 'not_in_room' });
          if (peer.role === 'view') return json(403, { error: 'read_only' });
          if (peer.stale) return json(403, { error: 'stale' });   // 古い中身の上の操作は、受け取らない
          const ops = Array.isArray(b.ops) ? b.ops.slice(0, 200) : [];
          const last = room.lastLn.get(cid) || 0;
          for (const o of ops) {
            const ln = Number(o && o.ln);
            if (!Number.isFinite(ln) || ln <= (room.lastLn.get(cid) || 0) || !o.e || typeof o.e !== 'object') continue;   // 再送の重複は捨てる
            room.lastLn.set(cid, ln);
            // 「中身をそろえる」操作は、作ってから届くまでに、ほかの人が同じスプライトを触っていたら無効にする(古い中身で上書きしない)
            if (o.e.type === 'vm' && o.e.k === 'fix' && o.e.t) {
              const k = JSON.stringify([!!o.e.t.s, o.e.t.n || '']);
              if (room.log.some(q => q.seq > o.e.base && q.cid !== cid && q.t && JSON.stringify([!!q.t.s, q.t.n || '']) === k)) o.e.drop = 1;
            }
            const rec = { seq: ++room.seq, cid, ln, t: o.t, e: o.e };
            room.log.push(rec);
            try { fs.appendFileSync(path.join(rdir(room.id), 'log.jsonl'), JSON.stringify(rec) + '\n'); } catch {}
            toAll(room, 'op', rec);
          }
          const dupVar = (id) => room.log.some(q => q.cid !== cid && q.e && q.e.type === 'var_create' && q.e.varId === id);   // ほかの人が作った変数が、画面の更新で送り返されたもの
          const real = {}, KIND = { create: '追加', delete: '削除', move: '移動', change: '値の変更', var_create: '変数の作成', var_delete: '変数の削除', var_rename: '変数の名前変更', comment_create: 'コメント', comment_change: 'コメント', comment_delete: 'コメント', comment_move: 'コメント' };
          for (const o of ops) if (o && o.e && !(room.aiAsset && o.e.type === 'vm') && !(o.e.type === 'var_create' && dupVar(o.e.varId)) && !(o.e.type === 'vm' && /^(chk|fix|var_val|props)$/.test(o.e.k))) { const k = o.t ? (o.t.s ? 'Stage' : clean(o.t.n, 80)) : 'スプライトや素材', r = real[k] || (real[k] = { n: 0, k: {} }), w = (Object.hasOwn(KIND, o.e.type) && KIND[o.e.type]) || '素材'; r.n++; r.k[w] = (r.k[w] || 0) + 1; if (typeof o.e.blockId === 'string' && o.e.type !== 'delete' && !(r.b || (r.b = [])).includes(o.e.blockId)) { r.b.push(o.e.blockId.slice(0, 60)); if (r.b.length > 12) r.b.shift(); } }
          for (const k in real) journal(room, { who: peer.user || peer.name, sprite: k, ...real[k] });
          if (Object.keys(real).length) room.updated = now();
          if (ops.length) { saveMeta(room); scheduleSave(room); }
          if (room.log.length > LOG_MAX) { const cut = room.log.length - LOG_MAX; room.log.splice(0, cut); room.logStart = room.log[0].seq; }
          peer.seen = now(); room.emptyAt = now();
          return json(200, { ok: true, seq: room.seq, dup: !ops.length || room.lastLn.get(cid) === last });
        }

        if (sub === 'asset' && req.method === 'POST') {
          const room = roomOf(url.searchParams.get('room'));
          const cid = url.searchParams.get('cid') || '', key = url.searchParams.get('key') || '';
          if (!room || !CID_RE.test(cid) || !KEY_RE.test(key)) return json(400, { error: 'bad_request' });
          if (!room.peers.has(cid)) { for await (const _ of req) { /* 読み捨て */ } return json(403, { error: 'not_in_room' }); }
          if (room.peers.get(cid).role === 'view') { for await (const _ of req) { /* 読み捨て */ } return json(403, { error: 'read_only' }); }
          if (room.assets.has(key)) { for await (const _ of req) { /* すでにある */ } return json(200, { ok: true, dup: true }); }
          const buf = await body(ASSET_MAX);
          if (room.assetBytes + buf.length > ROOM_ASSETS_MAX) return json(413, { error: 'room_full' });
          try { fs.mkdirSync(path.join(rdir(room.id), 'assets'), { recursive: true }); writeAtomic(path.join(rdir(room.id), 'assets', key), buf); } catch (e) { return json(500, { error: 'disk' }); }
          addAsset(room, key, buf.length);
          return json(200, { ok: true });
        }

        if (sub === 'asset' && req.method === 'GET') {
          const room = roomOf(url.searchParams.get('room')), key = url.searchParams.get('key') || '';
          let buf = null; if (room && KEY_RE.test(key) && room.assets.has(key)) { try { buf = fs.readFileSync(path.join(rdir(room.id), 'assets', key)); } catch {} }
          if (!buf) return json(404, { error: 'no_asset' });
          res.writeHead(200, { ...cors, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=3600', 'Content-Length': buf.length, ...fileHead(room, key, url.searchParams.get('n')) });
          res.end(buf);
          return true;
        }

        // 部屋で作った3Dモデル。形(GLB)は素材置き場、コードと結果は models/ に置く
        if (sub === 'models' && req.method === 'GET') { const room = roomOf(url.searchParams.get('room')); return room && room.peers.has(url.searchParams.get('cid') || '') ? json(200, { items: mds(room).map(x => ({ ...x })).reverse() }) : json(404, { error: 'no_room' }); }
        if (sub === 'model' && req.method === 'GET') { const room = roomOf(url.searchParams.get('room')), x = room && room.peers.has(url.searchParams.get('cid') || '') && mds(room).find(q => q.n === url.searchParams.get('name')); return x ? json(200, { ...x, ...mdText(room, x) }) : json(404, { error: 'no_model' }); }
        if (sub === 'model' && req.method === 'POST') {
          const room = roomOf(url.searchParams.get('room')), peer = room && room.peers.get(url.searchParams.get('cid') || ''); if (!peer || peer.role === 'view' || peer.stale) { for await (const _ of req) { /* 読み捨て */ } return json(403, { error: 'forbidden', why: '編集できる人だけが置けます' }); }
          const buf = await body(ASSET_MAX); let h, glb; try { const n = buf.readUInt32LE(0); if (n > 4e7) throw 0; h = JSON.parse(buf.toString('utf8', 4, 4 + n)); glb = buf.subarray(4 + n); } catch { return json(400, { error: 'bad_model' }); }
          try { return json(200, { key: mdPut(room, h, glb, peer) }); } catch (e) { return json(400, { error: 'bad_model', why: String(e.message).slice(0, 120) }); }
        }
        if (sub === 'model_del' && req.method === 'POST') {
          let b; try { b = JSON.parse((await body(4096)).toString()); } catch { return json(400, { error: 'bad_json' }); } const room = roomOf(b && b.room), peer = room && room.peers.get(String(b.cid || '')); if (!peer || peer.role === 'view') return json(403, { error: 'forbidden' });
          return json(200, { ok: mdDel(room, b.name) });
        }

        // AIが頼んだ素材を、ブラウザが直接読めないサイトから取ってくる。AIの操作の途中だけ使える
        if (sub === 'fetch' && req.method === 'POST') {
          let b; try { b = JSON.parse((await body(8192)).toString()); } catch { return json(400, { error: 'bad_json' }); }
          const room = roomOf(b && b.room), peer = room && room.peers.get(String(b.cid || ''));
          if (!peer || peer.role === 'view' || !room.aiAsset) return json(403, { error: 'AIの操作の途中ではありません' });
          let buf; try { buf = await safeGet(String(b.url || '')); } catch (e) { return json(400, { error: String(e.message).slice(0, 120) }); }
          if (room.assetBytes + buf.length > ROOM_ASSETS_MAX) return json(413, { error: '部屋の素材置き場がいっぱいです' });
          const key = 'aiget-' + randomBytes(10).toString('hex');
          fs.mkdirSync(path.join(rdir(room.id), 'assets'), { recursive: true }); writeAtomic(path.join(rdir(room.id), 'assets', key), buf); addAsset(room, key, buf.length);
          return json(200, { key });
        }

        // いますぐ保存（ボタン）。押した人の画面から最新を受け取って、サーバーに書き込む
        if (sub === 'save' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(2048)).toString() || '{}'); } catch {}
          const room = roomOf(b.room), cid = String(b.cid || '');
          const peer = room && room.peers.get(cid);
          if (!room) return json(404, { error: 'no_room' });
          if (!peer) return json(403, { error: 'not_in_room' });
          if (peer.role === 'view') return json(403, { error: 'read_only' });
          if (!room.dirty && room.hasSnap) return json(200, { ok: true, at: room.savedAt || now(), nochange: true });
          room.dirty = true;
          if (room.saveTimer) { clearTimeout(room.saveTimer); room.saveTimer = null; }
          room.saveReq = null;
          const at = await new Promise((resolve) => {
            (room.saveWaiters = room.saveWaiters || []).push(resolve);
            const t = setTimeout(() => resolve(0), 20000); if (t.unref) t.unref();
            requestSave(room, cid);
          });
          return at ? json(200, { ok: true, at }) : json(504, { error: 'timeout' });
        }

        if (sub === 'presence' && req.method === 'POST') {
          let b; try { b = JSON.parse((await body(2048)).toString()); } catch { return json(400, { error: 'bad_json' }); }
          const room = roomOf(b && b.room);
          if (!room) return json(404, { error: 'no_room' });
          const cid = String(b.cid || '');
          const peer = room.peers.get(cid);
          if (!peer) return json(403, { error: 'not_in_room' });
          peer.pres = cleanPres(b.p);
          room.emptyAt = now();
          toAll(room, 'pres', { cid, p: peer.pres }, cid);   // 履歴には残さない（opとは別）
          return json(200, { ok: true });
        }

        // 変更の一覧・AIの作業の一覧（part=log / ai）と、AIの編集1つ分の中身（no=番号）。部屋にいる人だけ
        if (sub === 'journal' && req.method === 'GET') {
          const room = roomOf(url.searchParams.get('room')); if (!room) return json(404, { error: 'no_room' });
          if (!room.peers.has(url.searchParams.get('cid') || '')) return json(403, { error: 'not_in_room' });
          const no = Number(url.searchParams.get('no')) || 0;
          if (no) { const u = (room.aiUndo || readJson(aiFile(room, 'ai-undo.json'), [])).find(x => x.n === no); return json(200, u ? { sprite: u.t, xs: AI.undoDiff(u) } : { gone: 1 }); }
          if (url.searchParams.get('part') === 'ai') return json(200, { items: aiActs(room).slice(-150).reverse(), now: now() });
          return json(200, { items: (room.aiLog || (room.aiLog = readJson(aiFile(room, 'ai-log.json'), []))).slice(-150).reverse(), now: now() });
        }
        // 部屋のメモ。AIは overview の始めに読む
        if (sub === 'memo') {
          let b = {}; if (req.method === 'POST') { try { b = JSON.parse((await body(32768)).toString()); } catch { return json(400, { error: 'bad_json' }); } }
          const g = (k) => String((req.method === 'POST' ? b[k] : url.searchParams.get(k)) || ''), room = roomOf(g('room')); if (!room) return json(404, { error: 'no_room' });
          const peer = room.peers.get(g('cid')); if (!peer) return json(403, { error: 'not_in_room' });
          const cur = room.memo || { text: '', rev: 0, by: '', at: 0 };
          if (req.method === 'GET') return json(200, cur);
          if (peer.role === 'view') return json(403, { error: 'read_only' });
          if (Number(b.rev) !== cur.rev) return json(409, cur);   // ほかの人が先に書き換えた
          room.memo = { text: String(b.text || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, 4000), rev: cur.rev + 1, by: peer.user || peer.name, at: now() };
          saveMeta(room); toAll(room, 'memo', { rev: room.memo.rev, by: room.memo.by }, peer.cid);
          return json(200, room.memo);
        }
        // 部屋のToDo。GET で一覧、POST で1つずつ変える（add / set / del / clear）。どちらも、いまの一覧を返す
        if (sub === 'todo') {
          let b = {}; if (req.method === 'POST') { try { b = JSON.parse((await body(8192)).toString()) || {}; } catch { return json(400, { error: 'bad_json' }); } }
          const g = (k) => String((req.method === 'POST' ? b[k] : url.searchParams.get(k)) || ''), room = roomOf(g('room')); if (!room) return json(404, { error: 'no_room' });
          const peer = room.peers.get(g('cid')); if (!peer) return json(403, { error: 'not_in_room' });
          if (req.method === 'GET') return json(200, { items: todos(room).items });
          if (peer.role === 'view') return json(403, { error: 'read_only' });
          try { todoDo(room, b, peer.user || peer.name, false); } catch (e) { return json(400, { error: e.message }); }
          return json(200, { items: todos(room).items });
        }
        if (sub === 'ping' && req.method === 'POST') {
          let b; try { b = JSON.parse((await body(512)).toString()); } catch { return json(400, { error: 'bad_json' }); }
          const room = roomOf(b && b.room);
          const peer = room && room.peers.get(String(b.cid || ''));
          if (!peer) return json(403, { error: 'not_in_room' });
          peer.seen = now(); peer.pinged = true;
          return json(200, { ok: true });
        }

        if (sub === 'leave' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(2048)).toString() || '{}'); } catch {}
          const room = roomOf(b.room);
          if (room && CID_RE.test(String(b.cid || ''))) dropPeer(room, String(b.cid));
          return json(200, { ok: true });
        }
        return json(404, { error: 'not_found' });
      } catch (e) {
        const status = e && e.status || 500;
        try { if (!res.headersSent) json(status, { error: status === 413 ? 'too_large' : (e && e.message) || 'internal' }); else res.end(); } catch {}
        return true;
      }
    },
  };

  // ---- AI（MCPコネクタ）。部屋の作った人が「AIの編集を許可」した部屋だけ、合言葉（部屋ID-鍵）で読み書きできる ----
  function aiRoom(k) {
    const m = /^([a-z0-9]{6,16})-([a-f0-9]{24})$/.exec(String(k || '').trim());
    const r = m && rooms.get(m[1]);
    if (!r || !r.aiKey || r.aiKey !== m[2]) throw new Error('合言葉が違うか、この部屋ではAIの編集が許可されていません。');
    return r;
  }
  // 一時的な素材（保存したSB3・取ってきたファイル・取り消し用）は、新しい物だけ残す
  function addAsset(room, key, size) {
    room.assets.set(key, size); room.assetBytes += size;
    for (const [pre, max] of [['export-', 3], ['aiget-', 5], ['aiundo-', 60]]) if (key.startsWith(pre)) { const l = [...room.assets.keys()].filter(k => k.startsWith(pre)); for (const k of l.slice(0, Math.max(0, l.length - max))) { try { fs.unlinkSync(path.join(rdir(room.id), 'assets', k)); } catch {} room.assetBytes -= room.assets.get(k); room.assets.delete(k); } }
  }
  const mds = (room) => room.mds || (room.mds = readJson(aiFile(room, 'models/index.json'), []).filter(x => x && x.n && room.assets.has(x.key)));
  const mdFile = (room, x) => aiFile(room, 'models/' + x.key.replace(/\.glb$/, '') + '.json'), mdText = (room, x) => { const d = readJson(mdFile(room, x), {}); return { code: d.code || '', rep: d.rep || null }; };
  const mdSave = (room) => { fs.mkdirSync(path.join(rdir(room.id), 'models'), { recursive: true }); writeAtomic(aiFile(room, 'models/index.json'), JSON.stringify(mds(room))); };
  const mdGone = (room, x) => { try { fs.unlinkSync(mdFile(room, x)); } catch {} try { fs.unlinkSync(path.join(rdir(room.id), 'assets', x.key)); } catch {} room.assetBytes -= room.assets.get(x.key) || 0; room.assets.delete(x.key); };
  function mdPut(room, h, glb, peer) {
    const n = clean(h && h.name, 60), info = AI ? AI.glbInfo(glb) : {}; if (!n || n !== h.name) throw new Error('名前が使えません'); const code = String(h.code || ''), rep = h.rep && typeof h.rep === 'object' ? h.rep : null; if (code.length > 8e6 || JSON.stringify(rep).length > 3e7) throw new Error('コードが長すぎます');
    const l = mds(room), old = l.find(x => x.n === n); if (room.assetBytes + glb.length > ROOM_ASSETS_MAX) throw new Error('部屋の素材置き場がいっぱいです');
    const key = 'model-' + randomBytes(10).toString('hex') + '.glb', x = { n, at: now(), by: peer.bot ? 'AI' : peer.name, key, bytes: glb.length, ...info, ...(rep && Array.isArray(rep.size) ? { size: rep.size.slice(0, 3).map(Number) } : {}) };
    fs.mkdirSync(path.join(rdir(room.id), 'assets'), { recursive: true }); fs.mkdirSync(path.join(rdir(room.id), 'models'), { recursive: true }); writeAtomic(path.join(rdir(room.id), 'assets', key), glb); addAsset(room, key, glb.length); writeAtomic(mdFile(room, x), JSON.stringify({ code, rep }));
    if (old) l.splice(l.indexOf(old), 1); l.push(x); mdSave(room); if (old) mdGone(room, old); return key;
  }
  function mdDel(room, name) { const l = mds(room), x = l.find(q => q.n === name); if (!x) return false; l.splice(l.indexOf(x), 1); mdSave(room); mdGone(room, x); return true; }
  // ダウンロードした時の、ファイルの名前
  function fileHead(room, key, want) {
    const m = /^(?:export|model)-.*\.(sb3|zip|glb)$/.exec(key); if (!m) return {}; const x = m[1] === 'glb' && mds(room).find(q => q.key === key), n = String(m[1] === 'sb3' ? room.title : x ? x.n : clean(want, 60) || 'model').replace(/[\\/:*?"<>|]/g, '_');
    return { 'Content-Disposition': `attachment; filename="${m[1] === 'sb3' ? 'project' : 'model'}.${m[1]}"; filename*=UTF-8''${encodeURIComponent(n).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}.${m[1]}` };
  }
  // 外のファイルを取る。https だけ。自分のパソコンや、家・Tailscale の中のアドレスには、つながない（名前を調べた結果の番号を確かめ、その番号にだけつなぐ）
  const priv = new net.BlockList();
  for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) priv.addSubnet(a, n, 'ipv4');
  const okIp = (ip) => net.isIPv4(ip) ? !priv.check(ip, 'ipv4') : /^[23][0-9a-f]{3}:/i.test(ip) && !/^(2001:(0*:|db8:|0?0?[012][0-9a-f]:)|2002:)/i.test(ip);
  const lookup = (host, opt, cb) => dns.lookup(host, { all: true }, (e, l) => { if (e) return cb(e); const g = l.filter(x => okIp(x.address)); if (!g.length || g.length !== l.length) return cb(new Error('そのアドレスにはつなげません')); return opt && opt.all ? cb(null, g) : cb(null, g[0].address, g[0].family); });
  function safeGet(u, hop = 0) {
    return new Promise((ok, no) => {
      let l; try { l = new URL(u); } catch { return no(new Error('URLが正しくありません')); }
      if (l.protocol !== 'https:' || (l.port && l.port !== '443') || l.username || net.isIP(l.hostname.replace(/^\[|\]$/g, ''))) return no(new Error('このURLは使えません'));
      const q = https.get(l, { lookup, agent: false, timeout: 15000, headers: { 'User-Agent': 'BoostFrog', Accept: '*/*' } }, (r) => {
        if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) { r.destroy(); return hop >= 4 ? no(new Error('転送が多すぎます')) : safeGet(new URL(r.headers.location, l).href, hop + 1).then(ok, no); }
        if (r.statusCode !== 200) { r.destroy(); return no(new Error('HTTP ' + r.statusCode)); }
        const c = []; let n = 0; r.on('data', d => { n += d.length; if (n > ASSET_MAX) { r.destroy(); no(new Error('160MBより大きいファイルは入れられません')); } else c.push(d); }); r.on('end', () => ok(Buffer.concat(c))); r.on('error', no);
      });
      const T = setTimeout(() => q.destroy(new Error('時間内に読み込めませんでした')), 40000); q.on('close', () => clearTimeout(T)); q.on('timeout', () => q.destroy(new Error('時間内に読み込めませんでした'))); q.on('error', no);
    });
  }
  // だれもいない部屋を、このパソコンの Chrome で、画面を出さずに開く。使い終わって4分たつか、人が入ると閉じる。同時に1部屋だけ。.env の COLLAB_BOT=0 で止められる
  const chrome = env.COLLAB_BOT === '0' ? '' : [env.COLLAB_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => f && fs.existsSync(f)) || '';
  const page = env.COLLAB_PAGE || 'https://0823ils.github.io/boostfrog/';
  let botNow = null;
  const people = (room) => live(room).filter(p => !p.bot && p.role !== 'view' && !p.needsSnap);
  async function botOpen(room) {
    if (!chrome || people(room).length) return false;
    if (room.bot) { room.bot.used = now(); return room.bot.up; }
    if (botNow) {   // ほかの部屋が使っている間は待ち、手が空いたら交代する
      for (let i = 0; i < 60 && botNow && botNow.busy; i++) await new Promise(f => setTimeout(f, 500));
      if (botNow && botNow.busy) throw new Error('いま、ほかの部屋のAIが自動の画面を使っています。少し待って、もう一度ためしてください');
      if (botNow) await botNow.stop();
      if (room.bot) return room.bot.up; if (people(room).length) return false;
    }
    try { return await botStart(room); } catch (e) { if (!e.again) throw e; console.warn('[collab] 自動の画面: 1回目は失敗。やり直します:', e.message); return botStart(room); }
  }
  function botStart(room) {
    room.botKey = randomBytes(16).toString('hex');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'twc-bot-')), u = new URL(page); for (const [k, v] of [['lang', 'ja'], ['collab', room.id], ['ok', room.botKey], ['name', 'AIの画面'], ['user', 'ai-gamen'], ...(env.COLLAB_API ? [['api', env.COLLAB_API]] : [])]) u.searchParams.set(k, v);
    const ch = spawn(chrome, ['--headless=new', '--user-data-dir=' + tmp, '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1280,800', '--enable-logging=stderr',
      // このサーバーは、同じパソコンの Chrome からは「家のネットワークの中」に見える。Chrome は中へつなぐ前に許可を聞くが、画面がないので押せず、部屋に入れない
      '--disable-features=LocalNetworkAccessChecks',
      // その代わり、作品の中の拡張機能が、家の中のほかの機器を住所で直接さわれないようにする
      '--host-resolver-rules=' + ['localhost', '*.localhost', '*.local', '127.*', '10.*', '192.168.*', '169.254.*', ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*`), '[::1]'].filter(x => !env.COLLAB_API || !env.COLLAB_API.includes('localhost') || x !== 'localhost').map(x => `MAP ${x} ~NOTFOUND`).join(','), ...String(env.COLLAB_CHROME_ARGS || '').split(' ').filter(Boolean), u.href], { stdio: ['ignore', 'ignore', 'pipe'] });
    const b = room.bot = botNow = { room, used: now(), busy: 0, why: '' };
    ch.stderr.on('data', (d) => { for (const l of String(d).split('\n')) { const m = /CONSOLE[^"]*"(.*?)", source:/.exec(l); if (m && /blocked|denied|Failed|Error/i.test(m[1]) && !/GL Driver/.test(m[1])) b.why = m[1].replace(/ok=[a-f0-9]+/g, 'ok=…').slice(0, 300); } }); ch.stderr.on('error', () => {});
    ch.on('error', (e) => { b.why = 'Chromeを起動できません: ' + e.message; });
    const over = () => { if (b.over) return; b.over = true; clearInterval(b.t); process.removeListener('exit', b.kill); if (room.bot === b) { room.bot = null; room.botKey = ''; } if (botNow === b) botNow = null; for (const p of [...room.peers.values()]) if (p.bot) { try { p.res && p.res.end(); } catch {} dropPeer(room, p.cid); } setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }, 1500).unref(); };
    b.kill = () => { try { ch.kill('SIGKILL'); } catch {} }; process.on('exit', b.kill); ch.on('exit', over); ch.on('error', over);
    b.stop = async () => { if (b.over) return; if (!b.stopping) { b.stopping = true; if (room.dirty && !people(room).length) { if (room.saveTimer) { clearTimeout(room.saveTimer); room.saveTimer = null; } requestSave(room); for (let i = 0; i < 40 && room.dirty; i++) await new Promise(f => setTimeout(f, 500)); } try { ch.kill('SIGTERM'); } catch {} setTimeout(b.kill, 3000).unref(); over(); } };
    b.t = setInterval(() => { const idle = now() - b.used; if (!b.busy && (idle > (Number(env.COLLAB_BOT_IDLE) || 240000) || idle > 15000 && people(room).length)) b.stop(); }, 5000); b.t.unref();
    b.up = (async () => {
      const t0 = now(); let came = 0;
      while (!b.over) {
        const p = live(room).find(x => x.bot); if (p && !came) came = now(); if (p && !p.needsSnap) return true;
        if (!came && now() - t0 > 20000 || came && now() - came > 40000) break;   // 20秒たっても部屋に来ない / 来たのに作品を受け取れない
        await new Promise(f => setTimeout(f, 250));
      }
      const early = b.over; if (!early) await b.stop();
      const why = b.why || (early ? 'Chromeがすぐに閉じました' : came ? '部屋には入れましたが、作品を受け取れませんでした' : '画面は開きましたが、部屋に入れませんでした');
      console.warn('[collab] 自動の画面を開けません:', why);
      throw Object.assign(new Error('自動の画面を開けませんでした（理由: ' + why + '）。だれかが部屋を開いてから、もう一度ためしてください'), { again: !came });
    })();
    b.up.catch(() => {});
    return b.up;
  }
  // いまの作品を読む。部屋に人がいれば、最新の状態を受け取ってから読む
  const aiFile = (room, f) => path.join(rdir(room.id), f);
  const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  async function aiLoad(room) {
    const unsaved = () => room.log.some(o => o.seq > room.snapSeq && !(o.e && o.e.type === 'vm' && o.e.k === 'chk'));
    const editors = () => live(room).some(p => p.role !== 'view' && !p.needsSnap);
    for (let i = 0; i < 4 && unsaved() && editors(); i++) {
      room.dirty = true;
      if (room.saveTimer) { clearTimeout(room.saveTimer); room.saveTimer = null; }
      room.saveReq = null;
      await new Promise((resolve) => { let t = null; const f = () => { clearTimeout(t); resolve(); }; (room.saveWaiters = room.saveWaiters || []).push(f); t = setTimeout(resolve, 20000); if (t.unref) t.unref(); requestSave(room); });
    }
    if (chrome && !editors() && room.log.some(o => o.seq > room.snapSeq && o.cid !== 'ai-claude' && !(o.e && o.e.type === 'vm' && o.e.k === 'chk'))) { try { if (await botOpen(room)) { room.dirty = true; room.bot.used = now(); for (let i = 0; i < 40 && unsaved(); i++) { if (i % 8 === 0) { room.saveReq = null; requestSave(room); } await new Promise(f => setTimeout(f, 500)); } } } catch (e) { console.warn('[collab] 自動の画面:', e.message); } }
    if (!room.hasSnap) throw new Error('この部屋の作品は、まだ保存されていません。部屋をブラウザで開いてから、もう一度ためしてください。');
    const rest = room.log.filter(o => o.seq > room.snapSeq && !(o.e && o.e.type === 'vm' && o.e.k === 'chk'));
    // だれもいない間にAIが書いた分は、保存済みの作品に、ここで重ねて読む（部屋を開いた人には、同じ操作が順番に届く）
    const mine = !editors() && rest.length && rest.every(o => o.cid === 'ai-claude');
    const note = !rest.length || mine ? '' : editors() ? 'ほかの人の編集が続いていて、最新の状態を受け取れませんでした。少し待って、もう一度ためしてください。' : 'まだ保存されていない人の変更がありますが、部屋に編集できる人がいません。だれかが部屋を開くと、最新の状態になり、書き込めます。';
    if (!room.aiCache || room.aiCache.seq !== room.snapSeq || room.aiCache.at !== room.savedAt) { const b = fs.readFileSync(aiFile(room, 'snap.sb3')), q = { seq: room.snapSeq, at: room.savedAt, text: AI.zipEntry(b, 'project.json').toString() }; if (PK && PK.packed(b)) q.lists = await pkLists(b); room.aiCache = q; }
    const json = JSON.parse(room.aiCache.text); if (room.aiCache.lists) pkFill(json, room.aiCache.lists);
    if (mine) for (const o of rest) AI.applyEvent(json, o.t, o.e);
    return { json: AI.fixNames(json), note, offline: !editors() };
  }
  /* ---- バックアップ。部屋のフォルダの backups/ に、作品を丸ごと（絵・音も）残す ----
     自動: AIが書き換える前に、20分に1回まで。新しい15個。手で作った分: 30個まで。合計300MBまで（古い自動の分から消す） */
  const BK_AUTO = 15, BK_HAND = 30, BK_BYTES = (Number(env.COLLAB_BACKUP_MB) || 300) * 1024 * 1024, BK_EVERY = env.COLLAB_BACKUP_MIN != null ? Number(env.COLLAB_BACKUP_MIN) * 60000 : 20 * 60000;
  const bkFile = (room, n) => path.join(rdir(room.id), 'backups', n + '.sb3');
  const bks = (room) => room.bk || (room.bk = readJson(aiFile(room, 'backups/index.json'), []).filter(x => x && Number.isInteger(x.n) && fs.existsSync(bkFile(room, x.n))));
  const bkSave = (room) => writeAtomic(aiFile(room, 'backups/index.json'), JSON.stringify(bks(room)));
  function bkDrop(room, x) { const l = bks(room); l.splice(l.indexOf(x), 1); bkSave(room); try { fs.unlinkSync(bkFile(room, x.n)); } catch {} }
  function bkMake(room, name, auto, keep) {   // keep: 戻す元なので、消さない   // 今の snap.sb3 を写す
    const l = bks(room), buf = fs.readFileSync(aiFile(room, 'snap.sb3')), sum = createHash('sha256').update(buf).digest('hex'), same = l.find(x => x.sum === sum); if (same && auto) return same;
    if (!auto && l.filter(x => !x.auto).length >= BK_HAND) throw new Error(`バックアップは${BK_HAND}個までです。いらないものを delete_backup で消してください`);
    const autos = () => l.filter(x => x.auto && x !== keep), size = () => l.reduce((s, x) => s + x.bytes, buf.length); while (autos().length && (auto && autos().length >= BK_AUTO || size() > BK_BYTES)) bkDrop(room, autos()[0]);
    if (size() > BK_BYTES) { if (auto) return null; throw new Error('バックアップの合計が大きすぎます。いらないものを delete_backup で消してください'); }
    const x = { n: Math.max(0, room.bkMax || 0, ...l.map(q => q.n)) + 1, at: now(), name: clean(name, 60), bytes: buf.length, sum, ...(auto ? { auto: 1 } : {}) }; room.bkMax = x.n;
    fs.mkdirSync(path.join(rdir(room.id), 'backups'), { recursive: true }); writeAtomic(bkFile(room, x.n), buf); l.push(x); bkSave(room); return x;
  }
  const bkGet = (room, n) => { const x = bks(room).find(q => q.n === Number(n)); if (!x) throw new Error(`バックアップ ${n} はありません。action: "backups" で一覧を見てください`); return x; };
  // 保存されている作品(snap.sb3)を、今の状態と同じにする
  async function aiExact(room) {
    const r = await aiLoad(room); if (r.note) throw new Error(r.note);
    const left = () => room.log.some(o => o.seq > room.snapSeq && !(o.e && o.e.type === 'vm' && o.e.k === 'chk')); if (!left()) return;
    if (await botOpen(room)) { room.dirty = true; for (let i = 0; i < 40 && left(); i++) { room.bot && (room.bot.used = now()); if (i % 8 === 0) { room.saveReq = null; requestSave(room); } await new Promise(f => setTimeout(f, 500)); } }
    if (left()) throw new Error('いまの作品を保存できませんでした。だれかが部屋を開いてから、もう一度ためしてください');
  }
  async function bkAuto(room) {
    if (!room.hasSnap || room.deleted) return; const l = bks(room), last = l[l.length - 1]; if (last && now() - last.at < BK_EVERY) return;
    try { await aiLoad(room); bkMake(room, 'AIが書き換える前', true); } catch (e) { console.warn('[collab] 自動のバックアップを作れません:', e.message); }
  }
  // 丸ごと戻す。その前に、今の状態もバックアップする。部屋にいる人には、読み込み直してもらう
  async function bkRestore(room, n) {
    const x = bkGet(room, n), buf = fs.readFileSync(bkFile(room, x.n)); AI.zipEntry(buf, 'project.json');
    await aiExact(room); const pre = bkMake(room, `[${x.n}] に戻す前`, true, x); if (!pre) throw new Error('今の状態をバックアップできない（合計が大きすぎる）ので、戻すのをやめました。いらないものを delete_backup で消してください');
    if (room.bot) await room.bot.stop(); await aiExactQuiet(room);
    if (room.saveTimer) { clearTimeout(room.saveTimer); room.saveTimer = null; } room.saveReq = null;
    for (const [k, s] of snaps) if (s.room === room.id) snaps.delete(k);
    writeAtomic(aiFile(room, 'snap.sb3'), buf); room.seq += 2; room.snapSeq = room.backSeq = room.seq; room.snapDonor = ''; room.snapOwn = 0; room.log = []; room.logStart = room.seq + 1; room.dirty = false; room.savedAt = room.updated = now(); room.aiCache = null;
    writeAtomic(aiFile(room, 'log.jsonl'), ''); saveMeta(room);
    room.aiUndo.splice(0, room.aiUndo.length, ...room.aiUndo.filter(u => u.at && u.at <= x.at)); room.aiAU = (room.aiAU || readJson(aiFile(room, 'ai-asset-undo.json'), [])).filter(u => u.at <= x.at);
    try { writeAtomic(aiFile(room, 'ai-undo.json'), JSON.stringify(room.aiUndo)); writeAtomic(aiFile(room, 'ai-asset-undo.json'), JSON.stringify(room.aiAU)); } catch {}
    const ps = [...room.peers.values()]; for (const p of ps) { send(p, 'resync', { r: 1 }); p.stale = true; if (p.wait) clearTimeout(p.wait); } for (const p of ps) { try { p.res && p.res.end(); } catch {} dropPeer(room, p.cid); }
    return { x, pre, people: ps.filter(p => !p.bot).length };
  }
  // バックアップを取ったあと、自動の画面を閉じる間に届いた操作があれば、やめる
  async function aiExactQuiet(room) { if (room.log.some(o => o.seq > room.snapSeq && !(o.e && o.e.type === 'vm' && o.e.k === 'chk'))) throw new Error('戻す直前に、だれかが作品を変えました。何も戻していません。もう一度ためしてください'); }

  // 部屋を開いている人のブラウザに頼む（動かす・いまの値を読む・素材の追加など）
  const aiWaits = new Map();
  async function aiAsk(room, kind, p, ms) {
    const peers = () => live(room).filter(x => x.role !== 'view' && !x.needsSnap).sort((a, b) => a.joined - b.joined);
    const auto = !people(room).length && await botOpen(room); if (auto && room.bot) { room.bot.busy++; room.bot.used = now(); }
    try { return await aiAsk1(room, kind, p, ms, peers, auto); } finally { if (auto && room.bot) { room.bot.busy = Math.max(0, room.bot.busy - 1); room.bot.used = now(); } }
  }
  async function aiAsk1(room, kind, p, ms, peers, auto) {
    if (!peers().length) throw new Error('この操作には、部屋を編集できる人のブラウザが必要です。だれかが部屋を開いてから、もう一度ためしてください。');
    let old = false;
    for (const force of auto ? Array(60).fill(true) : [false, true]) for (const peer of peers()) {
      const req = randomBytes(8).toString('hex');
      const r = await new Promise((resolve) => {
        const w = { cid: peer.cid, room: room.id, t: setTimeout(() => resolve({ old: 1 }), 7000), got(x) { clearTimeout(w.t); if (x.ack) { w.t = setTimeout(() => resolve({ error: '時間内に返事がありませんでした。画面が固まっているか、通信が切れた可能性があります。' }), ms); return; } resolve(x); } };
        aiWaits.set(req, w);
        if (!send(peer, 'ai_req', { req, kind, seq: room.seq, force, p })) { clearTimeout(w.t); resolve({ skip: 1 }); }
      });
      aiWaits.delete(req);
      if (r.old) { old = true; continue; }
      if (r.skip) { if (auto) await new Promise(f => setTimeout(f, 700)); continue; }   // 自動の画面は、作品の準備が終わるまで待つ
      if (r.error) throw new Error(r.error);
      return r;
    }
    throw new Error(old ? '部屋を開いている人のページが、返事をしません。ページを再読み込みしてもらってください。' : 'いま頼める人がいません（部屋を開いている人の準備ができていません）。少し待って、もう一度ためしてください。');
  }
  // ToDo。部屋ごとに todo.json へ保存する。st: 0=まだ 1=作業中 2=完了
  const TODO_MAX = 200;
  const todos = (room) => { if (!room.todo) { const d = readJson(aiFile(room, 'todo.json'), null); room.todo = d && Array.isArray(d.items) ? d : { n: 0, items: [] }; } return room.todo; };
  function todoDo(room, b, by, ai) {
    const d = todos(room), text = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300);
    const it = b.act === 'set' || b.act === 'del' ? d.items.find(x => x.id === Number(b.id)) : null; let out = null;
    if ((b.act === 'set' || b.act === 'del') && !it) throw new Error(`ToDo ${Number(b.id) || ''} はありません`);
    if (b.act === 'add') {
      const t = text(b.t); if (!t) throw new Error('内容がありません'); if (d.items.length >= TODO_MAX) throw new Error(`ToDoは${TODO_MAX}個までです。完了したものを消してください`);
      out = { id: ++d.n, t, st: 0, who: text(b.who).slice(0, 40), by, at: now(), ...(ai ? { ai: 1 } : {}) }; d.items.push(out);
    } else if (b.act === 'set') {
      out = it; if (b.t != null && text(b.t)) it.t = text(b.t); if (b.who != null) it.who = text(b.who).slice(0, 40);
      if (b.st != null) { it.st = [0, 1, 2].includes(Number(b.st)) ? Number(b.st) : it.st; it.sby = by; it.sat = now(); if (ai) it.sai = 1; else delete it.sai; }
    } else if (b.act === 'del') d.items.splice(d.items.indexOf(it), 1);
    else if (b.act === 'clear') d.items = d.items.filter(x => x.st !== 2);
    else throw new Error('その操作はありません');
    try { writeAtomic(aiFile(room, 'todo.json'), JSON.stringify(d)); } catch (e) { console.warn('[collab] ToDoを保存できません', e.message); }
    toAll(room, 'todo', { left: d.items.filter(x => x.st !== 2).length });
    return out;
  }
  // AIがしたことの一覧。続けて同じことをしたら1つにまとめる
  const aiActs = (room) => room.aiActs || (room.aiActs = readJson(aiFile(room, 'ai-acts.json'), []));
  function actDone(room, x) {
    const l = aiActs(room), q = l[l.length - 1];
    if (q && x.kind === 'read' && q.kind === 'read' && q.what === x.what && q.sprite === x.sprite && x.ok) { q.n = (q.n || 1) + 1; q.at = x.at; } else l.push(x);
    if (l.length > 200) l.splice(0, l.length - 200);
    if (!room.actT) { room.actT = setTimeout(() => { room.actT = null; if (!room.deleted) try { writeAtomic(aiFile(room, 'ai-acts.json'), JSON.stringify(room.aiActs)); } catch {} }, 5000); if (room.actT.unref) room.actT.unref(); }
  }
  // 速さの記録。同じ動かし方・同じ機械の、前の結果と比べる
  const speeds = (room) => room.aiSpeed || (room.aiSpeed = readJson(aiFile(room, 'ai-speed.json'), []));
  function speedAdd(room, s, how) {
    if (!s || !Number.isFinite(s.fps)) return null; const n = (v) => Math.max(0, Math.min(1e5, Number(v) || 0));
    const l = speeds(room), key = JSON.stringify(how).slice(0, 2000), no = Math.max(0, ...(room.aiUndo || []).map(x => x.n || 0)), x = { at: now(), key, fps: n(s.fps), p95: n(s.p95), calc: n(s.calc), cap: n(s.cap), ...(Number.isFinite(s.draw) ? { draw: n(s.draw) } : {}), ...(Number.isFinite(s.pen) ? { pen: n(s.pen) } : {}), dev: clean(s.dev, 20), who: clean(s.who, 20), no, seq: room.seq };
    const same = l.filter(q => q.key === key), q = same.filter(y => y.dev === x.dev).pop(); l.push(x); if (l.length > 100) l.splice(0, l.length - 100);
    try { writeAtomic(aiFile(room, 'ai-speed.json'), JSON.stringify(l)); } catch {}
    const f = (v) => String(Math.round(v * 10) / 10), i = (v) => String(Math.round(v)), full = (y) => y.cap && y.fps > y.cap * 0.95;
    const pic = (y) => y.pen > 0 ? Math.min(y.pen, y.draw ?? y.pen) : y.draw, slow = pic(x) != null && pic(x) < x.fps * 0.85;
    let t = `速さ: 処理 ${f(x.fps)}回/秒（重いコマ ${f(x.p95)}ms、1コマの計算 ${f(x.calc)}ms${full(x) ? `。上限の${x.cap}回まで出ています` : ''}）`, short = '';
    if (pic(x) != null) t += `\n絵の描き直し: ${f(pic(x))}回/秒${slow ? `。1枚の絵に約${f(x.fps / Math.max(0.1, pic(x)))}コマかかっています。作品の中のFPSと比べる時や、なめらかさを見る時は、こちらの数` : ''}${x.pen > 0 && x.draw > x.pen * 1.3 ? `（ペンを全部消した回数。描いている途中も入れると、画面は${f(x.draw)}回/秒変わっています）` : ''}`;
    if (q) {
      const m = Math.max(1, Math.round((x.at - q.at) / 60000)), when = `${m >= 60 ? Math.round(m / 60) + '時間' : m + '分'}前${q.seq === x.seq ? '、そのあと変更なし' : q.no !== x.no ? `、編集${q.no ? '[' + q.no + ']' : 'の番号なし'}の時点` : ''}`, r = x.fps / Math.max(0.1, q.fps), c = x.calc / Math.max(0.1, q.calc);
      const w = r > 1.07 ? `${f(r)}倍に速くなりました` : r < 0.93 ? `遅くなりました（${i(r * 100)}%）` : full(x) && full(q) && (c < 0.85 || c > 1.18) && Math.abs(x.calc - q.calc) > 0.5 ? `fpsは同じ。1コマの計算は ${f(q.calc)}ms→${f(x.calc)}ms で${c < 1 ? '軽くなりました' : '重くなりました'}` : 'ほぼ同じです';
      if (slow && pic(q) != null) t += `\n前回の絵の描き直しは ${f(pic(q))}回/秒`;
      t += `\n前回（${when}）は ${f(q.fps)}fps、計算 ${f(q.calc)}ms → ${w}`; short = q.seq === x.seq ? `${i(x.fps)}fps` : `${i(q.fps)}→${i(x.fps)}fps`;
    } else { short = `${i(x.fps)}fps`; if (same.length) t += '\n前に測ったときとは別の機械なので、比べていません'; }
    return { text: t, short };
  }
  const speedText = (room) => { const l = speeds(room).slice(-15).reverse(); return l.length ? '速さの記録（新しい順）:\n' + l.map(x => `${new Date(x.at + 9 * 3600000).toISOString().slice(5, 16).replace('-', '/').replace('T', ' ')} ${x.fps}fps${x.pen > 0 || x.draw != null ? ' 絵' + (x.pen > 0 ? Math.min(x.pen, x.draw ?? x.pen) : x.draw) + '回/秒' : ''} 計算${x.calc}ms ${x.no ? '編集[' + x.no + ']の時点 ' : ''}${x.who}の画面、動かし方 ${x.key.slice(0, 80)}`).join('\n') + '\n\n' : ''; };
  // だれが・いつ・どこを変えたか。人の分は、同じ人・同じスプライトを5分ごとにまとめる
  function journal(room, x) {
    if (!room.aiLog) room.aiLog = readJson(aiFile(room, 'ai-log.json'), []);
    const l = room.aiLog, t = now();
    const last = x.ai ? null : l.slice(-6).find(q => !q.ai && q.who === x.who && q.sprite === x.sprite && t - q.at < 300000);
    if (last) { last.end = t; last.n += x.n; if (x.b) last.b = [...new Set([...(last.b || []), ...x.b])].slice(-12); for (const k in x.k || {}) (last.k || (last.k = {}))[k] = (last.k[k] || 0) + x.k[k]; } else l.push({ at: t, ...x });
    if (l.length > 300) l.splice(0, l.length - 300);
    if (!room.logT) { room.logT = setTimeout(() => { room.logT = null; if (!room.deleted) try { writeAtomic(aiFile(room, 'ai-log.json'), JSON.stringify(room.aiLog)); } catch {} }, 5000); if (room.logT.unref) room.logT.unref(); }
  }
  function aiPush(room, t, events) {
    for (const e of events) {
      const ln = (room.lastLn.get('ai-claude') || 0) + 1; room.lastLn.set('ai-claude', ln);
      const rec = { seq: ++room.seq, cid: 'ai-claude', ln, t, e };
      room.log.push(rec);
      try { fs.appendFileSync(path.join(rdir(room.id), 'log.jsonl'), JSON.stringify(rec) + '\n'); } catch {}
      toAll(room, 'op', rec);
    }
    room.updated = now(); saveMeta(room); scheduleSave(room); room.emptyAt = now();
  }
  // 1つの部屋への依頼は、順番に1つずつ行う（読んでから書くまでの間に、別の依頼が割り込まないように）
  function aiCall(name, a, base) {
    const room = aiRoom(a.room_key);
    if (!room.aiUndo) { room.aiUndo = readJson(aiFile(room, 'ai-undo.json'), []); let n = Math.max(0, ...room.aiUndo.map(x => x.n || 0)); if (room.aiUndo.some(x => !x.n)) { n = 0; for (const x of room.aiUndo) x.n = ++n; } }   // 前の版で書いた編集には番号がない
    if (!room.aiExt) room.aiExt = readJson(aiFile(room, 'ai-ext.json'), {});
    // いま何をしているかを、部屋の人のバーに出す
    const act = (on, what, sprite, x) => { room.aiNow = { on, what: what || (room.aiNow && room.aiNow.what) || '', sprite: sprite || '', ...(x || {}), at: now() }; toAll(room, 'ai', { ...room.aiNow, ago: 0 }); };
    let end = null;   // 終わったときに出す、結果の短い文
    const host = { act: (what, sprite, x) => act(1, what, sprite, x), speed: (s, how) => speedAdd(room, s, how), speeds: () => speedText(room), memo: () => room.memo && room.memo.text || '', todos: () => todos(room).items, todo: (b) => todoDo(room, b, 'AI', true), md: { list: () => mds(room), get: (n) => mds(room).find(x => x.n === n), code: (x) => mdText(room, x).code, bytes: (x) => fs.readFileSync(path.join(rdir(room.id), 'assets', x.key)), del: (n) => mdDel(room, n), link: (key, n) => `${base || ''}/api/collab/asset?room=${room.id}&key=${key}${n ? '&n=' + encodeURIComponent(n) : ''}` }, bk: { list: () => bks(room), make: async (name) => { await aiExact(room); return bkMake(room, name, false); }, json: async (n) => { const x = bkGet(room, n), b = fs.readFileSync(bkFile(room, x.n)), j = JSON.parse(AI.zipEntry(b, 'project.json').toString()); if (PK && PK.packed(b)) pkFill(j, await pkLists(b)); return { x, json: AI.fixNames(j) }; }, drop: (n) => { const x = bkGet(room, n); bkDrop(room, x); return x; }, restore: (n) => bkRestore(room, n) }, fin: (t, ok, x) => { end = { done: String(t).slice(0, 80), ok: ok ? 1 : 0, ...(x || {}) }; }, load: () => aiLoad(room), push: (t, ev) => aiPush(room, t, ev), ext: () => room.aiExt, undo: room.aiUndo, bot: () => !!chrome, unote: (x) => { const l = room.aiAU || (room.aiAU = readJson(aiFile(room, 'ai-asset-undo.json'), [])); if (x === 'pop') { const y = l.pop(); if (y) try { writeAtomic(aiFile(room, 'ai-asset-undo.json'), JSON.stringify(l)); } catch {} return y; } if (x) { l.push({ at: now(), ...x }); if (l.length > 30) l.splice(0, l.length - 30); try { writeAtomic(aiFile(room, 'ai-asset-undo.json'), JSON.stringify(l)); } catch {} } return l; }, room: (x) => { if (x) { const t = x.title != null && clean(x.title, 40); if (t) { room.title = t; saveMeta(room); toAll(room, 'meta', { title: room.title, access: room.access }); } if (x.memo != null) { room.memo = { text: String(x.memo).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, 4000), rev: ((room.memo && room.memo.rev) || 0) + 1, by: 'AI', at: now() }; saveMeta(room); toAll(room, 'memo', { rev: room.memo.rev, by: 'AI' }); } } return { title: room.title, access: room.access, memo: (room.memo && room.memo.text) || '' }; }, people: () => live(room).filter(x => !x.bot).map(x => ({ name: x.user || x.name, edit: x.role !== 'view', ready: !x.needsSnap })), ask: (k, p, ms) => { if (k !== 'asset') return aiAsk(room, k, p, ms); room.aiAsset = 1; return aiAsk(room, k, p, ms).finally(() => { room.aiAsset = 0; }); }, seen: room.aiSeen || (room.aiSeen = new Map()), journal: (x) => journal(room, x), log: () => room.aiLog || (room.aiLog = readJson(aiFile(room, 'ai-log.json'), [])), saveUndo() { try { writeAtomic(aiFile(room, 'ai-undo.json'), JSON.stringify(room.aiUndo)); } catch {} } };
    let n0 = 0, bad = ''; const maxN = () => Math.max(0, ...room.aiUndo.map(x => x.n || 0));
    const run = (room.aiQueue || Promise.resolve()).then(async () => { n0 = maxN(); if (AI.kindOf(name, a) === 'edit' && !/^(todo|set_data)$/.test(name)) await bkAuto(room); return AI.runTool(host, name, a); });
    room.aiQueue = run.catch((e) => { bad = String((e && e.message) || e).slice(0, 200); end = { done: /ブラウザが必要|いまは編集できません/.test(String(e && e.message)) ? '部屋に人がいないので、できませんでした' : 'うまくいかなかったので、やり直します', ok: 0 }; }).then(() => {
      const w = room.aiNow || {}, no = maxN(); if (w.what) actDone(room, { at: now(), what: w.what, sprite: w.nm ? '' : w.sprite, sp: w.sprite, kind: AI.kindOf(name, a), ok: bad ? 0 : end ? end.ok : 1, ...(end && end.done ? { done: end.done } : {}), ...(bad ? { err: bad } : {}), ...(no > n0 ? { no } : {}), ...(end && end.snd ? { snd: end.snd } : {}) });
      act(0, '', '', end);
    });
    return run;
  }
  // 拡張機能のブロック一覧（編集できる人のブラウザから届く）。決まった形だけを取り出して保存する
  function cleanExt(list) {
    const o = {}, id = (v) => /^[A-Za-z0-9_.\-]{1,100}$/.test(String(v)) ? String(v) : null, tx = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);
    for (const e of (Array.isArray(list) ? list : []).slice(0, 100)) {
      const i = e && id(e.id); if (!i || i === '__proto__') continue;
      const blocks = (Array.isArray(e.blocks) ? e.blocks : []).slice(0, 500).filter(b => b && id(b.op)).map(b => ({ op: String(b.op), text: tx(b.text, 300), bt: tx(b.bt, 20), sub: Math.max(0, Math.min(2, Number(b.sub) || 0)), dyn: !!b.dyn, args: (Array.isArray(b.args) ? b.args : []).slice(0, 40).filter(x => x && id(x.n)).map(x => ({ n: String(x.n), t: tx(x.t, 20), ...(x.menu && id(x.menu) ? { menu: String(x.menu) } : {}), ...(x.field ? { field: 1 } : {}), ...(x.d != null ? { d: tx(x.d, 200) } : {}) })) }));
      const menus = {}; for (const [k, v] of Object.entries(e.menus || {}).slice(0, 100)) if (id(k) && k !== '__proto__') menus[k] = { items: v && Array.isArray(v.items) ? v.items.slice(0, 100).map(x => tx(x, 100)) : null };
      o[i] = { id: i, name: tx(e.name, 60), blocks, menus };
    }
    return o;
  }
  async function mcp(req, res, body, json, urlKey) {
    if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return true; }
    let m; try { m = JSON.parse((await body(1024 * 1024)).toString()); } catch { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
    if (!m || m.id === undefined) { res.writeHead(202); res.end(); return true; }
    const ok = (result) => json(200, { jsonrpc: '2.0', id: m.id, result });
    if (m.method === 'initialize') return ok({ protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'boostfrog', version: '7' }, instructions: 'BoostFrogの共同編集の部屋にあるScratch作品を、短いコードの形で読み書きする。まず overview（目次と書き方）、次に read_code / search で必要な所だけ読み、edit_code / write_code で直し、run で動かして結果を確かめる。作品の設定・バックアップ・前との違いは project、いくつものスプライトをまとめて直すのは bulk_edit。3Dモデルを作る道具（edit_assets の action: model）と、OBJを読み込む拡張機能（twcobj）もある。' });
    if (m.method === 'ping') return ok({});
    if (m.method === 'tools/list') return ok({ tools: AI.toolList(!!urlKey) });
    if (m.method === 'tools/call') {
      const p = m.params || {};
      try {
        const r = await aiCall(p.name, { ...(p.arguments || {}), ...(urlKey ? { room_key: urlKey } : {}) }, /^[\w.-]+(:\d+)?$/.test(String(req.headers.host)) ? 'https://' + req.headers.host : ''), o = typeof r === 'string' ? { text: r } : r;
        return ok({ content: [{ type: 'text', text: o.text }, ...(o.image ? [{ type: 'image', data: o.image, mimeType: 'image/jpeg' }] : [])] });
      }
      catch (e) { return ok({ isError: true, content: [{ type: 'text', text: String((e && e.message) || e) }] }); }
    }
    return json(200, { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } });
  }

  const timer = setInterval(() => hub.sweep(), 10000);
  if (timer.unref) timer.unref();
  return hub;
}

