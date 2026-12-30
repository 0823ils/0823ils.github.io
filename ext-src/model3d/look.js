/* AIモデリング（ext-src/model）で作ったモデルの塗り方。材質の名前を見て、アニメ塗り・布・金属などを当てる。model の画面の toonify・filmMat と同じ見た目にする */
import * as THREE from 'three';
const ramp = new THREE.DataTexture(new Uint8Array([26, 26, 26, 255, 26, 26, 26, 255, 26, 26, 26, 255, 96, 96, 96, 255, 96, 96, 96, 255, 96, 96, 96, 255]), 6, 1); ramp.needsUpdate = true;
const ramp2 = new THREE.DataTexture(new Uint8Array(Array.from({ length: 64 }, (_, i) => { const t = Math.min(1, Math.max(0, (i / 63 - .42) / .36)), v = Math.round(26 + 70 * t * t * (3 - 2 * t)); return [v, v, v, 255]; }).flat()), 64, 1); ramp2.magFilter = ramp2.minFilter = THREE.LinearFilter; ramp2.needsUpdate = true;
const KS = n => {
  const k = (/^toonk_([a-z]+)_/.exec(n) || [])[1], sk = /^toon_肌|^toonface/.test(n), H = 'vec3 kV=normalize(vViewPosition),kL=directionalLights[0].direction,kH=normalize(kL+kV);float kN=saturate(dot(normal,kH)),kF=1.-saturate(dot(normal,kV));\n';
  if (sk) return 'float kS=smoothstep(.30,.10,dot(outgoingLight,vec3(.333))/max(.05,dot(diffuseColor.rgb,vec3(.333))));outgoingLight*=mix(vec3(1.),vec3(1.10,.82,.74),kS);outgoingLight+=diffuseColor.rgb*vec3(.10,.015,-.01)*kS;\n';
  if (k === 'metal') return H + 'vec3 kR=(vec4(reflect(-kV,normal),0.)*viewMatrix).xyz;float kY=kR.y+.12*kR.x;float kE=mix(.05,.42,smoothstep(-.35,.05,kY))+.42*(smoothstep(.12,.17,kY)-smoothstep(.42,.52,kY))+.30*smoothstep(.72,.80,kY)-.22*(smoothstep(-.06,-.02,kY)-smoothstep(.03,.07,kY));outgoingLight=diffuseColor.rgb*kE+mix(diffuseColor.rgb,vec3(1.),.55)*(smoothstep(.955,.975,kN)*.7+.25*smoothstep(.80,.83,kY));\n';
  if (k === 'leather') return H + 'outgoingLight+=mix(diffuseColor.rgb,vec3(1.),.35)*(smoothstep(.90,.96,kN)*.20+pow(kN,18.)*.10);\n';
  if (k === 'satin') return H + 'float kA=pow(kN,7.);outgoingLight+=mix(diffuseColor.rgb,vec3(1.),.45)*(kA*.26+smoothstep(.93,.97,kN)*.16);outgoingLight*=.90+.12*kA;\n';
  if (k === 'velvet') return H + 'outgoingLight*=.72;outgoingLight+=mix(diffuseColor.rgb,vec3(1.),.18)*pow(kF,2.2)*.55;\n';
  if (k === 'gem') return H + 'float kG=.5+.5*sin(dot(normal,vec3(9.,13.,5.)));outgoingLight=diffuseColor.rgb*(.10+.38*kG)+vec3(1.)*(smoothstep(.93,.95,kN)*.8+pow(kF,3.)*.25);\n';
  if (k === 'gloss') return H + 'outgoingLight+=vec3(1.)*(smoothstep(.965,.98,kN)*.65+pow(kF,4.)*.12);\n';
  return '';
};
const SKINF = '{vec3 L=directionalLights[0].direction;float d=dot(geometryNormal,L);float w=smoothstep(-.45,.05,d)*(1.-smoothstep(.05,.55,d));reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*vec3(.085,.030,.018)*w;}';
const child = (o, g, m) => { let c; if (o.isSkinnedMesh) { c = new THREE.SkinnedMesh(g, m); c.bind(o.skeleton, o.bindMatrix); c.frustumCulled = false; } else c = new THREE.Mesh(g, m); c.userData.line = true; return c; };
/* 毛先をなめらかに: しんは切り抜き、ふちは半透明で重ねる */
function wispy(o) {
  const f = o.material.clone(); f.transparent = true; f.depthWrite = false; f.alphaTest = .02; const q = child(o, o.geometry, f); q.name = o.name; q.renderOrder = 5; q.receiveShadow = true; o.add(q);
}
function filmMat(o) {
  const s = o.material, n = s.name, face = /^toonface|^toon_肌/.test(n), real = /^rskin/.test(n), cloth = /^toon_絵|^toon[0-9a-f]{6}|^toon_/.test(n) && !face, k = (/^toonk_([a-z]+)_/.exec(n) || [])[1], C = THREE.Color;
  if (!(k || cloth || face || real || /^toonh|瞳|白目|^eye#|^rhair/.test(n))) return;
  const m = new THREE.MeshPhysicalMaterial({ color: s.color, map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, roughness: s.roughness, metalness: s.metalness, side: s.side, vertexColors: s.vertexColors, name: n }); if (s.normalMap) m.normalScale.copy(s.normalScale); o.material = m;
  if (face || real) { if (face) { m.color.setRGB(1, .90, .85); m.roughness = .5; } m.specularIntensity = .55; m.sheen = .25; m.sheenRoughness = .5; m.sheenColor.setRGB(.9, .6, .52); m.onBeforeCompile = h => { h.fragmentShader = h.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SKINF); }; m.customProgramCacheKey = () => 'skf'; }
  else if (/瞳|白目|^eye#/.test(n)) { m.roughness = .28; m.clearcoat = 1; m.clearcoatRoughness = .02; m.envMapIntensity = 1.3; m.onBeforeCompile = h => { h.fragmentShader = h.fragmentShader.replace('#include <opaque_fragment>', '{vec3 V=normalize(vViewPosition),n=normalize(vNormal);float s=dot(n,normalize(V+vec3(-.17,.19,0.))),q=dot(n,normalize(V+vec3(.13,-.15,0.)));outgoingLight+=vec3(1.)*(smoothstep(.9958,.9975,s)*.95+smoothstep(.9985,.9994,q)*.35);}\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'eye1'; }
  else if (/^rhair/.test(n)) { m.alphaTest = .6; m.side = THREE.DoubleSide; m.roughness = .44; m.specularIntensity = .55; m.sheen = .4; m.sheenRoughness = .4; m.sheenColor.copy(new C(1, .9, .8)).multiplyScalar(.22); wispy(o); }
  else if (/^toonh/.test(n)) { m.roughness = .46; m.sheen = .6; m.sheenRoughness = .35; m.sheenColor.copy(new C(1, .93, .85)).multiplyScalar(.35); m.specularIntensity = .9; }
  else if (k === 'metal') { m.roughness = .24; m.metalness = 1; m.envMapIntensity = 1.5; } else if (k === 'leather') { m.roughness = .46; m.clearcoat = .25; m.clearcoatRoughness = .4; } else if (k === 'satin') { m.roughness = .32; m.sheen = 1; m.sheenColor.copy(m.color).lerp(new C(1, 1, 1), .5); m.sheenRoughness = .25; } else if (k === 'velvet') { m.roughness = 1; m.sheen = 1; m.sheenRoughness = .3; m.sheenColor.setRGB(.8, .8, .8); } else if (k === 'gloss') { m.roughness = .3; m.clearcoat = 1; m.clearcoatRoughness = .03; } else if (k === 'gem') { m.roughness = .04; m.metalness = .25; m.clearcoat = 1; m.clearcoatRoughness = 0; m.envMapIntensity = 2.2; }
  else if (cloth) { m.roughness = .88; m.sheen = .45; m.sheenRoughness = .6; m.sheenColor.setRGB(.55, .55, .55); }
}
export default function look(g, rep) {
  const LOOK = rep.look || 'anime', heads = rep.heads || [], film = LOOK === 'real' || LOOK === 'cg', l = [];
  const chara = n => !heads.length || !/^toon/.test(n) ? '' : /^toonface|^toon_肌|^toonpet/.test(n) ? 'skin' : /^toonh/.test(n) ? 'hair1' : 'tops';
  g.traverse(o => {
    if (!o.isMesh) return; const m = o.material, n = m.name;
    if (/^r?hair|^lash/.test(n)) { m.alphaToCoverage = true; m.alphaTest = .35; m.transparent = false; }
    if (/^fur_/.test(n)) { m.side = THREE.DoubleSide; m.transparent = false; m.alphaTest = .5; m.roughness = .82; m.metalness = 0; o.castShadow = true; l.push([o, 1]); }
    if (/^leaf/.test(n)) { m.side = THREE.DoubleSide; m.emissive.copy(m.color).multiplyScalar(.16); m.roughness = .62; }
    if (/^toon|^rskin|^eye#|^rhair/.test(n)) l.push([o, 0]);
  });
  const sz = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).length();
  for (const [o, fur] of l) {
    if (fur) { wispy(o); continue; } if (film) { filmMat(o); continue; }
    const s = o.material, face = /^toonface/.test(s.name), pet = /^toonpet/.test(s.name), m = new THREE.MeshToonMaterial({ color: s.color, map: s.map, vertexColors: s.vertexColors, gradientMap: LOOK === 'soft' ? ramp2 : ramp, side: s.side, name: s.name, transparent: s.transparent, depthWrite: s.depthWrite, alphaTest: s.alphaTest }); m.toneMapped = false;
    m.onBeforeCompile = h => {
      h.fragmentShader = h.fragmentShader.replace('#include <opaque_fragment>', KS(s.name) + (face || pet ? '' : 'outgoingLight+=diffuseColor.rgb*.16*smoothstep(.60,.70,1.-saturate(dot(normal,normalize(vViewPosition))))*saturate(dot(normal,normalize(vec3(.75,.55,-.35)))*1.6);\n') + (face || /肌/.test(s.name) ? '{float q=smoothstep(.16,.34,dot(outgoingLight,vec3(.333))/max(.01,dot(diffuseColor.rgb,vec3(.333))));outgoingLight=diffuseColor.rgb*mix(vec3(.965,.74,.69),vec3(1.02,1.,.985),q);}\n' : 'outgoingLight+=diffuseColor.rgb*vec3(.60,.545,.60);\n') + 'outgoingLight*=toonL;\n#include <opaque_fragment>').replace('void main() {', 'uniform float toonL;\nvoid main() {'); h.uniforms.toonL = look.light;
      if (face) h.fragmentShader = h.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(mix(normal,directionalLights[0].direction,.75));');   // 顔は、光の向きで変な影が出ないようにする
    }; m.customProgramCacheKey = () => 'tn' + (face ? 1 : 0) + (pet ? 1 : 0) + KS(s.name).length + (/肌/.test(s.name) ? 's' : '') + LOOK; o.material = m; if (face) o.receiveShadow = false;
    if (pet) continue;
    const ck = chara(s.name), c = s.map ? new THREE.Color(.09, .05, .07) : s.color.clone().multiplyScalar(.16), n = new THREE.MeshBasicMaterial({ color: ck === 'hair1' ? new THREE.Color(.30, .22, .26) : ck ? new THREE.Color(.13, .07, .08) : c, side: THREE.BackSide, toneMapped: false, ...(ck ? { map: s.map, alphaTest: s.alphaTest } : {}) });
    const w = (LOOK === 'soft' ? .55 : 1) * (ck ? (face ? .0011 : ck === 'hair1' ? .0009 : .0016) : (face ? .0011 : .0017) * Math.min(1.5, Math.max(.25, sz / 1.7)));
    n.onBeforeCompile = h => { h.vertexShader = h.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position+normalize(normal)*' + w.toFixed(6) + ';'); }; n.customProgramCacheKey = () => 'ol' + w.toFixed(6) + (ck ? 'c' : ''); o.add(child(o, o.geometry, n));
  }
}
look.light = { value: 1 };   // 塗りの明るさ。明かりの種類で変わる
