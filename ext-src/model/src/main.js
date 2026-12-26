import * as THREE from 'three';import {OrbitControls} from 'three/addons/controls/OrbitControls.js';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {Sky} from 'three/addons/objects/Sky.js';
import RUNNER from 'inline:runner';import CRAFT from '../src/craft.py';import GUIDE from '../src/guide.md';import SAMPLE from '../src/sample.py';
const $=i=>document.getElementById(i),RT=new URLSearchParams(location.search).get('rt')||'https://cdn.jsdelivr.net/npm/@knervous/blender-web@0.0.5/runtime/';
/* ---- 表示 ---- */
const cv=$('cv'),R=new THREE.WebGLRenderer({canvas:cv,antialias:true,preserveDrawingBuffer:true});R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=.5;R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;
const S=new THREE.Scene(),cam=new THREE.PerspectiveCamera(38,1,.05,4000),oc=new OrbitControls(cam,cv);oc.enableDamping=true;oc.maxPolarAngle=1.65;
const sunDir=new THREE.Vector3(-.55,.62,.72).normalize(),sky=new Sky();sky.scale.setScalar(3000);{const u=sky.material.uniforms;u.rayleigh.value=1.1;u.mieCoefficient.value=.008;u.mieDirectionalG.value=.8;u.sunPosition.value.copy(sunDir)}
{const e=new THREE.Scene(),pm=new THREE.PMREMGenerator(R);const g=new THREE.Mesh(new THREE.CircleGeometry(900,32),new THREE.MeshBasicMaterial({color:0x5d5a52}));g.rotation.x=-Math.PI/2;g.position.y=-8;e.add(sky,g);S.environment=pm.fromScene(e,0,.1,4000).texture;S.environmentIntensity=.4;e.remove(sky)}
S.background=new THREE.Color(0x9db4c4);S.fog=new THREE.Fog(0x9db4c4,60,400);
const sun=new THREE.DirectionalLight(0xfff0d8,4.2);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;S.add(sun,sun.target);
const ground=new THREE.Mesh(new THREE.CircleGeometry(1,64),new THREE.MeshStandardMaterial({color:0x6f706a,roughness:.95}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;S.add(ground);
let root=null,box=new THREE.Box3(new THREE.Vector3(-1,0,-1),new THREE.Vector3(1,2,1)),dirty=2;const loader=new GLTFLoader();
function aim(c,dir,asp){const m=box.getCenter(new THREE.Vector3()),r=Math.max(.05,box.getSize(new THREE.Vector3()).length()/2),f=Math.min(1,asp),d=r/Math.sin(c.fov*Math.PI/360)/f*.76;c.position.copy(m).addScaledVector(new THREE.Vector3(...dir).normalize(),d);c.near=Math.max(.01,d/200);c.far=d*50;c.aspect=asp;c.lookAt(m);c.updateProjectionMatrix();return m}
async function show(glb,keep){const g=(await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'')).scene;if(root){S.remove(root);root.traverse(o=>{if(o.isMesh){o.geometry.dispose();for(const k in o.material)if(o.material[k]&&o.material[k].isTexture)o.material[k].dispose();o.material.dispose()}})}
 g.traverse(o=>{if(o.isMesh){o.castShadow=!o.material.transparent;o.receiveShadow=true;for(const k of ['map','normalMap','roughnessMap'])if(o.material[k])o.material[k].anisotropy=8}});S.add(g);root=g;box.setFromObject(g);const r=box.getSize(new THREE.Vector3()).length()/2,m=box.getCenter(new THREE.Vector3());ground.position.y=Math.min(0,box.min.y)-.005;ground.scale.setScalar(r*40);S.fog.near=r*8;S.fog.far=r*36;
 sun.position.copy(m).addScaledVector(sunDir,r*3);sun.target.position.copy(m);const c=sun.shadow.camera;c.left=c.bottom=-r*1.15;c.right=c.top=r*1.15;c.near=r*.5;c.far=r*6;c.updateProjectionMatrix();
 if(!keep){oc.target.copy(aim(cam,[.75,.38,1],cam.aspect));oc.update()}dirty=3}
function fit(){const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;const d=Math.min(2,devicePixelRatio);if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){R.setPixelRatio(d);R.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();dirty=2}}
oc.addEventListener('change',()=>dirty=2);(function loop(){requestAnimationFrame(loop);fit();oc.update();if(dirty>0){dirty--;R.render(S,cam)}})();
/* AIに見せる1枚: 斜め・前・右・上 */
async function sheet(w=560){if(!root)return null;const n=[['斜め',[.75,.42,1]],['前',[0,.04,1]],['後ろ斜め',[-.8,.5,-1]],['上',[0,1,.001]]],h=Math.round(w*.82),out=document.createElement('canvas');out.width=w*2;out.height=h*2;const x=out.getContext('2d'),c=new THREE.PerspectiveCamera(30,w/h,.05,4000),rt=new THREE.WebGLRenderTarget(1,1);rt.dispose();const old=[cv.width,cv.height];R.setPixelRatio(1);R.setSize(w,h,false);
 n.forEach(([t,d],i)=>{aim(c,d,w/h);R.render(S,c);const X=i%2*w,Y=(i>>1)*h;x.drawImage(cv,X,Y);x.fillStyle='rgba(0,0,0,.6)';x.fillRect(X,Y,x.measureText(t).width*1.9+18,26);x.fillStyle='#fff';x.font='bold 16px sans-serif';x.fillText(t,X+8,Y+19)});dirty=3;R.setSize(1,1,false);fit();R.render(S,cam);return new Promise(r=>out.toBlob(r,'image/jpeg',.86))}
