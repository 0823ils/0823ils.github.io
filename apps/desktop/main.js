'use strict';
/* BoostFrog パソコン版。中身(docs/boostfrog)をアプリに入れておき、ネットがなくても開ける。
   起動するたびにサイトの新しい版を調べ、あれば取り込んで、次に開いたときから使う。 */
const { app, BrowserWindow, protocol, net, ipcMain, dialog, shell, session, Menu } = require('electron');
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto');

const SITE = 'https://0823ils.github.io', ORIGIN = 'boostfrog://app';
const SHIM = app.isPackaged ? path.join(process.resourcesPath, 'shim.js') : path.join(__dirname, '../shared/shim.js');
const BUNDLED = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '../../docs/boostfrog');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
let web = BUNDLED, quitting = false, waiting = [];   // waiting: 準備ができる前に「開く」で渡されたファイル
const files = new Map();   // 合言葉 → パス。利用者が選んだファイルだけを読み書きする

protocol.registerSchemesAsPrivileged([{ scheme: 'boostfrog', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

function give(p) { const token = crypto.randomUUID(); files.set(token, p); return { token, name: path.basename(p) }; }
function fileArg(argv) { return argv.slice(1).find((a) => /\.(sb3|sb2|sprite3)$/i.test(a) && fs.existsSync(a)) || null; }
const windows = () => BrowserWindow.getAllWindows().filter((w) => w.bf);
const dirtyOf = (w) => Promise.race([w.webContents.executeJavaScript('!!(window.__bfDirty && window.__bfDirty())').catch(() => false), new Promise((r) => setTimeout(() => r(true), 1500))]);
const front = (w) => { if (w.isMinimized()) w.restore(); w.show(); w.focus(); };
/* まだ何もしていない(空の作品のままの)ウィンドウがあれば、そこに開く。なければ、新しいウィンドウを開く */
async function openFile(p) {
  if (!app.isReady()) return void waiting.push(p);
  for (const w of windows()) {
    if (!w.bf.ready || w.bf.used || !/^(新規プロジェクト|BoostFrog|TWC-BoostFrog)/.test(w.webContents.getTitle())) continue;
    w.bf.used = true;
    if (await dirtyOf(w) || w.isDestroyed()) continue;
    front(w); w.webContents.send('bf-file', give(p)); return;
  }
  createWindow(p);
}

/* ---------- 新しい版の取り込み ---------- */
const store = () => path.join(app.getPath('userData'), 'web');
function pickWeb() {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(store(), 'info.json'), 'utf8'));
    // アプリ本体を入れ直したときは、入っている中身のほうが新しいので、取り込んだ分は使わない
    if (info.app === app.getVersion() && fs.existsSync(path.join(store(), 'index.html'))) { web = store(); return info; }
  } catch (_) {}
  return null;
}
async function update(info) {
  const get = async (u, h) => net.fetch(SITE + '/boostfrog/' + u, { cache: 'no-store', headers: h || {} });
  const r = await get('index.html', info && info.etag ? { 'If-None-Match': info.etag } : {});
  if (r.status === 304 || !r.ok) return;
  const html = await r.text();
  if (html.length < 1e6 || !/<\/html>\s*$/.test(html)) return;   // 途中で切れたものは使わない
  const tmp = store() + '.new'; await fsp.rm(tmp, { recursive: true, force: true }); await fsp.mkdir(tmp, { recursive: true });
  for (const m of html.matchAll(/<script src="([\w-]+\.js)\?v=\d+"><\/script>/g)) {
    const q = await get(m[1]); if (!q.ok) return; await fsp.writeFile(path.join(tmp, m[1]), Buffer.from(await q.arrayBuffer()));
  }
  await fsp.writeFile(path.join(tmp, 'index.html'), html);
  await fsp.writeFile(path.join(tmp, 'info.json'), JSON.stringify({ app: app.getVersion(), etag: r.headers.get('etag') || '' }));
  return tmp;
}
let next = null;
function swap() { if (!next) return; try { fs.rmSync(store(), { recursive: true, force: true }); fs.renameSync(next, store()); } catch (_) {} next = null; }

