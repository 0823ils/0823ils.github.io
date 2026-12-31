# 一部だけの作り直し と 全部の作り直し を比べる
import struct,hashlib
from base import *
import numpy as np
INIT="""addEventListener('message',e=>{const d=e.data;if(d&&d.t==='done'){let s='';if(d.glb){const u=d.glb;for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192))}window.__last={glb:btoa(s),rep:d.rep}}},true)"""
def sig(x):
  R=json.loads(x['rep'] or '{}');o={'ok':R.get('ok'),'error':R.get('error'),'reuse':R.get('reuse')}
  mv=R.get('moves') or R.get('anims') or {}
  o['mv']=json.dumps(mv,sort_keys=True,ensure_ascii=False)
  o['links']=json.dumps(R.get('links'),sort_keys=True,ensure_ascii=False);o['lights']=json.dumps(R.get('lights'),sort_keys=True);o['out']=R.get('out');o['warn']=sorted(R.get('warn') or [])
  b=base64.b64decode(x['glb']);N={}
  if b:
    n=struct.unpack('<I',b[12:16])[0];J=json.loads(b[20:20+n]);B=b[28+n:]
    def acc(i):
      a=J['accessors'][i];v=J['bufferViews'][a['bufferView']];c={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];dt={5126:'f4',5123:'u2',5125:'u4',5121:'u1'}[a['componentType']];f=v.get('byteOffset',0)+a.get('byteOffset',0);st=v.get('byteStride')
      return np.frombuffer(B,dt,a['count']*c,f).reshape(-1,c)
    for q in J['nodes']:
      m=[]
      if 'mesh' in q:
        for p in J['meshes'][q['mesh']]['primitives']:
          P=acc(p['attributes']['POSITION']);M=J['materials'][p['material']] if 'material' in p else {};col=(M.get('pbrMetallicRoughness') or {}).get('baseColorFactor');m.append((len(P),[round(float(z),3)+0 for z in [*P.min(0),*P.max(0),*P.mean(0)]],[round(z,3) for z in col] if col else None))
      N[q.get('name')]=([round(z,3)+0 for z in q.get('translation',[0,0,0])],[round(z,3)+0 for z in q.get('rotation',[0,0,0,1])],[round(z,3) for z in q.get('scale',[1,1,1])],sorted(m,key=str))
  o['nodes']=N;return o
def diff(a,b):
  d=[k for k in('ok','error') if a[k]!=b[k]] if not a['ok'] or not b['ok'] else [k for k in('ok','error','mv','links','lights','out','warn') if a[k]!=b[k]]
  if not a['ok']: return d,[]
  n=[k for k in {*a['nodes'],*b['nodes']} if a['nodes'].get(k)!=b['nodes'].get(k)]
  return d,sorted(map(str,n))
async def run(m,c):
  r=await m.make(c);x=await m.g.evaluate("window.__last");s=sig(x);s['mv2']=await m.g.evaluate("JSON.stringify(craft.moves())");s['mv']+=s['mv2'];return s
