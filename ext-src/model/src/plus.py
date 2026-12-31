# ===== 部品の番号、形の作り直し、表情の形、布・粒・ぶつかる物理、動くカメラ、映像 =====
_ALWAYS |= {'cloth', 'drop', 'camera', 'film', 'check'}
_MOVES |= {'cloth', 'drop'}


def _flat_(l): return [q for x in (l if isinstance(l, (list, tuple, set)) else [l]) for q in (_flat_(x) if isinstance(x, (list, tuple, set)) else [x])]
def _nm(o): return o if isinstance(o, str) else o.name


# ---- 部品の番号: 名前を変えても、同じ部品には同じ番号 ----
_IDS = {}


def _shape(o):
    if o.type != 'MESH': return '', ''
    V = np.zeros(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', V); M = np.array(o.matrix_basis); W = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    return _hash(len(o.data.polygons), np.round(W, 3) + 0.)[:10], '|'.join(m.name for m in o.data.materials if m)[:200]


def _idpre(req):   # 手直しの前: 名前が変わった部品を見つけ、番号を引きつぐ
    old = {k: v for k, v in (req['job'].get('parts') or {}).items()}; now = {o.name: _shape(o) for o in bpy.context.scene.objects if o.type == 'MESH'}; ids, ren = {}, {}; free = {}
    for n, v in old.items():
        if n in now: ids[n] = v[0]
        else: free.setdefault(v[4], []).append(n)
    for n, (h, m) in now.items():
        if n not in ids and free.get(h): q = free[h].pop(0); ids[n] = old[q][0]; ren[q] = n
    k = max([int(v[0][1:]) for v in old.values()] + [req['job'].get('nid') or 0, 0])
    for n in now:
        if n not in ids: k += 1; ids[n] = 'p%d' % k
    by = {v: n for n, v in ids.items()}; _IDS.clear(); _IDS.update(old=old, ids=ids, ren=ren, by=by, h0=now, nid=k)
    for i, (n, e) in enumerate(_ED):   # 番号や、前の名前で書いた手直しも、今の部品へ
        if n.lstrip('#') in by and n not in now: _ED[i] = (by[n.lstrip('#')], e)
        elif n not in now and n in ren: _ED[i] = (ren[n], e); WARN.append(f'「{n}」は「{ren[n]}」に名前が変わったので、手直しもそちらに付けた')
    for d in (_LK,):
        for a, b_ in list(ren.items()):
            if a in d and b_ not in d: d[b_] = d.pop(a)


def _idpost():
    I = _IDS; old, ids = I['old'], I['ids']; P = {}; ln = _INC.get('line', {}); par = {k: p for p, l in _LK.items() for k in l}
    for o in bpy.context.scene.objects:
        if o.name in ids: h, m = _shape(o); P[o.name] = [ids[o.name], ln.get(o.name, 0), h, _hash(m)[:6], I['h0'][o.name][0], par.get(o.name, '')]
    r = {'parts': P, 'nid': I['nid']}
    if old:
        back = {b_: a for a, b_ in I['ren'].items()}; ch = []
        for n, v in P.items():
            q = old.get(back.get(n, n))
            if q and (q[2] != v[2] or q[3] != v[3]): ch.append([n, ('形' if q[2] != v[2] else '') + ('・' if q[2] != v[2] and q[3] != v[3] else '') + ('質感' if q[3] != v[3] else '')])
        r['diff'] = {'add': [n for n in P if n not in old and n not in back], 'del': [n for n in old if n not in P and n not in I['ren']], 'ren': [[a, b_] for a, b_ in I['ren'].items()], 'chg': ch, 'same': sum(1 for n in P if n in old) - sum(1 for n, _ in ch if n in old)}
    return r


# ---- 形 ----
def _modbake(o, type, **k):
    o = get(o); o.data = o.data.copy() if o.data.users > 1 else o.data; ms = list(o.data.materials); m = o.modifiers.new(type, type)
    for a, v in k.items(): setattr(m, a, v)
    bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); old = o.data
    for a in ('uv', 'smooth'):
        if a in old: me[a] = old[a]
    if not len(me.materials): [me.materials.append(x) for x in ms]
    o.data = me; return o


def loopcut(o, axis='z', at=(0,)):
    """面を、平らな板で切って点を増やす(形は変わらない)。axis=切る向き at=作品の中の位置を並べる"""
    o = get(o); o.data = o.data.copy() if o.data.users > 1 else o.data; iv = o.matrix_basis.inverted(); n = Vector([float(a == axis) for a in 'xyz']); bm = bmesh.new(); bm.from_mesh(o.data)
    for v in at if isinstance(at, (list, tuple, np.ndarray)) else [at]: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=iv @ (n * float(v)), plane_no=(o.matrix_basis.to_3x3().transposed() @ n).normalized(), dist=1e-6)
    bm.to_mesh(o.data); bm.free(); o.data.update(); return o


