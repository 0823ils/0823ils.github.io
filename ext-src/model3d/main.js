/* 拡張機能「3D」: GLB の3Dモデルを、リストに入れずに、そのままステージに描く。
   モデルは、見本の絵の PNG の中（glTf という付け足しの区画）に入れて、コスチュームとして作品に持たせる。だから、保存・共同編集・コピーがふつうの絵と同じようにできる。
   描くのは three.js（MIT）。作り方は README.md */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { OBB } from 'three/addons/math/OBB.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import look from './look.js';

(function (Scratch) {
  'use strict';
  if (!Scratch.extensions.unsandboxed) throw new Error('「隔離せずに実行」で読み込んでください');
  const vm = Scratch.vm, rt = vm.runtime, V3 = THREE.Vector3, D2R = Math.PI / 180, num = x => { x = Number(x); return Number.isFinite(x) ? x : 0; }, str = x => String(x == null ? '' : x), PHONE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

  /* ---------- PNG の中のモデル ---------- */
  const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
  const crc = (b, s, e) => { let c = -1; for (; s < e; s++) c = T[(c ^ b[s]) & 255] ^ c >>> 8; return (c ^ -1) >>> 0; };
  const KEY = [0x67, 0x6c, 0x54, 0x66];   // glTf
  function pngPut(png, glb) {
    const n = glb.length, o = new Uint8Array(png.length + n + 12), v = new DataView(o.buffer), at = png.length - 12;   // 最後の12バイトは IEND
    o.set(png.subarray(0, at)); v.setUint32(at, n); o.set(KEY, at + 4); o.set(glb, at + 8); v.setUint32(at + 8 + n, crc(o, at + 4, at + 8 + n)); o.set(png.subarray(at), at + 12 + n); return o;
  }
  function pngGet(b) {
    if (!b || b.length < 60 || b[0] !== 0x89 || b[1] !== 0x50) return null; const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 8; i + 12 <= b.length;) { const n = v.getUint32(i); if (b[i + 4] === KEY[0] && b[i + 5] === KEY[1] && b[i + 6] === KEY[2] && b[i + 7] === KEY[3]) return i + 12 + n <= b.length ? b.subarray(i + 8, i + 8 + n) : null; i += 12 + n; } return null;
  }
  const glbJson = g => { const v = new DataView(g.buffer, g.byteOffset, g.byteLength); return v.getUint32(0, true) === 0x46546c67 ? JSON.parse(new TextDecoder().decode(g.subarray(20, 20 + v.getUint32(12, true)))) : null; };
  function glbNote(g, note) {   // 作った画面の情報（塗り方など）を、GLB の中に書いておく
    const j = glbJson(g), v = new DataView(g.buffer, g.byteOffset, g.byteLength), old = v.getUint32(12, true); j.asset.extras = Object.assign({}, j.asset.extras, { twc: note }); let t = new TextEncoder().encode(JSON.stringify(j)); const pad = (4 - t.length % 4) % 4, rest = g.subarray(20 + old), o = new Uint8Array(20 + t.length + pad + rest.length), w = new DataView(o.buffer);
    o.set(g.subarray(0, 20)); o.set(t, 20); o.fill(32, 20 + t.length, 20 + t.length + pad); o.set(rest, 20 + t.length + pad); w.setUint32(8, o.length, true); w.setUint32(12, t.length + pad, true); return o;
  }

  /* 作品にあるモデルの一覧。中身は、絵が変わった時だけ調べなおす */
  const seen = new Map();   // assetId → null か { glb, parts, moves, note }
  function info(c) {
    const a = c.asset, id = a && a.assetId || c.assetId; if (!a || !a.data || c.dataFormat !== 'png' && a.dataFormat !== 'png') return null; if (seen.has(id)) return seen.get(id);
    let r = null; const g = pngGet(a.data); if (g) try {
      const j = glbJson(g), nd = j.nodes || [], kids = new Set(nd.flatMap(n => n.children || [])), bones = new Set((j.skins || []).flatMap(s => s.joints || [])), name = (l) => [...new Set(l.map(n => n.name).filter(Boolean))];
      r = { id, glb: g, parts: name(nd.filter((n, i) => !bones.has(i) && (n.mesh !== undefined || kids.has(i) && n.children))).concat(name(nd.filter((n, i) => bones.has(i)))), moves: name(j.animations || []), note: j.asset && j.asset.extras && j.asset.extras.twc || {} };
    } catch (e) { console.warn('[3D]', e); } seen.set(id, r); return r;
  }
  const originals = () => rt.targets.filter(t => t.isOriginal);
  function models() { const o = new Map(); for (const t of originals()) for (const c of t.sprite.costumes_ || t.sprite.costumes) { const i = info(c); if (i && !o.has(c.name)) o.set(c.name, i); } return o; }
  function find(name, t) { if (t) for (const c of t.sprite.costumes_ || t.sprite.costumes) if (c.name === name) { const i = info(c); if (i) return i; } return models().get(name) || null; }

  /* ---------- 場面 ---------- */
  let R = null, S, cam, sun, hemi, floor, floorShadow, skin = 0, skinObj = null, drawable = -1, W = 0, H = 0, dirty = false, paused = false, last = 0, autoCam = true, needFit = false, drag = false, held = null, scale = 1, slow = [], shadowOn = true, floorMode = 'off', sunSet = null, bright = 1, light = 'studio', skyOn = false;
  const insts = new Map(), envs = {}, focus = new V3(), touch = () => { dirty = true; paused = false; };
  const LIGHTS = {   // 空の色（上・地平線・地面）、太陽の色・強さ・向き、まわりの明るさ
    studio: { sun: 0xfff6ec, p: 2.3, dir: [35, 50], env: .75, toon: 1.2 },
    day: { sky: ['#2f74c9', '#cfe5f5', '#8d9484'], sun: 0xfff1dc, p: 3.4, dir: [35, 50], env: .85, toon: 1.15 },
    sunset: { sky: ['#3b4a86', '#ffb073', '#5a4a48'], sun: 0xffa765, p: 3.2, dir: [55, 14], env: .8, toon: .95 },
    night: { sky: ['#0b1738', '#3a5388', '#1b2234'], sun: 0xa9c4ff, p: 1.7, dir: [-35, 48], env: 1.5, toon: .6 }
  };
  function envOf(k) {
    if (envs[k]) return envs[k]; const p = new THREE.PMREMGenerator(R), L = LIGHTS[k]; let bg = null, rtx;
    if (!L.sky) { const e = new RoomEnvironment(); rtx = p.fromScene(e, .04); e.dispose && e.dispose(); }
    else { const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512), q = L.sky; g.addColorStop(0, q[0]); g.addColorStop(.49, q[1]); g.addColorStop(.515, q[2]); g.addColorStop(1, q[2]); x.fillStyle = g; x.fillRect(0, 0, 1024, 512); bg = new THREE.CanvasTexture(c); bg.mapping = THREE.EquirectangularReflectionMapping; bg.colorSpace = THREE.SRGBColorSpace; rtx = p.fromEquirectangular(bg); }
    p.dispose(); return envs[k] = { env: rtx.texture, bg };
  }
  function lights() {
    const L = LIGHTS[light], e = envOf(light); S.environment = e.env; S.environmentIntensity = L.env; S.background = skyOn ? e.bg || envOf('day').bg : null; S.backgroundIntensity = 1; sun.color.set(L.sun); sun.intensity = L.p; R.toneMappingExposure = bright; look.light.value = L.toon * bright;
    const [h, v] = sunSet || L.dir; sun.userData.d = new V3(Math.sin(h * D2R) * Math.cos(v * D2R), Math.sin(v * D2R), Math.cos(h * D2R) * Math.cos(v * D2R));
  }
  function setup() {
    if (R) return true; const r = rt.renderer; if (!r) return false;
    const cv = document.createElement('canvas'); R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' }); R.setClearColor(0, 0); R.toneMapping = THREE.NeutralToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false; cv.addEventListener('webglcontextrestored', () => { for (const k in envs) delete envs[k]; lights(); dirty = true; });
    S = new THREE.Scene(); cam = new THREE.PerspectiveCamera(45, 4 / 3, .1, 1000); cam.rotation.order = 'YXZ'; cam.position.set(0, 1, 5);
    sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true; sun.shadow.mapSize.setScalar(PHONE ? 1024 : 2048); sun.shadow.bias = -.0003; S.add(sun, sun.target);
    const pg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); floor = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0x9aa39b, roughness: .95 })); floorShadow = new THREE.Mesh(pg, new THREE.ShadowMaterial({ opacity: .32 })); for (const f of [floor, floorShadow]) { f.receiveShadow = true; f.visible = false; f.frustumCulled = false; S.add(f); }
    lights(); layer(); return true;
  }
  /* ステージの絵として重ねる。背景より前、ペンとスプライトより後ろ */
  function layer() {
    const r = rt.renderer, gl = r._gl, Skin = r.exports ? r.exports.Skin : Object.getPrototypeOf(Object.getPrototypeOf(r._allSkins.find(Boolean))).constructor;
    class Layer extends Skin {
      constructor(id) { super(id, r); this.tex = gl.createTexture(); this.w = this.h = 0; this.stale = true; gl.bindTexture(gl.TEXTURE_2D, this.tex); for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b); this._texture = this.tex; this.size1(); }
      size1() { const n = r.getNativeSize(); this._rotationCenter[0] = n[0] / 2; this._rotationCenter[1] = n[1] / 2; }
      dispose() { if (this.tex) { gl.deleteTexture(this.tex); this.tex = this._texture = null; } super.dispose(); }
      get size() { return r.getNativeSize(); }
      getTexture() { return this.tex; }
      put(cv) {
        if (r._doExitDrawRegion) r._doExitDrawRegion(); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        if (this.w === cv.width && this.h === cv.height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv); else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); this.w = cv.width; this.h = cv.height; }
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); this.stale = true; this.size1(); this.emitWasAltered();
      }
      updateSilhouette() { if (!this.stale) return; this.stale = false; const n = r.getNativeSize(), c = document.createElement('canvas'); c.width = n[0]; c.height = n[1]; const x = c.getContext('2d', { willReadFrequently: true }); draw3(); x.drawImage(R.domElement, 0, 0, n[0], n[1]); this._silhouette.update(x.getImageData(0, 0, n[0], n[1])); }   // 「色に触れた」などで使われた時だけ、形を読む
      emitWasAltered() { if (super.emitWasAltered) super.emitWasAltered(); else this.emit('WasAltered'); }
    }
    skin = r._nextSkinId++; skinObj = r._allSkins[skin] = new Layer(skin); drawable = r.createDrawable('video'); r.updateDrawableSkinId(drawable, skin); if (r.markDrawableAsNoninteractive) r.markDrawableAsNoninteractive(drawable);
  }

  /* ---------- モデルを読む ---------- */
  const loader = new GLTFLoader(), draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/gltf/'); loader.setDRACOLoader(draco); loader.setMeshoptDecoder(MeshoptDecoder);
  const parse = g => loader.parseAsync(g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength), '');
  const label = o => { while (o && !(o.userData && o.userData.name) && o.parent) o = o.parent; return o && o.userData && o.userData.name || ''; };
  const tpls = new Map(), tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  function prep(g) {
    let pts = 0; g.traverse(o => {
      if (o.isPointLight || o.isSpotLight) { o.castShadow = false; if (++pts > 8) o.visible = false; else if (o.isPointLight && !o.distance) o.distance = 11; } else if (o.isDirectionalLight) o.visible = false;
      if (!o.isMesh || o.userData.line) return; o.castShadow = !o.material.transparent; o.receiveShadow = true; if (o.isSkinnedMesh) o.frustumCulled = false; else o.raycast = acceleratedRaycast; for (const k of ['map', 'normalMap', 'roughnessMap']) if (o.material[k]) o.material[k].anisotropy = 4;
    });
  }
  /* 部品の多い、動きのないモデルは、同じ材質どうしを1つにまとめて速くする。どこがどの部品だったかは覚えておく */
  function batch(g) {
    const by = new Map(), out = new THREE.Group(); let n = 0, clear = 0; g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh && o.material.transparent) clear++; });
    g.traverse(o => { if (o.isLight) { const l = o.clone(false); o.matrixWorld.decompose(l.position, l.quaternion, l.scale); l.scale.set(1, 1, 1); out.add(l); } if (!o.isMesh) return; n++; const a = o.geometry.attributes, k = o.material.uuid + '|' + Object.keys(a).sort().map(x => x + a[x].itemSize + a[x].array.constructor.name + a[x].normalized) + !!o.geometry.index + (o.material.transparent && clear < 40 ? o.uuid : ''); (by.get(k) || by.set(k, []).get(k)).push(o); }); if (n < 2) return null;
    for (const l of by.values()) {
      const rg = []; let end = 0; const gs = l.map(o => { const c = o.geometry.clone(); c.applyMatrix4(o.matrixWorld); if (o.matrixWorld.determinant() < 0) { if (!c.index) c.setIndex(Array.from({ length: c.attributes.position.count }, (_, i) => i)); const x = c.index; for (let i = 0; i + 2 < x.count; i += 3) { const t = x.getX(i); x.setX(i, x.getX(i + 1)); x.setX(i + 1, t); } } end += tris(c); rg.push([end, label(o)]); return c; });
      if (gs.some(c => c.index) && !gs.every(c => c.index)) gs.forEach(c => { if (!c.index) c.setIndex(Array.from({ length: c.attributes.position.count }, (_, i) => i)); });
      const m = gs.length > 1 ? mergeGeometries(gs, false) : gs[0]; if (m) { const q = new THREE.Mesh(m, l[0].material); q.userData.rg = rg; out.add(q); } else gs.forEach((c, i) => { const q = new THREE.Mesh(c, l[i].material); q.userData.rg = [[Infinity, rg[i][1]]]; out.add(q); });
    } return out;
  }
  function load(i) {
    let t = tpls.get(i.id); if (t) return t; t = { v: null }; tpls.set(i.id, t);
    t.p = parse(i.glb).then(async gl => {
      const g = gl.scene; let still = !gl.animations.length, n = 0; const F = new Map(); g.traverse(o => {
        if (!o.isMesh) return; if (o.isSkinnedMesh || o.morphTargetInfluences) still = false; n += tris(o.geometry); const c = o.geometry.attributes.color; if (c && !(c.array instanceof Float32Array)) { let f = F.get(c); if (!f) { f = new THREE.BufferAttribute(new Float32Array(c.count * c.itemSize), c.itemSize); for (let i = 0; i < c.count; i++) for (let j = 0; j < c.itemSize; j++) f.array[i * c.itemSize + j] = c.getComponent(i, j); F.set(c, f); } o.geometry.setAttribute('color', f); }
      }); g.updateMatrixWorld(true);
      const v = { split: g, one: still ? batch(g) : null, anims: gl.animations, tris: Math.round(n), box: new THREE.Box3().setFromObject(g, true), note: i.note, ok: false }; if (v.box.isEmpty()) v.box.set(new V3(-.5, 0, -.5), new V3(.5, 1, .5)); v.box.getCenter(v.c = new V3()); v.r = v.box.getSize(new V3()).length() / 2;
      if (v.one) { prep(v.one); look(v.one, v.note); } else ready(v); lod(v.one || g); t.v = v; return v;
    }); t.p.catch(() => tpls.delete(i.id)); return t;
  }
  function ready(v) { if (!v.ok) { v.ok = true; prep(v.split); look(v.split, v.note); } }
  /* 遠い時に使う、点は同じで三角形だけ少ない形。ひまな時に作る */
  const lods = new WeakMap();
  function lod(g) {
    const l = new Set(); g.traverse(o => { if (o.isMesh && o.geometry.index && o.geometry.index.count > 9000) l.add(o.geometry); });
    (async () => { if (!MeshoptSimplifier.supported) return; await MeshoptSimplifier.ready; for (const q of l) { await new Promise(f => setTimeout(f, 60)); const p = q.attributes.position, n = p.count, ps = p.isInterleavedBufferAttribute || !(p.array instanceof Float32Array) ? Float32Array.from({ length: n * 3 }, (_, i) => p.getComponent(i / 3 | 0, i % 3)) : p.array, ix = Uint32Array.from(q.index.array), o = [q]; for (const [k, e] of [[.25, .02], [.06, .06]]) { try { const [x] = MeshoptSimplifier.simplify(ix, ps, 3, Math.floor(ix.length * k / 3) * 3, e, []); if (!x.length || x.length > o[o.length - 1].index.count * .85) break; const c = new THREE.BufferGeometry(); for (const a in q.attributes) c.setAttribute(a, q.attributes[a]); c.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(x) : new Uint16Array(x), 1)); c.boundingBox = q.boundingBox; c.boundingSphere = q.boundingSphere; o.push(c); } catch (_) { break; } } if (o.length > 1) for (const c of o) lods.set(c, o); } })();
  }

  /* ---------- スプライトごとのモデル ---------- */
  class Inst {
    constructor(t) { this.t = t; this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; this.p = [0, 0, 0]; this.r = [0, 0, 0]; this.s = 100; this.on = true; this.parts = new Map(); this.speed = 1; this.name = ''; this.v = null; this.body = null; this.lv = 0; S.add(this.root); }
    set(v, name) { this.name = name; if (this.v === v) return; this.v = v; this.act = this.move = this.mixer = null; this.parts.clear(); this.use(v.one || v.split); }
    use(src) { if (this.body) this.root.remove(this.body); this.src = src; this.lv = 0; this.body = cloneSkinned(src); this.body.traverse(o => { if (o.userData.line) o.raycast = () => {}; }); this.root.add(this.body); if (this.v.anims.length) this.mixer = new THREE.AnimationMixer(this.body); }
    place() { const o = this.root; o.position.set(...this.p); o.rotation.set(this.r[0] * D2R, this.r[1] * D2R, this.r[2] * D2R); o.scale.setScalar(Math.max(1e-6, Math.abs(this.s) / 100)); o.visible = this.on; this.pose(); o.updateMatrixWorld(true); }
    center() { this.place(); return this.root.localToWorld(this.v.c.clone()); }
    radius() { return this.v.r * Math.abs(this.s) / 100; }
    level(k) { if (k === this.lv) return; this.lv = k; this.body.traverse(o => { if (!o.isMesh) return; const l = lods.get(o.geometry); if (l) o.geometry = l[Math.min(k, l.length - 1)]; }); }
    /* 部品。まとめた形で出している時は、ばらした形に入れかえる */
    part(name) {
      let q = this.parts.get(name); if (q) return q; if (this.src !== this.v.split) { ready(this.v); this.use(this.v.split); this.parts.clear(); lod(this.v.split); }
      const l = []; this.body.traverse(o => { if (o.userData.name === name && !o.userData.line) l.push(o); }); if (!l.length) return null; this.root.updateMatrixWorld(true); const mc = this.root.localToWorld(this.v.c.clone());
      q = { l: l.map(o => { let pv = new V3(); if (!o.isBone) { const iv = o.matrixWorld.clone().invert(), b = new THREE.Box3(), c = new THREE.Box3(); o.traverse(m => { if (!m.isMesh || m.userData.line) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(c.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld).applyMatrix4(iv)); }); if (!b.isEmpty()) { const e = b.clone().expandByVector(b.getSize(new V3()).multiplyScalar(.05)); if (!e.containsPoint(pv)) b.clampPoint(mc.applyMatrix4(iv), pv); } } return { o, pv, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), out: false }; }), r: [0, 0, 0], m: [0, 0, 0], k: 100 }; this.parts.set(name, q); return q;
    }
    unpose() { for (const q of this.parts.values()) for (const e of q.l) if (e.out) { e.o.position.copy(e.p); e.o.quaternion.copy(e.q); e.o.scale.copy(e.s); e.out = false; } }
    /* 部品の回転は、つけ根を中心に。再生中の動きの上に足す */
    pose() { for (const q of this.parts.values()) { const D = new THREE.Quaternion().setFromEuler(new THREE.Euler(q.r[0] * D2R, q.r[1] * D2R, q.r[2] * D2R, 'YXZ')); for (const e of q.l) { if (!e.out) { e.p.copy(e.o.position); e.q.copy(e.o.quaternion); e.s.copy(e.o.scale); e.out = true; } const n = e.q.clone().multiply(D), a = e.pv.clone().multiply(e.s), k = q.k / 100; e.o.quaternion.copy(n); e.o.scale.copy(e.s).multiplyScalar(k || 1e-6); e.o.position.copy(e.p).add(a.clone().applyQuaternion(e.q)).sub(a.multiplyScalar(k).applyQuaternion(n)).add(new V3(...q.m)); } } }
    play(name, once, fade) {
      const a = this.v.anims.find(x => x.name === name); if (!a || !this.mixer) return; this.unpose(); const n = this.mixer.clipAction(a); if (once) { n.setLoop(THREE.LoopOnce, 1); n.clampWhenFinished = true; } else n.setLoop(THREE.LoopRepeat, Infinity); if (this.act === n && !once && n.isRunning()) return;
      n.enabled = true; n.reset(); n.setEffectiveWeight(1); n.setEffectiveTimeScale(1); n.play(); if (this.act && this.act !== n && fade > 0) n.crossFadeFrom(this.act, fade, false); else if (this.act && this.act !== n) this.act.stop(); this.act = n; this.move = name; this.mixer.update(0);
    }
    stop() { if (this.mixer) { this.unpose(); this.mixer.stopAllAction(); } this.act = this.move = null; }
    step(dt) { if (!this.act || !this.on) return false; this.unpose(); this.mixer.update(dt * this.speed); return true; }
    free() { S.remove(this.root); if (this.mixer) this.mixer.stopAllAction(); insts.delete(this.t.id); dirty = true; }
  }
  const of = u => insts.get(u.target.id), live = () => [...insts.values()].filter(i => i.on && i.v);
  const named = (name, u) => { name = str(name); if (name === '_me_' || name === '') return of(u); const l = live().filter(i => i.t.sprite.name === name); return l.find(i => i.t.isOriginal) || l[0] || live().find(i => i.name === name); };
  rt.on('targetWasCreated', (n, o) => { const a = o && insts.get(o.id); if (!a || !a.v) return; const b = new Inst(n); insts.set(n.id, b); b.p = [...a.p]; b.r = [...a.r]; b.s = a.s; b.on = a.on; b.speed = a.speed; b.set(a.v, a.name); for (const [k, q] of a.parts) { const w = b.part(k); if (w) { w.r = [...q.r]; w.m = [...q.m]; w.k = q.k; } } if (a.move) { b.play(a.move, a.act.loop === THREE.LoopOnce, 0); b.act.time = a.act.time; } dirty = true; });
  rt.on('targetWasRemoved', t => { const i = insts.get(t.id); if (i) i.free(); });
  function reset() { for (const i of [...insts.values()]) i.free(); autoCam = true; drag = false; bright = 1; light = 'studio'; skyOn = false; sunSet = null; shadowOn = true; floorMode = 'off'; if (R) { cam.fov = 45; cam.rotation.set(0, 0, 0); floor.material.color.set(0x9aa39b); lights(); dirty = true; } }
  rt.on('RUNTIME_DISPOSED', reset); rt.on('PROJECT_STOP_ALL', () => { paused = true; }); rt.on('PROJECT_START', () => { paused = false; });

  /* ---------- 1コマ ---------- */
  function fit() {   // カメラのブロックを使っていない間は、モデルがちょうど入る所から見る
    const l = live(); if (!l.length) return; const b = new THREE.Box3(); for (const i of l) { i.place(); b.union(i.v.box.clone().applyMatrix4(i.root.matrixWorld)); } const c = b.getCenter(focus), z = b.getSize(new V3()), w = Math.hypot(z.x, z.z) / 2, k = Math.tan(cam.fov * D2R / 2); cam.position.set(.42, .26, 1).normalize().multiplyScalar(Math.max((z.y / 2 + w * .26) / k, w / k / cam.aspect, 1e-3) * 1.08 + w * .45).add(c); cam.lookAt(c);
  }
  const orbit = (c, h, v, d) => { v = Math.max(-89.9, Math.min(89.9, v)); cam.position.set(Math.sin(h * D2R) * Math.cos(v * D2R), Math.sin(v * D2R), Math.cos(h * D2R) * Math.cos(v * D2R)).multiplyScalar(d).add(c); cam.lookAt(c); focus.copy(c); };
  function draw3() { R.render(S, cam); }
  function render() {
    const r = rt.renderer, n = r.getNativeSize(), cw = r.canvas ? r.canvas.width : r._gl.canvas.width, cap = PHONE ? 1e6 : 2.1e6; let k = Math.max(1, cw / n[0]) * scale; k = Math.max(.75, Math.min(k, Math.sqrt(cap / (n[0] * n[1])))); const w = Math.max(2, Math.round(n[0] * k)), h = Math.max(2, Math.round(n[1] * k)); if (w !== W || h !== H) { W = w; H = h; R.setPixelRatio(1); R.setSize(w, h, false); } cam.aspect = n[0] / n[1]; for (const i of insts.values()) i.root.visible = i.on && !!i.v; if (needFit && autoCam) fit(); needFit = false; cam.updateMatrixWorld(true);
    /* 見える範囲の奥行きを、ある物に合わせる。近くも遠くも、ちらつかない */
    const L = live(), f = cam.getWorldDirection(new V3()), all = new THREE.Sphere(), one = new THREE.Sphere(); all.makeEmpty(); let nr = Infinity, fr = 1; for (const i of L) { i.drawn = true; const c = i.center(), q = i.radius() * 1.15, d = c.clone().sub(cam.position).dot(f); nr = Math.min(nr, d - q); fr = Math.max(fr, d + q); one.center.copy(c); one.radius = q; all.union(one); const px = q / Math.max(q * .5, c.distanceTo(cam.position)) * H / Math.tan(cam.fov * D2R / 2); i.level(px > 260 ? 0 : px > 90 ? 1 : 2); }
    const fl = floorMode !== 'off'; if (fl) fr = Math.max(fr * 4, Math.abs(cam.position.y) * 40); cam.far = fr * 1.05; cam.near = Math.max(cam.far / 3e4, fl ? Math.min(nr, Math.max(.02, Math.abs(cam.position.y) * .3)) : nr, 1e-3); if (!(cam.near < cam.far)) cam.near = cam.far / 3e4; cam.updateProjectionMatrix();
    floor.visible = floorMode === 'on'; floorShadow.visible = floorMode === 'shadow' && shadowOn; if (fl) for (const m of [floor, floorShadow]) { m.position.set(cam.position.x, 0, cam.position.z); m.scale.setScalar(fr * 3); }
    /* 影の範囲も、見えている物に合わせる */
    if (!all.isEmpty()) { const m = Math.max(6, focusDist() * 3); if (all.radius > m) { all.center.copy(cam.position).addScaledVector(f, m * .75); all.radius = m; } const q = all.radius, c = sun.shadow.camera; sun.target.position.copy(all.center); sun.position.copy(all.center).addScaledVector(sun.userData.d, q * 3); if (c.right !== q) { c.left = c.bottom = -q; c.right = c.top = q; c.near = q * .5; c.far = q * 6; c.updateProjectionMatrix(); } sun.shadow.normalBias = q / sun.shadow.mapSize.x * 2.5; }
    sun.castShadow = shadowOn; R.shadowMap.needsUpdate = shadowOn; draw3(); skinObj.put(R.domElement); rt.requestRedraw();
  }
  const focusDist = () => { const l = live(); let d = Infinity; for (const i of l) d = Math.min(d, Math.max(i.radius(), i.root.position.distanceTo(cam.position))); return Number.isFinite(d) ? d : 5; };
  rt.on('AFTER_EXECUTE', () => {
    if (!R) return; const now = performance.now(), dt = Math.min(.25, (now - last) / 1000); last = now; if (!paused && !rt.ioDevices.clock._paused && !(vm.isPaused && vm.isPaused())) for (const i of insts.values()) if (i.v && i.step(dt)) dirty = true;
    if (drag) { const m = rt.ioDevices.mouse, d = m.getIsDown(), x = m._clientX, y = m._clientY; if (d && held) { const o = cam.position.clone().sub(focus), q = o.length() || 1, w = rt.renderer.canvas ? rt.renderer.canvas.clientWidth || 480 : 480; if (x !== held[0] || y !== held[1]) { autoCam = false; orbit(focus.clone(), Math.atan2(o.x, o.z) / D2R - (x - held[0]) / w * 260, Math.asin(Math.max(-1, Math.min(1, o.y / q))) / D2R + (y - held[1]) / w * 200, q); dirty = true; } } held = d ? [x, y] : null; }
    if (!dirty) { slow.length = 0; return; } dirty = false; render();
    const lim = Math.max(20, (rt.currentStepTime || 33) * 1.45); slow.push(dt * 1000); if (slow.length > 45) { const a = slow.reduce((p, c) => p + c) / slow.length; slow.length = 0; if (a > lim && scale > .5) scale = Math.max(.5, scale * .8); }   // 追いつかない端末では、細かさを下げる
  });
  if (rt.renderer && rt.renderer.on) rt.renderer.on('NativeSizeChanged', () => { if (R) dirty = true; });

  /* ---------- 調べる ---------- */
  const ray = new THREE.Raycaster(); ray.firstHitOnly = true;
  function cast(l) { let best = null; for (const i of l) { i.place(); const lv = i.lv; i.level(0); i.body.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.userData.line && !o.geometry.boundsTree && tris(o.geometry) > 200) o.geometry.boundsTree = new MeshBVH(o.geometry, { indirect: true }); }); for (const h of ray.intersectObject(i.body, true)) { let v = true; for (let o = h.object; o && o !== i.root; o = o.parent) if (!o.visible) v = false; if (v && (!best || h.distance < best.h.distance)) { best = { h, i }; } if (v) break; } i.level(lv); } return best; }
  function pick() { const m = rt.ioDevices.mouse, n = rt.renderer.getNativeSize(); cam.updateMatrixWorld(true); ray.near = 0; ray.far = Infinity; ray.setFromCamera(new THREE.Vector2(m.getScratchX() / (n[0] / 2), m.getScratchY() / (n[1] / 2)), cam); return cast(live()); }
  const partName = h => { const rg = h.object.userData.rg; return rg ? (rg.find(x => h.faceIndex < x[0]) || ['', ''])[1] : label(h.object); };
  const obb = i => { i.place(); return new OBB().fromBox3(i.v.box).applyMatrix4(i.root.matrixWorld); };

  /* ---------- 作品に入れる ---------- */
  function say(t) { let n = document.getElementById('bfToast'); if (n) n.remove(); n = document.createElement('div'); n.id = 'bfToast'; n.textContent = t; n.style.cssText = 'width:max-content;max-width:90vw' + (window.__scaf ? '' : ';position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;padding:10px 16px;border-radius:10px;background:#14251d;color:#fff;font:14px/1.4 system-ui,sans-serif'); document.body.appendChild(n); setTimeout(() => n.remove(), 4200); }
  async function thumb(i) {
    const v = await load(i).p, s = new THREE.Scene(), g = cloneSkinned(v.one || v.split), c = new THREE.PerspectiveCamera(30, 4 / 3, .01, 1e5), l = new THREE.DirectionalLight(0xfff6ec, 2.3), z = v.box.getSize(new V3()), d = Math.max(z.y, Math.hypot(z.x, z.z) / (4 / 3), 1e-3) / 2 / Math.tan(15 * D2R) * 1.12 + Math.hypot(z.x, z.z) / 4; s.add(g, l, l.target); s.environment = envOf('studio').env; s.environmentIntensity = .75; c.position.set(.42, .26, 1).normalize().multiplyScalar(d).add(v.c); c.near = d / 100; c.far = d * 10; c.lookAt(v.c); c.updateProjectionMatrix(); l.position.copy(v.c).add(new V3(.6, .8, .7)); l.target.position.copy(v.c);
    R.setPixelRatio(1); R.setSize(480, 360, false); const ex = R.toneMappingExposure, tl = look.light.value; R.toneMappingExposure = 1; look.light.value = 1.2; R.render(s, c); const u = R.domElement.toDataURL('image/png'); R.toneMappingExposure = ex; look.light.value = tl; W = H = 0; dirty = true; return Uint8Array.from(atob(u.split(',')[1]), x => x.charCodeAt(0));
  }
  /* モデルを入れる。同じ名前のモデルがあれば中身だけ入れかえ、なければ、回るだけのスクリプトが付いた新しいスプライトを作る */
  async function put(name, glb, note) {
    if (!setup()) throw new Error('画面がありません'); if (glb.length > 3.1e7 && document.getElementById('twc-co-model')) throw new Error('共同編集では、31MBまでのモデルを入れられます'); name = str(name).trim().slice(0, 60) || 'モデル'; if (note) glb = glbNote(glb, note); const i = { id: 'new' + Math.random(), glb, note: note || {} }, png = await thumb(i); tpls.delete(i.id);
    const st = rt.storage, a = st.createAsset(st.AssetType.ImageBitmap, st.DataFormat.PNG, pngPut(png, glb), null, true), md5 = a.assetId + '.png', cs = { name, dataFormat: 'png', asset: a, md5, assetId: a.assetId, rotationCenterX: 240, rotationCenterY: 180, bitmapResolution: 2 }, ed = vm.editingTarget;
    for (const t of originals()) { const l = t.sprite.costumes_ || t.sprite.costumes, k = l.findIndex(c => c.name === name && info(c)); if (k < 0) continue; const was = t.currentCostume; if (l[k].assetId === a.assetId) return { name, sprite: t.sprite.name, same: true }; const idle = window.__twCoIdle || (() => {}), L = () => t.sprite.costumes_ || t.sprite.costumes, on = f => { const e = vm.editingTarget; vm.editingTarget = t; try { f(); } finally { vm.editingTarget = e; } }; await vm.addCostume(md5, cs, t.id); await idle(); vm.reorderCostume(t.id, L().length - 1, k); await idle(); on(() => vm.deleteCostume(k + 1)); await idle(); if (L()[k].name !== name) { on(() => vm.renameCostume(k, name)); await idle(); } t.setCostume(Math.min(was, L().length - 1)); vm.emitTargetsUpdate(false); for (const x of insts.values()) if (x.name === name) { const v = await load(info((t.sprite.costumes_ || t.sprite.costumes)[k])).p; x.set(v, name); touch(); } fresh(); return { name, sprite: t.sprite.name, changed: true }; }
    let sn = name; const used = new Set(rt.targets.map(t => t.sprite.name)); for (let k = 2; used.has(sn) || /^_.*_$/.test(sn); k++) sn = name + k;
    const B = { a: { opcode: 'event_whenflagclicked', next: 'b', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 40, y: 40 }, b: { opcode: ID + '_show', next: 'c', parent: 'a', inputs: { MODEL: [1, 'm'] }, fields: {}, shadow: false, topLevel: false }, m: { opcode: ID + '_menu_models', next: null, parent: 'b', inputs: {}, fields: { models: [name, null] }, shadow: true, topLevel: false }, c: { opcode: 'control_forever', next: null, parent: 'b', inputs: { SUBSTACK: [2, 'd'] }, fields: {}, shadow: false, topLevel: false }, d: { opcode: ID + '_turn', next: null, parent: 'c', inputs: { AXIS: [1, 'e'], N: [1, [4, '1']] }, fields: {}, shadow: false, topLevel: false }, e: { opcode: ID + '_menu_axis', next: null, parent: 'd', inputs: {}, fields: { axis: ['y', null] }, shadow: true, topLevel: false } }, pre = Math.random().toString(36).slice(2, 8), J = JSON.parse(JSON.stringify(B, (k, v) => v)), out = {}; for (const k in J) { const b = J[k]; for (const w of ['next', 'parent']) if (b[w]) b[w] = pre + b[w]; for (const w in b.inputs) if (typeof b.inputs[w][1] === 'string') b.inputs[w][1] = pre + b.inputs[w][1]; out[pre + k] = b; }
    try { st.cache(st.AssetType.ImageBitmap, st.DataFormat.PNG, a.data, a.assetId); } catch (_) { st.builtinHelper._store(st.AssetType.ImageBitmap, st.DataFormat.PNG, a.data, a.assetId); }
    await vm.addSprite(JSON.stringify({ name: sn, isStage: false, x: 0, y: 0, visible: false, size: 100, rotationStyle: 'all around', direction: 90, draggable: false, currentCostume: 0, blocks: out, variables: {}, lists: {}, broadcasts: {}, comments: {}, costumes: [{ assetId: a.assetId, name, md5ext: md5, dataFormat: 'png', rotationCenterX: 240, rotationCenterY: 180, bitmapResolution: 2 }], sounds: [], volume: 100, layerOrder: 1 })); fresh(); return { name, sprite: sn, added: true };
  }
  const fresh = () => { try { vm.extensionManager.refreshBlocks && vm.extensionManager.refreshBlocks(); } catch (_) {} };
  /* OBJ は GLB に直してから入れる */
  async function objGlb(obj, mtl, imgs) {
    const urls = [], man = new THREE.LoadingManager(); man.setURLModifier(u => { const b = decodeURIComponent(u).split(/[\\/]/).pop().toLowerCase(), f = imgs.find(x => x.name.toLowerCase() === b); if (!f) return u.startsWith('data:') ? u : 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=='; const q = URL.createObjectURL(f); urls.push(q); return q; });
    const wait = new Promise(ok => { man.onLoad = ok; }), L = new OBJLoader(man); let any = false; if (mtl) { const m = new MTLLoader(man).parse(mtl, ''); any = /map_/i.test(mtl); m.preload(); L.setMaterials(m); } const g = L.parse(obj); if (any) await Promise.race([wait, new Promise(r => setTimeout(r, 8000))]);
    const mats = new Map(), std = s => { if (!mats.has(s)) mats.set(s, new THREE.MeshStandardMaterial({ name: s.name, color: s.color || 0xcccccc, map: s.map || null, normalMap: s.normalMap || null, roughness: s.shininess ? Math.max(.25, 1 - Math.sqrt(s.shininess / 1000) * .9) : .8, metalness: 0, transparent: !!s.transparent, opacity: s.opacity == null ? 1 : s.opacity, side: THREE.DoubleSide, vertexColors: !!s.vertexColors })); return mats.get(s); };
    g.traverse(o => { if (!o.isMesh) return; o.material = Array.isArray(o.material) ? o.material.map(std) : std(o.material); if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); }); g.children.filter(o => !o.isMesh).forEach(o => g.remove(o)); if (!g.children.length) throw new Error('形のデータがありません');
    const r = new Uint8Array(await new GLTFExporter().parseAsync(g, { binary: true })); urls.forEach(u => URL.revokeObjectURL(u)); return r;
  }
  async function take(files) {
    let fs = []; for (const f of files) { if (!/\.zip$/i.test(f.name)) { fs.push(f); continue; } const z = await vm.exports.JSZip.loadAsync(f); for (const k of Object.keys(z.files)) if (!z.files[k].dir && !/(^|\/)(__MACOSX|\.)/.test(k)) fs.push(new File([await z.files[k].async('blob')], k.split('/').pop())); }
    const base = f => f.name.replace(/\.[^.]+$/, ''), rx = r => fs.filter(f => r.test(f.name)); const n = []; for (const f of rx(/\.(glb|vrm)$/i)) n.push(await put(base(f), new Uint8Array(await f.arrayBuffer())));
    const ob = rx(/\.obj$/i); if (ob.length) { let mt = ''; for (const f of rx(/\.mtl$/i)) mt += await f.text() + '\n'; for (const f of ob) n.push(await put(base(f), await objGlb(await f.text(), mt, rx(/\.(png|jpe?g|webp|bmp|gif)$/i)))); } if (!n.length) throw new Error('GLB か OBJ のファイルを選んでください'); return n;
  }

  const ID = 'twc3d', A = Scratch.ArgumentType, B = Scratch.BlockType, N = d => ({ type: A.NUMBER, defaultValue: d }), M = (menu, d) => ({ type: A.STRING, menu, defaultValue: d }), PR = { x: ['p', 0], y: ['p', 1], z: ['p', 2], rx: ['r', 0], ry: ['r', 1], rz: ['r', 2] };
  const cmd = (opcode, text, args) => ({ opcode, blockType: B.COMMAND, text, arguments: args || {} }), rep = (opcode, text, args, t) => ({ opcode, blockType: t || B.REPORTER, text, arguments: args || {}, disableMonitor: true }), lab = text => ({ blockType: B.LABEL || 'label', text }), pp = { x: ['r', 0], y: ['r', 1], z: ['r', 2], mx: ['m', 0], my: ['m', 1], mz: ['m', 2] };
  class Three {
    getInfo() {
      return {
        id: ID, name: '3D', color1: '#3f6fd8', color2: '#345fbd', color3: '#2a4d9b', blocks: [
          { func: 'pickFile', blockType: B.BUTTON, text: 'モデルを入れる（GLB・OBJ）' }, ...(window.__twObjModel ? [{ func: 'make', blockType: B.BUTTON, text: 'AIモデリングで作る' }] : []),
          cmd('show', 'モデル [MODEL] を表示する', { MODEL: M('models') }), cmd('hide', 'モデルを隠す'),
          cmd('at', '位置を x: [X] y: [Y] z: [Z] にする', { X: N(0), Y: N(0), Z: N(0) }), cmd('by', '[C] を [N] ずつ変える', { C: M('xyz', 'x'), N: N(1) }), cmd('ahead', '前へ [N] 動かす', { N: N(.1) }), cmd('turn', '[AXIS] 軸を [N] 度回す', { AXIS: M('axis', 'y'), N: N(1) }), cmd('face', '向きを x: [X] y: [Y] z: [Z] 度にする', { X: N(0), Y: N(0), Z: N(0) }), cmd('size', '大きさを [N] %にする', { N: N(100) }), rep('get', 'モデルの [P]', { P: M('props', 'x') }),
          lab('カメラ'), cmd('camAt', 'カメラを x: [X] y: [Y] z: [Z] に置く', { X: N(0), Y: N(2), Z: N(6) }), cmd('camLook', 'カメラを [T] に向ける', { T: M('who', '_me_') }), cmd('camDir', 'カメラの向きを 上下 [X] 左右 [Y] 度にする', { X: N(0), Y: N(0) }), cmd('camAround', 'カメラを [T] のまわり 横 [H] 度 高さ [V] 度 距離 [D] に置く', { T: M('who', '_me_'), H: N(30), V: N(15), D: N(5) }), cmd('camBack', 'カメラを [T] の後ろ [D] 高さ [H] に置く', { T: M('who', '_me_'), D: N(4), H: N(2) }), cmd('camDrag', 'カメラを指で回す [ON]', { ON: M('onoff', 'on') }), cmd('camFov', '見える角度を [N] 度にする', { N: N(45) }), rep('camGet', 'カメラの [P]', { P: M('cprops', 'x') }),
          lab('動き'), cmd('play', '動き [M] を [L] 再生する（切りかえ [F] 秒）', { M: M('moves'), L: M('loop', 'loop'), F: N(.3) }), cmd('stopMove', '動きを止める'), cmd('speed', '動きの速さを [N] %にする', { N: N(100) }),
          lab('部品'), cmd('partSet', '部品 [P] の [C] を [N] にする', { P: M('parts'), C: M('pprops', 'x'), N: N(30) }), cmd('partBy', '部品 [P] の [C] を [N] ずつ変える', { P: M('parts'), C: M('pprops', 'x'), N: N(5) }), cmd('partShow', '部品 [P] を [ON]', { P: M('parts'), ON: M('vis', 'off') }), cmd('partColor', '部品 [P] の色を [C] にする', { P: M('parts'), C: { type: A.COLOR, defaultValue: '#ff5a4d' } }), cmd('partReset', '部品をぜんぶ元に戻す'),
          lab('光'), cmd('light', '明かりを [L] にする', { L: M('lights', 'studio') }), cmd('bright', '明るさを [N] %にする', { N: N(100) }), cmd('sun', '光の向きを 横 [H] 度 高さ [V] 度にする', { H: N(35), V: N(50) }), cmd('shadow', '影 [ON]', { ON: M('onoff', 'on') }), cmd('sky', '空 [ON]', { ON: M('onoff', 'on') }), cmd('floor', '床 [F]', { F: M('floors', 'shadow') }), cmd('floorColor', '床の色を [C] にする', { C: { type: A.COLOR, defaultValue: '#9aa39b' } }),
          lab('調べる'), rep('touch', '[T] のモデルに触れた', { T: M('sprites') }, B.BOOLEAN), rep('under', '下にある面の高さ'), rep('mouse', 'マウスの所の [P]', { P: M('mprops', 'part') })
        ], menus: {
          models: { acceptReporters: true, items: 'mModels' }, moves: { acceptReporters: true, items: 'mMoves' }, parts: { acceptReporters: true, items: 'mParts' }, who: { acceptReporters: true, items: 'mWho' }, sprites: { acceptReporters: true, items: 'mSprites' },
          xyz: { acceptReporters: false, items: [{ text: 'x座標', value: 'x' }, { text: 'y座標', value: 'y' }, { text: 'z座標', value: 'z' }] }, axis: { acceptReporters: true, items: ['x', 'y', 'z'] }, onoff: { acceptReporters: true, items: [{ text: 'オン', value: 'on' }, { text: 'オフ', value: 'off' }] }, vis: { acceptReporters: true, items: [{ text: '隠す', value: 'off' }, { text: '出す', value: 'on' }] }, loop: { acceptReporters: false, items: [{ text: 'くり返し', value: 'loop' }, { text: '1回だけ', value: 'once' }] },
          props: { acceptReporters: true, items: [['x座標', 'x'], ['y座標', 'y'], ['z座標', 'z'], ['向き x', 'rx'], ['向き y', 'ry'], ['向き z', 'rz'], ['大きさ', 'size'], ['名前', 'name'], ['動き', 'move'], ['三角形の数', 'tris'], ['カメラからの距離', 'dist'], ['画面の x', 'sx'], ['画面の y', 'sy']].map(([text, value]) => ({ text, value })) },
          cprops: { acceptReporters: true, items: [['x座標', 'x'], ['y座標', 'y'], ['z座標', 'z'], ['上下の向き', 'rx'], ['左右の向き', 'ry']].map(([text, value]) => ({ text, value })) }, pprops: { acceptReporters: false, items: [['x回転', 'x'], ['y回転', 'y'], ['z回転', 'z'], ['x移動', 'mx'], ['y移動', 'my'], ['z移動', 'mz'], ['大きさ', 'k']].map(([text, value]) => ({ text, value })) },
          mprops: { acceptReporters: true, items: [['部品', 'part'], ['スプライト', 'sprite'], ['x座標', 'x'], ['y座標', 'y'], ['z座標', 'z']].map(([text, value]) => ({ text, value })) }, lights: { acceptReporters: true, items: [['スタジオ', 'studio'], ['昼', 'day'], ['夕方', 'sunset'], ['夜', 'night']].map(([text, value]) => ({ text, value })) }, floors: { acceptReporters: true, items: [['影だけ', 'shadow'], ['出す', 'on'], ['なし', 'off']].map(([text, value]) => ({ text, value })) }
        }
      };
    }
    /* 選ぶ所 */
    mModels() { const l = [...models().keys()]; return l.length ? l : [{ text: 'まだありません', value: '' }]; }
    _cur() { const t = vm.editingTarget, i = t && insts.get(t.id), m = models(); if (i && i.name && m.has(i.name)) return [m.get(i.name)]; const l = t ? (t.sprite.costumes_ || t.sprite.costumes).map(info).filter(Boolean) : []; return l.length ? l : [...m.values()]; }
    mMoves() { const l = [...new Set(this._cur().flatMap(i => i.moves))]; return l.length ? l : [{ text: '動きがありません', value: '' }]; }
    mParts() { const l = [...new Set(this._cur().flatMap(i => i.parts))]; return l.length ? l : [{ text: '部品がありません', value: '' }]; }
    mSprites() { const e = vm.editingTarget, l = originals().filter(t => !t.isStage && t !== e).map(t => t.sprite.name); return l.length ? l : [{ text: 'ほかのスプライト', value: '' }]; }
    mWho() { return [{ text: 'このモデル', value: '_me_' }].concat(originals().filter(t => !t.isStage && t !== vm.editingTarget).map(t => t.sprite.name)); }
    make() { if (window.__twMd && document.getElementById('twc-co-model')) window.__twMd.show(); else window.__twObjModel(); }
    pickFile() { const f = document.createElement('input'); f.type = 'file'; f.multiple = true; if (!/Android/i.test(navigator.userAgent)) f.accept = '.glb,.vrm,.obj,.mtl,.zip,.png,.jpg,.jpeg,.webp'; f.onchange = () => { say('読み込み中…'); take([...f.files]).then(() => say('入れました。旗を押すと出ます'), e => { console.warn('[3D]', e); say(e && e.message || '読み込めませんでした'); }); }; f.click(); }
    /* モデル */
    show(a, u) {
      if (!setup()) return; const t = u.target, i = find(str(a.MODEL), t); let o = insts.get(t.id); if (!i) { console.warn('[3D] モデル「' + a.MODEL + '」がありません'); return; } if (!o) insts.set(t.id, o = new Inst(t));
      const go = v => { if (insts.get(t.id) !== o) return; o.set(v, str(a.MODEL)); o.on = true; needFit = true; touch(); }, l = load(i); if (l.v) return go(l.v); return l.p.then(go, e => { console.warn('[3D]', e); });
    }
    hide(a, u) { const i = of(u); if (i) { i.on = false; touch(); } }
    _p(u, f) { if (!setup()) return; let i = of(u); if (!i) { i = new Inst(u.target); i.on = false; insts.set(u.target.id, i); } f(i); touch(); }
    at(a, u) { this._p(u, i => { i.p = [num(a.X), num(a.Y), num(a.Z)]; }); }
    by(a, u) { this._p(u, i => { i.p[{ x: 0, y: 1, z: 2 }[a.C] || 0] += num(a.N); }); }
    ahead(a, u) { this._p(u, i => { i.root.rotation.set(i.r[0] * D2R, i.r[1] * D2R, i.r[2] * D2R); const d = new V3(0, 0, num(a.N)).applyEuler(i.root.rotation); i.p[0] += d.x; i.p[1] += d.y; i.p[2] += d.z; }); }
    turn(a, u) { this._p(u, i => { const k = { x: 0, y: 1, z: 2 }[str(a.AXIS).toLowerCase()] || 0; i.r[k] = (i.r[k] + num(a.N)) % 360; }); }
    face(a, u) { this._p(u, i => { i.r = [num(a.X), num(a.Y), num(a.Z)]; }); }
    size(a, u) { this._p(u, i => { if (i.s !== num(a.N)) if (!i.drawn) needFit = true; i.s = num(a.N); }); }
    get(a, u) {
      const i = of(u), p = str(a.P); if (!i) return PR[p] ? 0 : p === 'size' ? 100 : ''; if (PR[p]) return i[PR[p][0]][PR[p][1]]; if (p === 'size') return i.s; if (p === 'name') return i.name; if (p === 'move') return i.act && (i.act.isRunning() || i.act.loop !== THREE.LoopOnce) ? i.move : ''; if (!i.v) return ''; if (p === 'tris') return i.v.tris; const c = i.center(); if (p === 'dist') return c.distanceTo(cam.position); cam.updateMatrixWorld(true); const b = c.clone().applyMatrix4(cam.matrixWorldInverse).z > 0, q = c.project(cam), n = rt.renderer.getNativeSize(); return b ? '' : p === 'sx' ? q.x * n[0] / 2 : p === 'sy' ? q.y * n[1] / 2 : '';
    }
    /* カメラ */
    _c(f) { if (!setup()) return; autoCam = false; f(); touch(); }
    camAt(a) { this._c(() => cam.position.set(num(a.X), num(a.Y), num(a.Z))); }
    camLook(a, u) { const i = named(a.T, u); if (i && i.v) this._c(() => { focus.copy(i.center()); if (focus.distanceToSquared(cam.position) > 1e-12) cam.lookAt(focus); }); }
    camDir(a) { this._c(() => cam.rotation.set(num(a.X) * D2R, num(a.Y) * D2R, 0)); }
    camAround(a, u) { const i = named(a.T, u); if (i && i.v) this._c(() => orbit(i.center(), num(a.H), num(a.V), Math.max(1e-3, num(a.D)))); }
    camBack(a, u) { const i = named(a.T, u); if (i && i.v) this._c(() => { const y = i.r[1] * D2R, c = i.center(); cam.position.set(i.p[0] - Math.sin(y) * num(a.D), i.p[1] + num(a.H), i.p[2] - Math.cos(y) * num(a.D)); focus.copy(c); cam.lookAt(c); }); }
    camDrag(a) { if (setup()) { drag = str(a.ON) === 'on'; } }
    camFov(a) { if (setup()) { cam.fov = Math.max(1, Math.min(170, num(a.N))); touch(); } }
    camGet(a) { if (!R) return 0; return { x: cam.position.x, y: cam.position.y, z: cam.position.z, rx: cam.rotation.x / D2R, ry: cam.rotation.y / D2R }[str(a.P)] ?? ''; }
    /* 動き */
    play(a, u) { const i = of(u); if (i && i.v) { i.play(str(a.M), a.L === 'once', Math.max(0, num(a.F))); touch(); } }
    stopMove(a, u) { const i = of(u); if (i && i.v) { i.stop(); touch(); } }
    speed(a, u) { const i = of(u); if (i) { i.speed = num(a.N) / 100; touch(); } }
    /* 部品 */
    _q(a, u, f) { const i = of(u), q = i && i.v && i.part(str(a.P)); if (q) { f(q, i); touch(); } }
    partSet(a, u) { this._q(a, u, q => { if (a.C === 'k') q.k = num(a.N); else q[pp[a.C][0]][pp[a.C][1]] = num(a.N); }); }
    partBy(a, u) { this._q(a, u, q => { if (a.C === 'k') q.k += num(a.N); else q[pp[a.C][0]][pp[a.C][1]] += num(a.N); }); }
    partShow(a, u) { this._q(a, u, q => q.l.forEach(e => { e.o.visible = str(a.ON) === 'on'; })); }
    partColor(a, u) { const c = Scratch.Cast.toRgbColorObject ? Scratch.Cast.toRgbColorObject(a.C) : null, k = c ? new THREE.Color().setRGB(c.r / 255, c.g / 255, c.b / 255, THREE.SRGBColorSpace) : new THREE.Color(str(a.C)); this._q(a, u, q => q.l.forEach(e => e.o.traverse(o => { if (!o.isMesh || o.userData.line) return; if (!o.userData.own) { const m = o.material; o.material = m.clone(); o.material.onBeforeCompile = m.onBeforeCompile; o.material.customProgramCacheKey = m.customProgramCacheKey; o.userData.own = true; } o.material.color.copy(k); }))); }
    partReset(a, u) { const i = of(u); if (i && i.v && i.parts.size) { const m = i.move, w = i.act; i.parts.clear(); i.mixer = i.act = i.move = null; i.use(i.v.one || i.v.split); if (m) { i.play(m, w.loop === THREE.LoopOnce, 0); i.act.time = w.time; } touch(); } }
    /* 光 */
    _l(f) { if (!setup()) return; f(); lights(); touch(); }
    light(a) { if (LIGHTS[a.L]) this._l(() => { light = str(a.L); }); }
    bright(a) { this._l(() => { bright = Math.max(0, num(a.N) / 100); }); }
    sun(a) { this._l(() => { sunSet = [num(a.H), num(a.V)]; }); }
    shadow(a) { this._l(() => { shadowOn = str(a.ON) === 'on'; }); }
    sky(a) { this._l(() => { skyOn = str(a.ON) === 'on'; }); }
    floor(a) { this._l(() => { floorMode = { on: 'on', shadow: 'shadow' }[str(a.F)] || 'off'; }); }
    floorColor(a) { if (setup()) { const c = Scratch.Cast.toRgbColorObject ? Scratch.Cast.toRgbColorObject(a.C) : null; if (c) floor.material.color.setRGB(c.r / 255, c.g / 255, c.b / 255, THREE.SRGBColorSpace); else floor.material.color.set(str(a.C)); touch(); } }
    /* 調べる */
    touch(a, u) { const i = of(u); if (!i || !i.v || !i.on) return false; const b = obb(i), n = str(a.T); return live().some(o => o !== i && o.t.sprite.name === n && b.intersectsOBB(obb(o))); }
    under(a, u) { const i = of(u); if (!i || !i.v) return ''; const b = i.v.box.clone().applyMatrix4((i.place(), i.root.matrixWorld)), c = b.getCenter(new V3()); ray.near = 0; ray.far = Infinity; ray.set(c, new V3(0, -1, 0)); const h = cast(live().filter(o => o !== i)), f = floorMode !== 'off' && c.y >= 0 ? 0 : null, y = h ? h.h.point.y : null; return y == null ? f == null ? '' : f : f == null ? y : Math.max(y, f); }
    mouse(a) { if (!R || !rt.renderer) return ''; const h = pick(), p = str(a.P); if (!h) return ''; return p === 'part' ? partName(h.h) : p === 'sprite' ? h.i.t.sprite.name : h.h.point[p] ?? ''; }
  }
  const ext = new Three(); rt.__twc3d = { put, take, models: () => [...models().entries()].map(([name, i]) => ({ name, parts: i.parts, moves: i.moves, bytes: i.glb.length })), glb: n => (find(n) || {}).glb, state: () => ({ on: live().length, W, H, scale, autoCam, calls: R && R.info.render.calls, tris: R && R.info.render.triangles }) };
  Scratch.extensions.register(ext);
})(Scratch);
