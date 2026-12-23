// 共同編集（みんなでブロックを組む部屋）を、いまのチャットサーバーに足す。
// 使い方（サーバーを止める必要はありません。足したあと、再起動します）:  node apply_collab.mjs ~/Downloads/twc-chat-host
// server.mjs は「.bak-collab」に控えを残し、決まった場所に数行足すだけです。何度実行しても、二重には足しません。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[2] || '.');
const f = p => path.join(root, p);
if (!fs.existsSync(f('server.mjs'))) { console.error('server.mjs がありません。フォルダを確認してください:', root); process.exit(1); }

fs.copyFileSync(path.join(here, 'collab.mjs'), f('collab.mjs'));
fs.copyFileSync(path.join(here, 'collab-ai.mjs'), f('collab-ai.mjs'));
console.log('collab.mjs: 入れました（新しい版）');

let sv = fs.readFileSync(f('server.mjs'), 'utf8');
if (sv.includes('createCollabHub')) { console.log('server.mjs: すでに変更済み'); process.exit(0); }
function swap(s, a, b, what) {
  if (!s.includes(a)) { console.error('見つかりません:', what, '\n→ ファイルが想定と違います。変更せずに止めます。'); process.exit(1); }
  return s.replace(a, () => b);
}
sv = swap(sv, "import { createCallHub } from './call.mjs';", "import { createCallHub } from './call.mjs';\nimport { createCollabHub } from './collab.mjs';", 'import createCallHub');
sv = swap(sv, '  call.start();\n', '  call.start();\n  const collab = createCollabHub({ env });   // 共同編集（ブロックの同時編集）\n', 'call.start()');
sv = swap(sv, "      if (url.pathname.startsWith('/api/chat/call/') && req.method !== 'OPTIONS') {",
  "      if (url.pathname.startsWith('/api/collab/')) {\n        if (await collab.handle(req, res, url, origin, { cors })) return;\n      }\n      if (url.pathname.startsWith('/api/chat/call/') && req.method !== 'OPTIONS') {", 'call route');
sv = swap(sv, "  srv.on('close', () => call.close());", "  srv.on('close', () => { call.close(); collab.close(); });", 'srv close');
fs.copyFileSync(f('server.mjs'), f('server.mjs.bak-collab'));
fs.writeFileSync(f('server.mjs'), sv);
console.log('server.mjs: 変更しました（控え: server.mjs.bak-collab）');
