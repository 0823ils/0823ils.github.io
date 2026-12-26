# ===== 建物: 寸法と形の数字から、本物の穴のあいた壁、窓、戸、屋根を作る =====
_bn = [0]
def _u(n): _bn[0] += 1; return f'{n}{_bn[0]}'
def _rz(t): c, s = math.cos(math.radians(t)), math.sin(math.radians(t)); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]])
def _paintm(c, rough=.5, metal=.2): return c if isinstance(c, bpy.types.Material) else mat(c) if isinstance(c, str) and c[0] != '#' else mat('plain', c, rough=rough, metal=metal)
def _glassm(g): return g if isinstance(g, bpy.types.Material) else (mat('glass', g[0], rough=.04, alpha=g[1]) if g[1] < 1 else mat('plain', g[0], rough=.06, metal=.45)) if isinstance(g, (tuple, list)) else mat('glass', g, rough=.04, alpha=.42)


def facade(name, width, height, holes=(), at=(0, 0, 0), rot=0, mat=None, depth=.24, top=None):
    """穴のあいた壁。中心の下が at、外側は手前(-y)、rot で向き(90=右の面 180=裏 270=左)。holes=[(中心x, 下の高さ, 幅, 高さ),…] か、5番目に 0〜1 で上の丸さ(1で半円)。top=lambda x: 高さ で三角の壁などにも"""
    hs = [(float(h[0]) - h[2] / 2, float(h[1]), float(h[0]) + h[2] / 2, float(h[1]) + h[3], float(h[4]) if len(h) > 4 else 0.) for h in holes]; X = sorted({-width / 2, width / 2, *[v for h in hs for v in (h[0], h[2])]}); 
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
            r = (x1 - x0) / 2; zc = z1 - r * ar; g = np.linspace(math.pi, 0, 17); P = [((x0 + x1) / 2 + r * math.cos(t), zc + r * ar * math.sin(t)) for t in g]; quad((x0, 0, z0), (x0, 0, zc), (x0, depth, zc), (x0, depth, z0)); quad((x1, 0, zc), (x1, 0, z0), (x1, depth, z0), (x1, depth, zc))
            for (a, b), (c, d) in zip(P[:-1], P[1:]): quad((a, 0, b), (c, 0, d), (c, depth, d), (a, depth, b)); quad((a, 0, b), (a, 0, z1), (c, 0, z1), (c, 0, d)); quad((c, depth, d), (c, depth, z1), (a, depth, z1), (a, depth, b))
        if z0 > 0: quad((x1, 0, z0), (x0, 0, z0), (x0, depth, z0), (x1, depth, z0))
    return mesh(name, V, F, at, mat, (0, 0, rot), smooth=20)


