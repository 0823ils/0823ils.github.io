# ===== 乗り物、機械、家具: 寸法と線の数字から、板金の体・車輪・歯車・いす・棚を作る =====
class _Set(list): body = None; wheels = ()


def _pts(v, y): return float(v) if np.ndim(v) == 0 else float(np.interp(y, [p[0] for p in v], [p[1] for p in v]))
def _softline(P, n, k):   # 折れ線を、角だけなめらかに読む
    P = sorted((float(a), float(b)) for a, b in P); X, Y = np.array([p[0] for p in P]), np.array([p[1] for p in P]); g = np.linspace(X[0] - k, X[-1] + k, 1200); v = np.interp(g, X, Y); lo, hi = g < X[0], g > X[-1]
    if len(X) > 1: v[lo] = Y[0] + (g[lo] - X[0]) * (Y[1] - Y[0]) / max(X[1] - X[0], 1e-9); v[hi] = Y[-1] + (g[hi] - X[-1]) * (Y[-1] - Y[-2]) / max(X[-1] - X[-2], 1e-9)
    m = int(k / (g[1] - g[0])) | 1
    if m > 1: w = np.hanning(m + 2)[1:-1]; w /= w.sum(); v = np.convolve(np.pad(v, m // 2, mode='edge'), w, 'valid')
    return lambda y: np.interp(y, g, v)


def _roundpoly(P, r, n=5):   # 多角形の角を丸くする
    P = [np.array(p, float) for p in P]; o = []
    for i, p in enumerate(P):
        a, b = P[i - 1] - p, P[(i + 1) % len(P)] - p; la, lb = np.linalg.norm(a), np.linalg.norm(b); q = r[i] if isinstance(r, (tuple, list)) else r
        if q <= 0 or min(la, lb) < 1e-6: o.append(p); continue
        a, b = a / la, b / lb; h = math.acos(max(-1, min(1, float(a @ b)))) / 2; d = min(q / max(math.tan(h), .05), la * .48, lb * .48); s, e = p + a * d, p + b * d
        for t in np.linspace(0, 1, n): o.append((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e)
    return np.array(o)


_VW = dict(side=(1, 2, 0, 1), left=(1, 2, 0, 1), right=(1, 2, 0, -1), front=(0, 2, 1, -1), back=(0, 2, 1, 1), top=(0, 1, 2, 1), under=(0, 1, 2, -1))
def _views(v): return ['left', 'right'] if v == 'side' else [v]


def _halve(Q, a, n):   # 面の並びを、線 a・向き n で2つに分ける。Q の点は [2次元2, 位置3, 向き3]
    I, O = [], []
    for q in Q:
        d = (q[:, :2] - a) @ n
        if (d >= -1e-7).all(): I.append(q); continue
        if (d <= 1e-7).all(): O.append(q); continue
        i, o = [], []; m = len(q)
        for k in range(m):
            p, e, dp, de = q[k], q[(k + 1) % m], d[k], d[(k + 1) % m]
            if dp >= 0: i.append(p)
            if dp <= 0: o.append(p)
            if dp * de < 0: t = dp / (dp - de); x = p + (e - p) * t; i.append(x); o.append(x)
        if len(i) > 2: I.append(np.array(i))
        if len(o) > 2: O.append(np.array(o))
    return I, O


class _Skin:   # 切り分けられる面。poly=[(点の並び Nx6(位置,向き), 質感の番号)]
    def __init__(s, V, N, F, m=0): X = np.concatenate([V, N], 1); s.p = [X[list(f)] for f in F]; s.m = [m] * len(F); s.V, s.F = V, F; s.t = _BVH.FromPolygons([Vector(v) for v in V.tolist()], [list(f) for f in F])
    def take(s, vw, P, inside=0., any_=False, face=.12):   # 絵 vw の多角形 P の内側の面を抜き出す
        a, b, c, sg = _VW[vw]; P = np.asarray(P, float); lo, hi = P.min(0), P.max(0); cand, kp, km = [], [], []
        for q, m in zip(s.p, s.m):
            x, y = q[:, a], q[:, b]
            if x.max() < lo[0] or x.min() > hi[0] or y.max() < lo[1] or y.min() > hi[1] or not any_ and q[:, 3 + c].mean() * sg < face or any_ and q[:, c].mean() * sg < inside: kp.append(q); km.append(m)
            else: cand.append((np.concatenate([q[:, [a, b]], q], 1), m))
        ar = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))); P = P if ar > 0 else P[::-1]; E = np.roll(P, -1, 0) - P; Nn = np.stack([-E[:, 1], E[:, 0]], 1); cr = E[:, 0] * np.roll(E, -1, 0)[:, 1] - E[:, 1] * np.roll(E, -1, 0)[:, 0]; cv = (cr > -1e-9).all(); got = []
        for q, m in cand:
            I = [q]
            for a_, n_ in zip(P, Nn):
                I2, O = _halve(I, a_, n_)
                if cv: I = I2; kp += [o[:, 2:] for o in O]; km += [m] * len(O)
                else: I = I2 + O
                if not I: break
            if cv: got += I
            else:
                for o in I:
                    x, y = o[:, :2].mean(0); w = False
                    for i in range(len(P)):
                        (x1, y1), (x2, y2) = P[i], P[(i + 1) % len(P)]
                        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: w = not w
                    if w: got.append(o)
                    else: kp.append(o[:, 2:]); km.append(m)
        s.p, s.m = kp, km; return [g[:, 2:] for g in got]
    def on(s, vw, p, out=0.):   # 絵の上の点を、面の上の点と向きにする
        a, b, c, sg = _VW[vw]; o = np.zeros(3); o[a], o[b], o[c] = p[0], p[1], sg * 60.; d = np.zeros(3); d[c] = -sg; h = s.t.ray_cast(Vector(o), Vector(d))
        if h[0] is None: return None
        n = np.array(h[1]); n = n if n[c] * sg > 0 else -n; return np.array(h[0]) + n * out, n


def _rim_of(G):   # 抜き出した面の、ふちの輪
    key = lambda v: tuple(np.round(v[:3], 5)); E = {}
    for g in G:
        k = [key(v) for v in g]
        for i in range(len(g)):
            a, b = k[i], k[(i + 1) % len(g)]
            if a == b: continue
            if (b, a) in E: del E[(b, a)]
            else: E[(a, b)] = (g[i], g[(i + 1) % len(g)])
    return E


def _chain(E):
    nx = {}; [nx.setdefault(a, []).append((b, v)) for (a, b), v in E.items()]; L = []
    while nx:
        a = next(iter(nx)); l = []; s = a
        while a in nx: b, v = nx[a].pop(); (nx[a] or nx.pop(a)); l.append(v[0]); a = b
        if len(l) > 5: L.append((l, a == s))
    return L


def _paint2(c, rough=.24, metal=.12): return c if isinstance(c, bpy.types.Material) else mat(c) if isinstance(c, str) and c[0] != '#' else mat('plain', c, rough=rough, metal=metal)
def _glass2(g):
    g = g if isinstance(g, (tuple, list)) else (g, 1.); return mat('plain', g[0], rough=.05, metal=.35) if g[1] >= .99 else mat('glass', g[0], rough=.04, alpha=g[1])


def _ribbon(S, vw, P, w, h, m, name, close=False, step=.03):   # 面の上をはう線。h=0 で黒いすき間、h>0 で盛り上がった飾り
    P = [np.array(p, float) for p in P]; P = P + [P[0]] if close else P; Q = [P[0]]
    for a, b in zip(P[:-1], P[1:]): k = max(1, int(np.linalg.norm(b - a) / step)); Q += [a + (b - a) * (i + 1) / k for i in range(k)]
    if w > .028 and len(Q) > 1:   # 太い帯は、幅の中も面に沿わせる
        Q2 = np.array(Q); T = np.gradient(Q2, axis=0); T = T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9); B = np.stack([-T[:, 1], T[:, 0]], 1); us = np.linspace(-.5, .5, max(4, int(w / .02) + 1)); z = max(h, .0015, .0005 * float(np.ptp(S.V[:, 1]))); G = [[S.on(vw, q + b * w * u, z * (1 if 0 < i < len(us) - 1 or h < .004 else .2)) for i, u in enumerate(us)] for q, b in zip(Q2, B)]; V, F, ix = [], [], {}
        for i, r in enumerate(G):
            for j, p in enumerate(r):
                if p is not None: ix[i, j] = len(V); V.append(p[0].tolist())
        for i in range(len(G) - 1):
            for j in range(len(us) - 1):
                f = [ix.get(k) for k in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))]
                if None in f or max(math.dist(V[f[0]], V[f[2]]), math.dist(V[f[1]], V[f[3]])) > .25 + w: continue
                n = np.cross(np.array(V[f[1]]) - V[f[0]], np.array(V[f[3]]) - V[f[0]]); F.append(f if n @ G[i][j][1] > 0 else f[::-1])
        return mesh(name, V, F, (0, 0, 0), m, smooth=60) if F else None
    H = [S.on(vw, q) for q in Q]; run, R_ = [], []
    for x in H + [None]:
        if x is None or run and np.linalg.norm(x[0] - run[-1][0]) > step * 6:
            if len(run) > 1: R_.append(run)
            run = [x] if x is not None else []
        else: run.append(x)
    V, F = [], []
    for run in R_:
        X, N = np.array([r[0] for r in run]), np.array([r[1] for r in run]); T = _nz(np.gradient(X, axis=0)); B = np.cross(T, N); sh = [(-.5, max(.0008, .0002 * float(np.ptp(S.V[:, 1])))), (.5, max(.0008, .0002 * float(np.ptp(S.V[:, 1]))))] if h <= 0 else [(-.5, -.002), (-.42, h * .7), (-.2, h), (.2, h), (.42, h * .7), (.5, -.002)]; k = len(sh); o = len(V)
        for x, n, b in zip(X, N, B): V += [(x + b * w * u + n * z).tolist() for u, z in sh]
        F += [[o + i * k + j, o + i * k + j + 1, o + (i + 1) * k + j + 1, o + (i + 1) * k + j] for i in range(len(X) - 1) for j in range(k - 1)]
    return mesh(name, V, F, (0, 0, 0), m, smooth=60) if F else None


