# ---- 人の形: 書かれた線から、点と面を1つずつ計算して作る。用意された人形・体・顔のデータは一切ない ----
def _ln_pl(P, what, n=2):   # [(高さ, 値…)] を高さの順に
    try: A = np.array(sorted([tuple(float(v) for v in p) for p in P]), float)
    except Exception: raise ValueError(f'{what} は [(高さ,値),…] で書く')
    if A.ndim != 2 or len(A) < n: raise ValueError(f'{what} は {n} 点以上書く')
    return A
def _ln_cv(A, q, k=1):   # 線をなめらかに読む(行きすぎない3次)
    x, y = A[:, 0], A[:, k]; q = np.asarray(q, float)
    if len(x) < 3: return np.interp(q, x, y)
    h = np.maximum(np.diff(x), 1e-9); d = np.diff(y) / h; m = np.zeros(len(x)); m[0], m[-1] = d[0], d[-1]
    a, b = d[:-1], d[1:]; w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]; s = a * b > 0; m[1:-1][s] = ((w1 + w2)[s]) / (w1[s] / a[s] + w2[s] / b[s])
    i = np.clip(np.searchsorted(x, q, 'right') - 1, 0, len(x) - 2); t = np.clip((q - x[i]) / h[i], 0, 1); return (2 * t ** 3 - 3 * t * t + 1) * y[i] + (t ** 3 - 2 * t * t + t) * h[i] * m[i] + (3 * t * t - 2 * t ** 3) * y[i + 1] + (t ** 3 - t * t) * h[i] * m[i + 1]
def _lowhull(x, y):   # 下から支える線(出っぱりだけを取り出すため)
    H = []
    for p in zip(x.tolist(), y.tolist()):
        while len(H) > 1 and (H[-1][0] - H[-2][0]) * (p[1] - H[-2][1]) - (H[-1][1] - H[-2][1]) * (p[0] - H[-2][0]) <= 0: H.pop()
        H.append(p)
    return np.interp(x, [h[0] for h in H], [h[1] for h in H])


class _Net:   # 点と面をためる入れ物。面は (3点, 絵の座標, 種類)
    def __init__(s): s.P, s.F, s.U, s.G, s.n = [], [], [], [], 0
    def add(s, P): P = np.asarray(P, float).reshape(-1, 3); i = s.n + np.arange(len(P)); s.P.append(P); s.n += len(P); return i
    def tri(s, F, U, g): s.F.append(np.asarray(F, int).reshape(-1, 3)); s.U.append(np.asarray(U, float).reshape(-1, 3, 2)); s.G.append(np.full(len(s.F[-1]), g))
    def grid(s, I, rect, g=0, ok=None, roll=0):   # 点の番号の表 I を面にする。-1 は穴
        R, C = I.shape; r, c = [x.ravel() for x in np.meshgrid(np.arange(R - 1), np.arange(C - 1), indexing='ij')]; x0, y0, x1, y1 = rect; q = np.stack([I[r, c], I[r, c + 1], I[r + 1, c + 1], I[r + 1, c]], 1); k = (q >= 0).all(1)
        if ok is not None: k &= ok[r, c]
        cu = (c + roll) % (C - 1); u = lambda a, b: np.stack([x0 + (x1 - x0) * (cu + a) / (C - 1), y0 + (y1 - y0) * (r + b) / (R - 1)], 1); U = np.stack([u(0, 0), u(1, 0), u(1, 1), u(0, 1)], 1); q, U = q[k], U[k]; s.tri(np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.concatenate([U[:, [0, 1, 2]], U[:, [0, 2, 3]]]), g)