def window(name='窓', w=1.2, h=1.3, cols=2, rows=1, arch=0., frame='#2a2c30', bar=.045, thin=.6, glass=('#5b7a86', .42), depth=.24, sill=None, trim=None, trim_w=.11, slats=0, shutter=None, curtain=None, light=0., back=None, bevel=.004):
    """窓の一式を1つの物で返す。原点は穴の中心の下、外側が-y。cols rows=縦横に割る数 arch=上の丸さ0〜1(1で半円) bar=枠の太さm thin=中の桟の太さの割合 glass=(色, 濃さ0〜1。1で鏡のような板) slats=前にならべる細い縦格子の数 sill=窓台の色 trim=まわりの飾り枠の色 trim_w=その幅 shutter=両わきのよろい戸の色 curtain=カーテンの色 light=明かり0〜1 back=ガラスの後ろの板の色(障子など)"""
    o = []; fm = _paintm(frame, .42, .25); g = _glassm(glass); y = depth * .42; t = min(bar, w * .12); B = lambda s, a, m=fm, r=(0, 0, 0): o.append(box(_u('w'), s, a, m, r, bevel)); r = w / 2 * arch; hh = h - r; ax = lambda a: w / 2 * math.cos(a); az = lambda a: hh + r * math.sin(a)
    B((t, .07, hh), (-w / 2 + t / 2, y, 0)); B((t, .07, hh), (w / 2 - t / 2, y, 0)); B((w - 2 * t, .07, t), (0, y, 0))
    if arch: g_ = np.linspace(0, math.pi, 17); o.append(tube(_u('w'), [(ax(a) * .98, y, az(a) - t * .4) for a in g_], t * .55, fm, 6)); o.append(mesh(_u('g'), [(0, y, 0), (w / 2, y, 0), *[(ax(a), y, az(a)) for a in g_], (-w / 2, y, 0)], [[0, i, i + 1] for i in range(1, 19)], (0, 0, 0), g))
    else: B((w - 2 * t, .07, t), (0, y, h - t)); o.append(box(_u('g'), (w - t, .012, h - t), (0, y + .012, t / 2), g, bevel=0))
    m = t * thin; [B((m, .045, (hh if not arch else az(math.acos(max(-1, min(1, 2 * i / cols - 1)))) - t * .5) - t), (-w / 2 + w * i / cols, y, t / 2)) for i in range(1, int(cols))]; [B((w - 2 * t, .045, m), (0, y, hh * i / rows - m / 2)) for i in range(1, int(rows) + (1 if arch > .3 else 0))]
    if slats: [B((.026, .04, h - t), (-w / 2 + w * i / (slats + 1), y - .075, t / 2)) for i in range(1, int(slats) + 1)]; [B((w - t, .025, .03), (0, y - .06, h * k)) for k in (.25, .5, .75)]
    if back: o.append(box(_u('w'), (w - t, .01, h - t), (0, y + .05, t / 2), mat('plain', back, rough=.9, glow=.2 + light * 1.6), bevel=0))
    if sill: B((w + .16, .14 + y * .4, .05), (0, -.05 + y * .2, -.05), _mat(sill))
    if trim:
        tm = _mat(trim); q = trim_w; [B((q, .06, hh + (0 if arch else q)), (s * (w / 2 + q / 2), -.02, 0), tm) for s in (1, -1)]
        if arch: o.append(sweep(_u('w'), [(-q / 2, -.03), (q / 2, -.03), (q / 2, .03), (-q / 2, .03)], [((w / 2 + q / 2) * math.cos(a), -.02, hh + (r + q / 2) * math.sin(a)) for a in np.linspace(0, math.pi, 13)], tm))
        else: B((w + 2 * q + .08, .09, q), (0, -.03, h), tm)
    if shutter:
        sm = _paintm(shutter, .6, 0); sw = min(w * .5, .6)
        for s in (1, -1): cx = s * (w / 2 + (trim_w if trim else 0) + sw / 2 + .02); [B((.05, .035, hh), (cx + k * (sw / 2 - .025), -.03, 0), sm) for k in (1, -1)]; [B((sw - .1, .035, .06), (cx, -.03, z), sm) for z in (0, hh / 2 - .03, hh - .06)]; ns = int(hh / .075); [o.append(box(_u('w'), (sw - .09, .012, .062), (cx, -.03, .05 + (hh - .1) * k / ns), sm, (28, 0, 0), 0)) for k in range(ns)]
    if curtain:
        cm = mat('fabric', curtain)
        for s in (1, -1): x0, x1 = s * (w / 2 - .02), s * w * .24; N = 14; P = [(x0 + (x1 - x0) * i / N, depth + .10 + .025 * (i % 2), z) for z in (.02, h - .03) for i in range(N + 1)]; o.append(mesh(_u('c'), P, [[i, i + 1, i + N + 2, i + N + 1] for i in range(N)], (0, 0, 0), cm))
    if light: o.append(box(_u('l'), (w, .02, h), (0, depth + .55, 0), mat('plain', '#ffd9a0', glow=1.2 * light), bevel=0))
    return join(name, o)


