// 共同編集の部屋のチャット・通話では、通知（ベル・端末への通知・通話開始の通知）を出さないようにする。
// 使い方（そのあと再起動）:  node patch_collab_nonotify.mjs ~/Downloads/twc-chat-host
// 変更: worker/index.js（返信・メンションの通知を作らない）と server.mjs（通話の通知を送らない）。控えは .bak-nonotify。何度流しても安全。
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '.');
const RE = '/^co[a-z0-9]{6,16}$/';
const edits = [
  ['worker/index.js', "  targets.delete(me);\n", "  targets.delete(me);\n  if (" + RE + ".test(room)) targets.clear();   // 共同編集のチャットは、通知しない\n"],
  ['server.mjs', "if (!env.HOME_SECRET || !srv.workerFetch) return;", "if (!env.HOME_SECRET || !srv.workerFetch || " + RE + ".test(room)) return;"],
];
let bad = 0;
for (const [file, from, to] of edits) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) { console.error('ありません:', p); bad++; continue; }
  const s = fs.readFileSync(p, 'utf8');
  if (s.includes(to)) { console.log(file + ': すでに変更済み'); continue; }
  if (!s.includes(from)) { console.error(file + ': 変更する場所が見つかりません → ' + from.trim().slice(0, 50)); bad++; continue; }
  if (!fs.existsSync(p + '.bak-nonotify')) fs.copyFileSync(p, p + '.bak-nonotify');
  fs.writeFileSync(p, s.replace(from, to));
  console.log(file + ': 変更しました');
}
console.log(bad ? '\n一部できませんでした。上の表示を教えてください。' : '\nできました。再起動してください:\n  launchctl unload ~/Library/LaunchAgents/com.twc.chathost.plist; launchctl load ~/Library/LaunchAgents/com.twc.chathost.plist');
process.exit(bad ? 1 : 0);