/* ---- Blender（作品やログイン情報に触れないよう、隔離した枠の中で動かす） ---- */
let fr=null,boot=null,wait=new Map(),nid=0;
const prog=(t,f)=>{$('st').textContent=t;$('bar').style.width=f==null?'0':Math.round(f*100)+'%'};
function kill(m){if(fr)fr.remove();fr=null;boot=null;for(const w of wait.values())w.no(new Error(m));wait.clear()}
function start(){return boot||(boot=new Promise((ok,no)=>{if(!('Suspending' in WebAssembly)){boot=null;return no(new Error('このブラウザではBlenderを動かせません。新しいChromeかEdgeで開いてください'))}
 const f=fr=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts');f.style.display='none';f.srcdoc='<!doctype html><meta charset=utf-8><script type=module>'+RUNNER.replace(/<\/script/gi,'<\\/script')+'<\/script>';
 f._h=e=>{const d=e.data;if(d.t==='hi')f.contentWindow.postMessage({t:'boot',url:RT,server:CRAFT},'*');else if(d.t==='p')prog(d.ph==='download'?'Blenderを読み込み中':'Blenderを起動中',d.f);else if(d.t==='ready')ok();else if(d.t==='done'){const w=wait.get(d.id);wait.delete(d.id);w&&w.ok(d)}else if(d.t==='err'){const w=wait.get(d.id),x=new Error(d.m);if(!w)no(x);kill(d.m);if(w)w.no(x)}};document.body.appendChild(f)}))}
addEventListener('message',e=>{if(fr&&e.source===fr.contentWindow)fr._h(e)});
let last=null,busy=false,glb=null;
async function run(code,o={}){await start();const id=++nid;prog('作っています',1);const r=await new Promise((ok,no)=>{wait.set(id,{ok,no});fr.contentWindow.postMessage({t:'run',id,job:{code,keep:!!o.keep,blend:!!o.blend}},'*')});const rep=JSON.parse(r.rep||'{"ok":false,"error":"結果が返りませんでした"}');if(!rep.ok&&!rep.line)rep.log=r.log.slice(-500);if(r.glb){glb=r.glb;await show(glb,o.same)}last=rep;return Object.assign({},rep,{blend:r.blend})}
const brief=r=>r.ok?`できた。大きさ ${r.size.join('×')}m、面 ${r.tris}`+(r.warn.length?'\n注意: '+r.warn.join('、'):''):`エラー ${r.line?r.line+'行目「'+r.code+'」 ':''}${r.error||''}${r.trace?'\n'+r.trace:''}`;
/* ---- 操作 ---- */
const ta=$('code'),KEY='bf_model_code';const clean=t=>{const m=[...t.matchAll(/```[a-z]*\n([\s\S]*?)```/g)];return m.length?m.map(x=>x[1]).sort((a,b)=>b.length-a.length)[0].trim():t};
const EM=new URLSearchParams(location.search).has('embed');if(EM){document.body.classList.add('embed');$('st').textContent='AIがここにモデルを作ります'}else try{ta.value=localStorage.getItem(KEY)||SAMPLE}catch(_){ta.value=SAMPLE}
const save=()=>{if(!EM)try{localStorage.setItem(KEY,ta.value)}catch(_){}};ta.oninput=save;ta.addEventListener('paste',e=>{const t=e.clipboardData.getData('text'),c=clean(t);if(c!==t){e.preventDefault();ta.value=c;save()}});
let first=true,fname='model';
async function make(){if(busy){kill('止めました');return}busy=true;$('go').textContent='止める';$('go').classList.add('stop');$('st').classList.remove('bad');try{const r=await run(ta.value,{same:!first});if(r.ok)first=false;prog(r.ok?`${r.size.join(' × ')} m　${r.tris.toLocaleString()}面`+(r.warn.length?'　'+r.warn[0]:''):brief(r));$('st').classList.toggle('bad',!r.ok);return r}catch(e){prog(e.message);$('st').classList.add('bad');return {ok:false,error:e.message}}finally{busy=false;$('go').textContent='作る';$('go').classList.remove('stop')}}
$('go').onclick=make;
const say=t=>{const e=$('toast');e.textContent=t;e.classList.add('on');clearTimeout(say.t);say.t=setTimeout(()=>e.classList.remove('on'),1900)};
const dl=(b,n)=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9000)};
$('ai').onclick=async()=>{const t=GUIDE.trim()+'\n\n今のコード\n```python\n'+ta.value.trim()+'\n```\n'+(last?'\n前回の結果: '+brief(last)+'\n':'')+'\n作ってほしい物: ';try{await navigator.clipboard.writeText(t);say('コピーしました')}catch(_){say('コピーできませんでした')}};
$('pic').onclick=async()=>{if(!root)return say('先に作ってください');dl(await sheet(),fname+'.jpg')};
$('glb').onclick=()=>{if(!glb)return say('先に作ってください');dl(new Blob([glb],{type:'model/gltf-binary'}),fname+'.glb')};
$('paste').onclick=async()=>{try{const t=await navigator.clipboard.readText();if(t.trim()){ta.value=clean(t);save();make()}}catch(_){say('コードの欄に貼り付けてください')}};
$('tab').onclick=()=>{const on=document.body.classList.toggle('code');$('tab').classList.toggle('on',on)};
window.craft={state:()=>$('st').textContent+' '+$('bar').style.width,make:(c,n)=>{if(busy)return Promise.reject(new Error('前のモデルを作っている途中です'));if(n!==fname)first=true;fname=n||'model';ta.value=c;return make()},run,sheet,brief,guide:GUIDE,start,get code(){return ta.value},set code(v){ta.value=v;save()}};