def door(name='戸', w=.95, h=2.15, color='#6b4428', leaves=1, planks=0, panels=(0, 0), glass=0., slats=0, frame='#2a2c30', bar=.06, handle='#c9ccd0', slide=False, depth=.24, back=None):
    """戸の一式。原点は穴の中心の下、外側が-y。leaves=戸の枚数 planks=縦板の数 panels=(横,縦)の飾り板の数 glass=上からどこまでガラスか0〜1 slats=ガラスの所の細い格子の数 slide=引き戸 handle=取っ手の色(None でなし) back=ガラスの後ろの板の色。color は色か質感"""
    o = []; fm = _paintm(frame, .42, .25); y = depth * .5; m = mat('wood', color) if isinstance(color, str) and color[0] == '#' and planks else _paintm(color, .5, .05); B = lambda s, a, m_=fm, bv=.004: o.append(box(_u('d'), s, a, m_, (0, 0, 0), bv)); t = bar; [B((t, .12, h), (s * (w / 2 - t / 2), y, 0)) for s in (1, -1)]; B((w, .12, t), (0, y, h - t)); W, H = (w - 2 * t) / leaves, h - t; zg = H * (1 - glass); st = min(.07, W * .12)
    for k in range(int(leaves)):
        cx = -W * leaves / 2 + W * (k + .5); yy = y + (.025 if slide and k % 2 else 0); s_ = 1 if k * 2 < leaves - 1 or leaves == 1 else -1
        if glass < 1:
            if planks: n = int(planks); [B((W / n - .006, .05, zg - .01), (cx - W / 2 + W * (i + .5) / n, yy, .01), m) for i in range(n)]
            else: B((W - .01, .045, zg), (cx, yy, 0), m)
            px, pz = panels
            for i in range(int(px)):
                for j in range(int(pz)): pw, ph = (W - .10) / px - .05, (zg - .10) / pz - .05; x_, z_ = cx - W / 2 + .05 + (i + .5) * (W - .10) / px, .05 + j * (zg - .10) / pz + .025; B((pw, .02, ph), (x_, yy - .028, z_), m, .012); pw > .1 and ph > .1 and B((pw - .07, .02, ph - .07), (x_, yy - .038, z_ + .035), m, .012)
        if glass > 0:
            [B((st, .045, H - zg), (cx + q * (W / 2 - st / 2), yy, zg), m if glass < 1 else fm) for q in (1, -1)]; [B((W, .045, st), (cx, yy, z_), m if glass < 1 else fm) for z_ in (zg, H - st)]; o.append(box(_u('d'), (W - st, .012, H - zg - st), (cx, yy + .01, zg + st / 2), _glassm('#7f9aa3') if not back else mat('plain', back, rough=.9, glow=.4), bevel=0)); [B((.022, .03, H - zg - st), (cx - W / 2 + W * (i + 1) / (slats + 1), yy - .01, zg + st / 2), m) for i in range(int(slats))]
        if handle: hm = _paintm(handle, .25, .9); hx = cx + s_ * (W * .38); B((.03, .045, .34 if not slide else .22), (hx, yy - .065, H * .42), hm); [B((.03, .045, .03), (hx, yy - .042, H * .42 + z_), hm) for z_ in ((.03, .28) if not slide else (.03, .16))]
    return join(name, o)


def rail(name, points, h=1.05, gap=.11, bar=.008, color='#2a2c30', top=.025, panel=None, post=0., close=False):
    """手すりや柵。points をつなぐ。gap=縦棒の間 bar=縦棒の半径 top=上の棒の半径 post=太い柱の間(0でなし) panel=間に入れる板の色か (色, 濃さ) のガラス。color は色か質感"""
    o = []; m = _paintm(color, .4, .4); P = [np.array(p, float) for p in points]; P = P + [P[0]] if close else P
    for a, b in zip(P[:-1], P[1:]):
        d = b - a; L = float(np.hypot(d[0], d[1])); an = math.degrees(math.atan2(d[1], d[0])); c = lambda t, z: tuple(a + d * t + (0, 0, z)); ln = lambda z, r: o.append(tube(_u('r'), [c(0, z), c(1, z)], r, m, 6)); ln(h, top); ln(.08, max(bar, top * .55))
        if panel: o.append(box(_u('r'), (L - .04, .014, h - .16), c(.5, .10), _glassm(panel) if isinstance(panel, (tuple, list)) else _mat(panel), (0, 0, an), 0))
        for gp, r in ((gap if bar and gap and not panel else 0, bar), (post, top * 1.4)):
            if gp: n = max(1, round(L / gp)); o += copies(tube(_u('r'), [(0, 0, 0), (0, 0, h)], r, m, 5), [c(i / n, 0) for i in range(n + 1)])
        if not post: o += copies(tube(_u('r'), [(0, 0, 0), (0, 0, h)], top * .8, m, 5), [c(i, 0) for i in (0, 1)])
    return join(name, o)