def single(o):
    """copies で並べた同じ形の中から、1個だけ独立させる。このあとの直しは、ほかの写しに移らない"""
    o = get(o); o.data = o.data.copy(); return o


def remesh(o, size=.05, smooth=2):
    """面の並びを、size(m) くらいの四角でそろえて作り直す。つなげた形や、のびた形を、彫る前にきれいにする"""
    o = get(o); d = max(o.dimensions); n = int(np.clip(math.ceil(math.log2(max(d / max(size, 1e-4), 2))), 2, 9)); o = _modbake(o, 'REMESH', mode='SMOOTH', octree_depth=n, scale=min(.99, d / (size * 2 ** n)) if d / (size * 2 ** n) > .05 else .9, use_remove_disconnected=False); o.data['uv'] = 'box'; o.data['smooth'] = 40.
    if not len(o.data.polygons): raise ValueError('remesh: 形がなくなった。size を小さくする')
    bm = bmesh.new(); bm.from_mesh(o.data)
    for _ in range(int(smooth)): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(o.data); bm.free(); return o


def repair(o, holes=True):
    """重なった点をまとめ、穴をふさぎ、面の向きを外側にそろえる"""
    o = get(o); o.data = o.data.copy() if o.data.users > 1 else o.data; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=max(o.dimensions) * 1e-5); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    if holes: bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.update(); return o


def check(*names):
    """形を調べて print する: 穴、3枚以上の面が集まる辺、裏返し、同じ場所の面"""
    r = {}
    for o in [get(x) for x in _flat_(names)] if names else [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        if o.type != 'MESH': continue
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=max(max(o.dimensions), 1e-6) * 1e-5); e = [x for x in bm.edges if x.is_boundary]; seen, n = set(), 0
        for x in e:
            if x in seen: continue
            n += 1; st = [x]
            while st:
                q = st.pop()
                if q in seen: continue
                seen.add(q); st += [z for v in q.verts for z in v.link_edges if z.is_boundary and z not in seen]
        s = {}; [s.setdefault(tuple(sorted(v.index for v in f.verts)), []).append(1) for f in bm.faces]; a = dict(穴=n, 集まりすぎの辺=sum(1 for x in bm.edges if len(x.link_faces) > 2), 裏返し=int(not e and bm.calc_volume(signed=True) < 0), 重なった面=sum(len(q) - 1 for q in s.values()), 面=len(bm.faces)); bm.free(); r[o.name] = a; print(f'「{o.name}」 ' + ' '.join(f'{k}{v}' for k, v in a.items()))
    return r


def unwrap(o, angle=60, margin=.01):
    """絵を貼る面を、平らに開く。angle=この角度より急な所を切れ目にする"""
    o = get(o); o.data = o.data.copy() if o.data.users > 1 else o.data; bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
    if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    try: bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin)
    finally: bpy.ops.object.mode_set(mode='OBJECT')
    o.select_set(False); o.data['uv'] = 'keep'; return o


def _basecol(m):
    if m is None or not m.node_tree: return np.array([.6, .6, .6]), .6, 0.
    p = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None)
    if p is None: return np.array([.6, .6, .6]), .6, 0.
    s = p.inputs['Base Color']; c = np.array(s.default_value[:3])
    if s.is_linked and s.links[0].from_node.type == 'TEX_IMAGE': im = s.links[0].from_node.image; a = np.zeros(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); c = _lin(a.reshape(-1, 4)[::97, :3].mean(0))
    g = lambda k, d: d if p.inputs[k].is_linked else float(p.inputs[k].default_value)
    return c, g('Roughness', .55), g('Metallic', 0.)


