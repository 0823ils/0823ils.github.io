# ---- 人（MakeHuman の CC0 データを土台に、体型・顔・姿勢・髪・服を作る） ----
import zlib as _z
_H = {}


class NeedFile(Exception): pass


def _need(path, key):
    if not os.path.exists(path): raise NeedFile(key)
    return path


def _hd():
    if _H: return _H
    d = dict(np.load(io.BytesIO(_z.decompress(open(_need('/assets/human.bin', 'human'), 'rb').read())))); m = json.loads(d.pop('meta').tobytes()); _H.update(d); _H['names'] = {n: i for i, n in enumerate(m['targets'])}; _H['bones'] = m['bones']; _H['bi'] = {b[0]: i for i, b in enumerate(m['bones'])}; return _H


def _target(V, name, w):
    H = _hd(); i = H['names'].get(name)
    if i is None and name[:9] == 'universal': return
    if i is None: raise ValueError(f'顔の項目「{name}」はありません。human_faces() で一覧が見られます')
    if not w: return
    a, b = H['to'][i], H['to'][i + 1]; k = np.cumsum(H['ti'][a:b].astype(np.int64)); V[k] += np.cumsum(H['td'][:, a:b].astype(np.int64), 1).T * (.0005 * w)


def human_faces(): return sorted({n.replace('-decr', '').replace('-incr', '').replace('-up', '').replace('-down', '')[(2 if n[:2] in ('l-', 'r-') else 0):] for n in _hd()['names'] if 'universal' not in n and 'male' not in n and n[:3] != 'ex-'})


def _norm(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def _normals(V, F):
    n = np.cross(V[F[:, 2]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 1]]); o = np.zeros_like(V)
    for k in range(4): np.add.at(o, F[:, k], n)
    return _norm(o)


def _smooth(V, F, n, keep=None, f=.5):
    E = np.unique(np.sort(np.concatenate([F[:, [i, (i + 1) % 4]] for i in range(4)]), 1), axis=0); E = E[E[:, 0] != E[:, 1]]; c = np.zeros(len(V)); np.add.at(c, E.ravel(), 1); c = np.maximum(c, 1)[:, None]
    for _ in range(n):
        s = np.zeros_like(V); np.add.at(s, E[:, 0], V[E[:, 1]]); np.add.at(s, E[:, 1], V[E[:, 0]]); N = V + (s / c - V) * f; V = N if keep is None else np.where(keep[:, None], V, N)
    return V


def _rot(axis, deg):
    a = _norm(np.asarray(axis, float)); t = math.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + math.sin(t) * K + (1 - math.cos(t)) * K @ K


def _between(a, b):
    a, b = _norm(np.asarray(a, float)), _norm(np.asarray(b, float)); c = np.cross(a, b); d = float(a @ b)
    return np.eye(3) if np.linalg.norm(c) < 1e-6 else _rot(c, math.degrees(math.atan2(np.linalg.norm(c), d)))


POSES = {
    'stand': dict(arm_L=(4, 9), arm_R=(2, 9), elbow_L=14, elbow_R=16, hand=.25, leg_L=(2, 4), leg_R=(-1, 4), knee_L=3),
    'relax': dict(arm_L=(6, 10), arm_R=(-4, 12), elbow_L=22, elbow_R=14, hand=.3, leg_L=(10, 9), knee_L=14, leg_R=(-1, 3), lean=-3, turn=4, head=(4, -10, 3)),
    'tpose': dict(arm_L=(0, 90), arm_R=(0, 90), elbow_L=0, elbow_R=0, leg_L=(0, 5), leg_R=(0, 5)),
    'walk': dict(arm_L=(-24, 6), arm_R=(24, 6), elbow_L=16, elbow_R=30, hand=.35, leg_L=(26, 1), knee_L=6, leg_R=(-17, 1), knee_R=20, foot_R=22, foot_L=-6, bend=3, turn=-7),
    'run': dict(arm_L=(-48, 12), arm_R=(38, 12), elbow_L=88, elbow_R=95, hand=.75, leg_L=(58, 2), knee_L=72, leg_R=(-24, 2), knee_R=38, foot_R=35, bend=13, turn=-12, head=(-8, 0, 0)),
    'sit': dict(arm_L=(24, 7), arm_R=(24, 7), elbow_L=48, elbow_R=48, hand=.2, leg_L=(86, 8), leg_R=(86, 8), knee_L=86, knee_R=86),
    'wave': dict(arm_L=(4, 9), elbow_L=16, arm_R=(18, 98), elbow_R=95, hand_L=.3, hand_R=0, leg_L=(4, 5), leg_R=(-1, 4), knee_L=5, head=(0, 6, -5)),
    'point': dict(arm_L=(4, 9), elbow_L=16, arm_R=(86, 6), elbow_R=6, hand_L=.3, hand_R=.85, index_R=0, leg_L=(8, 5), leg_R=(-6, 5), knee_L=5, turn=6),
    'hips': dict(arm_L=(-12, 46), arm_R=(-12, 46), elbow_L=98, elbow_R=98, flex=(-1, 0, .35), hand=.35, leg_L=(5, 11), leg_R=(-1, 9), knee_L=5, head=(0, 8, 0)),
    'cheer': dict(arm_L=(8, 152), arm_R=(8, 152), elbow_L=22, elbow_R=22, hand=.95, leg_L=(3, 9), leg_R=(0, 9), bend=-5, head=(-12, 0, 0)),
    'fight': dict(arm_L=(52, 14), arm_R=(34, 20), elbow_L=108, elbow_R=122, hand=1, leg_L=(28, 10), knee_L=30, leg_R=(-20, 10), knee_R=26, foot_R=14, bend=8, turn=-24, head=(6, 22, 0)),
}
FACES = {'neutral': {}, 'smile': {'mouth-corner-puller': .75, 'eye-left-slit': .25, 'eye-right-slit': .25}, 'laugh': {'mouth-corner-puller': .9, 'mouth-open': .45, 'eye-left-slit': .5, 'eye-right-slit': .5}, 'angry': {'eyebrows-left-down': .9, 'eyebrows-right-down': .9, 'mouth-compression': .6, 'nose-compression': .4},
         'sad': {'eyebrows-left-inner-up': .9, 'eyebrows-right-inner-up': .9, 'mouth-depression': .6}, 'surprise': {'eyebrows-left-up': .9, 'eyebrows-right-up': .9, 'eye-left-opened-up': .7, 'eye-right-opened-up': .7, 'mouth-open': .5}, 'sleep': {'eye-left-closure': 1, 'eye-right-closure': 1}, 'wink': {'eye-left-closure': 1, 'mouth-corner-puller': .7}}


