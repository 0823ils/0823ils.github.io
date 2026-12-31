# AIが短く書けるようにした、Blenderの命令集。長さはm、角度は度、上がZ、at は「底の中心」。
import bpy, bmesh, contextlib, io, json, math, os, sys, time, traceback, builtins, random as _rnd
import numpy as np
from mathutils import Matrix, Vector, Euler



class _RNG:
    # numpy.random はこの版のBlenderでは止まってしまうので、同じ使い方の代わりを置く
    def __init__(s, seed=0): s.seed(seed)
    def seed(s, seed=0): s.k = np.uint64((int(seed or 0) * 7919 + 1) % (1 << 40)) << np.uint64(20)
    def _u(s, size):
        n = 1 if size is None else int(np.prod(size))
        with np.errstate(over='ignore'):
            z = (s.k + np.arange(1, n + 1, dtype=np.uint64)) * np.uint64(0x9E3779B97F4A7C15); s.k = s.k + np.uint64(n)
            z = (z ^ (z >> np.uint64(30))) * np.uint64(0xBF58476D1CE4E5B9); z = (z ^ (z >> np.uint64(27))) * np.uint64(0x94D049BB133111EB); z ^= z >> np.uint64(31)
        r = (z >> np.uint64(11)).astype(np.float64) / (1 << 53); return float(r[0]) if size is None else r.reshape(size)
    def random(s, size=None): return s._u(size)
    def uniform(s, low=0., high=1., size=None): return low + (high - low) * s._u(size)
    def standard_normal(s, size=None): return np.sqrt(-2 * np.log(1 - s._u(size))) * np.cos(2 * np.pi * s._u(size))
    def normal(s, loc=0., scale=1., size=None): return loc + scale * s.standard_normal(size)
    def integers(s, low, high=None, size=None):
        if high is None: low, high = 0, low
        r = np.floor(low + (high - low) * s._u(size)); return int(r) if size is None else r.astype(np.int64)
    def permutation(s, a): a = np.arange(a) if isinstance(a, int) else np.array(a); return a[np.argsort(s._u(len(a)))]
    def shuffle(s, a): a[:] = [a[i] for i in np.argsort(s._u(len(a)))]
    def choice(s, a, size=None, replace=True, p=None):
        a = np.arange(a) if isinstance(a, int) else np.array(a)
        if not replace: return s.permutation(a)[:size]
        return a[np.floor(s._u(size) * len(a)).astype(int) if p is None else np.searchsorted(np.cumsum(p), s._u(size))]


import types as _types
_fake, _g = _types.ModuleType('numpy.random'), _RNG(1)
for _k in dir(_RNG):
    if not _k.startswith('_'): setattr(_fake, _k, getattr(_g, _k))
_fake.default_rng = _RNG; _fake.rand = lambda *a: _g.random(a or None); _fake.randn = lambda *a: _g.standard_normal(a or None); _fake.randint = _g.integers
sys.modules['numpy.random'] = _fake; np.random = _fake
_M = {}
WARN = []