def lowpoly(o, tris=2000, bake=256):
    """面を tris まで減らし、元の細かいでこぼこを、絵(法線)に焼き付けて残す。bake=絵の大きさ(0で焼かない)"""
    from mathutils.bvhtree import BVHTree
    o = get(o); V0 = _wv(o); T0 = _tris(o.data); N0 = _vn(V0, T0); mats = [_basecol(m) for m in o.data.materials] or [_basecol(None)]; n = len(T0)
    if n <= tris: return o
    _modbake(o, 'TRIANGULATE'); _modbake(o, 'DECIMATE', ratio=float(tris) / n)
    if not bake: return o
    unwrap(o, 66, .02); o.data['smooth'] = -1.; me = o.data; me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.update(); V = _wv(o); T = _tris(me); N = _vn(V, T); me.calc_loop_triangles(); L = np.zeros(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', L); U = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', U); U = U.reshape(-1, 2)[L.reshape(-1, 3)]
    def go():
        S = int(bake); I = np.zeros((S, S, 3), np.float32); I[:] = (.5, .5, 1); C = np.zeros((S, S, 3), np.float32); C[:] = np.array([c for c, _, _ in mats]).mean(0); on = np.zeros((S, S), bool); B = BVHTree.FromPolygons(V0.tolist(), T0.tolist()); far = float(np.linalg.norm(np.ptp(V0, 0))) * .06; mi = np.zeros(len(T0), np.int32)
        for t, u in zip(T, U):
            q = u * S - .5; lo, hi = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0), np.minimum(np.ceil(q.max(0)).astype(int) + 1, S - 1); d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
            if abs(d) < 1e-9: continue
            X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); a = ((q[1, 0] - X) * (q[2, 1] - Y) - (q[2, 0] - X) * (q[1, 1] - Y)) / d; b_ = ((q[2, 0] - X) * (q[0, 1] - Y) - (q[0, 0] - X) * (q[2, 1] - Y)) / d; W = np.stack([a, b_, 1 - a - b_], 2); k = (W > -.12).all(2)
            if not k.any(): continue
            W = np.clip(W[k], 0, 1); W /= W.sum(1, keepdims=True); P = W @ V[t]; Nn = _nz(W @ N[t]); e1, e2 = V[t[1]] - V[t[0]], V[t[2]] - V[t[0]]; du1, du2 = u[1] - u[0], u[2] - u[0]; r = 1 / (du1[0] * du2[1] - du2[0] * du1[1] or 1e-9); Tg = (e1 * du2[1] - e2 * du1[1]) * r; Bt = (e2 * du1[0] - e1 * du2[0]) * r; Tn = _nz(Tg - Nn * (Nn @ Tg)[:, None]); hand = np.sign((np.cross(Nn, Tn) @ Bt)); hand[hand == 0] = 1; Bn = np.cross(Nn, Tn) * hand[:, None]; yy, xx = Y[k], X[k]
            for j in range(len(P)):
                h = B.ray_cast(Vector(P[j] + Nn[j] * far), Vector(-Nn[j]), far * 2)
                if h[0] is None: h = B.find_nearest(Vector(P[j]))
                if h[0] is None: continue
                f = T0[h[2]]; A = V0[f]; v0, v1, v2 = A[1] - A[0], A[2] - A[0], np.array(h[0]) - A[0]; d0, d1, d2, d3, d4 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; z = d0 * d2 - d1 * d1 or 1e-12; w1 = (d2 * d3 - d1 * d4) / z; w2 = (d0 * d4 - d1 * d3) / z; m = N0[f[0]] * (1 - w1 - w2) + N0[f[1]] * w1 + N0[f[2]] * w2; m /= max(np.linalg.norm(m), 1e-9); I[yy[j], xx[j]] = np.array([m @ Tn[j], m @ Bn[j], max(m @ Nn[j], .05)]) * .5 + .5; on[yy[j], xx[j]] = True
        for _ in range(3):   # ふちを広げて、継ぎ目を隠す
            for s, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)): J, q = np.roll(I, s, ax), np.roll(on, s, ax) & ~on; I[q] = J[q]; on |= q
        return I
    key = _hash(V0.astype(np.float32), V.astype(np.float32), int(bake)); I = _memo('焼き付け', key, go); c = np.array([c for c, _, _ in mats]).mean(0); srgb = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055); C = np.zeros((4, 4, 3), np.float32); C[:] = srgb; m = _matimg('low_' + key[:12], C, I); p = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); p.inputs['Roughness'].default_value = float(np.mean([r for _, r, _ in mats])); p.inputs['Metallic'].default_value = float(np.mean([q for _, _, q in mats])); me.materials.clear(); me.materials.append(m); return o


def shatter(o, n=12, seed=0):
    """物を n 個のかけらに割る。戻り値はかけらの並び。このあと drop すると、くずれ落ちる"""
    o = get(o); V = _wv(o); lo, hi = V.min(0), V.max(0); R = _RNG(seed + 5); S = lo + R.random((int(n), 3)) * (hi - lo); out = []; src = o.data; M = o.matrix_basis.copy(); nm = o.name
    for i, s in enumerate(S):
        bm = bmesh.new(); bm.from_mesh(src); bm.transform(M)
        for j, q in enumerate(S):
            if i == j or not len(bm.verts): continue
            d = q - s; r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(s + q) / 2, plane_no=d / np.linalg.norm(d), dist=1e-6, clear_outer=True); e = [x for x in r['geom_cut'] if isinstance(x, bmesh.types.BMEdge)]
            if e: bmesh.ops.holes_fill(bm, edges=[x for x in bm.edges if x.is_boundary], sides=0)
        if len(bm.faces) > 3:
            c = np.mean([v.co for v in bm.verts], 0); bm.transform(Matrix.Translation(-Vector(c))); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new(f'{nm}_かけら{i + 1}'); bm.to_mesh(me); [me.materials.append(m) for m in src.materials]; me['uv'] = 'box'; me['smooth'] = 0.; q = bpy.data.objects.new(f'{nm}_かけら{i + 1}', me); bpy.context.scene.collection.objects.link(q); q.location = Vector(c); out.append(q)
        bm.free()
    bpy.data.objects.remove(o); bpy.context.view_layer.update(); return out