_BN = ['hips', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot', 'spine', 'chest', 'neck', 'head'] + [s + n for n in ('Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'Toes', 'Eye') for s in ('left', 'right')] + [s + f + p for s in ('left', 'right') for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Little') for p in ('Proximal', 'Intermediate', 'Distal')] + ['upperChest']
def _bpar(n):   # 骨の親
    s = 'left' if n[:4] == 'left' else 'right' if n[:5] == 'right' else ''; q = n[len(s):]; f = {'spine': 'hips', 'chest': 'spine', 'upperChest': 'chest', 'neck': 'upperChest', 'head': 'neck', 'UpperLeg': 'hips', 'LowerLeg': s + 'UpperLeg', 'Foot': s + 'LowerLeg', 'Toes': s + 'Foot', 'Shoulder': 'upperChest', 'UpperArm': s + 'Shoulder', 'LowerArm': s + 'UpperArm', 'Hand': s + 'LowerArm', 'Eye': 'head'}
    if q in f: return f[q]
    return None if n == 'hips' else s + 'Hand' if 'Proximal' in q else n.replace('Intermediate', 'Proximal') if 'Intermediate' in q else n.replace('Distal', 'Intermediate')


def _psd(o, c, a, b, e, r, p=2.):   # だ円の切り口の筒までの距離。o=軸に直角の2つの座標、e=はしからはみ出した長さ
    d0, d1 = o[0] - c[0], o[1] - c[1]; q = ((np.abs(d0) / a) ** p + (np.abs(d1) / b) ** p + (np.abs(e) / r) ** p) ** (1 / p); l = np.sqrt(d0 * d0 + d1 * d1 + e * e); return np.where(q < 1e-3, -np.minimum(a, b), l * (1 - 1 / np.maximum(q, 1e-3)))
def _smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25


def _mk_body(b, N):
    """首から下。線から立体の式を作り、面の点をその表面に置く"""
    L = b.L; H = b.H; T = L['torso'] * H; AR = L['arm'][2] * (1, H); LG = L['leg'] * (1, H, H); nz, nr = L['neck'][0] * H, L['neck'][1] * H; cz = L['chin'] * H; hh = H - cz; ax, ay = L['shoulder'][0] * H, L['shoulder'][1] * H; hx, hz = L['hip'][0] * H, L['hip'][1] * H; kz, az = L['knee'] * H, L['ankle'] * H; el, wr = L['arm'][0] * H, L['arm'][1] * H; fl = L['foot'] * H; hl = L['hand'] * H
    r0 = float(_ln_cv(AR, 0.)); lw = float(_ln_cv(LG, 0.)); zc = hz - max(.030 * H, min(.6 * lw, .045 * H)); male = b.sex == 'male'
    # 胸の出っぱりは、左右2つに分ける
    g = np.linspace(T[0, 0], T[-1, 0], 200); i0 = int(np.argmin(np.where((g > hz + .05 * H) & (g < ay - .06 * H), _ln_cv(T, g, 1), 9))); fr = _ln_cv(T, g, 2); ex = np.zeros(200); ex[i0:] = np.maximum(fr[i0:] - _lowhull(g[i0:], fr[i0:]), 0); b.wz = float(g[i0]); b.bz = float(g[ex.argmax()]) if ex.max() > .004 * H else b.wz + (ay - b.wz) * .62
    def torso(X):
        z = np.clip(X[:, 2], T[0, 0], T[-1, 0]); w, k = _ln_cv(T, z, 1), _ln_cv(T, z, 3); e = np.interp(z, g, ex); f = _ln_cv(T, z, 2) - e; u = np.abs(X[:, 0]) / np.maximum(w, 1e-6); lo = np.exp(-((u - .50) / .36) ** 2); f = f + e * np.maximum(lo, (.42 if not male else .75) * (1 - _sm(u, .3, .9))) * 1.02; y = X[:, 1]; return _psd((X[:, 0], y), (0, 0), w, np.where(y < 0, f, k), X[:, 2] - z, .03 * H, 2.35)
    cyl = lambda t: np.interp(t, [0, .3, .5, .72, 1], [0, -.003 * H, -.002 * H, .006 * H, .012 * H])
    def leg(X): z = np.clip(X[:, 2], az * .7, hz); t = (hz - z) / (hz - az); return _psd((X[:, 0], X[:, 1]), (lgx(t), cyl(t)), _ln_cv(LG, t, 1), _ln_cv(LG, t, 2), X[:, 2] - z, lw * .8)
    lgx = lambda t: np.interp(t, [0, (hz - kz) / (hz - az), 1], [hx, hx * .90, hx * .84])
    def arm(X): x = np.clip(X[:, 0], ax, ax + wr); r = _ln_cv(AR, (x - ax) / wr); return _psd((X[:, 1], X[:, 2]), (0, ay), r, r * 1.02, X[:, 0] - x, r)
    ny = lambda z: np.interp(z, [nz - .02 * H, cz + .1 * hh], [.004 * H, -.002 * H])
    def neck(X): z = np.clip(X[:, 2], nz - .02 * H, cz + .4 * hh); r = nr * np.interp(z, [nz, cz], [1.04, .97]); return _psd((X[:, 0], X[:, 1]), (0, ny(z)), r, r * 1.02, X[:, 2] - z, nr)
    A_, B_ = np.array([nr * .45, .006 * H, nz + nr * .55]), np.array([ax * .98, .002 * H, ay + r0 * .12])
    def trap(X): d = B_ - A_; t = np.clip((X - A_) @ d / (d @ d), 0, 1); return np.linalg.norm(X - A_ - t[:, None] * d, axis=1) - (r0 * .72 + (r0 * .84 - r0 * .72) * t)
    ya = cyl(1.) ; hb = ya + .235 * fl; fs = lambda y: np.clip((hb - y) / fl, 0, 1); HW = np.array([(0, .06), (.08, .105), (.22, .118), (.45, .125), (.68, .172), (.82, .168), (.93, .125), (1, .06)]) * (1, fl); HT = np.array([(0, max(.10 * fl, az * .55)), (.12, max(.2 * fl, az * .9)), (.32, max(.24 * fl, az * 1.0)), (.5, max(.19 * fl, az * .62)), (.7, .140 * fl), (.86, .108 * fl), (1, .080 * fl)])
    def foot(X): y = np.clip(X[:, 1], hb - fl * .97, hb - .03 * fl); s = fs(y); h = _ln_cv(HT, s) / 2; return _psd((X[:, 0], X[:, 2]), (lgx(1.) + .010 * fl * np.sin(s * 3.1) + .012 * fl * s, h), _ln_cv(HW, s), h, X[:, 1] - y, .035 * fl, 2.7)
    def sd(X):
        X = np.abs(X) * (1, 0, 0) + X * (0, 1, 1); d = _smin(torso(X), trap(X), .026 * H); d = _smin(d, neck(X), .018 * H); d = _smin(d, arm(X), .026 * H); lg = _smin(leg(X), foot(X), .022 * H); return _smin(d, lg, .022 * H)
    def proj(X, n=1, w=None):
        e = 1e-4 * H
        for _ in range(n):
            d = sd(X); G = np.stack([(sd(X + np.eye(3)[i] * e) - sd(X - np.eye(3)[i] * e)) / (2 * e) for i in range(3)], 1); st = np.clip(d, -.03 * H, .03 * H)[:, None] * G / np.maximum((G * G).sum(1), .2)[:, None]; X = X - (st if w is None else st * w[:, None])
        return X
    # 胴と首: 40列の格子。左右の腕の穴は 6×4 ます
    nc = 40; th = np.arange(nc) / nc * 2 * np.pi; za = ay - r0 * 1.45; zt = ay + r0 * .95; n1 = max(6, int(round((za - zc) / (.026 * H)))); P, nm = [], []
    def ring(z): X = np.stack([_ln_cv(T, z * 0 + np.clip(z, T[0, 0], T[-1, 0]), 1) * np.sin(th), -np.where(np.cos(th) > 0, _ln_cv(T, z * 0 + np.clip(z, T[0, 0], T[-1, 0]), 2), _ln_cv(T, z * 0 + np.clip(z, T[0, 0], T[-1, 0]), 3)) * np.cos(th), z], 1); return X
    for z in np.linspace(zc, za, n1 + 1): P.append(ring(np.full(nc, z)))
    j = np.arange(nc); jd = np.minimum(np.abs(j - 10), np.abs(j - 30)); hole = jd <= 3; sg = np.where(j < 20, 1, -1); cj = np.where(j < 20, j - 10, 30 - j); top = np.where(hole, zt, ay + r0 * np.interp(jd, [3, 10], [.75, .15]))
    for i in range(1, 5):
        X = ring(za + (top - za) * i / 4); q = np.array([ax * .90, 0, 0]); v = np.stack([sg * (ax * (.93 if i > 2 else .97)), cj / 3. * r0 * .95, za + (top - za) * i / 4], 1); k = np.interp(jd, [3, 6], [1, 0])[:, None]; P.append(X * (1 - k) + v * k)
    nb = np.stack([nr * 1.05 * np.sin(th), .004 * H - nr * 1.05 * np.cos(th), nz + nr * (.45 - .45 * np.cos(th))], 1)
    for i in (1, 2, 3, 4): s = i / 4; X = P[n1 + 4] * (1 - s) + nb * s; P.append(X)
    nt = np.stack([nr * .97 * np.sin(th), ny(cz) - nr * np.cos(th), np.maximum(cz + hh * np.interp(np.abs((th + np.pi) % (2 * np.pi) - np.pi), [0, np.pi / 2, np.pi], [.03, .06, .05]), nb[:, 2] + .004 * H)], 1); m = max(1, int(round((nt - nb)[:, 2].mean() / (.017 * H))))
    for i in range(1, m + 1): P.append(nb + (nt - nb) * i / m)
    P = np.array(P); R = len(P); I = N.add(P).reshape(R, nc); It = I.copy(); I[n1 + 1:n1 + 4][:, jd <= 2] = -1; ok = np.ones((R - 1, nc), bool); N.grid(np.concatenate([I, I[:, :1]], 1), (.01, .01, .46, .54), roll=20); kind = {'t': It[I >= 0]}
    rng = {}   # 部分ごとの点
    for sd_, s in (('left', 1), ('right', -1)):
        cl = [10 + s * 0 + c for c in range(-3, 4)] if s > 0 else [30 - c for c in range(-3, 4)]; r1, r2 = n1, n1 + 4   # cl[0]=前 cl[6]=後ろ
        lp = [I[r2, c] for c in cl] + [I[r, cl[6]] for r in (r2 - 1, r2 - 2, r2 - 3)] + [I[r1, c] for c in cl[::-1]] + [I[r, cl[0]] for r in (r1 + 1, r1 + 2, r1 + 3)]; lp = np.array(lp)
        k_ = np.arange(20); a1 = np.deg2rad(36 + 18 * k_); Q0 = np.concatenate(N.P)[lp]; a0 = np.unwrap(np.arctan2(Q0[:, 2] - ay, -Q0[:, 1])); a0 = a0 - 2 * np.pi * np.round((a0 - a1).mean() / (2 * np.pi)); te = el / wr; ts = np.unique(np.concatenate([np.array([.02, .07, .14, .22]), np.linspace(.32, te - .07, 3), [te - .035, te, te + .035], np.linspace(te + .08, .97, 6)])); rows = [lp]
        for i, t in enumerate(ts):
            a = a0 + (a1 - a0) * min(1, (i + 1) / 4); r = float(_ln_cv(AR, t)); X = np.stack([np.full(20, s * (ax + wr * t)), -r * np.cos(a), ay + r * np.sin(a)], 1); X[:, 0] = X[:, 0] if i > 2 else X[:, 0]; rows.append(N.add(X))
        rng[sd_ + 'arm'] = np.concatenate(rows[1:])
        # 手: 手のひら → 4本の指 + 親指
        x0 = ax + wr; M = lambda q: np.roll(q, 1)   # 腕の輪の番号を、上9 後ろ 下9 前 の順にそろえる
        yy = np.linspace(-1, 1, 9); rw = float(_ln_cv(AR, 1.)); hw, ht_ = max(hl * .205, rw * .95), max(hl * .070, rw * .50); fk = min(1.7, max(hw / (hl * .205), ht_ / (hl * .07) * .8)); pw = []
        def palm(u):   # u=0 手首 〜1 指の付け根。手首の丸から、平たい形へ
            r = float(_ln_cv(AR, 1.)); w = np.interp(u, [0, .35, .7, 1], [r, hw * .90, hw * 1.02, hw * .98]); h = np.interp(u, [0, .4, 1], [r, ht_ * 1.25, ht_ * .92]); f = _sm(u, 0, .5); an = np.deg2rad(18 + 18 * np.arange(20)); cy_, cz_ = -np.cos(an), np.sin(an); sq = np.concatenate([yy, [1.06], yy[::-1], [-1.06]]); zz = np.concatenate([1 - np.abs(yy) ** 3 * .42, [0], -(1 - np.abs(yy[::-1]) ** 3 * .42), [0]]); arc = np.interp(np.abs(sq), [0, 1.1], [0, -.055]) * hl * u ** 2; return np.stack([s * (x0 + hl * .52 * u + arc), w * (cy_ * (1 - f) + sq * f) - .008 * hl * u, ay + h * (cz_ * (1 - f) + zz * f)], 1)
        hr = [M(rows[-1])] + [N.add(palm(u)) for u in (.14, .32, .52, .74, 1.)]; Hn = np.array(hr); lft = s > 0
        fx = lambda G: G[:, ::-1] if lft else G
        N.grid(fx(np.concatenate([np.array(rows), np.array(rows)[:, :1]], 1)), (.01, .57, .225, .86) if lft else (.245, .57, .46, .86))
        Hh = Hn.copy(); hc_ = Hh[2, 19]; okh = np.ones((5, 20), bool); okh[1:3, 18:20] = False; N.grid(fx(np.concatenate([Hn, Hn[:, :1]], 1)), ((.49, .80, .60, .99) if lft else (.75, .80, .86, .99)), ok=okh[:, ::-1] if lft else okh)
        dead = [int(hc_)]; E_ = Hn[-1]; tp, bm, bk, fm = E_[:9], E_[10:19][::-1], E_[9], E_[19]; mid = [fm] + [int(N.add([(np.concatenate(N.P)[tp[2 * q]] + np.concatenate(N.P)[bm[2 * q]]) / 2 + (s * hl * .015, 0, 0)])[0]) for q in (1, 2, 3)] + [bk]; PP = np.concatenate(N.P); fg = {}
        spec = dict(Index=(0, .43, .050, -4), Middle=(1, .48, .052, -1), Ring=(2, .445, .049, 2), Little=(3, .355, .043, 6), Thumb=(None, .36, .058, 0)); JT = {}
        def finger(nm, base, o, d, up, ln, rr, rect):   # base=付け根の8点。関節2つ
            Pn = np.concatenate(N.P); d = _nz(np.array(d, float)); up = _nz(up - d * (up @ d)); sdv = np.cross(d, up); q = Pn[base] - o; an = np.unwrap(np.arctan2(q @ up, q @ sdv)); sgn = 1 if an[-1] > an[0] else -1; uni = an.mean() + sgn * (np.arange(8) - 3.5) * np.pi / 4; rs = [base]
            for i, (u, rk) in enumerate(((.14, 1.02), (.36, .98), (.44, 1.0), (.52, .95), (.69, .90), (.76, .90), (.90, .80), (.975, .50))): a = an + (uni - an) * min(1, (i + 1) / 2); c = o + d * ln * u - up * ln * .05 * u * u; rs.append(N.add(c + (np.cos(a)[:, None] * sdv + np.sin(a)[:, None] * up * .94) * rr * rk))
            tip = int(N.add([o + d * ln - up * ln * .05])[0]); G_ = np.array(rs); G_ = np.concatenate([G_, G_[:, :1]], 1); nrm_ = np.cross(Pn[base[1]] - Pn[base[0]], d) @ (Pn[base[0]] - o); fl_ = nrm_ < 0; N.grid(G_[:, ::-1] if fl_ else G_, rect); l = rs[-1]; e = np.roll(l, -1); t_ = np.stack([l, e, np.full(8, tip)], 1); t_ = t_[:, [1, 0, 2]] if fl_ else t_; N.tri(t_, np.tile([[rect[2], rect[3]]], (8, 3, 1)), 0); JT[nm] = (o + d * ln * .04, o + d * ln * .44, o + d * ln * .73, d); fg[nm] = np.concatenate(rs[1:] + [[tip]])
        rx = .605 if lft else .865
        for i_, nm in enumerate(('Index', 'Middle', 'Ring', 'Little')):
            q, ln, rr, sp = spec[nm]; a, c = 2 * q, 2 * q + 2; base = np.array([tp[a], tp[a + 1], tp[c], mid[q + 1], bm[c], bm[a + 1], bm[a], mid[q]]); o = PP[base].mean(0); finger(nm, base, o, (s * math.cos(math.radians(sp)), math.sin(math.radians(sp)), -.03), np.array([0, 0, 1.]), ln * hl, rr * hl * fk, (rx + i_ * .026, .80, rx + .022 + i_ * .026, .99))
        base = np.array([Hn[1, 0], Hn[2, 0], Hn[3, 0], Hn[3, 19], Hn[3, 18], Hn[2, 18], Hn[1, 18], Hn[1, 19]]); o = PP[base].mean(0) + (0, .012 * hl, 0); finger('Thumb', base, o, (s * .70, -.66, -.22), np.array([0, -.55, .8]), spec['Thumb'][1] * hl * 1.05, spec['Thumb'][2] * hl * fk, (rx + .104, .80, rx + .126, .99))
        rng[sd_ + 'hand'] = np.concatenate([Hn[1:].ravel(), mid[1:4]]); rng[sd_ + 'fg'] = fg; b.JT_[sd_] = JT
        # 脚と足: 24点の輪
        Pn = np.concatenate(N.P)
        if s > 0: cf, cb = Pn[I[0, 0]], Pn[I[0, 20]]; inn = N.add([cf + (cb - cf) * u + (0, 0, .012 * H * math.sin(math.pi * u)) for u in (.25, .5, .75)]); rng['crotch'] = inn
        js = [j_ if s > 0 else (-j_) % 40 for j_ in range(21)]; lp = np.concatenate([I[0, js], rng['crotch'][::-1]]); Q0 = np.concatenate(N.P)[lp]; cx = hx; a1 = np.deg2rad(-150 + 15 * np.arange(24)); a0 = np.unwrap(np.arctan2(Q0[:, 1], s * Q0[:, 0] - cx)); a0 = a0 - 2 * np.pi * np.round((a0 - a1).mean() / (2 * np.pi)); t0 = (hz - zc) / (hz - az); tk = (hz - kz) / (hz - az); ts = np.concatenate([t0 + (tk - .06 - t0) * np.array([.05, .13, .24, .38, .54, .70, .86]), [tk - .055, tk, tk + .055], np.linspace(tk + .11, 1., 7)]); rows = [lp]
        for i, t in enumerate(ts): a = a0 + (a1 - a0) * min(1, (i + 1) / 5); X = np.stack([lgx(t) + float(_ln_cv(LG, t, 1)) * np.cos(a), float(cyl(t)) + float(_ln_cv(LG, t, 2)) * np.sin(a), np.full(24, hz - (hz - az) * t)], 1); X[:, 0] = np.maximum(X[:, 0], .0012 * H); rows.append(N.add(X * (s, 1, 1)))
        A0 = np.concatenate(N.P)[rows[-1]] * (s, 1, 1); a = a1; sy = .5 - .5 * np.sin(a); sy = np.interp(sy, [0, .5, 1], [0, .36, 1]); ou = np.stack([lgx(1.) + .010 * fl * np.sin(sy * 3.1) + .012 * fl * sy + np.sign(np.cos(a)) * np.where(np.abs(np.cos(a)) < 1e-6, 0, 1) * _ln_cv(HW, sy) * np.minimum(1, np.abs(np.cos(a)) * 2.2), hb - fl * sy, 0 * a], 1); nf = len(rows)
        for u in (.13, .29, .46, .63, .79, .91, .985, 1.):   # 足首から足うらへ。甲の高さは横から見た線で決まる
            f = min(1., u / .92) ** .85 * (1 if u < 1 else .955); X = A0 * (1 - f) + ou * f; k = _sm(u, 0, .3); X[:, 2] = A0[:, 2] * (1 - u) ** 1 * (1 - k) + np.minimum(_ln_cv(HT, fs(X[:, 1])), A0[:, 2]) * max(0, 1 - u ** 3.2) ** .5 * k; rows.append(N.add(X * (s, 1, 1)))
        G_ = np.array(rows); G_ = np.concatenate([G_, G_[:, :1]], 1); N.grid(G_[:, ::-1] if s > 0 else G_, (.49, .01, .73, .77) if s > 0 else (.75, .01, .99, .77)); l = rows[-1]; c_ = l[np.r_[4, 5:16, 16]]; f_ = [6 + q for q in range(0)]
        i4 = 16; T_ = []; aa, bb = [(i4 - q) % 24 for q in range(0, 13)], [(i4 + q) % 24 for q in range(0, 13)]
        for q in range(12): T_ += [[l[aa[q]], l[aa[q + 1]], l[bb[q + 1]]], [l[aa[q]], l[bb[q + 1]], l[bb[q]]]]
        T_ = np.array([t_ for t_ in T_ if len(set(t_)) == 3]); Pn = np.concatenate(N.P); dn = np.cross(Pn[T_[:, 1]] - Pn[T_[:, 0]], Pn[T_[:, 2]] - Pn[T_[:, 0]])[:, 2]; T_ = np.where(dn[:, None] > 0, T_[:, [0, 2, 1]], T_); r_ = (.49, .775, .73, .795) if s > 0 else (.75, .775, .99, .795); U_ = np.stack([r_[0] + (r_[2] - r_[0]) * (hb - Pn[T_][..., 1]) / fl * .98, r_[1] + (r_[3] - r_[1]) * np.clip((np.abs(Pn[T_][..., 0]) - lgx(1.)) / fl * 2.4 + .5, 0, 1)], -1); N.tri(T_, U_, 0); rng[sd_ + 'leg'] = np.concatenate(rows[1:nf]); rng[sd_ + 'foot'] = np.concatenate(rows[nf:])
    # 表面へ置いてから、点の間かくをならす
    V = np.concatenate(N.P); F = np.concatenate(N.F); mv = np.zeros(len(V)); mv[It[I >= 0]] = 1
    for k in ('leftarm', 'rightarm', 'leftleg', 'rightleg', 'crotch'): mv[rng[k]] = 1
    fx_ = np.ones(len(V)); tpz = V[I[-1], 2].copy(); E = _nbr(F, len(V)); mv_ = mv > 0; V[mv_] = proj(V[mv_], 6)
    for i in range(14): Z = _lap(V, E, .5, mv * fx_); Z[np.abs(V[:, 0]) < 1e-9, 0] = 0; Z[I[-1], 2] = tpz; Z[mv_] = proj(Z[mv_], 2); V = np.where(mv_[:, None], Z, V)
    ft = np.concatenate([rng['leftfoot'], rng['rightfoot']]); V[ft, 2] = np.maximum(V[ft, 2], 0); hd = np.concatenate([rng[q + 'hand'] for q in ('left', 'right')]); wh = np.zeros(len(V)); wh[hd] = 1; wh[ft] = .7
    for _ in range(2): V = _lap(V, E, .35, wh)
    N.P = [V]; b.sd_ = sd
    # 骨の場所と、点がどの骨で動くか
    J = {}; tz = lambda f: hz + (nz - hz) * f
    J.update(hips=(0, 0, hz + .012 * H), spine=(0, 0, tz(.21)), chest=(0, 0, tz(.46)), upperChest=(0, 0, tz(.74)), neck=(0, .004 * H, nz), head=(0, -.0, cz + .12 * hh))
    W = np.zeros((len(V), len(_BN))); X_ = {n: i for i, n in enumerate(_BN)}; z = V[:, 2]; c = [J[n][2] for n in ('spine', 'chest', 'upperChest')]; st = [_sm(z, q - .035 * H, q + .035 * H) for q in c] + [_sm(z, nz - .004 * H, nz + .5 * (cz - nz) + .012 * H), _sm(z, min(cz, nz + .8 * (cz - nz)) - .002 * H, cz + .10 * hh)]; ch = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head']; pr = np.ones(len(V))
    for i, n in enumerate(ch): W[:, X_[n]] = pr * (1 - st[i]) if i < 5 else pr; pr = pr * (st[i] if i < 5 else 1)
    def give(I_, w, n):   # w の割合だけ、骨 n に渡す
        W[I_] *= (1 - w)[:, None]; W[I_, X_[n]] += w
    al = np.arange(len(V)); lgv = np.zeros(len(V), bool)
    for q in ('left', 'right'): lgv[rng[q + 'leg']] = lgv[rng[q + 'foot']] = True
    for sd_, s in (('left', 1), ('right', -1)):
        x = V[:, 0] * s; J[sd_ + 'Shoulder'] = (s * ax * .30, .004 * H, ay + r0 * .35); J[sd_ + 'UpperArm'] = (s * ax, 0, ay); J[sd_ + 'LowerArm'] = (s * (ax + el), 0, ay); J[sd_ + 'Hand'] = (s * (ax + wr), 0, ay); J[sd_ + 'UpperLeg'] = (s * hx, 0, hz); J[sd_ + 'LowerLeg'] = (s * lgx(tk), float(cyl(tk)), kz); J[sd_ + 'Foot'] = (s * lgx(1.), float(cyl(1.)), az); J[sd_ + 'Toes'] = (s * lgx(1.), hb - .74 * fl, .05 * fl)
        up = _sm(z, ay - 3.6 * r0, ay - .4 * r0) * (1 - _sm(z, nz + .2 * nr, nz + .9 * nr) * (x < nr * 1.6)); give(al, _sm(x, .28 * ax, .85 * ax) * up * .9, sd_ + 'Shoulder'); give(al, _sm(x, ax - .9 * r0, ax + 1.0 * r0) * _sm(z, ay - 2.6 * r0, ay - 1.2 * r0), sd_ + 'UpperArm'); er = float(_ln_cv(AR, te)) * 1.25; I_ = rng[sd_ + 'arm']; give(I_, _sm(x[I_], ax + el - er, ax + el + er), sd_ + 'LowerArm'); er = float(_ln_cv(AR, 1.)) * 1.3; give(I_, _sm(x[I_], ax + wr - er, ax + wr + er * .6), sd_ + 'Hand'); I_ = rng[sd_ + 'hand']; W[I_] = 0; W[I_, X_[sd_ + 'Hand']] = 1
        for f, vs in rng[sd_ + 'fg'].items():
            p1, p2, p3, d = b.JT_[sd_][f]; J[sd_ + f + 'Proximal'], J[sd_ + f + 'Intermediate'], J[sd_ + f + 'Distal'] = p1, p2, p3; W[vs] = 0; W[vs, X_[sd_ + 'Hand']] = 1; t = (V[vs] - p1) @ d; l = np.linalg.norm(p2 - p1); give(vs, _sm(t, -.10 * l, .35 * l), sd_ + f + 'Proximal'); give(vs, _sm(t, .82 * l, 1.18 * l), sd_ + f + 'Intermediate'); t2 = (V[vs] - p3) @ d; give(vs, _sm(t2, -.14 * l, .14 * l), sd_ + f + 'Distal')
        body_ = np.ones(len(V), bool); [body_.__setitem__(rng[q + k], False) for q in ('left', 'right') for k in ('arm', 'hand')]; [body_.__setitem__(v_, False) for q in ('left', 'right') for v_ in rng[q + 'fg'].values()]; I_ = np.flatnonzero(body_ & (z < hz + .08 * H)); xb = np.where(lgv[I_], np.sign(x[I_]) * .5 + .5, _sm(x[I_], -.012 * H, .012 * H)); give(I_, _sm(-z[I_], -(hz + .030 * H + .02 * H * _sm(x[I_], hx * .6, hx * 1.6)), -(zc - .012 * H)) * xb, sd_ + 'UpperLeg')
        I_ = np.concatenate([rng[sd_ + 'leg'], rng[sd_ + 'foot']]); er = float(_ln_cv(LG, tk, 2)) * 1.1; give(I_, _sm(-z[I_], -(kz + er), -(kz - er)), sd_ + 'LowerLeg'); give(I_, _sm(-z[I_], -(az * 1.18), -az * .72), sd_ + 'Foot'); I_ = rng[sd_ + 'foot']; give(I_, _sm(-V[I_, 1], -(hb - .66 * fl), -(hb - .82 * fl)), sd_ + 'Toes')
    F = np.concatenate(N.F); E = _nbr(F, len(V)); hv = np.zeros(len(V)); hv[np.unique(E)] = 1
    for _ in range(3): W = _lap(W, E, .4, hv)
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9); b.Jd = J; b.W0 = W; return I[-1]


