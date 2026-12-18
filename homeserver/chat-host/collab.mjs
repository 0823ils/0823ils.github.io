// 共同編集（みんなで同じScratchプロジェクトのブロックを、リアルタイムに組む部屋）の、中継役。
//   ブロックの操作（Blocklyのイベント）を、部屋の全員に、順番をそろえて配る。ログインは不要（誰でも入れる）。
//   新しく入った人には、すでに部屋にいる人が「いまのプロジェクト（sb3）」を渡す。サーバーは、それを仲介するだけ。
//   API（すべて /api/collab/ の下）:
//     GET  rooms                          -> { rooms:[{id,title,count,names}], max }
//     POST create { title }               -> { id }
//     GET  stream?room&cid&name[&since]   -> SSE。event: hello / join / left / op / snap_req / snap_ready / snap_fail / resync
//     POST snapshot?room&cid&req&seq&own  -> （本文: sb3のバイト列）部屋の人が、新しい人のために、いまの状態を渡す
//     GET  snapshot?req                   -> sb3のバイト列（ヘッダー X-Seq / X-Own / X-Donor）
//     POST op { room, cid, ops:[{ln,t,e}] } -> { ok, seq }   （受け取った順に番号を付けて、全員（本人も）に配る）
//     POST asset?room&cid&key             -> （本文: 画像・音・スプライトのバイト列）部屋の素材置き場に入れる（最大32MB）
//     GET  asset?room&key                 -> 素材のバイト列
//     POST presence { room, cid, p }      -> { ok }   （カーソルの位置・見ているスプライト・選んでいるブロック。記録せず、他の人にだけ配る）
//     POST leave { room, cid }            -> { ok }
//   部屋は、全員がいなくなって30分たつと、消える。メモリだけで持つ（再起動で消える）。
import { randomBytes } from 'node:crypto';

const ID_RE = /^[a-z0-9]{6,16}$/;
const CID_RE = /^[A-Za-z0-9_-]{6,40}$/;
const SNAP_MAX = 64 * 1024 * 1024;
const OP_BODY_MAX = 512 * 1024;
const LOG_MAX = 20000;
const ASSET_MAX = 32 * 1024 * 1024;
const ROOM_ASSETS_MAX = 256 * 1024 * 1024;
const KEY_RE = /^[A-Za-z0-9_.-]{1,90}$/;
const PRES_MAX = 4096;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1e7, Math.min(1e7, Math.round(v * 10) / 10)) : null);
// 受け取った presence を、決まった形だけにそろえる（中身は、そのまま画面に出すので、余計なものは捨てる）
function cleanPres(p) {
  p = p && typeof p === 'object' ? p : {};
  const t = p.t && typeof p.t === 'object' ? { s: p.t.s ? 1 : 0, n: clean(p.t.n, 60) } : null;
  return { t, x: num(p.x), y: num(p.y), sel: p.sel ? clean(p.sel, 80) : '', tab: ['scripts', 'variables', 'costumes', 'sounds'].includes(p.tab) ? p.tab : '' };
}

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);