/* ---------- 画面 ---------- */
async function serve(req) {
  const u = new URL(req.url); let p = decodeURIComponent(u.pathname);
  if (p === '/boostfrog/') p += 'index.html';
  if (p === '/__app/shim.js') return new Response(await fsp.readFile(SHIM), { headers: { 'Content-Type': TYPES['.js'] } });
  const name = /^\/boostfrog\/([\w.-]+)$/.exec(p);
  if (!name) return new Response('', { status: 404 });
  try {
    let body = await fsp.readFile(path.join(web, name[1]));
    if (name[1] === 'index.html') body = body.toString('utf8').replace('<head>', '<head><script src="/__app/shim.js"></script>');
    return new Response(body, { headers: { 'Content-Type': TYPES[path.extname(name[1])] || 'application/octet-stream', 'Cache-Control': 'no-cache' } });
  } catch (_) { return new Response('', { status: 404 }); }
}
const web1 = (u) => /^https?:\/\//i.test(u);
function createWindow(file) {
  const last = BrowserWindow.getFocusedWindow() || windows().pop(), more = !!last;
  const at = more && !last.isMaximized() && !last.isFullScreen() ? { x: last.getPosition()[0] + 28, y: last.getPosition()[1] + 28 } : {};
  const size = more && at.x !== undefined ? { width: last.getSize()[0], height: last.getSize()[1] } : { width: 1360, height: 860 };
  const win = new BrowserWindow({ ...size, ...at, minWidth: 360, minHeight: 400, title: 'BoostFrog', backgroundColor: '#eef4f0', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
  win.bf = { ready: false, pending: file || null, used: !!file };
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { if (web1(url)) shell.openExternal(url); return { action: url === 'about:blank' || url.startsWith('blob:') ? 'allow' : 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/boostfrog/')) { e.preventDefault(); if (web1(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.key === 'F12') win.webContents.toggleDevTools();
    if (process.platform === 'darwin') return;   // Mac はメニューのショートカットを使う
    if (k.key === 'F11') win.setFullScreen(!win.isFullScreen());
    if (k.control && !k.alt && !k.shift && k.key.toLowerCase() === 'n' && !k.isAutoRepeat) { e.preventDefault(); createWindow(); }
  });
  let sure = false;
  win.on('close', (e) => {
    if (sure) return; e.preventDefault();
    dirtyOf(win).then((dirty) => {
      if (win.isDestroyed()) return;
      if (dirty) front(win);
      if (dirty && dialog.showMessageBoxSync(win, { type: 'question', buttons: ['閉じる', 'キャンセル'], defaultId: 1, cancelId: 1, message: '保存していない変更があります。閉じますか？' }) !== 0) { quitting = false; return; }
      sure = true; win.close();
    });
  });
  win.on('closed', () => { if (quitting && !windows().length) app.quit(); });
  // win=1: 2つ目からのウィンドウ(「前回の続き」は聞かない)
  win.loadURL(ORIGIN + '/boostfrog/?lang=' + (/^ja/.test(app.getLocale()) ? 'ja' : 'en') + (file ? '&new=none' : '') + (more ? '&win=1' : ''));
}

const own = (e) => { if (!e.senderFrame || e.senderFrame.parent || !e.senderFrame.url.startsWith(ORIGIN + '/')) throw new Error('denied'); };
const known = (t) => { const p = files.get(t); if (!p) throw new Error('ファイルを選び直してください'); return p; };
ipcMain.handle('bf-open', async (e, ext) => {
  own(e); const l = (Array.isArray(ext) ? ext : []).filter((x) => /^\w+$/.test(x));
  const win = BrowserWindow.fromWebContents(e.sender); win.bf.used = true;
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: l.length ? [{ name: 'Scratch', extensions: l }] : [] });
  return r.canceled ? null : give(r.filePaths[0]);
});
ipcMain.handle('bf-save', async (e, name) => {
  own(e); const ext = path.extname(String(name)).slice(1);
  const win = BrowserWindow.fromWebContents(e.sender); win.bf.used = true;
  const r = await dialog.showSaveDialog(win, { defaultPath: path.basename(String(name)), filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
  return r.canceled || !r.filePath ? null : give(r.filePath);
});
ipcMain.handle('bf-read', async (e, t) => { own(e); const b = await fsp.readFile(known(t)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
ipcMain.handle('bf-write', async (e, t, data) => {   // 途中で失敗しても元のファイルが壊れないように、別名で書いてから置き換える
  own(e); const p = known(t), tmp = p + '.' + process.pid + '.tmp';
  try { await fsp.writeFile(tmp, Buffer.from(data)); await fsp.rename(tmp, p); } catch (x) { await fsp.rm(tmp, { force: true }); throw x; }
});
ipcMain.handle('bf-launch', (e) => { own(e); const b = BrowserWindow.fromWebContents(e.sender).bf, p = b.pending; b.ready = true; b.pending = null; return p ? give(p) : null; });
ipcMain.handle('bf-window', (e) => { own(e); createWindow(); });

// もう一度アプリを起動したら(Windows など)、新しいウィンドウを開く
app.on('second-instance', (_e, argv) => { const p = fileArg(argv); if (p) openFile(p); else if (app.isReady()) createWindow(); });
app.on('open-file', (e, p) => { e.preventDefault(); openFile(p); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (app.isReady() && !windows().length) { swap(); pickWeb(); createWindow(); } });
app.on('before-quit', () => { quitting = true; });   // 閉じてよいか確かめる間、終了がいったん止まるので、窓が閉じたらもう一度終了する
app.on('will-quit', swap);

app.whenReady().then(() => {
  if (process.platform === 'darwin') {
    const ja = /^ja/.test(app.getLocale()), item = { label: ja ? '新しいウィンドウ' : 'New Window', accelerator: 'Cmd+N', click: () => createWindow() };
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { label: ja ? 'ファイル' : 'File', submenu: [item, { role: 'close' }] }, { role: 'editMenu' }, { role: 'windowMenu' }]));
    app.dock.setMenu(Menu.buildFromTemplate([item]));
  } else Menu.setApplicationMenu(null);
  const arg = fileArg(process.argv); if (arg && !waiting.includes(arg)) waiting.push(arg);
  const info = pickWeb();
  protocol.handle('boostfrog', serve);
  const ses = session.defaultSession, API = { urls: ['https://twc-api.twc-scratch.workers.dev/*'] };
  // サイトの API は決まったサイトからしか使えないので、アプリからの通信もサイトからのものとして扱う
  // (中で開いたサイトの画面からの通信は、もともと正しいので、そのまま通す)
  const ours = new Set();
  ses.webRequest.onBeforeSendHeaders(API, (d, cb) => { const h = d.requestHeaders; if (h.Origin === ORIGIN || (!h.Origin && d.frame && d.frame.url.startsWith(ORIGIN))) { ours.add(d.id); h.Origin = SITE; } cb({ requestHeaders: h }); });
  ses.webRequest.onHeadersReceived(API, (d, cb) => { const h = d.responseHeaders || {}; if (ours.delete(d.id)) for (const k in h) if (/^access-control-allow-origin$/i.test(k)) h[k] = [ORIGIN]; cb({ responseHeaders: h }); });
  ses.webRequest.onErrorOccurred(API, (d) => { ours.delete(d.id); });
  const OK = new Set(['media', 'fullscreen', 'pointerLock', 'clipboard-read', 'clipboard-sanitized-write', 'midi', 'keyboardLock']);
  ses.setPermissionRequestHandler((wc, p, cb, d) => cb(OK.has(p) && String(d.requestingUrl || wc.getURL()).startsWith(ORIGIN) || OK.has(p) && String(d.requestingUrl || '').startsWith(SITE + '/')));
  if (waiting.length) waiting.splice(0).forEach((p) => createWindow(p)); else createWindow();
  if (!process.env.BF_NO_UPDATE) update(info).then((t) => { next = t || null; }).catch(() => {});
});
