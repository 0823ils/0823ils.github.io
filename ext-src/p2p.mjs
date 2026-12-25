// 拡張機能「通信（P2P）」。同じ部屋に入った人どうしを直接つなぐ。
// 相手を見つけるのは Trystero（MIT、https://github.com/dmotz/trystero）と、だれでも使える公開サーバー（Nostr）。自前のサーバーは使わない。
// 作り直し方: npm i trystero@0.27.0 esbuild のあと、npx esbuild ext-src/p2p.mjs --bundle --minify --format=iife --charset=utf8 --legal-comments=none --outfile=docs/boostfrog/ext/p2p.js（先頭の説明は build-p2p.sh が付ける）
import { joinRoom, scale } from 'trystero';

(function (Scratch) {
  'use strict';
  if (!Scratch.extensions.unsandboxed) throw new Error('「隔離せずに実行」で読み込んでください');
  const vm = Scratch.vm, rt = vm.runtime, B = Scratch.BlockType, A = Scratch.ArgumentType;
  const APP = 'boostfrog-p2p-1', ALONE = 7000, SETTLE = 1500;   // だれもいないと決めるまでの時間／最後の人が見つかってから番号を決めるまでの時間
  const text = v => String(v == null ? '' : v), plain = v => typeof v === 'number' && Number.isFinite(v) || typeof v === 'boolean' ? v : text(v), whole = v => Math.floor(Number(v)) || 0;
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(3)), b => b.toString(16).padStart(2, '0')).join('');

  let net = null, state = '切断', allowed = false, asking = null, stopT = 0, joining = null;
  // net = { name, room, act, id, me, since, peers: Map(ID -> 相手), byNo: Map(番号 -> 相手) }
  let mine = new Map(), inbox = [], now = null, enter = '', leave = '';

  /* 相手にIPアドレスが伝わるので、つなぐ前に、遊ぶ人に確かめる（ページを開いている間に1回） */
  function consent() {
    if (allowed) return Promise.resolve(true);
    return asking || (asking = new Promise(done => {
      const d = document.createElement('dialog'), end = ok => { asking = null; allowed = ok; try { d.close(); } catch (_) {} d.remove(); done(ok); };
      d.style.cssText = 'max-width:340px;box-sizing:border-box;padding:20px;border:0;border-radius:14px;background:#fff;color:#1d2a24;font:15px/1.6 system-ui,"Hiragino Sans",sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35)';
      const p = document.createElement('p'), r = document.createElement('div'); p.style.margin = '0 0 16px'; r.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
      p.textContent = 'ほかの人と直接つながります。同じ部屋の人に、あなたのIPアドレスが伝わります。';
      [['やめる', false, 'background:#e8efeb;color:#1d2a24'], ['つなぐ', true, 'background:#17955a;color:#fff']].forEach(([t, ok, c]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.style.cssText = 'border:0;border-radius:9px;padding:9px 18px;font:700 14px system-ui;cursor:pointer;' + c; b.onclick = () => end(ok); r.appendChild(b); });
      for (const t of ['keydown', 'keyup', 'keypress', 'pointerdown', 'mousedown']) d.addEventListener(t, e => e.stopPropagation());
      d.addEventListener('cancel', e => { e.preventDefault(); end(false); }); d.append(p, r); (document.fullscreenElement || document.body).appendChild(d); d.showModal();
    }));
  }
  const hat = (op, set) => { let l; try { l = rt.startHats('twcp2p_' + op); } catch (_) {} if (l && set) for (const t of l) t.__p2p = set; };

  /* 番号。まとめ役のサーバーがいないので、空いている一番小さい番号を自分で選び、重なったら、長くいる人が残る */
  const hello = n => ['n', n.me, n.me ? Date.now() - n.since : 0];
  function index(n) { n.byNo = new Map(); for (const p of n.peers.values()) if (p.no && !n.byNo.has(p.no)) n.byNo.set(p.no, p); }
  function pick(n) { let k = 1; while (n.byNo.has(k)) k++; n.me = k; n.since = Date.now(); for (const p of n.peers.values()) p.send.push(hello(n)); }
  function number(n, p, no, age) {
    if (!Number.isInteger(no) || no < 1) return; const was = p.no; p.no = no;
    if (n.me === no) { const d = Date.now() - n.since - (Number(age) || 0); index(n); if (Math.abs(d) > 1500 ? d < 0 : n.id > p.id) pick(n); else p.send.push(hello(n)); }
    index(n); if (!was) { enter = no; hat('whenEnter'); }
  }
  function got(n, p, list) {
    if (!Array.isArray(list)) return;
    for (const m of list) {
      if (!Array.isArray(m)) continue;
      if (m[0] === 'v') p.vals.set(text(m[1]), plain(m[2])); else if (m[0] === 'm') inbox.push({ p, name: text(m[1]), data: plain(m[2]) }); else if (m[0] === 'n') number(n, p, m[1], m[2]);
    }
  }
  function open(name) {
    const n = net = { name, me: 0, since: 0, id: '', peers: new Map(), byNo: new Map() }, relays = typeof __RELAYS__ === 'undefined' ? {} : { relayConfig: { urls: __RELAYS__ } };
    state = '接続中';
    n.room = joinRoom({ appId: APP, identity: 'none', maxReceiveBytes: 1024 ** 3, use: [scale()], ...relays }, name); n.act = n.room.makeAction('b');
    return joining = new Promise(done => {
      let t = 0; const ready = () => { if (n.me) return; if (n === net) { index(n); pick(n); state = '接続'; flush(); } done(); }, wait = ms => { if (!n.me) { clearTimeout(t); t = setTimeout(ready, ms); } }; n.stop = () => { clearTimeout(t); done(); };
      wait(ALONE);
      n.room.getSelf().then(s => { n.id = s.peerId; }).catch(() => {});
      n.room.onPeerJoin(c => { if (n !== net || n.peers.has(c.peerId)) return; n.peers.set(c.peerId, { id: c.peerId, no: 0, vals: new Map(), send: n.me ? [hello(n)] : [], keys: new Set(mine.keys()), busy: false, ms: '' }); wait(SETTLE); });
      n.room.onPeerLeave(c => { const p = n.peers.get(c.peerId); if (!p) return; p.gone = true; n.peers.delete(c.peerId); index(n); if (n === net && p.no) { leave = p.no; hat('whenLeave'); } });
      n.room.onError(e => { console.warn('[p2p]', e.code, e.message); });
      n.act.onMessage((d, c) => { const p = n.peers.get(c.peerId); if (p && n === net) got(n, p, d); });
      n.beat = setInterval(() => { for (const p of n.peers.values()) { if (n.me) p.send.push(hello(n)); if (!p.pinging) { p.pinging = true; n.room.ping(p.id).then(v => { p.ms = Math.round(v); }, () => {}).then(() => { p.pinging = false; }); } } flush(); }, 3000);
    });
  }
  function quit() {
    clearTimeout(stopT); const n = net; net = null; state = '切断'; inbox = []; joining = null;
    if (n) { clearInterval(n.beat); n.stop(); Promise.resolve(n.room.leave()).catch(() => {}); }
  }
  /* たまった分を、1コマに1回、まとめて送る。前の分が送り終わっていない相手には、次に回す（共有の値は、最新のものだけが届く） */
  function flush() {
    const n = net; if (!n) return;
    for (const p of n.peers.values()) {
      if (p.busy || !p.keys.size && !p.send.length) continue;
      const l = p.send; p.send = []; for (const k of p.keys) if (mine.has(k)) l.push(['v', k, mine.get(k)]); p.keys.clear(); if (!l.length) continue;
      p.busy = true; n.act.send(l, { target: p.id }).catch(e => { if (!p.gone) console.warn('[p2p]', e && e.message); }).then(() => { p.busy = false; });
    }
  }
  /* 届いたメッセージは、1コマに、同じ名前のものを1つずつ渡す（前の処理が終わっていなければ、終わるのを待つ） */
  function deliver() {
    if (!inbox.length) return; const skip = new Set(), rest = [];
    for (const t of rt.threads) if (t.__p2p && t.status !== 4 && !t.isKilled) skip.add(t.__p2p.name);
    const l = inbox; inbox = rest; for (const m of l) { if (skip.has(m.name)) { rest.push(m); continue; } skip.add(m.name); now = m; hat('whenMessage', m); }
  }
  rt.on('BEFORE_EXECUTE', deliver); rt.on('AFTER_EXECUTE', flush);
  rt.on('PROJECT_STOP_ALL', () => { inbox = []; clearTimeout(stopT); if (net) stopT = setTimeout(quit, 1500); });   // 旗を押し直して、同じ部屋に入るときは、つないだまま
  rt.on('PROJECT_LOADED', () => { quit(); mine = new Map(); });
  window.addEventListener('pagehide', quit);

  const at = v => net && net.byNo.get(whole(v)), self = v => !!net && !!net.me && whole(v) === net.me, cur = u => u && u.thread && u.thread.__p2p || now;
  class P2P {
    getInfo() {
      const S = (d, m) => Object.assign({ type: A.STRING, defaultValue: d }, m ? { menu: m } : {}), N = { type: A.NUMBER, defaultValue: 1 };
      return {
        id: 'twcp2p', name: '通信（P2P）', color1: '#2f7f86', color2: '#276b71', color3: '#1f575c',
        blocks: [
          { opcode: 'join', blockType: B.COMMAND, text: '部屋 [ROOM] に入る', arguments: { ROOM: S('へや-' + rnd) } },   // ほかの作品と、部屋の名前が重ならないように
          { opcode: 'leave', blockType: B.COMMAND, text: '部屋から出る' },
          { opcode: 'state', blockType: B.REPORTER, text: '通信の状態' },
          '---',
          { opcode: 'myNumber', blockType: B.REPORTER, text: '自分の番号' },
          { opcode: 'count', blockType: B.REPORTER, text: '部屋の人数' },
          { opcode: 'lastNumber', blockType: B.REPORTER, text: '一番大きい番号' },
          { opcode: 'has', blockType: B.BOOLEAN, text: '[N] 番の人がいる', arguments: { N } },
          { opcode: 'isHost', blockType: B.BOOLEAN, text: '自分が親（一番小さい番号）' },
          { opcode: 'delay', blockType: B.REPORTER, text: '[N] 番の人との遅れ（ミリ秒）', arguments: { N } },
          '---',
          { opcode: 'share', blockType: B.COMMAND, text: '自分の [KEY] を [VALUE] にして共有する', arguments: { KEY: S('x'), VALUE: S('0') } },
          { opcode: 'peerValue', blockType: B.REPORTER, text: '[N] 番の人の [KEY]', arguments: { N, KEY: S('x') } },
          '---',
          { opcode: 'send', blockType: B.COMMAND, text: '[NAME] [DATA] を [TO] に送る', arguments: { NAME: S('こうげき'), DATA: S('10'), TO: S('全員', 'to') } },
          { opcode: 'whenMessage', blockType: B.HAT, text: '[NAME] が届いたとき', isEdgeActivated: false, arguments: { NAME: S('こうげき') } },
          { opcode: 'data', blockType: B.REPORTER, text: '届いた内容', disableMonitor: true },
          { opcode: 'from', blockType: B.REPORTER, text: '送った人の番号', disableMonitor: true },
          '---',
          { opcode: 'whenEnter', blockType: B.EVENT, text: 'だれかが入ったとき', isEdgeActivated: false },
          { opcode: 'whenLeave', blockType: B.EVENT, text: 'だれかが出たとき', isEdgeActivated: false },
          { opcode: 'entered', blockType: B.REPORTER, text: '最後に入った人の番号' },
          { opcode: 'left', blockType: B.REPORTER, text: '最後に出た人の番号' }
        ],
        menus: { to: { acceptReporters: true, items: ['全員', '1', '2', '3', '4', '5', '6', '7', '8'] } }
      };
    }
    async join(a) {
      const name = text(a.ROOM).trim(); clearTimeout(stopT); if (!name) return;
      if (net && net.name === name) return void await joining;
      quit(); if (typeof RTCPeerConnection === 'undefined') { state = '失敗'; return; }
      const k = this.k = {}; if (!(await consent())) { state = '断られました'; return; } if (k !== this.k) return;
      try { await open(name); } catch (e) { console.warn('[p2p]', e); quit(); state = '失敗'; }
    }
    leave() { this.k = null; quit(); }
    state() { return state; }
    myNumber() { return net ? net.me : 0; }
    count() { return net && net.me ? 1 + net.byNo.size : 0; }
    lastNumber() { return net && net.me ? Math.max(net.me, ...net.byNo.keys()) : 0; }
    has(a) { return self(a.N) || !!at(a.N); }
    isHost() { return !!net && !!net.me && [...net.byNo.keys()].every(k => k > net.me); }
    delay(a) { return self(a.N) ? 0 : at(a.N) ? at(a.N).ms : ''; }
    share(a) { const k = text(a.KEY), v = plain(a.VALUE); if (mine.has(k) && mine.get(k) === v) return; mine.set(k, v); if (net) for (const p of net.peers.values()) p.keys.add(k); }
    peerValue(a) { const k = text(a.KEY), p = at(a.N), v = self(a.N) ? mine.get(k) : p && p.vals.get(k); return v == null ? '' : v; }
    send(a) { if (!net) return; const all = text(a.TO) === '全員', m = ['m', text(a.NAME), plain(a.DATA)]; for (const p of all ? net.peers.values() : [at(a.TO)]) if (p) p.send.push(m); }
    whenMessage(a) { return !!now && text(a.NAME) === now.name; }
    data(a, u) { const m = cur(u); return m ? m.data : ''; }
    from(a, u) { const m = cur(u); return m ? m.p.no || '' : ''; }
    entered() { return enter; }
    left() { return leave; }
  }
  Scratch.extensions.register(new P2P());
})(Scratch);