def _hex(c):
    if isinstance(c, str):
        c = c.lstrip('#')
        if len(c) == 3: c = ''.join(x * 2 for x in c)
        return np.array([int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)
    c = np.array(c, np.float32)[:3]
    return c / 255 if c.max() > 1 else c


def _lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


# ---- 質感（つなぎ目のない画像を計算で作る） ----
def noise(n, beta=2., seed=0, sx=1., sy=1.):
    r = np.random.default_rng(seed)
    f = np.fft.rfft2(r.standard_normal((n, n)))
    y = np.fft.fftfreq(n)[:, None] * n * sy; x = np.fft.rfftfreq(n)[None] * n * sx
    k = np.sqrt(x * x + y * y); k[0, 0] = 1
    f = f / k ** (beta / 2); f[0, 0] = 0
    a = np.fft.irfft2(f, (n, n)); a = (a - a.mean()) / (a.std() + 1e-9)
    return np.clip(a * .2 + .5, 0, 1).astype(np.float32)


def _grid(n, nx, ny, gap, shift=0.):
    v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n
    row = np.floor(v * ny); uu = u * nx + (row % 2) * shift
    col = np.floor(uu) % nx; fu, fv = uu % 1, (v * ny) % 1
    d = np.minimum(np.minimum(fu, 1 - fu) / nx, np.minimum(fv, 1 - fv) / ny)
    edge = np.clip((d - gap / 2) / (gap * .5 + 1e-6), 0, 1)
    cid = (row * nx + col).astype(int)
    return edge, cid


def _cell(cid, seed):
    r = np.random.default_rng(seed).random(int(cid.max()) + 1).astype(np.float32)
    return r[cid]


# 種類: (大きさm, 粗さ, 金属, 標準の色)
KINDS = {'plain': (1, .55, 0, '#cccccc'), 'brick': (1.0, .85, 0, '#9a5138'), 'concrete': (3, .85, 0, '#9b9a95'), 'plaster': (3, .9, 0, '#d9d0bd'),
         'stone': (1.6, .85, 0, '#8d877c'), 'wood': (1.2, .55, 0, '#8a5a34'), 'planks': (1.2, .65, 0, '#86603f'), 'tile': (.8, .25, 0, '#dfe3e2'),
         'asphalt': (2, .95, 0, '#3b3c3f'), 'metal': (1, .35, 1, '#b8bcc0'), 'painted': (1.5, .4, 0, '#2f6f5a'), 'rust': (1.5, .8, .3, '#7d4526'),
         'corrugated': (1, .5, .6, '#8b979c'), 'fabric': (.4, .95, 0, '#5a6a86'), 'leather': (.5, .5, 0, '#4a2d1e'), 'roof': (1.2, .75, 0, '#59483f'),
         'grass': (2, .95, 0, '#55742f'), 'dirt': (2, .95, 0, '#6e563c'), 'bark': (1, .95, 0, '#5d4a38'), 'rubber': (.5, .85, 0, '#1c1c1e'),
         'marble': (2.4, .12, 0, '#e9e6e0'), 'terrazzo': (1.2, .22, 0, '#d8d3c8'), 'parquet': (1.6, .35, 0, '#a9784c'), 'travertine': (2.4, .6, 0, '#cbbca3'), 'louver': (1, .5, 0, '#8a5a34')}


def _tex(kind, base, wear, seed, n, fine_=0.):
    c = np.ones((n, n, 3), np.float32) * base
    big, mid, fine = noise(n, 2.6, seed), noise(n, 1.6, seed + 1), noise(n, .4, seed + 2)
    size, rough, metal, _ = KINDS[kind]
    R = np.full((n, n), rough, np.float32); H = mid * .15; Mt = np.full((n, n), float(metal), np.float32); depth = 1.
    def shade(a): return c * a[..., None]
    if kind == 'brick':
        e, id = _grid(n, 4, 12, .012, .5); t = _cell(id, seed)
        c = shade(.72 + t * .5 + (fine - .5) * .35); m = _hex('#a59c8e') * (.8 + fine[..., None] * .35)
        c = m * (1 - e[..., None]) + c * e[..., None]; H = e * (.7 + t * .15) + fine * .25; depth = 3
    elif kind == 'stone':
        e, id = _grid(n, 3, 5, .016, .5); t = _cell(id, seed)
        c = shade((.75 + t * .4 + (mid - .5) * .6) * (.45 + e * .55)); H = e * (.6 + mid * .7) + fine * .15; depth = 3.5
    elif kind == 'tile':
        e, id = _grid(n, 4, 4, .01); t = _cell(id, seed)
        c = shade((.92 + t * .1) * (.6 + e * .4)); H = e * .8; R = rough + (1 - e) * .6; depth = 2
    elif kind in ('wood', 'planks', 'louver'):
        g = noise(n, 1.7, seed + 3, sx=1, sy=14); f = noise(n, .7, seed + 4, sx=1, sy=30)
        a = .55 + g * .7 + (f - .5) * .45; H = g * .3 + f * .25
        if kind == 'planks':
            v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n; k = np.floor(u * 8).astype(int); fu = (u * 8) % 1
            g2 = np.stack([np.roll(a[:, i], int(_rnd.Random(seed + int(k[0, i])).random() * n)) for i in range(n)], 1)
            e = np.clip(np.minimum(fu, 1 - fu) / .04, 0, 1); a = g2 * (.8 + _cell(k, seed) * .4) * (.25 + e * .75); H = H * .5 + e * .8; depth = 2.5
        c = shade(a); R = rough + (f - .5) * .3
    elif kind == 'asphalt': c = shade(.7 + fine * .6 + (big - .5) * .3); H = fine; depth = 2.2
    elif kind == 'concrete': c = shade(.82 + (big - .5) * .45 + (mid - .5) * .25 + (fine - .5) * .16); H = mid * .3 + fine * .25; pits = (noise(n, .9, seed + 5) > .86); H = H - pits * .35; c = c * (1 - pits[..., None] * .25)
    elif kind == 'plaster': c = shade(.92 + (big - .5) * .25 + (fine - .5) * .06); H = mid * .4 + fine * .2; depth = 1.2
    elif kind == 'metal': s = noise(n, .8, seed + 6, sx=20, sy=1); c = shade(.9 + (s - .5) * .25); R = rough + (s - .5) * .35 + (big - .5) * .2; H = s * .12
    elif kind == 'painted': c = shade(.94 + (big - .5) * .14); R = rough + (mid - .5) * .2; H = mid * .1
    elif kind == 'rust':
        k = np.clip((big + mid * .5 - .55) * 4, 0, 1)[..., None]; c = base * (.6 + fine[..., None] * .7) * (1 - k) + _hex('#3a2a22') * (.7 + mid[..., None] * .5) * k; H = mid * .6 + fine * .3; Mt = Mt * (1 - k[..., 0]); depth = 2
    elif kind == 'corrugated':
        u = np.arange(n, dtype=np.float32)[None].repeat(n, 0) / n; w = np.sin(u * 2 * np.pi * 10) * .5 + .5; H = w * 2.6; c = shade(.75 + w * .2 + (big - .5) * .25); depth = 3; R = rough + (big - .5) * .3
    elif kind == 'fabric':
        v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n; w = np.sin(u * 2 * np.pi * 48) * np.sin(v * 2 * np.pi * 48); c = shade(.88 + w * .14 + (mid - .5) * .2); H = w * .4 + fine * .2; depth = 1.5
    elif kind == 'leather': k = np.abs(noise(n, 1., seed + 7) - .5) * 2; c = shade(.75 + k * .6 + (big - .5) * .2); H = np.clip(k * 2, 0, 1) * .6; depth = 1.5
    elif kind == 'roof':
        e, id = _grid(n, 6, 6, .008, .5); v = (np.mgrid[0:n, 0:n][0] / n * 6) % 1; t = _cell(id, seed); c = shade((.75 + t * .45 + (fine - .5) * .3) * (.5 + e * .5)); H = e * .4 + (1 - v) * .9; depth = 3
    elif kind == 'grass': f = noise(n, .5, seed + 8, sx=3, sy=1); c = shade(.5 + f * .8 + (big - .5) * .5); c[..., 0] *= .8 + mid * .5; H = f; depth = 3
    elif kind == 'dirt': c = shade(.6 + mid * .6 + (fine - .5) * .4); H = mid * .7 + fine * .4; depth = 2.5
    elif kind == 'bark': k = np.abs(noise(n, 1.3, seed + 9, sx=1, sy=5) - .5) * 2; c = shade(.4 + k * 1.1 + (fine - .5) * .3); H = np.clip(k * 1.6, 0, 1) * 1.5; depth = 4
    elif kind == 'marble':
        w = np.abs(noise(n, 2.3, seed + 11) + (mid - .5) * .35 - .5); v1 = np.clip(1 - w * 26, 0, 1); w2 = np.abs(noise(n, 1.9, seed + 12) - .5); v2 = np.clip(1 - w2 * 40, 0, 1) * .4; k = np.clip(v1 * noise(n, 2, seed + 13) * 1.5 + v2, 0, 1)[..., None]; c = shade(.97 + (big - .5) * .1) * (1 - k * .55) + base * np.array([.55, .53, .5]) * k * .55; e, _i = _grid(n, 2, 2, .003); c = c * (.75 + e[..., None] * .25); H = e * .3; depth = .8
    elif kind == 'terrazzo':
        c = shade(.97 + (fine - .5) * .06)
        for i, (cc, th) in enumerate((('#6f675c', .80), ('#b58a63', .83), ('#f4f1ea', .77), ('#8a8f8c', .84))): k = np.clip((noise(n, 1.0, seed + 20 + i) - th) * 60, 0, 1)[..., None]; c = c * (1 - k) + _hex(cc) * k
        H = mid * .02
    elif kind == 'parquet':
        g = noise(n, 1.5, seed + 3, sx=1, sy=16); e, id = _grid(n, 8, 2, .0022, 0); v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n; col_ = np.floor(u * 8); vv = v * 2 + (col_ * .37) % 1; row = np.floor(vv); f = vv % 1; e2 = np.clip(np.minimum(f, 1 - f) / .006, 0, 1); fu = (u * 8) % 1; e1 = np.clip(np.minimum(fu, 1 - fu) / .018, 0, 1); t = _cell((col_ * 3 + row % 2).astype(int), seed); a = .72 + g * .42 + (t - .5) * .34; c = shade(a * (.45 + .55 * e1 * e2)); R = rough + (g - .5) * .2; H = e1 * e2 * .4 + g * .08; depth = 1.2
    elif kind == 'travertine':
        g = noise(n, 1.8, seed + 4, sx=12, sy=1); f = noise(n, .9, seed + 5, sx=8, sy=1); pit = np.clip((f - .74) * 9, 0, 1); e, id = _grid(n, 2, 4, .003, .5); t = _cell(id, seed); c = shade((.84 + (g - .5) * .42 + (t - .5) * .1) * (.6 + e * .4)) * (1 - pit[..., None] * .4); H = e * .5 - pit * .5 + g * .1; depth = 1.6
    elif kind == 'rubber': H = fine * .15; c = shade(.9 + fine * .2)
    if wear > 0:   # 汚れ
        d = np.clip((big * .7 + mid * .5 - (1.05 - wear * .6)) * 3, 0, 1) * min(1, .4 + wear * .5)
        c = c * (1 - d[..., None]) + c * _hex('#3a3026') * 1.3 * d[..., None]; R = R + d * .25; Mt = Mt * (1 - d * .7)
    if fine_: H = H + (noise(n, .3, seed + 31) - .5) * 1.6 * fine_ / max(depth, 1.); R = R + (noise(n, .8, seed + 32) - .5) * .25 * fine_
    k = depth * n / 512
    N = np.dstack([(np.roll(H, 1, 1) - np.roll(H, -1, 1)) * k, (np.roll(H, 1, 0) - np.roll(H, -1, 0)) * k, np.ones((n, n), np.float32)])
    N /= np.linalg.norm(N, axis=2, keepdims=True)
    return np.clip(c, 0, 1), N * .5 + .5, np.dstack([np.ones((n, n)), np.clip(R, .04, 1), np.clip(Mt, 0, 1)])


def _asfile(im, fmt, color=True):   # 一度ファイルにしておくと、そのまま小さくGLBに入る
    global _FN
    _FN += 1; p = f'/tmp/t{_FN}.' + ('jpg' if fmt == 'JPEG' else 'png'); nm = im.name; im.filepath_raw = p; im.file_format = fmt; im.save(quality=90) if fmt == 'JPEG' else _png(im, p); bpy.data.images.remove(im)
    r = bpy.data.images.load(p); r.name = nm
    if not color: r.colorspace_settings.name = 'Non-Color'
    r.pack(); os.unlink(p); return r


_FN = 0


def _png(im, p):   # この版のBlenderはPNGを書けないので、自分で書く
    import struct, zlib
    w, h = im.size; a = np.zeros(w * h * 4, np.float32); im.pixels.foreach_get(a); a = (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8).reshape(h, w, 4)[::-1]; raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, -1)], 1).tobytes()
    c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d)); open(p, 'wb').write(b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + c(b'IDAT', zlib.compress(raw, 6)) + c(b'IEND', b''))


