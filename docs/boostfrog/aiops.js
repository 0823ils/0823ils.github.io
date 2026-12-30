/* 部屋のAIの操作のうち、素材の読み込み・複製・並び順・画面の変数の位置・保存・取り消し。collab.js が、中の部品(X)を渡して使う */
(function () {
  'use strict';
  window.__twAiOps = function (X) {
    var vm = X.vm, rt = vm.runtime, sleep = X.sleep, stack = [];
    var MAXF = 32 * 1024 * 1024, rand = function () { return Math.random().toString(36).slice(2, 12) + Date.now().toString(36); };
    var list = function (tg, snd) { return snd ? X.soundsOf(tg) : X.costumesOf(tg); }, nameOf = function (tg) { return tg.isStage ? 'Stage' : tg.sprite.name; };
    var find = function (n) { return X.byKey(/^(stage|ステージ)$/i.test(n || '') ? '*' : ':' + n); };
    var need = function (n) { var t = find(n); if (!t) throw new Error('スプライト「' + n + '」がありません'); return t; };
    var free = function (n) { n = String(n || 'スプライト').slice(0, 50); var m = n, i = 2; while (find(m)) m = n + i++; return m; };

    /* ---- ファイルを受け取る。url か、data(base64 / data:) ---- */
    async function bytesOf(p) {
      if (p.data) { var s = String(p.data).replace(/^data:[^,]*,/, '').replace(/\s+/g, ''), b; try { b = atob(s); } catch (_) { throw new Error('data は base64 で書いてください'); } var u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
      var l; try { l = new URL(String(p.url || '')); } catch (_) { throw new Error('url（https://…）か data（base64）が必要です'); } if (l.protocol !== 'https:') throw new Error('url は https:// だけ使えます');
      var why = '';
      try { var r = await fetch(l.href, { credentials: 'omit', referrerPolicy: 'no-referrer' }); if (r.ok) { if (+r.headers.get('content-length') > MAXF) throw new Error('32MBより大きいファイルは入れられません'); var a = new Uint8Array(await r.arrayBuffer()); if (a.length > MAXF) throw new Error('32MBより大きいファイルは入れられません'); return a; } why = 'HTTP ' + r.status; } catch (e) { if (/32MB/.test(e.message)) throw e; why = 'ブラウザから直接は読めないサイト'; }
      var q = await X.jpost('fetch', { room: X.ROOM, cid: X.CID, url: l.href }).catch(function () { return null; }), j = q && await q.json().catch(function () { return null; });   // サイトがブラウザからの読み込みを許していない時は、サーバーに頼む
      if (q && q.ok && j && j.key) return X.getAsset(j.key);
      throw new Error('ファイルを読み込めませんでした（' + (j && j.error && j.error !== 'not_found' ? j.error : why) + '）。raw.githubusercontent.com や cdn.jsdelivr.net のような、直接ファイルが開けるURLを使うか、data に base64 で入れてください');
    }
    var kindOf = function (b, n) {
      var s = String.fromCharCode.apply(null, b.subarray(0, 64)), x = (/\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(n || '') || [])[1] || ''; x = x.toLowerCase();
      if (b[0] === 0x89 && s.slice(1, 4) === 'PNG') return 'png'; if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'; if (s.slice(0, 3) === 'GIF') return 'gif'; if (s.slice(0, 4) === 'RIFF') return s.slice(8, 12) === 'WAVE' ? 'wav' : 'webp';
      if (s.slice(0, 3) === 'ID3' || b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'mp3'; if (s.slice(0, 4) === 'OggS') return 'ogg'; if (s.slice(0, 4) === 'glTF') return 'glb'; if (s.slice(0, 2) === 'PK') return x === 'sb3' || x === 'sprite3' ? x : 'zip'; if (s.slice(4, 8) === 'ftyp') return 'm4a';
      if (/^\s*(\uFEFF|ï»¿)?\s*<(\?xml|svg|!--|!DOCTYPE svg)/i.test(s)) return 'svg'; if (/<!doctype html|<html/i.test(s)) return 'html'; return x || (/^(#|v |o |g |mtllib|newmtl)/m.test(s) ? 'obj' : '');
    };
    var text = function (b) { return new TextDecoder().decode(b); };

    /* ---- 絵 ---- */
    async function picture(b, k, p) {
      if (!/^(png|jpg|gif|webp)$/.test(k)) throw new Error(k === 'html' ? 'それは画像ではなく、Webページです。画像そのもののURLを使ってください' : 'この形の画像は使えません（PNG・JPG・GIF・WebP・SVG だけです）');
      var im; try { im = await createImageBitmap(new Blob([b])); } catch (_) { throw new Error('画像が壊れているか、読めない形です'); }
      var w0 = im.width, h0 = im.height, v = p.props || {}, w = Number(v.width) || 0, h = Number(v.height) || 0; if (!w && !h) { var f = Math.min(1, 480 / w0, 360 / h0); w = w0 * f; h = h0 * f; } else { if (!w) w = h * w0 / h0; if (!h) h = w * h0 / w0; }
      var lim = Math.min(1, 480 / w, 360 / h); w *= lim; h *= lim; var W = Math.max(1, Math.round(Math.min(w * 2, Math.max(w0, w)))), H = Math.max(1, Math.round(W * h / w)), res = W > w * 1.01 ? 2 : 1; W = Math.max(1, Math.round(w * res)); H = Math.max(1, Math.round(h * res));
      var c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, W, H);
      var out = new Uint8Array(await (await new Promise(function (r) { c.toBlob(r, 'image/png'); })).arrayBuffer()), as = X.makeAsset(false, 'png', out);
      return { o: { name: '', dataFormat: 'png', asset: as, md5: as.assetId + '.png', assetId: as.assetId, rotationCenterX: p.center_x != null ? Number(p.center_x) * res : W / 2, rotationCenterY: p.center_y != null ? Number(p.center_y) * res : H / 2, bitmapResolution: res }, about: Math.round(w) + '×' + Math.round(h) + '（元の画像は ' + w0 + '×' + h0 + '）' };
    }
    async function costume(p) { var b = await bytesOf(p), k = kindOf(b, p.url); if (k === 'svg') return { o: X.svgCostume(text(b), p), about: 'SVG' }; return picture(b, k, p); }

    /* ---- 音 ---- */
    function wavOf(ab) {
      var n = ab.length, r = ab.sampleRate, d = new DataView(new ArrayBuffer(44 + n * 2)), w = function (o, s) { for (var i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); }, ch = []; for (var c = 0; c < ab.numberOfChannels; c++) ch.push(ab.getChannelData(c));
      w(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, r, true); d.setUint32(28, r * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, n * 2, true);
      for (var i = 0; i < n; i++) { var v = 0; for (c = 0; c < ch.length; c++) v += ch[c][i]; v = Math.max(-1, Math.min(1, v / ch.length)); d.setInt16(44 + i * 2, v * 32767, true); } return new Uint8Array(d.buffer);
    }
    async function sound(p) {
      var b = await bytesOf(p), k = kindOf(b, p.url), A = window.OfflineAudioContext || window.webkitOfflineAudioContext, ab; if (k === 'html') throw new Error('それは音のファイルではなく、Webページです。音そのもののURLを使ってください');
      try { ab = await new A(1, 1, 44100).decodeAudioData(b.slice().buffer); } catch (_) { throw new Error('音として読めませんでした（MP3・WAV・OGG・M4A が使えます）'); }
      if (ab.duration > 600) throw new Error('10分より長い音は入れられません');
      if (k !== 'mp3' && k !== 'wav') { if (ab.duration > 120) throw new Error('長い音は、MP3 にしてください'); b = wavOf(ab); k = 'wav'; }
      if (b.length > 10 * 1024 * 1024) throw new Error('音が10MBをこえています。Scratchでは保存できないので、短くするか、MP3 にしてください');
      var as = X.makeAsset(true, k, b); return { o: { name: '', dataFormat: k, format: '', asset: as, md5: as.assetId + '.' + k, assetId: as.assetId, rate: ab.sampleRate, sampleCount: ab.length }, about: ab.duration.toFixed(1) + '秒' };
    }

    /* ---- 足す・入れ替える・位置を指定して戻す ---- */
    async function put(tg, o, snd, at, swap) {   // at: 入れる場所。swap: そこにある物を消す
      var cur = tg.currentCostume, nm = o.name; await (snd ? vm.addSound(o, tg.id) : vm.addCostume(o.md5, o, tg.id)); await X.idle(); var n = list(tg, snd).length - 1;
      if (at != null && at < n) { vm[snd ? 'reorderSound' : 'reorderCostume'](tg.id, n, at); await X.idle(); n = at; }
      if (swap) { X.withEditing(tg, function () { vm[snd ? 'deleteSound' : 'deleteCostume'](at + 1); }); await X.idle(); }
      if (list(tg, snd)[n].name !== nm && !list(tg, snd).some(function (c) { return c.name === nm; })) { X.withEditing(tg, function () { vm[snd ? 'renameSound' : 'renameCostume'](n, nm); }); await X.idle(); }
      if (!snd && at != null) { tg.setCostume(Math.min(swap ? cur : cur >= at ? cur + 1 : cur, list(tg).length - 1)); X.sendProps(tg); } return n;
    }

    /* ---- 3Dモデル・SB3 ---- */
    async function files(b, k, name) {
      if (k !== 'zip') return [new File([b], name)]; var z = await vm.exports.JSZip.loadAsync(b), o = []; for (var n of Object.keys(z.files)) if (!z.files[n].dir && !/(^|\/)(__MACOSX|\.)/.test(n)) o.push(new File([await z.files[n].async('blob')], n.split('/').pop())); return o;
    }
    /* 形のまま入れる。拡張機能「3D」で動かす */
    async function model3(b, k, nm, undo) {
      if (!rt.__twc3d) await vm.extensionManager.loadExtensionURL('https://0823ils.github.io/boostfrog/ext/model3d.js'); var had = X.sprites(), q;
      if (k === 'glb') q = await rt.__twc3d.put(nm, b); else q = (await rt.__twc3d.take([new File([b], nm + '.' + k)], true))[0]; await X.idle(); if (q.added) undo.push({ o: 'sdel', n: q.sprite });
      return '3Dモデルを、形のままスプライト「' + q.sprite + '」のコスチューム「' + q.name + '」に入れました。' + (q.added ? '旗で表示して回るスクリプトも付けました。' : '') + '動かすブロックは list_extension_blocks の twc3d';
    }
    async function model(b, k, p, undo) {
      var nm = String(p.name || 'モデル').replace(/\.(obj|glb|gltf|zip)$/i, '').slice(0, 50), full = nm + '.obj', v = p.props || {}, was = listVar(full), info; if (v['3d']) return model3(b, k, nm, undo); undo.push(was ? { o: 'lset', id: was.id, key: await keep(JSON.stringify(was.value)) } : { o: 'ldel', n: full });
      var fs = k === 'glb' ? [] : await files(b, k, full), g = k === 'glb' ? b : null; if (k === 'zip') { var gf = fs.filter(function (f) { return /\.glb$/i.test(f.name); })[0]; if (gf && !fs.some(function (f) { return /\.obj$/i.test(f.name); })) g = new Uint8Array(await gf.arrayBuffer()); }
      if (g) { var c = await X.mdOpen(nm); await c.load(g, nm); info = await c.put(nm, v.image !== false); await X.mdKeep(); return '3Dモデルをリスト「' + full + '」に入れました。三角形 ' + info.tris + '、画像 ' + info.images + '枚' + (info.items > 200000 ? '。項目が ' + info.items + ' 個あり、Scratchの上限20万個を超えています' : ''); }
      var T = function (x) { return new Response(x).text(); }, ob = fs.filter(function (f) { return /\.obj$/i.test(f.name); })[0], mt = ''; if (!ob) throw new Error('ZIPの中に、OBJかGLBがありません');
      for (var f of fs) if (/\.mtl$/i.test(f.name)) mt += await T(f) + '\n'; if (p.mtl_url) mt += text(await bytesOf({ url: p.mtl_url })); var im = fs.filter(function (f) { return /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name); }); for (var u of [].concat(p.images || v.images || []).slice(0, 32)) im.push(new File([await bytesOf({ url: u })], decodeURIComponent(new URL(u).pathname.split('/').pop())));
      var r = await window.__twObjPack(await T(ob), mt, im), tris = 0; r.lines.forEach(function (x) { if (/^f /i.test(x)) tris += x.split(' ').length - 3; }); if (!tris) throw new Error('OBJの中に、形のデータがありません'); await window.__twObjPut(nm, r.lines);
      return '3Dモデルをリスト「' + full + '」に入れました。三角形 ' + tris + '、画像 ' + r.images + '枚' + (r.lines.length > 200000 ? '。項目が ' + r.lines.length + ' 個あり、Scratchの上限20万個を超えています' : '');
    }
    var listVar = function (n) { var s = rt.getTargetForStage().variables; for (var i in s) if (s[i].type === 'list' && s[i].name === n) return s[i]; return null; };
    async function keep(str) { var k = 'aiundo-' + rand() + '.txt'; await X.putAsset(k, new TextEncoder().encode(str)); return k; }
    async function sb3(b, k, p, undo) {
      var Z = vm.exports.JSZip, z = await Z.loadAsync(b), only = (p.props && p.props.sprites || p.sprites || []).map(String), done = [], st = rt.getTargetForStage(), before = X.sprites();
      if (k === 'sprite3') { await vm.addSprite(b.slice().buffer); await X.idle(); }
      else {
        var f = z.file('project.json'); if (!f) throw new Error('SB3の中身が見つかりません'); var pj = JSON.parse(await f.async('string')), l = (pj.targets || []).filter(function (t) { return !t.isStage && (!only.length || only.indexOf(t.name) >= 0); }), S = pj.targets.filter(function (t) { return t.isStage; })[0] || {};
        if (!l.length) throw new Error('入れるスプライトがありません。SB3の中のスプライト: ' + pj.targets.filter(function (t) { return !t.isStage; }).map(function (t) { return t.name; }).join(', ')); if (l.length > 60) throw new Error('スプライトが60個より多いので、props の sprites で選んでください');
        var made = [], need1 = JSON.stringify(l.map(function (t) { return t.blocks; }));
        [['variables', ''], ['lists', 'list']].forEach(function (q) { for (var id in S[q[0]] || {}) { var v = S[q[0]][id]; if (need1.indexOf(JSON.stringify(id)) < 0) continue; var same = null; for (var j in st.variables) if (st.variables[j].type === q[1] && st.variables[j].name === v[0]) same = j; if (same || st.variables[id]) continue; st.createVariable(id, v[0], q[1]); st.variables[id].value = Array.isArray(v[1]) ? v[1].slice() : v[1]; made.push(id); } });
        if (made.length) { await sleep(700); made.forEach(function (id) { var v = st.variables[id]; if (v.type === 'list') window.__twSendList(st, v); else window.__twcValue(st, v); }); undo.push({ o: 'vdel', ids: made }); }
        for (var t of l) { var s = new Z(); s.file('sprite.json', JSON.stringify(Object.assign({}, t, { layerOrder: 1 }))); for (var a of (t.costumes || []).concat(t.sounds || [])) { var m = a.md5ext || a.assetId + '.' + a.dataFormat, g = z.file(m); if (g) s.file(m, await g.async('uint8array')); } await vm.addSprite(await s.generateAsync({ type: 'arraybuffer' })); await X.idle(); }
      }
      done = X.sprites().filter(function (x) { return before.indexOf(x) < 0; }); done.forEach(function (x) { undo.unshift({ o: 'sdel', n: x.sprite.name }); });
      return 'スプライトを入れました: ' + done.map(nameOf).join(', ') + (k === 'sb3' ? '\nステージの背景とコードは入れていません' : '');
    }

    /* ---- OBJのリスト → ほかのソフトで開ける OBJ・MTL・PNG ---- */
    async function objZip(lines, name) {
      var O = ['mtllib model.mtl'], M = [], T = [], used = 0, all = '', cur = null, mat = {}, tris = 0;
      var add = function (n) { cur = mat[n]; if (!cur) { cur = mat[n] = { n: n, kd: '0.8 0.8 0.8', t: '' }; M.push(cur); } };
      for (var i = 0; i < lines.length; i++) {
        var x = String(lines[i]), m;
        if ((m = /^_tex (\d+) (\d+)/.exec(x))) {
          var w = +m[1], h = +m[2], c = document.createElement('canvas'); c.width = w; c.height = h; var g = c.getContext('2d'), d = g.createImageData(w, h); for (var k = 0; k < w * h; k++) { var v = Number(lines[i + 1 + k]), q = ((h - 1 - Math.floor(k / w)) * w + k % w) * 4; if (v >= 0) { d.data[q] = v >> 16 & 255; d.data[q + 1] = v >> 8 & 255; d.data[q + 2] = v & 255; d.data[q + 3] = 255; } }
          g.putImageData(d, 0, 0); T.push(await new Promise(function (r) { c.toBlob(r, 'image/png'); })); i += w * h;
        } else if ((m = /^newmtl (.*)/i.exec(x))) add(m[1]);
        else if ((m = /^kd (.*)/i.exec(x))) { if (!cur) add('default'); cur.kd = m[1]; }
        else if ((m = /^map_kd (.*)/i.exec(x))) { if (cur) cur.t = m[1]; else all = m[1]; }
        else if ((m = /^usemtl (.*)/i.exec(x))) { used = 1; if (!mat[m[1]]) { var keepCur = cur; add(m[1]); cur = keepCur; } O.push(x); }
        else if (/^(v|vt) /i.test(x)) O.push(x);
        else if (/^f /i.test(x)) { if (!used) { used = 1; if (!mat['default']) { var kc = cur; add('default'); cur = kc; } O.push('usemtl default'); } tris += x.trim().split(' ').length - 3; O.push(x); }
      }
      if (!tris) throw new Error('「' + name + '」の中に、形のデータがありません');
      var z = new vm.exports.JSZip(); z.file('model.obj', O.join('\n') + '\n'); z.file('model.mtl', M.map(function (a) { var t = a.t || all; return 'newmtl ' + a.n + '\nKd ' + a.kd + (t ? '\nmap_Kd texture' + t + '.png' : ''); }).join('\n\n') + '\n'); T.forEach(function (b, j) { z.file('texture' + (j + 1) + '.png', b); });
      return { b: await z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }), tris: tris, images: T.length, mats: M.length };
    }

    /* ---- 画面に出す変数・リスト ---- */
    function monOf(p) { var f = X.aiFind(String(p.name || ''), p.sprite); if (!f) throw new Error('変数・リスト「' + p.name + '」がありません'); var tg = null; X.originals().forEach(function (t) { if (t.variables[f.v.id] === f.v) tg = t; }); return { id: f.v.id, op: f.v.type === 'list' ? 'data_listcontents' : 'data_variable', s: tg && !tg.isStage ? tg.sprite.name : '', p: f.v.type === 'list' ? { LIST: f.v.name } : { VARIABLE: f.v.name } }; }
    function monNow(m) { var s = rt._monitorState.get(m.id), g = function (k) { return s ? s.get(k) : null; }; return { on: !!g('visible'), m: g('mode') || 'default', pos: { x: g('x'), y: g('y'), width: g('width'), height: g('height'), sliderMin: g('sliderMin'), sliderMax: g('sliderMax') } }; }
    async function monSet(m, on, mode, pos) { m = Object.assign({}, m, { m: mode, pos: pos }); X.applyMon({ mon: m, on: on }); X.sendMonFull(m, on); await sleep(200); }

    /* ---- 作品の設定。TurboWarpと同じ、ステージのメモ(_twconfig_)に入れるので、保存しても残る ---- */
    var CFG = { framerate: [0, 250], turbo: 1, interpolation: 1, maxClones: [0, 1e6], miscLimits: 1, fencing: 1, highQualityPen: 1 };
    function cfgMemo() { var c = rt.getTargetForStage().comments; for (var i in c) if (/_twconfig_/.test(c[i].text)) return { id: i, text: c[i].text, x: c[i].x, y: c[i].y, w: c[i].width, h: c[i].height, m: !!c[i].minimized }; return null; }
    function cfgPut(v, c) { window.__twCfgApply({ v: v, c: c }); X.sendVm({ type: 'vm', k: 'cfg', v: Object.assign({}, v, { maxClones: v.maxClones === Infinity ? 'Infinity' : v.maxClones }), c: c }); }
    window.__twCfgApply = function (e) {   // 自分の画面にも、ほかの人から届いた時にも使う
      var v = Object.assign({}, e.v || {}), st = rt.getTargetForStage(), m = cfgMemo(), c = e.c; if (v.maxClones === 'Infinity') v.maxClones = Infinity; window.__bfSettings.set(v);
      if (m && (!c || m.id !== c.id)) delete st.comments[m.id];
      if (c) { if (st.comments[c.id]) st.comments[c.id].text = String(c.text); else st.createComment(c.id, null, String(c.text), c.x, c.y, c.w, c.h, !!c.m); }
      if (vm.editingTarget === st) X.refresh();
    };
    function cfgText(v) { return Object.keys(CFG).map(function (k) { return k + ': ' + (v[k] === Infinity ? 'infinity' : v[k]); }).join(', '); }

    /* ---- 取り消し ---- */
    async function back(l) {
      var said = []; for (var i = 0; i < l.length; i++) {
        var u = l[i], tg = u.s ? find(u.s) : null; if (u.s && !tg) { said.push('スプライト「' + u.s + '」がもうないので、とばしました'); continue; } var L = tg && list(tg, u.snd), at = L && u.n != null ? L.findIndex(function (c) { return c.name === u.n; }) : -1;
        if (u.o === 'cdel') { if (at < 0 || !u.snd && L.length < 2) { said.push('「' + u.n + '」は消せませんでした'); continue; } X.withEditing(tg, function () { vm[u.snd ? 'deleteSound' : 'deleteCostume'](at); }); }
        else if (u.o === 'cadd') await put(tg, Object.assign(await X.costumeObj(u.c, u.snd), { name: u.c.name }), u.snd, u.i, false);
        else if (u.o === 'cset') { if (at < 0) { said.push('「' + u.n + '」がもうないので、とばしました'); continue; } await put(tg, Object.assign(await X.costumeObj(u.c, u.snd), { name: u.c.name }), u.snd, at, true); }
        else if (u.o === 'cren') { if (at < 0) { said.push('「' + u.n + '」がもうありません'); continue; } X.withEditing(tg, function () { vm[u.snd ? 'renameSound' : 'renameCostume'](at, u.to); }); }
        else if (u.o === 'props') { X.setProps(tg, u.p); }
        else if (u.o === 'sdel') { var d = find(u.n); if (d && !d.isStage) vm.deleteSprite(d.id); }
        else if (u.o === 'sren') { var r = find(u.n); if (r) vm.renameSprite(r.id, u.to); }
        else if (u.o === 'sadd') { if (find(u.n)) { said.push('同じ名前のスプライトがあるので、「' + u.n + '」は別の名前で戻しました'); } await vm.addSprite((await X.getAsset(u.key)).slice().buffer); await X.idle(); await order(u.order); }
        else if (u.o === 'order') await order(u.names);
        else if (u.o === 'pad') window.__twPad.put(u.t);
        else if (u.o === 'cfg') cfgPut(u.v, u.c);
        else if (u.o === 'mon') await monSet(u.mon, u.on, u.m, u.pos);
        else if (u.o === 'ldel') { var v = listVar(u.n); if (v) rt.getTargetForStage().deleteVariable(v.id); }
        else if (u.o === 'lset') { var w = rt.getTargetForStage().variables[u.id]; if (w) { w.value = JSON.parse(text(await X.getAsset(u.key))); w._monitorUpToDate = false; window.__twSendList(rt.getTargetForStage(), w); } }
        else if (u.o === 'vdel') u.ids.forEach(function (id) { var s = rt.getTargetForStage(); if (s.variables[id]) s.deleteVariable(id); });
        await X.idle();
      } return said;
    }
    async function order(names) {
      for (var i = 0; i < names.length; i++) { var l = X.sprites(), j = l.findIndex(function (x) { return x.sprite.name === names[i]; }); if (j < 0) continue; var all = rt.targets, to = all.indexOf(l[Math.min(i, l.length - 1)]), from = all.indexOf(l[j]); if (from !== to) { vm.reorderTarget(from, to); await X.idle(); } }
    }
    var orderNow = function () { return X.sprites().map(function (x) { return x.sprite.name; }); };

    /* 前からある操作の、元に戻し方を、始める前に用意する */
    async function prepare(p) {
      var a = p.action, tg = p.sprite ? find(p.sprite) : null, snd = /sound/.test(a), l = tg && list(tg, snd), i = l && p.target ? l.findIndex(function (c) { return c.name === p.target; }) : -1, s = tg && nameOf(tg), n = l ? l.length : 0;
      if (a === 'add_sprite') return function () { return [{ o: 'sdel', n: String(p.name).slice(0, 60) }]; };
      if (!tg) return null; if (a === 'set_sprite') { var pr = X.propsOf(tg); return function () { return [{ o: 'props', s: s, p: pr }]; }; }
      if (a === 'rename_sprite') return function () { return [{ o: 'sren', n: tg.sprite.name, to: s }]; };
      if (a === 'delete_sprite' && !tg.isStage) { var key = 'aiundo-' + rand() + '.sprite3', od = orderNow(); await X.putAsset(key, await X.exportSpriteBytes(tg)); return function () { return [{ o: 'sadd', n: s, key: key, order: od }]; }; }
      if (/^add_(costume|sound)$/.test(a) && !p.target) return function () { var q = list(tg, snd); return q.length > n ? [{ o: 'cdel', s: s, snd: snd, n: q[q.length - 1].name }] : []; };
      if (i < 0) return null; if (/^rename_/.test(a)) return function () { return [{ o: 'cren', s: s, snd: snd, n: list(tg, snd)[i].name, to: p.target }]; };
      if (/^(delete|add)_(costume|sound)$/.test(a)) { await X.sendAsset(l[i]); var c = X.info(l[i], snd); return function () { return a.indexOf('delete') === 0 ? [{ o: 'cadd', s: s, snd: snd, c: c, i: i }] : [{ o: 'cset', s: s, snd: snd, n: p.name && list(tg, snd).some(function (y) { return y.name === p.name; }) ? p.name : p.target, c: c }]; }; }
      return null;
    }

    var OPS = {
      settings: async function (p, u) {
        if (!window.__bfSettings) throw new Error('この画面では使えません'); var old = window.__bfSettings.get(), v = p.props || {}, n = {}, ks = Object.keys(v), was = cfgMemo();
        if (!ks.length) return cfgText(old) + (was ? '\n（作品の中に保存されています）' : '\n（作品の中には、まだ保存されていません。今の画面の値です）');
        ks.forEach(function (k) {
          var c = CFG[k], x = v[k]; if (!c) throw new Error('「' + k + '」という設定はありません（' + Object.keys(CFG).join(', ') + '）');
          if (c === 1) { if (x !== true && x !== false) throw new Error(k + ' は true か false です'); } else if (k === 'maxClones' && /^infinity$/i.test(String(x))) x = Infinity; else { if (x === '' || x === null || !isFinite(x) || x < c[0] || x > c[1]) throw new Error(k + ' は ' + c[0] + '〜' + c[1] + ' の数です' + (k === 'maxClones' ? '（無制限は "infinity"）' : '')); x = Number(x); }
          n[k] = x;
        });
        var all = Object.assign({}, old, n); window.__bfSettings.set(all); rt.storeProjectOptions(); u.push({ o: 'cfg', v: Object.assign({}, old, { maxClones: old.maxClones === Infinity ? 'Infinity' : old.maxClones }), c: was }); cfgPut(all, cfgMemo()); await X.idle();
        return '設定を変えて、作品の中に保存しました。\n' + cfgText(window.__bfSettings.get());
      },
      gamepad: async function (p, u) {
        if (!window.__twPad || !window.__twPad.ai) throw new Error('この画面では、ゲームパッドを使えません'); var r = window.__twPad.ai(p.props); if (r.old != null) u.push({ o: 'pad', t: r.old }); return r.msg;
      },
      add_costume: async function (p, u) {
        var tg = need(p.sprite), l = list(tg), i = p.target ? l.findIndex(function (c) { return c.name === p.target; }) : -1; if (p.target && i < 0) throw new Error('「' + p.target + '」がありません（' + l.map(function (c) { return c.name; }).join(', ') + '）'); var c = await costume(p); c.o.name = String(p.name || p.target || 'コスチューム').slice(0, 60);
        if (i >= 0) { await X.sendAsset(l[i]); var old = X.info(l[i]); await put(tg, c.o, false, i, true); u.push({ o: 'cset', s: nameOf(tg), n: list(tg)[i].name, c: old }); return 'コスチューム「' + list(tg)[i].name + '」を入れ替えました。' + c.about; }
        var n = await put(tg, c.o, false); u.push({ o: 'cdel', s: nameOf(tg), n: list(tg)[n].name }); return 'コスチューム「' + list(tg)[n].name + '」を追加しました。' + c.about;
      },
      add_sprite: async function (p, u) {
        if (!p.name || find(p.name) || /^_.*_$/.test(p.name)) throw new Error(p.name ? '「' + p.name + '」という名前は使えないか、すでにあります' : 'name が必要です'); var c = await costume(p), o = c.o;
        await vm.addSprite(JSON.stringify({ name: String(p.name).slice(0, 60), isStage: false, x: 0, y: 0, visible: true, size: 100, rotationStyle: 'all around', direction: 90, draggable: false, currentCostume: 0, blocks: {}, variables: {}, lists: {}, broadcasts: {}, comments: {}, costumes: [{ assetId: o.assetId, name: 'コスチューム1', md5ext: o.md5, dataFormat: o.dataFormat, rotationCenterX: o.rotationCenterX, rotationCenterY: o.rotationCenterY, bitmapResolution: o.bitmapResolution }], sounds: [], volume: 100, layerOrder: 1 })); await X.idle();
        u.push({ o: 'sdel', n: String(p.name).slice(0, 60) }); return 'スプライト「' + p.name + '」を追加しました。絵は ' + c.about;
      },
      add_sound: async function (p, u) {
        var tg = need(p.sprite), l = list(tg, true), i = p.target ? l.findIndex(function (c) { return c.name === p.target; }) : -1; if (p.target && i < 0) throw new Error('音「' + p.target + '」がありません'); var c = await sound(p); c.o.name = String(p.name || p.target || '音').slice(0, 60);
        if (i >= 0) { await X.sendAsset(l[i]); var old = X.info(l[i], true); await put(tg, c.o, true, i, true); u.push({ o: 'cset', s: nameOf(tg), snd: true, n: list(tg, true)[i].name, c: old }); return '音「' + list(tg, true)[i].name + '」を入れ替えました。' + c.about; }
        var n = await put(tg, c.o, true); u.push({ o: 'cdel', s: nameOf(tg), snd: true, n: list(tg, true)[n].name }); return '音「' + list(tg, true)[n].name + '」を追加しました。' + c.about;
      },
      import: async function (p, u) {
        var b = await bytesOf(p), k = kindOf(b, p.url || p.name); if (k === 'zip' && (await vm.exports.JSZip.loadAsync(b)).file('project.json')) k = 'sb3'; else if (k === 'zip' && (await vm.exports.JSZip.loadAsync(b)).file('sprite.json')) k = 'sprite3';
        if (k === 'obj' || k === 'glb' || k === 'zip') return model(b, k, p, u); if (k === 'sb3' || k === 'sprite3') return sb3(b, k, p, u); throw new Error('入れられるのは OBJ・GLB・ZIP・SB3・sprite3 です。絵は add_costume、音は add_sound に url を付けてください');
      },
      duplicate_sprite: async function (p, u) {
        var tg = need(p.sprite); if (tg.isStage) throw new Error('ステージは複製できません'); if (p.name && find(p.name)) throw new Error('「' + p.name + '」はすでにあります'); var b = X.sprites(), ed = vm.editingTarget; await vm.duplicateSprite(tg.id); await X.idle(); var n = X.sprites().filter(function (x) { return b.indexOf(x) < 0; })[0]; if (!n) throw new Error('複製できませんでした'); if (p.name) { vm.renameSprite(n.id, String(p.name).slice(0, 60)); await X.idle(); } if (ed && rt.targets.indexOf(ed) >= 0 && vm.editingTarget !== ed) vm.setEditingTarget(ed.id);
        u.push({ o: 'sdel', n: n.sprite.name }); return '「' + nameOf(tg) + '」を複製して「' + n.sprite.name + '」を作りました（コード・絵・音も同じ）';
      },
      reorder_sprites: async function (p, u) {
        var w = (p.props && p.props.order || p.order || []).map(String), now = orderNow(); if (!w.length) return '今の並び順: ' + now.join(', ') + '\n変えるには props に {"order": ["先頭にする名前", ...]} を書く（書かなかった物は、後ろに残る）'; w.forEach(function (n) { if (now.indexOf(n) < 0) throw new Error('スプライト「' + n + '」がありません'); });
        await order(w.concat(now.filter(function (n) { return w.indexOf(n) < 0; }))); u.push({ o: 'order', names: now }); return '並び順: ' + orderNow().join(', ');
      },
      set_monitor: async function (p, u) {
        var m = monOf(p), w = monNow(m), v = p.props || {}, pos = Object.assign({}, w.pos), on = v.visible == null ? true : !!v.visible, mode = m.op === 'data_variable' ? { normal: 'default', 'default': 'default', large: 'large', slider: 'slider' }[v.mode] || w.m : 'list';
        var set = function (k, to, a, b) { if (v[k] == null) return; if (!isFinite(v[k])) throw new Error(k + ' は数で書いてください'); pos[to] = Math.max(a, Math.min(b, Number(v[k]))); }; set('x', 'x', 0, 479); set('y', 'y', 0, 359); set('width', 'width', 20, 480); set('height', 'height', 20, 360); set('min', 'sliderMin', -1e9, 1e9); set('max', 'sliderMax', -1e9, 1e9);
        await monSet(m, on, mode, pos); u.push({ o: 'mon', mon: m, on: w.on, m: w.m, pos: w.pos }); var q = monNow(m); return '「' + p.name + '」を' + (q.on ? '出しました（x ' + q.pos.x + '、y ' + q.pos.y + '。左上が 0, 0）' : '隠しました');
      },
      model_share: async function (p) {   // この端末にだけあるモデルを、部屋に置く
        if (!await X.mdLoad(String(p.name || ''))) throw new Error('モデル「' + p.name + '」がありません'); var r = await X.mdKeep(); if (!r.ok) throw new Error('モデルを部屋に置けませんでした（' + r.error + '）'); return 'ok';
      },
      model_file: async function (p) {
        var n = String(p.name || '').replace(/\.obj$/i, ''), v = p.props || {}, l = null, li = listVar(n + '.obj'), from = '作品のリスト「' + n + '.obj」';
        if (v.from !== 'list' && await X.mdLoad(n)) { var c = await X.mdOpen(n), q = await c.toObj(Math.max(0, Number(v.max_tris) || 0), !v.max_tris); l = q.lines || q.text.trim().split('\n'); from = 'モデル「' + n + '」'; } else if (li) l = li.value; if (!l) throw new Error('モデルも、リスト「' + n + '.obj」もありません');
        var z = await objZip(l, n), k = 'export-' + rand() + '.zip'; await X.putAsset(k, z.b); return JSON.stringify({ key: k, bytes: z.b.length, tris: z.tris, images: z.images, mats: z.mats, from: from });
      },
      save_sb3: async function () {
        var b = await vm.saveProjectSb3('arraybuffer'), k = 'export-' + rand() + '.sb3'; if (b instanceof Blob) b = await b.arrayBuffer(); await X.putAsset(k, new Uint8Array(b)); return 'SB3に保存しました（' + (b.byteLength / 1048576).toFixed(1) + 'MB。Scratchでも開ける形に変えてあります）。このリンクを使う人に渡してください。リンクを知っている人は、だれでもダウンロードできます:\n' + X.url('asset', 'room=' + X.ROOM + '&key=' + k);
      },
      undo: async function (p) {
        var l = Array.isArray(p.inv) ? p.inv : null, t = p.inv_text || ''; if (!l) { var s = stack.pop(); if (!s) throw new Error('この画面で戻せる素材の操作はありません'); l = s.inv; t = s.text; } else stack.pop();
        var said = await back(l); return '元に戻しました: ' + t + (said.length ? '\n' + said.join('\n') : '');
      }
    };
    /* 自分の担当なら結果を、そうでなければ null を返す */
    async function run(p) {
      var a = p.action, mine = OPS[a] && (!/^add_/.test(a) || p.url || p.data); if (!mine) return null; var u = [], m;
      try { m = await OPS[a](p, u); } catch (e) { if (u.length && a !== 'undo') { try { await back(u); } catch (_) {} } throw e; } return { msg: m, inv: a === 'undo' ? null : u };
    }
    function note(p, inv, msg) { if (inv && inv.length) { stack.push({ inv: inv, text: String(msg).split('\n')[0].slice(0, 120) }); if (stack.length > 30) stack.shift(); } }
    return { run: run, prepare: prepare, note: note };
  };
})();