FULL='\nglobals\n'
H="look('real')\n"
P="""parts=[]
def build():
    for i in range(2):
        parts.append(box('羽'+str(i),(1,.2,.2),(i*1.2,0,0),mat('metal','#df9b35')))
build()
"""
MV="motion(%s,'t',[(0,dict(turn=(0,0,0))),(1,dict(turn=(0,45,0)))],secs=%s)\n"
F="for w in parts:\n    "
C={
 '計画書の例':[H+P+F+MV%('w',2.6),H+P+F+MV%('w',3.2),H+P+MV%('parts[0]',3.2)],
 '引数でリスト':[H+"L=[]\ndef add(l,i): l.append(box(f'a{i}',(1,1,1),(i*2,0,0),'#aa3333'))\nadd(L,0)\nadd(L,1)\n"+"for w in L:\n    "+MV%('w',s) for s in(1,2)],
 '辞書の中のリスト':[H+"D={'a':[]}\ndef go():\n    for i in range(2): D['a'].append(box(f'a{i}',(1,1,1),(i*2,0,0),'#aa3333'))\ngo()\n"+"for w in D['a']:\n    "+MV%('w',s) for s in(1,2)],
 '別名':[H+"L=[]\nM=L\ndef go():\n    M.append(box('a',(1,1,1),(0,0,0),'#aa3333'))\ngo()\n"+MV%('L[0]',s) for s in(1,2)],
 'setdefault':[H+"D={}\nfor i in range(2): D.setdefault('k',[]).append(box(f'a{i}',(1,1,1),(i*2,0,0),'#aa3333'))\n"+"for w in D['k']:\n    "+MV%('w',s) for s in(1,2)],
 'global':[H+"n=0\ndef go():\n    global n\n    n+=1\n    return box(f'a{n}',(1,1,1),(n*2,0,0),'#aa3333')\na=go()\nb=go()\nmotion([a,b],'t',[(0,dict(move=(0,0,0))),(1,dict(move=(0,0,n)))],secs=%s)\n"%s for s in(1,2)],
 '同じ名前の使い回し':[H+"w=box('A',(1,1,1),(0,0,0),'#aa3333')\n"+MV%('w',s)+"w=box('B',(1,1,1),(3,0,0),'#3333aa')\nmotion(w,'u',[(0,dict(move=(0,0,0))),(1,dict(move=(0,0,1)))])\n" for s in(1,2)],
 '同じ名前で色だけ後':[H+"w=box('A',(1,1,1),(0,0,0),'#aa3333')\ncyl('Z',.3,1,(0,0,1),'#%s')\nk=w.name\nw=box('B',(1,1,1),(3,0,0),'#3333aa')\nmotion(k,'u',[(0,dict(move=(0,0,0))),(1,dict(move=(0,0,1)))])\n"%s for s in('111111','eeeeee')],
 '動きの中で足す':[H+"L=[box('A',(1,1,1),(0,0,0),'#aa3333')]\nK=[]\nfor w in L:\n    K.append(1)\n    motion(w,'t',[(0,dict(move=(0,0,0))),(1,dict(move=(0,0,len(K))))],secs=%s)\nprint(len(K))\n"%s for s in(1,2,3)],
 '途中で足す':[H+"L=[]\nL.append(box('A',(1,1,1),(0,0,0),'#aa3333'))\nfor w in L: motion(w,'a',[(0,dict(move=(0,0,0))),(1,dict(move=(0,0,1)))],secs=%s)\nL.append(box('B',(1,1,1),(3,0,0),'#aa3333'))\nfor w in L: motion(w,'b',[(0,dict(move=(0,0,0))),(1,dict(move=(0,0,1)))])\nprint(len(L))\n"%s for s in(1,2,3)],
 '関数の中の同じ名前':[H+"h=%s\ndef f():\n    h=.3\n    return box('q',(h,h,h),(4,0,0),'#aa3333')\nf()\nbox('a',(h,h,h),(0,0,0),'#aa3333')\n"%s for s in(1,1.7)],
 '後ろで決めた関数':[H+"def a(): b()\ndef b(): box('a',(%s,1,1),(0,0,0),'#aa3333')\na()\nbox('z',(1,1,1),(5,0,0),'#aa3333')\n"%s for s in(1,1.7)],
 '後ろの関数でリスト':[H+"L=[]\ndef a(): b()\ndef b(): L.append(box('a',(1,1,1),(0,0,0),'#aa3333'))\na()\n"+MV%('L[0]',s) for s in(1,2)],
 '名前を文字で切る':[H+"for i in range(2): box('a'+str(i),(1,1,1),(i*2,0,0),'#aa3333')\ncut('a0',box('k',(.4,2,%s),(0,0,.3),'#aa3333'))\n"%s for s in(.2,.5,.3)],
 '名前を文字で動かす':[H+"for i in range(2): box('a'+str(i),(1,1,1),(i*2,0,0),'#aa3333')\nmove('a0',(0,0,%s))\nbox('z',(1,1,1),(9,0,0),'#aa3333')\n"%s for s in(1,2,3)],
 '名前を作って動かす':[H+"for i in range(2): box('a'+str(i),(1,1,1),(i*2,0,0),'#aa3333')\nfor i in range(2): move('a%%d'%%i,(0,0,%s))\nbox('z',(1,1,1),(9,0,0),'#aa3333')\n"%s for s in(1,2,3)],
 '物を動かしながら動き':[H+"L=[box('A',(1,1,1),(0,0,0),'#aa3333')]\nfor w in L:\n    w.location.z+=1\n    motion(w,'t',[(0,dict(move=(0,0,0))),(1,dict(move=(0,0,1)))],secs=%s)\n"%s for s in(1,2,3)],
 'クラス':[H+"class P:\n    def __init__(s): s.l=[]\n    def add(s,i): s.l.append(box(f'a{i}',(1,1,1),(i*2,0,0),'#aa3333'))\np=P()\np.add(0)\np.add(1)\n"+"for w in p.l:\n    "+MV%('w',s) for s in(1,2)],
 '既定の引数':[H+"def add(i,l=[]):\n    l.append(box(f'a{i}',(1,1,1),(i*2,0,0),'#aa3333'))\n    return l\nadd(0)\nL=add(1)\n"+"for w in L:\n    "+MV%('w',s) for s in(1,2)],
 '数の配列':[H+"X=np.zeros(3)\ndef go():\n    X[0]+=2\n    box('a',(1+X[0],1,1),(0,0,0),'#aa3333')\ngo()\nmotion('a','t',[(0,dict(move=(0,0,0))),(1,dict(move=tuple(X)))],secs=%s)\n"%s for s in(1,2)],
 '乱数':[H+"box('a',(random.random()+.5,1,1),(0,0,0),'#aa3333')\nbox('b',(random.random()+.5,1,1),(3,0,0),'#aa3333')\nbox('c',(1,1,%s),(6,0,0),'#aa3333')\n"%s for s in(1,2)],
 '光と関数':[H+"def L(): light((0,-3,3),'#ffffff',power=%s)\nbox('a',(1,1,1),(0,0,0),'#aa3333')\nL()\nmotion('a','t',[(0,dict(move=(0,0,0))),(1,dict(move=(0,0,1)))],secs=%s)\n"%(p,s) for p,s in((50,1),(50,2),(90,2))],
 '動きを消す・足す':[H+P,H+P+F+MV%('w',1),H+P,H+P+F+MV%('w',1)],
 '体の動きの数':[H+"b=body('人')\nA=%s\nmotion(b,'t',[(0,dict(head=(0,0,0))),(1,dict(head=(A,0,0)))])\n"%s for s in(10,40)],
 '名前の動きを足して消す':[H+"for i in range(2): box('a'+str(i),(1,1,1),(i*2,0,0),'#aa3333')\nbox('z',(1,1,1),(9,0,0),'#aa3333')\n"+e for e in('',"move('a0',(0,0,1))\n","move('a0',(0,0,1))\nbox('y',(1,1,1),(12,0,0),'#aa3333')\n","move('a0',(0,0,1))\nmove('a1',(0,0,2))\nbox('y',(1,1,1),(12,0,0),'#aa3333')\n",'')],
 '間違いのあとの名前':[H+"for i in range(2): box('a'+str(i),(1,1,1),(i*2,0,0),'#aa3333')\nbox('z',(1,1,1),(9,0,0),'#aa3333')\n"+e for e in("","move('a0',(0,0,1)); zzz()\n","move('a0',(0,0,1))\n")],
 '文字と動き':[H+"t=text('t','あ')\nbox('z',(1,1,1),(5,0,0),'#aa3333')\n"+MV%('t',s) for s in(1,2,3)],
 '中心を変える':[H+"for i in range(2): box('a'+str(i),(1,1,1),(i*2,0,0),'#aa3333')\nmotion('a0','t',[(0,dict(turn=(0,0,0))),(1,dict(turn=(0,45,0)))],at=(0,0,%s))\n"%s for s in(0,1,0)],
 '輪かく(union)':[H+"for i in range(2): box('a'+str(i),(1,1,1),(i*2,0,0),'#aa3333')\nunion('a0',box('k',(.4,2,%s),(0,0,.3),'#aa3333'))\nstain('a1',amount=%s)\nbox('z',(1,1,1),(9,0,0),'#aa3333')\n"%s for s in((.2,.5),(.4,.5),(.4,.9))],
 '骨':[H+"n=[]\nfor i in range(4): n.append(box('羽'+str(i),(1,.2,.2),(i*1,0,1),'#df9b35'))\nrig('龍',{'翼':[(0,0,1),(1.5,0,1),(3,0,1)]},parts=n)\nmotion('龍','羽ばたき',[(0,dict(翼=(0,-25,0))),(.6,dict(翼=(0,25,0)))],secs=%s)\n"%s for s in(1.2,2.4,1.2)],
 '親子と手直し':[H+"for i in range(3): box('a'+str(i),(1,1,1),(i*2,0,0),'#aa3333')\nlink('a0','a1')\nedit('a0',turn=(0,0,%s))\nmotion('a0','t',[(0,dict(turn=(0,0,0))),(1,dict(turn=(0,45,0)))],secs=%s)\n"%s for s in((10,1),(10,2),(30,2))],
 '光の数':[H+"p=50\ndef L():\n    light((0,-3,3),'#ffffff',power=p)\nbox('a',(1,1,%s),(0,0,0),'#aa3333')\nL()\n"%s for s in(1,2)],
 '材質の一覧':[H+"C={'r':'#aa3333','b':'#3333aa'}\ndef f(i,k): return box(f'a{i}',(1,1,1),(i*2,0,0),C.get(k))\nfor i in range(3): f(i,'r')\nq=[f(i,'b') for i in range(3,6)]\nbox('z',(1,1,%s),(20,0,0),'#aa3333')\n"%s for s in(1,2)],
 '間違いのあと':[H+P+F+MV%('w',1),H+P+"zzz()\n",H+P+F+MV%('w',2)],
 '関数の中の動き':[H+"def go(i):\n    w=box(f'a{i}',(1,1,1),(i*2,0,0),'#aa3333')\n    "+MV%('w',s)+"for i in range(2): go(i)\nbox('z',(1,1,1),(9,0,0),'#aa3333')\n" for s in(1,2)],
 'ループの数':[H+P.replace('range(2)','range(%d)'%n)+F+MV%('w',1) for n in(2,3,1)],
 '繰り返しの名前':[H+"i=5\nbox('a',(1,1,1),(i,0,0),'#aa3333')\nfor i in range(2): box(f'b{i}',(1,1,%s),(i*2,3,0),'#aa3333')\nbox('c',(1,1,1),(i,6,0),'#aa3333')\nprint(i)\n"%s for s in(1,2)],
}
async def main():
  only=sys.argv[1:]
  async with Mo(port=8885) as m:
    await m.g.evaluate(INIT)
    r=await m.make("import sys,symtable\nprint(sys.version[:7],symtable.symtable('a=1','m','exec').get_symbols())");print(r['out'],r['rep'].get('error'))
    ts=[]
    for n,l in C.items():
      if only and n not in only:continue
      g=[]
      for c in l:
        t=time.time();g.append(await run(m,c));ts.append(time.time()-t)
      bad=[]
      for i in range(1,len(l)):
        f=await run(m,l[i]+FULL);d=diff(g[i],f)
        if d[0] or d[1]:bad.append((i,d,{k:(g[i][k],f[k]) for k in d[0][:3] if k!='nodes'}))
      T(n,not bad,(str(bad)[:420] if bad else '')+' '+str([x['reuse'] for x in g]))
    print('時間',round(sum(ts),1));end();print(m.g.E[:4])
if __name__=='__main__':asyncio.run(main())