def _mesh2(P, ed):
    """平らな図の点を三角でつなぐ。ed の辺は必ず残す"""
    n = len(P); q = P + _RNG(5).uniform(-1, 1, P.shape) * 2e-6; c = q.mean(0); R = np.abs(q - c).max() * 40; q = np.concatenate([q, c + np.array([[-R, -R], [R, -R], [0, R]])]); m = 2 * n + 64; T = np.zeros((m * 4, 3), int); C = np.zeros((m * 4, 3)); C[:, 2] = -1; k = 0; X, Y = q[:, 0].tolist(), q[:, 1].tolist()
    def circ(a, b, c_): ax, ay, bx, by = X[b] - X[a], Y[b] - Y[a], X[c_] - X[a], Y[c_] - Y[a]; d = 2 * (ax * by - ay * bx); d = d if abs(d) > 1e-18 else 1e-18; l, m_ = ax * ax + ay * ay, bx * bx + by * by; ux, uy = (by * l - ay * m_) / d, (ax * m_ - bx * l) / d; return X[a] + ux, Y[a] + uy, ux * ux + uy * uy
    T[0] = (n, n + 1, n + 2); C[0] = circ(n, n + 1, n + 2); k = 1; free = []
    for i in range(n):
        bad = np.flatnonzero((C[:k, 0] - X[i]) ** 2 + (C[:k, 1] - Y[i]) ** 2 < C[:k, 2]).tolist(); E = {}
        for t in bad:
            a, b, c_ = T[t].tolist()
            for e in ((a, b), (b, c_), (c_, a)):
                if (e[1], e[0]) in E: del E[(e[1], e[0])]
                else: E[e] = 1
        C[bad, 2] = -1; free += bad
        for a, b in E:
            if free: j = free.pop()
            else: j = k; k += 1
            T[j] = (a, b, i); C[j] = circ(a, b, i)
    T = [tuple(t) for t in T[:k][C[:k, 2] >= 0].tolist()]; M = {}
    for t in T:
        for j in range(3): M[(t[j], t[(j + 1) % 3])] = t[(j + 2) % 3]
    o = lambda a, b, c_: (X[b] - X[a]) * (Y[c_] - Y[a]) - (Y[b] - Y[a]) * (X[c_] - X[a])
    for a, b in ed:   # 残す辺がない所は、横切る辺をひっくり返す
        g = 0
        while (a, b) not in M and (b, a) not in M and g < 400:
            g += 1; did = False
            for (u, v), w in list(M.items()):
                if u > v or (v, u) not in M or a in (u, v) or b in (u, v): continue
                if o(a, b, u) * o(a, b, v) < 0 and o(u, v, a) * o(u, v, b) < 0:
                    x, y = w, M[(v, u)]
                    if o(x, y, u) * o(x, y, v) >= 0 or (o(x, y, a) * o(x, y, b) < 0 and o(a, b, x) * o(a, b, y) < 0 and g % 3 != 2): continue
                    for e in ((u, v), (v, w), (w, u), (v, u), (u, y), (y, v)): M.pop(e, None)
                    M[(x, u)] = y; M[(u, y)] = x; M[(y, x)] = u; M[(x, y)] = v; M[(y, v)] = x; M[(v, x)] = y; did = True; break
            if not did and g % 3 == 2: break
    F = {tuple(np.roll(t, -t.index(min(t))).tolist()) for t in ((a, b, c_) for (a, b), c_ in M.items())}; F = np.array([t for t in F if max(t) < n]); return F[np.lexsort(F.T)]


