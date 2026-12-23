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
//     POST asset?room&cid&key             -> （本文: 画像・音・スプライトのバイト列）部屋の素材置き場に入れる（最大32MB）
//     GET  asset?room&key                 -> 素材のバイト列
//     POST presence { room, cid, p }      -> { ok }   （カーソル・いま見ているスプライト・選択中のブロック。保存せず、他の全員に event: pres で配るだけ）
//     POST leave { room, cid }            -> { ok }
//   部屋と作品は、パソコン（このサーバー）のフォルダ data-collab/ に、ずっと保存される（再起動しても消えない）。
//     data-collab/<部屋ID>/meta.json  部屋の名前など / snap.sb3  最新の保存 / log.jsonl  保存のあとの操作 / assets/  素材
//   誰かが編集すると、20秒後に、部屋の誰かから、いまのプロジェクトを受け取って保存する。受け取る前でも、操作は log.jsonl に残るので失われない。
//   全員がいなくなっても、部屋は残る。次に入った人は、保存された作品から始まる。
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const ID_RE = /^[a-z0-9]{6,16}$/;
const CID_RE = /^[A-Za-z0-9_-]{6,40}$/;
const SNAP_MAX = 64 * 1024 * 1024;
const OP_BODY_MAX = 512 * 1024;
const LOG_MAX = 20000;
const ASSET_MAX = 32 * 1024 * 1024;
const ROOM_ASSETS_MAX = 256 * 1024 * 1024;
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
  const metaOf = (r) => ({ id: r.id, title: r.title, created: r.created, seq: r.seq, snapSeq: r.snapSeq, snapDonor: r.snapDonor, snapOwn: r.snapOwn, hasSnap: !!r.hasSnap, ownerKey: r.ownerKey || '', access: r.access || 'open', allow: r.allow || [], viewers: r.viewers || [], aiKey: r.aiKey || '' });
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
  const live = (room) => [...room.peers.values()].filter(p => p.res);
  const names = (room) => live(room).map(p => ({ cid: p.cid, name: p.name }));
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
    send(peer, 'snap_ready', { req: rq, seq: room.snapSeq, own: room.snapOwn, donor: room.snapDonor, bytes: buf.length });
    for (const o of room.log) if (o.seq > room.snapSeq) send(peer, 'op', o);
    return true;
  }

  // 新しく入った人のために、すでにいる人に、いまの状態を頼む。答えがなければ、次の人に頼む
  function askDonor(room, joiner) {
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
    joiner.wait = setTimeout(() => { if (joiner.needsSnap && joiner.req === req) askDonor(room, joiner); }, donorWaitMs);
    if (joiner.wait.unref) joiner.wait.unref();
  }

  // 部屋での役割: edit（編集できる）/ view（見るだけ）/ none（入れない）
  //   open: 誰でも編集  view: 誰でも見られる・allowの人と作った人だけ編集  private: allow=編集, viewers=見るだけ, それ以外は入れない
  const roleFor = (r, name, owner) => {
    if (owner) return 'edit';
    const nm = clean(name, 20).toLowerCase();
    if (r.access === 'open') return 'edit';
    if (nm && r.allow.includes(nm)) return 'edit';
    if (r.access === 'view') return 'view';
    if (nm && r.viewers.includes(nm)) return 'view';
    return 'none';
  };
  const mkRoom = (m) => ({ id: m.id, title: m.title, ownerKey: m.ownerKey || '', aiKey: m.aiKey || '', access: m.access === 'private' || m.access === 'view' ? m.access : 'open', allow: Array.isArray(m.allow) ? m.allow : [], viewers: Array.isArray(m.viewers) ? m.viewers : [], created: m.created, emptyAt: now(), seq: m.seq || 0, logStart: 1, log: [], lastLn: new Map(), peers: new Map(),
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
      writeAtomic(path.join(rdir(room.id), 'snap.sb3'), buf);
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
        try { for (const f of fs.readdirSync(path.join(rdir(id), 'assets'))) { if (KEY_RE.test(f)) { const sz = fs.statSync(path.join(rdir(id), 'assets', f)).size; room.assets.set(f, sz); room.assetBytes += sz; } } } catch {}
        if (room.log.length) room.dirty = true;
        rooms.set(id, room);
      } catch {}
    }
  }
  loadAll();

  const hub = {
    max: maxPeers,
    // who = { name, keys:{部屋ID:作成者の鍵} }。「特定の人だけ」の部屋は、作った人と、入れる人に決めた人にだけ、一覧に出す
    list(who) {
      const nm = clean(who && who.name, 20).toLowerCase(), keys = (who && who.keys) || {};
      const visible = (r) => r.access !== 'private' || (!!r.ownerKey && keys[r.id] === r.ownerKey) || (!!nm && (r.allow.includes(nm) || r.viewers.includes(nm)));
      return [...rooms.values()].filter(visible).map(r => ({ id: r.id, title: r.title, access: r.access, role: roleFor(r, nm, !!r.ownerKey && keys[r.id] === r.ownerKey), saved: !!r.hasSnap, count: live(r).length, names: live(r).map(p => p.name).slice(0, 8), at: r.created }))
        .sort((a, b) => b.count - a.count || b.at - a.at);
    },
    create(title) {
      if (rooms.size >= maxRooms) {
        const e = new Error('too_many_rooms'); e.status = 429; throw e;   // 部屋は、ずっと残るので、自動では片付けない（フォルダ data-collab/ の部屋を消すと、減らせる）
      }
      let id; do { id = randomBytes(5).toString('hex'); } while (rooms.has(id));
      const room = mkRoom({ id, title: clean(title, 40) || '共同編集', created: now() });
      room.ownerKey = randomBytes(12).toString('hex');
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
    close() { clearInterval(timer); for (const r of rooms.values()) for (const p of r.peers.values()) { try { p.res && p.res.end(); } catch {} } },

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
        if (sub === 'mcp') return await mcp(req, res, body, json);

        if (sub === 'ai' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(2048)).toString() || '{}'); } catch {}
          const room = roomOf(b.room);
          if (!room) return json(404, { error: 'no_room' });
          if (!room.ownerKey || b.key !== room.ownerKey) return json(403, { error: 'not_owner' });
          if (b.on === true && !room.aiKey) room.aiKey = randomBytes(12).toString('hex');
          if (b.on === false) room.aiKey = '';
          saveMeta(room);
          return json(200, { on: !!room.aiKey, roomKey: room.aiKey ? room.id + '-' + room.aiKey : '' });
        }

        if (sub === 'rooms' && req.method === 'GET') {
          const keys = {};
          for (const kv of String(url.searchParams.get('ok') || '').split(',').slice(0, 200)) { const m = /^([a-z0-9]{6,16}):([a-f0-9]{6,64})$/.exec(kv); if (m) keys[m[1]] = m[2]; }
          return json(200, { rooms: hub.list({ name: url.searchParams.get('name'), keys }), max: maxPeers });
        }

        if (sub === 'create' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(4096)).toString() || '{}'); } catch {}
          return json(200, hub.create(b.title));
        }

        if (sub === 'room-info' && req.method === 'GET') {
          const room = roomOf(url.searchParams.get('room'));
          if (!room) return json(404, { error: 'no_room' });
          const owner = !!room.ownerKey && url.searchParams.get('ok') === room.ownerKey;
          const nm = clean(url.searchParams.get('name'), 20).toLowerCase();
          const role = roleFor(room, nm, owner);
          return json(200, { title: room.title, access: room.access, owner, role, allowed: role !== 'none', allow: owner ? room.allow : undefined, viewers: owner ? room.viewers : undefined });
        }
        if (sub === 'settings' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(8192)).toString() || '{}'); } catch {}
          const room = roomOf(b.room);
          if (!room) return json(404, { error: 'no_room' });
          if (!room.ownerKey || b.key !== room.ownerKey) return json(403, { error: 'not_owner' });
          if (typeof b.title === 'string') { const t = clean(b.title, 40); if (t) room.title = t; }
          if (b.access === 'open' || b.access === 'private' || b.access === 'view') room.access = b.access;
          if (Array.isArray(b.allow)) room.allow = [...new Set(b.allow.map(x => clean(x, 20).toLowerCase()).filter(Boolean))].slice(0, 100);
          if (Array.isArray(b.viewers)) room.viewers = [...new Set(b.viewers.map(x => clean(x, 20).toLowerCase()).filter(Boolean))].slice(0, 100);
          saveMeta(room);
          for (const p of [...room.peers.values()]) {   // いま入っている人の役割を、新しい決まりに合わせる
            const role = roleFor(room, p.name, !!p.owner);
            if (role === 'none') { send(p, 'kicked', { reason: 'private' }); try { p.res && p.res.end(); } catch {} dropPeer(room, p.cid); continue; }
            if (role !== p.role) { p.role = role; send(p, 'role', { role }); }
          }
          toAll(room, 'meta', { title: room.title, access: room.access });
          return json(200, { title: room.title, access: room.access, allow: room.allow, viewers: room.viewers });
        }

        if (sub === 'delete' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(2048)).toString() || '{}'); } catch {}
          const room = roomOf(b.room);
          if (!room) return json(404, { error: 'no_room' });
          if (!room.ownerKey || b.key !== room.ownerKey) return json(403, { error: 'not_owner' });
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
          const role = roleFor(room, name, isOwner);
          if (role === 'none') return json(403, { error: 'private' });
          const since = Number(url.searchParams.get('since'));
          const resumed = Number.isFinite(since) && since >= 0 && url.searchParams.has('since');
          let peer = room.peers.get(cid);
          if (!peer && live(room).length >= maxPeers) return json(409, { error: 'full' });
          res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
          res.write('retry: 3000\n\n');
          const isNew = !peer;
          if (peer) { if (peer.res) { try { peer.res.end(); } catch {} } if (peer.timer) clearTimeout(peer.timer); peer.res = res; peer.name = name; peer.gone = 0; peer.seen = now(); peer.owner = isOwner; peer.role = role; }
          else { peer = { cid, name, res, joined: now(), seen: now(), gone: 0, needsSnap: false, owner: isOwner, role }; room.peers.set(cid, peer); }
          room.emptyAt = now();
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
            if ((since + 1 < room.logStart && since < room.seq) || since > room.seq) { send(peer, 'resync', {}); }
            else {
              send(peer, 'hello', { role, access: room.access, seq: room.seq, peers: names(room), title: room.title, first: false, resumed: true, max: maxPeers, pres: presOf(room, cid) });
              for (const o of room.log) if (o.seq > since) send(peer, 'op', o);
              if (isNew) toAll(room, 'join', { cid, name }, cid);
            }
            return true;
          }
          const stored = !others.length && room.hasSnap && fs.existsSync(path.join(rdir(room.id), 'snap.sb3'));
          const needs = others.length > 0;
          // 最初の保存の前に全員が抜けた部屋: 記録(log)が最初から残っていれば、空の状態から全部やり直して復元する
          const replayAll = !needs && !stored && room.log.length > 0 && room.log[0].seq === 1;
          send(peer, 'hello', { role, access: room.access, seq: replayAll ? 0 : room.seq, peers: names(room), title: room.title, first: !needs && !stored, resumed: false, max: maxPeers, pres: presOf(room, cid) });
          if (stored && giveStored(room, peer)) return true;   // 保存されている作品から始める
          if (replayAll) for (const o of room.log) send(peer, 'op', o);
          if (!needs && !room.hasSnap) scheduleSave(room, 15000);   // 最初の人が始めたら、すぐ一度保存する
          toAll(room, 'join', { cid, name }, cid);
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
          if (isSave) { room.saveReq = null; return json(200, { ok: storeSnapshot(room, buf, seq, own, cid) }); }
          snaps.set(reqId, { buf, seq, own, donor: cid, room: room.id, at: now() });
          clearTimeout(joiner.wait);
          send(joiner, 'snap_ready', { req: reqId, seq, own, donor: cid, bytes: buf.length });
          return json(200, { ok: true });
        }

        if (sub === 'snapshot' && req.method === 'GET') {
          const s = snaps.get(url.searchParams.get('req') || '');
          if (!s) return json(404, { error: 'no_snapshot' });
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
          room.assets.set(key, buf.length); room.assetBytes += buf.length;
          return json(200, { ok: true });
        }

        if (sub === 'asset' && req.method === 'GET') {
          const room = roomOf(url.searchParams.get('room')), key = url.searchParams.get('key') || '';
          let buf = null; if (room && KEY_RE.test(key) && room.assets.has(key)) { try { buf = fs.readFileSync(path.join(rdir(room.id), 'assets', key)); } catch {} }
          if (!buf) return json(404, { error: 'no_asset' });
          res.writeHead(200, { ...cors, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=3600', 'Content-Length': buf.length });
          res.end(buf);
          return true;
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
  // いまの作品を読む。部屋に人がいれば、最新の状態を受け取ってから読む
  async function aiProject(room) {
    let note = '';
    const unsaved = () => room.log.some(o => o.seq > room.snapSeq);
    if (unsaved() && live(room).some(p => p.role !== 'view' && !p.needsSnap)) {
      room.dirty = true;
      if (room.saveTimer) { clearTimeout(room.saveTimer); room.saveTimer = null; }
      room.saveReq = null;
      await new Promise((resolve) => { (room.saveWaiters = room.saveWaiters || []).push(resolve); const t = setTimeout(resolve, 20000); if (t.unref) t.unref(); requestSave(room); });
    }
    if (unsaved()) note = '注意: まだ保存されていない変更があります（部屋に編集できる人がいないため）。下の内容は少し古い可能性があります。';
    if (!room.hasSnap) throw new Error('この部屋の作品は、まだ保存されていません。部屋をブラウザで開いてから、もう一度ためしてください。');
    return { json: JSON.parse(zipEntry(fs.readFileSync(path.join(rdir(room.id), 'snap.sb3')), 'project.json').toString()), note };
  }
  function aiPush(room, t, events) {
    for (const e of events) {
      const ln = (room.lastLn.get('ai-claude') || 0) + 1; room.lastLn.set('ai-claude', ln);
      const rec = { seq: ++room.seq, cid: 'ai-claude', ln, t, e };
      room.log.push(rec);
      try { fs.appendFileSync(path.join(rdir(room.id), 'log.jsonl'), JSON.stringify(rec) + '\n'); } catch {}
      toAll(room, 'op', rec);
    }
    saveMeta(room); scheduleSave(room); room.emptyAt = now();
  }
  async function aiCall(name, a) {
    const room = aiRoom(a.room_key);
    const { json, note } = await aiProject(room);
    if (name === 'read_project') return (note ? note + '\n\n' : '') + describeProject(json, a.sprite, a.offset);
    const tg = findSprite(json, a.sprite);
    const key = tg.isStage ? { s: 1, n: '' } : { s: 0, n: tg.name };
    const need = (id) => { if (!tg.blocks[id]) throw new Error('そのブロックIDはありません: ' + id + '（read_project で確認してください）'); return tg.blocks[id]; };
    if (name === 'add_blocks') {
      const b = buildBlocks(json, tg, a.blocks);
      if (a.after) need(a.after);
      const x = Number.isFinite(Number(a.x)) ? Math.round(Number(a.x)) : 40, y = Number.isFinite(Number(a.y)) ? Math.round(Number(a.y)) : 40 + Object.values(tg.blocks).filter(v => v && v.topLevel).length * 160;
      const ev = [{ type: 'create', blockId: b.id, xml: b.xml.replace('<block ', `<block x="${x}" y="${y}" `), ids: b.ids }];
      if (a.after) {
        const old = tg.blocks[a.after].next;
        ev.push({ type: 'move', blockId: b.id, newParentId: a.after });
        if (old) ev.push({ type: 'move', blockId: old, newParentId: b.last });
      }
      aiPush(room, key, ev);
      return `追加しました。先頭のブロックID: ${b.id}`;
    }
    if (name === 'delete_blocks') {
      need(a.block_id);
      const ids = []; const walk = (id) => { const bl = tg.blocks[id]; if (!bl) return; ids.push(id); for (const v of Object.values(bl.inputs || {})) for (const c of v.slice(1)) if (typeof c === 'string') walk(c); if (bl.next) walk(bl.next); };
      walk(a.block_id);
      aiPush(room, key, [{ type: 'delete', blockId: a.block_id, ids }]);
      return `${ids.length}個のブロックを削除しました。`;
    }
    if (name === 'set_value') {
      const bl = need(a.block_id), nm = String(a.name || '');
      if (bl.fields && bl.fields[nm]) {
        const value = /^(VARIABLE|LIST)$/.test(nm) ? varId(json, tg, nm, a.value) : String(a.value);
        aiPush(room, key, [{ type: 'change', blockId: a.block_id, element: 'field', name: nm, newValue: value }]);
        return '変更しました。';
      }
      const inp = bl.inputs && bl.inputs[nm];
      if (!inp) throw new Error('そのブロックに ' + nm + ' という入力欄はありません。');
      const sid = typeof inp[1] === 'string' && tg.blocks[inp[1]] && tg.blocks[inp[1]].shadow ? inp[1] : null;
      const lit = Array.isArray(inp[1]) && inp[1][0] <= 10;
      if (!sid && !lit) throw new Error('その入力欄にはブロックが入っています。delete_blocks と add_blocks を使ってください。');
      const fname = sid ? Object.keys(tg.blocks[sid].fields)[0] : (inp[1][0] <= 8 ? 'NUM' : inp[1][0] === 9 ? 'COLOUR' : 'TEXT');
      aiPush(room, key, [{ type: 'change', blockId: sid || a.block_id, element: 'field', name: fname, newValue: String(a.value), sh: { p: a.block_id, i: nm } }]);
      return '変更しました。';
    }
    throw new Error('unknown tool');
  }
  async function mcp(req, res, body, json) {
    if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return true; }
    let m; try { m = JSON.parse((await body(256 * 1024)).toString()); } catch { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
    if (!m || m.id === undefined) { res.writeHead(202); res.end(); return true; }
    const ok = (result) => json(200, { jsonrpc: '2.0', id: m.id, result });
    if (m.method === 'initialize') return ok({ protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'boostfrog', version: '1' } });
    if (m.method === 'ping') return ok({});
    if (m.method === 'tools/list') return ok({ tools: AI_TOOLS });
    if (m.method === 'tools/call') {
      const p = m.params || {};
      try { return ok({ content: [{ type: 'text', text: await aiCall(p.name, p.arguments || {}) }] }); }
      catch (e) { return ok({ isError: true, content: [{ type: 'text', text: String((e && e.message) || e) }] }); }
    }
    return json(200, { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } });
  }

  const timer = setInterval(() => hub.sweep(), 10000);
  if (timer.unref) timer.unref();
  return hub;
}

