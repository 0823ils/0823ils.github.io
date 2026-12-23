// 組み立てたアプリを本当に起動して、画面が出るか・保存できるか・新しい版を取り込めるかを確かめる
import { _electron } from 'playwright'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const exe = process.argv[2], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-')), out = path.join(dir, 'テスト.sb3');
const go = (a = []) => _electron.launch({ executablePath: exe, args: ['--user-data-dir=' + path.join(dir, 'ud'), '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', ...(process.platform === 'darwin' && process.arch === 'x64' ? ['--use-gl=angle', '--use-angle=swiftshader'] : []), ...a], timeout: 90000 });
let app = await go(), w = await app.firstWindow(); w.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
w.on('console', (m) => { if (m.type() === 'error') console.log('CON', m.text().slice(0, 300)); });
await w.waitForFunction(() => document.readyState === 'complete' && window.__twLoadProject, null, { timeout: 90000 });
// WebGL のない組み立て機では作品を動かせないので、開く・終了・取り込みだけを確かめる
const gl = await w.evaluate(() => !!document.createElement('canvas').getContext('webgl')); console.log('WebGL', gl, 'アプリ', await w.evaluate(() => window.__bfApp));
if (gl) {
await w.waitForFunction(() => window.__scaf?.vm?.runtime?.targets?.length > 1, null, { timeout: 180000 }).catch(async (e) => {
  console.log('状態', await w.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'); return [location.href, document.readyState, !!window.__scaf, 'webgl ' + !!g, document.body.innerText.slice(0, 400)].join(' | '); }).catch(String));
  await w.screenshot({ path: 'smoke.png' }).catch(() => {}); throw e;
});
await w.evaluate(() => __twOpenInspector()); await w.waitForFunction(() => window.__inspWS && window.__twSaveSb3, null, { timeout: 90000 });
await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, out);
await w.evaluate(() => __twSaveSb3('overwrite')); console.log('保存', fs.statSync(out).size);
console.log('API', await w.evaluate(async () => { try { return (await fetch('https://twc-api.twc-scratch.workers.dev/')).status; } catch (e) { return String(e); } }));
}
// 共同編集: サイトの画面が中で開き、サイトのAPIと通信でき、ログイン情報の置き場が使えるか
await w.evaluate(() => __bfCoEdit()); let fr = null; for (let i = 0; i < 40 && !fr; i++) { await w.waitForTimeout(1000); fr = w.frames().find((f) => f.url().startsWith('https://0823ils.github.io/')); }
if (!fr) { console.log('共同編集 開けない'); process.exit(1); }
await fr.waitForSelector('#un', { timeout: 60000 }); console.log('ログイン', (await fr.innerText('main')).slice(0, 30).replace(/\n/g, ' '));
await w.screenshot({ path: 'smoke-login.png' });
await fr.evaluate(() => { localStorage.setItem('twc_user', JSON.stringify({ username: 'boostfrog-smoke', id: 0, token: 'x', expires_at: Date.now() + 6e4 })); location.reload(); }).catch(() => {});
await w.waitForTimeout(6000); fr = w.frames().find((f) => f.url().includes('/app/co/')); await fr.waitForFunction(() => document.querySelector('#rooms .room,#rooms .empty') && !/読み込んで|Loading/.test(document.getElementById('rooms').innerText), null, { timeout: 60000 });
console.log('部屋の一覧', (await fr.innerText('#rooms')).slice(0, 30).replace(/\n/g, ' ')); await fr.evaluate(() => localStorage.removeItem('twc_user'));
await w.waitForTimeout(3000); await w.screenshot({ path: 'smoke.png' }); await fr.evaluate(() => document.getElementById('back').click()); await w.waitForTimeout(500); console.log('戻る', await w.evaluate(() => !document.getElementById('bf-co')));
await w.waitForTimeout(12000);
await app.evaluate(({ app }) => app.quit()).catch(() => {}); await new Promise((r) => setTimeout(r, 5000));
const got = fs.existsSync(path.join(dir, 'ud/web/index.html')); console.log('終了と取り込み', got ? fs.readdirSync(path.join(dir, 'ud/web')).join() : 'なし');
if (!got) process.exit(1); if (!gl) process.exit(0);
app = await go([out]); w = await app.firstWindow(); await w.waitForFunction(() => window.__twSaveHandle, null, { timeout: 90000 }); console.log('ファイルを渡して起動', await w.evaluate(() => __twSaveHandle.name));
process.exit(0);