def hull(name, top, bottom, width, side=((0, 1),), color='#b03a2e', r=.06, r2=None, crown=.03, nose=(.12, .12), end=.05, front=None, rear=None, soft=.08, panels=(), lines=(), wheels=(), floor='#1c1d1f', res=1., at=(0, 0, 0), rot=0):
    """なめらかな板金や船体を、線の数字から張る。車、バス、電車、船、飛行機、家電、ロボットの胴に。手前(-y)が前。長さはm
    top=[(前後y, 高さz),…] 横から見た上の線  bottom=[(y,z),…] 下の線  width=幅か[(y,幅),…] 上から見た幅
    side=[(高さz, 幅の倍率),…] 前から見た横のふくらみ(窓より上をせばめる、船底をすぼめる)  r=上の角の丸みm r2=下の角の丸み(どちらも数か[(y,m),…]) crown=屋根や天井のふくらみm
    nose=(前,後ろ) 上から見た角の丸み end=横から見た前後の角の丸み front rear=[(高さ, 引っこみm),…] 前と後ろの面の形 soft=線の折れ目のなめらかさm
    panels=[dict(view='side'|'front'|'back'|'top', pts=[(横,縦),…]輪郭 か c=(中心) w= h=, round=角の丸み, glass=(色,濃さ) か color=色か質感, glow=光る強さ, depth=引っこみm, trim=(太さ,色) ふち, bars=(本数,'h'か'v',色) 格子, bulbs=(個数,半径,色) 中の電球),…] 面を切って、窓・灯り・格子・色分けにする。side は左右両方、座標は (y,z)。front back は (x,z)、top は (x,y)
    lines=[dict(view=, pts=[…], w=幅, h=0ですき間の線(ドアの継ぎ目) 高さを書くと飾りの帯, color=, close=),…]
    wheels=[dict(y=, r=, w=, gap=車輪とのすき間, inset=内側へm, lip=ふちの出っぱり, ほかは wheel と同じ),…] 左右の車輪と、その穴
    戻り値 h は並び。h.body=体 h.wheels=車輪(spin で回せる)"""
    y0, y1 = max(min(p[0] for p in top), min(p[0] for p in bottom)), min(max(p[0] for p in top), max(p[0] for p in bottom)); L = y1 - y0; ft, fb = _softline(top, 0, soft), _softline(bottom, 0, soft); fw = _softline(width, 0, soft) if np.ndim(width) else (lambda y: float(width)); r2 = r if r2 is None else r2; sf = lambda z: _pts(side, z) if len(side) > 1 else float(side[0][1]); nz_ = nose if np.ndim(nose) else (nose, nose); en = end if np.ndim(end) else (end, end)
    ys = [y0 + e * (1 - math.cos(t)) for e in [max(nz_[0], en[0], 1e-3)] for t in np.linspace(0, math.pi / 2, 10)] + [y1 - e * (1 - math.cos(t)) for e in [max(nz_[1], en[1], 1e-3)] for t in np.linspace(0, math.pi / 2, 10)]; n_ = int(max(18, min(110, L / max(.045, L / 90)) * res)); ys = sorted({round(v, 5) for v in ys + np.linspace(ys[9], ys[10] if len(ys) > 10 else y1, n_).tolist() if y0 <= v <= y1}); ys = [y for i, y in enumerate(ys) if i == 0 or y - ys[i - 1] > L * .0012]; ys[0], ys[-1] = y0, y1
    ins = lambda t, e: 0. if e <= 0 or t >= e else e - math.sqrt(max(0, e * e - (e - t) ** 2)); sg_ = [14, 6, 6]
    def sec(y):
        a, b = y - y0, y1 - y; iw = ins(a, nz_[0]) + ins(b, nz_[1]); iz = ins(a, en[0]) + ins(b, en[1]); zt, zb = float(ft(y)) - iz, float(fb(y)) + iz; zt = max(zt, zb + .004); W = max(.002, float(fw(y)) / 2 - iw); h = zt - zb; q2, q1 = min(_pts(r, y), h * .5, W * .98), min(_pts(r2, y), h * .5, W * .98); P = []
        x_ = lambda z: W * sf(z); xb, xt = x_(zb + q1), x_(zt - q2); q1, q2 = min(q1, xb * .98), min(q2, xt * .98)
        for t in np.linspace(0, 1, 5)[:-1]: P.append(((xb - q1) * t, zb))
        for t in np.linspace(0, math.pi / 2, 8)[:-1]: P.append((xb - q1 + q1 * math.sin(t), zb + q1 * (1 - math.cos(t))))
        for t in np.linspace(0, 1, 20): z = zb + q1 + (h - q1 - q2) * t; P.append((x_(z), z))
        for t in np.linspace(0, math.pi / 2, 9)[1:]: P.append((xt - q2 + q2 * math.cos(t), zt - q2 + q2 * math.sin(t)))
        for t in np.linspace(1, 0, 7)[1:]: P.append(((xt - q2) * t, zt))
        P = np.array(P); u = np.clip(P[:, 0] / max(xt, 1e-6), 0, 1); up = np.clip((P[:, 1] - (zt - q2)) / max(q2, 1e-6), 0, 1); P[:, 1] += crown * min(1, xt / .4) * (1 - u ** 2) * up * (1 - iz / max(max(en), 1e-6) * .6); return P
    S_ = np.array([sec(y) for y in ys]); nc = S_.shape[1]; R_ = np.concatenate([np.concatenate([S_[:, :, :1], np.repeat(np.array(ys)[:, None, None], nc, 1), S_[:, :, 1:]], 2), (np.concatenate([S_[:, :, :1], np.repeat(np.array(ys)[:, None, None], nc, 1), S_[:, :, 1:]], 2) * (-1, 1, 1))[:, ::-1][:, 1:-1]], 1); ny, m = R_.shape[:2]; V = R_.reshape(-1, 3); F = [[i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j] for i in range(ny - 1) for j in range(m)]
    vA = V[np.array(F)]; nA = np.cross(vA[:, 1] - vA[:, 0], vA[:, 2] - vA[:, 0]); cA = vA.mean(1); cA[:, 0] = cA[:, 0]; ce = np.stack([0 * cA[:, 0], cA[:, 1], np.interp(cA[:, 1], ys, S_[:, :, 1].mean(1))], 1)
    if ((cA - ce) * nA).sum() < 0: F = [f[::-1] for f in F]
    # 前と後ろの面
    K = 12
    for i, fl in ((0, 0), (ny - 1, 1)):
        o = len(V); C = np.array([[(S_[i, j, 0] * u, ys[i], S_[i, j, 1]) for u in np.linspace(1, -1, K + 1)] for j in range(nc)]); V = np.concatenate([V, C.reshape(-1, 3)])
        for j in range(nc - 1):
            for k in range(K): q = [o + j * (K + 1) + k, o + j * (K + 1) + k + 1, o + (j + 1) * (K + 1) + k + 1, o + (j + 1) * (K + 1) + k]; F.append(q if fl else q[::-1])
    for prof, s, e in ((front, 1, y0), (rear, -1, y1)):
        if prof: fz = _softline(prof, 0, soft * .6); t = 1 - _sm((V[:, 1] - e) * s, 0, max(.25 * L * .5, .12)); V[:, 1] += s * fz(V[:, 2]) * t
    key = np.round(V, 6); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); V = V[first]; inv = inv.ravel(); F2 = []
    for f in F:
        g = []; [g.append(int(inv[v])) for v in f if int(inv[v]) not in g]
        if len(g) > 2: F2.append(g)
    T = np.array([f[:3] for f in F2] + [[f[0], f[2], f[3]] for f in F2 if len(f) > 3]); N = _vn(V, T)
    S = _Skin(V, N, F2); out = _Set(); MT = [_paint2(color)]; ex = []; W_ = max(float(fw(y)) for y in ys) / 2
    def mi(x):
        if x not in MT: MT.append(x)
        return MT.index(x)
    walls = []; dark = mat('plain', '#0c0d0e', rough=.8)
    for k, q in enumerate(wheels):   # 車輪の穴
        q = dict(q); y, rw, ww = q.pop('y'), q.pop('r', .33), q.pop('w', .22); gp, ig, lip = q.pop('gap', .05), q.pop('inset', .02), q.pop('lip', .012); zc = q.pop('z', rw); ra = rw + gp; C = [(y + ra * math.cos(t), zc + ra * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 40, endpoint=False)]; hb = W_
        for vw, s in (('left', 1), ('right', -1)):
            xo = [S.on(vw, (y + (rw * .9) * math.cos(t), zc + rw * .9 * math.sin(t))) for t in (.6, 1.57, 2.5)]; xo = [abs(p[0][0]) for p in xo if p is not None]; hb = min(xo) if xo else W_; xi = max(.02, hb - ig - ww - .06); G = S.take(vw, C, xi, True)
            E = _rim_of([g for g in G if g[:, 3 + 0].mean() * s > .1]); arc = [(t, S.on(vw, (y + ra * math.cos(t), zc + ra * math.sin(t)))) for t in np.linspace(-.6, math.pi + .6, 40)]; arc = [(t, p[0]) for t, p in arc if p is not None and p[0][0] * s > xi and abs(p[1][0]) > .55]
            if len(arc) > 3:
                Vw = [p for t, p in arc] + [(s * xi, p[1], p[2]) for t, p in arc]; na = len(arc); ex.append(mesh(_u('w'), [tuple(map(float, v)) for v in Vw] + [(s * xi, y, zc)], [[i, i + 1, na + i + 1, na + i] for i in range(na - 1)] + [[na + i, na + i + 1, 2 * na] for i in range(na - 1)], (0, 0, 0), mat('plain', floor, rough=.85), smooth=50))
                if lip: ex.append(tube(_u('w'), [tuple(p + np.array([s * lip * .3, 0, 0])) for t, p in arc], lip, MT[0], 8))
            w_ = wheel(f'{name}_車輪{k}{"LR"[s < 0]}', rw, ww, at=(s * (hb - ig - ww / 2), y, zc), flip=s < 0, **q); out.append(w_)
    for q in panels:
        q = dict(q); v0 = q.get('view', 'side'); P = q.get('pts')
        if P is None: (cx, cz), w, h = q['c'], q.get('w', .1), q.get('h', q.get('w', .1)); P = [(cx - w / 2, cz - h / 2), (cx + w / 2, cz - h / 2), (cx + w / 2, cz + h / 2), (cx - w / 2, cz + h / 2)]
        rd = q.get('round', .03); mir = q.get('sym') and v0 != 'side'; gl = q.get('glow', 0); mt = _glass2(q['glass']) if 'glass' in q else mat('plain', q['color'], rough=.2, glow=gl) if gl and isinstance(q.get('color'), str) else _paint2(q.get('color', '#111416'), .4, .1); dp = q.get('depth', .006 if 'glass' in q or gl or q.get('bars') or q.get('bulbs') else 0.)
        for vw in _views(v0):
            for sx in (1, -1) if mir else (1,):
                Pr = _roundpoly([(p[0] * sx, p[1]) for p in P], rd); G = S.take(vw, Pr, face=q.get('face', .55 if vw in ('top', 'under') else .12))
                if not G: WARN.append(f'hull: panels の {q.get("pts") or q.get("c")} は体の上にない'); continue
                E = _rim_of(G); k = mi(mt)
                for g in G: g = g.copy(); g[:, :3] -= g[:, 3:] * dp; S.p.append(g); S.m.append(k)
                if dp > .001:
                    wk = mi(_paint2(q['trim'][1], .4, .2) if q.get('trim') else dark)
                    for a, b in E.values(): a2, b2 = a.copy(), b.copy(); a2[:3] -= a[3:] * dp; b2[:3] -= b[3:] * dp; n = np.cross(b[:3] - a[:3], a[3:]); n = n / max(np.linalg.norm(n), 1e-9); w4 = np.array([b, a, a2, b2]); w4[:, 3:] = -n; walls.append((w4, wk))
                if q.get('trim'):
                    for l, cl in _chain(E): ex.append(tube(_u('t'), [tuple(v[:3] + v[3:] * q['trim'][0] * .3) for v in l], q['trim'][0] / 2, _paint2(q['trim'][1], .3, .4), 6, close=cl))
                a_, b_, c_, sg = _VW[vw]; lo, hi = Pr.min(0), Pr.max(0); inn = lambda x, y: all(((Pr[(i + 1) % len(Pr)] - Pr[i])[0] * (y - Pr[i][1]) - (Pr[(i + 1) % len(Pr)] - Pr[i])[1] * (x - Pr[i][0])) * ar > -1e-6 for i in range(len(Pr))); ar = np.sign(sum(Pr[i][0] * Pr[(i + 1) % len(Pr)][1] - Pr[(i + 1) % len(Pr)][0] * Pr[i][1] for i in range(len(Pr))))
                if q.get('bars'):
                    n, dr, bc = (list(q['bars']) + ['h', '#9aa0a5'])[:3] if len(q['bars']) > 2 else (q['bars'][0], q['bars'][1] if len(q['bars']) > 1 else 'h', '#9aa0a5'); h_ = dr == 'h'
                    for i in range(int(n)):
                        t = (i + .5) / n; c0 = (lo[1] + (hi[1] - lo[1]) * t) if h_ else (lo[0] + (hi[0] - lo[0]) * t); g_ = np.linspace(lo[0 if h_ else 1], hi[0 if h_ else 1], 40); g_ = [x for x in g_ if (inn(x, c0) if h_ else inn(c0, x))]
                        if len(g_) > 1: bw = (hi - lo)[1 if h_ else 0] / n * .34; l = [S.on(vw, (x, c0) if h_ else (c0, x), -dp * .35) for x in g_[::4] + [g_[-1]]]; l = [tuple(p[0]) for p in l if p]; len(l) > 1 and ex.append(tube(_u('b'), l, max(.002, min(bw / 2, .02)), _paint2(bc, .25, .8), 6))
                if q.get('bulbs'):
                    n, br, bc = (list(q['bulbs']) + ['#fff6dc'])[:3]
                    for i in range(int(n)):
                        t = (i + .5) / n; w, h = hi - lo; p = S.on(vw, (lo[0] + w * t, lo[1] + h / 2) if w >= h else (lo[0] + w / 2, lo[1] + h * t), -dp * .7)
                        if p: ex.append(ball(_u('b'), br, tuple(p[0] - np.array([0, 0, br])), mat('plain', bc, rough=.15, glow=1.6), detail=2)); d = np.zeros(3); d[c_] = sg; ex.append(tube(_u('b'), [tuple(p[0] + _nz(p[1]) * .004 + br * 1.25 * (np.eye(3)[a_] * math.cos(t2) + np.eye(3)[b_] * math.sin(t2))) for t2 in np.linspace(0, 2 * math.pi, 20, endpoint=False)], br * .16, _paint2('#c9cdd1', .15, .95), 6, close=True))
    for q in lines:
        v0 = q.get('view', 'side'); h = q.get('h', 0.); c = _paint2(q.get('color', '#0d0e10' if h <= 0 else '#c9cdd1'), .8 if h <= 0 else .2, 0 if h <= 0 else .8)
        for vw in _views(v0):
            for sx in (1, -1) if q.get('sym') and v0 != 'side' else (1,): z = _ribbon(S, vw, [(p[0] * sx, p[1]) for p in q['pts']], q.get('w', .006), h, c, _u('l'), q.get('close', False)); z and ex.append(z)
    # 1つの物に組み立てる
    PL, PM = S.p + [w for w, _ in walls], S.m + [k for _, k in walls]; A = np.concatenate(PL); ct = np.array([len(p) for p in PL]); st = np.concatenate([[0], np.cumsum(ct)[:-1]]); _, fi, iv = np.unique(np.round(A[:, :3], 6), axis=0, return_index=True, return_inverse=True); iv = iv.ravel(); fs, ms, ln = [], [], []
    for s0, c, k in zip(st, ct, PM):
        ix = []; [ix.append(j) for j in range(s0, s0 + c) if iv[j] not in [iv[z] for z in ix]]
        if len(ix) > 2: fs.append([int(iv[j]) for j in ix]); ms.append(k); ln += [A[j, 3:] for j in ix]
    me = bpy.data.meshes.new(name); me.from_pydata(A[fi, :3].tolist(), [], fs); me.polygons.foreach_set('material_index', np.array(ms, np.int32)); [me.materials.append(x) for x in MT]; me.polygons.foreach_set('use_smooth', np.ones(len(fs), bool)); me.update()
    if len(me.loops) == len(ln): me.normals_split_custom_set(_nz(np.array(ln)).tolist())
    else: WARN.append('hull: 面の一部がつぶれている')
    me['smooth'] = -1.; b = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(b); g = [b]
    if ex: j = join(name + '_部品', ex); g.append(j)
    out.wheels = list(out); out.body = b; out[:0] = g; T = Matrix.Translation(Vector([*at, 0][:3])) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    for q in out: q.matrix_basis = T @ q.matrix_basis
    return out


