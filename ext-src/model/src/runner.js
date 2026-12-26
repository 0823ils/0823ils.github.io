import {createBlenderSession} from '@knervous/blender-web/browser';
let s;const send=(m,t)=>parent.postMessage(m,'*',t||[]);
addEventListener('message',async e=>{if(e.source!==parent)return;const d=e.data;
 try{
  if(d.t==='boot'){s=createBlenderSession({runtimeUrl:d.url,threads:false,server:d.server,onProgress:p=>send({t:'p',f:p.fraction,l:p.loaded,total:p.total,ph:p.phase})});await s.boot();send({t:'ready',ms:s.bootMs})}
  if(d.t==='run'){const r=await s.request({job:d.job,files:d.files||{}}),f=r.files,o={t:'done',id:d.id,rep:new TextDecoder().decode(f['/out/report.json']||new Uint8Array()),log:r.output.slice(-1500),glb:f['/out/model.glb'],blend:f['/out/model.blend']};send(o,[o.glb,o.blend].filter(Boolean).map(x=>x.buffer))}
 }catch(x){send({t:'err',id:d.id,m:String(x&&x.message||x).slice(0,1500)})}});
send({t:'hi'});
