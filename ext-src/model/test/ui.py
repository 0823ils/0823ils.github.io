from inc import *
async def main():
  B=H+"for i in range(3): box('羽'+str(i),(1,.2,.05),(i*1.3,0,1),'#df9b35')\nbox('台',(3,1,.3),(1,0,0),'#777777')\nmotion('羽1','ゆれ',[(0,dict(move=(0,0,0))),(.5,dict(move=(0,0,.5)))],secs=1)\ncamera('ぐるり',[(0,dict(at=(5,-5,2),to=(1,0,.5))),(2,dict(at=(-3,-5,2),to=(1,0,.5)))],move='ゆれ')\n"
  async with Mo(port=8892,vp={'width':390,'height':640},q='?embed=1',mobile=True) as m:
    g=m.g;r=await m.make(B,'羽');print(r['b'])
    await g.evaluate("craft.setMove('ぐるり')");await g.wait_for_timeout(500);await g.screenshot(path='/tmp/u1.png');await g.wait_for_timeout(700)
    await g.click('#sv');await g.wait_for_timeout(200);await g.screenshot(path='/tmp/u2.png');print(await g.evaluate("[...document.querySelectorAll('#mn button')].map(b=>b.textContent)"))
    await g.evaluate("document.getElementById('mn').hidden=true;craft.stopMove();craft.openS('part')")
    c0=await g.evaluate("craft.code")
    await g.evaluate("craft._.commit('羽1',craft._.makeLine('羽1',{move:[0,0,.3],turn:[0,0,0],size:[1,1,1],at:null}))");c1=await g.evaluate("craft.code")
    await g.wait_for_timeout(300);await g.click('#sheet button[title="最後の手直しを戻す"]');await g.wait_for_timeout(1200);c2=await g.evaluate("craft.code");await g.screenshot(path='/tmp/u3.png');await g.click('#sheet button[title="やり直す"]');await g.wait_for_timeout(1200);c3=await g.evaluate("craft.code")
    T('戻す・やり直す',c1!=c0 and c2.strip()==c0.strip() and c3==c1,(c1[-60:],c3[-60:]))
    # 開き直し
    o=await g.evaluate("(()=>{const o=craft.out;window.__o={g:o.glb.slice(),r:JSON.parse(JSON.stringify(o.rep))};return Object.fromEntries(Object.entries(o.rep.parts).map(([k,v])=>[k,v[0]]))})()")
    await g.evaluate("craft.load(__o.g,'羽',__o.r)");r=await m.make(B.replace("'羽'+str","'翼'+str").replace("'羽1'","'翼1'"),'羽');n={k:v[0] for k,v in r['rep']['parts'].items()};T('開き直しても番号が同じ',[o['羽%d'%i] for i in range(3)]==[n['翼%d'%i] for i in range(3)],(o,n))
    await m.make("box('a',(1,1,1),(0,0,0))",'別');r=await m.make(B,'羽');T('別のモデルとは混ざらない','diff' not in r['rep'] or not r['rep']['diff'],r['rep'].get('diff'))
    print(g.E[1:6]);end()
asyncio.run(main())
