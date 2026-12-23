// WebView につないで、保存 → 上書き → 読み戻し を、本物のファイル選択画面を通して確かめる
import { execSync } from 'node:child_process';
const sh = (c) => execSync('adb ' + c, { encoding: 'utf8' }), sleep = (m) => new Promise((r) => setTimeout(r, m));
const pid = sh('shell pidof io.github.twc0823ils.boostfrog').trim(); sh('forward tcp:9333 localabstract:webview_devtools_remote_' + pid);
const t = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((x) => /boostfrog/.test(x.url)), ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; }); let n = 0; const w = {}; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (w[m.id]) w[m.id](m.result); };
const ev = (x) => new Promise((r) => { w[++n] = r; ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: x, awaitPromise: true, returnByValue: true } })); }).then((r) => r.exceptionDetails ? 'ERR ' + JSON.stringify(r.exceptionDetails).slice(0, 300) : r.result.value);
const tap = async (re) => { for (let i = 0; i < 15; i++) { try { sh('shell uiautomator dump /sdcard/u.xml'); const x = sh('shell cat /sdcard/u.xml'), m = x.split('<node').find((q) => re.test(q) && /bounds=/.test(q)), b = m && /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(m); if (b) { sh(`shell input tap ${(+b[1] + +b[3]) / 2 | 0} ${(+b[2] + +b[4]) / 2 | 0}`); return true; } } catch (_) {} await sleep(1500); } return false; };
await ev('__twOpenInspector()'); await sleep(8000);
await ev(`window.__r='待ち';__twSaveSb3('saveas').then(()=>{window.__r='済'});0`); await sleep(4000);
console.log('保存ボタン', await tap(/text="(SAVE|Save|保存)"/)); await sleep(5000);
console.log('保存', await ev('window.__r+" "+(window.__twSaveHandle&&__twSaveHandle.name)'));
console.log('読み戻し', await ev('__twSaveHandle.getFile().then(f=>f.size)'));
console.log('大きいファイルで上書き', await ev(`(async()=>{const u=new Uint8Array(3e6);for(let i=0;i<u.length;i++)u[i]=i*7+(i>>8);const h=__twSaveHandle,s=await h.createWritable();await s.write(new Blob([u]));await s.close();const b=new Uint8Array(await (await h.getFile()).arrayBuffer());return b.length+' '+b.every((x,i)=>x===u[i])})()`));
console.log('小さく上書き', await ev(`__twSaveSb3('overwrite').then(()=>__twSaveHandle.getFile()).then(f=>f.size)`));
await ev('document.getElementById("closeInspectorButton")&&document.getElementById("closeInspectorButton").click();__bfCoEdit();0');
console.log('共同編集', await ev(`(async()=>{for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,1000));try{const w=document.querySelector('#bf-co iframe').contentWindow,v=w.document.getElementById('co-view');if(v&&v.innerText.length>5){const t=async u=>{try{return (await w.fetch(u,{cache:'no-store'})).status}catch(e){return String(e)}};return [v.innerText.slice(0,40).replace(/\\n/g,' '),'API '+await t(w.TWC_API),'部屋 '+await t(w.TWC_CHAT_API+'/api/collab/rooms?name=&user=')].join(' | ')}}catch(e){if(i>50)return String(e)}}return '開けない'})()`));
console.log('部屋の中の保存', await ev(`(async()=>{const w=document.querySelector('#bf-co iframe').contentWindow,f=w.document.createElement('iframe');f.src='boostfrog/?new=none';w.document.body.appendChild(f);for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,1000));if(f.contentWindow.__twSaveSb3||f.contentWindow.__bfApp)return f.contentWindow.__bfApp+' '+(typeof f.contentWindow.showSaveFilePicker)}return 'なし'})()`));
console.log('外の画面', await ev('typeof window.__bfNative.read'), await ev(`fetch('/__app/file/nai').then(r=>r.status)`)); process.exit(0);
