# ===== 建物: 本物の穴のあいた壁、窓、戸、屋根、手すり。組み合わせて家やビルにする =====
_bn = [0]
def _u(n): _bn[0] += 1; return f'{n}{_bn[0]}'
def _rz(t): c, s = math.cos(math.radians(t)), math.sin(math.radians(t)); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]])


def facade(name, width, height, holes=(), at=(0, 0, 0), rot=0, mat=None, depth=.24, top=None):
    """穴のあいた壁。中心の下が at、外側は手前(-y)、rot で向き(90=右の面 180=裏 270=左)。holes=[(中心x, 下の高さ, 幅, 高さ),…] か、5番目に 'arch' で上が丸い穴。top=lambda x: 高さ で三角の壁などにも"""
    hs = [(float(h[0]) - h[2] / 2, float(h[1]), float(h[0]) + h[2] / 2, float(h[1]) + h[3], len(h) > 4 and h[4] == 'arch') for h in holes]; X = sorted({-width / 2, width / 2, *[v for h in hs for v in (h[0], h[2])]}); 
    if top: X = sorted({*X, *np.linspace(-width / 2, width / 2, 25).tolist(), 0.})
    X = [x for i, x in enumerate(X) if i == 0 or x - X[i - 1] > 1e-5]; Z = sorted({0., height, *[v for h in hs for v in (h[1], h[3]) if v < height]}); V, F = [], []
    def quad(*p): i = len(V); V.extend(p); F.append(list(range(i, i + len(p))))
    for x0, x1 in zip(X[:-1], X[1:]):
        t0, t1 = (top(x0), top(x1)) if top else (height, height); xm = (x0 + x1) / 2
        for z0, z1 in zip(Z[:-1], Z[1:]):
            if any(h[0] < xm < h[2] and h[1] < (z0 + z1) / 2 < h[3] for h in hs): continue
            a, b, c, d = z0, z0, min(z1, t1) if z1 < height or not top else t1, min(z1, t0) if z1 < height or not top else t0
            if c <= a and d <= a: continue
            quad((x0, 0, a), (x1, 0, b), (x1, 0, max(c, a)), (x0, 0, max(d, a))); quad((x1, depth, b), (x0, depth, a), (x0, depth, max(d, a)), (x1, depth, max(c, a)))
        quad((x0, 0, t0), (x1, 0, t1), (x1, depth, t1), (x0, depth, t0))
    for x0, z0, x1, z1, ar in hs:
        z0 = max(z0, 0)
        if not ar: quad((x0, 0, z0), (x0, 0, z1), (x0, depth, z1), (x0, depth, z0)); quad((x1, 0, z1), (x1, 0, z0), (x1, depth, z0), (x1, depth, z1)); quad((x0, 0, z1), (x1, 0, z1), (x1, depth, z1), (x0, depth, z1))
        else:
            r = (x1 - x0) / 2; zc = z1 - r; g = np.linspace(math.pi, 0, 17); P = [((x0 + x1) / 2 + r * math.cos(t), zc + r * math.sin(t)) for t in g]; quad((x0, 0, z0), (x0, 0, zc), (x0, depth, zc), (x0, depth, z0)); quad((x1, 0, zc), (x1, 0, z0), (x1, depth, z0), (x1, depth, zc))
            for (a, b), (c, d) in zip(P[:-1], P[1:]): quad((a, 0, b), (c, 0, d), (c, depth, d), (a, depth, b)); quad((a, 0, b), (a, 0, z1), (c, 0, z1), (c, 0, d)); quad((c, depth, d), (c, depth, z1), (a, depth, z1), (a, depth, b))
        if z0 > 0: quad((x1, 0, z0), (x0, 0, z0), (x0, depth, z0), (x1, depth, z0))
    return mesh(name, V, F, at, mat, (0, 0, rot), smooth=20)


def _glass(tint='#5b7a86', night=False): return mat('glass', tint, rough=.04, alpha=.42)
def _mirror(tint='#35505f'): return mat('plain', _mul(tint, 1.75), rough=.06, metal=.45)


