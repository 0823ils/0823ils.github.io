import asyncio,subprocess,base64,json,sys,os,mimetypes,io,time
from playwright.async_api import async_playwright
ok=ng=0
def T(n,c,x=''):
  global ok,ng
  ok+=bool(c);ng+=not c;print('OK ' if c else 'NG ',n,x if not c or x!='' else '',flush=True)
def end():print(ok,'/',ng)
class Mo:
  def __init__(s,port=8881,vp=None,q='',mobile=False):s.port=port;s.vp=vp or {'width':1200,'height':760};s.q=q;s.mobile=mobile
  async def __aenter__(s):
    s.sv=subprocess.Popen(['python3','-m','http.server',str(s.port),'-d','/home/claude/mdl/web'],stdout=-3,stderr=-3);await asyncio.sleep(.8)
    s.pw=await async_playwright().start();s.b=await s.pw.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']);s.x=await s.b.new_context(viewport=s.vp,service_workers='block',is_mobile=s.mobile,has_touch=s.mobile)
    async def cdn(r):
      f='/home/claude/mdl/node_modules/'+r.request.url.split('?')[0].replace('https://cdn.jsdelivr.net/npm/','').replace('blender-web@0.0.5','blender-web').replace('noto-sans-jp@0.4.4','noto-sans-jp').replace('rapier3d-compat@0.21.0','rapier3d-compat')
      if os.path.isfile(f):await r.fulfill(path=f,content_type='application/wasm' if f.endswith('.wasm') else 'text/javascript' if f.endswith('.mjs') else mimetypes.guess_type(f)[0] or 'application/octet-stream',headers={'access-control-allow-origin':'*','cross-origin-resource-policy':'cross-origin'})
      else:print('cdnなし',f);await r.fulfill(status=404,body='',headers={'access-control-allow-origin':'*'})
    await s.x.route('https://cdn.jsdelivr.net/**',cdn);g=s.g=await s.x.new_page();g.E=[];g.on('pageerror',lambda e:g.E.append(str(e)[:300]));g.on('console',lambda m:m.type in('error','warning') and 'GPU stall' not in m.text and g.E.append(m.text[:300]));await g.goto('http://localhost:%d/model.html%s'%(s.port,s.q));await g.wait_for_function('window.craft');return s
  async def __aexit__(s,*a):await s.b.close();await s.pw.stop();s.sv.kill()
  async def make(s,code,n='t'):
    t=time.time();r=await s.g.evaluate("async([c,n])=>{const r=await craft.make(c,n);return {ok:r.ok,b:craft.brief(r),ms:r.ms,out:r.out,rep:r}}",[code,n]);r['s']=round(time.time()-t,2);return r
  async def blob(s,js,f):
    d=await s.g.evaluate("async()=>{const b=await (%s);if(!b)return null;if(typeof b==='string')return b.split(',')[1];const u=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)}"%js)
    if d:open(f,'wb').write(base64.b64decode(d))
    return bool(d)
CH=open('/home/claude/0823ils.github.io/ext-src/model/src/sample-chara.py').read()
