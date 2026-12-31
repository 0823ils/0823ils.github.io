from inc import *
B=H+"""gold=mat('metal','#df9b35'); white=mat('painted','#e8e8ea',coat=.6)
cyl('台座',1.6,.4,(0,0,0),mat('stone','#8a8a88'))
clay('龍',[((0,.3,1.1),.28,(0,-.35,1.25),.3,'#e8e8ea'),((0,-.35,1.25),.2,(0,-.8,1.75),.13,'#e8e8ea'),((0,-.8,1.75),.16,(0,-1.15,1.72),.09,'#e8e8ea'),((0,.3,1.1),.22,(0,1.3,.7),.04,'#e8e8ea'),((.2,.2,1.),.12,(.25,.1,.45),.07,'#e8e8ea'),((-.2,.2,1.),.12,(-.25,.1,.45),.07,'#e8e8ea')],blend=.08,res=60)
eye=[ball(f'目{s}',.035,(s*.09,-1.0,1.82),mat('plain','#40c0ff',glow=5)) for s in (1,-1)]
W=[]
for s in (1,-1):
    for i in range(6): W.append(box(f'羽{s}_{i}',(1.1-.1*i,.16,.02),(s*(.75+.02*i),-.2+i*.15,1.45),gold))
core=ball('動力炉',.09,(0,-.62,1.2),mat('plain','#ff7030',glow=8))
rig('龍骨',{'右翼':[(.2,0,1.45),(1.4,0,1.45)],'左翼':[(-.2,0,1.45),(-1.4,0,1.45)],'首':[(0,-.35,1.25),(0,-.8,1.75),(0,-1.15,1.72)]},rigid={'目1':'首2','目-1':'首2','動力炉':'胴'},parts=['龍','動力炉']+eye+W,limits={'首':35})
F=[(0,-40),(.4,30),(.8,-40),(1.2,30),(1.6,-40),(2,30),(2.4,-35),(2.8,25),(3.4,-20)]
motion('龍骨','着地',[(t,dict(右翼=(0,-a,0),左翼=(0,a,0),move=(0,max(0,3-t)*1.2,max(0,3-t)*1.1))) for t,a in F]+[(4.4,dict(右翼=(0,55,60),左翼=(0,-55,-60),move=(0,0,0))),(10,dict(右翼=(0,55,60),左翼=(0,-55,-60),move=(0,0,0),首=(12,0,0)))],secs=10,loop=False)
cyl('旗ざお',.03,3,(2,1,0),mat('metal','#999999'))
N,K=16,10
f=mesh('旗',[(2.03+x*1.3/N,1,2.1+z*.8/K) for z in range(K+1) for x in range(N+1)],[(z*(N+1)+x,z*(N+1)+x+1,(z+1)*(N+1)+x+1,(z+1)*(N+1)+x) for z in range(K) for x in range(N)],(0,0,0),'%s')
cloth(f,'着地',pin=lambda x,y,z:x<2.05,wind=(6,2,0),secs=10,loop=False)
particles('砂',120,(0,0,.45),size=.12,color='#c8b08a',speed=(0,0,.5),spread=.9,area=(2,2,0),gravity=.2,drag=.8,life=2.5,secs=10,grow=(.3,1,1.8),shape='puff',move='着地',loop=False,start=2.8)
camera('本編',[(0,dict(at=(6,-7,2.5),to=(0,0,1.6),fov=50,blur=0,focus=(0,0,1.3))),(5,dict(at=(3,-4,2),to=(0,-.4,1.4),fov=42,blur=.2,focus=(0,-1,1.75))),(7.5,dict(at=(.6,-2.4,1.9),to=(0,-1,1.75),fov=30,blur=.6,focus=(.09,-1.02,1.8))),(10,dict(at=(.3,-2.2,1.6),to=(0,-.7,1.4),fov=30,blur=.6,focus=(0,-.66,1.25)))],move='着地',shutter=.5)
"""
async def main():
  async with Mo(port=8891) as m:
    await m.g.evaluate(INIT)
    r=await m.make(B%'#c03030','龍');print(r['rep'].get('error'),r['rep'].get('line'),r['rep'].get('trace'),r['s'],r['b']);
    if not r['ok']:return
    r=await m.make(B%'#3050c0','龍');print('旗の色だけ',r['s'],r['rep']['reuse'],r['rep']['diff'])
    f=await run(m,B%'#3050c0'+FULL);print('全部',f['error']);
    await m.make(B%'#3050c0','龍')
    await m.blob("craft.moveSheet('本編')",'/tmp/b10.jpg')
    t=time.time();v=await m.g.evaluate("(async()=>{const o={w:640,h:360,fps:24,until:120};const a=await craft.video('本編',o);return [a,craft.vj]})()");print('121コマ目で中断',v)
    ok=await m.blob("craft.video('本編',{w:640,h:360,fps:24})",'/tmp/b10.mp4');print('再開',ok,await m.g.evaluate("craft.vlast()"),round(time.time()-t))
    p=await m.g.evaluate("(async()=>{const q=await craft.toObj(0,true);return [q.tris,q.moves&&q.moves.length]})()");print('作品用',p);print(m.g.E[1:6])
asyncio.run(main())