def wheel(name='車輪', r=.33, w=.22, rim=.66, spokes=5, spoke_w=.16, split=0., dish=.3, holes=0, tread=48, groove=.006, bolts=5, color='#c4c8cc', tire='#17181a', disc=True, at=None, flip=False, cap=None):
    """車輪。x軸のまわりに回る向き。r=半径 w=幅 rim=ホイールの半径の割合(1に近いほど細いタイヤ) spokes=棒の数(0で板) spoke_w=棒の太さ(半径の割合) split=先の分かれ具合0〜1 dish=へこみ-1〜1 holes=板にあける穴の数 tread=みぞの数 groove=みぞの深さ bolts=ボルトの数 color=ホイール cap=中心のふたの色。自転車は r=.33 w=.04 rim=.93 spokes=28 spoke_w=.012"""
    o = []; R = r * rim; h = w / 2; tm = mat('plain', tire, rough=.86); cm = _paint2(color, .22, .75); s_ = -1 if flip else 1; q = min(h * .5, (r - R) * .45); pf = [(R, -h * .86), (R + (r - R) * .35, -h * 1.0), (r - q, -h * .97), (r - q * .35, -h * .86), (r, -h * .60), (r + .001, 0), (r, h * .60), (r - q * .35, h * .86), (r - q, h * .97), (R + (r - R) * .35, h * 1.0), (R, h * .86), (R * .97, h * .5), (R * .97, -h * .5)]; pf = [(a, b) for a, b in pf]; n = 56; V, F = [], []
    P = pf + [pf[0]]; k = len(pf); X = []; [X.append((x, a * math.cos(t), a * math.sin(t))) for t in np.linspace(0, 2 * math.pi, n, endpoint=False) for a, x in pf]; F = [[i * k + j, i * k + (j + 1) % k, ((i + 1) % n) * k + (j + 1) % k, ((i + 1) % n) * k + j] for i in range(n) for j in range(k)]; o.append(mesh(_u('w'), X, F, (0, 0, 0), tm, smooth=32))
    if tread and groove: bw = min(2 * math.pi * r / tread * .55, .05); c = [box(_u('w'), (h * .78, bw, groove * 1.6), (0, 0, 0), tm, bevel=0)]; ps, rs = [], []; [(ps.append((s * h * .52, -(r - groove * 1.1) * math.sin(a + s * math.pi / tread / 2), (r - groove * 1.1) * math.cos(a + s * math.pi / tread / 2))), rs.append((math.degrees(a + s * math.pi / tread / 2), 0, 0))) for a in np.linspace(0, 2 * math.pi, int(tread), endpoint=False) for s in (1, -1)]; o += list(copies(c[0], ps, rs))
    fx = s_ * h * .80; X = []; pr = [(R * 1.02, s_ * h * .92), (R * .985, s_ * h * .97), (R * .93, s_ * h * .90), (R * .91, s_ * h * .70), (R * .90, -s_ * h * .8), (R * .96, -s_ * h * .8), (R * 1.0, s_ * h * .5)]; k = len(pr); X = [(x, a * math.cos(t), a * math.sin(t)) for t in np.linspace(0, 2 * math.pi, n, endpoint=False) for a, x in pr]; F = [[i * k + j, i * k + (j + 1) % k, ((i + 1) % n) * k + (j + 1) % k, ((i + 1) % n) * k + j] for i in range(n) for j in range(k)]; o.append(mesh(_u('w'), X, F, (0, 0, 0), cm, smooth=36))
    hx = fx - s_ * dish * h * .9; hr = max(R * .20, .012); o.append(cyl(_u('w'), hr, max(w * .28, .012), (0, 0, 0), cm, rot=(0, 90, 0), sides=24, bevel=min(.004, hr * .2))); o[-1].location = (hx - s_ * max(w * .28, .012) * (1 if s_ > 0 else 0), 0, 0) if s_ > 0 else (hx, 0, 0)
    if spokes and spoke_w * R < .012:   # 細い針金
        for i in range(int(spokes)): a = 2 * math.pi * i / spokes; b = a + .5 * (1 if i % 2 else -1); sd = 1 if i // 2 % 2 else -1; o.append(tube(_u('w'), [(sd * h * .6, hr * .8 * math.cos(b), hr * .8 * math.sin(b)), (0, R * .95 * math.cos(a), R * .95 * math.sin(a))], max(.0012, spoke_w * R * .5), cm, 4))
    elif spokes:
        tb = max(.012, w * .10)
        def spk(a0, a1, w0, w1):
            c0, c1 = np.array([math.cos(a0), math.sin(a0)]), np.array([math.cos(a1), math.sin(a1)]); V = []; m = 7
            for i in range(m): t = i / (m - 1); rr = hr * .7 + (R * .95 - hr * .7) * t; c = c0 * (1 - t) + c1 * t; c = c / np.linalg.norm(c); p = c * rr; b = np.array([-c[1], c[0]]); ww = (w0 + (w1 - w0) * t + .25 * w0 * (2 * t - 1) ** 4) / 2; xx = hx + (fx - hx) * t ** 1.5; [V.append((xx + s_ * z, *(p + b * ww * u))) for u, z in ((-1, -tb * .6), (-.72, tb * .4), (.72, tb * .4), (1, -tb * .6))]
            F = [[i * 4 + j, i * 4 + (j + 1) % 4, (i + 1) * 4 + (j + 1) % 4, (i + 1) * 4 + j] for i in range(m - 1) for j in range(4)]; return mesh(_u('w'), V, F, (0, 0, 0), cm, smooth=28)
        for i in range(int(spokes)):
            a = 2 * math.pi * i / spokes + math.pi / 2; sw = spoke_w * R * 2
            if split > 0: d = split * math.pi / spokes * .75; o += [spk(a - d * .2, a - d, sw * .62, sw * .50), spk(a + d * .2, a + d, sw * .62, sw * .50)]
            else: o.append(spk(a, a, sw * 1.1, sw * .85))
    else:
        d = mesh(_u('w'), [(hx + (fx - hx) * t ** 1.6, R * .95 * t * math.cos(a), R * .95 * t * math.sin(a)) for t in np.linspace(.001, 1, 8) for a in np.linspace(0, 2 * math.pi, 40, endpoint=False)], [[i * 40 + j, i * 40 + (j + 1) % 40, (i + 1) * 40 + (j + 1) % 40, (i + 1) * 40 + j] for i in range(7) for j in range(40)], (0, 0, 0), cm, smooth=40); o.append(d)
        for i in range(int(holes)): a = 2 * math.pi * i / holes; o.append(cyl(_u('w'), R * .09, .006, (0, 0, 0), mat('plain', '#0b0c0d', rough=.9), rot=(0, 90, 0), sides=16, bevel=0)); o[-1].location = (hx + (fx - hx) * .62 ** 1.6 - (0 if s_ > 0 else .006) + s_ * .001, R * .62 * math.cos(a), R * .62 * math.sin(a))
    if disc and spokes and spoke_w * R >= .012: dm = _paint2('#6e7276', .35, .9); o.append(cyl(_u('w'), R * .74, .014, (0, 0, 0), dm, rot=(0, 90, 0), sides=36, bevel=0)); o[-1].location = (hx - s_ * w * .34 - .007, 0, 0); o.append(cyl(_u('w'), R * .93, .004, (0, 0, 0), mat('plain', '#101113', rough=.9), rot=(0, 90, 0), sides=36, bevel=0)); o[-1].location = (-s_ * h * .72, 0, 0)
    for i in range(int(bolts)): a = 2 * math.pi * i / bolts; o.append(cyl(_u('w'), hr * .13, .012, (0, 0, 0), _paint2('#53575b', .3, .9), rot=(0, 90, 0), sides=6, bevel=0)); o[-1].location = (hx + s_ * .002 - (0 if s_ > 0 else .010), hr * .62 * math.cos(a), hr * .62 * math.sin(a))
    o.append(cyl(_u('w'), hr * .36, .010, (0, 0, 0), _paint2(cap or '#2a2d30', .25, .5), rot=(0, 90, 0), sides=20, bevel=.002)); o[-1].location = (hx + s_ * .003 - (0 if s_ > 0 else .010), 0, 0)
    bpy.context.view_layer.update(); j = join(name, o); j.location = at if at is not None else (0, 0, r); return j


