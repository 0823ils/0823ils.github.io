# ---- いろいろな部品で使う、小さな道具 ----


class NeedFile(Exception): pass


def _need(path, key):
    if not os.path.exists(path): raise NeedFile(key)
    return path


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


def _raw(name, V, F, m, UV=None, nrm=None, smooth=True):
    """V はBlender座標。F は四角(同じ番号が続けば三角)。UV は面の角ごと"""
    used = np.unique(F); mp = np.full(len(V), -1); mp[used] = np.arange(len(used)); V, F = V[used], mp[F]; tri = F[:, 3] == F[:, 0]; fs = [tuple(int(x) for x in (f[:3] if t else f)) for f, t in zip(F, tri)]
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], fs); me.materials.append(_mat(m)); me['uv'] = 'keep' if UV is not None else 'box'; me['smooth'] = -1.
    if UV is not None: me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.concatenate([u[:3] if t else u for u, t in zip(UV, tri)]).astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.update()
    if nrm is not None: me.normals_split_custom_set_from_vertices(nrm[used].tolist())
    return me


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


def _toon(color, key=None):
    c = _hex(color); k = 'toon' + ''.join('%02x' % int(x * 255) for x in c)
    if k in _M: return _M[k]
    m = bpy.data.materials.new(k); p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); p.inputs['Base Color'].default_value = (*_lin(c), 1); p.inputs['Roughness'].default_value = .9; m['size'] = 1.; m['grain'] = 0; _M[k] = m; return m


def _curve(xs, ys, x):   # なめらかな折れ線
    xs, ys = np.array(xs, float), np.array(ys, float); i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2); h = xs[1:] - xs[:-1]; d = (ys[1:] - ys[:-1]) / h; m = np.concatenate([[d[0]], np.where(d[1:] * d[:-1] > 0, 2 * d[1:] * d[:-1] / (d[1:] + d[:-1] + 1e-12), 0), [d[-1]]])
    t = (x - xs[i]) / h[i]; return ys[i] * (1 + 2 * t) * (1 - t) ** 2 + h[i] * m[i] * t * (1 - t) ** 2 + ys[i + 1] * t * t * (3 - 2 * t) + h[i] * m[i + 1] * t * t * (t - 1)