def _flip3(T, X, keep, n=6):
    """立体の上で見て、細長い三角になっている辺を入れかえる"""
    T = [list(t) for t in T.tolist()]; X = X.tolist(); keep = {tuple(sorted(e)) for e in keep}
    def cot(a, b, c): p = [X[a][i] - X[c][i] for i in range(3)]; q = [X[b][i] - X[c][i] for i in range(3)]; d = p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; return d / math.sqrt((p[0] ** 2 + p[1] ** 2 + p[2] ** 2) * (q[0] ** 2 + q[1] ** 2 + q[2] ** 2) + 1e-18)
    for _ in range(n):
        M = {}; k = 0; done = set()
        for i, t in enumerate(T):
            for j in range(3): M[(t[j], t[(j + 1) % 3])] = (i, t[(j + 2) % 3])
        for (a, b), (i, c) in list(M.items()):
            if a > b or (b, a) not in M or (a, b) in keep: continue
            j, d = M[(b, a)]
            if i in done or j in done or c == d or (c, d) in M or (d, c) in M: continue
            c1, c2 = cot(a, b, c), cot(a, b, d)
            if math.acos(max(-1, min(1, c1))) + math.acos(max(-1, min(1, c2))) > math.pi + .02: T[i], T[j] = [c, a, d], [d, b, c]; done |= {i, j}; k += 1
        if not k: break
    return np.array(T)