def gear(name, teeth=20, r=.1, w=.03, tooth=None, bore=.2, hub=.32, holes=5, slope=0., inner=False, color='#a9adb1', at=(0, 0, 0), rot=(0, 0, 0)):
    """歯車。z軸のまわりに回る。r=歯の真ん中までの半径(かみ合う2つは r を足した分だけ離し、teeth を r の比にする) tooth=歯の高さm bore=軸の穴 hub=中心のふくらみ(半径の割合) holes=肉ぬきの穴の数 slope=歯のねじれ度(はすば) inner=内側に歯のある輪。spin(g,'z',…) で回す"""
    md = 2 * r / teeth; a_, d_ = (tooth * .45, tooth * .55) if tooth else (md, md * 1.2); m = _paint2(color, .32, .85); n = int(teeth); P = []; sg = -1 if inner else 1
    for i in range(n):
        c = 2 * math.pi * i / n; p = 2 * math.pi / n
        for f, u in ((-.36, -d_), (-.27, -d_ * .55), (-.20, 0), (-.12, a_ * .72), (-.08, a_), (.08, a_), (.12, a_ * .72), (.20, 0), (.27, -d_ * .55), (.36, -d_)): rr = r + sg * u; P.append((rr * math.cos(c + p * f), rr * math.sin(c + p * f)))
    P = np.array(P); k = len(P); ang = np.arctan2(P[:, 1], P[:, 0]); rb = r + d_ + r * .18 if inner else r * bore; Zs = [-w / 2, w / 2] if not slope else np.linspace(-w / 2, w / 2, 7); V, F = [], []; tw = lambda z: math.radians(slope) * (z / w)
    for z in Zs: c, s = math.cos(tw(z)), math.sin(tw(z)); V += [(x * c - y * s, x * s + y * c, z) for x, y in P]
    nz = len(Zs); F += [[i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j] if not inner else [i * k + j, (i + 1) * k + j, (i + 1) * k + (j + 1) % k, i * k + (j + 1) % k] for i in range(nz - 1) for j in range(k)]
    o1 = len(V); rh = max(rb, r * hub) if not inner else rb; rim = r - d_ - r * .13 if not inner else rb; web = not inner and holes and rim > rh * 1.25; ring_ = rim if web else rb
    for z in (Zs[0], Zs[-1]): V += [(ring_ * math.cos(t + tw(z)), ring_ * math.sin(t + tw(z)), z) for t in ang]
    F += [[j, o1 + j, o1 + (j + 1) % k, (j + 1) % k] if not inner else [j, (j + 1) % k, o1 + (j + 1) % k, o1 + j] for j in range(k)]; b = (nz - 1) * k; F += [[b + j, b + (j + 1) % k, o1 + k + (j + 1) % k, o1 + k + j] if not inner else [b + j, o1 + k + j, o1 + k + (j + 1) % k, b + (j + 1) % k] for j in range(k)]; F += [[o1 + j, o1 + k + j, o1 + k + (j + 1) % k, o1 + (j + 1) % k] if not inner else [o1 + j, o1 + (j + 1) % k, o1 + k + (j + 1) % k, o1 + k + j] for j in range(k)]
    o = [mesh(_u('g'), V, F, (0, 0, 0), m, smooth=24)]
    if web:
        nh = int(holes); q = 24; rA, rB = rh * .98, rim * 1.02; rm, hw = (rA + rB) / 2, (rB - rA) * .33; th = w * .45; gap = .42; O, I = [], []   # 肉ぬき: 穴と穴の間を腕でつなぐ
        for i in range(nh):
            a0 = 2 * math.pi * i / nh; aw = min(math.pi / nh * .55, hw / rm * 1.2); pl = [(rA, -aw * 1.5 * rm / rA * .8), (rm, -aw * .62), (rB, -aw * 1.25), (rB, aw * 1.25), (rm, aw * .62), (rA, aw * 1.5 * rm / rA * .8)]; pl = [(rr * math.cos(a0 + t), rr * math.sin(a0 + t)) for rr, t in pl]; o.append(prism(_u('g'), pl, th, (0, 0, -th / 2), m, bevel=min(.002, th * .1)))
    if not inner:
        t = np.linspace(0, 2 * math.pi, 40, endpoint=False); hw_ = w * (1.0 if not web else 1.25); rr = [(rb, -hw_ / 2), (rh, -hw_ / 2), (rh, hw_ / 2), (rb, hw_ / 2)]
        if rh > rb * 1.02: o.append(mesh(_u('g'), [(a * math.cos(x), a * math.sin(x), z) for x in t for a, z in rr], [[i * 4 + j, i * 4 + (j + 1) % 4, ((i + 1) % 40) * 4 + (j + 1) % 4, ((i + 1) % 40) * 4 + j] for i in range(40) for j in range(4)], (0, 0, 0), m, smooth=30))
    j = join(name, o); j.location = at; j.rotation_euler = [math.radians(x) for x in rot]; bpy.context.view_layer.update(); return j