def clay(name, parts, blend=.04, res=70, mat=None, at=(0, 0, 0), rot=0, colors=None, fur=0., toon=False, _bake_fur=True, taper=None):
    """parts=[(点1, 半径1, 点2, 半径2[, 色]), ...] を粘土のようにつなげる。生き物、木の幹、なめらかな物に"""
    P = [(np.array(p[0], float), float(p[1]), np.array(p[2], float), float(p[3]), p[4] if len(p) > 4 else None) for p in parts]; lo = np.min([np.minimum(a - r, b - s) for a, r, b, s, _ in P], 0) - blend; hi = np.max([np.maximum(a + r, b + s) for a, r, b, s, _ in P], 0) + blend; h = (hi - lo).max() / res; lo -= h * 1.5; n = np.ceil((hi - lo) / h).astype(int) + 3
    g = np.stack(np.meshgrid(*[lo[i] + h * np.arange(n[i]) for i in range(3)], indexing='ij'), -1).astype(np.float32); D = np.full(g.shape[:3], 9., np.float32)
    bl_ = [float(p[5]) if len(p) > 5 else blend for p in parts]
    def sd(X, a, r, b, s): ab = b - a; t = np.clip(((X - a) @ ab) / max(ab @ ab, 1e-9), 0, 1); return np.linalg.norm(X - a - t[..., None] * ab, axis=-1) - (r + (s - r) * t)
    for (a, r, b, s, _), bq in zip(P, bl_):   # 近くだけ計算する
        l_, h_ = np.minimum(a - r, b - s) - blend * 2.5 - h * 2, np.maximum(a + r, b + s) + blend * 2.5 + h * 2; i0 = np.clip(((l_ - lo) / h).astype(int), 0, n); i1 = np.clip(((h_ - lo) / h).astype(int) + 2, 0, n); sl = tuple(slice(i0[i], i1[i]) for i in range(3)); d = sd(g[sl], a, r, b, s); e = D[sl]; k = np.maximum(bq - np.abs(d - e), 0) / bq; D[sl] = np.minimum(d, e) - k * k * bq * .25
    S = D < 0; c = np.stack([S[x: S.shape[0] - 1 + x, y: S.shape[1] - 1 + y, z: S.shape[2] - 1 + z] for x in (0, 1) for y in (0, 1) for z in (0, 1)]); act = c.any(0) & ~c.all(0); ci = np.argwhere(act); idx = np.full(act.shape, -1); idx[act] = np.arange(len(ci)); acc = np.zeros((len(ci), 3)); cnt = np.zeros(len(ci)); cr = np.array([(x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1)])
    val = np.stack([D[tuple((ci + q).T)] for q in cr], 1)
    for i in range(8):
        for ax in range(3):
            if cr[i][ax]: continue
            j = i + (4, 2, 1)[ax]; m = (val[:, i] < 0) != (val[:, j] < 0); t = val[:, i] / np.where(m, val[:, i] - val[:, j], 1); q = np.repeat(cr[i][None].astype(float), len(ci), 0); q[:, ax] += t; acc[m] += q[m]; cnt[m] += 1
    V = lo + (ci + acc / np.maximum(cnt, 1)[:, None]) * h; F = []
    for ax in range(3):
        o1, o2 = [(1, 2), (2, 0), (0, 1)][ax]; d = np.eye(3, dtype=int); A = S[tuple(slice(0, S.shape[i] - (i == ax)) for i in range(3))]; B = S[tuple(slice(int(i == ax), None) for i in range(3))]; e = np.argwhere(A != B); e = e[(e[:, o1] > 0) & (e[:, o2] > 0)]; ins = S[tuple(e.T)]; f = np.stack([idx[tuple((e - a_ * d[o1] - b_ * d[o2]).T)] for a_, b_ in ((0, 0), (1, 0), (1, 1), (0, 1))], 1); f = np.where(ins[:, None], f[:, ::1], f[:, ::-1]); F.append(f)
    F = np.concatenate(F); F = F[(F >= 0).all(1)]; V = _smooth(V, F, 2, None, .5); N = _normals(V, F); 
    if ((V - V.mean(0)) * N).sum() < 0: F = F[:, ::-1]; N = -N
    col = np.ones((len(V), 3))
    if any(p[4] for p in P):
        W = np.stack([np.exp(-np.clip(sd(V, a, r, b, s), -.5, 9) / (blend * .22 + 1e-6)) for a, r, b, s, _ in P], 1); W /= W.sum(1, keepdims=True); col = W @ np.stack([_hex(p[4] or '#cccccc') for p in P])
    if colors: col = np.clip(colors(V, N, col), 0, 1)
    vc = bool(colors) or any(p[4] for p in P); m = _vcol(toon) if vc else _mat(mat); me = _raw(name, V, F, m); me['uv'] = 'box' if not vc else 'keep'; objs = [_add(name, me)]
    if vc: _setcol(me, col)
    if fur > 0 and not toon: objs.append(_fur(name + '_毛', V, F, N, col, fur))
    if len(objs) > 1: o = join(name, objs)
    else: o = objs[0]
    o.location = at; o.rotation_euler = (0, 0, math.radians(rot)); return o


def _setcol(me, col):
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([_lin(np.asarray(col)), np.ones((len(col), 1))], 1).astype(np.float32).ravel())


def _vcol(toon=False, alpha=None):
    k = ('toonv' if toon else 'fur' if alpha is not None else 'vcol')
    if k in _M: return _M[k]
    if alpha is not None: m = _matimg(k, alpha[..., None] * .0 + 1. * np.repeat(alpha[..., 1:2], 3, 2) if False else np.repeat(alpha[..., 1:2], 3, 2).astype(np.float32), rough=.8, alpha=alpha[..., 0])
    else: m = bpy.data.materials.new(k); m['size'] = 1.; m['grain'] = 0
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); p.inputs['Roughness'].default_value = .75
    if alpha is None: p.inputs['Base Color'].default_value = (1, 1, 1, 1)
    _M[k] = m; return m


def _furmat(c, al):
    k = 'fur' + ''.join('%02x' % int(np.clip(x, 0, 1) * 255) for x in c)
    if k in _M: return _M[k]
    if 'furimg' not in _M: _M['furimg'] = _matimg('fur0', np.repeat(al[..., 1:2], 3, 2).astype(np.float32), rough=.8, alpha=al[..., 0])
    m = _M['furimg'].copy(); m.name = k; nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); src = p.inputs['Base Color'].links[0].from_socket; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; nt.links.new(src, mx.inputs[6]); mx.inputs[7].default_value = (*_lin(np.clip(np.asarray(c, float) * 1.12, 0, 1)), 1); nt.links.new(mx.outputs[2], p.inputs['Base Color']); _M[k] = m; return m