def _mk_head(b, N, nk):
    """頭。輪郭と横顔の線から面の式を作り、目と口の穴を、書かれた線の通りにあける"""
    L, H = b.L, b.H; Q = b.Q; real = b.real; cz = L['chin'] * H; hh = H - cz; FR, SD, BK, EY = Q['front'], Q['side'], Q['back'], Q['eye']; nh, na, nw = Q['nose']; mh, mw = Q['mouth']; y0 = -.004 * H; rng_ = lambda *a: np.arange(*a)
    def dome(A):   # てっぺんは、線を通ったまま丸く閉じる
        A = A[A[:, 0] < .97]; hc = float(np.clip(A[A[:, 1].argmax(), 0], .5, .68)); up = A[A[:, 0] > hc + .04]; ro = lambda h: np.sqrt(np.maximum(1 - (np.maximum(h - hc, 0) / (1 - hc)) ** 2, 0)); wc = float(_ln_cv(A, hc)); R_ = np.concatenate([[[hc, wc]], np.stack([up[:, 0], np.clip(up[:, 1] / ro(up[:, 0]), wc * .9, wc * 1.15)], 1)]) if len(up) else np.array([[hc, wc]]); R_ = np.concatenate([R_, [[1.001, R_[-1, 1]]]]); return lambda h: np.where(h <= hc, _ln_cv(A, h), _ln_cv(R_, np.maximum(h, hc)) * ro(h))
    W, S0, B = dome(FR), dome(SD), dome(BK); hj, hn = .235, .17; p = 2 / (2.25 if not real else 2.1); ec = (EY[:, 1].max() + EY[:, 1].min()) / 2; ex = (EY[:, 0].max() + EY[:, 0].min()) / 2; ew, eh = np.ptp(EY[:, 0]), np.ptp(EY[:, 1]); s0, w0 = float(S0(0.)), float(W(0.)); g_ = lambda x, r: np.exp(-(x / r) ** 2)
    hs_ = np.linspace(-.25, 1.25, 301); sl_ = np.convolve(S0(np.clip(hs_, 0, 1)), (lambda k: k / k.sum())(np.hanning(47)), 'same'); Sl = lambda h: np.where(h > .72, S0(h), S0(h) + (np.interp(h, hs_, sl_) - S0(h)) * _sm(h, .0, .06) * (1 - _sm(h, .55, .72)))   # 横顔の線の細かいでこぼこ(くちびるなど)は、まん中だけに出す
    yj = lambda h: -(max(s0 - 1.15 * w0, .10) - .02) * (1 - np.clip(h / hj, 0, 1) ** .8) - .02 * (1 - _sm(h, hj, .6))
    def bump(x, h):   # 鼻、くちびるなど。前へ出す量
        x = np.abs(x); e = nw / 2; up = np.clip((ec + .02 - h) / max(ec + .02 - nh, 1e-3), 0, 1); u = np.where(h >= nh, up ** 1.15, g_(h - nh, max(.018, na * .42 if real else na * .55)))
        if not real: o = na * u * g_(x, e * (.62 + .5 * up)); return o - .010 * g_(np.hypot(x / .7, h - mh), .03) * 0 + .006 * g_(x, mw * .33) * g_(h - (mh - .035), .016) - .012 * g_(x, .10) * g_(h - ec, .07) * 0
        o = na * u * (g_(x, e * (.36 + .22 * up)) + .0) + na * .50 * g_(x - e * .62, e * .36) * g_(h - nh + .004, .030) - na * .42 * g_(x - e * .36, e * .20) * g_(h - (nh - .034), .012); lw = np.clip(1 - (x / (mw / 2 * 1.02)) ** 2, 0, 1); o += lw ** .7 * (.013 * g_(h - (mh + .016 - .004 * g_(x, .012)), .013) + .017 * g_(h - (mh - .019), .015)) - .012 * lw ** .5 * g_(h - mh, .007) - .006 * g_(x, .012) * g_(h - (mh + .055), .02); o -= .030 * g_((x - ex) / 1.25, .055) * g_(h - ec - .012, .045); o += .014 * g_(x - ex * 1.05, .085) * g_(h - (ec + .085), .025) + .014 * g_(x - ex * 1.35, .07) * g_(h - (ec - .13), .06) + .010 * g_(x, .06) * g_(h - .055, .035); return o
    def surf(t, h):   # t: 0前 1横 2後ろ
        t, h = np.asarray(t, float), np.asarray(h, float); a = np.abs(t); s = np.sign(t); w = W(h); j = yj(h); f = np.clip(a, 0, 1) * np.pi / 2; k = np.clip(a - 1, 0, 1) * np.pi / 2; x = np.where(a <= 1, w * np.sin(f) ** p, w * np.maximum(np.cos(k), 0) ** p); fy = j - (np.maximum(Sl(h), -j + .01) + j) * np.maximum(np.cos(f), 0) ** p - (S0(h) - Sl(h)) * np.exp(-(x / .12) ** 2) * _sm(np.cos(f), .12, .5); by = j + (np.maximum(B(h), .02) - j) * np.sin(k) ** p; y = np.where(a <= 1, fy - bump(x, h) * _sm(np.cos(f), .12, .5), by); return np.stack([s * x, y, h + .020 * np.minimum(x / w0, 1.2) ** 2 * np.exp(-h / .035)], -1)
    def tof(x, h): return np.sign(x) * np.arcsin(np.clip(np.abs(x) / np.maximum(W(h), 1e-4), 0, 1) ** (1 / p)) / (np.pi / 2)
    front = lambda x, h: surf(tof(x, h), h)
    if (EY[:, 0].max() > .965 * W(EY[EY[:, 0].argmax(), 1])): raise ValueError('eye の目じりが、顔の輪郭からはみ出している。横を %.3f より小さくする' % float(.96 * W(EY[EY[:, 0].argmax(), 1])))
    # 平らに広げた図 (a,v)
    hg = np.linspace(0, 1, 400); sl = np.where(hg > .45, np.sqrt(1 + (np.gradient(W(hg), hg) * .5 + np.gradient(B(hg), hg) * .5) ** 2), 1); sl = np.minimum(sl, 8); vg = np.concatenate([[0], np.cumsum((sl[1:] + sl[:-1]) / 2 * np.diff(hg))]); vof = lambda h: np.interp(h, hg, vg); ql = np.array([np.linalg.norm(np.diff(surf(np.linspace(0, 1, 24), np.full(24, h)), axis=0), axis=1).sum() for h in hg[::4]]); ql[0] = ql[1]; qlen = lambda h: np.maximum(np.interp(h, hg[::4], ql), 1e-3) * np.where(h > .999, 1e-3, 1); D = lambda t, h: np.stack([np.asarray(t) * qlen(np.asarray(h)), vof(h)], -1)
    # あごの線: まん中からあご先、耳の下、首の後ろへ
    path = np.concatenate([np.stack([np.linspace(0, 1, 40), np.zeros(40)], 1), np.stack([np.ones(40), np.linspace(0, hj, 41)[1:]], 1), np.stack([np.linspace(1, 2, 41)[1:], np.linspace(hj, hn, 41)[1:]], 1)]); P3 = surf(path[:, 0], path[:, 1]); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P3, axis=0), axis=1))]); c1 = d[39]; na_ = max(3, int(round(40 * c1 / d[-1]))); q = np.concatenate([np.linspace(0, c1, na_ + 1), np.linspace(c1, d[-1], 40 - na_ + 1)[1:]]); jaw = np.stack([np.interp(q, d, path[:, 0]), np.interp(q, d, path[:, 1])], 1)
    # 目のふち
    j_ = EY[:, 0].argmax(); E1, E2 = _spl(EY[:j_ + 1], 80), _spl(np.concatenate([EY[j_:], EY[:1]]), 80)
    if E1[:, 1].mean() < E2[:, 1].mean(): raise ValueError('eye の順がちがう。目頭 → 上まぶた → 目じり → 下まぶた の順に書く')
    ev = lambda C, n: np.stack([np.interp(np.linspace(0, 1, n), (lambda s: s / s[-1])(np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])), C[:, k]) for k in (0, 1)], 1); ne = 18; rim = np.concatenate([ev(E1, ne + 1), ev(E2, ne + 1)[1:-1]]); nr_ = len(rim); cen = np.array([ex, ec]); lob = lambda C: (lambda o: (C[o, 0], C[o, 1]))(np.argsort(C[:, 0])); upx, lox = lob(E1), lob(E2)
    nn = np.roll(rim, -1, 0) - np.roll(rim, 1, 0); nn = np.stack([-nn[:, 1], nn[:, 0]], 1); nn /= np.linalg.norm(nn, axis=1)[:, None]; nn *= np.sign(((rim - cen) * nn).sum(1))[:, None]; nn = nn + (rim - cen) / np.array([ew, eh]) * .5; nn /= np.linalg.norm(nn, axis=1)[:, None]
    rings = [rim + nn * o for o in (.013, .029, .050, .076)]
    # 口のふち(とじた口の細いすき間)
    mm = 7; u = np.linspace(0, 1, mm + 1); mx = mw / 2 * np.sin(u * np.pi / 2); gp = .0016 * np.cos(u * np.pi / 2); cv = lambda x: .010 * (np.abs(x) / (mw / 2)) ** 2 * mw / .17 * (.6 if real else 1.) - .003; ml = np.stack([mx, mh + cv(mx) - gp], 1); mu = np.stack([mx, mh + cv(mx) + gp], 1)[:-1]   # 下くちびる: まん中→口角、上: 口角の手前→まん中
    lipr = [np.concatenate([np.stack([mx * (1 + o * 3), mh + cv(mx) - o * (.35 + .65 * np.cos(u * 1.35))], 1), np.stack([mx * (1 + o * 3), mh + cv(mx) + o * (.35 + .65 * np.cos(u * 1.35))], 1)[:-1]]) for o in (.011, .026, .046)]
    # 半分だけ面を張って、左右に写す
    pts, tag = [], []; put = lambda A, t: (pts.append(np.asarray(A, float)), tag.extend([t] * len(A)))
    vt = [h for h in np.interp(np.arange(.0, vg[-1], .042), vg, hg) if h > hn + .02] ; seam = [(2., h) for h in np.interp(np.arange(vof(hn) + .06, vg[-1] - .03, .062), vg, hg)]; ctop = [(0., h) for h in np.interp(np.arange(mh + .012, vg[-1] - .03, .02), vg, hg)]; ctop = [q for q in ctop if q[1] > mh + gp[0] + .008 and (q[1] < ec + .02 or int(round(q[1] / .02)) % 2 == 0)]; clow = [(0., h) for h in np.linspace(0, mh + cv(0.) - gp[0], max(3, int(mh / .022)) + 1)[1:-1]]
    fe = lambda A: np.stack([tof(A[:, 0], A[:, 1]), A[:, 1]], 1); Bd = [jaw, np.array(seam), np.array([(0., 1.)]), np.array(ctop[::-1]), fe(mu), fe(ml[::-1]), np.array(clow[::-1])]   # 外まわり(左回り)
    [put(A, i) for i, A in enumerate(Bd)]; nB = sum(map(len, Bd)); put(fe(rim), 10); feat = [fe(rim)]
    B2 = D(*np.concatenate(Bd).T); R2 = D(*fe(rim).T)
    def inside(P, C):
        r = np.zeros(len(P), bool); x, y = P[:, 0], P[:, 1]
        for (x1, y1), (x2, y2) in zip(C, np.roll(C, -1, 0)): k = (y1 > y) != (y2 > y); r ^= k & (x < (x2 - x1) * (y - y1) / np.where(y2 == y1, 1e-12, y2 - y1) + x1)
        return r
    far = lambda A, C, r: (np.linalg.norm(A[:, None] - C[None], axis=2).min(1) > r)
    used = np.concatenate([B2, R2])
    for r_, sp in list(zip(rings, (.0075, .012, .018, .026))) + list(zip(lipr, (.006, .012, .018))):
        a = r_[(r_[:, 0] > .006) & (r_[:, 0] < .97 * W(r_[:, 1])) & (r_[:, 1] > .015)]; t = fe(a); d2 = D(*t.T); k = inside(d2, B2) & ~inside(d2, R2) & far(d2, used, sp); keep = []
        for i in np.flatnonzero(k):
            if not keep or np.linalg.norm(d2[keep] - d2[i], axis=1).min() > sp: keep.append(i)
        if keep: put(t[keep], 20); used = np.concatenate([used, d2[keep]])
    def hexg(sp, tl, th_, hl_, hu):
        o = []; vs = np.arange(vof(hl_), vof(hu), sp * .87)
        for i, v in enumerate(vs):
            h = float(np.interp(v, vg, hg)); q_ = qlen(h); a = np.arange(tl * q_ + (sp / 2 if i % 2 else 0), th_ * q_, sp); o += [(x / q_, h) for x in a]
        return np.array(o) if o else np.zeros((0, 2))
    for sp, a in ((.017, hexg(.017, 0, .16 if not real else .3, max(.02, nh - .06), nh + .05)), (.021 if not real else .018, hexg(.021 if not real else .018, 0, .55, .01, ec + eh / 2 + (.02 if not real else .1))), (.034, hexg(.034, 0, 1.08, 0., 1.)), (.055, hexg(.055, 1., 2., .1, 1.))):
        if len(a): d2 = D(*a.T); k = inside(d2, B2) & ~inside(d2, R2) & far(d2, used, sp * .74); put(a[k], 30); used = np.concatenate([used, d2[k]])
    A = np.concatenate(pts); tag = np.array(tag); A2 = D(*A.T); ed = [(i, (i + 1) % nB) for i in range(nB)] + [(nB + i, nB + (i + 1) % nr_) for i in range(nr_)]; T = _mesh2(A2, ed); c = A2[T].mean(1); T = T[inside(c, B2) & ~inside(c, R2)]; e1, e2 = A2[T[:, 1]] - A2[T[:, 0]], A2[T[:, 2]] - A2[T[:, 0]]; ar = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]; T = np.where(ar[:, None] < 0, T[:, [0, 2, 1]], T)[np.abs(ar) > 1e-9]
    T = _flip3(T, surf(A[:, 0], A[:, 1]), ed); n = len(A); mid = (A[:, 0] < 1e-9) | (A[:, 0] > 2 - 1e-9) | (tag == 2); mir = np.arange(n); mir[~mid] = n + np.arange((~mid).sum()); th = np.concatenate([A, A[~mid] * (-1, 1)]); TT = np.concatenate([T, mir[T][:, ::-1]]); sgn = np.concatenate([np.ones(len(T)), -np.ones(len(T))])
    X = surf(th[:, 0], th[:, 1]); X[np.r_[mid, np.zeros((~mid).sum(), bool)], 0] = 0
    ee = {}
    if real:   # まぶたを、目玉の丸みに沿わせる
        er = ew * .435; pr_ = front(rim[:, 0], rim[:, 1]); dd = np.hypot(rim[:, 0] - ex, rim[:, 1] - ec); cy_ = float(np.median(pr_[:, 1] + np.sqrt(np.maximum((er * 1.03) ** 2 - np.minimum(dd, er * .96) ** 2, 0)))); ec3 = np.array([ex, cy_, ec]); sph = lambda x, h: cy_ - np.sqrt(np.maximum((er * 1.035) ** 2 - np.minimum(np.hypot(x - ex, h - ec), er * .97) ** 2, 0)); b.eyr = (ec3, er)
        def lidy(P): o = P.copy(); ax_ = np.abs(P[:, 0]); d_ = np.linalg.norm(np.stack([ax_, P[:, 2]], 1)[:, None] - rim[None], axis=2).min(1); k = np.exp(-(d_ / .020) ** 2) * (P[:, 1] < -.1); o[:, 1] = P[:, 1] * (1 - k) + sph(ax_, P[:, 2]) * k; return o
        X = lidy(X)
    Xw = lambda P: np.stack([P[:, 0] * hh, P[:, 1] * hh + y0, P[:, 2] * hh + cz], 1); ih = N.add(Xw(X)); lam = float(qlen(.4)); uv = np.stack([np.sign(th[:, 0]) * np.where(np.abs(th[:, 0]) <= 1, np.abs(th[:, 0]) * qlen(th[:, 1]), qlen(th[:, 1]) * (1 + .33 * (np.abs(th[:, 0]) - 1))), vof(th[:, 1])], 1); um = max(np.abs(uv[:, 0]).max(), .3); sc = .98 / max(2 * um, vg[-1]); UV = np.stack([.5 + uv[:, 0] * sc, .01 + uv[:, 1] * sc], 1); UT = UV[TT]; UT[..., 0] = .5 + sgn[:, None] * np.abs(UT[..., 0] - .5); N.tri(ih[TT], UT, 1)
    # あごの下: 首の輪(40)とあごの線(80)をつなぐ
    jl = np.concatenate([np.arange(41), mir[np.arange(39, 0, -1)]]); JP = Xw(X)[jl]; V0 = np.concatenate(N.P); K0 = V0[nk]; K1 = np.stack([K0, (K0 + np.roll(K0, -1, 0)) / 2], 1).reshape(-1, 3); bkf = np.maximum(_sm(np.abs(th[jl, 0]), 1.0, 1.6), .7 * _sm(th[jl, 1], .08, hj))[:, None]; ot = _nz((JP - (0, y0, 0)) * (1, 1, 0)); rs = [None]; sp = np.linalg.norm(JP - K1, axis=1)[:, None]; m0 = np.array([0, 0, 1.]) * sp * .9; m1 = (ot * (1 - bkf) + np.array([0, .25, 1.]) * bkf) * sp * (1.0 - .2 * bkf) + np.array([0, 0, -.25]) * sp * (1 - bkf)
    for t in (.3, .55, .78, .93): rs.append(N.add((2 * t ** 3 - 3 * t * t + 1) * K1 + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * JP + (t ** 3 - t * t) * m1))
    G = np.array(rs[1:] + [ih[jl]]); G = np.concatenate([G, G[:, :1]], 1); rc = (.01, .945, .46, .99); N.grid(G, rc, roll=40); i = np.arange(40); a_, b_, f0, f1, f2 = nk[i], nk[(i + 1) % 40], G[0, 2 * i], G[0, 2 * i + 1], G[0, 2 * i + 2]; ux = lambda q: rc[0] + (rc[2] - rc[0]) * ((q + 40) % 80) / 80; ua, ub = ux(2 * i), ux(2 * i) + (rc[2] - rc[0]) / 40; um_ = (ua + ub) / 2; lo, hi = np.full(40, .925), np.full(40, .945); st = lambda *q: np.stack([np.stack(q_, 1) for q_ in q], 1); N.tri(np.concatenate([np.stack([a_, f1, f0], 1), np.stack([a_, b_, f1], 1), np.stack([b_, f2, f1], 1)]), np.concatenate([st((ua, lo), (um_, hi), (ua, hi)), st((ua, lo), (ub, lo), (um_, hi)), st((ub, lo), (ub, hi), (um_, hi))]), 0); strip = np.concatenate(rs[1:])
    sv = np.concatenate([strip, ih[jl]]); V0 = np.concatenate(N.P); E = _nbr(np.concatenate(N.F), len(V0)); w_ = np.zeros(len(V0)); w_[strip] = 1; w_[ih[jl]] = .55
    for _ in range(4): V0 = _lap(V0, E, .5, w_)
    N.P = [V0]; X[jl] = np.stack([V0[ih[jl], 0], V0[ih[jl], 1] - y0, V0[ih[jl], 2] - cz], 1) / hh
    # 耳
    eh0 = ec if not real else ec - .02; e0, e1 = max(nh - .02, eh0 - .15), eh0 + (.09 if not real else .075); ears = []
    for s in (1, -1):
        nr2, na2 = 13, 22; hc_ = (e0 + e1) / 2; hh_ = (e1 - e0) / 2; ph = np.linspace(0, 2 * np.pi, na2, endpoint=False); bx = surf(np.array([1.0]), np.array([hc_]))[0]; q = []
        for r_, sd_ in [(0, 1), (.17, 1), (.34, 1), (.48, 1), (.60, 1), (.71, 1), (.81, 1), (.90, 1), (.97, 1), (1., 0), (.90, -1), (.55, -1), (0, -1)]:   # 外のふち、内のふち、くぼみ
            y_ = np.cos(ph) * r_; z_ = np.sin(ph) * r_; fz = _sm(z_ + y_ * .6, -.75, -.2); yy = y_ * hh_ * (.58 + .10 * z_) + .035; zz = hc_ + z_ * hh_ + .012 * y_; out = .016 + .42 * np.maximum(yy + .012, 0) + .012 * z_; rel = (.015 * np.exp(-((r_ - .91) / .10) ** 2) * fz - .006 * np.exp(-((r_ - .72) / .10) ** 2) * fz + .007 * np.exp(-((np.hypot(y_ + .05, z_ - .02) - .50) / .13) ** 2) * _sm(y_, -.35, .1) - .017 * np.exp(-((y_ + .20) / .32) ** 2 - ((z_ + .12) / .38) ** 2) + .008 * np.exp(-((y_ + .62) / .15) ** 2 - ((z_ + .2) / .2) ** 2)) if sd_ > 0 else -.014 - .022 * (1 - r_ ** 2) if sd_ < 0 else 0. ; wx = np.array([surf(np.array([1.0]), np.array([z1]))[0][0] for z1 in zz]); q.append(np.stack([s * (wx * 0 + np.interp(hc_, hg, W(hg)) - .010 + out + rel), bx[1] + yy, zz], 1))
        q = np.array(q); ie = N.add(Xw(q.reshape(-1, 3))).reshape(nr2, na2); G_ = np.concatenate([ie, ie[:, :1]], 1); x_ = sc * float(qlen(.1)) * 1.33; r_ = (.5 + s * .02, 0, 0, 0); ux0 = .985 - .16 if s > 0 else .015; N.grid(G_[:, ::-1] if s > 0 else G_, (ux0, .012, ux0 + .145, .012 + max(.05, sc * hn * .72)), 1); ears.append(ie.ravel())
    # 白目・瞳・口の中
    P2 = lambda s, A, dy: Xw(front(A[:, 0], np.clip(A[:, 1], .01, .97)) * (s, 1, 1) + (0, dy, 0)); wh, ir = [], []; rec = .012 if not real else .02; b.rim, b.eyec = {}, {}
    ri = np.flatnonzero(tag == 10); b.rim = {'L': ih[ri], 'R': ih[mir[ri]]}
    if not real:
        for s in (1, -1):
            rs = [cen + (rim - cen) * f for f in (.001, .4, .75, 1.0)] + [rim + nn * .010]; q = [N.add(P2(s, r_, rec)) for r_ in rs]; G_ = np.array(q); G_ = np.concatenate([G_, G_[:, :1]], 1); N.grid(G_[:, ::-1] if s > 0 else G_, (0, 0, 1, 1), 2); wh.append(np.concatenate(q))
            iy = max(1.04 * eh, .60 * ew) / 2; ix = min(iy * .92, ew * .37); a_ = np.linspace(0, 2 * np.pi, 24, endpoint=False); cx = cen + (-.02 * ew, 0); q = [N.add(P2(s, np.stack([cx[0] + ix * f * np.cos(a_), cx[1] + iy * f * np.sin(a_)], 1), rec - .0035)) for f in (.002, .5, 1.)]; G_ = np.array(q); G_ = np.concatenate([G_, G_[:, :1]], 1); N.grid(G_ if s > 0 else G_[:, ::-1], (0, 0, 1, 1), 3); ir.append(np.concatenate(q))
    # まぶたの内がわへ折りこむ、細い面
    lids = []
    for s, q in ((1, ih[ri]), (-1, ih[mir[ri]])): P_ = np.concatenate(N.P)[q]; c_ = P_.mean(0); i2 = N.add(P_ + (0, (rec + .004) * hh * (1 if not real else .6), 0) - (P_ - c_) * (.0 if real else -.02)); G_ = np.array([i2, q]); G_ = np.concatenate([G_, G_[:, :1]], 1); N.grid(G_ if s > 0 else G_[:, ::-1], (.30, .001, .33, .006), 1); lids.append((q, i2))
    im = [np.flatnonzero(tag == 5), np.flatnonzero(tag == 4)]; ha = np.concatenate([im[0][::-1], im[1][::-1]]); mo = np.concatenate([ha, mir[ha[1:-1]][::-1]])   # 下まん中→左口角→上まん中→右口角
    lo_ = im[0]; mu_ = im[1]; seq = list(lo_[::-1]) + list(mu_)   # lo_: 口角→まん中 の順で入っている
    b.mouth = ih[mo]; Pm = np.concatenate(N.P)[b.mouth]; mc = Pm.mean(0); bag = []; nmo = len(mo); a_ = np.linspace(0, 2 * np.pi, nmo, endpoint=False)
    for f, dy in ((1.0, .0015), (1.04, .03), (1.0, .09), (.55, .14)): bag.append(N.add((Pm - mc) * (f, .3, 1) + mc + (0, dy * hh, 0)))
    bc = int(N.add([mc + (0, .145 * hh, 0)])[0]); G_ = np.array(bag); G_ = np.concatenate([G_, G_[:, :1]], 1); mg = 4 if not real else 1; N.grid(G_, (.34, .001, .37, .006), mg); l = bag[-1]; N.tri(np.stack([l, np.roll(l, -1), np.full(nmo, bc)], 1), np.full((nmo, 3, 2), (.35, .004)), mg)
    V = np.concatenate(N.P); nV = len(V)
    # 表情: ふちの線を動かして、まわりの肌を面の上ですべらせる
    M = {}; X0 = surf(th[:, 0], th[:, 1]); X0 = lidy(X0) if real else X0; kx = np.abs(X0[:, 0]); kh = th[:, 1]; fr = (np.abs(th[:, 0]) < 1) & (kh < ec + eh / 2 + .30); u_ = np.clip((kx - upx[0][0]) / ew, 0, 1); up_ = np.interp(kx, *upx); lo_y = np.interp(kx, *lox); od = np.maximum(np.maximum(EY[:, 0].min() - kx, kx - EY[:, 0].max()), 0); side_f = np.exp(-(od / .03) ** 2); tpq = 4 * u_ * (1 - u_)
    def lid(cu, cl, ku=1., kl=1.):   # 上まぶたを cu、下まぶたを cl の高さへ
        cu = np.maximum(cu, cl); ab = kh >= (up_ + lo_y) / 2; du = np.maximum(kh - up_, 0); dl = np.maximum(lo_y - kh, 0); return np.where(ab, (cu - up_) * (1 - _sm(du, .020, .050)), (cl - lo_y) * (1 - _sm(dl, 0, .032))) * side_f * fr
    def make(dx, dz, dy=0.):   # 面の上での動き → 立体の動き
        x1 = kx + dx; h1 = np.clip(kh + dz, .0, .99); k = (np.abs(dx) + np.abs(dz)) > 1e-7; o = np.zeros_like(X)
        if k.any():
            q = front(np.minimum(np.maximum(x1[k], 0), .99 * W(h1[k])), h1[k]); q = lidy(q) if real else q; o[k] = (q - np.stack([kx[k], X0[k, 1], X0[k, 2]], 1)); jw = np.abs(th[k, 0]) > .93; o[k][jw] = 0; o[k, 1] = np.where(np.abs(th[k, 0]) > .9, 0, o[k, 1])
        o[:, 0] *= np.sign(X[:, 0]); o[:, 1] -= dy; o[np.abs(X[:, 0]) < 1e-9, 0] = 0; return o
    lrp = lambda f: lo_y + (up_ - lo_y) * f; fwd = .007 if not real else .002; cl_ = lid(lrp(.09), lrp(.09)); bk = make(0 * kh, cl_, fwd * side_f * fr * (cl_ < -.2 * eh) * tpq); left = X[:, 0] > 0
    M['blink'] = bk; M['blink_l'] = bk * left[:, None]; M['blink_r'] = bk * ~left[:, None]
    # 口: 上下に開く量、横の広がり、口角の上げ
    hm = mw / 2; q_ = np.clip(kx / hm, 0, 1); ov = np.sqrt(np.maximum(1 - q_ ** 2, 0)); up_m = np.zeros(len(X), bool); up_m[:] = kh > mh + cv(np.minimum(kx, hm)); mt = np.where(tag == 5, 1, 0); ismo = np.zeros(len(X), bool); ismo[np.concatenate([lo_, mir[lo_]])] = True; up_m[ismo] = False
    def mouthm(top=0., bot=0., wide=1., corner=0., jaw=0.):
        dv = np.abs(kh - mh - cv(np.minimum(kx, hm))); f1 = np.exp(-(np.maximum(kx - hm, 0) / .035) ** 2) * fr; dz = np.where(up_m, top * ov * (1 - _sm(dv, 0, max(.06, nh - mh - .02))), -bot * ov * (1 - .65 * _sm(dv, 0, .08)) * _sm(kh, -.02, .05 + .3 * mh)) * f1; r = np.hypot(kx - hm, (kh - mh)); dz = dz + corner * (np.exp(-(r / .055) ** 2) + .25 * q_ ** 2 * np.exp(-(dv / .03) ** 2)) * fr; dx = (wide - 1) * np.minimum(kx, hm) * np.exp(-(dv / .055) ** 2) * f1; dz = dz - jaw * _sm(-(kh), -(mh), 0.) * fr * _sm(-np.abs(th[:, 0]), -1, -.6); return dx, dz
    s_ = (mw / .17) ** .6 if not real else .95; ms = dict(a=mouthm(.012 * s_, .062 * s_, .92), i=mouthm(.007 * s_, .012 * s_, 1.14), u=mouthm(.008 * s_, .012 * s_, .55), e=mouthm(.011 * s_, .030 * s_, 1.02), o=mouthm(.016 * s_, .046 * s_, .60), smile=mouthm(0, 0, 1.12, .016 * s_), laugh=mouthm(.006 * s_, .052 * s_, 1.10, .018 * s_), down=mouthm(0, 0, .92, -.014 * s_), oh=mouthm(.014 * s_, .040 * s_, .58))
    for k in 'aiueo': M[k] = make(*ms[k])
    M['fun'] = make(ms['smile'][0], ms['smile'][1] + lid(lrp(.95), lrp(.10 + .06 * tpq))); arc = lo_y * 0 + np.interp(u_, [0, 1], [upx[1][0], upx[1][-1]]) + eh * (.02 + .40 * tpq); jd = lid(arc, arc) if not real else lid(lrp(.62), lrp(.22 * tpq)); M['joy'] = make(ms['smile'][0], ms['smile'][1] + jd, (fwd * side_f * fr * tpq) * (np.abs(jd) > .1 * eh)); M['angry'] = make(ms['down'][0], ms['down'][1] * .8 + lid(lrp(1 - .30 * (1 - u_)), lrp(.10))); M['sorrow'] = make(ms['down'][0], ms['down'][1] + lid(lrp(1 - .30 * u_), lrp(0.))); M['surprised'] = make(ms['oh'][0], ms['oh'][1] + lid(lrp(1.10), lrp(-.07)))
    out = {}
    for k, m in M.items():
        o = np.zeros((nV, 3)); o[ih] = m * hh
        for q, i2 in lids: o[i2] = o[q]
        for r_, (f, z_) in zip(bag, ((1., 1.), (1., .95), (1., .8), (.6, .4))): o[r_] = o[b.mouth] * (f, .5, z_)
        o[bc] = o[bag[-1]].mean(0); st_ = o[ih[jl]]
        out[k] = o
    b.M = out
    # 骨
    hdv = np.concatenate([ih] + ears + wh + ir + [i2 for _, i2 in lids] + bag + [[bc]]); Wt = np.zeros((nV, len(_BN))); Wt[:len(b.W0)] = b.W0; hi_ = _BN.index('head'); Wt[hdv, hi_] = 1; k = np.linspace(0, 1, len(rs_ := strip.reshape(4, 80)) + 2)[1:-1]; Ka = np.stack([b.W0[nk], (b.W0[nk] + np.roll(b.W0[nk], -1, 0)) / 2], 1).reshape(80, -1); hb_ = np.zeros(len(_BN)); hb_[hi_] = 1
    for r_, t in zip(rs_, k): t = _sm(t, 0, .75); Wt[r_] = Ka * (1 - t) + hb_ * t
    b.W0 = Wt; ey3 = Xw(np.array([[ex, float(front(np.array([ex]), np.array([ec]))[0, 1]) + .10, ec]]))[0]; b.Jd['leftEye'] = tuple(ey3); b.Jd['rightEye'] = tuple(ey3 * (-1, 1, 1)); b.hm = dict(ih=ih, th=th, X=X, Xw=Xw, front=front, rim=rim, ex=ex, ec=ec, ew=ew, eh=eh, mh=mh, mw=mw, nh=nh, nw=nw, W=W, hh=hh, make=make, lid=lid, lrp=lrp, ears=ears, lids=lids, bag=np.concatenate(bag + [[bc]]), upx=upx, lox=lox, mo=ms)