def pipe(name, points, r=.03, bend=None, flange=0., bolts=6, color='#8d9296', every=0., clip=None):
    """配管。points を、角を bend m の丸みで曲げてつなぐ。flange=両はしのつばの大きさ(半径の倍率、0でなし) every=途中のつなぎ目の間隔m clip=留め具の色"""
    P = [np.array(p, float) for p in points]; bd = bend if bend is not None else r * 3; Q = [P[0]]; m = _paint2(color, .35, .7)
    for i in range(1, len(P) - 1):
        a, b = P[i - 1] - P[i], P[i + 1] - P[i]; la, lb = np.linalg.norm(a), np.linalg.norm(b); d = min(bd, la * .49, lb * .49); s, e = P[i] + a / la * d, P[i] + b / lb * d; Q += [(1 - t) ** 2 * s + 2 * t * (1 - t) * P[i] + t * t * e for t in np.linspace(0, 1, 8)]
    Q.append(P[-1]); o = [tube(_u('p'), [tuple(q) for q in Q], r, m, 16)]
    def ringat(p, d, k, h, bl=0):
        d = _nz(d); rx = Vector(d.tolist()).to_track_quat('Z', 'Y').to_euler(); c = [cyl(_u('p'), r * k, h, (0, 0, 0), m, sides=24, bevel=min(.002, h * .2))]; [c.append(cyl(_u('p'), r * .16, h * 1.5, (r * (k + 1) / 2 * math.cos(t), r * (k + 1) / 2 * math.sin(t), -h * .25), _paint2('#5c6064', .35, .9), sides=6, bevel=0)) for t in np.linspace(0, 2 * math.pi, bl, endpoint=False)] if bl else 0; j = join(_u('p'), c); j.location = p - d * h / 2; j.rotation_euler = rx; bpy.context.view_layer.update(); o.append(j)
    if flange: ringat(Q[0] + _nz(Q[1] - Q[0]) * r * .25, Q[1] - Q[0], flange, r * .5, bolts); ringat(Q[-1] - _nz(Q[-1] - Q[-2]) * r * .25, Q[-1] - Q[-2], flange, r * .5, bolts)
    if every:
        for a, b in zip(P[:-1], P[1:]): L = np.linalg.norm(b - a); n = int(L / every); [ringat(a + (b - a) * i / (n + 1), b - a, 1.25, r * .7) for i in range(1, n + 1)]
    return join(name, o)


def coil(name, r=.03, h=.12, turns=6, wire=.004, r2=None, color='#b9bdc1', at=(0, 0, 0), rot=(0, 0, 0), flat=True):
    """ばね、ねじ山、らせん。r=下の半径 r2=上の半径 h=高さ turns=巻き数 wire=線の太さ(半径) flat=両はしを平らに"""
    n = int(turns * 20) + 1; t = np.linspace(0, 1, n); z = h * (_sm(t, 0, 1) * .25 + t * .75) if flat else h * t; a = t * turns * 2 * math.pi; R = r + ((r2 if r2 is not None else r) - r) * t; o = tube(name, [(float(q * math.cos(x)), float(q * math.sin(x)), float(y)) for q, x, y in zip(R, a, z)], wire, _paint2(color, .25, .9), 8); o.location = at; o.rotation_euler = [math.radians(x) for x in rot]; return o