# ---- 表情のように、形そのものを変える ----
_MO = {}


def morph(o, name, f):
    """形を変える先を覚えさせる。f=lambda x,y,z:(x,y,z)。このあと motion(o,'動き',[(0,dict(名前=0)),(1,dict(名前=1))]) で変わる。体(body)の顔は express を使う"""
    o = get(o); V = _wv(o); X = np.array([f(*p) for p in V.tolist()], float); iv = np.array(o.matrix_basis.inverted())[:3, :3]; l = _MO.setdefault(o.name, []); name = str(name)
    if name in ('move', 'turn', 'size'): raise ValueError('morph の名前に move turn size は使えない')
    if name not in l: l.append(name)
    k = '_M%d' % l.index(name); a = o.data.attributes.get(k)
    if a: o.data.attributes.remove(a)
    o.data.attributes.new(k, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', ((X - V) @ iv.T).astype(np.float32).ravel()); return o


_DICTS0 = _DICTS
_DICTS = lambda: (*_DICTS0(), _MO)
_clear0 = clear
def clear(): _clear0(); _MO.clear(); _IDS.clear()


# ---- 布と粒: 小さな骨をたくさん入れて動かす ----
def _simdef(name, mv, T, loop, make): f = lambda t: {}; f.make = make; _reg(('s', name), mv, float(T), 24, f, loop)


def _sim_anim(n):
    out = None
    for mv, (T, fps, f, loop) in _MV[('s', n)].items():
        g = f.make()
        if out is None: out = dict(names=[n + '_胴'] + [f'{n}_{i}' for i in range(g['P'].shape[1])], par=[-1] + [0] * g['P'].shape[1], pos=np.concatenate([[g['c']], g['p0']]), w={n: np.concatenate([np.zeros((len(g['w']), 1)), g['w']], 1)}, anim={}, tr={}, sc={})
        k = g['P'].shape[0]; ts = np.linspace(0, T, k); Q = np.tile(np.eye(3), (k, g['P'].shape[1] + 1, 1, 1))
        if g.get('Q') is not None: Q[:, 1:] = g['Q']
        out['anim'][mv] = (ts, Q, np.tile(g['c'], (k, 1)), loop); out['tr'][mv] = g['P'] - g['c']
        if g.get('S') is not None: out['sc'][mv] = g['S']
    return out


def cloth(o, name='ゆれる', pin=None, wind=(0, 0, 0), secs=4., loop=True, hit=(), stiff=.5, weight=.3, gust=.5):
    """布として、重さと風で動かす。旗、のれん、カーテン、マント。面が細かい物に使う(sheet mesh loopcut detail で細かくする)
    pin=lambda x,y,z: 条件 で、とめておく点(書かなければ、いちばん上) wind=(x,y,z)風の強さm/秒 gust=風のむら0〜1 hit=[物] ぶつかる物 stiff=かたさ0〜1 weight=重さkg/㎡"""
    n = _nm(o); hs = [_nm(x) for x in _flat_(hit)]
    def make():
        ob = bpy.data.objects[n]; V = _wv(ob); T = _tris(ob.data); z = V[:, 2]; p = np.array([bool(pin(*q)) for q in V.tolist()]) if pin else z > z.max() - max(np.ptp(z) * .02, 1e-4)
        if not p.any() and pin and not hs: WARN.append(f'cloth: 「{n}」に、とめる点がない。下へ落ちる')
        H = [(_wv(bpy.data.objects[h]), _tris(bpy.data.objects[h].data)) for h in hs]; return _memo('布の動き', _hash(V, p, np.array(wind, float), secs, loop, stiff, weight, gust, *[h[0] for h in H]), lambda: _clothsim(V, T, p, np.array(wind, float), float(secs), loop, stiff, weight, gust, H))
    _simdef(n, name, secs, loop, make); return o


def _clothsim(V, T, pin, wind, secs, loop, stiff, weight, gust, H):
    sc = bpy.context.scene; made = []; _, iu, iv = np.unique(np.round(V, 5), axis=0, return_index=True, return_inverse=True); iv = iv.ravel(); U = V[iu]; F = iv[T]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0])]; F = np.unique(np.sort(F, 1), axis=0, return_index=True)[1]; Fc = iv[T]; Fc = Fc[(Fc[:, 0] != Fc[:, 1]) & (Fc[:, 1] != Fc[:, 2]) & (Fc[:, 2] != Fc[:, 0])][F]; sz = float(np.linalg.norm(np.ptp(U, 0)))
    def ob(nm, v, f): me = bpy.data.meshes.new(nm); me.from_pydata(v.tolist(), [], f.tolist()); me.update(); o = bpy.data.objects.new(nm, me); sc.collection.objects.link(o); made.append(o); return o
    hide = [o for o in sc.objects if o.type == 'MESH' and not o.hide_viewport]; [setattr(o, 'hide_viewport', True) for o in hide]; f0, fe = sc.frame_current, sc.frame_end; warm = 30 if loop else 0; N = int(round(secs * 24)); mix = min(24, N // 3) if loop else 0; tot = warm + N + mix
    try:
        for v, f in H: c = ob('_当たり', v, f); c.modifiers.new('c', 'COLLISION'); c.collision.thickness_outer = max(.004, sz * .004); c.collision.cloth_friction = 8
        c = ob('_布', U, Fc); g = c.vertex_groups.new(name='p'); g.add([int(i) for i in np.flatnonzero(pin[iu])], 1., 'REPLACE'); m = c.modifiers.new('布', 'CLOTH'); s = m.settings; s.quality = 7; s.mass = max(.02, weight * sz / 4); s.tension_stiffness = s.compression_stiffness = 6 + 60 * stiff; s.shear_stiffness = 3 + 30 * stiff; s.bending_stiffness = .02 + 6 * stiff ** 3; s.air_damping = 1.
        if pin.any(): s.vertex_group_mass = 'p'
        q = m.collision_settings; q.use_collision = bool(H); q.distance_min = max(.004, sz * .006); q.use_self_collision = False; sc.frame_end = tot + 2; m.point_cache.frame_start = 1; m.point_cache.frame_end = tot + 2; w = float(np.linalg.norm(wind)); d = wind / max(w, 1e-9); X = np.zeros((tot + 1, len(U), 3), np.float32); gv = sc.gravity.copy()
        for i in range(tot + 1):
            t = i / 24.; k = 1 + gust * (.55 * math.sin(t * 2.1 + 1) + .35 * math.sin(t * 5.3) + .2 * math.sin(t * 9.7 + 2)); sd = np.array([-d[1], d[0], 0]) * gust * .5 * math.sin(t * 3.7 + .5); a = (d * k + sd) * w * 2.2; sc.gravity = (float(a[0]), float(a[1]), -9.81 + float(a[2])); sc.frame_set(i + 1); me = c.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; b = np.zeros(len(U) * 3, np.float32); me.vertices.foreach_get('co', b); X[i] = b.reshape(-1, 3)
        sc.gravity = gv
    finally:
        for o in made: me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
        [setattr(o, 'hide_viewport', False) for o in hide]; sc.frame_end = fe; sc.frame_set(f0)
    X = X[warm:]
    if loop:   # 終わりを、始まりの前の動きへ少しずつつなぐ
        for i in range(mix): u = (i + 1) / (mix + 1); u = u * u * (3 - 2 * u); X[i] = X[N + i] * (1 - u) + X[i] * u
        X = np.concatenate([X[:N], X[:1]])
    else: X = X[:N + 1]
    K = min(110, len(U)); sel = [int(np.argmax(U[:, 2]))]; dd = np.linalg.norm(U - U[sel[0]], axis=1)
    for _ in range(K - 1): j = int(dd.argmax()); sel.append(j); dd = np.minimum(dd, np.linalg.norm(U - U[j], axis=1))
    A = U[sel]; D = np.linalg.norm(V[:, None] - A[None], axis=2); ix = np.argsort(D, 1)[:, :4]; dv = np.take_along_axis(D, ix, 1); W = np.zeros((len(V), K)); w4 = np.maximum(1 - dv / np.maximum(dv[:, -1:] * 1.05, 1e-6), 1e-3) ** 1.5; np.put_along_axis(W, ix, w4 / w4.sum(1, keepdims=True), 1)
    nb = np.argsort(np.linalg.norm(A[:, None] - U[None], axis=2), 1)[:, :min(10, len(U))]; R0 = U[nb] - A[:, None]; Rt = X[:, nb] - X[:, sel][:, :, None]; C = np.einsum('tkni,knj->tkij', Rt, R0) + 1e-9 * np.eye(3); u, _, vt = np.linalg.svd(C); dt = np.sign(np.linalg.det(u @ vt)); u[..., 2] *= dt[..., None]; Q = u @ vt
    return dict(c=U.mean(0), p0=A, P=X[:, sel].astype(float), Q=Q, w=W)


def particles(name, n=80, at=(0, 0, 0), size=.03, color='#ffffff', secs=2., life=1.5, speed=(0, 0, 1.), spread=.4, area=(0, 0, 0), gravity=9.8, drag=.2, wind=(0, 0, 0), swirl=0., floor=0., bounce=.2, grow=(1, 1, 0), spin=0., shape='ball', move='粒', loop=True, seed=0, start=0.):
    """粒をまく。火花、雪、雨、砂ぼこり、煙、花びら、しぶき。at=出る場所 area=出る場所の広がり(x,y,z) speed=最初の速さ(x,y,z)m/秒 spread=速さのばらつき life=消えるまでの秒 gravity=落ちる強さ(煙は負) drag=空気のじゃま swirl=うずm/秒 floor=床の高さ(None でなし)
    grow=(生まれ,途中,消える時)の大きさの倍率 shape='ball' 'puff'(煙や湯気。ふちが消える玉) 'flake'(ひら) 'streak'(すじ) か物 color=色か質感 loop=False なら start 秒から1回だけ"""
    n = int(min(max(n, 1), 240)); R = _RNG(seed + 11); m = color if isinstance(color, bpy.types.Material) else _mat(color)
    if not isinstance(shape, str): s_ = get(shape); B = _wv(s_); B = (B - (B.min(0) + B.max(0)) / 2) / max(np.ptp(B, 0).max(), 1e-6) * 2; Fb = _tris(s_.data); m = s_.data.materials[0] if len(s_.data.materials) else m; bpy.data.objects.remove(s_)
    elif shape == 'flake': B = np.array([(-1, -.6, 0), (1, -.6, .15), (1, .6, 0), (-1, .6, .15)], float); Fb = np.array([[0, 1, 2], [0, 2, 3], [2, 1, 0], [3, 2, 0]])
    elif shape == 'streak': B = np.array([(.3, 0, -4), (-.15, .26, -4), (-.15, -.26, -4), (0, 0, 4)], float); Fb = np.array([[0, 1, 3], [1, 2, 3], [2, 0, 3], [2, 1, 0]])
    else: g = (1 + 5 ** .5) / 2; B = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]) / 1.9; Fb = np.array([[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]])
    if shape == 'puff':   # 球を細かくして、ふちが消える質感にする
        E = {}; B = [tuple(p) for p in _nz(B)]; F2 = []
        def md(a, b_):
            k = (min(a, b_), max(a, b_))
            if k not in E: E[k] = len(B); B.append(tuple(_nz((np.array(B[a]) + B[b_])[None])[0]))
            return E[k]
        for a, b_, c in Fb.tolist(): x, y, z = md(a, b_), md(b_, c), md(c, a); F2 += [(a, x, z), (x, b_, y), (z, y, c), (x, y, z)]
        B, Fb = np.array(B), np.array(F2); k = 'puff|' + m.name
        if k not in _M: q = m.copy(); q.name = 'puff_' + _hash(k)[:8]; _M[k] = q
        m = _M[k]
    T = float(secs); N = int(round(T * 24)); dt = 1 / 24.; L = min(float(life), T) if loop else float(life); ls = L * (.7 + .3 * R.random(n)); p0 = np.array(at, float) + (R.random((n, 3)) - .5) * np.array(area, float); v = np.array(speed, float) + R.standard_normal((n, 3)) * spread; gr = np.array(size, float) * (.6 + .8 * R.random(n)); born = R.random(n) * T if loop else start + R.random(n) * min(.15, T * .1); ph = R.random((n, 3)) * 6.28; A = int(math.ceil(L / dt)) + 2; Pa = np.zeros((A, n, 3)); x = p0.copy(); wd = np.array(wind, float)
    for a in range(A):
        Pa[a] = x
        for _ in range(2):
            h = dt / 2; t = a * dt; v = v + ((0, 0, -gravity) - (v - wd) * drag * 3 + np.stack([np.sin(t * 3 + ph[:, 0] + x[:, 2] * 3), np.cos(t * 2.6 + ph[:, 1] + x[:, 0] * 3), np.sin(t * 2 + ph[:, 2]) * .4], 1) * swirl * 3) * h; x = x + v * h
            if floor is not None: k = x[:, 2] < floor + gr * .5; x[k, 2] = (floor + gr * .5)[k]; v[k, 2] = np.abs(v[k, 2]) * bounce; v[k, :2] *= .8
    c = p0.mean(0); V = (B[None] * gr[:, None, None] + p0[:, None]).reshape(-1, 3); F = (Fb[None] + np.arange(n)[:, None, None] * len(B)).reshape(-1, 3); me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F.tolist()); me.materials.append(m); me['uv'] = 'box'; me['smooth'] = 60. if shape in ('ball', 'puff') else 0.; me.update(); o = _add(name, me)
    ts = np.arange(N + 1) * dt; ag = (ts[:, None] - born) % T if loop else ts[:, None] - born; live = (ag >= 0) & (ag < ls); ai = np.clip(ag / dt, 0, A - 1.001); i0 = ai.astype(int); u = (ai - i0)[..., None]; j = np.arange(n); P = Pa[i0, j] * (1 - u) + Pa[i0 + 1, j] * u; q = np.clip(ag / ls, 0, 1); S = np.interp(q, (0, .5, 1), grow) * live * np.clip(ag / .05, 0, 1); S = np.maximum(S, 1e-4)
    Q = None
    if spin or shape == 'streak':
        if shape == 'streak': vel = np.gradient(Pa, dt, axis=0)[i0, j]; Q = np.array([[_toward(np.array([0, 0, 1.]), z if np.linalg.norm(z) > 1e-6 else np.array([0, 0, 1.])) for z in r] for r in vel])
        else: an = np.radians(spin) * np.maximum(ag, 0)[..., None] * (.5 + R.random((n, 3))) + ph; Q = np.array([[_eu(np.degrees(z)) for z in r] for r in an])
    W = np.repeat(np.eye(n), len(B), 0); d = dict(c=c, p0=p0, P=P, Q=Q, S=np.repeat(S[..., None], 3, 2), w=W); _simdef(o.name, move, T, loop, lambda: d); return o


