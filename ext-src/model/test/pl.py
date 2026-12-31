from inc import *
async def main():
  async with Mo(port=8890) as m:
    await m.g.evaluate(INIT);only=sys.argv[1:]
    async def go(n,c,shots=()):
      if only and n not in only:return None
      r=await m.make(H+c,n);q=r['rep'];T(n,r['ok'],(q.get('error'),q.get('line'),q.get('trace'),r['s'],r['b'][:260]))
      for i,s in enumerate(shots):
        try:
          if not await m.blob(s,f'/tmp/pl_{n}_{i}.jpg'):print('絵なし',s)
        except Exception as e:print('絵NG',s,str(e)[:300])
      return r
    await go('番号',"for i in range(3): box('羽'+str(i),(1,.2,.05),(i*1.3,0,1),'#df9b35')\n")
    r=await go('番号',"for i in range(3): box('翼'+str(i),(1,.2,.05),(i*1.3,0,1),'#df9b35')\nedit('羽1',turn=(0,10,0))\nbox('台',(3,1,.3),(1,0,0),'#777777')\n")
    if r:print(r['rep']['parts'],r['rep']['diff'])
    await go('番号',"zz=1/0\n");r=await go('番号',"for i in range(3): box('翼'+str(i),(1,.2,.05),(i*1.3,0,1),'#df9b35')\nedit('#p2',color='#ff0000')\nbox('台',(3,1,.3),(1,0,0),'#777777')\n")
    if r:print(r['rep']['diff'],{k:v[:2] for k,v in r['rep']['parts'].items()})
    await go('物理',"o=[box(f'箱{z}_{x}',(.4,.4,.4),((x-1)*.42,0,z*.4),mat('wood','#b98a55')) for z in range(5) for x in range(3)]\nb=ball('玉',.35,(0,-4,.6),mat('metal','#888888'))\nd=[box(f'ドミノ{i}',(.4,.08,.8),(2,i*.45,0),'#c04030') for i in range(8)]\ndrop(o+[b]+d,'くずれる',secs=3,speed=[(0,0,0)]*15+[(0,9,1)]+[(0,0,0)]*8,spin=[(0,0,0)]*16+[(-160,0,0)]+[(0,0,0)]*7)\ncamera('撮影',[(0,dict(at=(6,-6,3),to=(0,0,.8),fov=45)),(3.5,dict(at=(-4,-6,2),to=(0,0,.6),fov=45))],move='くずれる')\n",["craft.moveSheet('くずれる')","craft.moveSheet('撮影')"])
    await go('くさり',"L=[tube(f'輪{i}',[(sin(a)*.08,0 ,cos(a)*.16+2-i*.24) if i%2 else (0,sin(a)*.08,cos(a)*.16+2-i*.24) for a in range(0,361,30)],.025,mat('metal','#999999')) for i in range(6)]\nw=ball('おもり',.2,(0,0,.35),'#333333')\nJ=[('輪0',None,(0,0,2.16))]+[(f'輪{i+1}',f'輪{i}',(0,0,1.88-i*.24)) for i in range(5)]+[('おもり','輪5',(0,0,.62))]\ndrop(L+[w],'ゆれる',secs=3,speed=[(0,0,0)]*6+[(3,0,0)],join=J)\n",["craft.moveSheet('ゆれる')"])
    await go('割れる',"s=shatter(box('板',(1.6,.15,1.6),(0,0,1),mat('stone','#999999')),14)\ndrop(s,'割れる',secs=2)\n",["craft.moveSheet('割れる')"])
    await go('旗',"cyl('棒',.03,2.4,(0,0,0),mat('metal','#aaaaaa'))\nN,K=16,12\nf=mesh('旗',[(.03+x*1.2/N,0,1.5+z*.8/K) for z in range(K+1) for x in range(N+1)],[(z*(N+1)+x,z*(N+1)+x+1,(z+1)*(N+1)+x+1,(z+1)*(N+1)+x) for z in range(K) for x in range(N)],(0,0,0),'#c03030')\ncloth(f,'なびく',pin=lambda x,y,z:x<.05,wind=(7,2,0),secs=4)\n",["craft.moveSheet('なびく')"])
    await go('布かけ',"b=ball('玉',.5,(0,0,0),'#888888')\nN=24\nf=mesh('布',[(-.8+x*1.6/N,-.8+y*1.6/N,1.3) for y in range(N+1) for x in range(N+1)],[(z*(N+1)+x,z*(N+1)+x+1,(z+1)*(N+1)+x+1,(z+1)*(N+1)+x) for z in range(N) for x in range(N)],(0,0,0),'#3060c0')\ncloth(f,'かぶさる',pin=lambda x,y,z:False,hit=b,loop=False,secs=2)\n",["craft.moveSheet('かぶさる')"])
    await go('粒',"box('台',(1,1,.2),(0,0,0),'#555555')\nparticles('火花',120,(0,0,.3),size=.02,color=mat('plain','#ffb040',glow=6),speed=(0,0,3),spread=.9,shape='streak',life=1,move='出る')\nparticles('煙',60,(0,0,.3),size=.12,color='#bbbbbb',speed=(0,0,.6),spread=.1,gravity=-.4,drag=.5,swirl=.6,life=2,secs=3,grow=(.3,1,1.6),floor=None,shape='puff',move='出る')\n",["craft.moveSheet('出る')"])
    await go('表情',"b=ball('顔',.5,(0,0,0),'#f0c0a0')\nmorph(b,'のびる',lambda x,y,z:(x*.7,y*.7,z*1.6))\nmotion(b,'びよん',[(0,dict(のびる=0)),(.5,dict(のびる=1))],secs=1)\n",["craft.moveSheet('びよん')"])
    await go('軽くする',"b=ball('岩',.5,(0,0,0),mat('stone','#998877'))\nsmooth(b,2)\ndisplace(b,lambda x,y,z:fbm(x*3,y*3+z*2,1)*.12)\nremesh(b,.03)\nc=copies(b,[(1.4,0,0)])\nl=single(c[0] if len(c)>0 else b)\nl=lowpoly(l,600,256)\ncheck()\n",["craft.sheet(480)","craft.lens('線')"])
    await go('ガラス',"box('かべ',(3,.1,2),(0,1.2,0),mat('brick'))\nball('透明',.5,(0,0,0),clear_glass('#ffffff'))\nbox('すり',(.7,.1,1),(1.1,0,0),clear_glass('#aaddff',rough=.35))\n",["craft.sheet(480)"])
    await go('映像',"b=box('車',(1,.5,.4),(0,0,0),'#3060c0')\nmotion(b,'走る',[(0,dict(move=(-3,0,0))),(3,dict(move=(3,0,0)))],secs=3,loop=False)\nbox('木',(.3,.3,2),(1,2,0),'#406030')\ncamera('追う',[(0,dict(at=(-3,-5,1.5),to=(0,0,0),blur=.6)),(3,dict(at=(3,-5,1.5),to=(0,0,0)))],move='走る',follow='車',shutter=.8)\nview('遠く',(8,-8,5),(0,0,.5))\nfilm('予告',[dict(cam='追う',secs=1.5,text='発車'),dict(cam='遠く',secs=1.5,move='走る',start=1.5,fade=.4,text='おわり')])\n",["craft.moveSheet('予告')"])
    if not only or '映像' in only:
      v=await m.g.evaluate("(async()=>{const a=craft.video('予告',{w:640,h:360,fps:24});await new Promise(r=>setTimeout(r,900));craft.stopVideo();const x=await a,s=craft.vj;const b=await craft.video('予告',{w:640,h:360,fps:24});return [x,s,b&&b.size,craft.vlast()]})()");print(v)
      await m.blob("craft.video('予告',{w:640,h:360,fps:24})",'/tmp/yokoku.mp4');await m.blob("craft.passes(640)",'/tmp/passes.zip')
    print(m.g.E[1:8]);end()
if __name__=='__main__':asyncio.run(main())
