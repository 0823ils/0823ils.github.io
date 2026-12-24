// チャットのリアクションに、付けた人の名前を添える（だれがリアクションしたか分かるようにする）。
// 使い方（そのあと再起動）:  node patch_react_names.mjs ~/Downloads/twc-chat-host
// 変更するのは worker/index.js だけ。控えは .bak-reactnames。何度流しても安全。合わなければ、何も変えずに止まる。
import fs from 'node:fs';
import path from 'node:path';
const arg = process.argv[2] || '.';
const p = arg.endsWith('.js') ? arg : path.join(path.resolve(arg), 'worker/index.js');
if (!fs.existsSync(p)) { console.error('ありません:', p); process.exit(1); }
let s = fs.readFileSync(p, 'utf8');
if (s.includes('REACT_NAMES_V1')) { console.log('すでに変更済み'); process.exit(0); }
const bad = [];
function rep(a, b, what) { const c = s.split(a).length - 1; if (c !== 1) { bad.push(`${what}（${c}か所）`); return; } s = s.replace(a, () => b); }

// 名前の列がなければ足す。今までの分は、チャットの発言・評価に残っている名前で埋める
rep(`      const r = await env.DB.prepare('PRAGMA table_info(chat_reactions)').all();
      reactHasUsername = (r.results || []).some((c) => c.name === 'username');`,
`      const r = await env.DB.prepare('PRAGMA table_info(chat_reactions)').all();
      reactHasUsername = (r.results || []).some((c) => c.name === 'username');
      if (!reactHasUsername) {   // REACT_NAMES_V1
        await env.DB.prepare("ALTER TABLE chat_reactions ADD COLUMN username TEXT NOT NULL DEFAULT ''").run();
        reactHasUsername = true;
        await env.DB.prepare("UPDATE chat_reactions SET username = COALESCE((SELECT m.username FROM chat_messages m WHERE m.user_id = chat_reactions.user_id ORDER BY m.id DESC LIMIT 1), (SELECT t.username FROM ratings t WHERE t.user_id = chat_reactions.user_id LIMIT 1), '') WHERE username = ''").run();
      }`, '名前の列');
rep(`push({ e: r.emoji, n: Number(r.n), me: Number(r.me) > 0 });
  return out;`,
`push({ e: r.emoji, n: Number(r.n), me: Number(r.me) > 0 });
  if (rows.results.length && await reactionsHaveUsername(env)) {   // u: 付けた人（早い順に [ID, 名前]。1つの絵文字につき50人まで）
    const who = await env.DB.prepare(
      \`SELECT message_id, emoji, user_id, username FROM chat_reactions WHERE message_id IN (\${list.map(() => '?').join(',')}) ORDER BY created_at, user_id LIMIT 5000\`
    ).bind(...list).all();
    for (const w of who.results) {
      const x = (out[w.message_id] || []).find((y) => y.e === w.emoji);
      if (x && w.username && (x.u || (x.u = [])).length < 50) x.u.push([w.user_id, w.username]);
    }
  }
  return out;`, 'リアクションの一覧');
if (bad.length) { console.error('変更する場所が合いません。何も変えていません:\n  ' + bad.join('\n  ')); process.exit(1); }
if (!process.argv.includes('--nobak')) fs.copyFileSync(p, p + '.bak-reactnames');
fs.writeFileSync(p, s);
console.log('できました（サーバーの再起動で反映されます）');