def _fur(name, V, F, N, col, ln, cnt=None):
    q = _RNG(5); a = np.linalg.norm(np.cross(V[F[:, 2]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 1]]), axis=1); m = cnt or int(np.clip(a.sum() / (ln * ln * .16), 2200, 7500)); i = q.choice(len(F), m, p=a / a.sum()); u, v = q.random(m)[:, None], q.random(m)[:, None]; f = F[i]; lp = lambda X: (X[f[:, 0]] * (1 - u) + X[f[:, 1]] * u) * (1 - v) + (X[f[:, 3]] * (1 - u) + X[f[:, 2]] * u) * v
    p, n, c = lp(V), _norm(lp(N)), lp(col); flow = _norm(np.array([0, 1., -.55]) - n * (n @ np.array([0, 1., -.55]))[:, None]); d = _norm(n * .42 + flow + q.standard_normal((m, 3)) * .16); L = [p - n * ln * .1]
    for k in range(3): L.append(L[-1] + _norm(d + np.array([0, 0, -.12 * k]) - n * .1 * k) * ln / 3 * q.uniform(.75, 1.2, m)[:, None])
    L = np.stack(L, 1); t = _norm(np.gradient(L, axis=1)); sd = _norm(np.cross(t, n[:, None])); w = ln * .36 * np.array([.8, 1, .8, .3]); X = np.stack([L - sd * w[None, :, None], L + sd * w[None, :, None]], 2).reshape(-1, 3); b = (np.arange(m)[:, None] * 4 + np.arange(3)) * 2; Fq = np.stack([b, b + 1, b + 3, b + 2], -1).reshape(-1, 4); v0 = np.arange(3) / 3; g = q.integers(0, 4, m)[:, None] * .25; z = 0 * v0
    UV = np.stack([np.stack([g + .01 + z, g * 0 + v0], -1), np.stack([g + .24 + z, g * 0 + v0], -1), np.stack([g + .24 + z, g * 0 + v0 + 1 / 3], -1), np.stack([g + .01 + z, g * 0 + v0 + 1 / 3], -1)], 2).reshape(-1, 4, 2)
    if 'fur' not in _M:
        nn = 256; r = _RNG(3); al = np.zeros((nn, nn, 2), np.float32); al[..., 1] = .8; vv = np.arange(nn) / nn
        for gg in range(4):
            for _ in range(15):
                x0 = (gg + .5) * 64 + r.uniform(-26, 26); en = r.uniform(.6, 1.02); sh = r.uniform(.72, 1.2); wd = r.uniform(1.4, 3.2); x = x0 + r.uniform(-4, 4) * vv ** 2
                for yy in range(int(nn * min(en, 1))): h_ = wd * (1 - vv[yy] / en) ** .6 + .3; x1, x2 = int(max(gg * 64, x[yy] - h_)), int(min(gg * 64 + 63, x[yy] + h_)) + 1; al[yy, x1:x2, 0] = 1; al[yy, x1:x2, 1] = min(1, sh * (.68 + .35 * vv[yy]))
        _M['fur'] = al
    al = _M['fur']; ci = c[q.integers(0, m, 1)]   # 毛の色を8色にまとめる
    for _ in range(7): d2 = ((c[:, None] - ci[None]) ** 2).sum(2).min(1); ci = np.concatenate([ci, c[d2.argmax()][None]]) if d2.max() > .002 else ci
    for _ in range(6): lb = ((c[:, None] - ci[None]) ** 2).sum(2).argmin(1); ci = np.stack([c[lb == i].mean(0) if (lb == i).any() else ci[i] for i in range(len(ci))])
    lb = ((np.clip(c * q.uniform(.9, 1.1, m)[:, None], 0, 1)[:, None] - ci[None]) ** 2).sum(2).argmin(1); me = _raw(name, X, Fq, _furmat(ci[0], al), UV, np.repeat(_norm(n * .8 + t[:, 1] * .2)[:, None], 8, 1).reshape(-1, 3)); [me.materials.append(_furmat(x, al)) for x in ci[1:]]; me.polygons.foreach_set('material_index', np.repeat(lb, 3).astype(np.int32)); return _add(name, me)


def _peteye(color, slit, toon):
    key = ('toon' if toon else '') + 'pet' + str(color) + str(slit)
    if key in _M: return _M[key]
    n = 256; v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n - .5; r = np.hypot(u, v) * 2 / .98; c = _hex(color); im = np.repeat((c * (.9 if slit else 1.25))[None], n * n, 0).reshape(n, n, 3) * (1.15 - np.clip(r / .62, 0, 1)[..., None] * .5); im = np.where((r > .62)[..., None], .03, im); p = np.hypot(u * (3.2 if slit else 1), v) * 2 < (.27 if slit or toon else .26); im = np.where(p[..., None], .01, im)
    if not toon: hl = np.clip((.050 - np.hypot(u + .075, v - .085)) / .010, 0, 1)[..., None]; im = im * (1 - hl) + hl
    if toon: hl = np.hypot(u + .07, v - .08) < .045; im = np.where(hl[..., None], 1., im); hl = np.hypot(u - .06, v + .08) < .02; im = np.where(hl[..., None], 1., im)
    return _matimg(key, np.clip(im, 0, 1).astype(np.float32), rough=.05 if not toon else .9)


API.update(clay=clay, toon=_toon)