def blades(name, n=3, r=1., w=.16, twist=(38, 12), chord=(.7, 1., .45), thick=.12, root=.14, hub=.1, hub_len=None, curve=0., color='#d5d8da', hub_color=None, at=(0, 0, 0), rot=(0, 0, 0)):
    """羽根車。プロペラ、扇風機、風車、スクリュー、ヘリの羽。z軸のまわりに回る。r=半径 w=羽の幅 twist=(根元,先)のねじり度 chord=幅の変わり方(根元,…,先) thick=厚み(幅の割合) root=根元の半径の割合 hub=中心の太さm curve=先を後ろへ流す量(半径の割合)"""
    m = _paint2(color, .3, .2); hm = _paint2(hub_color or color, .3, .5); o = []; k = 21; af = [(x, y) for x, y in ((.5, 0), (.3, .32), (0, .5), (-.3, .42), (-.47, .2), (-.5, 0), (-.47, -.14), (-.3, -.2), (0, -.16), (.3, -.06))]; s = np.linspace(0, 1, k); s = np.concatenate([np.linspace(0, .8, 11), 1 - .2 * np.cos(np.linspace(0, math.pi / 2, 11))[1:]]); c = (np.interp(s, np.linspace(0, 1, len(chord)), chord) if len(chord) < 3 else _spl(np.stack([np.linspace(0, 1, len(chord)), chord, 0 * np.array(chord)], 1), 60)[:, 1][np.clip((s * 59).astype(int), 0, 59)]) * w; tp = np.sqrt(np.clip(1 - np.clip((s - .80) / .20, 0, 1) ** 2, .03, 1)); c = c * tp; V = []
    for i, q in enumerate(s): R_ = r * (root + (1 - root) * q); a = math.radians(np.interp(q, np.linspace(0, 1, len(twist)), twist)); V += [(x * c[i] * math.cos(a) - y * c[i] * thick * 2 * math.sin(a) - curve * r * q * q, R_, x * c[i] * math.sin(a) + y * c[i] * thick * 2 * math.cos(a)) for x, y in af]
    u = len(af); F = [[i * u + j, i * u + (j + 1) % u, (i + 1) * u + (j + 1) % u, (i + 1) * u + j] for i in range(k - 1) for j in range(u)] + [list(range(u))[::-1], [(k - 1) * u + j for j in range(u)]]; b = mesh(_u('b'), V, F, (0, 0, 0), m, smooth=50); o += list(copies(b, [(0, 0, 0)] * int(n), [(0, 0, 360 * i / n) for i in range(int(n))])); hl = hub_len or max(hub * 1.2, w * .6)
    if root * r > hub * .7: o += list(copies(tube(_u('b'), [(0, 0, 0), (0, r * root * 1.15, 0)], max(.004, w * .10), hm, 8), [(0, 0, 0)] * int(n), [(0, 0, 360 * i / n) for i in range(int(n))]))
    o.append(lathe(_u('b'), [(0, -hl * .5), (hub, -hl * .5), (hub, hl * .2), (hub * .86, hl * .42), (hub * .5, hl * .62), (0, hl * .70)], (0, 0, 0), hm)); j = join(name, o); j.location = at; j.rotation_euler = [math.radians(x) for x in rot]; bpy.context.view_layer.update(); return j


def wing(name, span=4., root=1.6, tip=.8, sweep=.6, thick=.12, rise=.2, at=(0, 0, 0), sym=True, stand=False, color='#dfe3e6', flap=0.):
    """つばさ。span=片方の長さ root=根元の前後の長さ tip=先の前後の長さ sweep=先が後ろへ下がるm thick=厚み(長さの割合) rise=先の持ち上がりm sym=左右両方 stand=立てる(尾翼) flap=後ろの動く所の割合"""
    m = _paint2(color, .28, .15); N = 14; x = (1 - np.cos(np.linspace(0, math.pi, N))) / 2; yt = 5 * thick * (.2969 * np.sqrt(x) - .126 * x - .3516 * x ** 2 + .2843 * x ** 3 - .1036 * x ** 4); pf = [(a, b * 1.15) for a, b in zip(x, yt)] + [(a, -b * .75) for a, b in list(zip(x, yt))[::-1][1:-1]]; K = 9; o = []
    for s in (1, -1) if sym and not stand else (1,):
        V = []
        for i in range(K): t = i / (K - 1); e = 1 if i < K - 1 else .55; c = (root + (tip - root) * t) * (1 if i < K - 1 else .92); y0 = sweep * t + (0 if i < K - 1 else tip * .04); V += [((s * span * t, y0 + a * c, rise * t + b * c * e) if not stand else (b * c * e, y0 + a * c, span * t)) for a, b in pf]
        u = len(pf); F = [[i * u + j, i * u + (j + 1) % u, (i + 1) * u + (j + 1) % u, (i + 1) * u + j] for i in range(K - 1) for j in range(u)] + [[(K - 1) * u + j for j in range(u)], list(range(u))]; F = F if (s > 0) != stand else [f[::-1] for f in F]; o.append(mesh(_u('g'), V, F, (0, 0, 0), m, smooth=40))
        if flap:
            g = [.12, .9]; q = []
            for t in g: c = root + (tip - root) * t; q.append((s * span * t, sweep * t + c * (1 - flap), rise * t + np.interp(1 - flap, x, yt) * c * 1.15 + .002))
            for a, b in ((q[0], q[1]),): o.append(tube(_u('g'), [a, b] if not stand else [(p[2] - rise * t_ if False else np.interp(1 - flap, x, yt) * (root + (tip - root) * t_) * 1.15, p[1], span * t_) for p, t_ in zip(q, g)], .004, mat('plain', '#2b2e31', rough=.8), 5))
    j = join(name, o); j.location = at; return j


# ---------- 家具 ----------
def cushion(name, size, at=(0, 0, 0), mat=None, puff=.35, piping=0., tuft=(0, 0), rot=(0, 0, 0), color='#8a9a86'):
    """ふくらんだ布の固まり。クッション、マットレス、座面、枕。size=(幅,奥行,高さ) puff=ふくらみ0〜1 piping=ふちの丸ひもの太さm tuft=(横,奥行) ボタンでくぼませる数"""
    w, d, h = size; m = mat if mat is not None else color; m = m if isinstance(m, bpy.types.Material) else globals()['mat'](m) if isinstance(m, str) and m[0] != '#' else globals()['mat']('fabric', m); n = 26; o = []; e = 5.5 - 3.2 * puff; V, F = [], []; nx, ny = tuft; tx = [((i + .5) / nx - .5) * w for i in range(int(nx))]; ty = [((i + .5) / ny - .5) * d for i in range(int(ny))]
    for s in (1, -1):
        b = len(V)
        for j in range(n + 1):
            for i in range(n + 1):
                u, v = math.sin((i / n - .5) * math.pi) if True else 0, math.sin((j / n - .5) * math.pi); q = max(0, (1 - abs(u) ** e) * (1 - abs(v) ** e)); z = h / 2 * q ** (.28 + .30 * puff); cn = 1 - .045 * puff * (abs(u) * abs(v)) ** 1.5; x, y = u * w / 2 * cn * (1 - .04 * puff * (1 - abs(v)) * 0), v * d / 2 * cn
                if tx and s > 0: dd = min(math.hypot(x - a, y - c_) for a in tx for c_ in ty); z -= h * .30 * math.exp(-(dd / (min(w / nx, d / ny) * .16)) ** 2) * (q > .02)
                V.append((x, y, h / 2 + s * z))
        F += [[b + j * (n + 1) + i, b + j * (n + 1) + i + 1, b + (j + 1) * (n + 1) + i + 1, b + (j + 1) * (n + 1) + i][::s] for j in range(n) for i in range(n)]
    o.append(mesh(_u('c'), V, F, (0, 0, 0), m, smooth=70))
    if piping: L = [V[i] for i in range(n + 1)] + [V[(j) * (n + 1) + n] for j in range(1, n + 1)] + [V[n * (n + 1) + i] for i in range(n - 1, -1, -1)] + [V[j * (n + 1)] for j in range(n - 1, 0, -1)]; o.append(tube(_u('c'), L, piping, m, 6, close=True))
    for a in tx: o += [ball(_u('c'), (min(.014, h * .12),) * 2 + (min(.007, h * .06),), (a, c_, h * .70), m, detail=2) for c_ in ty]
    j = join(name, o); j.location = at; j.rotation_euler = [math.radians(x) for x in rot]; return j