def _mk_real(b):
    """現実の人の、肌の色のもと・目玉・まつ毛・歯。どれも計算で作る"""
    h = b.hm; hh, Xw = h['hh'], h['Xw']; V = b.V; n = len(V); ih, X = h['ih'], h['X']; sex = b.sex; race = b.p['race']
    base = _hex({'pale': '#f4dccf', 'light': '#efd0ba', 'medium': '#d8ab8a', 'tan': '#b98462', 'brown': '#8a5a3d', 'dark': '#5c3a29'}.get(b.p['skin'] or {'asian': 'light', 'african': 'dark'}.get(race, 'pale'), b.p['skin'] or '#efd0ba')).astype(float); g = lambda x, r: np.exp(-(x / r) ** 2)
    x, z = np.abs(X[:, 0]), X[:, 2]; fr = np.abs(h['th'][:, 0]) < 1; mh, mw, nh, ex, ec, ew, eh = (h[k] for k in ('mh', 'mw', 'nh', 'ex', 'ec', 'ew', 'eh')); lw = np.clip(1 - (x / (mw / 2 * 1.03)) ** 2, 0, 1); lt, lb = .030 * lw ** .55 - .005 * g(x, .012), .036 * lw ** .6; lip = np.where(z > mh, _sm(-(z - mh), -lt - .004, -lt + .008), _sm(-(mh - z), -lb - .004, -lb + .008)) * (lw > .02) * fr
    nos = g(np.hypot(x * .8, z - nh), .06) * fr; chk = g(np.hypot(x - ex * 1.15, (z - (ec - .16)) * 1.2), .09) * fr; ld = g(np.hypot((x - ex) / 1.6, z - ec), .055) * fr; brd = np.clip(_sm(-z, -(nh - .035), -(nh - .075)) * (1 - lip * 1.4) * (.5 + .5 * _sm(z + x * .55, .0, .1)) * (1 - g(np.hypot(x * 1.2, z - (mh + .05)), .012)), 0, 1) * (np.abs(h['th'][:, 0]) < 1.02); a = np.abs(h['th'][:, 0]); hl_ = np.interp(a, [0, .35, .55, .72, .85, 1., 1.25, 2], [.865, .85, .82, .72, .60, .44, .30, .18]); sc = np.clip((z - hl_) / .035 + .5, 0, 1)
    C = np.repeat(base[None], n, 0); L = np.zeros((n, 4)); mix = lambda c, k_, col: c * (1 - k_[:, None]) + col * k_[:, None]; c = C[ih]; c = mix(c, np.clip(nos * .24 + chk * (.20 if sex != 'male' else .10) + ld * .18, 0, .7), c * [1.01, .74, .68]); c = mix(c, lip * (.72 if sex != 'male' else .55), base * ([.90, .60, .59] if sex != 'male' else [.92, .76, .73])); C[ih] = c; L[ih] = np.stack([lip, nos + ld * .5, sc, brd], 1)
    for e in h['ears']: C[e] = C[e] * (1, .88, .85)
    C[h['bag']] = (.30, .10, .10); fg = sum(b.W[:, i] for k_, i in b.jx.items() if 'Distal' in k_ or 'Toes' in k_); C = mix(C, fg * .3, C * [1.01, .74, .68]); b.C = np.concatenate([C, L], 1); b.base_ = base; b.hairc = None; b.cap_ = None
    c3, r = b.eyr; b.eyes_ = {s: (Xw((c3 * (q, 1, 1))[None])[0], r * hh) for s, q in (('L', 1), ('R', -1))}; b.lash_ = {}
    for s, q in (('L', 1), ('R', -1)):
        cc, rr = b.eyes_[s]; XX, FF, UU, MM = [], [], [], {e: [] for e in b.M}; o = 0; rv = b.rim[s]; ne = 18
        for ix, ln, up in ((rv[:ne + 1], .032, 1.), (np.r_[rv[ne:], rv[:1]], .014, -1.)):
            P = V[ix]; m = len(P); u = np.linspace(0, 1, m)[:, None]; f = np.sin(np.pi * np.clip(u * .86 + .08, 0, 1)) ** .5; f = f * (.75 + .5 * (u if up > 0 else 1 - u)); d = np.stack([np.full(m, q * .0) + (P[:, 0] - cc[0]) / rr * .5, np.full(m, -.75), np.full(m, .75 * up)], 1); rows = [P + (0, -.0004 * hh, 0) + d * hh * ln * f * t + (0, 0, up * hh * ln * .5) * f * t * t for t in (0, .5, 1.)]; R_ = np.stack(rows, 0); XX.append(R_.reshape(-1, 3))
            for e in MM: MM[e].append(np.tile(b.M[e][ix], (3, 1)) * (1 if up > 0 else 1.))
            for i in range(2):
                for j in range(m - 1): FF.append([o + i * m + j, o + i * m + j + 1, o + (i + 1) * m + j + 1, o + (i + 1) * m + j]); UU.append([(j / (m - 1), i / 2), ((j + 1) / (m - 1), i / 2), ((j + 1) / (m - 1), i / 2 + .5), (j / (m - 1), i / 2 + .5)])
            o += 3 * m
        b.lash_[s] = (np.concatenate(XX), np.array(FF), np.clip(np.array(UU, float), .004, .996), {e: np.concatenate(m_) for e, m_ in MM.items()})
    mc = V[b.mouth].mean(0); b.teeth = {}; lo = V[b.mouth[0]]; dm = {e: b.M[e][b.mouth[0]] for e in b.M}
    for nm, zo, sg in (('upper-teeth', .013, 1), ('lower-teeth', -.013, -1)):
        a = np.linspace(-1.25, 1.25, 43); g_ = 1 - .10 * np.abs(np.sin(a * 6.4)) ** 14 * 0 - .06 * (np.abs(np.sin((a + 0.) * 7.5)) < .12); Rw = [mc + np.stack([np.sin(a) * mw * .40 * f * g_, .035 + .10 * (1 - np.cos(a)) + (1 - f) * .05, zo + sg * .022 * t + 0 * a], 1) * hh for f, t in ((.93, -.55), (1., -.45), (1.01, .3), (.97, 1.))]; b.teeth[nm] = (np.concatenate(Rw), np.array(_gridf(4, 43)), {e: np.tile(dm[e] * (0 if sg > 0 else .8), (4 * 43, 1)) for e in b.M})
    u, v = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(0, 1, 9)); T = mc + np.stack([u * mw * .24 * np.sqrt(np.clip(1.02 - (1 - v) ** 4, 0, 1)), .05 + v * .10, -.020 - .02 * u ** 2 * 0 + .012 * (1 - u ** 2) - .015 * (1 - v) ** 2], -1).reshape(-1, 3) * hh; b.teeth['tongue'] = (T, np.array(_gridf(9, 9)), {e: np.tile(dm[e] * .75, (81, 1)) for e in b.M})


