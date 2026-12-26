# VRoid の CC0 サンプルモデルから、素体(体と顔の面・骨・表情)だけを取り出す。髪・服・絵は入れない。usage: python3 pack-base.py <vrmのフォルダ> <出力>
import json,struct,sys,os
import numpy as np
SRC,OUT=sys.argv[1:3]
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
Z=lambda p:np.stack([-p[:,0],p[:,2]*1.,p[:,1]],1)   # VRM(y上,-z手前) -> Blender(z上,-y手前)。x は左右そのまま写す
for f,cid in {'Sendagaya_Shibu':'f','HairSample_Male':'m'}.items():
    d=open(f'{SRC}/{f}.vrm','rb').read();n=struct.unpack('<I',d[12:16])[0];j=json.loads(d[20:20+n]);B=d[28+n:];X=j['extensions']['VRM'];assert X['meta']['licenseName']=='CC0'
    def acc(i):
        a=j['accessors'][i];c=NC[a['type']];t=CT[a['componentType']]
        if 'bufferView' not in a:return np.zeros((a['count'],c),t)
        v=j['bufferViews'][a['bufferView']];return np.frombuffer(B,t,a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c)
    par={};W={}
    def walk(i,p,o):
        q=j['nodes'][i];w=o+np.array(q.get('translation',[0,0,0]),np.float32);W[i]=w;par[i]=p
        for c in q.get('children',[]):walk(c,i,w)
    for r in j['scenes'][0]['nodes']:walk(r,None,np.zeros(3,np.float32))
    hb={x['node']:x['bone'] for x in X['humanoid']['humanBones']};names=[x['bone'] for x in X['humanoid']['humanBones']];hi={b:i for i,b in enumerate(names)};node={b:i for i,b in hb.items()}
    def hum(i):
        while i is not None and i not in hb:i=par[i]
        return hi[hb[i]] if i is not None else hi['hips']
    P,F,U,G,JW,M=[],[],[],[],[],{};o=0;ex={}
    for g in X['blendShapeMaster']['blendShapeGroups']:
        if g['binds'] and g['name'] in('A','I','U','E','O','Blink','Blink_L','Blink_R','Angry','Fun','Joy','Sorrow','Surprised'):ex[g['name'].lower()]=[(b['index'],b['weight']/100) for b in g['binds']]
    KEEP={'Face_00_SKIN':1,'Body_00_SKIN':0,'EyeWhite':2,'EyeIris':3,'FaceMouth':4}
    for ni,q in enumerate(j['nodes']):
        if 'mesh' not in q or not j['meshes'][q['mesh']]['name'].startswith(('Face','Body')):continue
        jm=np.array([hum(x) for x in j['skins'][q['skin']]['joints']])
        for p in j['meshes'][q['mesh']]['primitives']:
            nm=j['materials'][p['material']]['name'];k=next((v for a,v in KEEP.items() if a in nm),None);print(cid,nm,k,acc(p['indices']).size//3)
            if k is None:continue
            I=acc(p['indices']).ravel().astype(int);u,inv=np.unique(I,return_inverse=True);pos=acc(p['attributes']['POSITION'])[u]
            P.append(Z(pos));F.append(inv.reshape(-1,3)+o);U.append(acc(p['attributes']['TEXCOORD_0'])[u]);G.append(np.full(len(inv)//3,k))
            J=jm[acc(p['attributes']['JOINTS_0'])[u]];w=acc(p['attributes']['WEIGHTS_0'])[u];D=np.zeros((len(u),len(names)),np.float32);np.add.at(D,(np.arange(len(u))[:,None],J),w);JW.append(D/D.sum(1,keepdims=True))
            for e,bs in ex.items():
                m=np.zeros((len(u),3),np.float32)
                if p.get('targets') and nm and k: 
                    for i,x in bs:m+=acc(p['targets'][i]['POSITION'])[u]*x
                M.setdefault(e,[]).append(Z(m))
            o+=len(u)
    P=np.concatenate(P);F=np.concatenate(F);U=np.concatenate(U);G=np.concatenate(G);D=np.concatenate(JW);M={e:np.concatenate(m) for e,m in M.items()}
    # 同じ場所の点をまとめる。白目・瞳・口の中は、肌とまとめない
    vg=np.zeros(len(P),int);
    for k in(2,3,4):vg[np.unique(F[G==k])]=k
    key=np.round(np.concatenate([P*20000,M['a']*20000,M['blink']*20000,M['joy']*20000,vg[:,None]],1)).astype(int);_,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.ravel()
    F2=inv[F];ok=(F2[:,0]!=F2[:,1])&(F2[:,1]!=F2[:,2])&(F2[:,0]!=F2[:,2]);UV=U[F][ok];F2=F2[ok][:,::1];G=G[ok]
    P2=P[first];a,b,c=(P2[F2[:,i]] for i in range(3));vol=(np.cross(a,b)*c)[G<2].sum()
    if vol<0:F2=F2[:,::-1];UV=UV[:,::-1]
    jt=np.array([Z(W[node[b]][None])[0] for b in names]);pa=[]
    for b in names:
        i=par[node[b]]
        while i is not None and i not in hb:i=par[i]
        pa.append(hi[hb[i]] if i is not None else -1)
    top=np.argsort(-D[first],1)[:,:4];w=np.take_along_axis(D[first],top,1)
    r=dict(P=P2.astype(np.float32),F=F2.astype(np.uint16),G=G.astype(np.uint8),UV=UV.astype(np.float16),ji=top.astype(np.uint8),jw=np.round(w*255).astype(np.uint8),jt=jt.astype(np.float32),jp=np.array(pa,np.int8),jn=np.array(names))
    for e,m in M.items():r['m_'+e]=m[first].astype(np.float16)
    np.savez_compressed(f'{OUT}/body_{cid}.npz',**r);print(cid,len(P2),len(F2),P2.min(0),P2.max(0),os.path.getsize(f'{OUT}/body_{cid}.npz'))
