/*
 * バックパック — TurboWarp (scratch-gui) のバックパックを、React を使わない形に移したもの。
 * Copyright (c) Scratch Foundation / Thomas Weber (GarboMuffin) and TurboWarp contributors
 * 元のソース: https://github.com/TurboWarp/scratch-gui (b100469) — GNU GPL v3.0  https://www.gnu.org/licenses/gpl-3.0.html
 *   src/components/backpack, src/containers/backpack.jsx, src/lib/backpack/*, src/lib/tw-local-backpack-api.js,
 *   src/lib/drag-recognizer.js, src/lib/drop-area-hoc.jsx, src/components/drag-layer, src/components/sprite-selector-item,
 *   src/components/context-menu と、各 handleDrop (blocks / target-pane / stage-selector / costume-tab / sound-tab)
 * このファイルも GNU GPL v3.0 で配布する。
 */
(function () {
  'use strict';
  const JA = !/^en/i.test(new URLSearchParams(location.search).get('lang') || document.documentElement.lang || 'ja');
  const MSG = JA ? {header: 'バックパック', error: 'バックパックの読み込み時にエラーが発生しました', loading: '読み込み中...', empty: 'バックパックは空です', more: 'もっと', costume: 'コスチューム', sound: '音', script: 'スクリプト', sprite: 'スプライト', rename: '名前を変更', remove: '削除', newName: '新しい名前:'}
    : {header: 'Backpack', error: 'Error loading backpack', loading: 'Loading...', empty: 'Backpack is empty', more: 'More', costume: 'costume', sound: 'sound', script: 'script', sprite: 'sprite', rename: 'rename', remove: 'delete', newName: 'New name:'};
  const Drag = {SOUND: 'SOUND', COSTUME: 'COSTUME', SPRITE: 'SPRITE', BACKPACK_SOUND: 'BACKPACK_SOUND', BACKPACK_COSTUME: 'BACKPACK_COSTUME', BACKPACK_SPRITE: 'BACKPACK_SPRITE', BACKPACK_CODE: 'BACKPACK_CODE'};
  const dragTypeMap = {costume: Drag.BACKPACK_COSTUME, sound: Drag.BACKPACK_SOUND, script: Drag.BACKPACK_CODE, sprite: Drag.BACKPACK_SPRITE};
  const vm = () => window.__scaf && window.__scaf.vm;
  const ws = () => window.__inspWS;
  const el = (cls, text) => { const e = document.createElement('div'); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  const style = document.createElement('style');
  style.textContent = `
:root{--twbp-ui-primary:hsla(215,100%,95%,1);--twbp-ui-white:#fff;--twbp-line:hsla(0,0%,0%,.15);--twbp-text:hsla(225,15%,40%,1);--twbp-looks:#ff4c4c;--twbp-drop:#ff8c8c;--twbp-error:hsla(30,100%,55%,1);--twbp-shadow:hsla(0,0%,0%,.15)}
html[data-theme="dark"]{--twbp-ui-primary:#111;--twbp-ui-white:#111;--twbp-line:#ffffff26;--twbp-text:#eee}
.twbp-container{flex-shrink:1;position:relative;grid-row:3;grid-column:1/-1;min-width:0;font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-touch-callout:none}
.twbp-header{margin-top:.5rem;border:1px solid var(--twbp-line);background:var(--twbp-ui-white);padding:.25rem;text-align:center;font-size:.85rem;color:var(--twbp-text);transition:.2s;cursor:pointer;user-select:none;-webkit-user-select:none;border-top-right-radius:.5rem}
.twbp-list{position:relative;display:flex;flex-direction:row;align-items:center;border-right:1px solid var(--twbp-line);min-height:5.5rem}
.twbp-list-inner{position:absolute;top:0;left:0;width:100%;height:100%;display:flex;flex-direction:row;align-items:center;overflow-x:auto}
.twbp-drag-over:after{content:'';position:absolute;top:0;left:0;width:100%;height:100%;opacity:.75;background-color:var(--twbp-drop);transition:all .25s ease}
.twbp-status{width:100%;text-align:center;font-size:.85rem;color:var(--twbp-text)}.twbp-error{font-family:monospace}
.twbp-item{display:flex;flex-direction:column;justify-content:flex-start;position:relative;box-sizing:border-box;width:4rem;height:4.5rem;margin:0 .25rem;flex-shrink:0;overflow:hidden;font-size:.8rem;color:var(--twbp-text);border:2px solid var(--twbp-line);border-radius:.5rem;text-align:center;cursor:pointer;user-select:none;-webkit-user-select:none}
.twbp-item>div{background:var(--twbp-ui-primary)}
.twbp-item:hover{border:2px solid var(--twbp-looks);background:var(--twbp-ui-white)}.twbp-item:hover .twbp-image{filter:drop-shadow(0 0 2px var(--twbp-line))}
.twbp-image-outer{position:relative;width:100%;height:100%;transform:translateZ(0)}.twbp-image-inner{position:absolute;width:100%;height:100%;display:flex;justify-content:center;align-items:center}
.twbp-image{user-select:none;-webkit-user-select:none;pointer-events:none;max-width:32px;max-height:32px}
.twbp-info{padding:.25rem;border-bottom-left-radius:.25rem;border-bottom-right-radius:.25rem;font-size:.625rem;color:var(--twbp-text);line-height:normal}
.twbp-name,.twbp-details{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.twbp-details{margin-top:.125rem;font-size:.5rem}
.twbp-more{flex-shrink:0;background:var(--twbp-looks);color:#fff;font-weight:bold;border-radius:.5rem;font-size:.85rem;padding:.5rem;margin:.5rem;cursor:pointer}
.twbp-layer{position:fixed;pointer-events:none;z-index:2147483000;left:0;top:0;width:100%;height:100%;direction:ltr}.twbp-layer>div{position:absolute}
.twbp-layer img{max-width:80px;max-height:80px;min-width:50px;min-height:50px;margin-left:-50%;margin-top:-50%;padding:.25rem;border:2px solid var(--twbp-looks);background:var(--twbp-ui-white);border-radius:.5rem;box-shadow:5px 5px 5px var(--twbp-shadow)}
.twbp-menu{position:fixed;min-width:130px;box-sizing:border-box;padding:5px 0;margin:2px 0 0;font:.85rem "Helvetica Neue",Helvetica,Arial,sans-serif;text-align:left;color:var(--twbp-text);background-color:var(--twbp-ui-white);border:1px solid var(--twbp-line);border-radius:.25rem;box-shadow:0 0 5px 1px var(--twbp-shadow);z-index:2147483001}
.twbp-menu>div{padding:8px 12px;white-space:nowrap;cursor:pointer;transition:.1s ease}.twbp-menu>div:hover{background:var(--twbp-looks);color:#fff}.twbp-menu>div.danger:hover{background:var(--twbp-error)}
.twbp-raised{background-color:var(--twbp-drop)!important}
@media (max-width:700px),(max-height:520px){.twbp-header{margin-top:0;border-radius:0}.twbp-container{padding-bottom:env(safe-area-inset-bottom)}}`;
  document.head.appendChild(style);

  /* ---------- src/lib/touch-utils.js, tw-base64-utils.js ---------- */
  const getEventXY = e => {
    if (e.touches && e.touches[0]) return {x: e.touches[0].clientX, y: e.touches[0].clientY};
    if (e.changedTouches && e.changedTouches[0]) return {x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY};
    return {x: e.clientX, y: e.clientY};
  };
  const base64ToArrayBuffer = base64 => {
    const binaryString = atob(base64), len = binaryString.length, array = new Uint8Array(len);
    for (let i = 0; i < len; i++) array[i] = binaryString.charCodeAt(i);
    return array.buffer;
  };
  const arrayBufferToBase64 = buffer => {
    const bytes = new Uint8Array(buffer), chunkSize = 3 * 8192;
    let base64 = '';
    for (let i = 0; i < bytes.length; i += chunkSize) base64 += btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
    return base64;
  };

  /* ---------- src/lib/drag-recognizer.js ---------- */
  class DragRecognizer {
    constructor ({onDrag = (() => {}), onDragEnd = (() => {}), touchDragAngle = 70, distanceThreshold = 3, horizontal = (() => false)}) {
      this._onDrag = onDrag; this._onDragEnd = onDragEnd; this._touchDragAngle = touchDragAngle; this._distanceThreshold = distanceThreshold;
      this._horizontal = horizontal; // BoostFrog: 横に送る一覧では、横の動きを「送る」、縦の動きを「つかむ」とみなす
      this._initialOffset = null; this._gestureState = 'unidentified';
      this._handleMove = this._handleMove.bind(this); this._handleEnd = this._handleEnd.bind(this);
    }
    start (event) {
      if (typeof event.button === 'number' && event.button !== 0) return;
      this._initialOffset = getEventXY(event);
      this._bindListeners();
    }
    gestureInProgress () { return this._gestureState !== 'unidentified'; }
    reset () { this._unbindListeners(); this._initialOffset = null; this._gestureState = 'unidentified'; }
    _bindListeners () {
      window.addEventListener('mouseup', this._handleEnd);
      window.addEventListener('mousemove', this._handleMove);
      window.addEventListener('touchend', this._handleEnd);
      window.addEventListener('touchcancel', this._handleEnd);
      // touchmove must be marked as non-passive, or else it cannot prevent scrolling
      window.addEventListener('touchmove', this._handleMove, {passive: false});
    }
    _unbindListeners () {
      window.removeEventListener('mouseup', this._handleEnd);
      window.removeEventListener('mousemove', this._handleMove);
      window.removeEventListener('touchend', this._handleEnd);
      window.removeEventListener('touchcancel', this._handleEnd);
      window.removeEventListener('touchmove', this._handleMove, {passive: false});
    }
    _handleMove (event) {
      if (this._gestureState === 'scroll') return;
      const currentOffset = getEventXY(event);
      if (!this.gestureInProgress()) {
        const dx = currentOffset.x - this._initialOffset.x;
        const dy = currentOffset.y - this._initialOffset.y;
        const dragDistance = Math.sqrt((dx * dx) + (dy * dy));
        if (dragDistance < this._distanceThreshold) return;
        // For touch moves, additionally check if the angle suggests drag vs. scroll
        if (event.type === 'touchmove') {
          let angle = Math.atan2(dy, dx) / Math.PI * 180;
          angle = Math.abs(angle);
          if (angle > 90) angle = 180 - angle;
          if (this._horizontal()) angle = 90 - angle;
          this._gestureState = angle > this._touchDragAngle ? 'scroll' : 'drag';
        } else {
          this._gestureState = 'drag';
        }
      }
      if (this._gestureState === 'drag') {
        this._onDrag(currentOffset, this._initialOffset);
        if (event.cancelable) event.preventDefault();
      }
    }
    _handleEnd (event) {
      this.reset();
      this._onDragEnd(event.type === 'touchcancel');
    }
  }

  /* ---------- reducers/asset-drag, drop-area-hoc.jsx, drag-layer ---------- */
  let dragInfo = {dragging: false, currentOffset: null, img: null};
  const areas = [];
  let layer = null;
  const inRect = (o, r) => r && o.x > r.left && o.x < r.right && o.y > r.top && o.y < r.bottom;
  function updateAssetDrag (next) {
    const prev = dragInfo;
    dragInfo = Object.assign({}, prev, next);
    if (dragInfo.dragging && !prev.dragging) areas.forEach(a => { const r = a.el(); a.rect = r && r.offsetParent !== null ? r.getBoundingClientRect() : null; });
    if (dragInfo.dragging) {
      areas.forEach(a => { const over = a.types.includes(dragInfo.dragType) && inRect(dragInfo.currentOffset, a.rect); if (over !== !!a.over || a.move) { a.over = over; a.show(over, dragInfo); } });
      if (!layer) { layer = el('twbp-layer'); const w = el(), i = new Image(); i.draggable = false; w.appendChild(i); layer.appendChild(w); document.body.appendChild(layer); }
      const i = layer.querySelector('img'); if (dragInfo.img && i.getAttribute('src') !== dragInfo.img) i.src = dragInfo.img;
      layer.firstChild.style.transform = `translate(${dragInfo.currentOffset.x}px, ${dragInfo.currentOffset.y}px)`;
    } else if (prev.dragging) {
      if (layer) { layer.remove(); layer = null; }
      areas.forEach(a => { if (a.over) { a.over = false; a.show(false, prev); if (!next.cancel) a.drop(prev); } });
    }
  }
  /* sprite-selector-item.jsx のドラッグの部分 */
  function dragSource (node, getData, horizontal) {
    const rec = new DragRecognizer({horizontal,
      onDrag: currentOffset => { const d = node.__twbp || (node.__twbp = getData()); updateAssetDrag(Object.assign({currentOffset, dragging: true}, d)); node.__noClick = true; },
      onDragEnd: cancel => { node.__twbp = null; if (dragInfo.dragging) updateAssetDrag({img: null, dragging: false, cancel}); setTimeout(() => { node.__noClick = false; }); }});
    const start = e => { if (!(e.target.closest && e.target.closest('button,input') && e.target.closest('button,input') !== node)) rec.start(e); };
    node.addEventListener('dragstart', e => e.preventDefault()); // 中の画像がブラウザの機能でつかまれないように
    node.addEventListener('mousedown', start); node.addEventListener('touchstart', start, {passive: true});
    node.addEventListener('click', e => { if (node.__noClick) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    return rec;
  }

  /* ---------- src/lib/backpack/*-payload.js ---------- */
  const createThumbnail = dataUrl => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const maxDimension = 96; // 3x the maximum displayed size of 32px
      if (image.height < 1 || image.width < 1) {
        canvas.width = canvas.height = maxDimension;
      } else {
        if (image.height > image.width) {
          canvas.height = maxDimension;
          canvas.width = (maxDimension / image.height) * image.width;
        } else {
          canvas.width = maxDimension;
          canvas.height = (maxDimension / image.width) * image.height;
        }
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      }
      resolve(canvas.toDataURL('image/png').replace('data:image/png;base64,', ''));
    };
    image.onerror = err => { reject(err); };
    image.src = dataUrl;
  });
  const inlineStyles = (node, properties) => {
    [].forEach.call(node.children, c => inlineStyles(c, properties));
    const computed = getComputedStyle(node);
    properties.forEach(p => { node.style[p] = computed.getPropertyValue(p); });
  };
  const blockToImage = blockId => {
    const block = ws().getBlockById(blockId);
    const blockSvg = block.getSvgRoot().cloneNode(true /* deep */);
    return new Promise(resolve => {
      setTimeout(() => {
        blockSvg.style.display = '';
        [blockSvg, ...blockSvg.querySelectorAll('.blocklyCulled')].forEach(n => n.classList.remove('blocklyCulled')); // 画面外のブロックを隠す目印
        blockSvg.style.transform = ''; // ドラッグ中の位置が残っていると、絵が枠の外へずれる
        blockSvg.innerHTML = blockSvg.innerHTML.replace(/&nbsp;/g, ' ');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.appendChild(blockSvg);
        // Needs to be on the DOM to get CSS properties and correct sizing
        document.body.appendChild(svg);
        const padding = 10;
        const extraHatPadding = 16;
        const topPadding = padding + (blockSvg.getAttribute('data-shapes') === 'hat' ? extraHatPadding : 0);
        blockSvg.setAttribute('transform', `translate(${padding} ${topPadding})`);
        const bounds = blockSvg.getBoundingClientRect();
        svg.setAttribute('width', bounds.width + (2 * padding));
        svg.setAttribute('height', bounds.height + (2 * padding));
        inlineStyles(svg, ['fill', 'font-family', 'font-size', 'font-weight']);
        const svgString = (new XMLSerializer()).serializeToString(svg);
        svg.parentNode.removeChild(svg);
        resolve(`data:image/svg+xml;utf-8,${encodeURIComponent(svgString)}`);
      }, 10);
    });
  };
  const codePayload = ({blockObjects, topBlockId}) => {
    const payload = {type: 'script', name: 'code', mime: 'application/json', body: arrayBufferToBase64(new TextEncoder().encode(JSON.stringify(blockObjects)).buffer)};
    return blockToImage(topBlockId).then(createThumbnail).then(thumbnail => { payload.thumbnail = thumbnail; return payload; });
  };
  const costumePayload = costume => {
    const payload = {type: 'costume', name: costume.name, mime: '', body: vm().getExportedCostumeBase64(costume), thumbnail: ''};
    switch (costume.dataFormat) {
    case 'svg': payload.mime = 'image/svg+xml'; break;
    case 'png': payload.mime = 'image/png'; break;
    case 'jpg': payload.mime = 'image/jpeg'; break;
    default: return Promise.reject(new Error(`Cannot serialize for format: ${costume.dataFormat}`));
    }
    return createThumbnail(costume.asset.encodeDataURI()).then(thumbnail => { payload.thumbnail = thumbnail; return payload; });
  };
  const soundThumbnail = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAACXBIWXMAAAlyAAAJcgErz99GAAAAGXRFWHRTb2Z0d2FyZQB3d3cuaW5rc2NhcGUub3Jnm+48GgAAAYBQTFRF////AAAAgICAZmZmVVWASW1tYGCAVVVxTWaAVVWAW1ttWlp4VWNxUV55WVlzXFxwWGJ2VV5xW1t2WGFyWlpzWGB4VV10WmJ4V15yVVtzV110VWB3WV50V1x3VWB1V1x1VV9zWF12WF10VV50Vl91WFx1Vl9zVl52V191Vl13WWB1Vl11WF90V151WF92Vl91WF51Vl91WF50V192WF12V191Vl52WF10V151WF92V150V191WF11V152V150WF91WF51V111WF52WF11Vl51V151Vl50Vl11V151V150V111WF52V151V192V191V111V111V151V111V150V151Vl51V191V151V151Vl11Vl51V151WF51WF51V151WF51WF52V151V151V151V152V150V151V151V151V151Vl51V151Vl52V191Vl51V151V151V151V151V151V151V151V151V151V151V151V151V151V151V151V151V151ZcERRAAAAH90Uk5TAAECBQYHCAkKDA4REhMUGRobHB0fICEiJiosLS4vMDIzNDc5Oz0+QUZHSEpLTE5TV1laW11eX2NkZmdpa2xydHp+gIOFh4iOkJWZmpucn6GkpaytsLGys7W3vb7AxsfJzM/R2Nnb3t/g4ePk5ujp6+3u7/Dx9Pb3+Pn6+/z9/q0U6K8AAAHASURBVFjD7ZVXV8JAEEYDomAXEbuiggXBgr2jKNgLWLBiQcSOYEWU+esyG8WD7kYSXnzI95J7hsw9G7KZ5Tg5cuT8/1Q65nuyMugffQGAowKp7QonkCxI7Fet8f1wJa0/d+ezH14k9WtPICOB+QZYAqs/vKQS7laaNuPAEmjxzcwye1unXIveEKQkVdCNpecSenv+LlDCC5SGGgVeDaQ2RxdsA1NgCAIclyIdYC2STeuvA6ZA6Ufy4RrMpNhJE/SzBUU8duEGPUNapQmGBVZwQXAfb3MhnYoUcOME47oEtiG954kU5EQI25KP0yRSwHkIOxHvkSxiBTOElxGDSL1iBQ5I/vkBpAGxghXC5CMIsTaCkEBB1g0jCdS8IzVTBEMCAgvPtQk0EiqmCKwCAh9BP6Id6Zq2kTS3TEEhjxN42yHSFvVr7IiyBKo7pEt1AqvIsBmkf88NG2HGI/TFAJ7akdxYiwocFupym/v192usnrRX4FX3hrX1P2ZqmUd4pMUNf47lsRhDUI8lbxqD3fLIGOvOOAT06RwNjV9Hw8OPH/TGNA/silP4HkOSUkQGcLRFsoDLmT4P75k4OXLkyEkzH2pOgd/43vP4AAAAAElFTkSuQmCC';
  const soundPayload = sound => {
    const payload = {type: 'sound', name: sound.name, thumbnail: soundThumbnail, mime: '', body: sound.asset.encodeDataURI().replace(/^data:[^,]*,/, '')};
    switch (sound.dataFormat) {
    case 'wav': payload.mime = 'audio/x-wav'; break;
    case 'mp3': payload.mime = 'audio/mp3'; break;
    default: return Promise.reject(new Error(`Cannot serialize for format: ${sound.dataFormat}`));
    }
    return Promise.resolve(payload);
  };
  const spritePayload = id => {
    const target = vm().runtime.getTargetById(id);
    if (!target) return Promise.reject(new Error(`Sprite ${id} does not exist`));
    return vm().exportSprite(id, 'base64').then(zippedSprite => createThumbnail(target.sprite.costumes[target.currentCostume].asset.encodeDataURI())
      .then(thumbnail => ({type: 'sprite', name: target.sprite.name, mime: 'application/zip', body: zippedSprite, thumbnail})));
  };
  const placeInViewport = payload => {
    const topBlock = (payload.extensionURLs ? payload.blocks : payload).find(i => i.topLevel);
    if (topBlock) { topBlock.x = 30 / .675; topBlock.y = 30 / .675; }
    return payload;
  };

  /* ---------- src/lib/tw-local-backpack-api.js ---------- */
  // Special constants -- do not change without care.
  const DATABASE_NAME = 'TW_Backpack', DATABASE_VERSION = 1, STORE_NAME = 'backpack';
  const idbItemToBackpackItem = item => {
    const storage = vm().runtime.storage;
    item.id = `${item.id}`;
    item.thumbnailUrl = `data:;base64,${item.type === 'sound' ? soundThumbnail : arrayBufferToBase64(item.thumbnailData)}`;
    let assetType;
    if (item.type === 'script') {
      item.bodyUrl = `data:application/json;base64,${arrayBufferToBase64(item.bodyData)}`;
    } else if (item.type === 'sprite') {
      item.bodyUrl = `data:application/zip;base64,${arrayBufferToBase64(item.bodyData)}`;
    } else if (item.type === 'costume') {
      if (item.mime === 'image/svg+xml') assetType = storage.AssetType.ImageVector;
      else if (item.mime === 'image/png' || item.mime === 'image/jpeg') assetType = storage.AssetType.ImageBitmap;
    } else if (item.type === 'sound') {
      assetType = storage.AssetType.Sound;
    }
    if (assetType) {
      const extension = assetType.runtimeFormat;
      item.body = `${item.bodyMD5}.${extension}`;
      storage.builtinHelper._store(assetType, extension, new Uint8Array(item.bodyData), item.bodyMD5);
    }
    return item;
  };
  let _db;
  const openDB = () => new Promise((resolve, reject) => {
    if (_db) { resolve(_db); return; }
    if (!window.indexedDB) { reject(new Error('indexedDB is not supported')); return; }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = event => { event.target.result.createObjectStore(STORE_NAME, {keyPath: 'id', autoIncrement: true}); };
    request.onsuccess = event => { _db = event.target.result; resolve(_db); };
    request.onerror = event => { reject(new Error(`DB error: ${event.target.error}`)); };
  });
  const runTransaction = async (mode, errorDescription, callback) => {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      let handledError = null;
      const transaction = db.transaction(STORE_NAME, mode);
      transaction.oncomplete = () => { resolve(); };
      transaction.onabort = () => { reject(handledError || new Error(`${errorDescription}: ${transaction.error}`)); };
      const withErrorHandling = fn => (...args) => { try { fn(...args); } catch (e) { handledError = e; transaction.abort(); } };
      withErrorHandling(callback)(transaction.objectStore(STORE_NAME), withErrorHandling);
    });
  };
  const getBackpackContents = async ({limit, offset}) => {
    const idbItems = [];
    await runTransaction('readonly', 'Getting contents', (store, withErrorHandling) => {
      const request = store.openCursor(null, 'prev');
      let first = true;
      request.onsuccess = withErrorHandling(() => {
        const cursor = request.result;
        if (!cursor) return;
        if (first) { first = false; if (offset !== 0) { cursor.advance(offset); return; } }
        if (idbItems.length < limit) { idbItems.push(cursor.value); cursor.continue(); }
      });
    });
    return idbItems.map(idbItemToBackpackItem);
  };
  const saveBackpackObject = async ({type, mime, name, body, thumbnail}) => {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (_) {}
    const bodyData = base64ToArrayBuffer(body);
    const idbItem = {type, mime, name, bodyData, bodyMD5: vm().runtime.storage.md5(new Uint8Array(bodyData)), thumbnailData: base64ToArrayBuffer(thumbnail)};
    let backpackItem;
    await runTransaction('readwrite', 'Saving object', (store, withErrorHandling) => {
      const putRequest = store.put(idbItem);
      putRequest.onsuccess = withErrorHandling(() => { idbItem.id = putRequest.result; backpackItem = idbItemToBackpackItem(idbItem); });
    });
    return backpackItem;
  };
  const deleteBackpackObject = ({id}) => runTransaction('readwrite', 'Deleting object', store => { store.delete(+id); });
  const updateBackpackObject = async ({id, name}) => {
    let backpackItem;
    await runTransaction('readwrite', 'Updating object', (store, withErrorHandling) => {
      const getRequest = store.get(+id);
      getRequest.onsuccess = withErrorHandling(() => {
        const newItem = Object.assign({}, getRequest.result, {name});
        const putRequest = store.put(newItem);
        putRequest.onsuccess = withErrorHandling(() => { backpackItem = idbItemToBackpackItem(newItem); });
      });
    });
    return backpackItem;
  };

  /* ---------- src/containers/backpack.jsx + src/components/backpack/backpack.jsx ---------- */
  const state = {blockDragOutsideWorkspace: false, blockDragOverBackpack: false, dragOver: false, error: false, itemsPerPage: 20, moreToLoad: false, loading: false, expanded: false, contents: []};
  let root = null, list = null;
  function setState (s) { Object.assign(state, s); render(); }
  function handleError (error) { setState({error: `${error}`, loading: false}); console.error('[backpack]', error); }
  function resize () { const w = ws(); if (w && window.Blockly) try { Blockly.svgResize(w); } catch (_) {} window.dispatchEvent(new Event('resize')); }
  function handleToggle () {
    const expanded = !state.expanded;
    setState({expanded, contents: []});
    // Emit resize on window to get blocks to resize
    resize();
    if (expanded) getContents();
  }
  function getContents () {
    setState({loading: true, error: false});
    return getBackpackContents({offset: state.contents.length, limit: state.itemsPerPage})
      .then(contents => setState({contents: state.contents.concat(contents), moreToLoad: contents.length === state.itemsPerPage, loading: false})).catch(handleError);
  }
  async function add (payload) {
    setState({loading: true, error: false});
    try {
      const item = await saveBackpackObject(await payload);
      setState({loading: false, contents: state.expanded ? [item].concat(state.contents) : []});
      return true;
    } catch (error) { handleError(error); return false; }
  }
  function handleDrop (info) {
    const payloader = {[Drag.COSTUME]: costumePayload, [Drag.SOUND]: soundPayload, [Drag.SPRITE]: spritePayload}[info.dragType];
    if (payloader) add(payloader(info.payload));
  }
  function handleDelete (id) {
    setState({loading: true});
    deleteBackpackObject({id}).then(() => setState({loading: false, contents: state.contents.filter(o => o.id !== id)})).catch(handleError);
  }
  function handleRename (id) {
    const item = state.contents.find(i => i.id === id);
    const newName = prompt(MSG.newName, item.name);
    if (!newName) return;
    setState({loading: true});
    updateBackpackObject({id, name: newName}).then(newItem => setState({loading: false, contents: state.contents.map(i => (i === item ? newItem : i))})).catch(handleError);
  }
  /* ContextMenuTrigger / ContextMenu */
  let menu = null;
  function closeMenu () { if (menu) { menu.remove(); menu = null; } }
  function openMenu (item, x, y) {
    closeMenu(); menu = el('twbp-menu');
    const put = (text, fn, cls) => { const d = el(cls, text); d.onclick = () => { closeMenu(); fn(item.id); }; menu.appendChild(d); };
    if (item.type !== 'sprite') put(MSG.rename, handleRename);
    put(MSG.remove, handleDelete, 'danger');
    document.body.appendChild(menu);
    menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px'; menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight - 2)) + 'px';
  }
  ['mousedown', 'touchstart', 'wheel'].forEach(n => document.addEventListener(n, e => { if (menu && !menu.contains(e.target)) closeMenu(); }, {capture: true, passive: true}));
  document.addEventListener('keydown', e => { if (menu && e.key === 'Escape') { e.stopImmediatePropagation(); closeMenu(); } }, true);

  function itemNode (item) {
    const n = el('twbp-item'), outer = el('twbp-image-outer'), inner = el('twbp-image-inner'), img = new Image(), info = el('twbp-info');
    img.className = 'twbp-image'; img.draggable = false; img.src = item.thumbnailUrl;
    inner.appendChild(img); outer.appendChild(inner);
    info.append(el('twbp-name', MSG[item.type]), el('twbp-details', item.name));
    n.append(outer, info);
    const rec = dragSource(n, () => ({img: item.thumbnailUrl, dragType: dragTypeMap[item.type], payload: item}), () => true);
    n.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); if (!rec.gestureInProgress()) { rec.reset(); openMenu(item, e.clientX, e.clientY); } });
    // iPhone / iPad には contextmenu がないので、長押し(react-contextmenu と同じ1秒)で出す
    let hold = 0;
    n.addEventListener('touchstart', e => { const {x, y} = getEventXY(e); clearTimeout(hold); hold = setTimeout(() => { if (!menu && !rec.gestureInProgress()) { rec.reset(); openMenu(item, x, y); } }, 1000); }, {passive: true});
    ['touchmove', 'touchend', 'touchcancel'].forEach(k => n.addEventListener(k, () => clearTimeout(hold), {passive: true}));
    return n;
  }
  function render () {
    if (!root) return;
    if (!state.expanded) { if (list) { list.remove(); list = null; } return; }
    if (!list) { list = el('twbp-list'); root.appendChild(list); }
    list.classList.toggle('twbp-drag-over', state.dragOver || state.blockDragOverBackpack);
    const key = [state.error, state.loading, state.moreToLoad, state.contents.map(i => i.id + i.name)].join('|');
    if (list.__key === key) return; list.__key = key; list.textContent = '';
    if (state.error !== false) {
      const s = el('twbp-status', MSG.error); s.appendChild(el('twbp-error', state.error)); list.appendChild(s);
    } else if (state.loading) list.appendChild(el('twbp-status', MSG.loading));
    else if (!state.contents.length) list.appendChild(el('twbp-status', MSG.empty));
    else {
      const inner = el('twbp-list-inner'); state.contents.forEach(i => inner.appendChild(itemNode(i)));
      if (state.moreToLoad) { const m = el('twbp-more', MSG.more); m.onclick = getContents; inner.appendChild(m); }
      list.appendChild(inner);
    }
  }
  function mount () {
    const main = document.querySelector('#inspectorBackdrop .inspector-main');
    if (!main || (root && root.parentNode === main)) return;
    if (!root) { root = el('twbp-container'); root.id = 'twBackpack'; const h = el('twbp-header', MSG.header); h.onclick = handleToggle; root.appendChild(h); }
    main.appendChild(root); render(); resize();
  }

  /* ブロックのドラッグ (handleBlockDragUpdate / handleMouseEnter / handleBlockDragEnd) */
  let last = {x: 0, y: 0};
  const overList = () => !!list && inRect(last, list.getBoundingClientRect());
  function track (e) { last = getEventXY(e); if (state.blockDragOutsideWorkspace || state.blockDragOverBackpack) { const o = state.blockDragOutsideWorkspace && overList(); if (o !== state.blockDragOverBackpack) setState({blockDragOverBackpack: o}); } }
  ['pointermove', 'mousemove', 'touchmove', 'pointerup', 'touchend'].forEach(n => document.addEventListener(n, track, {capture: true, passive: true}));
  function hook () {
    const v = vm(), B = window.Blockly;
    if (v && !v.__twBackpack) {
      v.__twBackpack = true;
      v.on('BLOCK_DRAG_UPDATE', outside => { state.blockDragOutsideWorkspace = outside; if (outside && overList()) setState({blockDragOverBackpack: true}); });
      v.on('BLOCK_DRAG_END', (blocks, topBlockId) => {
        if (state.blockDragOverBackpack) add(codePayload({blockObjects: v.exportStandaloneBlocks(blocks), topBlockId}));
        setState({blockDragOverBackpack: false, blockDragOutsideWorkspace: false});
      });
    }
    // ブロック一覧の下はごみ箱扱いになるので、バックパックの上では消さない
    if (B && B.WorkspaceSvg && !B.WorkspaceSvg.prototype.__twBackpack) {
      B.WorkspaceSvg.prototype.__twBackpack = true;
      const old = B.WorkspaceSvg.prototype.isDeleteArea;
      B.WorkspaceSvg.prototype.isDeleteArea = function (e) { return root && root.offsetParent && inRect({x: e.clientX, y: e.clientY}, root.getBoundingClientRect()) ? null : old.call(this, e); };
    }
  }
  setInterval(() => { hook(); mount(); }, 700);
  new MutationObserver(mount).observe(document.documentElement, {subtree: true, childList: true});

  /* ---------- 置く場所 (各 handleDrop) ---------- */
  const tab = name => { const b = document.querySelector(`.inspector-tab[data-inspector-tab="${name}"]`); if (b && !b.classList.contains('is-active')) b.click(); };
  const refresh = () => { try { window.__twRenderInspector && window.__twRenderInspector(); } catch (e) { console.warn(e); } };
  const fail = e => { console.error('[backpack]', e); alert(`${e && e.message || e}`); };
  const fetchAs = (uri, as) => fetch(uri).then(r => r[as]());
  const code = [Drag.BACKPACK_CODE], assets = [Drag.BACKPACK_COSTUME, Drag.BACKPACK_SOUND];
  const area = a => areas.push(a);
  const tint = q => on => { const e = document.querySelector(q); if (e) { if (getComputedStyle(e).position === 'static') e.style.position = 'relative'; e.classList.toggle('twbp-drag-over', on); } };

  area({types: [Drag.COSTUME, Drag.SOUND, Drag.SPRITE], el: () => list || {offsetParent: null}, show: on => setState({dragOver: on}), drop: handleDrop});
  /* blocks.jsx */
  area({types: code, el: () => document.querySelector('#inspectorBackdrop .inspector-workspace-stage'), show: tint('#inspectorBackdrop .inspector-workspace-stage'), drop: info => {
    const v = vm(), w = ws(), id = v.editingTarget.id;
    fetchAs(info.payload.bodyUrl, 'json').then(payload => {
      const topBlock = (payload.extensionURLs ? payload.blocks : payload).find(i => i.topLevel);
      if (topBlock) { const p = new DOMPoint(info.currentOffset.x, info.currentOffset.y).matrixTransform(w.getCanvas().getScreenCTM().inverse()); topBlock.x = p.x; topBlock.y = p.y; }
      return window.__twBackpackInsert(payload, id);
    }).catch(fail);
  }});
  /* costume-tab.jsx, sound-tab.jsx */
  area({types: assets, el: () => document.querySelector('#inspectorBackdrop .tw-ed-list'), show: tint('#inspectorBackdrop .tw-ed-list'), drop: info => addAsset(info).then(() => { tab(info.dragType === Drag.BACKPACK_COSTUME ? 'costumes' : 'sounds'); refresh(); }).catch(fail)});
  function addAsset (info, targetId) {
    return info.dragType === Drag.BACKPACK_COSTUME ? vm().addCostume(info.payload.body, {name: info.payload.name}, targetId) : vm().addSound({md5: info.payload.body, name: info.payload.name}, targetId);
  }
  /* target-pane.jsx, stage-selector.jsx */
  let hovered = null;
  const tileAt = o => { const x = document.elementFromPoint(o.x, o.y); return x && x.closest('#inspectorTargets .inspector-target-button'); };
  area({move: true, types: [Drag.SPRITE, Drag.COSTUME, Drag.SOUND, Drag.BACKPACK_SPRITE, ...assets, ...code], el: () => document.querySelector('#inspectorBackdrop .inspector-sidebar') || document.getElementById('inspectorTargets'),
    show: (on, info) => {
      const host = document.getElementById('inspectorTargets'), t = on && info.dragType !== Drag.BACKPACK_SPRITE ? tileAt(info.currentOffset) : null;
      if (host) host.classList.toggle('twbp-raised', on && info.dragType === Drag.BACKPACK_SPRITE);
      if (t !== hovered && (on || hovered)) { if (hovered) hovered.classList.remove('twbp-raised', 'dropat'); if (t && t.dataset.twId !== info.payload) t.classList.add(info.dragType === Drag.SPRITE ? 'dropat' : 'twbp-raised'); if (on) hovered = t; }
      if (!on && hovered) hovered.classList.remove('twbp-raised', 'dropat');
    },
    drop: info => {
      const v = vm(), id = hovered && hovered.dataset.twId, target = id && v.runtime.getTargetById(id); hovered = null;
      if (info.dragType === Drag.BACKPACK_SPRITE) {
        fetchAs(info.payload.bodyUrl, 'arrayBuffer').then(zip => v.addSprite(zip)).then(() => select(v.editingTarget.id)).catch(fail);
      } else if (!target) return;
      else if (info.dragType === Drag.SPRITE) { if (info.reorder) info.reorder(id); }
      else if (info.dragType === Drag.COSTUME) { if (id !== v.editingTarget.id) v.shareCostumeToTarget(info.index, id); }
      else if (info.dragType === Drag.SOUND) { if (id !== v.editingTarget.id) v.shareSoundToTarget(info.index, id); }
      else if (info.dragType === Drag.BACKPACK_CODE) fetchAs(info.payload.bodyUrl, 'json').then(p => window.__twBackpackInsert(placeInViewport(p), id)).catch(fail);
      else addAsset(info, id).then(() => { if (id === v.editingTarget.id) refresh(); }).catch(fail);
    }});
  function select (id) {
    const a = document.querySelector('#inspectorTargets .inspector-target-button'); if (a) a.click();
    setTimeout(() => { const t = document.querySelector(`#inspectorTargets .inspector-target-button[data-tw-id="${CSS.escape(id)}"]`); if (t) t.click(); }, 60);
  }
  window.__twBackpackInsert = (payload, id) => {
    const v = vm();
    return Promise.resolve(v.shareBlocksToTarget(payload, id)).then(() => { const t = v.runtime.getTargetById(id); if (t && t.fixUpVariableReferences) t.fixUpVariableReferences(); v.runtime.emitProjectChanged(); if (id === v.editingTarget.id) refresh(); });
  };

  /* ---------- つかむ所: スプライト、コスチューム、音 ---------- */
  const horizontalList = q => () => { const h = document.querySelector(q); return !!h && h.scrollWidth > h.clientWidth + 4; };
  const thumb = c => c.asset.encodeDataURI();
  let itemOver = null;
  document.addEventListener('mousemove', e => markItem(getEventXY(e)), true); document.addEventListener('touchmove', e => markItem(getEventXY(e)), {capture: true, passive: true});
  function markItem (o) {
    const x = dragInfo.dragging && dragInfo.reorderItem ? document.elementFromPoint(o.x, o.y) : null, t = x && x.closest('.tw-ed-item');
    if (t !== itemOver) { if (itemOver) itemOver.classList.remove('dropat'); itemOver = t; if (t) t.classList.add('dropat'); }
  }
  window.__twBackpack = {
    toggle: () => { mount(); handleToggle(); },
    /* index.html の twHookReorder から呼ぶ */
    asset: (node, i, kind, side, onMove) => {
      node.draggable = false; node.__twIndex = i;
      dragSource(node, () => {
        const s = vm().editingTarget.sprite, a = (kind === 'costume' ? s.costumes : s.sounds)[i];
        return {img: kind === 'costume' ? thumb(a) : `data:;base64,${soundThumbnail}`, dragType: kind === 'costume' ? Drag.COSTUME : Drag.SOUND, payload: a, index: i, reorder: null, reorderItem: true};
      }, () => side.scrollWidth > side.clientWidth + 4);
      const end = () => { const t = itemOver; if (!node.__twbp || !t) return; itemOver = null; t.classList.remove('dropat'); if (t !== node && t.parentNode === side) onMove(i, t.__twIndex); };
      window.addEventListener('mouseup', function f () { if (!node.isConnected) return window.removeEventListener('mouseup', f, true); end(); }, true);
      node.addEventListener('touchend', end);
    },
    sprite: (node, id, reorder) => {
      node.draggable = false;
      dragSource(node, () => { const t = vm().runtime.getTargetById(id); return {img: thumb(t.sprite.costumes[t.currentCostume]), dragType: Drag.SPRITE, payload: id, reorder, reorderItem: false}; }, horizontalList('#inspectorTargets'));
    },
    /* スマホの操作バーの「しまう」 */
    script: block => {
      const v = vm(), all = v.editingTarget.blocks._blocks, out = [];
      const visit = (id, top) => { const b = all[id]; if (!b) return; const c = JSON.parse(JSON.stringify(b)); if (top) { c.parent = null; c.topLevel = true; c.x = c.x || 0; c.y = c.y || 0; } out.push(c); Object.keys(b.inputs).forEach(k => { visit(b.inputs[k].block); if (b.inputs[k].shadow !== b.inputs[k].block) visit(b.inputs[k].shadow); }); if (b.next) visit(b.next); };
      visit(block.id, true);
      return add(codePayload({blockObjects: v.exportStandaloneBlocks(out), topBlockId: block.id}));
    }
  };
})();