def _sheet3(name, P, th, m):   # P[縦,横,3] の面に、下向きの厚みを付ける
    P = np.array(P, float); r, c = P.shape[:2]; V = np.concatenate([P.reshape(-1, 3), (P - (0, 0, th)).reshape(-1, 3)]); n = r * c; F = []
    for i in range(r - 1):
        for j in range(c - 1): a = i * c + j; F += [[a, a + 1, a + c + 1, a + c], [n + a, n + a + c, n + a + c + 1, n + a + 1]]
    ed = [i * c for i in range(r)][::-1] + list(range(1, c)) + [i * c + c - 1 for i in range(1, r)] + [(r - 1) * c + j for j in range(c - 2, -1, -1)]
    for a, b in zip(ed, ed[1:] + ed[:1]):
        if a != b: F.append([b, a, n + a, n + b])
    return mesh(name, V.tolist(), F, (0, 0, 0), m, smooth=30)


def roof(name, w, d, z=0., pitch=30., hip=0., over=.5, curve=0., lift=0., color='#4a4d55', ends=None, fascia='#f0ece2', profile=None, rafters=0., ridge=.10, gutter=True, thick=.10, at=(0, 0), axis='x'):
    """屋根。w,d=壁の外側の大きさ z=壁の上の高さ pitch=かたむき度 hip=0で両はしがまっすぐ切れた三角、1で四方へ流れる(w と d が同じなら、とんがり) over=のきの出m curve=そり0〜.5 lift=のきのすみの反り上がりm profile=[(0のき〜1てっぺん, 高さm),…] で途中で折れる形 rafters=のき下の木の間隔m(0でなし) ridge=棟の太さ ends=三角の壁の質感 axis='y' で棟を奥行きの向きに"""
    if axis == 'y': o = roof(name, d, w, z, pitch, hip, over, curve, lift, color, ends, fascia, profile, rafters, ridge, gutter, thick); o.rotation_euler = (0, 0, math.radians(90)); o.location = (at[0], at[1], 0); bpy.context.view_layer.update(); return join(name, [o])
    m = color if isinstance(color, bpy.types.Material) else mat('roof', color, size=.95); o = []; W, D = w / 2 + over, d / 2 + over; h = d / 2 * math.tan(math.radians(pitch)); ez = z - over * math.tan(math.radians(pitch)) * (1 - curve * 1.6); H = z + h - ez; prof = (lambda v: float(np.interp(v, *zip(*profile)))) if profile else (lambda v: H * (v - curve * v * (1 - v))); rl = max(.015, W - D * hip) if hip else W; up = lambda u, v: lift * np.abs(2 * u - 1) ** 5 * (1 - v) ** 2; ez = z - .02 if profile else ez
    vs = np.unique([0., 1., *(np.linspace(0, 1, 10) if curve or lift else []), *([p[0] for p in profile] if profile else [])]); us = np.linspace(0, 1, 25 if lift else 2); fm = _paintm(fascia, .6, 0) if not (isinstance(fascia, str) and fascia[0] == '#' and rafters) else mat('wood', fascia); box_ = lambda s, a, r=(0, 0, 0), m_=fm: o.append(box(_u('y'), s, a, m_, r, 0))
    for s in (1, -1):
        o.append(_sheet3(_u('y'), [[(s * ((2 * u - 1) * (W + (rl - W) * v)), -s * D * (1 - v), ez + prof(v) + up(u, v)) for u in us] for v in vs], thick, m))
        if hip: o.append(_sheet3(_u('y'), [[(s * (W + (rl - W) * v), s * (2 * u - 1) * D * (1 - v), ez + prof(v) + up(u, v)) for u in us] for v in vs], thick, m))
        elif ends is not None: o.append(facade(_u('y'), d, max(h, .05), (), (s * w / 2, 0, z), 90 * s, _mat(ends), .2, lambda x: max(0., (prof(1 - min(1, abs(x) / D)) + ez - z) - thick * .6)))
        if not hip: L = math.hypot(D, H); an = math.degrees(math.atan2(H, D)); not profile and [box_((.05, L, .22), (s * (W - .01), q * D / 2, ez + H / 2 - .20), (-q * an, 0, 0)) for q in (1, -1)]
        if gutter and not rafters: gm = mat('plain', '#4c4f52', rough=.45, metal=.3); o.append(tube(_u('y'), [(-W, s * (D + .05), ez - .06), (W, s * (D + .05), ez - .06)], .05, gm, 6)); hip and o.append(tube(_u('y'), [(s * (W + .05), -D, ez - .06), (s * (W + .05), D, ez - .06)], .05, gm, 6))
    zt = ez + prof(1); rm = m if not rafters else mat('plain', _mul(color, .92) if isinstance(color, str) else '#444a50', rough=.45)
    if ridge:
        if rl > .1: o.append(tube(_u('y'), [(-rl - .02, 0, zt + ridge * .2), (rl + .02, 0, zt + ridge * .2)], ridge, rm, 8)); rafters and ridge > .08 and (box_((2 * rl + .3, ridge * 2, ridge * 2.2), (0, 0, zt - .04), m_=rm), o.append(tube(_u('y'), [(-rl - .16, 0, zt + ridge * 2.5), (rl + .16, 0, zt + ridge * 2.5)], ridge, rm, 10)), [box_((.10, ridge * 3.4, ridge * 3.6), (s * (rl + .18), 0, zt - .06), m_=rm) for s in (1, -1)])
        if hip: [o.append(tube(_u('y'), [(sx * (W + (rl - W) * v), sy * D * (1 - v), ez + prof(v) + up(1, v) + .03) for v in vs], ridge * .85, rm, 7)) for sx in (1, -1) for sy in (1, -1)]
    if rafters:
        a, b = int(2 * W / rafters), int(2 * D / rafters); ln = over + .5; o += copies(box(_u('y'), (.06, ln, .07), (0, 0, 0), fm, bevel=0), [(-W + .2 + (2 * W - .4) * i / a, s * (D - ln / 2), ez - thick - .085) for i in range(a + 1) for s in (1, -1)])
        if hip: o += copies(box(_u('y'), (ln, .06, .07), (0, 0, 0), fm, bevel=0), [(s * (W - ln / 2), -D + .2 + (2 * D - .4) * i / b, ez - thick - .085) for i in range(b + 1) for s in (1, -1)])
        for axs, LL, DD in ((0, W, D), (1, D, W)):   # のき先の丸がわら
            if axs and not hip: continue
            N = int(2 * LL / .27); u = [(i + .5) / N for i in range(N)]; o += copies(cyl(_u('y'), .055, .06, (0, 0, 0), rm, rot=(90, 0, 0) if not axs else (0, 90, 0), sides=7, bevel=0), [((-LL + 2 * LL * q, -s * (DD + .02), ez + float(up(q, 0))) if not axs else (s * (DD - .02), -LL + 2 * LL * q, ez + float(up(q, 0)))) for q in u for s in (1, -1)])
    r_ = join(name, o); r_.location = (*at, 0); return r_


