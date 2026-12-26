import json,glob,os,numpy as np,zlib,io
D='mh/makehuman/data/'
V=[];VT=[];F={};FT={};g=None
for l in open(D+'3dobjs/base.obj'):
    p=l.split()
    if not p:continue
    if p[0]=='v':V.append([float(x) for x in p[1:4]])
    elif p[0]=='vt':VT.append([float(x) for x in p[1:3]])
    elif p[0]=='g':g=p[1]
    elif p[0]=='f' and 'joint' not in g and 'genital' not in g:
        a=[x.split('/') for x in p[1:]];k=[int(x[0])-1 for x in a];t=[int(x[1])-1 for x in a]
        if len(k)==3:k.append(k[0]);t.append(t[0])
        n=g.replace('-1','').replace('-2','') if 'lashes' in g else g
        F.setdefault(n,[]).append(k);FT.setdefault(n,[]).append(t)
V=np.array(V,np.float32);VT=np.array(VT,np.float32)
out={'V':V,'VT':VT}
for n in F: out['F_'+n]=np.array(F[n],np.uint16);out['T_'+n]=np.array(FT[n],np.uint16)
T=[]
def add(n,f):
    i,d=[],[]
    for l in open(f):
        if l[0]=='#' or not l.strip():continue
        p=l.split();i.append(int(p[0]));d.append([float(x) for x in p[1:4]])
    if i:T.append((n,np.array(i),np.array(d)))
t=D+'targets/'
for f in sorted(glob.glob(t+'macrodetails/*.target')):
    n=os.path.basename(f)[:-7]
    if 'baby' not in n:add(n,f)
for s in('female','male'):add(s+'-ideal',t+f'macrodetails/proportions/{s}-young-averagemuscle-averageweight-idealproportions.target')
for d in('eyes','nose','mouth','chin','cheek','forehead','head','ears','eyebrows','neck'):
    for f in sorted(glob.glob(t+d+'/*.target')):add(os.path.basename(f)[:-7],f)
for f in sorted(glob.glob(t+'expression/units/caucasian/*.target')):add('ex-'+os.path.basename(f)[:-7],f)
names=[];off=[0];I=[];X=[]
for n,i,d in T:
    q=np.round(d/.0005).astype(int);k=np.abs(q).max(1)>1;i,q=i[k],np.clip(q[k],-32767,32767);o=np.argsort(i);i,q=i[o],q[o]
    names.append(n);off.append(off[-1]+len(i));I.append(np.diff(i,prepend=0).astype(np.uint16));X.append(np.diff(q,axis=0,prepend=0).astype(np.int16))
I=np.concatenate(I);X=np.concatenate(X)
out['ti']=I;out['td']=X.T.copy();out['to']=np.array(off,np.int32)
w=json.load(open(D+'rigs/default_weights.mhw'))['weights'];s=json.load(open(D+'rigs/default.mhskel'));B=list(s['bones']);W=np.zeros((len(V),len(B)),np.float32)
for b,l in w.items():
    for v,x in l:W[v,B.index(b)]=x
print('no weight',(W.sum(1)==0).sum())
top=np.argsort(-W,1)[:,:4];tw=np.take_along_axis(W,top,1);tw/=np.maximum(tw.sum(1,keepdims=True),1e-9);out['wi']=top.astype(np.uint8);out['ww']=np.round(tw*255).astype(np.uint8)
meta={'targets':names,'bones':[[b,s['bones'][b]['parent'],s['joints'][s['bones'][b]['head']],s['joints'][s['bones'][b]['tail']]] for b in B]}
out['meta']=np.frombuffer(json.dumps(meta).encode(),np.uint8)
b=io.BytesIO();np.savez(b,**out);z=zlib.compress(b.getvalue(),9);open('human.bin','wb').write(z);print(len(names),len(z)/1e6,{k:v.shape for k,v in out.items()})