def _skeleton(R, pose):
    H = _hd(); Bn, bi = H['bones'], H['bi']; J = np.array([R[b[2]].mean(0) for b in Bn]); E = np.array([R[b[3]].mean(0) for b in Bn]); L = {}
    p = dict(POSES[pose] if isinstance(pose, str) else {**POSES[pose.get('base', 'stand')], **{k: v for k, v in pose.items() if k != 'base'}})
    fwd = np.array([0, 0, 1.])
    def add(b, M): L[b] = M @ L.get(b, np.eye(3))
    be, tu, le = p.get('bend', 0), p.get('turn', 0), p.get('lean', 0)
    for b in ('spine05', 'spine04', 'spine03', 'spine02'): add(b, _rot((0, 1, 0), tu / 4) @ _rot((0, 0, 1), le / 4) @ _rot((1, 0, 0), be / 4))
    h = p.get('head', (0, 0, 0))
    for b, k in (('neck01', .25), ('neck02', .25), ('head', .5)): add(b, _rot((0, 1, 0), (h[1] - tu * .8) * k) @ _rot((0, 0, 1), h[2] * k) @ _rot((1, 0, 0), h[0] * k))
    for s, m in (('L', 1), ('R', -1)):
        f, o = p.get('arm_' + s, (0, 10)); u, l, w = (bi[x + '.' + s] for x in ('upperarm01', 'lowerarm01', 'wrist')); d0 = _norm(J[l] - J[u]); up = max(0, o - 60) * .45
        if up: add('clavicle.' + s, _rot((0, 0, 1), m * up * .5)); add('shoulder01.' + s, _rot((0, 0, 1), m * up * .5))
        to = _rot((0, 0, 1), m * (o - up)) @ _rot((1, 0, 0), -f) @ np.array([0, -1., 0]); A = _between(d0, to); tw = p.get('twist_' + s, 0)
        add('upperarm01.' + s, _rot(to, m * tw) @ A)
        fd = _norm(J[w] - J[l]); td = A.T @ to; fl = A.T @ (np.array(p['flex'], float) * [m, 1, 1] if 'flex' in p else fwd if abs(o) < 60 else np.array([0, 1., .15])); fl = _norm(fl - td * (fl @ td)); e_ = math.radians(p.get('elbow_' + s, 10)); add('lowerarm01.' + s, _between(fd, td * math.cos(e_) + fl * math.sin(e_)))
        wr = p.get('wrist_' + s, 0); fs = [bi[f'finger{k}-1.{s}'] for k in (2, 5)]; hd = _norm(J[fs[0]] + J[fs[1]] - 2 * J[w]); side = _norm(J[fs[0]] - J[fs[1]]); pn = np.cross(hd, side) * m; pn = pn if pn[1] < 0 or True else -pn
        if (J[bi[f'finger3-1.{s}']] + pn * .3 - J[bi[f'finger3-1.{s}']])[1] > 0: pn = -pn   # 手のひらの向き（元の姿勢では下向き）
        if wr: add('wrist.' + s, _rot(np.cross(hd, pn), wr))
        g = p.get('hand_' + s, p.get('hand', .25))
        for k in range(1, 6):
            c = p.get('index_' + s, g) if k == 2 else g
            for j in (1, 2, 3):
                b = f'finger{k}-{j}.{s}'; q = bi[b]; dd = _norm(E[q] - J[q]); ax = np.cross(dd, pn)
                if k == 1: add(b, _rot(np.cross(dd, _norm(pn * .5 + _norm(J[bi[f"finger4-1.{s}"]] - J[q]))), (12, 35, 45)[j - 1] * c))
                else: add(b, _rot(ax, (72, 92, 62)[j - 1] * c))
        f, o = p.get('leg_' + s, (0, 4)); u, l, w = (bi[x + '.' + s] for x in ('upperleg01', 'lowerleg01', 'foot')); d0 = _norm(J[l] - J[u]); to = _rot((0, 0, 1), m * o) @ _rot((1, 0, 0), -f) @ np.array([0, -1., 0]); A = _between(d0, to); add('upperleg01.' + s, A)
        kn = p.get('knee_' + s, 0); add('lowerleg01.' + s, _rot((1, 0, 0), kn)); add('foot.' + s, _rot((1, 0, 0), p.get('foot_' + s, 0) if 'foot_' + s in p else -kn + f if abs(f - kn) < 40 else 0))
    n = len(Bn); GR = np.zeros((n, 3, 3)); GT = np.zeros((n, 3)); done = [False] * n
    def solve(i):
        if done[i]: return
        P = bi.get(Bn[i][1]); M = L.get(Bn[i][0], np.eye(3))
        if P is None: GR[i] = M; GT[i] = J[i] - M @ J[i]
        else: solve(P); GR[i] = GR[P] @ M; GT[i] = GR[P] @ J[i] + GT[P] - GR[i] @ J[i]
        done[i] = True
    for i in range(n): solve(i)
    return GR, GT


def _skin(V, wi, ww, GR, GT):
    w = ww / np.maximum(ww.sum(1, keepdims=True), 1e-9); o = np.zeros_like(V, float)
    for k in range(4): o += w[:, k:k + 1] * (np.einsum('nij,nj->ni', GR[wi[:, k]], V) + GT[wi[:, k]])
    return o


_BL = lambda V: np.stack([V[..., 0], -V[..., 2], V[..., 1]], -1) * .1


def _raw(name, V, F, m, UV=None, nrm=None, smooth=True):
    """V はBlender座標。F は四角(同じ番号が続けば三角)。UV は面の角ごと"""
    used = np.unique(F); mp = np.full(len(V), -1); mp[used] = np.arange(len(used)); V, F = V[used], mp[F]; tri = F[:, 3] == F[:, 0]; fs = [tuple(int(x) for x in (f[:3] if t else f)) for f, t in zip(F, tri)]
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], fs); me.materials.append(_mat(m)); me['uv'] = 'keep' if UV is not None else 'box'; me['smooth'] = -1.
    if UV is not None: me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.concatenate([u[:3] if t else u for u, t in zip(UV, tri)]).astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.update()
    if nrm is not None: me.normals_split_custom_set_from_vertices(nrm[used].tolist())
    return me