# ---- ぶつかる物理。計算は画面の側で行い、動きとして GLB に入れる ----
def drop(objs, name='落ちる', secs=3., fix=(), push=(), speed=(0, 0, 0), spin=(0, 0, 0), bounce=.25, grip=.6, mass=None, gravity=9.8, floor=0., wait=0., join=()):
    """物を、重さとぶつかりで動かす。落ちる、くずれる、たおれる、ころがる、ドミノ。objs=動く物の並び fix=動かない物(形のとおりに当たる) push=同じ名前の motion で動いていて、ほかを押す物 floor=床の高さ(None でなし)
    speed spin=最初の速さm/秒・回転 度/秒(1つか、objs と同じ数の並び) bounce=はずみ0〜1 grip=すべりにくさ wait=落ち始めるまでの秒 join=[(物1,物2か None,(x,y,z)つなぐ点,軸 か None)] 軸があればちょうつがい、なければ玉のつなぎ目(くさり、ぶらんこ)"""
    l = [_nm(x) for x in _flat_(objs)]; ev = lambda v: [list(map(float, v[i])) for i in range(len(l))] if np.ndim(v) == 2 else [list(map(float, v))] * len(l); ax = lambda a: None if a is None else [float(a == c) for c in 'xyz'] if isinstance(a, str) else list(map(float, a))
    SCENE.setdefault('phys', []).append(dict(name=str(name), secs=float(secs), objs=l, fix=[_nm(x) for x in _flat_(fix)], push=[_nm(x) for x in _flat_(push)], v=ev(speed), w=ev(spin), bounce=float(bounce), grip=float(grip), mass=None if mass is None else float(mass), g=float(gravity), floor=None if floor is None else float(floor), wait=float(wait), join=[[_nm(j[0]), None if j[1] is None else _nm(j[1]), list(map(float, j[2])), ax(j[3]) if len(j) > 3 else None] for j in join])); return objs