// ---------- AI用: sb3 を読む・ブロックを組み立てる ----------
function zipEntry(buf, want) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('sb3を読めません');
  let p = buf.readUInt32LE(e + 16);
  for (let i = buf.readUInt16LE(e + 10); i > 0; i--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), n = buf.readUInt16LE(p + 28), x = buf.readUInt16LE(p + 30), c = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + n) === want) {
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), data = buf.subarray(start, start + size);
      return method === 8 ? inflateRawSync(data, { maxOutputLength: 64 * 1024 * 1024 }) : data;
    }
    p += 46 + n + x + c;
  }
  throw new Error('project.json がありません');
}
function findSprite(json, name) {
  const t = json.targets.find(x => x.name === name) || (/^(stage|ステージ)$/i.test(String(name)) ? json.targets.find(x => x.isStage) : null);
  if (!t) throw new Error('スプライトがありません: ' + name + '（あるもの: ' + json.targets.map(x => x.name).join(', ') + '）');
  return t;
}
function describeProject(json, only, offset) {
  const out = [];
  for (const t of only ? [findSprite(json, only)] : json.targets) {
    out.push(`## ${t.isStage ? 'Stage（ステージ）' : t.name}`);
    const vs = Object.values(t.variables || {}).map(v => v[0]), ls = Object.values(t.lists || {}).map(v => v[0]);
    if (vs.length) out.push('変数: ' + vs.join(', '));
    if (ls.length) out.push('リスト: ' + ls.join(', '));
    const lit = (v) => v[0] === 12 ? `変数<${v[1]}>` : v[0] === 13 ? `リスト<${v[1]}>` : JSON.stringify(v[1]);   // 変数の値と、ただの文字を区別する
    const inline = (id) => {
      const b = t.blocks[id]; if (!b) return '?'; if (Array.isArray(b)) return lit(b);
      const parts = Object.entries(b.fields || {}).map(([k, v]) => `${k}=${JSON.stringify(v[0])}`);
      for (const [k, v] of Object.entries(b.inputs || {})) if (!/^SUBSTACK/.test(k)) parts.push(`${k}=` + (Array.isArray(v[1]) ? lit(v[1]) : v[1] ? inline(v[1]) : 'なし'));
      if (b.mutation && b.mutation.proccode) parts.push('proccode=' + JSON.stringify(b.mutation.proccode));
      return b.shadow ? `${b.opcode}(${parts.join(', ')})` : `${b.opcode}[${id}](${parts.join(', ')})`;
    };
    const chain = (id, d) => {
      for (; id && t.blocks[id] && d < 30; id = t.blocks[id].next) {
        const b = t.blocks[id]; out.push('  '.repeat(d) + inline(id));
        for (const [k, v] of Object.entries(b.inputs || {})) if (/^SUBSTACK/.test(k) && typeof v[1] === 'string') { out.push('  '.repeat(d) + ' ' + k + ':'); chain(v[1], d + 1); }
      }
    };
    for (const [id, b] of Object.entries(t.blocks || {})) if (!Array.isArray(b) && b.topLevel && !b.shadow) { out.push('--'); chain(id, 0); }
    for (const c of Object.values(t.comments || {})) out.push('コメント: ' + String(c.text).slice(0, 300));
  }
  const s = out.join('\n');
  const from = Math.max(0, Math.floor(Number(offset)) || 0);
  if (from >= s.length && from) return '（ここから先はありません）';
  let end = Math.min(s.length, from + 60000);
  if (end < s.length) { const nl = s.lastIndexOf('\n', end); if (nl > from) end = nl + 1; }
  return s.slice(from, end) + (end < s.length ? `\n…（全${s.length}文字のうち${end}文字目まで。続きは offset: ${end} で読む）` : '');
}
function varId(json, tg, kind, name) {
  const k = kind === 'LIST' ? 'lists' : 'variables', stage = json.targets.find(x => x.isStage);
  for (const t of [tg, stage]) for (const [id, v] of Object.entries(t[k] || {})) if (v[0] === name) return id;
  throw new Error((kind === 'LIST' ? 'リスト' : '変数') + 'がありません: ' + name);
}
const STD_OPS = new Set(('motion_movesteps motion_turnright motion_turnleft motion_goto motion_gotoxy motion_glideto motion_glidesecstoxy motion_pointindirection motion_pointtowards motion_changexby motion_setx motion_changeyby motion_sety motion_ifonedgebounce motion_setrotationstyle motion_xposition motion_yposition motion_direction ' +
  'looks_sayforsecs looks_say looks_thinkforsecs looks_think looks_switchcostumeto looks_nextcostume looks_switchbackdropto looks_nextbackdrop looks_changesizeby looks_setsizeto looks_changeeffectby looks_seteffectto looks_cleargraphiceffects looks_show looks_hide looks_gotofrontback looks_goforwardbackwardlayers looks_costumenumbername looks_backdropnumbername looks_size ' +
  'sound_playuntildone sound_play sound_stopallsounds sound_changeeffectby sound_seteffectto sound_cleareffects sound_changevolumeby sound_setvolumeto sound_volume ' +
  'event_whenflagclicked event_whenkeypressed event_whenthisspriteclicked event_whenstageclicked event_whenbackdropswitchesto event_whengreaterthan event_whenbroadcastreceived event_broadcast event_broadcastandwait ' +
  'control_wait control_repeat control_forever control_if control_if_else control_wait_until control_repeat_until control_stop control_start_as_clone control_create_clone_of control_delete_this_clone ' +
  'sensing_touchingobject sensing_touchingcolor sensing_coloristouchingcolor sensing_distanceto sensing_askandwait sensing_answer sensing_keypressed sensing_mousedown sensing_mousex sensing_mousey sensing_setdragmode sensing_loudness sensing_timer sensing_resettimer sensing_of sensing_current sensing_dayssince2000 sensing_username ' +
  'operator_add operator_subtract operator_multiply operator_divide operator_random operator_gt operator_lt operator_equals operator_and operator_or operator_not operator_join operator_letter_of operator_length operator_contains operator_mod operator_round operator_mathop ' +
  'data_setvariableto data_changevariableby data_showvariable data_hidevariable data_addtolist data_deleteoflist data_deletealloflist data_insertatlist data_replaceitemoflist data_itemoflist data_itemnumoflist data_lengthoflist data_listcontainsitem data_showlist data_hidelist ' +
  'pen_clear pen_stamp pen_penDown pen_penUp pen_setPenColorToColor pen_changePenColorParamBy pen_setPenColorParamTo pen_changePenSizeBy pen_setPenSizeTo data_variable data_listcontents argument_reporter_string_number argument_reporter_boolean').split(' '));