def _img(name, a, color):
    n = a.shape[0]; im = bpy.data.images.new(name, n, n, alpha=False)
    if not color: im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.dstack([a, np.ones((n, n))]).astype(np.float32).ravel()); im.update(); return _asfile(im, 'JPEG', color)


def mat(kind='plain', color=None, rough=None, metal=None, wear=0., size=None, glow=0., alpha=1., seed=0, res=512, coat=0., coat_rough=.03, brushed=0., brush_turn=0., fine=0.):
    """質感を作る。kind は KINDS か 'glass' 'water'。wear 0〜1 は汚れ。glow は光る強さ。coat=透明な膜0〜1 brushed=みがき筋で光が伸びる0〜1 fine=細かなざらつき0〜1"""
    key = json.dumps([kind, str(color), rough, metal, wear, size, glow, alpha, seed, res, coat, coat_rough, brushed, brush_turn, fine])
    if key in _M: return _M[key]
    if kind == 'toon': return _toon(color or '#cccccc')
    m = bpy.data.materials.new(f'{kind}_{len(_M)}')
    nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    def inp(k, v): p.inputs[k].default_value = v
    m['size'] = 1.; m['grain'] = 0
    if kind in ('glass', 'water'):
        c = _lin(_hex(color or ('#9fc0c8' if kind == 'glass' else '#24525c'))); inp('Base Color', (*c, 1)); inp('Roughness', .05 if rough is None else rough); inp('Metallic', 0.)
        inp('Alpha', (.35 if kind == 'glass' else .8) if alpha == 1 else alpha)
    elif kind not in KINDS: raise ValueError(f'質感「{kind}」はありません。使えるのは: ' + ' '.join(KINDS) + ' glass water')
    else:
        d = KINDS[kind]; base = _hex(color or d[3]); m['size'] = float(size or d[0]); m['grain'] = int(kind in ('wood', 'planks', 'bark', 'parquet', 'louver'))
        if kind == 'plain' and not wear and not fine or glow:
            inp('Base Color', (*_lin(base), 1)); inp('Roughness', d[1] if rough is None else rough); inp('Metallic', float(d[2] if metal is None else metal))
        else:
            c, N, O = _tex(kind, base, wear, seed, res, fine)
            if rough is not None: O[..., 1] = np.clip(O[..., 1] - d[1] + rough, .04, 1)
            if metal is not None: O[..., 2] = metal
            def node(a, nm, col, x, y):
                t = nt.nodes.new('ShaderNodeTexImage'); t.image = _img(f'{m.name}_{nm}', a, col); t.location = (x, y); return t
            nt.links.new(node(c, 'c', True, -600, 300).outputs[0], p.inputs['Base Color'])
            s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(node(O, 'o', False, -800, 0).outputs[0], s.inputs[0])
            nt.links.new(s.outputs[1], p.inputs['Roughness']); nt.links.new(s.outputs[2], p.inputs['Metallic'])
            q = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(node(N, 'n', False, -800, -300).outputs[0], q.inputs['Color']); nt.links.new(q.outputs[0], p.inputs['Normal'])
        if glow: inp('Emission Color', (*_lin(base), 1)); inp('Emission Strength', float(glow))
        if alpha < 1: inp('Alpha', alpha)
    if p.inputs['Alpha'].default_value < 1:
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    if coat: m['coat'], m['coat_rough'] = float(coat), float(coat_rough)
    if brushed: m['brush'], m['brush_turn'] = float(brushed), float(brush_turn)
    _M[key] = m; return m