# ---- 動くカメラと、映像 ----
def camera(name, keys, secs=None, loop=False, move=None, follow=None, shutter=0.):
    """動くカメラ。keys=[(秒, dict(at=(目の場所), to=(見る場所), fov=画角, focus=(ピントの場所), blur=ぼけ0〜1)),…] move=一緒に再生する動きの名前(並びでも)。書かなければ、同じ名前の動き follow=見る物の名前(to は、その物の真ん中からのずれになる) shutter=動きのぶれ0〜1"""
    T = float(secs or max(t for t, _ in keys) or 1.); f = _keys([(t, {k: np.array(v, float) for k, v in d.items()}) for t, d in keys], T, loop); f.base = {}; ts = np.linspace(0, T, max(2, int(round(T * 24)) + 1)); K = [f(float(t)) for t in ts]
    if any('at' not in k or ('to' not in k and follow is None) for k in K): raise ValueError('camera: at(目の場所)と to(見る場所)を書く')
    r = lambda v: [round(float(x), 4) for x in np.ravel(v)]; SCENE.setdefault('cams', []).append(dict(name=str(name), secs=T, loop=bool(loop), at=[r(k['at']) for k in K], to=[r(k.get('to', (0, 0, 0))) for k in K], fov=[r(k.get('fov', 50.))[0] for k in K], focus=[r(k['focus']) for k in K] if 'focus' in K[0] else None, blur=[r(k['blur'])[0] for k in K] if 'blur' in K[0] else None, move=None if move is None else [str(x) for x in _flat_(move)], follow=None if follow is None else _nm(follow), shutter=float(shutter)))


