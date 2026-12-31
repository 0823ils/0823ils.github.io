import inc
from inc import *
FL="N,K=8,6\nf=mesh('旗',[(x*1.2/N,0,1.5+z*.8/K) for z in range(K+1) for x in range(N+1)],[(z*(N+1)+x,z*(N+1)+x+1,(z+1)*(N+1)+x+1,(z+1)*(N+1)+x) for z in range(K) for x in range(N)],(0,0,0),'%s')\n"
inc.C={
 '布の時間':[H+FL%'#aa3333'+"cloth(f,'な',pin=lambda x,y,z:x<.05,wind=(5,1,0),secs=%s)\n"%s for s in(1,2,1)],
 '布の色':[H+FL%c+"cloth(f,'な',pin=lambda x,y,z:x<.05,wind=(5,1,0),secs=1)\n" for c in('#aa3333','#33aa33')],
 '粒':[H+"box('z',(1,1,%s),(0,0,0),'#aa3333')\nparticles('粉',20,(0,0,1),secs=%s,shape='%s')\n"%q for q in((1,1,'ball'),(2,1,'ball'),(2,2,'puff'),(2,2,'flake'))],
 '物理':[H+"L=[box(f'b{i}',(1,1,1),(0,0,i*1.01),'#aa3333') for i in range(3)]\ndrop(L,'落',secs=%s,speed=(%s,0,0))\n"%q for q in((1,0),(1,2),(2,2))],
 '表情':[H+"b=ball('顔',.5,(0,0,0),'#aa3333')\nmorph(b,'の',lambda x,y,z:(x,y,z*%s))\nmotion(b,'動',[(0,dict(の=0)),(1,dict(の=1))],secs=%s)\n"%q for q in((1.5,1),(1.5,2),(2,2))],
 '割る':[H+"k=shatter(box('板',(2,.2,2),(0,0,0),'#aa3333'),%d)\nbox('z',(1,1,1),(5,0,0),'#aa3333')\ndrop(k,'割',secs=%s)\n"%q for q in((5,1),(5,2),(7,2))],
 '作り直し':[H+"b=ball('岩',.5,(0,0,0),'#aa3333')\nremesh(b,%s)\nlowpoly(b,%d,64)\nloopcut(box('z',(1,1,1),(5,0,0),'#aa3333'),'z',[.3,.6])\n"%q for q in((.05,300),(.05,200),(.08,200))],
 '1個だけ':[H+"c=copies(box('穴',(1,1,1),(0,0,0),'#aa3333'),[(i*2,0,0) for i in range(4)])\ns=single(c[1])\nextrude(c[0],lambda x,y,z,nx,ny,nz:nz>.5,by=%s)\n"%s for s in(.2,.5)],
 'カメラ':[H+"box('z',(1,1,1),(0,0,0),'#aa3333')\ncamera('c',[(0,dict(at=(5,0,1),to=(0,0,0))),(%s,dict(at=(0,5,1),to=(0,0,0)))])\nfilm('f',[dict(cam='c',secs=1),dict(cam='c',secs=1,start=1)])\n"%s for s in(2,3)],
 'ガラス':[H+"g=clear_glass('#ffffff',rough=%s)\nball('b',.5,(0,0,0),g)\nbox('z',(1,1,1),(5,0,0),'#aa3333')\n"%s for s in(0,.3)],
}
asyncio.run(inc.main())