def _mat(m): return m if isinstance(m, bpy.types.Material) else mat(m) if isinstance(m, str) and not m.startswith('#') else mat('plain', m) if m is not None else mat()


# ---- 形 ----
def _put(name, bm, at, rot, m, uv='box', smooth=38):
    me = bpy.data.meshes.new(name); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return _obj(name, me, at, rot, m, uv, smooth)


def _obj(name, me, at, rot, m, uv, smooth):
    o = bpy.data.objects.get(name)
    if o: bpy.data.objects.remove(o)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.location = at; o.rotation_euler = [math.radians(a) for a in rot]
    me.materials.append(_mat(m)); me['uv'] = uv; me['smooth'] = float(smooth); return o


def box(name, size, at=(0, 0, 0), mat=None, rot=(0, 0, 0), bevel=.01):
    """箱。size=(幅x, 奥行y, 高さz)"""
    x, y, z = size; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((0, 0, z / 2)) @ Matrix.Diagonal((x, y, z, 1)))
    b = min(bevel, min(size) * .3)
    if b > .0005: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=2 if b > .03 else 1, profile=.5, affect='EDGES')
    return _put(name, bm, at, rot, mat, smooth=50)


def cyl(name, r, h, at=(0, 0, 0), mat=None, r2=None, rot=(0, 0, 0), sides=28, bevel=.01):
    """円柱。r2 を変えると円すい。横倒しは rot=(90,0,0)"""
    r2 = r if r2 is None else r2; b = min(bevel, h * .3, max(r, r2) * .3); s = (r2 - r) / h
    return lathe(name, [(0, 0), (r - b, 0), (r + s * b, b), (r2 - s * b, h - b), (max(r2 - b, 0), h), (0, h)] if b > .0005 else [(0, 0), (r, 0), (r2, h), (0, h)], at, mat, rot, sides, smooth=50)


def lathe(name, profile, at=(0, 0, 0), mat=None, rot=(0, 0, 0), sides=32, smooth=38):
    """(半径, 高さ) の並びをぐるっと回した形。つぼ、柱、タイヤ、電球など"""
    bm = bmesh.new(); rings = []
    for r, z in profile:
        rings.append([bm.verts.new((0, 0, z))] if r < 1e-6 else [bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in (2 * math.pi * i / sides for i in range(sides))])
    for A, B in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides; f = [A[0], B[j], B[i]] if len(A) == 1 else [A[i], A[j], B[0]] if len(B) == 1 else [A[i], A[j], B[j], B[i]]
            if len(A) + len(B) > 2: bm.faces.new(f)
    return _put(name, bm, at, rot, mat, 'cyl', smooth)


def ball(name, r, at=(0, 0, 0), mat=None, rot=(0, 0, 0), detail=3):
    """球。r=(x,y,z) でだ円。at は底の中心"""
    x, y, z = r if isinstance(r, (tuple, list)) else (r, r, r); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1, matrix=Matrix.Translation((0, 0, z)) @ Matrix.Diagonal((x, y, z, 1)))
    return _put(name, bm, at, rot, mat, 'box', 180)