def _mk_person(b):
    """線がそろったら、全部を1から計算する"""
    N = _Net(); b.JT_ = {}; b.c = {}; nk = _mk_body(b, N); _mk_head(b, N, nk); V, F, U, G = np.concatenate(N.P), np.concatenate(N.F), np.concatenate(N.U), np.concatenate(N.G)
    k = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F, U, G = F[k], U[k], G[k]; us = np.unique(F); mp = np.full(len(V), -1); mp[us] = np.arange(len(us)); b.V, b.F, b.UV, b.G, b.W = V[us], mp[F], U, G, b.W0[us]; b.M = {e: m[us] for e, m in b.M.items()}; b.rim = {s: mp[r] for s, r in b.rim.items()}; b.mouth = mp[b.mouth]; h = b.hm; h['ears'] = [mp[e][mp[e] >= 0] for e in h['ears']]; h['ih'] = mp[h['ih']]; h['bag'] = mp[h['bag']]
    b.jn = list(_BN); b.jx = {n: i for i, n in enumerate(b.jn)}; b.jp = np.array([b.jx[_bpar(n)] if _bpar(n) else -1 for n in b.jn]); b.J = np.array([b.Jd[n] for n in b.jn], float); b.k = h['hh'] / (.218 if not b.real else .264)
    if b.real: U = b.UV; U[..., 0] = np.where(b.G[:, None] == 0, U[..., 0] * .498, .502 + U[..., 0] * .498); _mk_real(b)
    for q in ('W0', 'Jd', 'JT_', 'sd_', 'uvh', 'eyec'): b.__dict__.pop(q, None)
    b.new(); return b