def build(name='建物', w=9., d=7.5, floors=(2.9, 2.9), plan=None, at=(0, 0, 0), rot=0, base=.4, wall='#ece5d8', base_mat='#9a9894', wall_t=.24, windows=(), doors=(), bands=(), posts=(), decks=(), top=None, inside=True, light=0., seed=0, detail=None):
    """建物を1つの箱として設計する。長さはm。複雑な形は、大きさの違う build を at でずらして何個か組み合わせる。正面は手前(-y)
    w,d=横幅と奥行 floors=(1階の高さ, 2階の高さ,…) plan=[(x,y),…] で床の形を自由に(左回り。丸い塔や五角形など) base=土台の高さ wall=壁の色か質感(階ごとに並べてもよい)
    面の番号 face: 0手前 1右 2裏 3左(plan の時は辺の番号)。face と floor は 数、(並び)、書かなければ全部。floor は0が1階
    windows=[dict(face=, floor=, n=個数 か every=間隔m か x=[中心からの位置,…], w=, h=, z=床からの高さ, ほかは window と同じ cols rows arch glass sill trim …),…]
    doors=[dict(face=, floor=, x=, w=, h=, ほかは door と同じ),…] 窓と重なる時は、窓が自動で消える
    bands=[(高さm, 出っぱりm, 厚みm, 色),…] ぐるりと回る帯や、のき飾り
    posts=[dict(face=, n= か every= か x=[…], w=, out=出っぱり, color=, z0=, z1=),…] 柱、縦の線、角の飾り(x に 'corner')
    decks=[dict(face=, x=, w=, out=出っぱり, z=高さ, th=厚み, color=, rail=dict(rail と同じ), drop=先の下がりm, legs=柱の太さ),…] ベランダ、縁側、ひさし
    top=dict(roof と同じ) で屋根、または dict(wall=立ち上がりm, color=床の色, cap=ふちの色) で平らな屋上。light=明かりのつく窓の割合0〜1。detail=0〜1 細かさ(大きなビルや街は .4 で軽くなる)"""
    fl = list(floors) if isinstance(floors, (tuple, list)) else [floors]; PL = np.array(plan if plan is not None else [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], float); PL = PL if ((np.roll(PL, -1, 0)[:, 0] - PL[:, 0]) * (np.roll(PL, -1, 0)[:, 1] + PL[:, 1])).sum() < 0 else PL[::-1]; nf = len(PL); E = []; R = _RNG(seed + 2); det = detail if detail is not None else (1. if len(fl) < 4 else .6); bv = .004 if det > .8 else 0
    for i in range(nf): a, b = PL[i], PL[(i + 1) % nf]; v = b - a; E.append(((a + b) / 2, float(np.hypot(*v)), math.degrees(math.atan2(v[1], v[0]))))
    wd, dp = PL.max(0) - PL.min(0); cx, cy = (PL.max(0) + PL.min(0)) / 2; o = []; mod = {}; wm_ = lambda c: c if isinstance(c, bpy.types.Material) else mat(c, wear=.05) if isinstance(c, str) and c[0] != '#' else mat('plaster', c, wear=.05); WM = [wm_(c) for c in (wall if isinstance(wall, (tuple, list)) else [wall])]; WM += [WM[-1]] * len(fl); zf = np.concatenate([[base], base + np.cumsum(fl)]); Z = float(zf[-1]); sel = lambda q, k, n: range(n) if q.get(k) is None else [int(q[k])] if np.isscalar(q[k]) else [int(x) for x in q[k]]; pos = lambda i, x, out, z: (lambda p: (float(p[0]), float(p[1]), float(z)))(np.append(E[i][0], 0) + _rz(E[i][2]) @ np.array([x, -out, 0]))
    def along(q, L, m=.4):   # 1つの面での並べ方
        if q.get('x') is not None: return [float(x) if not isinstance(x, str) else x for x in (q['x'] if isinstance(q['x'], (tuple, list)) else [q['x']])]
        mg = q.get('margin', m); n = int(q['n']) if q.get('n') else max(1, round((L - 2 * mg) / q.get('every', 2.4))); return [((i + .5) / n - .5) * (L - 2 * mg) for i in range(n)]
    put = lambda key, make, p, r: mod.setdefault(key, (make, []))[1].append((p, r)); add = lambda *q: o.extend(q)
    ring = lambda ex: [tuple(PL[i] + ex * (lambda a, b: (a + b) / max(1 + a @ b, .35))(*[np.array([math.sin(math.radians(E[k][2])), -math.cos(math.radians(E[k][2]))]) for k in (i - 1, i)])) for i in range(nf)]
    if base: add(prism(name + '_土台', ring(.06), base, (0, 0, 0), wm_(base_mat) if not (isinstance(base_mat, str) and base_mat[0] == '#') else mat('concrete', base_mat)))
    for f, fh in enumerate(fl):
        z = float(zf[f])
        for i, (c, L, an) in enumerate(E):
            hs, take = [], []
            for k, q in enumerate(doors):
                if i in sel({'face': 0, **q}, 'face', nf) and f in sel({'floor': 0, **q}, 'floor', len(fl)):
                    for x in along({'x': 0, **q}, L): a = {k_: v for k_, v in q.items() if k_ not in ('face', 'floor', 'x', 'n', 'every', 'margin')}; W, H = a.get('w', .95), min(a.get('h', 2.15), fh - .12); a.update(w=W, h=H); hs.append((x, 0., W, H)); take.append((x, W)); put(('戸', k, H), lambda a=a: door(_u(name), depth=wall_t, **a), pos(i, x, 0, z), an)
            for k, q in enumerate(windows):
                if i not in sel(q, 'face', nf) or f not in sel(q, 'floor', len(fl)): continue
                a = {k_: v for k_, v in q.items() if k_ not in ('face', 'floor', 'x', 'n', 'every', 'margin', 'z')}; W, H, z0 = a.get('w', 1.2), a.get('h', 1.3), q.get('z', .85); H = min(H, fh - z0 - .10); a.update(w=W, h=H)
                if det <= .5: [a.pop(k_, None) for k_ in ('curtain', 'sill')]
                WS = W + 2 * (min(W * .5, .6) + a.get('trim_w', .11)) * bool(a.get('shutter'))
                for x in along(q, L):
                    if any(abs(x - t) < (WS + u) / 2 + .04 for t, u in take) or abs(x) > L / 2 - W / 2 - .02 and nf < 9: continue
                    lt = float(light > 0 and R.random() < light); hs.append((x, z0, W, H) + ((a['arch'],) if a.get('arch') else ())); take.append((x, WS)); put(('窓', k, H, lt), lambda a=a, lt=lt: window(_u(name), depth=wall_t, **{'light': lt, 'bevel': bv, **a}), pos(i, x, 0, z + z0), an)
            add(facade(_u(name + '_壁'), L, fh, hs, pos(i, 0, 0, z), an, WM[f], wall_t))
        if inside: add(prism(_u(name + '_床'), ring(-wall_t - .02), .18, (0, 0, z - .12), mat('parquet', '#b08a60') if det > .8 else mat('plain', '#a58a6a', rough=.6))); add(prism(_u(name + '_天井'), ring(-wall_t - .02), .05, (0, 0, z + fh - .20), mat('plain', '#f1efe9', rough=.9))); min(wd, dp) > 6 and add(box(_u(name + '_中'), (wd - 5.2, dp - 5.2, fh - .3), (cx, cy, z), mat('plain', '#ddd6ca', rough=.9), bevel=0))
    for q in bands: z, ex, th, c = q[:4]; add(prism(_u(name + '_帯'), ring(ex), th, (0, 0, z), _mat(c), bevel=min(.02, th * .2) if det > .5 else 0))
    for k, q in enumerate(posts):
        W, ou, z0, z1 = q.get('w', .12), q.get('out', .05), q.get('z0', base), q.get('z1', Z); m = mat('wood', q['color']) if isinstance(q.get('color'), str) and q['color'][0] == '#' and q.get('wood') else _mat(q.get('color', '#5a4030'))
        for i in sel(q, 'face', nf):
            L = E[i][1]
            for x in along(q, L, 0.) if q.get('x') is not None or q.get('n') or q.get('every') else [0.]:
                xs = [-L / 2 + W / 2 - ou, L / 2 - W / 2 + ou] if x == 'corner' else [x]
                for x_ in xs:
                    zs = [(z0, z1)]
                    if q.get('skip', True) and ou < .14:   # 窓と戸の所はよける
                        for f in range(len(fl)):
                            for (kk, (mk, ps)) in mod.items():
                                if kk[0] not in ('窓', '戸'): continue
                                ww = (windows if kk[0] == '窓' else doors)[kk[1]].get('w', 1.2)
                                for p, r in ps:
                                    if abs(r - E[i][2]) > .01: continue
                                    t = (np.array(p) - pos(i, 0, 0, 0)) @ _rz(E[i][2])[:, 0]
                                    if abs(t - x_) < (ww + W) / 2 - .01: zs = [s for a, b in zs for s in ((a, min(b, p[2] - .02)), (max(a, p[2] + kk[2] + .02), b)) if s[1] - s[0] > .05] if a_in(zs, p[2], kk[2]) else zs
                    for a, b in zs: put(('柱', k, round(b - a, 3)), lambda h=b - a, W=W, ou=ou, m=m: box(_u(name), (W, ou + .04, h), (0, 0, 0), m, bevel=min(.01, W * .1) if det > .5 else 0), pos(i, x_, ou / 2 - .02, a), E[i][2])
    for q in decks:
        for i in sel({'face': 0, **q}, 'face', nf):
            L = q.get('w') or E[i][1]; ou, z, th = q.get('out', 1.2), q.get('z', base), q.get('th', .14); m = _mat(q.get('color', '#d9d4c8')); r = q.get('rail'); dr = q.get('drop', 0.)
            for x in along({'x': 0, **q}, E[i][1]):
                if dr: a = [[pos(i, x + s * L / 2, y_, z - dr * y_ / ou) for s in (-1, 1)] for y_ in (ou, 0)]; add(_sheet3(_u(name + '_ひさし'), a, th, m))
                else: put(('台', id(q), 0), lambda L=L, ou=ou, th=th, m=m: box(_u(name), (L, ou, th), (0, 0, 0), m, bevel=.01 if det > .5 else 0), pos(i, x, ou / 2, z - th), E[i][2])
                if r is not None: put(('手すり', id(q), 0), lambda L=L, ou=ou, r=r: rail(_u(name), [(-L / 2 + .04, ou - .05, 0), (-L / 2 + .04, 0, 0), (L / 2 - .04, 0, 0), (L / 2 - .04, ou - .05, 0)], **r), pos(i, x, ou - .05, z), E[i][2])
                if q.get('legs'): n = max(1, round(L / 2.6)); [put(('脚', id(q), 0), lambda z=z, th=th, t=q['legs'], m=m: box(_u(name), (t, t, z - th), (0, 0, 0), m if not q.get('legs_color') else _mat(q['legs_color']), bevel=.005), pos(i, x + (k / n - .5) * (L - .2), ou - .12, 0), E[i][2]) for k in range(n + 1)]
    tp = dict(top) if top else {'wall': .4}
    if 'wall' in tp:
        ph = tp['wall']; add(prism(name + '_屋上', ring(-.02), .12, (0, 0, Z), mat('concrete', tp.get('color', '#a9aba8'))))
        if ph: [add(facade(_u(name + '_立ち上がり'), L, ph, (), pos(i, 0, 0, Z), an, WM[len(fl) - 1], .2), box(_u(name + '_ふち'), (L + .1, .30, .05), pos(i, 0, -.10, Z + ph), _paintm(tp.get('cap', '#8d9194'), .4, .5), (0, 0, an), 0)) for i, (c, L, an) in enumerate(E)]
    else: tp.setdefault('ends', WM[len(fl) - 1]); tp.setdefault('at', (float(cx), float(cy))); add(roof(name + '_屋根', float(wd), float(dp), Z, **tp)) if nf == 4 else add(_cone(name + '_屋根', ring(tp.get('over', .4)), Z, tp))
    for make, ps in mod.values(): add(*copies(make(), [p for p, _ in ps], [(0, 0, r) for _, r in ps]))
    bpy.context.view_layer.update(); T = Matrix.Translation(Vector([*at, 0][:3])) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    for i, q in enumerate(o): q.matrix_world = T @ q.matrix_basis; q.name = f'{name}_{i}'
    bpy.context.view_layer.update(); return o


def a_in(zs, z, h): return any(a < z + h and b > z for a, b in zs)


def _cone(name, P, z, q):   # 四角でない床の屋根: 中心へとがる
    P = np.array(P, float); c = P.mean(0); r = np.linalg.norm(P - c, axis=1).mean(); h = r * math.tan(math.radians(q.get('pitch', 45))); m = q.get('color', '#4a4d55'); m = m if isinstance(m, bpy.types.Material) else mat('roof', m, size=.95); cv = q.get('curve', 0.); vs = np.linspace(0, 1, 8 if cv else 2); n = len(P); V = [(*(c + (p - c) * (1 - v * .995)), z - .08 + h * (v - cv * v * (1 - v))) for v in vs for p in P]; F = [[k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i] for k in range(len(vs) - 1) for i in range(n)] + [list(range(n))[::-1], [(len(vs) - 1) * n + i for i in range(n)]]; return mesh(name, V, F, (0, 0, 0), m, smooth=20 if n < 9 else 40)


API.update(facade=facade, window=window, door=door, rail=rail, roof=roof, build=build)