def prism(name, outline, h, at=(0, 0, 0), mat=None, rot=(0, 0, 0), bevel=0.):
    """上から見た輪郭 [(x,y),...] を高さ h に伸ばす。三角屋根などは rot=(90,0,0) で立てる"""
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in outline]); g = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, h), verts=[v for v in g['geom'] if isinstance(v, bmesh.types.BMVert)])
    if bevel: bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect='EDGES')
    return _put(name, bm, at, rot, mat)


def tube(name, points, r, mat=None, sides=10, curve=False, close=False):
    """点をつないだ管。電線、手すり、パイプ、枝。curve=True でなめらか。r は数か、点ごとの並び"""
    P = [Vector(p) for p in points]; rs = list(r) if isinstance(r, (tuple, list)) else [r] * len(P)
    if curve and len(P) > 2:
        Q, q = [], []
        for i in range(len(P) - 1):
            a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
            for k in range(6):
                t = k / 6; Q.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)); q.append(rs[i] + (rs[i + 1] - rs[i]) * t)
        P, rs = Q + [P[-1]], q + [rs[-1]]
    bm = bmesh.new(); rings = []; up = None; n = len(P)
    for i, p in enumerate(P):
        d = ((P[(i + 1) % n] - P[i - 1]) if close else (P[min(i + 1, n - 1)] - P[max(i - 1, 0)])).normalized()
        if up is None: up = d.orthogonal().normalized()
        up = (up - d * up.dot(d)).normalized(); s = d.cross(up)
        rings.append([bm.verts.new(p + (up * math.cos(a) + s * math.sin(a)) * rs[i]) for a in (2 * math.pi * k / sides for k in range(sides))])
    for A, B in (list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if close else [])):
        for k in range(sides): j = (k + 1) % sides; bm.faces.new([A[k], A[j], B[j], B[k]])
    if not close: bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return _put(name, bm, (0, 0, 0), (0, 0, 0), mat, 'box', 50)


def mesh(name, verts, faces, at=(0, 0, 0), mat=None, rot=(0, 0, 0), smooth=38):
    """頂点と面を直接書く"""
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update(); return _obj(name, me, at, rot, mat, 'box', smooth)


FONTS = {'gothic': 'ゴシック', 'heavy': '極太', 'hand': '手書き', 'mincho': '明朝'}


def text(name, words, size=.3, at=(0, 0, 0), mat=None, rot=(90, 0, 0), depth=.02, font=None, vertical=False, bevel=0.):
    """立体の文字。日本語もよい。font=gothic heavy hand mincho。at は下の中央、手前(-y)向き。vertical で縦書き"""
    words = str(words)
    if font is None and not words.isascii(): font = 'gothic'
    if font and font not in FONTS: raise ValueError('font は ' + ' '.join(FONTS))
    c = bpy.data.curves.new(name, 'FONT'); c.body = '\n'.join(words) if vertical else words; c.size = size; c.extrude = max(0, depth / 2 - bevel); c.bevel_depth = bevel; c.align_x = 'CENTER'; c.space_line = .95 if vertical else 1.
    if font: p = _need(f'/assets/{font}.ttf', font); c.font = next((f for f in bpy.data.fonts if f.filepath == p), None) or bpy.data.fonts.load(p)
    o = bpy.data.objects.new(name, c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); me.materials.clear()
    if vertical and len(me.vertices): z = min(v.co.y for v in me.vertices); me.transform(Matrix.Translation((0, -z, 0)))
    return _obj(name, me, at, rot, mat, 'box', 30)


# ---- 直す・並べる ----
def get(o): return bpy.data.objects[o] if isinstance(o, str) else o


def _mod(o, type, **k):
    o = get(o); m = o.modifiers.new(type, type)
    for a, v in k.items(): setattr(m, a, v)
    return _bake(o)


def _bake(o):
    dg = bpy.context.evaluated_depsgraph_get(); dg.update(); old = o.data; me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    for k in ('uv', 'smooth'): me[k] = old.get(k, 'box' if k == 'uv' else 38.)
    for u in [x for x in bpy.data.objects if x.data == old]: u.modifiers.clear(); u.data = me
    return o


def cut(o, *cutters):
    """o から cutters の形をくり抜く（cutters は消える）。窓や穴"""
    for c in cutters:
        c = get(c); _mod(o, 'BOOLEAN', object=c, operation='DIFFERENCE', solver='EXACT'); bpy.data.objects.remove(c)
    return get(o)