def film(name, shots):
    """カットをつないだ映像。shots=[dict(cam='カメラか視点の名前', secs=秒, move='動き'か並び, start=動きの始まる秒, speed=速さの倍率, text='字幕', fade=前のカットと重なる秒),…]"""
    L = []
    for s in shots: s = dict(s); L.append(dict(cam=s.get('cam'), secs=float(s.get('secs') or 0), move=None if s.get('move') is None else [str(x) for x in _flat_(s['move'])], start=float(s.get('start', 0)), speed=float(s.get('speed', 1)), text=str(s.get('text', '')), fade=float(s.get('fade', 0))))
    SCENE.setdefault('films', []).append(dict(name=str(name), shots=L))


# ---- 向こうが透けるガラス ----
def clear_glass(color='#ffffff', rough=0., ior=1.45, thick=.02):
    """向こうが、ゆがんで透ける本物のガラスや水。rough=すりガラス0〜1 ior=曲がり方(水1.33 ガラス1.45 ダイヤ2.4) thick=厚みm"""
    k = f'see|{color}|{rough}|{ior}|{thick}'
    if k in _M: return _M[k]
    q = _mat(mat('plain', color, rough=max(.02, rough), metal=0)).copy(); q.name = 'see_' + _hash(k)[:8]; q['see'] = 1.; q['ior'] = float(ior); q['thick'] = float(thick); q['see_rough'] = float(rough); q['tint'] = list(map(float, _lin(_hex(color)))); q['size'] = 1.; q['grain'] = 0; _M[k] = q; return q


