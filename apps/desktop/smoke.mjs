// 組み立てたアプリを本当に起動して、画面が出るか・保存できるか・新しい版を取り込めるかを確かめる
import { _electron } from 'playwright'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const exe = process.argv[2], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-')), out = path.join(dir, 'テスト.sb3');
const go = (a = []) => _electron.launch({ executablePath: exe, args: ['--user-data-dir=' + path.join(dir, 'ud'), '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', ...(process.platform === 'darwin' && process.arch === 'x64' ? ['--use-gl=angle', '--use-angle=swiftshader'] : []), ...a], timeout: 90000 });
let app = await go(), w = await app.firstWindow(); w.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)));
w.on('console', (m) => { if (m.type() === 'error') console.log('CON', m.text().slice(0, 300)); });
await w.waitForFunction(() => window.__scaf?.vm?.runtime?.targets?.length > 1, null, { timeout: 180000 }).catch(async (e) => {
  console.log('状態', await w.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'); return [location.href, document.readyState, !!window.__scaf, 'webgl ' + !!g, document.body.innerText.slice(0, 400)].join(' | '); }).catch(String));
  await w.screenshot({ path: 'smoke.png' }).catch(() => {}); throw e;
});
await w.evaluate(() => __twOpenInspector()); await w.waitForFunction(() => window.__inspWS && window.__twSaveSb3, null, { timeout: 90000 });
await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, out);
await w.evaluate(() => __twSaveSb3('overwrite')); console.log('保存', fs.statSync(out).size);
console.log('API', await w.evaluate(async () => { try { return (await fetch('https://twc-api.twc-scratch.workers.dev/')).status; } catch (e) { return String(e); } }));
await w.waitForTimeout(15000); await w.screenshot({ path: 'smoke.png' });
await app.evaluate(({ app }) => app.quit()).catch(() => {}); await new Promise((r) => setTimeout(r, 5000));
console.log('取り込み', fs.existsSync(path.join(dir, 'ud/web')) ? fs.readdirSync(path.join(dir, 'ud/web')).join() : 'なし');
app = await go([out]); w = await app.firstWindow(); await w.waitForFunction(() => window.__twSaveHandle, null, { timeout: 90000 }); console.log('ファイルを渡して起動', await w.evaluate(() => __twSaveHandle.name));
process.exit(0);