def _sub(o, smooth, sharp=None):
    """Catmull-Clark の細分割。sharp 度より急な角は、角のまま残す"""
    me = o.data; n = len(me.vertices); V = np.zeros(n * 3, np.float32); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3).astype(float); m = len(me.polygons); st, ct, mi = (np.zeros(m, np.int32) for _ in range(3)); me.polygons.foreach_get('loop_start', st); me.polygons.foreach_get('loop_total', ct); me.polygons.foreach_get('material_index', mi)
    lv = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv); order = np.concatenate([np.arange(a, a + k) for a, k in zip(st, ct)]); lv = lv[order]; fi = np.repeat(np.arange(m), ct); s0 = np.concatenate([[0], np.cumsum(ct)[:-1]]); pos = np.arange(len(lv)) - s0[fi]; nx = lv[s0[fi] + (pos + 1) % ct[fi]]; E = np.sort(np.stack([lv, nx], 1), 1); e, ei = np.unique(E, axis=0, return_inverse=True); ei = ei.ravel(); ne = len(e); FP = np.zeros((m, 3)); np.add.at(FP, fi, V[lv]); FP /= ct[:, None]; mid = (V[e[:, 0]] + V[e[:, 1]]) / 2; cnt = np.bincount(ei, minlength=ne)
    EP, V1 = mid, V
    if smooth:
        hard = cnt != 2
        if sharp is not None:
            N = np.zeros(m * 3, np.float32); me.polygons.foreach_get('normal', N); N = N.reshape(-1, 3); a = np.full(ne, -1); b = np.full(ne, -1); a[ei[::-1]] = fi[::-1]; b[ei] = fi; hard = hard | ((N[a] * N[b]).sum(1) < math.cos(math.radians(sharp)))
        sf = np.zeros((ne, 3)); np.add.at(sf, ei, FP[fi]); EP = np.where(hard[:, None], mid, (V[e[:, 0]] + V[e[:, 1]] + sf) / 4); val = np.bincount(e.ravel(), minlength=n); Fs = np.zeros((n, 3)); np.add.at(Fs, lv, FP[fi]); fc = np.bincount(lv, minlength=n); Ms = np.zeros((n, 3)); [np.add.at(Ms, e[:, k], mid) for k in (0, 1)]; hc = np.zeros(n, int); H = np.zeros((n, 3))
        for k in (0, 1): np.add.at(hc, e[hard][:, k], 1); np.add.at(H, e[hard][:, k], mid[hard])
        k = np.maximum(val, 1)[:, None]; sm = (Fs / np.maximum(fc, 1)[:, None] + 2 * Ms / k + (k - 3) * V) / k; V1 = np.where((hc >= 3)[:, None] | (val < 3)[:, None] & (hc != 2)[:, None], V, np.where((hc == 2)[:, None], (V * 6 + H * 1) / 8, sm))
    pv = ei[s0[fi] + (pos - 1) % ct[fi]]; Q = np.stack([lv, n + m * 0 + ei, n + ne + fi, n + pv], 1); me2 = bpy.data.meshes.new(me.name); me2.from_pydata(np.concatenate([V1, EP, FP]).tolist(), [], Q.tolist()); me2.polygons.foreach_set('material_index', mi[fi].astype(np.int32))
    for x in me.materials: me2.materials.append(x)
    me2['uv'] = me.get('uv', 'box'); me2['smooth'] = me.get('smooth', 38.); me2.update()
    for u in [x for x in bpy.data.objects if x.data == me]: u.data = me2
    return o


def round_(o, n=2, sharp=None):
    """面を細かく割って、なめらかに丸くする。sharp=度 を書くと、それより急な角は残る(機械、よろい、家具)"""
    o = get(o)
    for _ in range(n): _sub(o, True, sharp)
    o.data['smooth'] = 180. if sharp is None else min(sharp, 60.); o.data['uv'] = 'box'; return o


def rough(o, amount=.05, size=.5, detail=2, seed=0):
    """表面をでこぼこにする。岩、地面、古い壁"""
    from mathutils import noise as N
    o = get(o)
    for _ in range(detail): _sub(o, False)
    me = o.data; s = Vector((seed * 7.3, seed * 3.1, 0))
    ns = [v.normal.copy() for v in me.vertices]
    for v, nn in zip(me.vertices, ns): v.co += nn * N.fractal(v.co / size + s, .6, 2., 4) * amount
    me['smooth'] = 60.; me.update(); return o


def bend(o, angle, axis='Z'): return _mod(o, 'SIMPLE_DEFORM', deform_method='BEND', angle=math.radians(angle), deform_axis=axis)


def mirror(o, axis='x', name=None):
    """反対側に、左右反対のコピーを置く"""
    o = get(o); i = 'xyz'.index(axis); S = Matrix.Diagonal([-1 if k == i else 1 for k in range(3)] + [1]); me = o.data.copy(); me.transform(S); me.flip_normals()
    c = bpy.data.objects.new(name or o.name + '_反対', me); bpy.context.scene.collection.objects.link(c); c.matrix_world = S @ o.matrix_basis @ S; return c


def copies(o, places, rots=None):
    """同じ物を places の位置に並べる（元の物は最初の位置へ動く）。何百個でも軽い"""
    o = get(o); out = [o]
    for i, p in enumerate(places):
        c = o if i == 0 else o.copy()
        if i: bpy.context.scene.collection.objects.link(c); out.append(c)
        c.location = p
        if rots: c.rotation_euler = [math.radians(a) for a in rots[i]]
    return out


def group(name, objs, places, rots=None):
    """いくつかの物を1つにまとめて、places に並べる。窓一式、椅子一式など"""
    o = join(name, objs); return copies(o, places, rots)


def join(name, objs):
    objs = [get(o) for o in objs]; bm = bmesh.new(); mats = []; bpy.context.view_layer.update()
    uv = 'keep'
    anyc = any('Col' in o.data.color_attributes for o in objs)
    for o in objs:
        _uv(o.data); me = o.data.copy()
        if anyc and 'Col' not in me.color_attributes: me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.ones(len(me.vertices) * 4, np.float32))
        _flat(me); me.transform(o.matrix_basis); off = [mats.index(m) if m in mats else (mats.append(m), len(mats) - 1)[1] for m in o.data.materials] or [0]
        idx = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', idx); me.polygons.foreach_set('material_index', np.array(off)[np.minimum(idx, len(off) - 1)].astype(np.int32)); bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if anyc: me.color_attributes.active_color = me.color_attributes['Col']; me.color_attributes.render_color_index = me.color_attributes.active_color_index
    for o in objs: bpy.data.objects.remove(o)
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me['uv'] = uv; me['smooth'] = -1.; return o


def move(o, by): o = get(o); o.location += Vector(by); return o


