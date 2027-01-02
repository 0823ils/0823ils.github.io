// 自分で書いた画面の部品に、絵文字を入れない: node tests/no_emoji.mjs
// 絵はSVGで描く。チャットのリアクションなど、絵文字そのものを扱う index.html は対象にしない
import { readFileSync } from 'node:fs';
const files = ['docs/assets/discover.js', 'docs/assets/discover.css', 'docs/assets/aspects.js', 'docs/assets/genre-rules.js', 'docs/terms.html', 'homeserver/chat-host/progress-nudge.mjs', 'homeserver/chat-host/duel.mjs'];
let bad = 0;
for (const f of files) readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
  const m = l.match(/\p{Extended_Pictographic}|\uFE0F|[\u{1F1E6}-\u{1F1FF}]/gu);
  if (m) { bad++; console.error(`${f}:${i + 1}: U+${m[0].codePointAt(0).toString(16)}`); }
});
if (bad) process.exit(1);
console.log('PASS no emoji');