const MENU_OPS = /^(motion_goto_menu|motion_glideto_menu|motion_pointtowards_menu|looks_costume|looks_backdrops|sound_sounds_menu|control_create_clone_of_menu|sensing_touchingobjectmenu|sensing_distancetomenu|sensing_keyoptions|sensing_of_object_menu|event_broadcast_menu|pen_menu_colorParam)$/;
const xmlEsc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const NAME_OK = /^[A-Za-z0-9_]{1,60}$/;
// ブロックを入れた欄の下に敷く、元の入力欄（ブロックを外したときに、欄が空の穴にならないように）
const under = (op, k) => {
  if (/^operator_(and|or|not)$/.test(op)) return '';
  if (/^(NUM|NUM1|NUM2|STEPS|DEGREES|DIRECTION|X|Y|DX|DY|SECS|TIMES|DURATION|SIZE|CHANGE|INDEX|LETTER|VOLUME)$/.test(k) || (op === 'operator_random' && /^(FROM|TO)$/.test(k))) return 'math_number';
  if (/^(VALUE|MESSAGE|STRING|STRING1|STRING2|ITEM|OPERAND1|OPERAND2|QUESTION)$/.test(k)) return 'text';
  return '';
};
function buildBlocks(json, tg, blocks) {
  if (!Array.isArray(blocks) || !blocks.length) throw new Error('blocks に、ブロックの配列を入れてください。');
  const used = new Set(); for (const t of json.targets) for (const b of Object.values(t.blocks || {})) if (b && b.opcode) used.add(b.opcode);
  const ids = []; let n = 0;
  const newId = () => { const id = 'ai' + randomBytes(8).toString('hex'); ids.push(id); return id; };
  const field = (name, value) => {
    if (!NAME_OK.test(name)) throw new Error('欄の名前が正しくありません: ' + name);
    if (name === 'VARIABLE' || name === 'LIST') return `<field name="${name}" id="${xmlEsc(varId(json, tg, name, value))}" variabletype="${name === 'LIST' ? 'list' : ''}">${xmlEsc(value)}</field>`;
    if (name === 'BROADCAST_OPTION') {
      const hit = Object.entries(json.targets.find(x => x.isStage).broadcasts || {}).find(v => v[1] === value);
      if (!hit) throw new Error('メッセージがありません: ' + value);
      return `<field name="${name}" id="${xmlEsc(hit[0])}" variabletype="broadcast_msg">${xmlEsc(value)}</field>`;
    }
    return `<field name="${name}">${xmlEsc(value)}</field>`;
  };
  const chain = (list, depth) => {
    if (!Array.isArray(list) || !list.length || depth > 20) throw new Error('ブロックの並びが正しくありません。');
    let xml = '', first = null, last = null;
    for (let i = list.length - 1; i >= 0; i--) {
      const one = one_(list[i], depth, xml);
      xml = one.xml; first = one.id; if (i === list.length - 1) last = one.id;
    }
    return { xml, id: first, last };
  };
  function one_(b, depth, nextXml) {
    if (++n > 300) throw new Error('一度に作れるのは300個までです。');
    const op = String((b && b.opcode) || '');
    if (!NAME_OK.test(op) || !(STD_OPS.has(op) || MENU_OPS.test(op) || used.has(op)) && op !== 'procedures_call' || /^procedures_(?!call$)/.test(op)) throw new Error('使えないopcodeです: ' + op + '（定義ブロックの作成は、まだできません）');
    const id = newId(); let inner = '', argIds = null;
    if (op === 'procedures_call') {   // 定義ブロックの呼び出し。inputs は、引数の名前で書く
      const pr = Object.values(tg.blocks).find(x => x && x.opcode === 'procedures_prototype' && x.mutation && x.mutation.proccode === b.proccode);
      if (!pr) throw new Error('この定義ブロックは、このスプライトにありません: ' + b.proccode);
      const aid = JSON.parse(pr.mutation.argumentids || '[]'), an = JSON.parse(pr.mutation.argumentnames || '[]');
      argIds = Object.fromEntries(an.map((x, i) => [x, aid[i]]));
      for (const x of Object.keys(b.inputs || {})) if (!Object.hasOwn(argIds, x)) throw new Error('引数がありません: ' + x + '（あるもの: ' + an.join(', ') + '）');
      inner += `<mutation proccode="${xmlEsc(b.proccode)}" argumentids="${xmlEsc(JSON.stringify(aid))}" warp="${xmlEsc(pr.mutation.warp || 'false')}"></mutation>`;
    }
    for (const [k, v] of Object.entries(b.fields || {})) inner += field(k, v);
    for (const [k, v] of Object.entries(b.inputs || {})) {
      if (!argIds && !NAME_OK.test(k)) throw new Error('入力欄の名前が正しくありません: ' + k);
      if (!argIds && /^SUBSTACK/.test(k)) { inner += `<statement name="${k}">${chain(v, depth + 1).xml}</statement>`; continue; }
      let c;
      if (typeof v === 'number') c = `<shadow type="math_number" id="${newId()}"><field name="NUM">${v}</field></shadow>`;
      else if (typeof v === 'string') c = /^#[0-9a-f]{6}$/i.test(v) ? `<shadow type="colour_picker" id="${newId()}"><field name="COLOUR">${v}</field></shadow>` : `<shadow type="text" id="${newId()}"><field name="TEXT">${xmlEsc(v)}</field></shadow>`;
      else if (v && v.menu) { if (!MENU_OPS.test(v.menu)) throw new Error('使えないメニューです: ' + v.menu); c = `<shadow type="${v.menu}" id="${newId()}">${field(String(v.field || k), v.value)}</shadow>`; }
      else {
        if (depth > 20) throw new Error('入れ子が深すぎます。');
        const w = v && v.variable != null ? { opcode: 'data_variable', fields: { VARIABLE: v.variable } } : v, u = argIds ? '' : under(op, k);
        c = (u ? `<shadow type="${u}" id="${newId()}"><field name="${u === 'text' ? 'TEXT' : 'NUM'}"></field></shadow>` : '') + one_(w, depth + 1, '').xml;
      }
      inner += `<value name="${xmlEsc(argIds ? argIds[k] : k)}">${c}</value>`;
    }
    if (nextXml) inner += `<next>${nextXml}</next>`;
    return { id, xml: `<block type="${op}" id="${id}">${inner}</block>` };
  }
  const r = chain(blocks, 0);
  return { ...r, ids };
}
const P = (props, required) => ({ type: 'object', properties: { room_key: { type: 'string', description: '部屋の合言葉（部屋の作った人が、部屋の設定で出せる）' }, ...props }, required: ['room_key', ...required] });
const S = (description) => ({ type: 'string', description });
const AI_TOOLS = [
  { name: 'read_project', description: 'BoostFrogの共同編集の部屋にあるScratch作品を読む。[ ] の中がブロックID。編集する前に必ず読む。', inputSchema: P({ sprite: S('省略すると全部'), offset: { type: 'number', description: '長くて省略されたとき、続きを読む位置' } }, []), annotations: { readOnlyHint: true } },
  { name: 'add_blocks', description: 'スクリプトを追加する。blocks は上から順の配列で、要素は {opcode, inputs?, fields?}。inputs の値は、数・文字列・別のブロック({opcode,...})・変数の値({variable:"名前"})・メニュー({menu:"motion_goto_menu",field:"TO",value:"_random_"})。定義ブロックの呼び出しは {opcode:"procedures_call", proccode, inputs:{引数の名前: 値}}。SUBSTACK / SUBSTACK2 はブロックの配列。fields の VARIABLE / LIST / BROADCAST_OPTION は、今ある名前を書く。', inputSchema: P({ sprite: S('スプライト名か Stage'), blocks: { type: 'array', items: { type: 'object' } }, after: S('このブロックIDの下につなぐ（省略すると新しいスクリプト）'), x: { type: 'number' }, y: { type: 'number' } }, ['sprite', 'blocks']) },
  { name: 'delete_blocks', description: '指定したブロックと、その中・下につながるブロックを削除する。', inputSchema: P({ sprite: S('スプライト名か Stage'), block_id: S('ブロックID') }, ['sprite', 'block_id']), annotations: { destructiveHint: true } },
  { name: 'set_value', description: 'ブロックの入力欄の値や、選択欄を書き換える。', inputSchema: P({ sprite: S('スプライト名か Stage'), block_id: S('ブロックID'), name: S('欄の名前（例 STEPS, VARIABLE）'), value: S('新しい値') }, ['sprite', 'block_id', 'name', 'value']) },
];