def grid(nx, ny, dx, dy, z=0, plane='xy', at=(0, 0, 0)):
    """中心をそろえた格子の位置。plane='xz' なら壁の窓"""
    r = []
    for j in range(ny):
        for i in range(nx):
            a = (i - (nx - 1) / 2) * dx; b = (j - (ny - 1) / 2) * dy if plane == 'xy' else j * dy
            r.append((at[0] + a, at[1] + b, at[2] + z) if plane == 'xy' else (at[0] + a, at[1], at[2] + z + b) if plane == 'xz' else (at[0], at[1] + a, at[2] + z + b))
    return r


# ---- 仕上げ ----
def _flat(me):
    a = me.get('smooth', 38.)
    if a < 0: return
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.set_sharp_from_angle(angle=math.radians(a)); me.update()


def _uv(me):
    how = me.get('uv')
    if how in (None, 'keep') or not len(me.polygons): return
    L = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap'); nl, nv, np_ = len(me.loops), len(me.vertices), len(me.polygons)
    co = np.zeros(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); li = np.zeros(nl, np.int32); me.loops.foreach_get('vertex_index', li)
    st, ct, mi = (np.zeros(np_, np.int32) for _ in range(3)); me.polygons.foreach_get('loop_start', st); me.polygons.foreach_get('loop_total', ct); me.polygons.foreach_get('material_index', mi)
    nrm = np.zeros(np_ * 3, np.float32); me.polygons.foreach_get('normal', nrm); nrm = np.abs(nrm.reshape(-1, 3)); pl = np.repeat(np.arange(np_), ct); order = np.concatenate([np.arange(s, s + c) for s, c in zip(st, ct)])
    lp = np.zeros(nl, np.int32); lp[order] = pl; p = co[li]; ax = nrm.argmax(1)[lp]; dims = co.max(0) - co.min(0)
    sz = np.array([m.get('size', 1.) if m else 1. for m in me.materials] or [1.]); gr = np.array([m.get('grain', 0) if m else 0 for m in me.materials] or [0]); s = sz[np.minimum(mi, len(sz) - 1)][lp]; g = gr[np.minimum(mi, len(gr) - 1)][lp]
    A = np.where(ax == 0, 1, 0); B = np.where(ax == 2, 1, 2); u = p[np.arange(nl), A]; v = p[np.arange(nl), B]
    sw = (g > 0) & (dims[A] > dims[B] * 1.01); u, v = np.where(sw, v, u), np.where(sw, u, v)
    if how == 'cyl':
        r = np.hypot(p[:, 0], p[:, 1]); an = np.arctan2(p[:, 1], p[:, 0]); lo = np.full(np_, 9.); np.minimum.at(lo, lp, np.where(r > 1e-5, an, 9.)); hi = np.full(np_, -9.); np.maximum.at(hi, lp, np.where(r > 1e-5, an, -9.))
        an = np.where((hi - lo)[lp] > math.pi, np.where(an < 0, an + 2 * math.pi, an), an); side = ax != 2; rm = max(float(r.max()), 1e-4); u = np.where(side, an * rm, p[:, 0]); v = np.where(side, p[:, 2], p[:, 1])
    L.data.foreach_set('uv', (np.stack([u, v], 1) / s[:, None]).astype(np.float32).ravel())


def _finish():
    seen = set()
    for o in list(bpy.context.scene.objects):
        if o.type in ('CURVE', 'FONT', 'SURFACE', 'META'):
            bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); n = bpy.data.objects.new(o.name + '_', me); n.matrix_world = o.matrix_world; bpy.context.scene.collection.objects.link(n); nm = o.name; bpy.data.objects.remove(o); n.name = nm; me['uv'] = 'box'; me['smooth'] = 38.; o = n
        if o.type != 'MESH': continue
        if len(o.modifiers): _bake(o)
        if o.data.name in seen: continue
        seen.add(o.data.name); _uv(o.data); _flat(o.data)


def _report():
    bpy.context.view_layer.update(); rows, B = [], []; total = 0
    for o in bpy.context.scene.objects:
        if o.type != 'MESH': continue
        c = np.array([o.matrix_world @ Vector(v) for v in o.bound_box]); t = sum(len(p.vertices) - 2 for p in o.data.polygons); total += t; B.append((o.name, c.min(0), c.max(0)))
        g = next((r for r in rows if r['_'] == o.data.name), None)
        if g: g['n'] += 1; continue
        rows.append({'_': o.data.name, 'name': o.name, 'n': 1, 'tris': t, 'min': [round(float(x), 2) for x in c.min(0)], 'max': [round(float(x), 2) for x in c.max(0)]})
        if not t: WARN.append(f'「{o.name}」に面がない')
    for r in rows: r.pop('_')
    if B:
        lo, hi = np.array([b[1] for b in B]), np.array([b[2] for b in B]); z0 = lo[:, 2].min(); link = np.zeros(len(B), bool); link[lo[:, 2] < max(z0, 0) + .03] = True   # 地面からつながっているか
        grow = link.copy()
        while grow.any():
            i = np.flatnonzero(grow); new = np.zeros(len(B), bool)
            for k in i: new |= ((lo <= hi[k] + .02) & (hi >= lo[k] - .02)).all(1)
            grow = new & ~link; link |= new
        for k in np.flatnonzero(~link)[:6]: WARN.append(f'「{B[k][0]}」が宙に浮いている')
        size = [round(float(x), 2) for x in hi.max(0) - lo.min(0)]
    else: size = [0, 0, 0]; WARN.append('何も置かれていない')
    return {'size': size, 'tris': total, 'objects': rows}


SCENE = {}


