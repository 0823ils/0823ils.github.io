# VRoid の CC0 サンプルモデル(https://github.com/madjin/vrm-samples の vroid/beta)を、部品ごとに小さくまとめる。usage: python3 pack-chara.py <vrmのフォルダ> <出力>
import json,struct,sys,io,os
import numpy as np
from PIL import Image
SRC,OUT=sys.argv[1:3]; os.makedirs(OUT,exist_ok=True)
ID={'Sendagaya_Shibu':'shibu','Sendagaya_Shino':'shino','Darkness_Shibu':'dark','HairSample_Female':'neko','Victoria_Rubin':'rubin','Vita':'vita','Vivi':'vivi','HairSample_Male':'boy','Sakurada_Fumiriya':'fumi'}
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
SIZE={'SKINB':1024,'TOP':1024,'FACE':1024,'HAIR':512,'IRIS':256}
FLIP=np.array([-1,1,-1],np.float32)
for f,cid in ID.items():
    d=open(f'{SRC}/{f}.vrm','rb').read();n=struct.unpack('<I',d[12:16])[0];j=json.loads(d[20:20+n]);B=d[28+n:]
    V=j['extensions']['VRM']; assert V['meta']['licenseName']=='CC0'
    def acc(i):
        a=j['accessors'][i];c=NC[a['type']];t=CT[a['componentType']]
        if 'bufferView' not in a: return np.zeros((a['count'],c),t)
        v=j['bufferViews'][a['bufferView']];return np.frombuffer(B,t,a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c)
    par={};W={}
    def walk(i,p,o):
        q=j['nodes'][i];w=o+np.array(q.get('translation',[0,0,0]),np.float32);W[i]=w;par[i]=p
        for c in q.get('children',[]):walk(c,i,w)
    for r in j['scenes'][0]['nodes']:walk(r,None,np.zeros(3,np.float32))
    hb={x['node']:x['bone'] for x in V['humanoid']['humanBones']};names=[x['bone'] for x in V['humanoid']['humanBones']];hi={b:i for i,b in enumerate(names)}
    def hum(i):
        while i is not None and i not in hb:i=par[i]
        return hi[hb[i]] if i is not None else hi['hips']
    def hp(i):
        i=par[i]
        while i is not None and i not in hb:i=par[i]
        return hi[hb[i]] if i is not None else -1
    node={b:i for i,b in hb.items()}
    joints=[[b,[round(float(x),5) for x in W[node[b]]*FLIP],hp(node[b])] for b in names]
    blob=bytearray();imgs={};ims=[]
    def put(a):
        while len(blob)%4:blob.append(0)
        o=len(blob);blob.extend(a.tobytes());return o
    texc={}
    def tex(mi,cap):
        t=j['materials'][mi]['pbrMetallicRoughness'].get('baseColorTexture')
        if not t:return -1,None
        s=j['textures'][t['index']]['source']
        if (s,cap) not in imgs:
            v=j['bufferViews'][j['images'][s]['bufferView']];im=Image.open(io.BytesIO(B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert('RGBA')
            texc[s]=np.asarray(im)[:,:,3]
            if max(im.size)>cap:im=im.resize((round(im.width*cap/max(im.size)),round(im.height*cap/max(im.size))),Image.LANCZOS)
            al=np.asarray(im)[:,:,3].min()<250;b=io.BytesIO();(im if al else im.convert('RGB')).save(b,'WEBP',quality=86,method=6,exact=al);imgs[(s,cap)]=len(ims);ims.append(b.getvalue())
        return imgs[(s,cap)],texc[s]
    groups={}
    for ni,q in enumerate(j['nodes']):
        if 'mesh' not in q:continue
        m=j['meshes'][q['mesh']];sk=j['skins'][q['skin']];jm=np.array([hum(x) for x in sk['joints']])
        for pi,p in enumerate(m['primitives']):
            ear=cid=='neko' and m['name'].startswith('Hair') and pi<6   # 猫の耳
            groups.setdefault((m['name'][:4].lower(),p['material'],ear),[]).append((p,jm))
    cloth=[]
    def tri(k):
        o=[]
        for p,jm in groups[k]:o.append(acc(p['attributes']['POSITION'])[acc(p['indices']).ravel()].reshape(-1,3,3))
        return np.concatenate(o)
    for k in groups:
        if '_CLOTH' in j['materials'][k[1]]['name']:
            C=tri(k);_,al=tex(k[1],1024 if 'Tops' in j['materials'][k[1]]['name'] else 512)
            if al is not None:  # 透明な所がある布は、かくしていない
                uv=np.concatenate([acc(p['attributes']['TEXCOORD_0'])[acc(p['indices']).ravel()].reshape(-1,3,2) for p,_ in groups[k]]);w=np.array([[.96,.02,.02],[.02,.96,.02],[.02,.02,.96],[1/3]*3,[.49,.49,.02],[.02,.49,.49],[.49,.02,.49]]);q=np.einsum('ab,tbc->tac',w,uv)%1;y=(q[:,:,1]*al.shape[0]).astype(int)%al.shape[0];x=(q[:,:,0]*al.shape[1]).astype(int)%al.shape[1];C=C[(al[y,x]>200).all(1)]
            cloth.append(C)
    cloth=np.concatenate(cloth).astype(np.float64)
    def covered(P,N,dist=.035):  # 服のすぐ下にかくれた肌
        a,b,c=cloth[:,0],cloth[:,1],cloth[:,2];e1,e2=b-a,c-a;out=np.zeros(len(P),bool)
        for i in range(len(P)):
            q=np.cross(N[i],e2);det=(e1*q).sum(1);ok=np.abs(det)>1e-14;iv=np.where(ok,1/np.where(ok,det,1),0);s=P[i]-a;u=(s*q).sum(1)*iv;r=np.cross(s,e1);v=(r@N[i])*iv;t=(e2*r).sum(1)*iv
            out[i]=np.any(ok&(u>=-.02)&(v>=-.02)&(u+v<=1.02)&(t>.0005)&(t<dist))
        return out
    ex={}
    for g in V['blendShapeMaster']['blendShapeGroups']:
        if g['binds'] and g['name'] in('A','I','U','E','O','Blink','Blink_L','Blink_R','Angry','Fun','Joy','Sorrow','Surprised'):ex[g['name'].lower()]=[(b['index'],b['weight']/100) for b in g['binds']]
    prims=[];tot=0
    for (part,mi,ear),l in groups.items():
        mt=j['materials'][mi];nm=mt['name'];kind='hairback' if 'HairBack' in nm else nm.split('_00_')[-1] if False else nm
        k=('skinface' if 'Face_00_SKIN' in nm else 'skin' if 'Body_00_SKIN' in nm else 'iris' if 'EyeIris' in nm else 'hl' if 'Highlight' in nm else 'white' if 'EyeWhite' in nm else 'brow' if 'FaceBrow' in nm else 'line' if 'Eyeline' in nm else 'lash' if 'Eyelash' in nm else 'mouth' if 'FaceMouth' in nm else 'extra' if 'EyeExtra' in nm else 'tops' if 'Tops' in nm else 'bottoms' if 'Bottoms' in nm else 'shoes' if 'Shoes' in nm else 'neck' if 'AccessoryNeck' in nm else 'hairback' if 'HairBack' in nm else 'hair'+(nm[-1] if nm[-2:].isdigit() else '1'))
        if ear:k='hair4' if k=='hair1' else 'hair5'
        if k=='extra':continue
        cap=1024 if k in('skin','tops','skinface') else 512 if k in('hair1','hair2','hair3','hairback','bottoms','shoes','mouth') else 256
        ti,al=tex(mi,cap);P=acc(l[0][0]['attributes']['POSITION']);UV=acc(l[0][0]['attributes']['TEXCOORD_0']);N=acc(l[0][0]['attributes']['NORMAL'])
        I=np.concatenate([acc(p['indices']).ravel() for p,_ in l]).reshape(-1,3).astype(np.int64);same=all(p['attributes']['POSITION']==l[0][0]['attributes']['POSITION'] for p,_ in l);assert same
        if al is not None and mt.get('alphaMode')!='OPAQUE' and k in('skin','tops','bottoms'):  # 全部が透明な三角形
            w=np.array([[1,0,0],[0,1,0],[0,0,1],[1/3]*3,[.5,.5,0],[0,.5,.5],[.5,0,.5]]);q=np.einsum('ab,tbc->tac',w,UV[I])%1;y=(q[:,:,1]*al.shape[0]).astype(int)%al.shape[0];x=(q[:,:,0]*al.shape[1]).astype(int)%al.shape[1];I=I[(al[y,x]>20).any(1)]
        if k=='skin':
            vs=np.unique(I);c=np.zeros(len(P),bool);c[vs]=covered(P[vs].astype(np.float64)-N[vs]*.001,N[vs].astype(np.float64));I=I[~c[I].all(1)]
        if not len(I):continue
        u,inv=np.unique(I,return_inverse=True);I=inv.reshape(-1,3).astype(np.uint16);assert len(u)<65536
        jm=l[0][1];J=jm[acc(l[0][0]['attributes']['JOINTS_0'])[u]];w=acc(l[0][0]['attributes']['WEIGHTS_0'])[u].astype(np.float32);w/=np.maximum(w.sum(1,keepdims=True),1e-6)
        p=P[u]*FLIP;lo,hi2=p.min(0),p.max(0);s=np.maximum(hi2-lo,1e-6);uv=UV[u];ul,uh=uv.min(0),uv.max(0);us=np.maximum(uh-ul,1e-6)
        r={'k':k,'part':part,'tex':ti,'col':[round(x,4) for x in mt['pbrMetallicRoughness'].get('baseColorFactor',[1,1,1,1])],'al':mt.get('alphaMode','OPAQUE'),'n':len(u),'t':len(I),'lo':lo.tolist(),'s':s.tolist(),'ul':ul.tolist(),'us':us.tolist(),
           'pos':put(np.round((p-lo)/s*65535).astype(np.uint16)),'nor':put(np.round(N[u]*FLIP*127).astype(np.int8)),'uv':put(np.round((uv-ul)/us*65535).astype(np.uint16)),'j':put(J.astype(np.uint8)),'w':put(np.round(w*255).astype(np.uint8)),'i':put(I),'m':{}}
        T=l[0][0].get('targets')
        if T and part=='face':
            for e,bs in ex.items():
                D=sum(acc(T[i]['POSITION'])[u]*x for i,x in bs)*FLIP;a=np.where(np.abs(D).max(1)>2e-5)[0]
                if len(a):r['m'][e]=[len(a),put(a.astype(np.uint16)),put(np.round(D[a]*1e6/2).astype(np.int16) if np.abs(D).max()<.065 else np.round(D[a]*5e5).clip(-32767,32767).astype(np.int16))]
        prims.append(r);tot+=len(I)
    io_=[]
    for b in ims:io_.append([put(np.frombuffer(b,np.uint8)),len(b)])
    H=json.dumps({'id':cid,'src':f,'joints':joints,'prims':prims,'img':io_},separators=(',',':')).encode();H+=b' '*(-len(H)%4)
    open(f'{OUT}/{cid}.bin','wb').write(struct.pack('<I',len(H))+H+blob);print(cid,(len(H)+len(blob))//1000,'KB',tot,'tri',[(p['k'],p['t']) for p in prims if p['part']!='face'])