_matpost0 = _matpost
def _matpost(path='/out/model.glb'):
    _matpost0(path); M = {m.name: m for m in bpy.data.materials if m.get('see')}
    if not M: return
    b = open(path, 'rb').read(); n = int.from_bytes(b[12:16], 'little'); j = json.loads(b[20:20 + n]); used = set(j.get('extensionsUsed', []))
    for m in j.get('materials', []):
        q = M.get(m.get('name'))
        if not q: continue
        t = list(q['tint']); m['pbrMetallicRoughness'] = {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': float(q['see_rough'])}; m.pop('normalTexture', None); m.pop('alphaMode', None); m['doubleSided'] = False; e = m.setdefault('extensions', {}); e['KHR_materials_transmission'] = {'transmissionFactor': 1}; e['KHR_materials_ior'] = {'ior': float(q['ior'])}; e['KHR_materials_volume'] = {'thicknessFactor': float(q['thick']), 'attenuationDistance': max(.02, float(q['thick']) * 4), 'attenuationColor': [max(.001, x) for x in t]}; used |= {'KHR_materials_transmission', 'KHR_materials_ior', 'KHR_materials_volume'}
    j['extensionsUsed'] = sorted(used); h = json.dumps(j, ensure_ascii=False, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); r = b[20 + n:]
    with open(path, 'wb') as f: f.write(b[:8] + (20 + len(h) + len(r)).to_bytes(4, 'little') + len(h).to_bytes(4, 'little') + b'JSON' + h + r)


# ---- 関節の動く範囲 ----
_rig0 = rig
def rig(name, chains, parts=None, center=None, rigid=None, blend=.35, limits=None):
    r = _rig0(name, chains, parts, center, rigid, blend); ch = _GR[r]['ch']; L = {}
    for k, v in (limits or {}).items():
        ids = [k] if k in _GR[r]['names'] else [_GR[r]['names'][i] for i in ch[k][0]] if k in ch else None
        if ids is None: raise ValueError(f'rig の limits: 骨「{k}」はない。' + ' '.join(_GR[r]['names']))
        a = np.array([tuple(q) if isinstance(q, (tuple, list)) else (-abs(q), abs(q)) for q in (v if isinstance(v, (tuple, list)) and len(v) == 3 else [v] * 3)], float); [L.__setitem__(i, a) for i in ids]
    _GR[r]['lim'] = L; return r


rig.__doc__ = _rig0.__doc__
_CV0 = None
API.update(loopcut=loopcut, single=single, remesh=remesh, repair=repair, check=check, unwrap=unwrap, lowpoly=lowpoly, shatter=shatter, morph=morph, cloth=cloth, particles=particles, drop=drop, camera=camera, film=film, clear_glass=clear_glass, rig=rig)