def window(name='窓', w=1.2, h=1.3, kind='slide', frame='#2a2c30', depth=.24, sill=None, curtain=None, light=0., glass=None, trim=None, shutter=None, box_=None):
    """窓の一式を1つの物にして返す。穴の中心の下が原点、外側が-y。kind=slide(引きちがい) grid(格子) tall(縦2段) fix(はめごろし) arch(上が丸い) lattice(和風の細い格子) shoji。sill=窓台の色、trim=まわりの飾り枠の色、shutter=よろい戸の色、curtain=カーテンの色、light=明かり0〜1"""
    o = []; fm = frame if isinstance(frame, bpy.types.Material) else mat('plain', frame, rough=.42, metal=.25); g = glass or _glass(); y = depth * .42; t = min(.055, w * .06); B = lambda s, a, m=fm, r=(0, 0, 0): o.append(box(_u('w'), s, a, m, r, .004)); ar = kind == 'arch'; r = w / 2; hh = h - r if ar else h
    B((t, .07, hh), (-w / 2 + t / 2, y, 0)); B((t, .07, hh), (w / 2 - t / 2, y, 0)); B((w - 2 * t, .07, t), (0, y, 0))
    if ar: o.append(tube(_u('w'), [((r - t / 2) * math.cos(a), y, hh + (r - t / 2) * math.sin(a)) for a in np.linspace(0, math.pi, 15)], t * .55, fm, 6)); o.append(mesh(_u('g'), [(0, y, 0), *[(r * math.cos(a), y, hh + r * math.sin(a)) for a in np.linspace(0, math.pi, 17)], (-w / 2, y, 0), (w / 2, y, 0)], [[0, i, i + 1] for i in range(1, 17)] + [[0, 17, 18], [0, 19, 1]], (0, 0, 0), g))
    else: B((w - 2 * t, .07, t), (0, y, h - t)); B((w - t, .012, h - t), (0, y + .012, t / 2), g)
    n = max(2, round(w / .9))
    if kind == 'slide': [B((t * .9, .05, h - 2 * t), (-w / 2 + w * i / n, y - (.02 if i % 2 else -.02), t)) for i in range(1, n)]
    if kind in ('grid', 'arch', 'tall'):
        nx, nz = {'grid': (max(2, round(w / .42)), max(2, round(h / .45))), 'arch': (2, max(2, round(hh / .5))), 'tall': (2 if w > .75 else 1, 2)}[kind]; m = t * (.5 if kind == 'grid' else .7)
        [B((m, .045, hh - t), (-w / 2 + w * i / nx, y, t / 2)) for i in range(1, nx)]; [B((w - 2 * t, .045, m), (0, y, hh * i / nz - m / 2)) for i in range(1, nz + (1 if ar else 0))]
        if ar: [o.append(tube(_u('w'), [(0, y, hh), (r * .97 * math.cos(a), y, hh + r * .97 * math.sin(a))], m * .45, fm, 6)) for a in (math.pi * .25, math.pi * .5, math.pi * .75)]
    if kind == 'lattice': nn = max(5, round(w / .085)); [B((.026, .04, h - t), (-w / 2 + w * i / nn, y - .075, t / 2)) for i in range(1, nn)]; [B((w - t, .025, .03), (0, y - .06, h * k)) for k in (.25, .5, .75)]
    if kind == 'shoji':
        o.append(box(_u('w'), (w - t, .01, h - t), (0, y + .05, t / 2), mat('plain', '#fbf4e2', rough=.9, glow=.25 + light * 2.), bevel=0)); nx, nz = max(4, round(w / .24)), max(4, round(h / .24)); [B((.016 if i % (nx // 2 or 1) else .045, .03, h - t), (-w / 2 + w * i / nx, y + .03, t / 2)) for i in range(1, nx)]; [B((w - t, .03, .016), (0, y + .03, h * i / nz)) for i in range(1, nz)]
    if sill: B((w + .16, .14 + y * .4, .05), (0, -.05 + y * .2, -.05), _mat(sill))
    if trim:
        tm = _mat(trim); q = .11; B((q, .06, hh + (0 if ar else q)), (-w / 2 - q / 2, -.02, 0), tm); B((q, .06, hh + (0 if ar else q)), (w / 2 + q / 2, -.02, 0), tm)
        if ar: o.append(sweep(_u('w'), [(-q / 2, -.03), (q / 2, -.03), (q / 2, .03), (-q / 2, .03)], [((r + q / 2) * math.cos(a), -.02, hh + (r + q / 2) * math.sin(a)) for a in np.linspace(0, math.pi, 13)], tm)); B((.14, .10, .24), (0, -.03, h + .0), tm)
        else: B((w + 2 * q + .08, .09, q), (0, -.03, h), tm)
    if shutter:
        sm = mat('painted', shutter, wear=.15); sw = min(w * .5, .6)
        for s in (1, -1):
            cx = s * (w / 2 + (.11 if trim else 0) + sw / 2 + .02); [B((.05, .035, hh), (cx + k * (sw / 2 - .025), -.03, 0), sm) for k in (1, -1)]; [B((sw - .1, .035, .06), (cx, -.03, z), sm) for z in (0, hh / 2 - .03, hh - .06)]; ns = int(hh / .075); [B((sw - .09, .012, .062), (cx, -.03, .05 + (hh - .1) * k / ns), sm, (28, 0, 0)) for k in range(ns)]
    if box_:
        B((w * .92, .2, .16), (0, -.13, -.20), mat('wood', '#7a5236')); q = _RNG(int(w * 100)); fl = [mat('plain', c, rough=.8) for c in (box_ if isinstance(box_, (list, tuple)) else (box_, '#f7f1ea', '#e8c23c'))]; lf = mat('plain', '#4f7a35', rough=.8)
        for i in range(int(w * 26)): x, yy, z = q.uniform(-w * .42, w * .42), -.13 + q.uniform(-.09, .07), -.03 + q.uniform(0, .10); o.append(ball(_u('f'), (.045, .04, .04), (x, yy, z - .04), lf, detail=1)); q.random() < .6 and o.append(ball(_u('f'), .026, (x, yy - .03, z + .02), fl[i % len(fl)], detail=1))
    if curtain:
        cm = mat('fabric', curtain); 
        for s in (1, -1):
            x0, x1 = (w / 2 - .02, w * .24) if s > 0 else (-w / 2 + .02, -w * .24); N = 14; P = [(x0 + (x1 - x0) * i / N, depth + .10 + .025 * (i % 2), z) for z in (.02, h - .03) for i in range(N + 1)]; o.append(mesh(_u('c'), P, [[i, i + 1, i + N + 2, i + N + 1] for i in range(N)], (0, 0, 0), cm))
    if light: o.append(box(_u('l'), (w, .02, h), (0, depth + .55, 0), mat('plain', '#ffd9a0', glow=1.2 * light), bevel=0))
    return join(name, o)


def door(name='ドア', w=.95, h=2.15, kind='wood', color='#6b4428', frame='#2a2c30', depth=.24, light=True):
    """戸の一式。kind=wood(板) panel(洋風) glass(ガラス) auto(自動ドア) lattice(和風の引き戸) shutter(シャッター)。原点は穴の中心の下、外側が-y"""
    o = []; fm = mat('plain', frame, rough=.42, metal=.25); y = depth * .5; B = lambda s, a, m=fm, r=(0, 0, 0), bv=.004: o.append(box(_u('d'), s, a, m, r, bv)); t = .06; me = mat('metal', '#c9ccd0', rough=.25)
    [B((t, .12, h), (s * (w / 2 - t / 2), y, 0)) for s in (1, -1)]; B((w, .12, t), (0, y, h - t)); W, H = w - 2 * t, h - t
    if kind == 'wood': m = mat('wood', color); n = max(4, round(W / .16)); [B((W / n - .006, .05, H - .01), (-W / 2 + W * (i + .5) / n, y, .01), m) for i in range(n)]; B((.03, .05, .9), (W * .38, y - .07, .75), me); [B((.03, .05, .03), (W * .38, y - .045, z), me) for z in (.8, 1.58)]
    if kind == 'panel':
        m = mat('painted', color, wear=.05); B((W, .05, H), (0, y, 0), m)
        for i in range(2):
            for z0, z1 in ((.12, .42), (.47, .80), (.84, .95)): pw = W * .36; x = (-1 if i else 1) * W * .23; B((pw, .02, H * (z1 - z0)), (x, y - .030, H * z0), m, bv=.012); B((pw - .07, .02, H * (z1 - z0) - .07), (x, y - .040, H * z0 + .035), m, bv=.012)
        o.append(ball(_u('d'), .035, (W * .40, y - .08, H * .45), mat('metal', '#c9a24a', rough=.25)))
    if kind in ('glass', 'auto'): n = 1 if kind == 'glass' and w < 1.3 else 2; [(B((W / n - .02, .014, H - .02), (-W / 2 + W * (i + .5) / n, y, .01), _glass()), [B((.045, .045, H), (-W / 2 + W * i / n + k, y, 0)) for k in (.022, W / n - .022)], B((W / n, .045, .08), (-W / 2 + W * (i + .5) / n, y, 0)), B((W / n, .045, .05), (-W / 2 + W * (i + .5) / n, y, H - .05))) for i in range(n)]; [B((.03, .03, .7), (s * .10 if n > 1 else W * .4, y - .06, .8), me) for s in ((1, -1) if n > 1 else (1,))]
    if kind == 'lattice': m = mat('wood', color); [(B((.05, .035, H), (-W / 2 + W * i / 2 + k, y + (.02 if i else -.02), 0), m)) for i in range(2) for k in (.025, W / 2 - .025)]; nn = round(W / .075); [B((.022, .03, H * .70), (-W / 2 + W * i / nn, y, H * .28), m) for i in range(1, nn)]; B((W, .02, H * .28), (0, y, 0), m); B((W, .01, H * .7), (0, y + .035, H * .28), mat('plain', '#fbf4e2', rough=.9, glow=.5)); B((W, .05, .05), (0, y, H * .28), m)
    if kind == 'shutter': m = mat('painted', color, wear=.25); n = round(H / .09); [B((W, .03, H / n * .92), (0, y, H * i / n), m, bv=.012) for i in range(n)]
    return join(name, o)


def rail(name, points, h=1.05, kind='bar', color='#2a2c30', close=False):
    """手すりや柵。points をつなぐ。kind=bar(たて格子) glass(ガラス) wall(壁) wood(木の柵) iron(かざり)"""
    o = []; m = mat('plain', color, rough=.4, metal=.4) if kind != 'wood' else mat('wood', color if color != '#2a2c30' else '#8a6240'); P = [np.array(p, float) for p in points]; P = P + [P[0]] if close else P
    for a, b in zip(P[:-1], P[1:]):
        d = b - a; L = float(np.hypot(d[0], d[1])); an = math.degrees(math.atan2(d[1], d[0])); c = lambda t, z: tuple(a + d * t + (0, 0, z)); ln = lambda z, r: o.append(tube(_u('r'), [c(0, z), c(1, z)], r, m, 6))
        if kind == 'wall': o.append(box(_u('r'), (L, .12, h), c(.5, 0), _mat(color) if isinstance(color, str) and color[0] != '#' else mat('plaster', color), (0, 0, an))); continue
        ln(h, .025 if kind != 'wood' else .04); ln(.08 if kind != 'wood' else h * .45, .015 if kind != 'wood' else .035)
        if kind == 'glass': o.append(box(_u('r'), (L - .04, .014, h - .16), c(.5, .10), _glass('#a9c4cc'), (0, 0, an), 0)); n = max(1, round(L / 1.2))
        else: n = max(1, round(L / {'bar': .11, 'iron': .13, 'wood': 1.4}[kind]))
        r = {'bar': .008, 'iron': .009, 'wood': .05, 'glass': .02}[kind]; p0 = tube(_u('r'), [(0, 0, 0), (0, 0, h)], r, m, 6); o += copies(p0, [c(i / n, 0) for i in range(n + 1)])
        if kind == 'iron': b0 = tube(_u('r'), [(.045 * math.cos(t), 0, h * .5 + .045 * math.sin(t)) for t in np.linspace(0, 6.283, 12, endpoint=False)], .006, m, 5, close=True); o += copies(b0, [c((i + .5) / n, 0) for i in range(n)], [(0, 0, an)] * n)
    return join(name, o)


def _sheet3(name, P, th, m):   # P[縦,横,3] の面に、下向きの厚みを付ける
    P = np.array(P, float); r, c = P.shape[:2]; V = np.concatenate([P.reshape(-1, 3), (P - (0, 0, th)).reshape(-1, 3)]); n = r * c; F = []
    for i in range(r - 1):
        for j in range(c - 1): a = i * c + j; F += [[a, a + 1, a + c + 1, a + c], [n + a, n + a + c, n + a + c + 1, n + a + 1]]
    ed = [i * c for i in range(r)][::-1] + list(range(1, c)) + [i * c + c - 1 for i in range(1, r)] + [(r - 1) * c + j for j in range(c - 2, -1, -1)]
    for a, b in zip(ed, ed[1:] + ed[:1]):
        if a != b: F.append([b, a, n + a, n + b])
    return mesh(name, V.tolist(), F, (0, 0, 0), m, smooth=30)


def roof(name, w, d, z=0., kind='gable', h=None, over=.55, color=None, tile=None, at=(0, 0), curve=0., ends=None, gutter=True, axis='x'):
    """屋根。w,d は壁の外側の大きさ、over=のき。kind=gable(切り妻) hip(寄せ棟) kawara(和風のかわら、のき先が反る) flat(陸屋根) shed(片流れ) mansard。color=屋根の色、h=高さ、ends=妻の壁の色や質感。axis='y' で棟を奥行き方向に"""
    if axis == 'y': o = roof(name, d, w, z, kind, h, over, color, tile, (0, 0), curve, ends, gutter); o.rotation_euler = (0, 0, math.radians(90)); o.location = (at[0], at[1], 0); bpy.context.view_layer.update(); return join(name, [o])
    k = kind; jp = k == 'kawara'; col = color or {'kawara': '#4a5058', 'flat': '#a9aba8'}.get(k, '#5b4a44'); m = tile if isinstance(tile, bpy.types.Material) else mat('roof', col, size=1.1 if jp else .9); o = []; h = h or {'gable': d * .42, 'hip': d * .30, 'kawara': d * .34, 'flat': .45, 'shed': d * .20, 'mansard': 2.4}[k]; W, D = w / 2 + over, d / 2 + over; fas = mat('painted' if not jp else 'wood', '#f0ece2' if not jp else '#5a3f2c'); X0, Y0 = at; B = lambda s, a, m_, r=(0, 0, 0), bv=.01: o.append(box(_u('y'), s, a, m_, r, bv))
    if k == 'flat':
        wm = ends or mat('plaster', '#e9e7e1'); wm = _mat(wm); B((w, d, .12), (0, 0, z), mat('concrete', col)); [B((w + .06, .2, h), (0, s * (d / 2 - .07), z), wm) for s in (1, -1)]; [B((.2, d - .3, h), (s * (w / 2 - .07), 0, z), wm) for s in (1, -1)]; cp = mat('plain', '#8d9194', rough=.4, metal=.5); [B((w + .16, .3, .05), (0, s * (d / 2 - .07), z + h), cp) for s in (1, -1)]; [B((.3, d - .3, .05), (s * (w / 2 - .07), 0, z + h), cp) for s in (1, -1)]; r_ = join(name, o); r_.location = (X0, Y0, 0); return r_
    if k == 'shed':
        zf = lambda y: z + h * (y + d / 2) / d; o.append(_sheet3(_u('y'), [[(x, y, zf(y) + .16) for x in np.linspace(-W, W, 3)] for y in (-D, D)], .16, m))
        if ends is not None: [o.append(facade(_u('y'), d, h, (), (s * w / 2, 0, z), 90 * s, _mat(ends), .2, (lambda x, s=s: h * (x * s + d / 2) / d))) for s in (1, -1)]; o.append(facade(_u('y'), w, h, (), (0, d / 2, z), 180, _mat(ends), .2))
        r_ = join(name, o); r_.location = (X0, Y0, 0); return r_
    ez = z - h * over / (d / 2) * (1 if not jp else .35); rl = W if k == 'gable' else max(.02, W - D * (1. if k == 'hip' else .80 if jp else .35)); up = .28 * min(1, w / 8) if jp else 0; cv = curve or (.30 if jp else 0); nv, nu = (10 if cv or up else 2), (25 if up else 2); H = z + h - ez
    prof = lambda v: H * (v - cv * v * (1 - v)); lift = lambda u, v: up * np.abs(2 * u - 1) ** 5 * (1 - v) ** 2
    if k == 'mansard': prof = lambda v: H * (min(1, v / .28) * .82 + max(0, v - .28) / .72 * .18); nv = 8
    vs = np.unique(np.concatenate([np.linspace(0, 1, nv), [.28]])) if k == 'mansard' else np.linspace(0, 1, nv); us = np.linspace(0, 1, nu)
    for s in (1, -1): o.append(_sheet3(_u('y'), [[(s * ((2 * u - 1) * (W + (rl - W) * v)), -s * D * (1 - v), ez + prof(v) + lift(u, v)) for u in us] for v in vs], .10, m))
    if k != 'gable':
        for s in (1, -1): o.append(_sheet3(_u('y'), [[(s * (W + (rl - W) * v), s * (2 * u - 1) * D * (1 - v), ez + prof(v) + lift(u, v)) for u in us] for v in vs], .10, m))
    elif ends is not None: [o.append(facade(_u('y'), d, h, (), (s * (w / 2), 0, z), 90 * s, _mat(ends), .2, lambda x: max(.0, h * (1 - abs(x) / (d / 2)) - .06))) for s in (1, -1)]
    rm = m if not jp else mat('plain', _mul(col, .92), rough=.45); rr = .11 if not jp else .13; zt = ez + prof(1)   # 棟と、のき先
    if jp: B((2 * rl + .3, .26, .22), (0, 0, zt - .04), rm); B((2 * rl + .34, .16, .10), (0, 0, zt + .18), rm)
    o.append(tube(_u('y'), [(-rl - .02, 0, zt + (.32 if jp else .02)), (rl + .02, 0, zt + (.32 if jp else .02))], rr, rm, 10))
    if jp: [(o.append(cyl(_u('y'), .22, .10, (s * (rl + .20), 0, zt + .20), rm, rot=(0, 90, 0), sides=14)), B((.10, .40, .34), (s * (rl + .18), 0, zt - .10), rm)) for s in (1, -1)]
    if k != 'gable':
        for sx in (1, -1):
            for sy in (1, -1): o.append(tube(_u('y'), [(sx * (W + (rl - W) * v), sy * D * (1 - v), ez + prof(v) + lift(1, v) + .03) for v in np.linspace(0, 1, 9 if jp else 6)], rr * .85, rm, 8))
    else:
        L = math.hypot(D, H); an = math.degrees(math.atan2(H, D))
        for sx in (1, -1):
            for sy in (1, -1): B((.05, L, .22), (sx * (W - .01), sy * D / 2, ez + H / 2 - .20), fas, (-sy * an, 0, 0))
    if jp:   # たる木と、のき先の丸がわら
        nr = int(2 * W / .30); r0 = box(_u('y'), (.06, over + .5, .07), (0, 0, 0), fas, bevel=0); q = [(-W + .2 + (2 * W - .4) * i / nr, s * (D - (over + .5) / 2), ez - .185) for i in range(nr + 1) for s in (1, -1)]; o += copies(r0, q); nd = int(2 * D / .30); r1 = box(_u('y'), (over + .5, .06, .07), (0, 0, 0), fas, bevel=0); o += copies(r1, [(s * (W - (over + .5) / 2), -D + .2 + (2 * D - .4) * i / nd, ez - .185) for i in range(nd + 1) for s in (1, -1)])
        c0 = cyl(_u('y'), .055, .06, (0, 0, 0), rm, rot=(90, 0, 0), sides=8, bevel=0); N = int(2 * W / .27); o += copies(c0, [(-W + 2 * W * (i + .5) / N, -s * (D + .02), ez + lift(np.array((i + .5) / N), 0) + .0) for i in range(N) for s in (1, -1)]); c1 = cyl(_u('y'), .055, .06, (0, 0, 0), rm, rot=(0, 90, 0), sides=8, bevel=0); N = int(2 * D / .27); o += copies(c1, [(s * (W - .02), -D + 2 * D * (i + .5) / N, ez + lift(np.array((i + .5) / N), 0) + .0) for i in range(N) for s in (1, -1)])
    elif gutter:
        gm = mat('plain', '#4c4f52', rough=.45, metal=.3); [o.append(tube(_u('y'), [(-W, s * (D + .05), ez - .06), (W, s * (D + .05), ez - .06)], .055, gm, 8)) for s in (1, -1)]
        if k == 'hip': [o.append(tube(_u('y'), [(s * (W + .05), -D, ez - .06), (s * (W + .05), D, ez - .06)], .055, gm, 8)) for s in (1, -1)]
    r_ = join(name, o); r_.location = (X0, Y0, 0); return r_


class _Site:   # 建物1つ分の部品置き場。同じ窓は使い回す
    def __init__(s, name, at, rot): s.n, s.at, s.rot, s.o, s.mod, s.k = name, np.array([*at, 0][:3], float), rot, [], {}, 0
    def add(s, *o): s.o += [x for q in o for x in (q if isinstance(q, list) else [q])]; return o[0]
    def box(s, size, at, m, rot=(0, 0, 0), bevel=.01): return s.add(box(_u(s.n), size, at, _mat(m), rot, bevel))
    def put(s, key, make, p, rot=0): s.mod.setdefault(key, (make, []))[1].append((tuple(p), rot))
    def wall(s, W, D, z, h, side, holes, m, cx=0, cy=0, depth=.24):   # side 0手前 1右 2裏 3左。holes=[(x,z,幅,高さ,種類,作る関数)]
        L, off = ((W, D / 2), (D, W / 2), (W, D / 2), (D, W / 2))[side]; r = side * 90; p = _rz(r) @ np.array([0, -off, z]) + (cx, cy, 0); s.add(facade(_u(s.n + '_壁'), L, h, [(q[0], q[1], q[2], q[3], 'arch' if 'arch' in str(q[4]) else '') for q in holes], p, r, m, depth))
        for x, zb, w, hh, key, mk in holes: s.put((key, round(w, 3), round(hh, 3)), mk, _rz(r) @ np.array([x, -off, z + zb]) + (cx, cy, 0), r)
    def done(s):
        for (make, ps) in s.mod.values(): s.o += copies(make(), [p for p, _ in ps], [(0, 0, r) for _, r in ps])
        bpy.context.view_layer.update(); T = Matrix.Translation(s.at) @ Matrix.Rotation(math.radians(s.rot), 4, 'Z'); by = {}
        for o in s.o: o.matrix_world = T @ o.matrix_basis
        bpy.context.view_layer.update(); out = []
        for i, o in enumerate(s.o): o.name = f'{s.n}_{i}'; out.append(o)
        return out


HOUSES = {
    'modern': dict(wall='#f2f1ed', accent='#8a5f3e', frame='#24262a', roof='flat', base='#8b8d8e'),
    'japanese': dict(wall='#efe8d8', accent='#4a3324', frame='#4a3324', roof='kawara', base='#8d8a84'),
    'normal': dict(wall='#ece5d8', accent='#8d6a52', frame='#3a3633', roof='gable', base='#9a9894'),
    'european': dict(wall='#efe0c4', accent='#6d8a7a', frame='#f6f3ec', roof='gable', base='#a59a88'),
    'cottage': dict(wall='#f3ead9', accent='#5a3d28', frame='#5a3d28', roof='gable', base='#8f867a'),
    'brick': dict(wall='brick', accent='#e9e2d2', frame='#f4f1ea', roof='gable', base='#9a948a'),
}


def house(name='家', w=9., d=7.5, floors=2, style='normal', at=(0, 0, 0), rot=0, wall=None, accent=None, roof_color=None, frame=None, roof_kind=None, light=0., seed=0, garden=True, door_x=None):
    """家を1軒。style=modern japanese normal european cottage brick。w=横幅 d=奥行m floors=階の数。wall accent roof_color frame=色、roof_kind=gable hip kawara flat shed mansard、light=窓の明かり0〜1、garden=足元の植え込みや石。正面は手前(-y)。戻り値は部品の並び"""
    if style not in HOUSES: raise ValueError('家の style は ' + ' '.join(HOUSES))
    q = {**HOUSES[style], **{k: v for k, v in dict(wall=wall, accent=accent, frame=frame, roof=roof_kind).items() if v}}; S = _Site(name, at, rot); R = _RNG(seed + 1); st = style; FH = 2.85 if st != 'modern' else 3.05; gz = .45; W, D = w, d; wm = q['wall'] if isinstance(q['wall'], bpy.types.Material) else mat('brick', '#a4553f') if q['wall'] == 'brick' else mat('plaster', q['wall'], wear=.05); am = mat('wood', q['accent']) if st in ('modern', 'japanese', 'cottage') else mat('painted', q['accent']); fr = q['frame']; bm_ = mat('stone' if st in ('japanese', 'european', 'cottage') else 'concrete', q['base']); H = FH * floors; cur = {'modern': '#dcdad4', 'european': '#f2e6cf', 'cottage': '#f2e6cf'}.get(st, '#e6e2d8')
    S.box((W + .12, D + .12, gz), (0, 0, 0), bm_, bevel=.02); dx = door_x if door_x is not None else (0. if st in ('european', 'brick') else -W * .24 if st != 'japanese' else W * .22)
    def win(k, **a): return lambda w_=0, h_=0: None
    def mkwin(kind, w_, h_, **a): return ('窓' + kind + str(sorted(a.items(), key=str)), lambda: window(_u(name + '_窓'), w_, h_, kind, fr, light=light, **a))
    extra = {'european': dict(sill='#d9cfbc', trim='#f5efe2', shutter=q['accent'], curtain=cur), 'brick': dict(sill='#e4dccb', trim='#eee7d8', curtain=cur), 'cottage': dict(sill='#6b4a32', curtain=cur, box_='#d8486a'), 'normal': dict(sill='#c9c3b8', curtain=cur), 'modern': dict(curtain=cur), 'japanese': {}}[st]; kind = {'european': 'tall', 'brick': 'grid', 'cottage': 'grid', 'normal': 'slide', 'modern': 'fix', 'japanese': 'lattice'}[st]
    def row(L, f, side):   # その面の、その階の穴
        o = []; 
        if st == 'modern':
            if side == 0: ws = [(L * .16, 0. + .05, L * .52, FH - .55)] if f == 0 else [(-L * .20, .55, L * .30, 1.75), (L * .24, .05, L * .36, FH - .60)]
            elif side == 2: ws = [(x, .9, 1.6, 1.3) for x in np.linspace(-L * .3, L * .3, max(2, int(L / 3.2)))]
            else: ws = [(x, .35, .55, 2.1) for x in np.linspace(-L * .28, L * .28, max(2, int(L / 2.6)))]
        elif st == 'japanese':
            if side == 0: ws = [(-L * .20, .06, L * .46, 2.0)] if f == 0 else [(x, .75, 1.7, 1.15) for x in (-L * .25, L * .22)]
            else: ws = [(x, .85, 1.5, 1.15) for x in np.linspace(-L * .26, L * .26, max(1, int(L / 3.4)))]
        else:
            n = max(2, int(L / (2.3 if st in ('european', 'brick') else 2.7))); n += (n % 2 == 0) if st in ('european', 'brick') and side == 0 else 0; ww, wh, zb = {'european': (.95, 1.55, .75), 'brick': (1.05, 1.5, .8), 'cottage': (1.15, 1.05, .95), 'normal': (1.65, 1.15, .95)}[st]; ws = [(x, zb, ww, wh) for x in ((np.arange(n) + .5) / n - .5) * L * .94]
            if st == 'normal' and side == 0 and f == 0: ws = [(L * .20, .08, 2.5, 2.05)]
            if st == 'normal' and side == 0 and f == 1: ws = [(L * .20, .08, 2.5, 2.0), (-L * .24, .95, 1.4, 1.1)]
        for x, zb, w_, h_ in ws:
            if side == 0 and f == 0 and abs(x - dx) < (w_ + 1.35) / 2: continue
            kd = 'shoji' if st == 'japanese' and side == 0 and f == 0 else 'slide' if st == 'modern' and w_ > 2 else kind; ex = dict(extra) if not (st == 'normal' and zb < .2) else dict(curtain=cur); k, mk = mkwin(kd, w_, h_, **ex); o.append((x, zb, w_, h_, k, mk))
        if side == 0 and f == 0: dk = {'european': 'panel', 'brick': 'panel', 'cottage': 'wood', 'normal': 'wood', 'modern': 'wood', 'japanese': 'lattice'}[st]; dw = 1.0 if dk != 'lattice' else 1.75; dc = {'european': q['accent'], 'brick': '#27405a'}.get(st, '#5d3c26' if st != 'cottage' else '#6d8a5a'); o.append((dx, .0, dw, 2.15, '戸', lambda: door(name + '_戸', dw, 2.15, dk, dc, fr)))
        return o
    for f in range(floors):
        z = gz + f * FH; cx, cy, Wf, Df = 0, 0, W, D
        if st == 'modern' and f == floors - 1 and floors > 1: cy, Df = -.45, D + .9   # 張り出した2階
        for side in range(4): S.wall(Wf, Df, z, FH, side, row((Wf, Df)[side % 2], f, side), wm if not (st == 'modern' and f == 0) else mat('plaster', _mul(q['wall'], .93), wear=.1), cx, cy)
        S.box((Wf - .5, Df - .5, .18), (cx, cy, z - .14), mat('parquet', '#b08a60')); S.box((Wf - .5, Df - .5, .06), (cx, cy, z + FH - .22), '#f4f2ee', bevel=0); S.box((Wf - 3.2, .1, FH - .3), (cx, cy + Df * .12, z), '#e8e2d6', bevel=0)
        if st == 'modern' and cy: S.box((Wf + .02, .95, .16), (0, -D / 2 - .45, z - .16), am); S.box((Wf + .04, Df + .04, .12), (cx, cy, z - .02), '#d9d7d1')
        if st in ('european', 'brick') and f: S.box((W + .14, D + .14, .16), (0, 0, z - .08), '#efe7d8' if st == 'european' else '#e6ddcc', bevel=.03)
        if st == 'normal' and f: S.box((W + .05, D + .05, .10), (0, 0, z - .05), mat('painted', q['accent']))
    top = gz + H; rk = q['roof']
    # 柱やかざり
    if st in ('japanese', 'cottage'):
        t = .13; xs = np.linspace(-W / 2, W / 2, max(3, round(W / (1.82 if st == 'japanese' else 1.5)) + 1)); ys = np.linspace(-D / 2, D / 2, max(3, round(D / (1.82 if st == 'japanese' else 1.5)) + 1))
        used = {(sd, f): [(x, w_) for x, zb, w_, *_r in row((W, D)[sd % 2], f, sd)] for sd in range(4) for f in range(floors)}
        for f in range(floors):
            z = gz + f * FH
            for sd in range(4):
                L, off = (W, D / 2) if sd % 2 == 0 else (D, W / 2)
                for x in (xs if sd % 2 == 0 else ys):
                    if any(abs(x - a) < b / 2 + .02 for a, b in used[sd, f]): continue
                    S.box((t, .07, FH), _rz(sd * 90) @ np.array([x, -off - .01, z]), am, (0, 0, sd * 90), .008)
                for zz in (0, FH - t - (.16 if f == floors - 1 else 0)): S.box((L + .1, .08, t), _rz(sd * 90) @ np.array([0, -off - .012, z + zz]), am, (0, 0, sd * 90), .008)
                if st == 'cottage':   # ななめの筋かい
                    for s_ in (1, -1): x = s_ * (L / 2 - .75); p = _rz(sd * 90) @ np.array([x, -off - .008, z + FH / 2]); LL = math.hypot(1.35, FH - .3); a = math.degrees(math.atan2(1.35, FH - .3)); o = S.box((.11, .06, LL), (0, 0, -LL / 2), am, bevel=.006); o.data.transform(Matrix.Translation((0, 0, -LL / 2)) if False else Matrix.Rotation(math.radians(s_ * a), 4, 'Y')) if False else None; o.matrix_basis = Matrix.Translation(p.tolist()) @ Matrix.Rotation(math.radians(sd * 90), 4, 'Z') @ Matrix.Rotation(math.radians(s_ * a), 4, 'Y') @ Matrix.Translation((0, 0, -LL / 2))
    if st in ('european', 'brick'):   # 角の石
        qm = mat('stone', '#ded3bf' if st == 'european' else '#e2dac9')
        for sx in (1, -1):
            for sy in (1, -1): [S.box((.42 if i % 2 else .26, .26 if i % 2 else .42, .26), (sx * (W / 2 - (.17 if i % 2 else .09)), sy * (D / 2 - (.09 if i % 2 else .17)), gz + i * .285), qm, bevel=.015) for i in range(int(H / .285))]
    # 屋根
    rc = roof_color or {'european': '#9a4f38', 'brick': '#4a4d55', 'cottage': '#7a5a3c', 'normal': '#474b52', 'japanese': '#4a5058'}.get(st)
    if rk == 'flat': S.add(roof(name + '_屋根', W + .02, (D + .9 if st == 'modern' and floors > 1 else D) + .02, top, 'flat', .42, color='#9fa19e', at=(0, -.45 if st == 'modern' and floors > 1 else 0), ends=wm))
    else: S.add(roof(name + '_屋根', W, D, top, rk, None if st != 'european' else D * .48, .95 if rk == 'kawara' else .5, rc, ends=wm))
    if st == 'japanese' and floors > 1:   # 1階のひさし
        S.add(_sheet3(name + '_ひさし', [[(x, -D / 2 - y, gz + FH - .05 - y * .32) for x in (-W / 2 - .4, W / 2 + .4)] for y in (1.25, 0)], .08, mat('roof', rc)))
    if st in ('european', 'brick', 'cottage'):   # えんとつ
        zc = top + D * .42 * .62; S.box((.75, .75, 2.1), (W * .28, D * .14, zc - .5), mat('brick', '#9a5a44')); S.box((.92, .92, .12), (W * .28, D * .14, zc + 1.6), '#d8cdb9'); [S.add(cyl(_u(name), .13, .34, (W * .28 + s * .18, D * .14, zc + 1.72), mat('plain', '#a9573c', rough=.8), .11)) for s in (1, -1)]
    if st in ('european', 'normal') and rk == 'gable' and st == 'european':   # 屋根窓
        hr = D * .48
        for x in ((-W * .25, W * .25) if W > 7.5 else (0,)): y = -D * .30; zb = top + hr * (1 - abs(y) / (D / 2)) - .55; S.add(facade(_u(name), 1.35, 1.15, [(0, .22, .75, .85)], (x, y - .55, zb), 0, wm, .12)); [S.box((.12, 1.6, 1.15), (x + s * .615, y + .25, zb), wm) for s in (1, -1)]; S.put(('屋根窓', 1, 1), lambda: window(_u(name), .75, .85, 'grid', fr, .12, trim='#f5efe2', light=light), (x, y - .55, zb + .22)); S.add(roof(_u(name), 1.45, 2.3, zb + 1.13, 'gable', .62, .16, rc, at=(x, y + .32), ends=wm, gutter=False, axis='y'))
    # 玄関
    y0 = -D / 2; stp = mat('stone', '#b5aea2') if st != 'modern' else mat('tile', '#8f9294')
    [S.box((2.2 - i * .1, .95 - i * .32, gz / 3), (dx, y0 - (.95 - i * .32) / 2, i * gz / 3), stp, bevel=.015) for i in range(3)]
    if st == 'modern': S.box((1.9, .06, FH), (dx - .0, y0 - .015, gz), am) if False else None; [S.box((.09, .05, FH - .1), (dx + .85 + .16 * i, y0 - .03, gz), am, bevel=.005) for i in range(int(max(3, W * .06 / .16)))]
    if st in ('normal', 'brick', 'european'):
        S.box((1.9, 1.05, .12), (dx, y0 - .52, gz + 2.52), am if st == 'normal' else '#efe7d8'); 
        if st != 'normal': [S.add(lathe(_u(name), [(0, 0), (.15, 0), (.15, .08), (.105, .14), (.095, 2.30), (.15, 2.42), (.15, 2.52), (0, 2.52)], (dx + s * .78, y0 - .88, gz * .34), mat('plain', '#f4efe4', rough=.6), sides=18)) for s in (1, -1)] if False else [S.box((.10, .55, .10), (dx + s * .8, y0 - .28, gz + 2.42 - .28), am, (45, 0, 0)) for s in (1, -1)]
    if st == 'cottage': S.add(roof(_u(name), 1.9, 1.0, gz + 2.4, 'gable', .6, .12, rc, at=(dx, y0 - .5), ends=wm, gutter=False, axis='y')) ; [S.box((.11, .11, 2.4), (dx + s * .85, y0 - .92, gz * .5), am) for s in (1, -1)]
    S.put(('玄関灯', 0, 0), lambda: join(_u(name), [box(_u('a'), (.10, .06, .20), (0, -.03, 0), mat('plain', '#26282b', rough=.4)), box(_u('a'), (.09, .09, .15), (0, -.10, .02), mat('plain', '#ffe2b0', glow=2.5))]), (dx + (1.35 if st == 'japanese' else .85), y0, gz + 1.75))
    # バルコニー、縁側
    if st == 'normal' and floors > 1: x = W * .20; S.box((3.4, 1.15, .14), (x, y0 - .55, gz + FH - .05), '#e6dfd2'); S.add(rail(_u(name), [(x - 1.65, y0, gz + FH + .09), (x - 1.65, y0 - 1.08, gz + FH + .09), (x + 1.65, y0 - 1.08, gz + FH + .09), (x + 1.65, y0, gz + FH + .09)], 1.0, 'bar', '#4b4a48'))
    if st == 'modern' and floors > 1: S.add(rail(_u(name), [(W * .05, y0 - .86, gz + FH + .1), (W * .44, y0 - .86, gz + FH + .1)], 1.0, 'glass')); S.box((W * .56, 1.7, .16), (W * .16, y0 - .85, gz - .22), mat('planks', '#a07a55'))
    if st == 'japanese': L = W * .54; S.box((L, 1.05, .07), (-W * .20, y0 - .52, gz - .02), mat('planks', '#a47c52')); [S.box((.1, .1, gz), (-W * .20 + L * k, y0 - .95, 0), am) for k in (-.47, -.16, .16, .47)]; S.add(ball(_u(name), (.45, .28, .16), (-W * .20, y0 - 1.5, 0), mat('stone', '#8f8c86')))
    if garden:
        bs = tree(_u(name + '_しげみ'), .75, 'bush', leaf='#5b8440', seed=seed); ps = [(x, y0 - .75, 0) for x in np.arange(-W / 2 + .4, W / 2 - .3, .85) if abs(x - dx) > 1.5 and not (st in ('japanese', 'modern') and abs(x - (-W * .20 if st == 'japanese' else W * .16)) < W * .30)] + [(W / 2 + .5, y, 0) for y in np.arange(-D / 2 + .6, D / 2, 1.1)]; ps = ps[:16]
        S.add(copies(bs, ps, [(0, 0, float(R.uniform(0, 360))) for _ in ps])) if ps else bpy.data.objects.remove(bs)
    return S.done()


BUILDINGS = {
    'office': dict(wall='#c9ccce', frame='#3a4046', glass='#3d5a6b', FH=3.7, GH=4.6, bay=1.6), 'glass': dict(wall='#dfe4e6', frame='#5b646b', glass='#2f5468', FH=3.8, GH=5.4, bay=1.5),
    'apartment': dict(wall='#ece4d6', frame='#46433f', glass='#4f6670', FH=2.95, GH=3.4, bay=3.4), 'brick': dict(wall='brick', frame='#2f2d2b', glass='#4a5f68', FH=3.4, GH=4.2, bay=2.2),
    'classic': dict(wall='#ddd2bd', frame='#4c4037', glass='#4a5f68', FH=3.9, GH=5.0, bay=2.5), 'shop': dict(wall='#f0e8da', frame='#2f2d2b', glass='#4a5f68', FH=3.1, GH=3.7, bay=2.0)}


def building(name='ビル', w=16., d=12., floors=8, style='office', at=(0, 0, 0), rot=0, wall=None, accent=None, frame=None, light=0., seed=0, sign=None, sides=(0, 1, 2, 3)):
    """ビルを1棟。style=office(オフィス) glass(ガラスの高層) apartment(マンション) brick(れんが) classic(石の洋館) shop(1階が店)。floors=階の数(1階を含む)。wall accent frame=色、light=窓の明かり0〜1、sign=1階の看板の文字。正面は手前(-y)。戻り値は部品の並び"""
    if style not in BUILDINGS: raise ValueError('ビルの style は ' + ' '.join(BUILDINGS))
    q = {**BUILDINGS[style], **{k: v for k, v in dict(wall=wall, frame=frame).items() if v}}; S = _Site(name, at, rot); R = _RNG(seed + 2); st = style; FH, GH = q['FH'], q['GH']; wm = q['wall'] if isinstance(q['wall'], bpy.types.Material) else mat('brick', '#9a4f3c') if q['wall'] == 'brick' else mat({'classic': 'travertine', 'office': 'concrete'}.get(st, 'plaster'), q['wall'], wear=.03); fr = q['frame']; fm = mat('plain', fr, rough=.4, metal=.35); ac = accent or {'brick': '#2f5a48', 'shop': '#b8443a', 'classic': '#2f4a5a'}.get(st, '#5a7f8f'); W, D = w, d; H = GH + FH * (floors - 1); mg = _mirror(q['glass'])
    side = lambda sd: ((W, D / 2) if sd % 2 == 0 else (D, W / 2)); P = lambda sd, x, o, z: _rz(sd * 90) @ np.array([x, -side(sd)[1] - o, z]); lit = lambda: light and R.random() < light
    core = lambda z, h, i=.45: (S.box((W - i, D - i, .22), (0, 0, z - .02), mat('concrete', '#c9c7c2'), bevel=0), S.box((W - i, D - i, .06), (0, 0, z + h - .1), '#f1f0ec', bevel=0), S.box((max(1, W - 6), max(1, D - 6), h - .2), (0, 0, z + .1), '#d9d3c7', bevel=0))
    S.box((W + .5, D + .5, .16), (0, 0, 0), mat('stone', '#a7a39b'), bevel=.02); z0 = .16
    # 1階
    nb = lambda L, b: max(1, round((L - .8) / b)); g_glass = lambda w_, h_: window(_u(name), w_, h_, 'fix', fr, .3, light=light * .7 if light else 0)
    for sd in range(4):
        L, off = side(sd); hs = []
        if sd in (0,) or (sd in (1, 3) and st in ('office', 'glass', 'shop', 'classic')) and sd in sides:
            b = {'classic': 2.5, 'brick': 3.4, 'apartment': 3.4}.get(st, 3.0); n = nb(L, b); xs = ((np.arange(n) + .5) / n - .5) * (L - .8); wd = (L - .8) / n - (.35 if st not in ('classic',) else .9); mid = n // 2 if sd == 0 else -1
            for i, x in enumerate(xs):
                if i == mid: dw = min(wd, 2.6); dh = 2.5 if st != 'classic' else GH - 1.; hs.append((x, 0., dw, dh, '入口' + ('arch' if st == 'classic' else ''), (lambda dw=dw, dh=dh: door(_u(name), dw, dh, 'auto' if st in ('office', 'glass', 'shop', 'apartment') else 'glass', '#5d3c26', fr, .3)) if st != 'classic' else (lambda dw=dw, dh=dh: window(_u(name), dw, dh, 'arch', fr, .3, light=light)))); xd = x
                elif st == 'classic': hs.append((x, .7, wd, GH - 1.7, '窓arch1', lambda wd=wd: window(_u(name), wd, GH - 1.7, 'arch', fr, .3, light=light, sill='#cfc4ae')))
                elif st == 'apartment': hs.append((x, 1.0, min(wd, 2.2), 1.3, '下窓', lambda wd=wd: window(_u(name), min(wd, 2.2), 1.3, 'slide', fr, .3, light=light, curtain='#e6e2d8')))
                else: hs.append((x, .35, wd, GH - 1.15, '店窓', lambda wd=wd: g_glass(wd, GH - 1.15)))
        S.wall(W, D, z0, GH, sd, hs, wm if st not in ('glass', 'shop') else mat('stone', '#5f5e5c') if st == 'glass' else mat('tile', '#e9dfcf'))
    core(z0, GH)
    # 上の階
    zt = z0 + GH
    if st in ('office', 'glass'):   # カーテンウォール: ガラスの面、たての骨、階ごとの帯
        zb, hh = zt, FH * (floors - 1); ins = .0
        for sd in range(4):
            L, off = side(sd); n = max(2, round(L / q['bay'])); r = sd * 90; dxs = [(i / n - .5) * L for i in range(n + 1)]
            if floors > 1:
                for f in range(floors - 1):
                    zz = zb + f * FH; sp = .95 if st == 'office' else .32
                    S.put(('ガラス', sd % 2, 0), lambda L=L, sp=sp: box(_u(name), (L - .1, .05, FH - sp), (0, 0, 0), mg, bevel=0), P(sd, 0, -.10, zz + sp), r); S.put(('帯', sd % 2, 0), lambda L=L, sp=sp: box(_u(name), (L + (.02 if st == 'office' else 0), .16, sp), (0, 0, 0), wm if st == 'office' else mat('plain', _mul(q['glass'], .75), rough=.15, metal=.6), bevel=.01), P(sd, 0, -.06, zz), r)
                    if light:
                        for i in range(n):
                            if lit(): S.put(('明かり', 1, 0), lambda: box(_u(name), (L / n - .1, .02, FH - sp - .05), (0, 0, 0), mat('plain', '#ffe0ac', glow=1.1), bevel=0), P(sd, (i + .5 - n / 2) * L / n, -.07, zz + sp + .02), r)
                S.put(('骨', 0, 0), lambda: box(_u(name), (.06, .16 if st == 'office' else .30, hh), (0, 0, 0), fm, bevel=.004), P(sd, dxs[0], .02, zb), r); [S.put(('骨', 0, 0), None, P(sd, x, .02, zb), r) for x in dxs[1:]]
                if st == 'glass': [S.put(('横骨', sd % 2, 0), lambda L=L: box(_u(name), (L, .06, .05), (0, 0, 0), fm, bevel=0), P(sd, 0, .03, zb + f * FH + z_), r) for f in range(floors - 1) for z_ in (.32, 1.35)]
                if st == 'office': [S.put(('ひさし', sd % 2, 0), lambda L=L: box(_u(name), (L + .5, .28, .05), (0, 0, 0), mat('plain', '#e4e7e8', rough=.35, metal=.4), bevel=.01), P(sd, 0, .14, zb + f * FH + .95), r) for f in range(floors - 1)] if sd in (0, 1) else None
        if st == 'office': S.box((3.2, .5, H + 1.6), (-W / 2 + 1.6, -D / 2 - .1, z0), mat('stone', '#7d7a75'), bevel=.02); S.box((.5, 3.6, H + 1.6), (-W / 2 - .1, -D / 2 + 1.7, z0), mat('stone', '#7d7a75'), bevel=.02)
        S.box((W - .4, D - .4, hh), (0, 0, zb), mat('plain', '#22303a', rough=.5), bevel=0) if floors > 1 else None
    else:
        for f in range(1, floors):
            z = zt + (f - 1) * FH; last = f == floors - 1
            for sd in range(4):
                L, off = side(sd); hs = []; n = nb(L, q['bay']); xs = ((np.arange(n) + .5) / n - .5) * (L - .8)
                if sd in sides:
                    for x in xs:
                        Lt = 1. if lit() else 0.
                        if st == 'apartment' and sd == 0: hs.append((x, .04, 2.5, 2.15, f'掃き出し{Lt}', lambda Lt=Lt: window(_u(name), 2.5, 2.15, 'slide', fr, curtain='#e6e2d8', light=Lt)))
                        elif st == 'apartment': hs.append((x, .9, 1.5, 1.2, f'窓{Lt}', lambda Lt=Lt: window(_u(name), 1.5, 1.2, 'slide', fr, sill='#cfc8bb', light=Lt)))
                        elif st == 'brick': hs.append((x, .7, 1.15, 1.95, f'窓{Lt}', lambda Lt=Lt: window(_u(name), 1.15, 1.95, 'tall', fr, sill='#d8d0c0', trim='#d8d0c0', curtain='#e6dfd0', light=Lt)))
                        elif st == 'classic': ar = 'arch' if last else ''; hs.append((x, .8, 1.25, 2.2, f'窓{Lt}{ar}', lambda Lt=Lt, ar=ar: window(_u(name), 1.25, 2.2, ar or 'tall', fr, sill='#cfc4ae', trim='#e8decb', curtain='#efe6d4', light=Lt)))
                        else: hs.append((x, .85, 1.3, 1.4, f'窓{Lt}', lambda Lt=Lt: window(_u(name), 1.3, 1.4, 'slide', fr, sill='#d8d0c0', curtain='#e6dfd0', light=Lt)))
                S.wall(W, D, z, FH, sd, hs, wm)
                if st == 'apartment' and sd == 0:
                    S.box((L + .1, 1.5, .16), P(0, 0, .75, z - .12), mat('concrete', '#dcd6ca'), bevel=.01); S.put(('手すり', 0, 0), lambda L=L: rail(_u(name), [(-L / 2, 1.45, 0), (-L / 2, 0, 0), (L / 2, 0, 0), (L / 2, 1.45, 0)], 1.1, 'glass' if seed % 2 == 0 else 'bar', '#5a5a58'), P(0, 0, 1.45, z + .04)); [S.box((.06, 1.4, FH - .3), P(0, (i / n - .5) * (L - .8), .72, z), '#e8e4da', bevel=0) for i in range(1, n)]
                    for x in xs: S.put(('室外機', 0, 0), lambda: join(_u(name), [box(_u('a'), (.78, .3, .58), (0, 0, .06), mat('plain', '#e9e8e4', rough=.6), bevel=.02), cyl(_u('a'), .21, .02, (-.12, -.15, .35), mat('plain', '#8a8d8f', rough=.5), rot=(90, 0, 0), sides=20)]), P(0, x + 1.05, .35, z + .04))
                if st == 'classic': [S.put(('付け柱', f == 1, 0), lambda: box(_u(name), (.34, .14, FH), (0, 0, 0), mat('travertine', '#e6dbc6'), bevel=.02), P(sd, (i / n - .5) * (L - .8), .05, z), sd * 90) for i in range(n + 1)]
            core(z, FH)
            if st in ('brick', 'classic') and (f == 1 or st == 'classic'): S.box((W + .3, D + .3, .2), (0, 0, z - .12), '#d8cdb8' if st == 'classic' else '#d3c9b6', bevel=.04)
    top = z0 + H
    # 屋上
    if st in ('brick', 'classic'):
        cm = '#d8cdb8' if st == 'classic' else mat('painted', '#4c4238'); [S.box((W + a, D + a, b), (0, 0, top + c), cm, bevel=.03) for a, b, c in ((.25, .18, 0), (.55, .14, .18), (.85, .16, .32), (.2, .55, .48))]
        for sd in range(4):
            L, off = side(sd); n = max(4, int(L / .55)); [S.put(('持ち送り', 0, 0), lambda: box(_u(name), (.13, .3, .24), (0, 0, 0), _mat(cm), bevel=.03), P(sd, (i / n - .5) * (L - .2), .18, top - .08), sd * 90) for i in range(n + 1)]
        if st == 'classic': S.add(roof(name + '_屋根', W - .2, D - .2, top + 1.0, 'mansard', 2.6, .0, '#4d5a5c', gutter=False)); xs = np.linspace(-W * .36, W * .36, max(2, int(W / 3.2))); [(S.put(('屋根窓', 0, 0), lambda: join(_u(name), [window(_u('a'), .85, 1.15, 'arch', fr, .1, trim='#e8decb', light=light), box(_u('a'), (1.05, .9, 1.25), (0, .52, 0), mat('roof', '#4d5a5c'))]), (x, -D / 2 + .10, top + 1.25))) for x in xs]
        rt = top + (1.03 if st == 'brick' else 3.6)
    else: S.add(roof(name + '_屋上', W + .04, D + .04, top, 'flat', .9 if st != 'shop' else .6, ends=wm)); rt = top + .12
    if st != 'classic':
        eq = mat('plain', '#b9bdbf', rough=.5, metal=.3); S.box((min(4.5, W * .35), min(4, D * .35), 2.6), (W * .18, D * .15, rt), wm); S.put(('設備', 0, 0), lambda: join(_u(name), [box(_u('a'), (1.6, 1.1, 1.2), (0, 0, .15), eq, bevel=.03), cyl(_u('a'), .42, .12, (0, 0, 1.35), mat('plain', '#5a5e60', rough=.5), sides=24), *[box(_u('a'), (1.5, .02, .05), (0, -.56, .3 + .14 * i), mat('plain', '#8d9193', rough=.5), bevel=0) for i in range(7)]]), (-W * .22, D * .10, rt)); [S.put(('設備', 0, 0), None, (-W * .22 + 2.1 * (i % 2), D * .10 - 1.8 * (i // 2), rt)) for i in range(1, 4 if W > 10 else 2)]
        if st in ('brick', 'apartment'): S.add(cyl(_u(name), 1.05, 1.7, (W * .30, -D * .18, rt + .9), mat('planks', '#7a6048') if st == 'brick' else mat('plain', '#e2e4e2', rough=.5)), cyl(_u(name), 1.12, .55, (W * .30, -D * .18, rt + 2.6), mat('plain', '#5a5450', rough=.6), .05)); [S.add(tube(_u(name), [(W * .30 + .75 * sx, -D * .18 + .75 * sy, rt), (W * .30 + .75 * sx, -D * .18 + .75 * sy, rt + .92)], .06, eq, 6)) for sx in (1, -1) for sy in (1, -1)]
        if floors > 9: S.add(tube(_u(name), [(W * .18, D * .15, rt + 2.6), (W * .18, D * .15, rt + 7)], .05, eq, 6))
    # 入口のひさし、看板、日よけ
    y0 = -D / 2; xd = locals().get('xd', 0)
    if st in ('office', 'glass', 'apartment'): S.box((min(5, W * .4), 2.0, .16), (xd, y0 - 1.0, z0 + 2.85), mat('plain', '#dfe2e3', rough=.35, metal=.4)); S.box((min(5, W * .4) - .3, 1.8, .03), (xd, y0 - 1.0, z0 + 2.82), mat('plain', '#fff1d8', glow=1.2), bevel=0); [S.add(cyl(_u(name), .06, 2.85, (xd + s * min(2.2, W * .17), y0 - 1.75, z0), fm)) for s in (1, -1)]
    if st in ('brick', 'shop'):
        S.box((W - .2, .22, .62), (0, y0 - .08, z0 + GH - .72), mat('painted', ac)); n = nb(W, 3.4 if st == 'brick' else 3.0); aw = (W - .8) / n - .3; A = mat('fabric', ac); A2 = mat('fabric', '#f4efe4')
        for i in range(n):
            x = ((i + .5) / n - .5) * (W - .8); m_ = max(6, int(aw / .28)); zt_, zl = z0 + GH - .78, z0 + GH - 1.35
            for k, mt in ((0, A), (1, A2)): V, F = [], []; [(V.extend([(x - aw / 2 + aw * j / m_, y0 - .05, zt_), (x - aw / 2 + aw * (j + 1) / m_, y0 - .05, zt_), (x - aw / 2 + aw * (j + 1) / m_, y0 - 1.15, zl), (x - aw / 2 + aw * j / m_, y0 - 1.15, zl), (x - aw / 2 + aw * (j + 1) / m_, y0 - 1.16, zl - .2), (x - aw / 2 + aw * j / m_, y0 - 1.16, zl - .2)]), F.extend([[len(V) - 6, len(V) - 3, len(V) - 4, len(V) - 5], [len(V) - 3, len(V) - 1, len(V) - 2, len(V) - 4], [len(V) - 6, len(V) - 5, len(V) - 4, len(V) - 3], [len(V) - 3, len(V) - 4, len(V) - 2, len(V) - 1]])) for j in range(m_) if j % 2 == k]; S.add(mesh(_u(name), V, F, (0, 0, 0), mt))
    if sign: zz = z0 + GH - .62 if st in ('brick', 'shop') else z0 + 3.1; S.add(text(name + '_看板', str(sign), .42 if st in ('brick', 'shop') else .6, (0 if st in ('brick', 'shop') else xd, y0 - (.20 if st in ('brick', 'shop') else 2.0), zz), mat('plain', '#fff6e4', glow=.6 + light * 2) if st in ('brick', 'shop') else mat('metal', '#dfe3e5'), depth=.05))
    if st == 'brick' and floors > 2:   # 外の鉄階段
        x = W / 2 - 2.0; im = '#25211f'
        for f in range(1, floors): z = zt + (f - 1) * FH; S.put(('鉄の床', 0, 0), lambda: join(_u(name), [*[box(_u('a'), (3., .05, .03), (0, -.1 - .11 * i, 0), mat('plain', im, rough=.6), bevel=0) for i in range(10)], rail(_u('a'), [(-1.5, 0, 0), (-1.5, -1.15, 0), (1.5, -1.15, 0), (1.5, 0, 0)], 1.0, 'iron', im)]), (x, y0, z)); f < floors - 1 and S.put(('鉄の段', 0, 0), lambda: join(_u(name), [*[box(_u('a'), (.24, .55, .03), (-1.0 + 2. * (i + .5) / 13, -.80, FH * (i + 1) / 13.5), mat('plain', im, rough=.6), bevel=0) for i in range(13)], *[tube(_u('a'), [(-1.0, y_, 0), (1.0, y_, FH)], .03, mat('plain', im, rough=.6), 6) for y_ in (-.53, -1.07)]]), (x, y0, z))
    return S.done()


API.update(facade=facade, window=window, door=door, rail=rail, roof=roof, house=house, building=building, HOUSES=list(HOUSES), BUILDINGS=list(BUILDINGS))


