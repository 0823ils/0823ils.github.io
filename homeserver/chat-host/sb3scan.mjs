// 置いてあるSB3が、詰めるとどれだけ小さくなるかを調べる。読むだけで、作品には何も書かない。
// collab.mjs が、起動の少しあとに1回だけ、別のプログラムとして動かす: node --max-old-space-size=350 sb3scan.mjs <部屋のフォルダ> <結果のファイル> <調べる番号>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
try { os.setPriority(19); } catch {}
try { fs.writeFileSync('/proc/self/oom_score_adj', '1000'); } catch {}   // もしメモリが足りなくなったら、本体ではなく、こちらが先に止まる
const PK = (await import('./sb3pack.mjs')).default, [, , dir, out, ver] = process.argv, FREE = (Number(process.env.SCAN_FREE_MB) || 200) * 1048576;   // 要る空き: 200MB + project.json の13倍(32MBの作品で、最大490MB使った)
const kinds = { now: '今の作品', plain: '詰める前の控え', backup: 'バックアップ' }, R = { v: Number(ver), state: 'run', at: Date.now(), rooms: 0, kinds: {} }, sleep = (ms) => new Promise(f => setTimeout(f, ms));
for (const k in kinds) R.kinds[k] = { name: kinds[k], files: 0, bytes: 0, can: 0, before: 0, after: 0, packed: 0, small: 0, big: 0, busy: 0, bad: 0 };
const save = () => { const t = out + '.tmp'; fs.writeFileSync(t, JSON.stringify(R)); fs.renameSync(t, out); };
// 中身を読み込む前に、ZIPの目次だけを見る
function peek(file, size) {
  const fd = fs.openSync(file, 'r'); try {
    const n = Math.min(size, 65557 + 22), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, size - n); let e = n - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('ZIPではない');
    const c = Buffer.alloc(b.readUInt32LE(e + 12)); fs.readSync(fd, c, 0, c.length, b.readUInt32LE(e + 16)); const o = { packed: false, comp: 0, raw: 0 };
    for (let p = 0; p + 46 <= c.length;) { const l = c.readUInt16LE(p + 28), name = c.toString('utf8', p + 46, p + 46 + l); if (name === PK.INFO) o.packed = true; if (name === 'project.json') { o.comp = c.readUInt32LE(p + 20); o.raw = c.readUInt32LE(p + 24); } p += 46 + l + c.readUInt16LE(p + 30) + c.readUInt16LE(p + 32); } return o;
  } finally { fs.closeSync(fd); }
}
async function one(k, file) {
  const r = R.kinds[k]; let size; try { size = fs.statSync(file).size; } catch { return; } r.files++; r.bytes += size;
  try {
    const p = peek(file, size); if (p.packed) { r.packed++; return; } if (p.comp < 200000) { r.small++; return; } if (size > 60e6 || p.raw > 45e6) { r.big++; return; }
    for (let i = 0; os.freemem() < FREE + p.raw * 13; i++) { if (i >= 10) { r.busy++; return; } await sleep(Number(process.env.SCAN_WAIT) || 6000); }
    const q = await PK.pack(fs.readFileSync(file)); if (q) { r.can++; r.before += size; r.after += q.length; } else r.small++;   // pack は、元に戻して1バイトずつ比べている
  } catch { r.bad++; }
  save(); await sleep(300);
}
save();
for (const id of fs.readdirSync(dir)) {
  const d = path.join(dir, id); if (!/^[a-z0-9]{6,16}$/.test(id) || !fs.existsSync(path.join(d, 'meta.json'))) continue; R.rooms++;
  await one('now', path.join(d, 'snap.sb3')); await one('plain', path.join(d, 'snap-plain.sb3'));
  let l = []; try { l = fs.readdirSync(path.join(d, 'backups')).filter(f => /^\d+\.sb3$/.test(f)); } catch {} for (const f of l) await one('backup', path.join(d, 'backups', f));
}
R.state = 'done'; R.sec = Math.round((Date.now() - R.at) / 1000); save();