def _leg(p, h, r, taper, splay, m, sq, dirx, diry):
    x, y = p; q = r * taper; dx, dy = dirx * math.tan(math.radians(splay)) * h, diry * math.tan(math.radians(splay)) * h
    if sq: V = [(x + dx + a * q, y + dy + b * q, 0) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [(x + a * r, y + b * r, h) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; return mesh(_u('l'), V, [[3, 2, 1, 0], [4, 5, 6, 7]] + [[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] for i in range(4)], (0, 0, 0), m, smooth=20)
    V = [(x + dx * (1 - t) + (q + (r - q) * t) * math.cos(a), y + dy * (1 - t) + (q + (r - q) * t) * math.sin(a), h * t) for t in (0, 1) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)]; return mesh(_u('l'), V, [list(range(16))[::-1], list(range(16, 32))] + [[i, (i + 1) % 16, 16 + (i + 1) % 16, 16 + i] for i in range(16)], (0, 0, 0), m, smooth=40)


def table(name='机', w=1.4, d=.7, h=.72, top=.03, corner=.03, over=.05, legs=4, leg=.03, taper=.6, splay=4., square=False, apron=.06, bar=0., shelf=0., drawers=0, plan=None, color='#a8743f', leg_color=None, at=(0, 0, 0), rot=0):
    """天板と脚のある家具。机、食卓、ちゃぶ台、棚台、スツール。top=板の厚み corner=角の丸み(大きくすると丸テーブル) over=脚から板のふちまで legs=脚の数(1で真ん中の1本) leg=脚の太さ(半径) taper=先の細さ splay=開き度 square=角材 apron=板の下の横木の高さ bar=脚をつなぐ棒の高さ(0でなし) shelf=下の棚の高さ(0でなし) drawers=引き出しの数 plan=[(x,y),…]板の形を自由に"""
    wm = lambda c: c if isinstance(c, bpy.types.Material) else mat(c) if c[0] != '#' else mat('wood', c); m = wm(color); lm = wm(leg_color) if leg_color else m; o = []; P = _roundpoly(plan or [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], corner, 9 if corner > .1 else 5); o.append(prism(_u('t'), [tuple(p) for p in P], top, (0, 0, h - top), m, bevel=min(.006, top * .25))); H = h - top; lx, ly = w / 2 - over - leg, d / 2 - over - leg
    if legs == 1: o += [lathe(_u('t'), [(0, 0), (min(w, d) * .34, 0), (min(w, d) * .33, .018), (leg * 2, .05), (leg, .12), (leg, H - .06), (leg * 2.4, H), (0, H)], (0, 0, 0), lm)]
    else:
        ps = [(lx, ly), (-lx, ly), (-lx, -ly), (lx, -ly)] if legs == 4 else [((w / 2 - over - leg) * math.cos(2 * math.pi * i / legs + math.pi / 2), (d / 2 - over - leg) * math.sin(2 * math.pi * i / legs + math.pi / 2)) for i in range(int(legs))]
        for x, y in ps: n = math.hypot(x, y) or 1; o.append(_leg((x, y), H, leg, taper, splay, lm, square, x / n, y / n))
        if apron: A = lambda a, b: o.append(box(_u('t'), (abs(b[0] - a[0]) + .02 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else .02, abs(b[1] - a[1]) + .02 if abs(b[1] - a[1]) >= abs(b[0] - a[0]) else .02, apron), ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, H - apron), m, bevel=.002)); legs == 4 and [A(ps[i], ps[(i + 1) % 4]) for i in range(4)]
        k = lambda z: math.tan(math.radians(splay)) * (H - z); pt = lambda p, z: (p[0] + p[0] / (math.hypot(*p) or 1) * k(z), p[1] + p[1] / (math.hypot(*p) or 1) * k(z), z)
        if bar: o += [tube(_u('t'), [pt(ps[i], bar), pt(ps[(i + 1) % len(ps)], bar)], leg * .5, lm, 10) for i in range(len(ps))]
        if shelf: a = pt(ps[0], shelf); o.append(box(_u('t'), (2 * abs(a[0]) + .01, 2 * abs(a[1]) + .01, .018), (0, 0, shelf), m, bevel=.003))
    for i in range(int(drawers)): W = (2 * lx - .04) / drawers; x = -lx + .02 + W * (i + .5); o += [box(_u('t'), (W - .01, 2 * ly, max(apron, .09) - .012), (x, .0, H - max(apron, .09)), m, bevel=.002), box(_u('t'), (W - .008, .018, max(apron, .09) - .010), (x, -ly - leg * .4, H - max(apron, .09)), m, bevel=.004), ball(_u('t'), .012, (x, -ly - leg * .4 - .022, H - max(apron, .09) / 2 - .012), _paint2('#8c7a55', .3, .8), detail=2)]
    j = join(name, o); j.location = at; j.rotation_euler = (0, 0, math.radians(rot)); return j


def seat(name='いす', w=.46, d=.46, h=.44, back=(.42, 8), arm=None, thick=.05, puff=.3, cushions=1, base=0., slats=0, rails=0, wrap=0., tuft=(0, 0), legs=4, leg=.016, taper=.65, splay=5., wheels=0, color='#8d9a86', frame='#8a5a34', soft=True, at=(0, 0, 0), rot=0):
    """すわる家具。いす、ベンチ、ソファ、スツール、ベッド。手前(-y)向き。w d=座る所の幅と奥行 h=座る高さ back=(背もたれの高さ, 倒す度)か None arm=(座面からの高さ, 幅)か None thick=座面の厚み cushions=横に並ぶ数 base=座面の下の箱の高さ(ソファやベッド) slats=背もたれの縦棒の数 rails=背もたれの横板の数(どちらも0なら布の背もたれ) tuft=背もたれのくぼみ(横,縦) legs=脚の数(1で真ん中の柱) wheels=柱の下の車輪の数 soft=False で板の座面 color=布 frame=脚と骨組み"""
    wm = lambda c: c if isinstance(c, bpy.types.Material) else mat(c) if c[0] != '#' else mat('wood', c); f = wm(frame); c = color if isinstance(color, bpy.types.Material) else mat('fabric', color) if color[0] == '#' else mat(color); o = []; aw = arm[1] if arm else 0; W = w + 2 * aw; zb = h - thick - base; a = math.radians(back[1]) if back else 0; bt = thick * (1.1 if not (slats or rails) else .4); up = lambda y, z: (0, d / 2 + math.sin(a) * z + y * math.cos(a), h + math.cos(a) * z - y * math.sin(a))
    if legs == 1:
        o += [cyl(_u('s'), leg * 1.6, zb - .06, (0, 0, .06), f, sides=20, bevel=.003), cyl(_u('s'), leg * 2.4, zb * .45, (0, 0, .07), f, sides=20, bevel=.004)]; n = wheels or 0; R = min(w, d) * .58
        if n: [o.extend([_leg_arm((0, 0, .10), (R * math.cos(t), R * math.sin(t), .075), .018, f), cyl(_u('s'), .026, .035, (R * math.cos(t), R * math.sin(t) - .0175, .026), mat('plain', '#1d1e20', rough=.6), rot=(90, 0, 0), sides=18, bevel=.003)]) for t in np.linspace(0, 2 * math.pi, int(n), endpoint=False) + math.pi / 2]
        else: o.append(lathe(_u('s'), [(0, 0), (R, 0), (R * .96, .02), (leg * 2, .05), (0, .06)], (0, 0, 0), f))
    elif legs:
        lx, ly = W / 2 - leg * 1.6, d / 2 - leg * 1.6
        n = max(2, int(math.ceil(legs / 2))); xs = np.linspace(-lx, lx, n)
        for x in xs:
            for y in (ly, -ly): o.append(_leg((float(x), y), zb + .004, leg, taper, splay, f, False, np.sign(x) * .7, np.sign(y) * .7))
        if not base: o += [box(_u('s'), (W - leg * 2, .018, .045), (0, s * ly, zb - .045), f, bevel=.003) for s in (1, -1)] + [box(_u('s'), (.018, d - leg * 2, .045), (s * lx, 0, zb - .045), f, bevel=.003) for s in (1, -1)]
    if base: o.append(box(_u('s'), (W, d + (bt if back else 0), base), (0, (bt / 2 if back else 0), zb), c if soft else f, bevel=min(.02, base * .2)))
    if soft: cw = w / cushions; o += [cushion(_u('s'), (cw - .004, d, thick * 1.25), (-w / 2 + cw * (i + .5), 0, h - thick * 1.05), c, puff, .004 if thick > .07 else 0) for i in range(int(cushions))]
    else: P = _roundpoly([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2 * .92, d / 2), (-w / 2 * .92, d / 2)], .05, 6); o.append(prism(_u('s'), [tuple(p) for p in P], thick, (0, 0, h - thick), f, bevel=min(.012, thick * .3)))
    if back:
        bh = back[0]
        if slats or rails:
            e = leg * .85; o += [tube(_u('s'), [(s * (w / 2 - e) * .92, d / 2 - e, h - .02), tuple(np.array(up(-e, bh)) + (s * (w / 2 - e), 0, 0))], e, f, 12) for s in (1, -1)]; o += [_board(up, -e, bh * (.93 if not i else (rails - i) / max(rails, 1) * .93), w - 2 * e, .07 if i == 0 else .05, .016, f, a) for i in range(max(1, int(rails)))]
            o += [tube(_u('s'), [(x * .94, d / 2 - e, h - .01), tuple(np.array(up(-e, bh * .92)) + (x, 0, 0))], leg * .42, f, 8) for x in np.linspace(-w / 2 + .05, w / 2 - .05, int(slats))] if slats else []
        else:
            cw = w / cushions; nt = tuft if tuft[0] else (0, 0); ex_ = .0 if not base else base * .0; [o.append(cushion(_u('s'), (cw - .004, bh, bt * 1.3), tuple(np.array(up(-bt * .15, bh / 2 + thick * .1 * 0)) + (-w / 2 + cw * (i + .5), 0, 0)), c, puff, .004 if thick > .07 else 0, nt)) for i in range(int(cushions))]
            for q in o[-int(cushions):]: q.rotation_euler = (math.radians(90) - a, 0, 0); q.location = Vector(q.location) + Vector((0, bt * .65 * 0, 0))
            if not base and legs != 1: o += [tube(_u('s'), [(s * w * .38, d / 2 - .02, zb), tuple(np.array(up(bt * .5, bh * .75)) + (s * w * .38, 0, 0))], leg * .8, f, 10) for s in (1, -1)]
            if legs == 1: o.append(tube(_u('s'), [(0, d * .1, zb), (0, d / 2 + bt, zb), tuple(up(bt * 1.1, bh * .5))], leg * 1.2, f, 10, True))
            if base: o.append(box(_u('s'), (W, bt * .8, bh * .86 + thick), (0, d / 2 + bt * .75, h - thick), c, (-back[1], 0, 0), min(.03, bt * .3)))
    if arm:
        ah, _ = arm
        for s in (1, -1):
            x = s * (w / 2 + aw / 2)
            if base: o += [box(_u('s'), (aw, d + bt * .6, ah + thick), (x, bt * .3, h - thick), c, bevel=min(.035, aw * .35))]
            else: o += [box(_u('s'), (aw, d * .82, .026), (x, d * .06, h + ah - .026), f if not soft or aw < .05 else c, bevel=.010), tube(_u('s'), [(x, -d * .28, h - thick), (x, -d * .28, h + ah - .02)], leg * .8, f, 10), tube(_u('s'), [(x, d * .40, h - thick), (x, d * .40, h + ah - .02)], leg * .8, f, 10)]
    bpy.context.view_layer.update(); j = join(name, o); j.location = at; j.rotation_euler = (0, 0, math.radians(rot)); return j


