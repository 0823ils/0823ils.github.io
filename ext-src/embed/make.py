#!/usr/bin/env python3
# docs/boostfrog/index.html から、埋め込み用の docs/boostfrog/w/embed.html を作る(エディタだけが使う大きなデータと部品を抜く)。
# index.html を直したら、python3 ext-src/embed/make.py を動かす
import os, re
H = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(H, '..', '..', 'docs', 'boostfrog')
rd = lambda p: open(p, encoding='utf-8', newline='').read()
s = rd(os.path.join(D, 'index.html'))
# 版の番号は docs/index.html の「boostfrog/?v=」から写す(アプリが、新しい版があるか調べるのに使う)
ver = re.search(r'boostfrog/\?v=(\d+)', rd(os.path.join(D, '..', 'index.html'))).group(1)
s, k = re.subn(r'<script>window\.__bfVer=\d+</script>', '<script>window.__bfVer=%s</script>' % ver, s); assert k == 1
open(os.path.join(D, 'index.html'), 'w', encoding='utf-8', newline='').write(s)
open(os.path.join(D, 'w', 'ver.txt'), 'w').write(ver)
def cut(pat, new, n=1):
    global s
    s, k = re.subn(pat, lambda m: new, s, flags=re.S); assert k == n, (pat, k)
cut(r'<!-- 使う時に読む物.*?-->', '')
cut(r'<script src="media\.js\?v=\d+"></script>', '<script>window.__TW_SCRATCH_MEDIA__={};</script>')
cut(r'(?m)^  var ICONS=\{"twcobj"[^\n]*$', '  var ICONS={};')
cut(r'<meta name="color-scheme" content="light dark">', '<meta name="color-scheme" content="light">')
for f in ('info', 'cokey', 'aiops', 'collab', 'roompack', 'backpack', 'tools', 'restore', 'debug', 'app'):
    cut(r'<script src="%s\.js\?v=\d+"></script>' % f, '')
# 絵(SVG)の大きさを測る場所: 隔離した画面の中では iframe の中身に触れないので、シャドウDOMの箱にする
m = rd(os.path.join(D, 'scaf.js')); page, s = s, m   # 本体(scaf.js)は、ここだけ変えた物を w/ に作る
orig = re.search(r't\.exports=(\(\)=>\(e\|\|\(e=document\.createElement\("iframe"\),e\.className="scratch-svg-renderer-sandbox".*?e\.contentDocument\.close\(\)\),e\.contentDocument\.body\))', s, re.S).group(1)   # own=1(隔離をゆるめた画面)では、本体と同じ、命令の動かない iframe を使う
cut(r't\.exports=\(\)=>\(e\|\|\(e=document\.createElement\("iframe"\),e\.className="scratch-svg-renderer-sandbox".*?e\.contentDocument\.close\(\)\),e\.contentDocument\.body\)',
    't.exports=/[?&]own=1(&|$)/.test(location.search)?' + orig + ':()=>{if(!e){const h=document.createElement("div");h.style.cssText="position:absolute;top:-10000px;left:-10000px;width:0;height:0;opacity:0;pointer-events:none";document.body.appendChild(h);e=document.createElement("div");e.style.cssText="all:initial";h.attachShadow({mode:"open"}).appendChild(e)}return e}')
open(os.path.join(D, 'w', 'scaf.js'), 'w', encoding='utf-8', newline='').write(s); s = page
# w/ に置くので、隣の部品は1つ上から読む
s = re.sub(r'(<script src="|<link rel="icon" href=")(?=[\w-]+\.(?:js|svg))', r'\1../', s).replace('"../scaf.js', '"scaf.js')
i = re.search(r'<head[^>]*>', s).end()
s = s[:i] + '\n<meta name="robots" content="noindex">\n<style>' + rd(os.path.join(H, 'early.css')) + '</style>\n<script>' + rd(os.path.join(H, 'embed.js')) + '</script>' + s[i:]
j = s.rindex('</body>'); s = s[:j] + '<style id="bfe-css">' + rd(os.path.join(H, 'embed.css')) + '</style>\n' + s[j:]
open(os.path.join(D, 'w', 'embed.html'), 'w', encoding='utf-8', newline='').write(s)
import gzip; print('embed.html', len(s), 'gz', len(gzip.compress(s.encode())))
# サーバーも、SB3を詰める部品は同じ物を使う
open(os.path.join(H, '..', '..', 'homeserver', 'chat-host', 'sb3pack.mjs'), 'w', encoding='utf-8', newline='').write('// docs/boostfrog/sb3pack.js から make.py が作った物。直す時は、元の方を直す\nimport * as zlib from "node:zlib";\nglobalThis.__twZlib = zlib;\n' + rd(os.path.join(D, 'sb3pack.js')) + 'export default globalThis.__twSb3Pack;\n')