def _hem(o, w):
    """服のふちを内側に折り返して、厚みを見せる"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); ed = [e for e in bm.edges if e.is_boundary]; r = bmesh.ops.extrude_edge_only(bm, edges=ed); nv = [v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]
    src = {}
    for v in nv:
        for e in v.link_edges:
            u = e.other_vert(v)
            if not any(x.is_boundary for x in [e]) and u not in nv: src[v] = u
    for v, u in src.items(): v.co = u.co - u.normal * w * .55
    bm.to_mesh(o.data); bm.free(); o.data['smooth'] = 180.; o.data['uv'] = 'box'; o.data.update()


def _add(name, me, parent=None):
    o = bpy.data.objects.get(name)
    if o: bpy.data.objects.remove(o)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def _matimg(key, c, N=None, O=None, rough=.5, alpha=None, size=1.):
    if key in _M: return _M[key]
    m = bpy.data.materials.new(key[:40]); nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); m['size'] = size; m['grain'] = 0
    def tex(a, col):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = _img(f'{m.name}_{len(nt.nodes)}', a, col); return t
    if alpha is None: nt.links.new(tex(c, True).outputs[0], p.inputs['Base Color'])
    else:
        h, w = alpha.shape; im = bpy.data.images.new(m.name + '_a', w, h, alpha=True); im.pixels.foreach_set(np.dstack([c, alpha]).astype(np.float32).ravel()); im.update(); im = _asfile(im, 'PNG')
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.links.new(t.outputs[0], p.inputs['Base Color']); r = nt.nodes.new('ShaderNodeMath'); r.operation = 'ROUND'; nt.links.new(t.outputs[1], r.inputs[0]); nt.links.new(r.outputs[0], p.inputs['Alpha'])
    if N is not None: q = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex(N, False).outputs[0], q.inputs['Color']); nt.links.new(q.outputs[0], p.inputs['Normal'])
    if O is not None: s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex(O, False).outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], p.inputs['Roughness'])
    else: p.inputs['Roughness'].default_value = rough
    _M[key] = m; return m


def _hnormal(H, k):
    N = np.dstack([(np.roll(H, 1, 1) - np.roll(H, -1, 1)) * k, (np.roll(H, 1, 0) - np.roll(H, -1, 0)) * k, np.ones(H.shape, np.float32)]); return N / np.linalg.norm(N, axis=2, keepdims=True) * .5 + .5


def _paint(F, T, VT, cols, n):
    """頂点の色を、展開図の上に塗る"""
    im = np.zeros((n, n, cols.shape[1]), np.float32); wt = np.zeros((n, n), np.float32)
    A = np.concatenate([np.stack([F[:, 0], F[:, 1], F[:, 2]], 1), np.stack([F[:, 0], F[:, 2], F[:, 3]], 1)]); B = np.concatenate([np.stack([T[:, 0], T[:, 1], T[:, 2]], 1), np.stack([T[:, 0], T[:, 2], T[:, 3]], 1)])
    P = VT[B] * n - .5; ar = (P[:, 1, 0] - P[:, 0, 0]) * (P[:, 2, 1] - P[:, 0, 1]) - (P[:, 1, 1] - P[:, 0, 1]) * (P[:, 2, 0] - P[:, 0, 0]); ok = np.abs(ar) > 1e-9; P, A, ar = P[ok], A[ok], ar[ok]
    lo = np.floor(P.min(1)).astype(int) - 1; hi = np.ceil(P.max(1)).astype(int) + 1; sz = (hi - lo).max(1) + 1
    for s in np.unique(np.ceil(np.log2(np.maximum(sz, 2))).astype(int)):   # 大きさの近い三角形を、まとめて塗る
        k = np.flatnonzero(np.ceil(np.log2(np.maximum(sz, 2))).astype(int) == s); w = 2 ** s; gy, gx = np.mgrid[0:w + 1, 0:w + 1]
        for c in range(0, len(k), max(1, 400000 // (w + 1) ** 2)):
            i = k[c:c + max(1, 400000 // (w + 1) ** 2)]; X = lo[i, 0][:, None, None] + gx; Y = lo[i, 1][:, None, None] + gy; p = P[i]; a = ar[i][:, None, None]
            def e(q, r): return ((p[:, q, 0][:, None, None] - X) * (p[:, r, 1][:, None, None] - Y) - (p[:, q, 1][:, None, None] - Y) * (p[:, r, 0][:, None, None] - X)) / a
            u, v = e(1, 2), e(2, 0); t = 1 - u - v; pad = 1.5 / np.sqrt(np.abs(a) + 1); m = (u > -pad) & (v > -pad) & (t > -pad) & (X >= 0) & (Y >= 0) & (X < n) & (Y < n); inn = (np.minimum(np.minimum(u, v), t) >= 0)
            z, yy, xx = np.nonzero(m); val = cols[A[i][z, 0]] * u[z, yy, xx, None] + cols[A[i][z, 1]] * v[z, yy, xx, None] + cols[A[i][z, 2]] * t[z, yy, xx, None]; q = np.where(inn[z, yy, xx], 1., 1e-3).astype(np.float32); f = Y[z, yy, xx] * n + X[z, yy, xx]
            np.add.at(wt.reshape(-1), f, q); np.add.at(im.reshape(-1, im.shape[2]), f, (val * q[:, None]).astype(np.float32))
    return im / np.maximum(wt, 1e-6)[..., None], wt > 0


SKIN = {'pale': '#dcae94', 'light': '#d49d7a', 'medium': '#c18c69', 'tan': '#b57f5b', 'brown': '#8a5a3d', 'dark': '#5a3827'}
HAIRC = {'black': '#15110f', 'dark': '#2a1c14', 'brown': '#4a2f1d', 'chestnut': '#6b3a20', 'blonde': '#c9a063', 'red': '#8a3a1c', 'gray': '#8f8c88', 'white': '#d9d6d0'}


def human(name='人', sex='female', age=25, height=None, weight=.5, muscle=.5, race='asian', skin=None, face=None, seed=0, expression='neutral', pose='stand', hair='short', hair_color='black', eyes='#4a2e1c', beard=0., clothes=None, shoes='#2a2624', at=(0, 0, 0), rot=0, detail=1, style='real', extras=()):
    """人を1人作る。戻り値は1つの物"""
    H = _hd(); V = H['V'].astype(float).copy(); age = max(5, min(90, age)); weight, muscle = np.clip(weight, 0, 1), np.clip(muscle, 0, 1)
    sx = {'female': [('female', 1)], 'male': [('male', 1)]}.get(sex) or [('female', 1 - float(sex)), ('male', float(sex))]
    ag = [('child', 1)] if age <= 11 else [('child', (22 - age) / 11), ('young', (age - 11) / 11)] if age < 22 else [('young', 1)] if age <= 28 else [('young', max(0, (85 - age) / 57)), ('old', min(1, (age - 28) / 57))]
    tri = lambda x, n: [('min' + n, max(0, 1 - 2 * x)), ('average' + n, 1 - abs(2 * x - 1)), ('max' + n, max(0, 2 * x - 1))]
    rc = race if isinstance(race, dict) else {race: 1}
    for s, a in sx:
        for g, b in ag:
            for r, c in rc.items(): _target(V, f'{ {"european": "caucasian"}.get(r, r)}-{s}-{g}', a * b * c / sum(rc.values()))
            for mu, c in tri(muscle, 'muscle'):
                for we, d in tri(weight, 'weight'):
                    if a * b * c * d > .001: _target(V, f'universal-{s}-{g}-{mu}-{we}', a * b * c * d)
            if g == 'young': _target(V, s + '-ideal', a * b * .6)
    q = _RNG(seed * 31 + 5)
    if seed:   # 顔の個人差
        for t in ('nose-width2', 'nose-scale-vert', 'nose-scale-depth', 'nose-hump', 'mouth-scale-horiz', 'mouth-upperlip-volume', 'mouth-lowerlip-volume', 'chin-width', 'chin-height', 'chin-prominent', 'head-scale-horiz', 'head-fat', '@eye-scale', '@eye-height2', '@cheek-bones', '@cheek-volume', '@ear-scale'):
            w = float(q.uniform(-.55, .55)); e = '-incr' if w > 0 else '-decr'
            for z in (('l-', 'r-') if t[0] == '@' else ('',)): _target(V, z + t.lstrip('@') + e, abs(w))
    for k, w in (face or {}).items():
        names = [k] if k in H['names'] else [z + k + e for z in ('', 'l-', 'r-') for e in ({True: ('-incr', '-up', '-out', '-convex', '-forward', ''), False: ('-decr', '-down', '-in', '-concave', '-backward')}[w >= 0]) if z + k + e in H['names']]
        if not names: raise ValueError(f'顔の項目「{k}」はありません。human_faces() で一覧が見られます')
        for n in names: _target(V, n, abs(w))
    an_ = style == 'anime'; aexp = expression
    if an_: expression = 'neutral'
    ex = FACES[expression] if isinstance(expression, str) else expression
    hgt = height or ({'child': 0}.get('') or (1.08 + (age - 5) * .058 if age < 12 else 1.48 + (age - 12) * .017 if age < 18 else 1.6) + (.12 if sex == 'male' and age >= 16 else 0))
    FB, TB = H['F_body'].astype(int), H['T_body'].astype(int); R0 = V.copy()
    for k, w in ex.items(): _target(V, 'ex-' + k, w)
    b = V[np.unique(FB)]; sc = hgt * 10 / (b[:, 1].max() - b[:, 1].min()); V *= sc; R0 *= sc; V[:, 1] -= b[:, 1].min() * sc; R0[:, 1] -= b[:, 1].min() * sc
    GR, GT = _skeleton(R0, pose); wi, ww = H['wi'], H['ww'].astype(float); P = _skin(V, wi, ww, GR, GT); foot = P[np.unique(FB)][:, 1].min(); P[:, 1] -= foot; GT = GT - np.array([0, foot, 0])
    bn = np.array([x[0] for x in H['bones']]); dom = bn[wi[:, 0]]; parts = []
    # --- 部位の見分け（元の姿勢で） ---
    J = lambda n: R0[H['bones'][H['bi'][n]][2]].mean(0)
    y = R0[:, 1]; el, er = R0[np.unique(H['F_helper-l-eye'])], R0[np.unique(H['F_helper-r-eye'])]; ec = (el.mean(0) + er.mean(0)) / 2; ed = np.linalg.norm(el.mean(0) - er.mean(0)); top = R0[np.unique(FB)][:, 1].max(); chin = J('head')[1]
    U = (R0 - ec) / ed   # 目の間を1とした、顔の座標
    headv = np.isin(dom, [x for x in bn if x in ('head', 'jaw') or x[:4] in ('levi', 'leva', 'ocul', 'orbi', 'oris', 'riso', 'spec')])
    ang = np.degrees(np.arctan2(np.abs(U[:, 0]), U[:, 2] + 1.35))   # 前=0、後ろ=180
    line = np.interp(ang, [0, 22, 38, 52, 62, 80, 100, 130, 180], [1.2, 1.15, .88, .5, .15, -.05, -.75, -1.05, -1.15])
    scalp = np.clip((U[:, 1] - line) / .16 + .5, 0, 1) * headv
    # --- 肌 ---
    base = _lin2(skin, race); VN = _normals(P, FB); tg = lambda *n: _mask(n)
    if an_: sk = _toon(base); brd = None
    else:
        lip = np.clip(tg('mouth-upperlip-volume-incr', 'mouth-lowerlip-volume-incr') * 2.2 - .35, 0, 1); ear = np.clip(np.abs(U[:, 0]) * 1.4 - 1.35, 0, 1) * headv * (scalp < .5); nos = np.clip(1 - np.linalg.norm((U - [0, -.62, .55]) / [.42, .4, .5], axis=1), 0, 1); chk = np.clip(1 - np.linalg.norm((np.abs(U) * [1, 1, 1] - [.78, .62, .2]) / [.55, .5, .8], axis=1), 0, 1) * (U[:, 1] < -.1) * headv
        lid = np.clip(1.15 - np.linalg.norm((np.stack([np.abs(U[:, 0]) - .5, U[:, 1], U[:, 2] - .15], 1)) / [.42, .3, .6], axis=1), 0, 1) * headv; ext = np.isin(dom, [x for x in bn if x[:6] == 'finger' or x[:3] == 'toe']) * 1.
        brd = float(beard) * np.clip(1.2 - np.linalg.norm((U - [0, -1.45, .1]) / [1.0, .75, 1.2], axis=1), 0, 1) * headv * (1 - lip) * (U[:, 1] < -.85) if beard else 0 * y
        hc = _hex(HAIRC.get(hair_color, hair_color)); red = np.array([1.0, .62, .55]); C = np.repeat(base[None], len(V), 0)
        def mix(c, col, k): return c * (1 - k[:, None]) + col * k[:, None]
        C = mix(C, C * red * 1.02, np.clip(nos * .25 + chk * (.32 if sex != 'male' else .2) + ear * .45 + ext * .35 + lid * .25, 0, .75)); lipc = base * np.array([.9, .66, .64]) if sex != 'female' else base * np.array([.9, .56, .56]); C = mix(C, lipc, lip * .85); C = mix(C, C * .8, lid * .35)
        if hair != 'bald': C = mix(C, hc * .6 + base * .03, scalp * .96)
        C = mix(C, C * .55 + hc * .3, np.clip(brd, 0, .85)); n = 1024 if detail >= 1 else 512; img, _ = _paint(FB, TB, H['VT'].astype(float), np.concatenate([C, lip[:, None], (nos + lid * .5)[:, None]], 1), n)
        f1, f2, f3 = noise(n, 2.2, 3 + seed), noise(n, 1.0, 4 + seed), noise(n, .2, 5 + seed); im = img[..., :3] * (1 + (f1[..., None] - .5) * [.1, .16, .18] + (f2[..., None] - .5) * [.07, .1, .1])
        if age > 45: s = np.clip((noise(n, 1.1, 9 + seed) - .78) * 6, 0, 1)[..., None] * min(1, (age - 45) / 30) * .35; im = im * (1 - s * [.35, .5, .55])
        por = _hnormal(np.clip(f3 * .5 + f2 * .5, 0, 1), (.2 + max(0, age - 40) / 160) * n / 1024 ); Rg = np.clip(.56 + (f2 - .5) * .25 - img[..., 3] * .2 - img[..., 4] * .1, .2, 1)
        sk = _matimg(f'skin{len(_M)}', np.clip(im, 0, 1).astype(np.float32), por, np.dstack([np.ones((n, n)), Rg, np.zeros((n, n))])); sk.node_tree
    # --- 服 ---
    look = {'top': 'tshirt', 'bottom': 'pants'} if clothes is None else dict(clothes)
    if not look.get('dress'): look.setdefault('top', 'tank'); look.setdefault('bottom', 'shorts')   # 服は必ず着せる
    TF = H['F_helper-tights'].astype(int); hide = np.zeros(len(V), bool); under = np.zeros(len(V)); arm = lambda s: np.isin(dom, [x + '.' + s for x in ('upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', 'shoulder01', 'clavicle')] + [x for x in bn if x[-1] == s and x[:5] in ('finge', 'metac')])
    along = np.zeros(len(V))   # 腕: 0=肩 1=ひじ 2=手首 / 脚: 0=股 1=ひざ 2=足首
    leg = np.zeros(len(V))
    for s in 'LR':
        a, e, w = J('upperarm01.' + s), J('lowerarm01.' + s), J('wrist.' + s); k = arm(s) & (np.abs(R0[:, 0]) > abs(a[0])); d1, d2 = e - a, w - e; t1 = (R0 - a) @ d1 / (d1 @ d1); t2 = (R0 - e) @ d2 / (d2 @ d2); along = np.where(k, np.where(t1 < 1, t1, 1 + t2), along)
        a, e, w = J('upperleg01.' + s), J('lowerleg01.' + s), J('foot.' + s); k = (R0[:, 0] * (1 if s == 'L' else -1) > 0) & (y < a[1]) & ~arm(s); leg = np.where(k, np.where(y > e[1], (a[1] - y) / (a[1] - e[1]), 1 + (e[1] - y) / (e[1] - w[1])), leg)
    waist = J('spine05')[1] * .45 + J('spine04')[1] * .55; crotch = J('upperleg01.L')[1]; neck = J('neck01')[1]; isarm = arm('L') | arm('R'); aw = isarm & (along > 0); fs = hgt / 1.65; notskin = ~headv
    def garment(nm, keep, m, off, loose, sm=2, src=TF, flare=None, fold=1.):
        if src is TF: under[:] = np.maximum(under, np.clip((keep / fs - .12) / .4, 0, 1))
        ins = keep > 0; F = src[ins[src].any(1)]
        if not len(F): return
        X = _smooth(V, src, sm, None); W0 = np.zeros((len(V), len(bn))); np.put_along_axis(W0, wi, ww, 1)   # 服のふちを、きれいな線で切る
        E = np.unique(np.concatenate([np.concatenate([F[:, [i, (i + 1) % 4]], F[:, [(i + 1) % 4, i]]]) for i in range(4)]), axis=0); E = E[~ins[E[:, 0]] & ins[E[:, 1]]]; far = ~ins & np.isin(np.arange(len(V)), F); t = np.clip(keep[E[:, 1]] / (keep[E[:, 1]] - keep[E[:, 0]] + 1e-9), 0, 1)[:, None]; ac = np.zeros_like(X); aw_ = np.zeros_like(W0); cn = np.zeros(len(V)); np.add.at(ac, E[:, 0], X[E[:, 1]] * (1 - t) + X[E[:, 0]] * t); np.add.at(aw_, E[:, 0], W0[E[:, 1]] * (1 - t) + W0[E[:, 0]] * t); np.add.at(cn, E[:, 0], 1); g = cn > 0; X[g] = ac[g] / cn[g][:, None]; W0[g] = aw_[g] / cn[g][:, None]
        F = F[(g | ins)[F].all(1)]; be = np.sort(np.concatenate([F[:, [i, (i + 1) % 4]] for i in range(4)]), 1); be, cnt = np.unique(be, axis=0, return_counts=True); be = be[cnt == 1]; bv = np.unique(be); c_ = np.zeros(len(V)); np.add.at(c_, be.ravel(), 1)
        for _ in range(8): a_ = np.zeros_like(X); np.add.at(a_, be[:, 0], X[be[:, 1]]); np.add.at(a_, be[:, 1], X[be[:, 0]]); X[bv] = X[bv] * .5 + a_[bv] / c_[bv][:, None] * .5
        wi2 = np.argsort(-W0, 1)[:, :4]; ww2 = np.take_along_axis(W0, wi2, 1)
        base_ = _skin(X, wi2, ww2, GR, GT); base_[:, 1] -= 0; N = _normals(base_, src); G = base_ + N * ((off + loose) + (flare if flare is not None else np.zeros(len(V))))[:, None] * 10 * fs
        me = _raw(nm, _BL(G), F, m); o = _add(nm, me)
        if detail >= 1: _sub(o, True)
        if detail > 1: _sub(o, True)
        me = o.data; k = len(me.vertices); co = np.zeros(k * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); nn = np.zeros(k * 3, np.float32); me.vertices.foreach_get('normal', nn); nn = nn.reshape(-1, 3)
        z = co / fs; wv = np.zeros(k); r = _RNG(seed + len(nm) * 13)   # 布のしわ: 向きの違う波を重ねる
        for i in range(9):
            d = _norm(r.standard_normal(3) * [1, 1, .75]); fr = 16 + 9 * i; ph = 3 * np.sin(z @ _norm(r.standard_normal(3)) * 9 + i) + 1.7 * np.sin(z @ _norm(r.standard_normal(3)) * 21 + 2 * i); wv += (1 - np.abs(np.sin(z @ d * fr + ph))) ** 2.5 * (1 / (1 + i * .45))
        co += (nn if detail >= 1 else nn * .3) * ((wv / 3 - .35) * (.0045 if an_ else .011) * fold * fs * min(1.4, .35 + loose / .008))[:, None]
        lo = z[:, 2]; me.vertices.foreach_set('co', co.ravel()); me.update()
        _hem(o, .012 * fs); parts.append(o)
    def clothmat(v, default, kind='fabric'): return _toon(v or default) if an_ and not isinstance(v, bpy.types.Material) else v if isinstance(v, bpy.types.Material) else mat(kind, v or default, size=.09 if kind == 'fabric' else None)
    def pick(v, d):   # 'tshirt' か ('tshirt', 色か質感)
        return (v, d) if isinstance(v, str) else (v[0], v[1])
    tx = np.abs(R0[:, 0]) / fs; frontv = R0[:, 2] > J('neck01')[2]; TOP = {'tank': (0, .35, 0), 'tshirt': (.62, .45, .006), 'shirt': (1.93, .35, .007), 'sweater': (1.95, .4, .011), 'hoodie': (1.95, .35, .015), 'jacket': (1.95, .7, .016), 'coat': (1.95, 1.0, .018)}
    BOT = {'shorts': (.55, .006), 'pants': (1.93, .009), 'jeans': (1.95, .006), 'leggings': (1.97, .001), 'skirt': (.8, 0), 'longskirt': (1.6, 0)}
    def neckline(dep):
        c = J('neck01'); r = np.linalg.norm((R0 - c)[:, [0, 2]] * [1, 1.0], axis=1) / fs; return np.minimum(c[1] + (.05 - dep) * 4 * fs + np.clip(r - .55, 0, 1) * 2 * fs - np.clip((R0[:, 2] - c[2]) / fs, 0, .8) * .75 * fs, c[1] + .75 * fs) - y
    def top_(kind, m, extra=0., open_=False):
        if kind not in TOP: raise ValueError(f'服「{kind}」はありません。top は ' + ' '.join(TOP))
        sl, down, ls = TOP[kind]; low = waist - (waist - crotch) * (.55 + down)
        al_ = J('lowerarm01.L')[0] - J('upperarm01.L')[0]; k = np.where(aw, ((sl if sl > 0 else -.05) - along) * al_, np.minimum(y - low, neckline({'tank': .5, 'tshirt': .3, 'shirt': .16, 'jacket': .16, 'coat': .16}.get(kind, .12)))); k = np.where(notskin, k, -1.)
        if kind == 'coat': k = np.where((~aw) & (leg > 0), np.maximum(k, (.75 - leg) * 4), k)
        if open_: k = np.where(frontv & ~aw, np.minimum(k, tx * fs - .5 * fs), k)
        garment(name + '_' + kind, k, m, .004 + extra, ls, 3 if ls > .005 else 1, flare=np.where(aw, .012 * np.clip(along - .15, 0, 1) if sl < 1 and sl > .1 else 0, .013 * np.clip((waist + 1.2 * fs - y) / (1.4 * fs), 0, 1)), fold=.6 if kind in ('tank',) else 1.3 if ls > .01 else 1.)
        np.logical_or(hide, np.where(aw, along < sl - .12, (y > low + .25 * fs) & (y < neck - 1.1 * fs) & ~((tx < 1.2) & (y > neck - 1.7 * fs))) & (not open_) & notskin, out=hide)
    def bottom_(kind, m, extra=0.):
        if kind not in BOT: raise ValueError(f'服「{kind}」はありません。bottom は ' + ' '.join(BOT))
        ln, ls = BOT[kind]; hi = waist + .1 * fs
        pz = POSES[pose] if isinstance(pose, str) else {**POSES[pose.get('base', 'stand')], **pose}
        if 'skirt' in kind and max(pz.get('leg_L', (0,))[0], pz.get('leg_R', (0,))[0]) > 70: ln, ls = min(ln, 1.3), .012   # 座る時は、ももにそわせる
        elif 'skirt' in kind:
            SF = H['F_helper-skirt'].astype(int); s = np.unique(SF); ys = R0[s, 1]; G = V.copy(); t = np.clip((hi - R0[:, 1]) / (hi - ys.min()), 0, 1); end = crotch - (crotch - J('foot.L')[1]) * ln / 2; G[:, 1] = hi - (hi - end) * t; fl = 1 + .35 * t; cz = R0[s, 2].mean(); G[:, 0] *= fl; G[:, 2] = cz + (G[:, 2] - cz) * fl
            an = np.arctan2(G[:, 0], G[:, 2] - cz); w = 1 + (.085 if an_ else .055) * t * np.sin(an * (18 if an_ else 14)); G[:, 0] *= w; G[:, 2] = cz + (G[:, 2] - cz) * w
            from mathutils.bvhtree import BVHTree
            bt = BVHTree.FromPolygons(V.tolist(), FB[(~isarm & (y < hi + 1))[FB].all(1)].tolist())
            for i in s:   # 体にめり込まないように外へ
                h = bt.find_nearest(Vector(G[i]))
                if h[0] is not None: nx = np.array(h[1]); dd = (G[i] - np.array(h[0])) @ nx; G[i] += nx * max(0, .16 * fs - dd) * [1, 0, 1]
            G[s] = _smooth(G, SF, 2)[s]; W1 = np.zeros((len(V), len(bn))); t2 = np.clip((crotch + .9 * fs - G[:, 1]) / (1.3 * fs), 0, 1); sL = np.clip(G[:, 0] / (1.6 * fs) + .5, 0, 1); W1[:, H['bi']['spine05']] = 1 - t2; W1[:, H['bi']['upperleg01.L']] = t2 * sL; W1[:, H['bi']['upperleg01.R']] = t2 * (1 - sL); w3 = np.argsort(-W1, 1)[:, :4]; Q = _skin(G, w3, np.take_along_axis(W1, w3, 1), GR, GT)
            me = _raw(name + '_' + kind, _BL(Q), SF, m); o = _add(name + '_' + kind, me); _sub(o, True); _hem(o, .008); parts.append(o)
            garment(name + '_下', np.where(isarm, -1., np.minimum(hi - y, (.35 - leg) * 4)), _toon('#2a2c33') if an_ else mat('fabric', '#24262b', size=.09), .003, .001, 1); return
        k = np.where(isarm, -1., np.minimum(hi - y, (ln - leg) * 4)); garment(name + '_' + kind, k, m, .003 + extra, ls, 2 if ls > .003 else 0, fold=.35 if kind == 'leggings' else 1.); np.logical_or(hide, (~isarm) & (y < hi - .3 * fs) & (leg < ln - .1), out=hide)
    if look.get('dress'):
        kd, c = pick(look['dress'], '#7a2f3a') if not isinstance(look['dress'], str) or look['dress'] in BOT else ('skirt', look['dress']); dm = clothmat(c, '#7a2f3a'); top_('tshirt', dm); bottom_(kd, dm, .001)
    else:
        kd, c = pick(look['bottom'], None); bottom_(kd, clothmat(c, {'jeans': '#33465f', 'leggings': '#1f2023'}.get(kd, '#3a3d44')))
        kd, c = pick(look['top'], None); top_(kd, clothmat(c, {'tshirt': '#d8d5cc', 'shirt': '#dfe4ea', 'sweater': '#7c3b35', 'hoodie': '#4c5560', 'tank': '#c9c6be'}.get(kd, '#2f3a34')), .0025)
    if look.get('outer'): kd, c = pick(look['outer'], None); top_(kd, clothmat(c, '#2b2f36'), .012, True)
    # --- 靴 ---
    if shoes:
        sm_ = shoes if isinstance(shoes, bpy.types.Material) else _toon(shoes) if an_ else mat('leather', shoes)
        ankle = J('foot.L')[1]
        for s, g in (('L', 1), ('R', -1)):
            k = (R0[:, 0] * g > 0) & (y < ankle + .35 * fs) & ~isarm; F = FB[k[FB].all(1)]; S = V.copy(); us = np.unique(F); G = _smooth(S, F, 34, None, .6); N = _normals(G, F); sole = .24 * fs; t = np.clip((ankle * .8 - R0[:, 1]) / (ankle * .8), 0, 1); G = G + N * (.1 * fs) ; G[:, 1] = np.maximum(G[:, 1], .06 * fs)
            Q = _skin(G, wi, ww, GR, GT); me = _raw(name + '_靴' + s, _BL(Q), F, sm_); o = _add(name + '_靴' + s, me); _hem(o, .008); parts.append(o)
            pts = G[us][:, [0, 2]]; c = pts.mean(0); a = np.arctan2(pts[:, 1] - c[1], pts[:, 0] - c[0]); lowp = pts[G[us][:, 1] < ankle * .55] if (G[us][:, 1] < ankle * .55).any() else pts; ring = []
            for q_ in np.linspace(-math.pi, math.pi, 28, endpoint=False): d = np.array([math.cos(q_), math.sin(q_)]); ring.append(lowp[(lowp @ d).argmax()] + d * .05 * fs)
            ring = np.array(ring); m_ = len(ring); hb = [(1., -.02), (1.03, .02), (1.03, .2), (.97, .3)]; W = np.array([[c[0] + (x - c[0]) * k_, h_ * fs, c[1] + (z_ - c[1]) * k_] for k_, h_ in hb for x, z_ in ring]); b_ = H['bi']['foot.' + s]; W = W @ GR[b_].T + GT[b_]
            fq = [[i + r * m_, (i + 1) % m_ + r * m_, (i + 1) % m_ + (r + 1) * m_, i + (r + 1) * m_] for r in range(len(hb) - 1) for i in range(m_)]; bm = [[0, i, i + 1, 0] for i in range(1, m_ - 1)]; bt = [[(len(hb) - 1) * m_ + x for x in (0, i + 1, i, 0)] for i in range(1, m_ - 1)]
            me = _raw(name + '_底' + s, _BL(W), np.array(fq + bm + bt), _toon('#efe9dd') if an_ else mat('rubber', '#d8d4ca')); me['smooth'] = 40.; parts.append(_add(name + '_底' + s, me)); hide |= k & (y < ankle + .15 * fs)
        low = min(float(np.array([v.co.z for v in p.data.vertices]).min()) for p in parts)
    # --- 体 ---
    show = ~hide[FB].all(1) & ~(an_ & (headv & (y > chin - .1 * fs))[FB].any(1)); P = P - _normals(P, FB) * (under * .09 * fs * ~headv)[:, None]; UV = H['VT'][TB[show]]; me = _raw(name + '_体', _BL(P), FB[show], sk, UV); body = _add(name + '_体', me)
    if detail > 1: _sub_uv(body)
    parts.append(body)
    if an_:   # アニメの頭
        hb = H['bi']['head']; hs = 1.42 * fs; cy_ = R0[np.unique(FB)][(U[np.unique(FB), 2] > -.1) & headv[np.unique(FB)] & (np.abs(U[np.unique(FB), 0]) < .15)][:, 1].min(); cen = np.array([0, cy_ + hs * .97, J('head')[2] + .02 * hs]); M_ = lambda X: _BL((X * hs + cen) @ GR[hb].T + GT[hb]); 
        from mathutils.bvhtree import BVHTree
        Pb = _BL(P); bt_ = BVHTree.FromPolygons(Pb.tolist(), FB[~headv[FB].any(1)].tolist()); cl = [BVHTree.FromPolygons([tuple(v.co) for v in p_.data.vertices], [tuple(f_.vertices) for f_ in p_.data.polygons]) for p_ in parts if '靴' not in p_.name and '底' not in p_.name and '体' not in p_.name]
        def push_(X):   # 髪が体や服にめりこまないように
            Y = M_(np.asarray(X, float)); low_ = np.asarray(X)[:, 1] < -1.0
            for i_ in range(len(Y)):
                if not low_[i_]: continue
                h_ = bt_.find_nearest(Vector(Y[i_]), .16)
                if h_[0] is not None:
                    n_ = np.array(h_[1]); d_ = (Y[i_] - np.array(h_[0])) @ n_
                    if d_ < .05: Y[i_] += n_ * [1, 1, .15] * (.05 - d_)
            Y[1:-1] = np.where(low_[1:-1, None], Y[1:-1] * .5 + (Y[:-2] + Y[2:]) * .25, Y[1:-1]); W_ = np.stack([Y[:, 0], Y[:, 2], -Y[:, 1]], 1) * 10; return ((W_ - GT[hb]) @ GR[hb] - cen) / hs
        parts += _anime_head(name, hair if hair != 'short' or sex != 'male' else 'boy', _hex(HAIRC.get(hair_color, hair_color)), eyes, aexp, sex, base, M_, hs, seed, extras, 1536 if detail >= 1 else 1024, push_)
        o = join(name, parts); z = min(v.co.z for v in o.data.vertices); o.data.transform(Matrix.Translation((0, 0, -z))); o.location = at; o.rotation_euler = (0, 0, math.radians(rot)); return o
    # --- 目・まつ毛・歯 ---
    hb = H['bi']['head']; hp = lambda X: X @ GR[hb].T + GT[hb]; ey = _eye(eyes)
    for sd in 'lr':
        q_ = V[np.unique(H[f'F_helper-{sd}-eye'])]; c = (q_.max(0) + q_.min(0)) / 2; r = (q_.max(0) - q_.min(0)).max() / 2 * .985; vs, fs_, uv_ = _ball(r); vs = hp(vs + c); parts.append(_add(f'{name}_目{sd}', _raw('目', _BL(vs), fs_, ey, uv_)))
        LF = H[f'F_helper-{sd}-eyelashes'].astype(int); q_ = V[LF] - c; rr = np.linalg.norm(q_, axis=2) / r - 1; lt = np.stack([q_[..., 0] / r * .5 + .5, np.clip((rr - rr.min()) / (rr.max() - rr.min()), 0, 1)], -1); parts.append(_add(f'{name}_まつ毛{sd}', _raw('まつ毛', _BL(P), LF, _lash(), lt)))
    if any(k in ex for k in ('mouth-open',)):
        for g in ('upper-teeth', 'lower-teeth'): parts.append(_add(f'{name}_{g}', _raw(g, _BL(P), H['F_helper-' + g].astype(int), mat('plain', '#e9e2d3', rough=.25))))
        parts.append(_add(name + '_舌', _raw('舌', _BL(P), H['F_helper-tongue'].astype(int), mat('plain', '#a84c4a', rough=.35))))
    parts += _hair(name, hair, hc, H, V, P, R0, U, scalp, FB, GR, GT, headv, ed, fs, seed, brd if beard else None, detail, sex, age)
    o = join(name, parts); z = min((o.data.vertices[i].co.z for i in range(len(o.data.vertices))), default=0); o.data.transform(Matrix.Translation((0, 0, -z))); o.location = at; o.rotation_euler = (0, 0, math.radians(rot)); return o


def _mask(names):
    H = _hd(); o = np.zeros(len(H['V']))
    for n in names: t = np.zeros((len(o), 3)); _target(t, n, 1); m = np.linalg.norm(t, axis=1); o = np.maximum(o, m / max(m.max(), 1e-9))
    return o


def _lin2(skin, race): return _hex(SKIN.get(skin, skin) if skin else SKIN[{'asian': 'light', 'african': 'dark'}.get(race if isinstance(race, str) else 'asian', 'pale')]).astype(float)


def _ball(r, n=20, m=14):
    vs, uv = [], []
    for i in range(m + 1):
        a = math.pi * i / m
        for j in range(n + 1):
            b = 2 * math.pi * j / n; k = 1 + .045 * max(0, math.cos(a) - .82) / .18; vs.append((r * k * math.sin(a) * math.cos(b), r * k * math.sin(a) * math.sin(b), r * k * math.cos(a))); rr = min(a / math.pi, 1) * .98 / 2 * 2; uv.append((.5 + rr * .5 * math.cos(b), .5 + rr * .5 * math.sin(b)))
    F = [[i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1] for i in range(m) for j in range(n)]; uv = np.array(uv); F = np.array(F); return np.array(vs), F, uv[F]


def _eye(color):
    key = 'eye' + str(color)
    if key in _M: return _M[key]
    n = 512; v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n - .5; r = np.hypot(u, v) * 2 / .98; a = np.arctan2(v, u); R = .172; t = r / R; c = _hex(color); f = noise(n, 1.2, 3); q = (np.sin(a * 60 + f * 9) * .5 + .5) * .5 + (np.sin(a * 113 + f * 14) * .5 + .5) * .5
    fb = np.clip(np.sin(a * 38 + f * 16 + t * 3) * .5 + .5, 0, 1) ** 3; col_ = np.clip((.62 - t) / .22, 0, 1); iris = c * (.80 + q[..., None] * 1.15 + fb[..., None] * .75) * (1.30 - .30 * t[..., None]); iris = iris * (1 + col_[..., None] * [.55, .32, .10]); iris = iris * (1 - .80 * np.clip((t[..., None] - .80) / .20, 0, 1)); iris = iris * (.62 + .55 * np.clip(.55 - v[..., None] * 1.6 / R * .5, 0, 1.3)); w = np.array([.95, .93, .915]) * (1 - np.clip(r[..., None] - .3, 0, 1) * [.12, .4, .42]) * (.97 + f[..., None] * .05); k = np.clip((1.04 - t) / .1, 0, 1)[..., None]; im = w * (1 - k) + iris * k; p = np.clip((.4 - t) / .06, 0, 1)[..., None]; im = im * (1 - p) + .008 * p
    return _matimg(key, np.clip(im, 0, 1).astype(np.float32), rough=.06)


def _lash():
    if 'lash' in _M: return _M['lash']
    n = 512; v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n; w = (u - .5) * 26 + np.sin(u * 40) * .25 + (u - .5) * v * 9; a = (np.abs(w % 1 - .5) < .26 * (1 - v) ** .8 + .015).astype(np.float32); return _matimg('lash', np.zeros((n, n, 3), np.float32) + .02, rough=.6, alpha=a)


HAIR = {  # 長さ(m: 上, 横, 後ろ, 前髪)、ふくらみ、くせ、量
    'buzz': (.008, .006, .006, .008, .0, 0, 1.6), 'crew': (.035, .012, .012, .035, .6, .1, 1.3), 'short': (.10, .065, .06, .085, .6, .25, 1.), 'messy': (.11, .08, .08, .1, 1., .9, 1.), 'bob': (.24, .2, .2, .1, .5, .1, 1.), 'medium': (.33, .3, .32, .28, .5, .3, 1.), 'long': (.6, .55, .6, .5, .45, .2, 1.), 'wavy': (.52, .48, .52, .3, .7, 1.1, 1.),
    'curly': (.16, .13, .14, .12, 1.4, 2.6, 1.3), 'afro': (.11, .10, .10, .09, 2.2, 3.5, 1.7), 'ponytail': (.3, .3, .3, .12, .1, .1, 1.), 'bun': (.3, .3, .3, .12, .1, .1, 1.), 'twintails': (.3, .3, .3, .12, .1, .1, 1.)}


def _hair(name, style, col, H, V, P, R0, U, scalp, FB, GR, GT, headv, ed, fs, seed, brd, detail, sex, age):
    from mathutils.bvhtree import BVHTree
    q = _RNG(seed + 77); out = []; hb = H['bi']['head']; up = GR[hb] @ np.array([0, 1., 0]); N0 = _normals(V, FB); col = np.clip(col * (1 if age < 50 else 1 - min(1, (age - 50) / 35)) + np.array([.6, .59, .57]) * (0 if age < 50 else min(1, (age - 50) / 35)), 0, 1)
    n = 256; r = _RNG(9); s = np.zeros((n, n), np.float32); al = np.zeros((n, n), np.float32); vv = np.arange(n) / n   # 髪の束: 細い線を重ねる
    for g in range(4):
        for i in range(26):
            x0 = (g + .5) * 64 + r.uniform(-27, 27); am, ph, en = r.uniform(0, 3), r.uniform(0, 6), r.uniform(.72, 1.02); sh = r.uniform(.55, 1.35); xs = x0 + am * np.sin(vv * 5 + ph)
            for w_ in (-1, 0, 1):
                xi = np.clip((xs + w_).astype(int), g * 64 + 1, g * 64 + 62); k = vv < en; al[np.arange(n)[k], xi[k]] = 1; s[np.arange(n)[k], xi[k]] = sh * (1 - .18 * abs(w_))
    s[s == 0] = .7; HM = _matimg(f'hair{len(_M)}', np.clip(col * 1.15 * s[..., None] * (.8 + .35 * vv[:, None, None]), 0, 1).astype(np.float32), rough=.55, alpha=al)
    def cards(nm, L, W, Nn, var):
        """L [本数, 点, 3]  W [本数, 点]  Nn 面の向き"""
        m, k = L.shape[:2]; t = _norm(np.gradient(L, axis=1)); sd = _norm(np.cross(t, Nn)); A, B = L - sd * W[..., None], L + sd * W[..., None]; X = np.stack([A, B], 2).reshape(-1, 3); nn = _norm(np.cross(sd, t)); nn = nn * np.sign((nn * Nn).sum(-1, keepdims=True) + 1e-9); nn = _norm(nn * .45 + Nn * .55); NN = np.repeat(nn[:, :, None], 2, 2).reshape(-1, 3)
        b = (np.arange(m)[:, None] * k + np.arange(k - 1)) * 2; F = np.stack([b, b + 1, b + 3, b + 2], -1).reshape(-1, 4); v0 = np.arange(k - 1) / (k - 1); u0 = var[:, None] * .25; one = np.ones_like(v0); UV = np.stack([np.stack([u0 + .01 + 0 * v0, u0 * 0 + v0], -1), np.stack([u0 + .24 + 0 * v0, u0 * 0 + v0], -1), np.stack([u0 + .24 + 0 * v0, u0 * 0 + v0 + 1 / (k - 1)], -1), np.stack([u0 + .01 + 0 * v0, u0 * 0 + v0 + 1 / (k - 1)], -1)], 2).reshape(-1, 4, 2)
        nm = f'{nm}{len(out)}'; out.append(_add(nm, _raw(nm, _BL(X), F, HM, UV, _BL(NN) * 10)))
    def roots(mask, m):
        F = FB[(mask[FB] > .5).all(1)]
        if not len(F): return np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 3))
        a = np.linalg.norm(np.cross(R0[F[:, 2]] - R0[F[:, 0]], R0[F[:, 3]] - R0[F[:, 1]]), axis=1); i = q.choice(len(F), m, p=a / a.sum()); u, v = q.random(m)[:, None], q.random(m)[:, None]; f = F[i]; lerp = lambda X: (X[f[:, 0]] * (1 - u) + X[f[:, 1]] * u) * (1 - v) + (X[f[:, 3]] * (1 - u) + X[f[:, 2]] * u) * v
        return lerp(V), _norm(lerp(N0)), lerp(U)
    # まゆ毛（短い毛）
    m = 260 if detail >= 1 else 110; t = q.random(m); sd = np.where(np.arange(m) % 2, 1., -1.); bx = .2 + t * .66; by = .36 + .13 * np.sin(np.clip(t * 1.25, 0, 1) * math.pi * .62) + q.uniform(-1, 1, m) * (.055 if sex == 'male' else .036) * (1.15 - t * .8); tr = BVHTree.FromPolygons(V.tolist(), FB[headv[FB].all(1)].tolist()); ec = R0[0] - U[0] * ed; pts, nr = [], []
    fr = [(-1, 1)]
    for i in range(m):
        o = ec + np.array([sd[i] * bx[i], by[i], 2.5]) * ed; h = tr.ray_cast(Vector(o), Vector((0, 0, -1)))
        if h[0] is None: continue
        d = _norm(np.array([sd[i] * (.75 + t[i] * .5), .55 - t[i] * .95, 0.])); nn = np.array(h[1]); nn = nn if nn[2] > 0 else -nn; d = _norm(d - nn * (d @ nn)); L = [np.array(h[0]) + d * k * .028 * fs * 1.5 + nn * (.004 + .012 * k * (3 - k) / 2) * fs for k in range(4)]; pts.append(L); nr.append([nn] * 4)
    if pts: L = np.array(pts) @ GR[hb].T + GT[hb]; W = np.full(L.shape[:2], .0055 * fs) * [1, 1, .8, .3]; cards(name + '_まゆ', L, W, np.array(nr) @ GR[hb].T, q.integers(0, 4, len(L)))
    if brd is not None and brd.max() > .2:
        p, nn, uu = roots(brd / brd.max(), int(1500 * min(1, brd.max() + .3))); ln = .012 + .05 * max(0, brd.max() - .5)
        if len(p): d = _norm(nn * .5 + np.array([0, -1., .15])); L = np.stack([p + d * k / 3 * ln * 10 * fs + nn * .01 for k in range(4)], 1) @ GR[hb].T + GT[hb]; cards(name + '_ひげ', L, np.full(L.shape[:2], .018 * fs) * [1, 1, .8, .5], np.repeat((nn @ GR[hb].T)[:, None], 4, 1), q.integers(0, 4, len(L)))
    if style == 'bald' or not style: return out
    if style not in HAIR: raise ValueError(f'髪型「{style}」はありません。使えるのは bald ' + ' '.join(HAIR))
    lt, ls, lb, lf, vol, curl, dens = HAIR[style]; m = int((2600 if detail >= 1 else 620) * dens); p, nn, uu = roots(scalp, m)
    if lt > .12 and curl < 1.5: near = np.exp(-((uu[:, 0] - (.28 if sex != 'male' else .35)) / .28) ** 2) * (uu[:, 2] > -2); p2, n2, u2 = roots(scalp, m); k_ = np.flatnonzero(np.exp(-((u2[:, 0] - .28) / .25) ** 2) * (u2[:, 1] > .8) > q.random(m)); p, nn, uu = np.concatenate([p, p2[k_]]), np.concatenate([nn, n2[k_]]), np.concatenate([uu, u2[k_]]); m = len(p)
    K = 5 if lt < .05 else 16 if lt > .3 else 11
    if detail < 1: K = 4 if lt < .05 else K * 2 // 3
    an = np.degrees(np.arctan2(np.abs(uu[:, 0]), uu[:, 2] + 1.35)); fr = np.clip(1 - an / 42, 0, 1) * np.clip((uu[:, 1] - .8) / .5, 0, 1); bk = np.clip((an - 95) / 40, 0, 1); tp = np.clip((uu[:, 1] - 1.0) / .7, 0, 1); ln = (ls * (1 - bk) + lb * bk) * (1 - tp) + lt * tp; ln = np.where((fr > .25), lf + (ln - lf) * np.clip((.55 - fr) / .3, 0, 1) * (tp < .95), ln) * q.uniform(.82, 1.08, m)
    tie = style in ('ponytail', 'bun', 'twintails'); part = .28 if sex != 'male' else .35; side = np.where(uu[:, 0] > part, 1., -1.); hc_ = np.array([0, .55, -1.05]) * ed + ec
    dn = np.array([0, -1., 0]); g_up = GR[hb].T @ dn   # 頭が傾いても、下は下
    comb = _norm(np.stack([side * (.75 + .3 * tp) * (1 - .85 * bk) * np.where(tp * (an > 70) > .5, .5, 1), -.25 + 0 * tp, np.where(uu[:, 2] > -.9, (.55 if lf < .2 else -.1) * (fr > .2) - .12, -.6)], 1))
    if style in ('short', 'crew', 'messy'): comb = _norm(np.stack([side * .55, .12 + 0 * tp, np.where(fr > .1, .75, -.35)], 1))
    if style in ('curly', 'afro', 'buzz'): comb = nn.copy()
    if tie:
        kp = np.array([0, .55, -2.45]) if style != 'twintails' else None; K = 12; tieP = (ec + np.array([0, .62 if style != 'bun' else 1.0, -2.5 if style != 'bun' else -2.3]) * ed) if style != 'twintails' else None
        end = np.repeat(tieP[None], m, 0) if tieP is not None else ec + np.stack([np.where(uu[:, 0] > 0, 1.42, -1.42), 0 * an + .35, 0 * an - 1.35], 1) * ed; bang = (fr > .45) & (q.random(m) < .75)
        ts = np.linspace(0, 1, K)[None, :, None]; L = p[:, None] * (1 - ts) + end[:, None] * ts; rad = np.linalg.norm(p - hc_, axis=1)[:, None, None]; dirv = L - hc_; ln_ = np.linalg.norm(dirv, axis=2, keepdims=True); L = hc_ + dirv / np.maximum(ln_, 1e-6) * np.maximum(ln_, (rad * (1 - ts) + np.linalg.norm(end - hc_, axis=1)[:, None, None] * ts)); nrm = _norm(L - hc_)
        for j in range(1, K):   # 頭の表面にそわせる
            for i in range(m):
                h = tr.find_nearest(Vector(L[i, j]))
                if h[0] is not None:
                    nx = np.array(h[1]); nx = nx if nx @ nrm[i, j] > 0 else -nx; dd = (L[i, j] - np.array(h[0])) @ nx; w_ = (.05 + .05 * q_h(i)) * fs
                    if j < K - 1: L[i, j] += nx * (w_ - dd)
        L = L[~bang]; nrm = nrm[~bang]; WL = np.full(L.shape[:2], .05 * fs) * np.interp(np.arange(K), [0, 2, K - 1], [.6, 1, .5]); cards(name + '_まとめ髪', L @ GR[hb].T + GT[hb], WL, nrm @ GR[hb].T, q.integers(0, 4, len(L)))
        gum = mat('fabric', '#2a2a2e', size=.1)
        for e in ([tieP] if tieP is not None else [ec + np.array([x, .35, -1.35]) * ed for x in (1.42, -1.42)]):
            if style == 'bun':
                c = e + np.array([0, .1, -.35]) * ed; mm = 420 if detail >= 1 else 180; a = q.uniform(0, 2 * math.pi, mm); b = q.uniform(-1.2, 1.2, mm); rr = .55 * ed * q.uniform(.75, 1.05, mm); ts = np.linspace(0, 2.6, 10); ax = np.stack([np.cos(b * .35), np.sin(b * .35), 0 * b], 1); LL = np.zeros((mm, 10, 3))
                for j, tt in enumerate(ts): th = a + tt; LL[:, j] = c + np.stack([np.cos(th) * np.cos(b * .9), np.sin(th) * np.cos(b * .9), np.sin(b * .9) * .75], 1) * rr[:, None]
                cards(name + '_おだんご', LL @ GR[hb].T + GT[hb], np.full(LL.shape[:2], .055 * fs), _norm(LL - c) @ GR[hb].T, q.integers(0, 4, mm))
            else:
                mm = 520 if detail >= 1 else 200; Lx = 3.6 * fs if style == 'ponytail' else 3.2 * fs; kk = 16; o0 = e + q.standard_normal((mm, 3)) * .05 * fs; d = _norm(np.array([e[0] * .25, .12, -1.]) if style == 'ponytail' else np.array([np.sign(e[0]) * 1., -.05, -.1])); sp = q.standard_normal((mm, 3)); LL = [o0]; dd = np.repeat(d[None], mm, 0) + sp * .13
                for j in range(1, kk): dd = _norm(dd + g_up * .32 + sp * .012 * (1 if j < 6 else -1)); LL.append(LL[-1] + dd * Lx / kk * q.uniform(.9, 1.05, mm)[:, None])
                LL = np.stack(LL, 1); cen = LL.mean(0, keepdims=True); cards(name + '_しっぽ', LL @ GR[hb].T + GT[hb], np.full(LL.shape[:2], .055 * fs) * np.interp(np.arange(kk), [0, 3, kk - 1], [.5, 1, .5]), _norm(LL - cen + np.array([0, 0, -.02])) @ GR[hb].T, q.integers(0, 4, mm)); b2 = GR[hb] @ e + GT[hb]
                ax = GR[hb] @ d; g0 = _norm(np.cross(ax, [0.1, 1., .1])); g1 = np.cross(ax, g0); out.append(tube(name + '_ゴム' + str(len(out)), [tuple(_BL(b2 + ax * .12 * fs + (g0 * math.cos(a) + g1 * math.sin(a)) * .15 * fs)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)], .006 * fs, gum, 6, close=True))
        k_ = np.flatnonzero(bang); p, nn, uu, ln, comb, side, fr, tp, m = p[k_], nn[k_], uu[k_], ln[k_] * 0 + lf * q.uniform(.8, 1.1, len(k_)), _norm(np.stack([side[k_] * .5, 0 * ln[k_] - .1, 0 * ln[k_] + .8], 1)), side[k_], fr[k_], tp[k_], len(k_); K = 11
    # ふつうの髪: 根元から1歩ずつ伸ばし、頭と体にめり込まないよう押し出す
    allF = FB[(headv | (R0[:, 1] > ec[1] - 7 * fs))[FB].all(1)]; G = V @ np.eye(3); Pl = (P - GT[hb]) @ GR[hb]; Pl[headv] = V[headv]; tree = BVHTree.FromPolygons(Pl.tolist(), allF.tolist()); st = ln * 10 * fs / (K - 1); lift = {'buzz': 1, 'crew': .8, 'afro': 1, 'curly': .8}.get(style, .26 if lt < .15 else .08); d = _norm(nn * lift + comb * (1 - lift) * 1.1 + q.standard_normal((m, 3)) * .1); L = [p - nn * .02 * fs]; NL = [nn]; ph = q.uniform(0, 6.28, m); cl = q.integers(0, 60, m); cph = _RNG(4).uniform(0, 6.28, 60)[cl]; lay = (.025 + vol * .09 * q.random(m) * (1 - .3 * fr)) * fs
    stiff = {'buzz': 0, 'crew': .06, 'short': .2, 'messy': .14, 'afro': .02, 'curly': .1}.get(style, .3)
    stiff = np.minimum(1.3, stiff * np.maximum(1, st / (.2 * fs)))[:, None] if lt > .12 else stiff; hang = lt > .12 and not curl > 1.5
    for j in range(1, K):
        t = j / (K - 1); d = _norm(d + comb * (.25 * max(0, 1 - t * 2.2)) + g_up * stiff * (1 + t) * (1 if style != 'afro' else 0))
        if hang: of = np.clip((ec[1] + .5 * ed - L[-1][:, 1]) / ed, 0, 1)[:, None]; hz = L[-1] - np.array([0, 0, ec[2] - 1.35 * ed]); hz[:, 1] = 0; d = _norm(d * (1 - of * .55) + g_up * of * .8 - _norm(hz) * of * .13 * (1 - t))
        x = L[-1] + d * st[:, None]
        if curl:
            w = curl * .035 * fs * min(1, t * 2.2); fq = (7 if curl < 1.5 else 15) * t; ax = _norm(np.cross(d, nn)); x = x + ax * (np.sin(fq + cph * .8 + ph * .15) * w * .55)[:, None] + np.cross(ax, d) * (np.cos(fq + cph * .8 + ph * .15) * w * .55)[:, None]
        nj = NL[-1].copy(); grow_ = lay * min(1, t * 3)
        for i in range(m):
            h = tree.find_nearest(Vector(x[i]), 2.5 * fs)
            if h[0] is None: continue
            nx = np.array(h[1]); dv = x[i] - np.array(h[0]); dd = dv @ nx
            gp = grow_[i] + (.02 if x[i][1] > ec[1] - 2.2 * ed else .26) * fs
            if dd < gp: x[i] += nx * (gp - dd); e = d[i] - nx * min(0, d[i] @ nx); d[i] = e / max(np.linalg.norm(e), 1e-6)
            nj[i] = nx
        nj = _norm(nj * .5 + NL[-1] * .5); L.append(x); NL.append(nj)
    L, NL = np.stack(L, 1), np.stack(NL, 1); wd = {'buzz': .03, 'crew': .035, 'afro': .06, 'curly': .06}.get(style, .058) * fs * (1 if detail >= 1 else 1.9); W = np.full(L.shape[:2], wd) * np.interp(np.arange(K) / (K - 1), [0, .25, .7, 1], [.7, 1, .9, .35]); cards(name + '_髪', L @ GR[hb].T + GT[hb], W, NL @ GR[hb].T, q.integers(0, 4, m)); return out


def q_h(i): return (i * 7919 % 1009) / 1009


API.update(human=human, human_faces=human_faces, POSES=POSES)