export function createCollabHub(deps = {}) {
  const env = deps.env || {};
  const now = deps.now || (() => Date.now());
  const maxPeers = Math.max(2, Math.min(20, Number(env.COLLAB_MAX) || 8));
  const maxRooms = Math.max(1, Math.min(200, Number(env.COLLAB_ROOMS) || 30));
  const idleMs = Number(deps.idleMs) || 30 * 60 * 1000;
  const graceMs = Number(deps.graceMs) || 20 * 1000;
  const donorWaitMs = Number(deps.donorWaitMs) || 15 * 1000;
  const rooms = new Map();      // id -> room
  const snaps = new Map();      // req -> { buf, seq, own, donor, room, at }

  const send = (peer, event, data) => {
    if (!peer || !peer.res) return false;
    try { peer.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); return true; } catch { peer.res = null; return false; }
  };
  const live = (room) => [...room.peers.values()].filter(p => p.res);
  const names = (room) => live(room).map(p => ({ cid: p.cid, name: p.name }));
  const toAll = (room, event, data, exceptCid) => { for (const p of live(room)) if (p.cid !== exceptCid) send(p, event, data); };

  function dropPeer(room, cid) {
    const p = room.peers.get(cid);
    if (!p) return;
    room.peers.delete(cid);
    if (p.timer) clearTimeout(p.timer);
    toAll(room, 'left', { cid, name: p.name });
    if (!room.peers.size) room.emptyAt = now();
  }

  // 新しく入った人のために、すでにいる人に、いまの状態を頼む。答えがなければ、次の人に頼む
  function askDonor(room, joiner) {
    const tried = joiner.tried || (joiner.tried = new Set());
    const donors = live(room).filter(p => p.cid !== joiner.cid && !p.needsSnap && !tried.has(p.cid))
      .sort((a, b) => a.joined - b.joined);
    const donor = donors[0];
    if (!donor) { joiner.needsSnap = false; send(joiner, 'snap_fail', {}); return; }
    tried.add(donor.cid);
    const req = randomBytes(8).toString('hex');
    joiner.req = req;
    send(donor, 'snap_req', { req, for: joiner.cid });
    joiner.wait = setTimeout(() => { if (joiner.needsSnap && joiner.req === req) askDonor(room, joiner); }, donorWaitMs);
    if (joiner.wait.unref) joiner.wait.unref();
  }

  const hub = {
    max: maxPeers,
    list() {
      return [...rooms.values()].map(r => ({ id: r.id, title: r.title, count: live(r).length, names: live(r).map(p => p.name).slice(0, 8), at: r.created }))
        .sort((a, b) => b.count - a.count || b.at - a.at);
    },
    create(title) {
      if (rooms.size >= maxRooms) {
        // 空の部屋から、古い順に片付ける
        for (const r of [...rooms.values()].filter(r => !live(r).length).sort((a, b) => a.emptyAt - b.emptyAt)) { rooms.delete(r.id); if (rooms.size < maxRooms) break; }
        if (rooms.size >= maxRooms) { const e = new Error('too_many_rooms'); e.status = 429; throw e; }
      }
      let id; do { id = randomBytes(5).toString('hex'); } while (rooms.has(id));
      rooms.set(id, { id, title: clean(title, 40) || '共同編集', created: now(), emptyAt: now(), seq: 0, logStart: 1, log: [], lastLn: new Map(), peers: new Map(), assets: new Map(), assetBytes: 0 });
      return { id };
    },
    sweep() {
      const t = now();
      for (const r of rooms.values()) {
        for (const p of [...r.peers.values()]) if (!p.res && t - p.gone > graceMs) dropPeer(r, p.cid);
        if (!live(r).length && !r.peers.size && t - r.emptyAt > idleMs) rooms.delete(r.id);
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
        if (sub === 'rooms' && req.method === 'GET') return json(200, { rooms: hub.list(), max: maxPeers });

        if (sub === 'create' && req.method === 'POST') {
          let b = {}; try { b = JSON.parse((await body(4096)).toString() || '{}'); } catch {}
          return json(200, hub.create(b.title));
        }

        if (sub === 'stream' && req.method === 'GET') {
          const room = roomOf(url.searchParams.get('room'));
          const cid = url.searchParams.get('cid') || '';
          if (!room) return json(404, { error: 'no_room' });
          if (!CID_RE.test(cid)) return json(400, { error: 'bad_cid' });
          const name = clean(url.searchParams.get('name'), 20) || 'ゲスト';
          const since = Number(url.searchParams.get('since'));
          const resumed = Number.isFinite(since) && since >= 0 && url.searchParams.has('since');
          let peer = room.peers.get(cid);
          if (!peer && live(room).length >= maxPeers) return json(409, { error: 'full' });
          res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
          res.write('retry: 3000\n\n');
          const isNew = !peer;
          if (peer) { if (peer.res) { try { peer.res.end(); } catch {} } if (peer.timer) clearTimeout(peer.timer); peer.res = res; peer.name = name; peer.gone = 0; }
          else { peer = { cid, name, res, joined: now(), gone: 0, needsSnap: false }; room.peers.set(cid, peer); }
          room.emptyAt = now();
          const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 20000);
          req.on('close', () => {
            clearInterval(ping);
            if (peer.res === res) { peer.res = null; peer.gone = now(); peer.timer = setTimeout(() => { if (!peer.res) dropPeer(room, cid); }, graceMs + 500); if (peer.timer.unref) peer.timer.unref(); }
          });
          const others = live(room).filter(p => p.cid !== cid);
          if (resumed && !isNew) {
            // つなぎ直し: 取りこぼした分だけ送る（ログに残っていなければ、読み込み直してもらう）
            if (since + 1 < room.logStart && since < room.seq) { send(peer, 'resync', {}); }
            else {
              send(peer, 'hello', { seq: room.seq, peers: names(room), title: room.title, first: false, resumed: true, max: maxPeers });
              for (const o of room.log) if (o.seq > since) send(peer, 'op', o);
            }
            return true;
          }
          const needs = others.length > 0;
          send(peer, 'hello', { seq: room.seq, peers: names(room), title: room.title, first: !needs, resumed: false, max: maxPeers });
          toAll(room, 'join', { cid, name }, cid);
          for (const o of others) if (o.pres) send(peer, 'presence', { cid: o.cid, name: o.name, ...o.pres });
          if (needs) { peer.needsSnap = true; askDonor(room, peer); }
          return true;
        }

        if (sub === 'snapshot' && req.method === 'POST') {
          const room = roomOf(url.searchParams.get('room'));
          const cid = url.searchParams.get('cid') || '', reqId = url.searchParams.get('req') || '';
          if (!room || !CID_RE.test(cid) || !/^[a-f0-9]{16}$/.test(reqId)) return json(400, { error: 'bad_request' });
          const joiner = [...room.peers.values()].find(p => p.req === reqId && p.needsSnap);
          const buf = await body(SNAP_MAX);
          if (!joiner || !room.peers.has(cid)) return json(410, { error: 'gone' });
          const seq = Number(url.searchParams.get('seq')), own = Number(url.searchParams.get('own'));
          if (!Number.isFinite(seq) || !Number.isFinite(own) || !buf.length) return json(400, { error: 'bad_snapshot' });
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
          const ops = Array.isArray(b.ops) ? b.ops.slice(0, 200) : [];
          const last = room.lastLn.get(cid) || 0;
          for (const o of ops) {
            const ln = Number(o && o.ln);
            if (!Number.isFinite(ln) || ln <= (room.lastLn.get(cid) || 0) || !o.e || typeof o.e !== 'object') continue;   // 再送の重複は捨てる
            room.lastLn.set(cid, ln);
            const rec = { seq: ++room.seq, cid, ln, t: o.t, e: o.e };
            room.log.push(rec);
            toAll(room, 'op', rec);
          }
          if (room.log.length > LOG_MAX) { const cut = room.log.length - LOG_MAX; room.log.splice(0, cut); room.logStart = room.log[0].seq; }
          peer.seen = now(); room.emptyAt = now();
          return json(200, { ok: true, seq: room.seq, dup: !ops.length || room.lastLn.get(cid) === last });
        }

        if (sub === 'presence' && req.method === 'POST') {
          let b; try { b = JSON.parse((await body(PRES_MAX)).toString()); } catch { return json(400, { error: 'bad_json' }); }
          const room = roomOf(b && b.room);
          const peer = room && room.peers.get(String(b.cid || ''));
          if (!peer) return json(403, { error: 'not_in_room' });
          peer.pres = cleanPres(b.p); peer.seen = now();
          toAll(room, 'presence', { cid: peer.cid, name: peer.name, ...peer.pres }, peer.cid);
          return json(200, { ok: true });
        }

        if (sub === 'asset' && req.method === 'POST') {
          const room = roomOf(url.searchParams.get('room'));
          const cid = url.searchParams.get('cid') || '', key = url.searchParams.get('key') || '';
          if (!room || !CID_RE.test(cid) || !KEY_RE.test(key)) return json(400, { error: 'bad_request' });
          if (!room.peers.has(cid)) { for await (const _ of req) { /* 読み捨て */ } return json(403, { error: 'not_in_room' }); }
          if (room.assets.has(key)) { for await (const _ of req) { /* すでにある */ } return json(200, { ok: true, dup: true }); }
          const buf = await body(ASSET_MAX);
          if (room.assetBytes + buf.length > ROOM_ASSETS_MAX) return json(413, { error: 'room_full' });
          room.assets.set(key, buf); room.assetBytes += buf.length;
          return json(200, { ok: true });
        }

        if (sub === 'asset' && req.method === 'GET') {
          const room = roomOf(url.searchParams.get('room')), key = url.searchParams.get('key') || '';
          const buf = room && KEY_RE.test(key) ? room.assets.get(key) : null;
          if (!buf) return json(404, { error: 'no_asset' });
          res.writeHead(200, { ...cors, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=3600', 'Content-Length': buf.length });
          res.end(buf);
          return true;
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
  const timer = setInterval(() => hub.sweep(), 10000);
  if (timer.unref) timer.unref();
  return hub;
}