def light(at, color='#ffd2a0', power=40, radius=.08, size=None, to=None, show=False):
    """部屋の明かり。power はワットのような目安（ペンダント20、部屋60）。何個でもよい。size=(幅,高さ)m で、面で光る大きな明かりになる(影がやわらかい。to=(x,y,z) を向く)。光る面そのものは写らない。写す時は show=True"""
    if size is not None: s = tuple(np.broadcast_to(np.asarray(size, float), 2)); SCENE.setdefault('areas', []).append([[float(x) for x in at], [float(x) for x in (to if to is not None else (at[0], at[1], 0))], _lin(_hex(color)).tolist(), float(power), float(s[0]), float(s[1]), bool(show)]); return None
    l = bpy.data.lights.new('明かり', 'POINT'); l.color = _lin(_hex(color)); l.energy = power; l.shadow_soft_size = radius; o = bpy.data.objects.new('明かり', l); bpy.context.scene.collection.objects.link(o); o.location = at; return o


def chara(*a, **k): raise ValueError('chara はなくなった。body() で体を作り、face hair wrap around で形を作る(使い方はガイド)')


def view(name, eye, target, fov=60):
    """見る場所を登録する。画面にボタンが出る。部屋の中を見せる時に"""
    SCENE.setdefault('views', []).append([str(name), [float(x) for x in eye], [float(x) for x in target], float(fov)])


def sky(kind='day'):
    """空: day evening night"""
    if kind not in ('day', 'evening', 'night', 'studio'): raise ValueError('sky は day evening night studio')
    SCENE['sky'] = kind


def clear():
    SCENE.clear()
    for k in ('objects', 'meshes', 'materials', 'images', 'curves', 'lights', 'cameras'):
        c = getattr(bpy.data, k)
        for x in list(c):
            try: c.remove(x)
            except Exception: pass
    _GR.clear(); _LK.clear(); _ED.clear(); _EB.clear(); _EB_mesh.clear(); _PH.clear(); _M.clear(); _BD.clear(); _AT.clear(); _MV.clear(); _RIG.clear(); _CV.clear(); _SCUL.clear(); _KD_.clear()


API = {k: globals()[k] for k in 'light view sky chara mat box cyl lathe ball prism tube mesh text get cut rough bend mirror copies group join move grid clear noise'.split()}
API.update(smooth=round_, bpy=bpy, bmesh=bmesh, math=math, np=np, Vector=Vector, Matrix=Matrix, pi=math.pi, sin=lambda d: math.sin(math.radians(d)), cos=lambda d: math.cos(math.radians(d)))
#HUMAN#
API.update(_LINES)
G = {}


def handle(req):
    global G
    t = time.perf_counter(); rep = {'ok': True}; buf = io.StringIO(); WARN.clear(); code = req['job'].get('code', '')
    try:
        with contextlib.redirect_stdout(buf): rep['reuse'] = _run_code(code)
        t1 = time.perf_counter(); _pre(); _finish(); _edits(); rep.update(_report()); _INC['mvsrc'] = code_mv(code); mv_ = _rig_pre(); rep.update(SCENE); rep['links'] = {k: v for k, v in _LK.items()}; rep['check'] = _check(); t2 = time.perf_counter()
        os.makedirs('/out', exist_ok=True)
        if rep['tris']:
            bpy.ops.export_scene.gltf(filepath='/out/model.glb', export_format='GLB', export_image_format='AUTO', export_jpeg_quality=88, export_apply=False, export_vertex_color='ACTIVE', export_animations=False, export_attributes=mv_, export_cameras=False, export_lights=True, export_import_convert_lighting_mode='COMPAT', export_yup=True, use_visible=False)
        if rep['tris']: _rig_post(); _matpost()
        if req['job'].get('blend'): bpy.ops.wm.save_as_mainfile(filepath='/out/model.blend', copy=True, compress=True)
        rep['ms'] = [round((b - a) * 1000) for a, b in ((t, t1), (t1, t2), (t2, time.perf_counter()))]
    except NeedFile as e: rep = {'ok': False, 'need': str(e), 'error': 'データを読み込み中'}
    except BaseException as e:
        tb = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == 'model.py']; line = tb[-1].lineno if tb else getattr(e, 'lineno', None); src = code.split('\n'); rep = {'ok': False, 'line': line, 'code': src[line - 1].strip() if line and line <= len(src) else '', 'error': f'{type(e).__name__}: {e}'}
        if not tb and not isinstance(e, SyntaxError): rep['trace'] = traceback.format_exc()[-900:]
    rep['out'] = buf.getvalue()[-2500:]; rep['warn'] = list(WARN)[:12]; os.makedirs('/out', exist_ok=True)
    with open('/out/report.json', 'w') as f: json.dump(rep, f, ensure_ascii=False)


def code_mv(code):   # 動きの文だけを取り出す。変わらなければ、体の動きの計算を使い回す
    try:
        T = ast.parse(code).body; has = lambda n: any(isinstance(m, ast.Name) and m.id in ('motion', 'gait', 'spin') for m in ast.walk(n))
        if any(isinstance(n, (ast.FunctionDef, ast.ClassDef)) and has(n) for n in T): return code   # 自作の関数の中で動かしている時は、呼び方が変わることもある
        return '\n'.join(ast.get_source_segment(code, n) or '' for n in T if has(n))
    except SyntaxError: return ''


def poll():
    if not os.path.exists('/ipc/request.json'): return False
    with open('/ipc/request.json') as f: req = json.load(f)
    os.unlink('/ipc/request.json')
    try: handle(req)
    finally: print(f"<<<BW_DONE {req['id']}>>>", flush=True)
    return True


builtins.__bw_poll__ = poll
print('<<<BW_READY>>>', flush=True)