def _leg_arm(a, b, r, m): return tube(_u('s'), [a, b], [r * 1.2, r * .8], m, 8)
def _board(up, y, z, w, h, t, m, a): o = box(_u('s'), (w, t, h), up(y, z), m, bevel=min(.006, t * .3)); o.rotation_euler = (-a, 0, 0); return o


def cabinet(name='棚', w=.8, d=.4, h=1.2, rows=((1, 2, .5),), board=.018, legs=0., leg=.018, front=.0, gap=.003, knob=('#8c7a55', .012), glass=None, color='#b98a55', front_color=None, back=True, top_over=0., at=(0, 0, 0), rot=0):
    """箱の家具と機械。本棚、たんす、食器棚、テレビ台、冷蔵庫、ロッカー、キッチン。手前(-y)向き
    rows=[(高さの割合, 横に割る数, 前板),…] 下から上へ。前板=0で開いた棚、1で引き出し、2で左右に開くとびら、.5で半分だけ引き出した引き出し(0〜1 は出し具合)、2〜3 はとびらの開き具合。横ごとに変えるなら前板を並びに
    board=板の厚み legs=脚の高さ front=前板の出っぱり knob=(色,半径)か None、半径を (幅,太さ) にすると横長の取っ手 glass=(色,濃さ) とびらをガラスに"""
    wm = lambda c: c if isinstance(c, bpy.types.Material) else mat(c) if c[0] != '#' else mat('wood', c); m = wm(color); fm = wm(front_color) if front_color else m; o = []; B = lambda s, a, m_=m, r=(0, 0, 0), bv=.0025: o.append(box(_u('k'), s, a, m_, r, bv)); z0 = legs; H = h - legs; t = board
    [B((t, d, H), (s * (w / 2 - t / 2), 0, z0)) for s in (1, -1)]; B((w - 2 * t, d, t), (0, 0, z0)); B((w + 2 * top_over, d + top_over, t), (0, -top_over / 2, z0 + H - t)); back and B((w - 2 * t, .006, H - 2 * t), (0, d / 2 - .004, z0 + t)); rs = [tuple(r) if isinstance(r, (tuple, list)) else (1, 1, r) for r in rows]; tot = sum(r[0] for r in rs); z = z0 + t; HH = H - 2 * t; kn = knob
    if legs: o += [_leg((sx * (w / 2 - leg * 2), sy * (d / 2 - leg * 2)), legs, leg, .7, 6 if legs > .08 else 0, m, False, sx * .7, sy * .7) for sx in (1, -1) for sy in (1, -1)]
    def handle(x, y, z, vert=False):
        if not kn: return
        km = _paint2(kn[0], .28, .8)
        if isinstance(kn[1], (tuple, list)): L, q = kn[1]; P = [(-L / 2, 0), (-L / 2, -.03), (L / 2, -.03), (L / 2, 0)]; o.append(tube(_u('k'), [((x, y + b, z + a) if vert else (x + a, y + b, z)) for a, b in P], q, km, 8))
        else: o.append(ball(_u('k'), kn[1], (x, y - kn[1] * 1.1, z - kn[1]), km, detail=2)); o.append(cyl(_u('k'), kn[1] * .5, kn[1], (x, y, z), km, rot=(90, 0, 0), sides=10, bevel=0))
    for i, (rh, n, fr) in enumerate(rs):
        n = int(n); zh = HH * rh / tot; i and B((w - 2 * t, d - .01, t), (0, .005, z - t / 2)); cw = (w - 2 * t) / n; [B((t, d - .01, zh), (-w / 2 + t + cw * k, .005, z)) for k in range(1, n)]
        for k in range(n):
            f = fr[k % len(fr)] if isinstance(fr, (tuple, list)) else fr; x = -w / 2 + t + cw * (k + .5); fw, fh = cw - (t if not front else 0) + (t if front else 0) - 2 * gap, zh - (t if not front else 0) - 2 * gap + (t * .5 if front else 0); yf = -d / 2 + (t / 2 if not front else -t / 2); zf = z + (zh - fh) / 2
            if not f: continue
            if f <= 1: q = 0 if f == 1 else f * d * .8; B((fw, t, fh), (x, yf - q, zf), fm, bv=.004); handle(x, yf - q - t / 2, zf + fh / 2); q and (B((fw - .03, .008, fh * .7), (x, yf - q + d * .85, zf + .01)), [B((.010, d * .85, fh * .7), (x + s * (fw / 2 - .02), yf - q + d * .42, zf + .01)) for s in (1, -1)], B((fw - .03, d * .85, .006), (x, yf - q + d * .42, zf + .012)))
            else:
                nd = 2 if cw > .55 else 1; op = (f - 2) * 110
                for g in range(nd):
                    dw = fw / nd - (gap if nd > 1 else 0); s = (-1 if g == 0 else 1) if nd > 1 else (-1 if k % 2 == 0 else 1); hx = x + s * fw / 2 if nd > 1 else x + s * fw / 2; a = math.radians(op) * (1 if s < 0 else -1); cx = lambda u: (hx - s * u * math.cos(a), yf - abs(math.sin(a)) * u)
                    if glass:
                        e = .045; sw = [(e / 2, e, fh, 0), (dw - e / 2, e, fh, 0), (dw / 2, dw - 2 * e, e, 0), (dw / 2, dw - 2 * e, e, fh - e)]; [B((q[1], t, q[2]), (*cx(q[0]), zf + q[3]), fm, (0, 0, -s * math.degrees(a) * -s if False else math.degrees(-a if s < 0 else -a))) for q in sw]; o.append(box(_u('k'), (dw - 2 * e, .005, fh - 2 * e), (*cx(dw / 2), zf + e), _glass2(glass), (0, 0, math.degrees(-a)), 0))
                    else: B((dw, t, fh), (*cx(dw / 2), zf), fm, (0, 0, math.degrees(-a)), .004)
                    hp = cx(dw - .035); handle(hp[0], hp[1] - t / 2, zf + fh * (.5 if zf > .8 or fh > .6 else .8), isinstance(kn[1], (tuple, list)) if kn else False)
        z += zh
    j = join(name, o); j.location = at; j.rotation_euler = (0, 0, math.radians(rot)); return j


API.update(hull=hull, wheel=wheel, gear=gear, pipe=pipe, coil=coil, blades=blades, wing=wing, cushion=cushion, table=table, seat=seat, cabinet=cabinet)