def _bad(what, E):
    if E: raise ValueError(what + ' を直す所:\n' + '\n'.join('・' + e for e in E))
def _miss(fn, A): 
    no = [k for k, v in A.items() if v is None]
    if no: raise ValueError(f'{fn} に書かれていない線がある: ' + ' '.join(no) + '。作る人に合わせて、全部数字で書く')


def body(name='体', sex='female', height=1.6, skin=None, inner='#f4f2f0', at=(0, 0, 0), rot=0, style='anime', age=25, race='asian', beard=0., makeup=None, **k):
    """人を始める。このあと body_lines と face_lines で、形を全部書く"""
    if k: raise ValueError('body に ' + ' '.join(k) + ' は書けない。体の形は body_lines、顔の形は face_lines に線で書く(書き方 人)')
    if style not in ('anime', 'real'): raise ValueError("style は 'anime' か 'real'。3DCG風は、anime で look('cg') を使う")
    b = _Body(); b.name, b.sex, b.c, b.real, b.age, b.H = name, sex, {}, style == 'real', age, float(height or 1.6); b.L = b.Q = None; b.p = dict(skin=skin, race=race if isinstance(race, str) else 'asian', beard=beard, seed=0, **({} if makeup is None else {'makeup': makeup})); b.skin = skin or ('#ffe6d6' if sex != 'male' else '#fbdcc8'); b.inner = inner; b.at, b.rot = tuple(at), rot; b.pose, b.ex, b.ops, b.items, b.wear, b.hairs, b.shade = {}, {}, [], {}, [], [], {}; _BD[name] = b
    if b.real: b.skin = skin if str(skin).startswith('#') else '#efd0ba'; SCENE['look'] = 'real'
    return b


def body_lines(b=None, chin=None, neck=None, shoulder=None, arm=None, hand=None, torso=None, hip=None, knee=None, ankle=None, leg=None, foot=None):
    """体の形。どれも身長を1とした長さ。chin=あごの高さ neck=(首の付け根の高さ,半径) shoulder=(中心からの幅,高さ) arm=(ひじまで,手首まで,[(0,半径),…,(1,半径)]) hand=手の長さ torso=[(高さ,横半分,前,後ろ),…] hip=(脚の付け根の幅,高さ) knee ankle=高さ leg=[(0付け根〜1足首,横半分,前後半分),…] foot=足の長さ"""
    b = _bd(b); A = dict(chin=chin, neck=neck, shoulder=shoulder, arm=arm, hand=hand, torso=torso, hip=hip, knee=knee, ankle=ankle, leg=leg, foot=foot); _miss('body_lines', {k: v for k, v in A.items() if k not in ('hand', 'knee', 'ankle', 'foot')}); T = _ln_pl(torso, 'torso', 4); E = []
    if T.shape[1] != 4: raise ValueError('torso は [(高さ,横半分,前へ,後ろへ),…] で書く')
    try: ar = (float(arm[0]), float(arm[1]), _ln_pl(arm[2], 'arm の半径'))
    except (TypeError, IndexError): raise ValueError('arm は (肩からひじ, 肩から手首, [(0,半径),…,(1,半径)]) で書く')
    hh_ = 1 - float(chin); ankle = float(hip[1]) * .10 if ankle is None else ankle; knee = ankle + (float(hip[1]) - ankle) * .50 if knee is None else knee; hand = (hh_ * .35 + ar[1] * .20) if hand is None else hand; foot = float(hip[1]) * .20 + hh_ * .30 if foot is None else foot   # 書かれていない長さは、書かれた長さから計算する
    lg = _ln_pl(leg, 'leg'); lg = lg if lg.shape[1] > 2 else np.concatenate([lg, lg[:, 1:2]], 1); h = [('足首 ankle', ankle), ('ひざ knee', knee), ('脚の付け根 hip', hip[1]), ('肩 shoulder', shoulder[1]), ('首の付け根 neck', neck[0]), ('あご chin', chin), ('頭の上', 1.)]
    for (n1, a), (n2, c) in zip(h, h[1:]):
        if not 0 < a < c + (.03 if n1[0] == '肩' else 0): E.append(f'高さの順: {n1}={a:g} は {n2}={c:g} より低くする')
    if not ar[0] < ar[1]: E.append('arm: ひじまで < 手首まで にする')
    if T[-1, 0] >= neck[0]: E.append(f'torso のいちばん上 {T[-1, 0]:g} は、首の付け根 {neck[0]:g} より低くする')
    if (T[:, 1:] <= 0).any() or (ar[2][:, 1] <= 0).any() or (lg[:, 1:] <= 0).any(): E.append('太さは 0 より大きくする')
    if (T[:, 1:] > .6).any() or (ar[2][:, 1] > .3).any() or (lg[:, 1:] > .4).any(): E.append('太さが大きすぎる。mやcmではなく、身長を1とした割合で書く')
    _bad('body_lines', E); w = lg[0, 1]
    if hip[0] < w * .55: WARN.append(f'左右のももが重なっている。hip の幅を {w * .85:.3f} くらいにする')
    if ar[1] + hand > shoulder[1] - knee + .02: WARN.append('腕が、ひざより下まで届く長さになっている')
    b.L = dict(chin=float(chin), neck=neck, shoulder=shoulder, arm=ar, hand=float(hand), torso=T, hip=hip, knee=float(knee), ankle=float(ankle), leg=lg, foot=float(foot)); return _mk_person(b) if b.Q else b


def face_lines(b=None, front=None, side=None, back=None, eye=None, nose=None, mouth=None, blush='#ff9a8a60', lip='#d9726c', line='#8a4038', nose_color='#d99a88'):
    """顔の形。頭の高さを1とした長さで、高さはあご先0〜頭のてっぺん1、横は顔のまん中0。front=[(高さ,横半分),…]正面の輪郭 side=[(高さ,前への出),…]横顔の線(鼻をのぞく。0は耳の上の軸) back=[(高さ,後ろへの出),…]後ろ頭 eye=[(横,高さ),…]左目のふちを、目頭から上まぶた、目じり、下まぶたの順に5点以上 nose=(高さ,高くする量,幅) mouth=(高さ,幅)"""
    b = _bd(b); A = dict(front=front, side=side, back=back, eye=eye, nose=nose, mouth=mouth); _miss('face_lines', {k: v for k, v in A.items() if k != 'back'}); E = []
    if b.L is None: raise ValueError('先に body_lines を書く')
    FR, SD = _ln_pl(front, 'front', 5), _ln_pl(side, 'side', 5); w_ = FR[:, 1].max(); BK = _ln_pl(back, 'back', 3) if back is not None else np.array([(.2, w_ * .62), (.4, w_ * 1.12), (.6, w_ * 1.28), (.8, w_ * 1.08)]); EY = np.array(eye, float)
    if EY.ndim != 2 or len(EY) < 5: raise ValueError('eye は、目頭から上まぶた、目じり、下まぶたの順に5点以上書く')
    EY = np.roll(EY, -int(EY[:, 0].argmin()), 0); j = int(EY[:, 0].argmax()); u_, d_ = EY[1:j], EY[j + 1:]   # 点の順は、どこから始めてどちら回りでも、目頭→上まぶた→目じり→下まぶたにそろえる
    if (u_[:, 1].mean() if len(u_) else EY[[0, j], 1].mean()) < (d_[:, 1].mean() if len(d_) else EY[[0, j], 1].mean()): EY = np.concatenate([EY[:1], EY[1:][::-1]])
    ec = (EY[:, 1].max() + EY[:, 1].min()) / 2
    if not 0 < mouth[0] < nose[0]: E.append(f'口の高さ {mouth[0]:g} は、鼻の高さ {nose[0]:g} より低くする')
    if not nose[0] < ec < .9: E.append(f'鼻の高さ {nose[0]:g} は、目の中心 {ec:.2f} より低くする')
    if FR[:, 1].max() > 1 or SD[:, 1].max() > 1: E.append('頭の高さを1とした割合で書く(1をこえている)')
    if mouth[1] / 2 > _ln_cv(FR, mouth[0]) * .9: E.append(f'口の幅 {mouth[1]:g} が、その高さの顔の幅より大きい')
    wx = float(_ln_cv(FR, EY[EY[:, 0].argmax(), 1])) * .96
    if EY[:, 0].max() > wx: E.append(f'eye の目じり {EY[:, 0].max():g} が、顔の輪郭からはみ出している。{wx:.3f} より小さくする')
    if EY[:, 0].min() < .02: E.append(f'eye の目頭 {EY[:, 0].min():g} が、顔のまん中に近すぎる。.05 以上はなす')
    if EY[:, 1].min() < mouth[0] + .03: E.append('eye と mouth が重なっている')
    if np.ptp(EY[:, 1]) < .012: E.append('eye の縦が細すぎる。上まぶたと下まぶたを .02 以上はなす')
    _bad('face_lines', E)
    if any(len(EY) == len(e_) and np.abs(EY - np.array(e_)).max() < .006 for e_ in _EX): WARN.append('目の形が、書き方の例の数字のまま。この人だけの形に変える')
    b.Q = dict(front=FR, side=SD, back=BK, eye=EY, nose=[float(v) for v in nose], mouth=[float(v) for v in mouth]); b.shade = dict(blush=blush, lip=lip, line=line, nose=nose_color); return _mk_person(b)


def _need_lines(b):
    no = [n for n, v in (('body_lines', b.L), ('face_lines', b.Q)) if v is None]
    if no: raise ValueError(f'「{b.name}」の形の線がない: ' + ' '.join(no) + '。作る人に合わせて、輪郭・目・鼻・口・体の幅を数字で書く(書き方 人)')

_EX = ([(.088,.430),(.112,.468),(.165,.486),(.222,.478),(.262,.450),(.225,.418),(.165,.404),(.112,.412)], [(.100,.335),(.118,.402),(.175,.446),(.245,.436),(.292,.380),(.286,.318),(.235,.268),(.165,.262),(.118,.292)])
def _gone(n, w):
    def f(*a, **k): raise ValueError(f'{n} はなくなった。{w}')
    return f
_LINES = dict(body=body, body_lines=body_lines, face_lines=face_lines, face=_gone('face', '顔の形は face_lines に線で書く。細かい直しは sculpt'), human=_gone('human', '人は body → body_lines → face_lines で、形から作る'), anime=_gone('anime', '人は body → body_lines → face_lines で、形から作る'), human_faces=_gone('human_faces', '顔の形は face_lines に線で書く'), animal=_gone('animal', '4本足の生き物は creature に寸法を書いて作る'))
