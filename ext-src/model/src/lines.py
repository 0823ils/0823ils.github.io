# ---- 形の線: 体と顔の形は、毎回ここに書かれた線だけで決まる。用意された体つき・顔は使わない ----
# 骨と網の目(どの点がどの骨で動くか)だけを借りて、点の場所は全部、線に合わせて置き直す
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
def _ln_prof(z, v, lo, hi, n=48):   # 今の形の、高さごとの端
    g = np.linspace(lo, hi, n); r = (hi - lo) / n * 1.3; o = np.full(n, np.nan)
    for i, c in enumerate(g):
        k = np.abs(z - c) < r
        if k.any(): o[i] = v[k].max()
    k = ~np.isnan(o); o = np.interp(g, g[k], o[k])
    for _ in range(2): o[1:-1] = o[1:-1] * .5 + (o[:-2] + o[2:]) * .25
    return g, np.maximum(o, 1e-4)
def _ln_sil(V, E, v, g):   # 面を切って、高さごとの端を正しく測る
    a, c = V[E[:, 0], 2], V[E[:, 1], 2]; o = np.full(len(g), np.nan)
    for i, z in enumerate(g):
        k = (a - z) * (c - z) <= 0
        if k.any(): d = c[k] - a[k]; t = np.where(np.abs(d) < 1e-9, 0, (z - a[k]) / np.where(np.abs(d) < 1e-9, 1, d)); o[i] = (v[E[k, 0]] + (v[E[k, 1]] - v[E[k, 0]]) * t).max()
    k = ~np.isnan(o); return np.maximum(np.interp(g, g[k], o[k]), 1e-4)
def _ln_smap(x, a, b):   # 目印 a が b へ行く高さの移し方。折れ目をぼかす
    a, b = np.array(a, float), np.array(b, float); r = np.diff(a).min() * .35; f = lambda q: np.where(q < a[0], b[0] + (q - a[0]) * (b[1] - b[0]) / (a[1] - a[0]), np.where(q > a[-1], b[-1] + (q - a[-1]) * (b[-1] - b[-2]) / (a[-1] - a[-2]), np.interp(q, a, b)))
    return sum(f(x + r * t) for t in (-1, -.5, 0, .5, 1)) / 5


def body_lines(b=None, chin=None, neck=None, shoulder=None, arm=None, hand=None, torso=None, hip=None, knee=None, ankle=None, leg=None, foot=None):
    """体の形。どれも身長を1とした長さ。chin=あごの高さ neck=(首の付け根の高さ,半径) shoulder=(中心からの幅,高さ) arm=(ひじまで,手首まで,[(0,半径),…,(1,半径)]) hand=手の長さ torso=[(高さ,横半分,前,後ろ),…] hip=(脚の付け根の幅,高さ) knee ankle=高さ leg=[(0付け根〜1足首,横半分,前後半分),…] foot=足の長さ"""
    b = _bd(b); A = dict(chin=chin, neck=neck, shoulder=shoulder, arm=arm, hand=hand, torso=torso, hip=hip, knee=knee, ankle=ankle, leg=leg, foot=foot); no = [k for k, v in A.items() if v is None]
    if no: raise ValueError('body_lines に書かれていない線がある: ' + ' '.join(no) + '。体の形は、全部自分で決めて書く')
    V, J, W, X = b.V, b.J, b.W, b.jx; H = V[np.unique(b.F[b.G < 2]), 2].max(); m = {k: np.array(v) for k, v in marks(b).items()}; T = _ln_pl(torso, 'torso', 4) * H; AR = _ln_pl(arm[2], 'arm の半径'); LG = _ln_pl(leg, 'leg'); S_, U = {}, {}
    nz, nr = neck[0] * H, neck[1] * H; cz = chin * H
    if not (0 < ankle < knee < hip[1] < shoulder[1] <= 1 and hip[1] < neck[0] < chin < 1): raise ValueError('高さの順がおかしい: ankle < knee < hip < shoulder, neck < chin < 1 にする')
    hj = J[X['head']]; hk = (H - cz) / (m['head_top'][2] - m['chin'][2]); a0 = [J[X['leftUpperLeg'], 2], J[X['neck'], 2]]; zm = lambda z: _ln_smap(z, a0 + [m['chin'][2] - .002, H], [hip[1] * H, nz, cz, H])
    y0 = J[X['spine'], 1]; N = J.copy()
    for n in ('hips', 'spine', 'chest', 'upperChest', 'neck', 'head'): N[X[n], 2] = zm(J[X[n], 2])
    head = lambda P: (P - m['chin']) * hk + np.array([0, m['chin'][1] * 1., cz]) + np.array([0, (hj[1] - m['chin'][1]) * (1 - hk), 0]); N[X['head']] = head(hj)
    for n in ('leftEye', 'rightEye'): N[X[n]] = head(J[X[n]])
    ax, ay = shoulder[0] * H, shoulder[1] * H; seg = {}
    for s, g in (('left', 1), ('right', -1)):
        N[X[s + 'Shoulder']] = (g * ax * .3, J[X[s + 'Shoulder'], 1], ay + (J[X[s + 'Shoulder'], 2] - J[X[s + 'UpperArm'], 2])); P = [J[X[s + n]] for n in ('UpperArm', 'LowerArm', 'Hand')]; Q = [np.array([g * (ax + d * H), p[1], ay + (p[2] - P[0][2])]) for d, p in zip((0, arm[0], arm[1]), P)]
        for n, q in zip(('UpperArm', 'LowerArm', 'Hand'), Q): N[X[s + n]] = q
        for k, n in enumerate(('UpperArm', 'LowerArm')): seg[X[s + n]] = (P[k], Q[k], np.array([abs((Q[k + 1] - Q[k])[0] / (P[k + 1] - P[k])[0]), 1, 1]))
        tip = np.abs(V[W[:, [i for n, i in X.items() if n.startswith(s) and any(q in n for q in ('Hand', 'Middle'))]].sum(1) > .5, 0]).max(); hs = hand * H / max(tip - abs(P[2][0]), 1e-6)
        for n, i in X.items():
            if n.startswith(s) and any(q in n for q in ('Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little')): N[i] = Q[2] + (J[i] - P[2]) * hs; seg[i] = (P[2], Q[2], np.full(3, hs))
        P = [J[X[s + n]] for n in ('UpperLeg', 'LowerLeg', 'Foot')]; Q = [np.array([g * hip[0] * H * f, p[1], z * H]) for f, p, z in zip((1, .82, .72), P, (hip[1], knee, ankle))]
        for n, q in zip(('UpperLeg', 'LowerLeg', 'Foot'), Q): N[X[s + n]] = q
        for k, n in enumerate(('UpperLeg', 'LowerLeg')): seg[X[s + n]] = (P[k], Q[k], np.array([1, 1, (Q[k + 1] - Q[k])[2] / (P[k + 1] - P[k])[2]]))
        w = W[:, X[s + 'Foot']] + W[:, X[s + 'Toes']] > .6; fl = foot * H / (V[w, 1].max() - V[w, 1].min()); fz = ankle * H / P[2][2]
        for n in ('Foot', 'Toes'): N[X[s + n]] = Q[2] + (J[X[s + n]] - P[2]) * (fl, fl, fz); seg[X[s + n]] = (P[2], Q[2], np.array([fl, fl, fz]))
    hb = [X[n] for n in ('head', 'leftEye', 'rightEye')]; Z = np.zeros_like(V)
    for i in range(len(b.jn)):
        w = W[:, i]; k = w > 0
        if not k.any(): continue
        if i in seg: p, q, c = seg[i]; o = (V[k] - p) * c + q
        elif i in hb: o = head(V[k])
        else:
            o = V[k].copy(); o[:, 2] = zm(o[:, 2]); n = b.jn[i]
            if 'Shoulder' in n: o = (V[k] - J[i]) * (max(.6, ax * .7 / max(abs(J[X['leftUpperArm'], 0] - J[X['leftShoulder'], 0]), 1e-6)), 1, 1) + N[i]
        Z[k] += w[k, None] * o
    V = Z; arm_ = sum(W[:, i] for n, i in X.items() if 'Arm' in n or any(q in n for q in ('Hand', 'Thumb', 'Index', 'Middle', 'Ring', 'Little'))); lg = sum(W[:, i] for n, i in X.items() if 'Leg' in n or 'Foot' in n or 'Toes' in n); hd = W[:, hb].sum(1); sh = W[:, X['leftShoulder']] + W[:, X['rightShoulder']]; tor = np.clip(1 - arm_ - hd, 0, 1)
    # 胴と首の太さ
    tl, th = T[0, 0], T[-1, 0]; TT = np.concatenate([T[T[:, 0] < nz - .004 * H], [[nz + .012 * H, nr, nr * 1.02 - y0 * 0, nr], [cz, nr * .97, nr, nr]]]); body_ = arm_ < .45; z = V[:, 2]; g, w0 = _ln_prof(z[body_ & (sh < .35)], np.abs(V[body_ & (sh < .35), 0]), min(tl, z[body_].min()), cz); ny = lambda q: np.interp(q, [th, nz + .02 * H, cz], [y0, J[X['neck'], 1], J[X['neck'], 1] + .003]); c0 = ny(z)
    _, f0 = _ln_prof(z[body_], (c0 - V[:, 1])[body_], g[0], g[-1]); _, k0 = _ln_prof(z[body_], (V[:, 1] - c0)[body_], g[0], g[-1]); q = np.clip(z, TT[0, 0], TT[-1, 0]); tw = _sm(z, tl - .03 * H, tl + .005 * H) * tor * (1 - .85 * _sm(lg, .5, 1)); at = lambda a: np.interp(z, g, a); nk = _sm(z, nz - .01 * H, nz + .01 * H); cl = lambda a: np.clip(a, .25 + .35 * nk, 4 - 2.3 * nk)
    sx = cl(_ln_cv(TT, q, 1) / at(w0)); V[:, 0] *= 1 + (sx - 1) * tw * (1 - .8 * np.clip(sh, 0, 1)); dy = V[:, 1] - c0; sy = np.where(dy < 0, cl(_ln_cv(TT, q, 2) / at(f0)), cl(_ln_cv(TT, q, 3) / at(k0))); V[:, 1] = c0 + dy * (1 + (sy - 1) * tw)
    # 腕と脚の太さ
    for s, sg in (('left', 1), ('right', -1)):
        u, w = N[X[s + 'UpperArm']], N[X[s + 'Hand']]; I = (W[:, X[s + 'UpperArm']] + W[:, X[s + 'LowerArm']]); k = I > .5; t = np.clip((V[:, 0] - u[0]) / (w[0] - u[0]), 0, 1); ax_ = u + (w - u) * t[:, None]; el = N[X[s + 'LowerArm']]; te = (el[0] - u[0]) / (w[0] - u[0]); ax_[:, 1:] = np.stack([np.interp(t, [0, te, 1], [u[c], el[c], w[c]]) for c in (1, 2)], 1); d = V[:, 1:] - ax_[:, 1:]; g2 = np.linspace(0, 1, 24); r0 = np.array([np.mean(np.linalg.norm(d[k & (np.abs(t - c) < .06)], axis=1)) if (k & (np.abs(t - c) < .06)).any() else np.nan for c in g2]); ok = ~np.isnan(r0); r0 = np.interp(g2, g2[ok], r0[ok]); f = np.clip(_ln_cv(AR, t) * H / np.maximum(np.interp(t, g2, r0), 1e-4), .25, 4); e = _sm(t, 0, .12) * I; V[:, 1:] = ax_[:, 1:] + d * (1 + (f - 1) * e)[:, None]
        u, kn, w = (N[X[s + n]] for n in ('UpperLeg', 'LowerLeg', 'Foot')); I = W[:, X[s + 'UpperLeg']] + W[:, X[s + 'LowerLeg']]; k = I > .6; t = np.clip((u[2] - V[:, 2]) / (u[2] - w[2]), 0, 1); tk = (u[2] - kn[2]) / (u[2] - w[2]); c = np.stack([np.interp(t, [0, tk, 1], [u[a], kn[a], w[a]]) for a in (0, 1)], 1); g2 = np.linspace(.12, 1, 24)
        for a, col in ((0, 1), (1, 2)):
            mid = np.array([(lambda q: (q.max() + q.min()) / 2)(V[k & (np.abs(t - x) < .05), a]) for x in g2]); hw = np.array([(lambda q: (q.max() - q.min()) / 2)(V[k & (np.abs(t - x) < .05), a]) for x in g2]); mm = np.interp(t, g2, mid); f = np.clip(_ln_cv(LG, t, col) * H / np.maximum(np.interp(t, g2, hw), 1e-4), .25, 4); e = _sm(t, .02, .16) * I; new = mm + (V[:, a] - mm) * (1 + (f - 1) * e)
            if a == 0: new += (c[:, 0] - mm) * _sm(t, .1, .5) * I * .6   # 太さが変わっても、左右の脚の間を保つ
            V[:, a] = new
        k = W[:, X[s + 'UpperLeg']] > .3; V[k, 0] = np.where(V[k, 0] * sg < .0015, sg * .0015, V[k, 0])
    k = (T[:, 0] > hip[1] * H + .04 * H) & (T[:, 0] < ay - .05 * H); b.wz = float(T[k][T[k, 1].argmin(), 0]) if k.any() else None   # いちばん細い所が腰
    if getattr(b, 'real', False):
        b.eyes_ = {q: (head(c), r_ * hk) for q, (c, r_) in b.eyes_.items()}; b.lash_ = {q: (head(A), F, u_, {e: x * hk for e, x in M_.items()}) for q, (A, F, u_, M_) in b.lash_.items()}; b.teeth = {q: (head(A), F, {e: x * hk for e, x in M_.items()}) for q, (A, F, M_) in b.teeth.items()}
    b.V, b.J = V, N; b.M = {e: q * hk for e, q in b.M.items()}; b.k *= hk; lo = V[np.unique(b.F[b.G < 2]), 2].min(); b.V[:, 2] -= lo; b.J[:, 2] -= lo; b.wz = b.wz and b.wz - lo
    if getattr(b, 'real', False):
        dz = np.array([0, 0, lo]); b.eyes_ = {q: (c - dz, r_) for q, (c, r_) in b.eyes_.items()}; b.lash_ = {q: (A - dz, *t_) for q, (A, *t_) in b.lash_.items()}; b.teeth = {q: (A - dz, *t_) for q, (A, *t_) in b.teeth.items()}
    b.new()
    q = (tor > .9) & (V[:, 2] > hip[1] * H + .1 * H) & (V[:, 2] < nz - .06 * H); b.bz = float(V[q, 2][V[q, 1].argmin()]); b.lined = getattr(b, 'lined', set()) | {'body'}; b.V1 = b.V0 = None; return b


def face_lines(b=None, front=None, side=None, back=None, eye=None, nose=None, mouth=None, blush='#ff9a8a60', lip='#d9726c', line='#8a4038', nose_color='#d99a88'):
    """顔の形。頭の高さを1とした長さで、高さはあご先0〜頭のてっぺん1、横は顔のまん中0。front=[(高さ,横半分),…]正面の輪郭 side=[(高さ,前への出),…]横顔の線(鼻をのぞく。0は耳の上の軸) back=[(高さ,後ろへの出),…]後ろ頭 eye=[(横,高さ),…]左目のふちを、目頭から上まぶた、目じり、下まぶたの順に5点以上 nose=(高さ,高くする量,幅) mouth=(高さ,幅)"""
    b = _bd(b); A = dict(front=front, side=side, back=back, eye=eye, nose=nose, mouth=mouth); no = [k for k, v in A.items() if v is None]
    if no: raise ValueError('face_lines に書かれていない線がある: ' + ' '.join(no) + '。顔の形は、全部自分で決めて書く')
    FR, SD, BK = _ln_pl(front, 'front', 5), _ln_pl(side, 'side', 5), _ln_pl(back, 'back', 3); EY = np.array(eye, float)
    if EY.ndim != 2 or len(EY) < 5: raise ValueError('eye は、目頭から上まぶた、目じり、下まぶたの順に5点以上書く')
    if not getattr(b, 'fine_head', False) and not getattr(b, 'real', False): b.lined = getattr(b, 'lined', set()); detail(b, 'head'); b.fine_head = True   # 丸みがカクカクしないように
    m = {k: np.array(v) for k, v in marks(b).items()}; V = b.V; X = b.jx; hb = [X[n] for n in ('head', 'leftEye', 'rightEye')]; hw = b.W[:, hb].sum(1); H = m['head_top'][2] - m['chin'][2]; z0 = m['chin'][2]; hc = _hc(b)[0]; cy = hc[1]; I = np.unique(b.F[b.G < 2]); I = I[hw[I] > .6]; P = V[I]
    real = getattr(b, 'real', False); ec = (EY[:, 1].max() + EY[:, 1].min()) / 2; src = [z0, m['mouth'][2], m['nose'][2], m['eye_L'][2], m['head_top'][2]]; dst = [z0, z0 + mouth[0] * H, z0 + nose[0] * H, z0 + ec * H, z0 + H]
    if not (0 < mouth[0] < nose[0] < ec < 1): raise ValueError('高さの順がおかしい: 口 < 鼻 < 目 にする')
    # 耳をのぞいた、今の輪郭
    er = m['ear_L']; ear = (np.linalg.norm((np.abs(P) * (1, 0, 0) + P * (0, 1, 1) - er) * (1, .8, .6), axis=1) < .034 * b.k); em = np.zeros(len(V), bool); em[I[ear]] = True; hm = np.zeros(len(V), bool); hm[I] = True; ed_ = _nbr(b.F[b.G < 2], len(V)); ed_ = ed_[(ed_[:, 0] < ed_[:, 1]) & hm[ed_].all(1)]; g = z0 + H * (1 - np.linspace(1, 0, 70) ** 1.6 * .999 - .0005); gz = g; w0 = _ln_sil(V, ed_[~em[ed_].any(1) & ((V[ed_, 1] < cy + (.012 * b.k if real else 9)).all(1) | (V[ed_, 2] > z0 + .36 * H).all(1))], np.abs(V[:, 0]), g); zr = (g > er[2] - .055 * b.k) & (g < er[2] + .030 * b.k) if not real else np.zeros(len(g), bool)
    if zr.any():   # 耳の付け根の高さは、上と下からなめらかにつなぐ
        i_ = np.flatnonzero(zr); j_ = np.concatenate([np.arange(max(0, i_[0] - 6), i_[0]), np.arange(i_[-1] + 1, min(len(g), i_[-1] + 7))]); w0[i_] = np.maximum(np.polyval(np.polyfit(g[j_] - er[2], w0[j_], 2), g[i_] - er[2]), .001)
        for _ in range(4): w0[1:-8] = w0[1:-8] * .5 + (w0[:-9] + w0[2:-7]) * .25
    k0 = _ln_sil(V, ed_, V[:, 1] - cy, g); f0 = _ln_sil(V, ed_[(np.abs(V[ed_, 0]) < .012 * b.k).any(1)], cy - V[:, 1], g); a, c = m['nose'][2] + .30 * (m['eye_L'][2] - m['nose'][2]) + .006 * b.k, m['nose'][2] - (.020 if real else .012) * b.k; k = (gz > c) & (gz < m['eye_L'][2]); f0n = f0.copy(); f0n[k] = np.interp(gz[k], gz[~k], f0[~k]); np0 = max(.002 * b.k, float(np.interp(m['nose'][2], gz, f0 - f0n)))
    if real: nv = (np.abs(P[:, 2] - m['nose'][2]) < .008 * b.k) & (cy - P[:, 1] - np.interp(P[:, 2], gz, f0n) > .22 * np0) & (np.abs(P[:, 0]) < .024 * b.k); nw = max(np.abs(P[nv, 0]).max() if nv.any() else 0, .010 * b.k)
    q = lambda z: np.clip((z - z0) / H, 0, 1)
    gh = np.linspace(0, 1, 120)
    def split_(D, n=11):   # 横顔の線の差を、おおまかな形(顔の幅いっぱい)と細かい形(まん中だけ)に分ける
        l = np.pad(D, n, 'edge'); k = np.hanning(2 * n + 1); l = np.convolve(l, k / k.sum(), 'valid'); return l, D - l
    def dome(A):   # てっぺんは、とがらせず丸く閉じる
        A = A[A[:, 0] < .985]; h1, w1 = A[-1]; return lambda h: np.where(h <= h1, _ln_cv(A, h), w1 * np.sqrt(np.maximum(1 - ((h - h1) / (1.0005 - h1)) ** 2, 0)))
    fr_, sd_, bk_ = dome(FR), dome(SD), dome(BK); inv = np.interp(z0 + gh * H, dst, src); lo_, hi_ = split_(sd_(gh) * H - np.interp(inv, gz, f0n))
    def outer(Q):
        z = Q[:, 2]; o = Q.copy(); o[:, 2] = _ln_smap(z, src, dst); h = q(o[:, 2]); x = np.abs(Q[:, 0]); s = np.where(Q[:, 0] < 0, -1, 1); w = np.interp(z, g, w0); w1 = np.maximum(fr_(h) * H, .004 * H); low = _sm(z, z0 - .02 * b.k, z0 + .004 * b.k); f = w1 / w; f = 1 + (f - 1) * low * (1 - (1 - _sm(h, .30, .46)) * float(real) * (1 - _sm(cy - Q[:, 1], -.035 * b.k, .012 * b.k))); o[:, 0] = s * np.where(x <= w, x * f, w * f + (x - w)); d = cy - Q[:, 1]; bk = np.interp(z, g, k0); fb = np.clip(bk_(h) * H / bk, .3, 3); fb = 1 + (fb - 1) * _sm(h, .26, .5)
        fr = _sm(d, 0, .05 * b.k); lat = 1 - .55 * _sm(x / w, .35, 1.); o[:, 1] = np.where(d < 0, cy - d * fb, cy - d - (np.interp(h, gh, lo_) * lat + np.interp(h, gh, hi_) * np.exp(-(x / (.13 * H)) ** 2)) * fr * _sm(z, z0 - .012 * b.k, z0 + .012 * b.k)); return o
    def nosed(Q):   # 鼻: 目の間から先へ高くなる
        z = Q[:, 2]; t, r, e = z0 + nose[0] * H, z0 + ec * H, nose[2] * H / 2; o = Q.copy(); fr = _sm(cy - Q[:, 1], .02 * b.k, .05 * b.k); up = np.where(z >= t, np.clip(1 - (z - t) / max(r - t, 1e-6), 0, 1), np.exp(-((z - t) / (e * .9)) ** 2)); lw = e * (.55 + .45 * np.clip(1 - (z - t) / max(r - t, 1e-6), 0, 1)); o[:, 1] -= (nose[1] * H - np0) * up * np.exp(-(Q[:, 0] / lw) ** 2) * fr; return o
    outer0 = outer; bs = np.array([np.interp(er[2], g, w0) * .97, er[1] + .004 * b.k, er[2]]); mvs = [outer0((bs * (sg, 1, 1))[None])[0] - bs * (sg, 1, 1) for sg in (1, -1)]
    def outer(Q):   # 耳は、形を保ったまま頭の横に付いて動く
        o = outer0(Q); a = (np.abs(Q) * (1, 0, 0) + Q * (0, 1, 1) - er); d = np.linalg.norm(a * (1, .8, .7), axis=1) / (.040 * b.k); e = (1 - _sm(d, .65, 1.15)) * _sm(np.abs(Q[:, 0]) - np.interp(Q[:, 2], g, w0), -.012 * b.k, .002 * b.k); return o + (Q + np.where(Q[:, :1] > 0, mvs[0], mvs[1]) - o) * e[:, None]
    if real:   # 現実の鼻は、小鼻や穴の形を保ったまま、高さと幅を変える
        def nosed(Q):
            z = Q[:, 2]; t, r = z0 + nose[0] * H, z0 + ec * H; o = Q.copy(); w = _sm(z, t - .075 * H, t - .045 * H) * (1 - _sm(z, t + (r - t) * .55, r)) * (1 - _sm(np.abs(Q[:, 0]) / nw, .8, 1.35) * 1.) * _sm(cy - Q[:, 1], .02 * b.k, .05 * b.k); pr = np.maximum(0, (cy - Q[:, 1]) - sd_(q(z)) * H); o[:, 1] -= pr * (np.clip(nose[1] * H / np0, .4, 2.2) - 1) * w; o[:, 0] *= 1 + (np.clip(nose[2] * H / 2 / nw, .5, 2) - 1) * w * (1 - _sm(z, t + .02 * H, t + .10 * H)); return o
    V1 = nosed(outer(V)); rim = b.rim['L']; mo = b.mouth
    # 目と口のふちを、書かれた線へ
    def arcs(R, C):   # ふちの点を、内と外の角で上下に分ける
        i, j = C[:, 0].argmin(), C[:, 0].argmax(); n = len(C); p = [(i + k) % n for k in range((j - i) % n + 1)]; r = [(i - k) % n for k in range((i - j) % n + 1)]; return (p, r) if C[p, 1].mean() > C[r, 1].mean() else (r, p)
    def pars(L): d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]); return d / max(d[-1], 1e-9)
    if real:   # ふちの点を、目のまわりの向きの順に並べる
        c_ = V1[rim][:, [0, 2]]; u_ = c_ - (c_.max(0) + c_.min(0)) / 2; u_ /= u_.max(0); an_ = np.arctan2(u_[:, 1], u_[:, 0]); l_ = []
        for a_ in np.linspace(-np.pi, np.pi, 28, endpoint=False):
            k_ = np.flatnonzero((an_ >= a_) & (an_ < a_ + 2 * np.pi / 28)); l_ += [k_[np.linalg.norm(u_[k_], axis=1).argmin()]] if len(k_) else []
        rim = rim[np.array(l_)]
    R = V1[rim][:, [0, 2]]; up, dn = arcs(rim, R); j = EY[:, 0].argmax(); E = np.stack([EY[:, 0] * H, z0 + EY[:, 1] * H], 1); E1 = _spl(E[:j + 1], 60); E2 = _spl(np.concatenate([E[j:], E[:1]])[::-1], 60)
    if E1[:, 1].mean() < E2[:, 1].mean(): raise ValueError('eye の順がちがう。目頭 → 上まぶた → 目じり → 下まぶた の順に書く')
    D = np.zeros_like(R)
    for ix, e in ((up, E1), (dn, E2)): t = pars(R[ix]); s = pars(e); D[ix] = np.stack([np.interp(t, s, e[:, a]) for a in (0, 1)], 1)
    M0 = V1[mo][:, [0, 2]]; mc = np.array([0, M0[:, 1].mean()]); mw = M0[:, 0].max() * (1.22 if real else 1.); M1 = np.array([0, z0 + mouth[0] * H]) + (M0 - mc) * (mouth[1] * H / 2 / mw, 1.)
    c1 = D.mean(0); rad = np.linalg.norm(D - c1, axis=1).max(); an = np.linspace(0, 2 * np.pi, 20, endpoint=False); far = c1 + np.stack([np.cos(an), np.sin(an)], 1) * (rad * (2.6 if real else 1.9) + .012 * b.k); far = far[far[:, 0] > .004 * b.k]; ml = np.stack([np.zeros(14), np.linspace(z0 - .01, z0 + H, 14)], 1); ed = np.stack([fr_(np.linspace(0, .95, 14)) * H, z0 + np.linspace(0, .95, 14) * H], 1); far = far[~((far[:, 1] < M1[0, 1] + .02 * b.k) & (far[:, 0] < mouth[1] * H))]
    ml = ml[np.abs(ml[:, 1] - M1[:, 1].mean()) > .012 * b.k]; pos = M0[:, 0] > -1e-6; S0 = np.concatenate([R, M0[pos], far, ml, ed]); S1 = np.concatenate([D, M1[pos], far, ml, ed]); S0 = np.concatenate([S0, S0 * (-1, 1)]); S1 = np.concatenate([S1, S1 * (-1, 1)]); _, u = np.unique(S0.round(5), axis=0, return_index=True); S0, S1 = S0[u], S1[u]
    n = len(S0); ker = lambda r: np.linalg.norm(r, axis=-1); K = np.zeros((n + 3, n + 3)); K[:n, :n] = ker(S0[:, None] - S0[None]) - np.eye(n) * 1e-5; K[:n, n:] = np.concatenate([np.ones((n, 1)), S0], 1); K[n:, :n] = K[:n, n:].T; C = np.linalg.solve(K, np.concatenate([S1 - S0, np.zeros((3, 2))]))
    # 顔の表面の高さ(目と口をのぞく)。点が横へ動いた分、表面にそって前後にも動かす
    fc = np.unique(b.F[b.G == 1]); nr = _vn(V1, b.F); fc = fc[(V1[fc, 1] < cy - .015 * b.k) & (nr[fc, 1] < -.25)]; rr = np.concatenate([b.rim['L'], b.rim['R']]) if not real else rim; eb = np.array([(np.linalg.norm((V1[fc][:, [0, 2]] * (sg, 1) - R.mean(0)) / np.maximum(R.max(0) - R.min(0), 1e-6) * 2, axis=1) < .96) for sg in (1, -1)]).any(0); fc = np.concatenate([fc[~eb], rr]); tr = _KD(len(fc)); [tr.insert(Vector((V1[i, 0], V1[i, 2], 0)), i) for i in fc.tolist()]; tr.balance()
    def surf(Q):
        o = np.zeros(len(Q))
        for i, p in enumerate(Q.tolist()):
            l = tr.find_n(Vector((p[0], p[1], 0)), 10); d = np.array([x[2] for x in l]); w = 1 / (d + .0015 * b.k) ** 2; o[i] = (w * V1[[x[1] for x in l], 1]).sum() / w.sum()
        return o
    kn = b.kd().__class__(len(V1)); [kn.insert(Vector(p), i) for i, p in enumerate(V1.tolist())]; kn.balance()
    def warp(Q):
        o = Q.copy(); k = np.flatnonzero((Q[:, 1] < cy) & (Q[:, 2] > z0 - .03 * b.k))
        if not len(k): return o
        p = Q[k][:, [0, 2]]; d = np.zeros_like(p)
        for a in range(0, len(k), 2000): x = p[a:a + 2000]; d[a:a + 2000] = ker(x[:, None] - S0[None]) @ C[:n] + np.concatenate([np.ones((len(x), 1)), x], 1) @ C[n:]
        ins = np.zeros(len(k))
        for sg in (1, -1):   # 目の内側は、ふちの中での割合をそのまま移す。まぶたを閉じた形が、どんな目の形にも合う
            x = p[:, 0] * sg; u = (x - R[:, 0].min()) / (R[:, 0].max() - R[:, 0].min()); lu, ll, nu, nl = eyl; a_, c_ = np.interp(x, *lu), np.interp(x, *ll); v = (p[:, 1] - c_) / np.maximum(a_ - c_, 1e-5); i_ = np.flatnonzero((u > .015) & (u < .985) & (v > -.12) & (v < 1.0) & (Q[k, 1] < R3 + .03 * b.k))
            if len(i_): xn = D[:, 0].min() + u[i_] * (D[:, 0].max() - D[:, 0].min()); an, cn = np.interp(xn, *nu), np.interp(xn, *nl); q2 = np.stack([sg * xn, cn + v[i_] * (an - cn)], 1); e_ = np.minimum(_sm(u[i_], .015, .06), 1 - _sm(u[i_], .94, .985))[:, None]; d[i_] = d[i_] * (1 - e_) + (q2 - p[i_]) * e_
            ec_ = np.linalg.norm((p * (sg, 1) - R.mean(0)) / np.maximum(R.max(0) - R.min(0), 1e-6) * 2, axis=1); ins = np.maximum(ins, 1 - _sm(ec_, 1.15, 1.7))
        f = _sm(cy - Q[k, 1], 0, .035 * b.k); d *= f[:, None]; o[k, 0] += d[:, 0]; o[k, 2] += d[:, 1]; mv = np.linalg.norm(d, axis=1) > 1e-5; km = k[mv]
        if len(km) and not real: nf = _sm(-nr[[kn.find(x)[1] for x in Q[km].tolist()], 1], .15, .6); nf = np.maximum(nf, ins[mv]); o[km, 1] += (surf(o[km][:, [0, 2]]) - surf(p[mv])) * f[mv] * nf
        return o
    def so_(P_): P_ = P_[np.argsort(P_[:, 0])]; return P_[:, 0], P_[:, 1]
    eyl = (so_(R[up]), so_(R[dn]), so_(D[up]), so_(D[dn])); R3 = V1[rim][:, 1].mean()
    full = lambda Q: warp(nosed(outer(Q))); hw_ = np.clip(hw * 1., 0, 1)[:, None]; k = np.flatnonzero(hw > .02); base = V.copy(); N = V.copy(); N[k] = full(V[k]); N = base + (N - base) * hw_
    if real:
        el = {}
        for sd, sg in (('L', 1), ('R', -1)):   # 目玉は、まぶたの内側にぴったり入る大きさと場所へ
            c, r0 = b.eyes_[sd]; w0_ = R[:, 0].max() - R[:, 0].min(); r1 = r0 * np.clip((D[:, 0].max() - D[:, 0].min()) / w0_, .6, 1.8); pf = V[rim] * (sg, 1, 1); pn = full(pf); cx = np.array([sg * (D[:, 0].max() + D[:, 0].min()) / 2, 0, (D[:, 1].max() + D[:, 1].min()) / 2]); dd = np.linalg.norm((pn - cx)[:, [0, 2]], axis=1); cx[1] = np.median(pn[:, 1] + np.sqrt(np.maximum((r1 * 1.03) ** 2 - np.minimum(dd, r1 * .97) ** 2, 0))); el[sd] = (cx, r1, pn, cx[1] - np.sqrt(np.maximum((r1 * 1.035) ** 2 - np.minimum(dd, r1 * .97) ** 2, 0)) - pn[:, 1])
        full0 = full
        def full(Q):   # まぶたを目玉に沿わせる
            o = full0(Q)
            for cx, r1, pn, ry in el.values():
                k = np.flatnonzero(np.linalg.norm(o - (cx - (0, r1 * .6, 0)), axis=1) < r1 * 2.2)
                if len(k): d = np.linalg.norm((o[k][:, None] - pn[None])[..., [0, 2]], axis=2); w = np.exp(-(d / (r1 * .22)) ** 2) + 1e-9; o[k, 1] += (w @ ry / w.sum(1)) * np.exp(-(d.min(1) / (r1 * .55)) ** 2)
            return o
        N[k] = full(V[k]); N = base + (N - base) * hw_; b.eyes_ = {q_: (el[q_][0], el[q_][1]) for q_ in el}; b.lash_ = {q_: (full(A), F, u_, {e: full(A + x) - full(A) for e, x in M_.items()}) for q_, (A, F, u_, M_) in b.lash_.items()}; mq = (full(V[mo]) - V[mo]).mean(0); b.teeth = {q_: ((A - V[mo].mean(0)) * (np.clip(mouth[1] * H / 2 / mw, .6, 1.6), 1, 1) + V[mo].mean(0) + mq, F, M_) for q_, (A, F, M_) in b.teeth.items()}
    em_ = np.zeros(len(V), bool); em_[np.unique(b.F[b.G >= 2])] = True; em_[np.unique(b.F[b.G < 2])] = False
    for e, q_ in list(b.M.items()):
        i = np.flatnonzero(np.abs(q_).sum(1) > 1e-7); r = np.zeros_like(q_); a_ = full(V[i] + q_[i]); r[i] = (a_ - full(V[i])) * hw_[i]
        if not real and len(i):   # とじたまぶたが、目の面より必ず手前に来るように
            for sg in (1, -1): u_ = (a_[:, 0] * sg - D[:, 0].min()) / (D[:, 0].max() - D[:, 0].min()); v_ = (a_[:, 2] - D[:, 1].min()) / (D[:, 1].max() - D[:, 1].min()); g_ = np.sin(np.pi * np.clip(u_, 0, 1)) * np.sin(np.pi * np.clip(v_, 0, 1)) ** .5 * np.clip(np.abs(r[i][:, 2]) / (.35 * (D[:, 1].max() - D[:, 1].min())), 0, 1) * ~em_[i]; r[i, 1] -= g_ * .016 * H
        b.M[e] = r
    for n_ in ('leftEye', 'rightEye'): b.J[X[n_]] = full(b.J[X[n_]][None])[0]
    if any(len(EY) == len(e_) and np.abs(EY - np.array(e_)).max() < .006 for e_ in _EX): WARN.append('目の形が、書き方の例の数字のまま。この人だけの形に変える')
    b.V = N; b.V0 = b.V1 = None; b.new(); b.shade = dict(blush=blush, lip=lip, line=line, nose=nose_color); b.lined = getattr(b, 'lined', set()) | {'face'}; return b


def _need_lines(b):
    no = {'body', 'face'} - getattr(b, 'lined', set())
    if no: raise ValueError(f'「{b.name}」の形の線がない: ' + ' '.join(x + '_lines' for x in sorted(no)) + '。用意された体や顔は使えない。作る人に合わせて、輪郭・目・鼻・口・体の幅を数字で書く(書き方 人)')

_EX = ([(.088,.430),(.112,.468),(.165,.486),(.222,.478),(.262,.450),(.225,.418),(.165,.404),(.112,.412)], [(.100,.335),(.118,.402),(.175,.446),(.245,.436),(.292,.380),(.286,.318),(.235,.268),(.165,.262),(.118,.292)])
def _body_new(name='体', sex='female', height=None, skin=None, inner='#f4f2f0', at=(0, 0, 0), rot=0, style='anime', age=25, race='asian', beard=0., makeup=None, **k):
    """人を始める。このあと body_lines と face_lines で、形を全部書く"""
    if k: raise ValueError('body に ' + ' '.join(k) + ' は書けない。体の形は body_lines、顔の形は face_lines に線で書く(書き方 人)')
    return body(name, sex, height=height, skin=skin, inner=inner, at=at, rot=rot, style=style, age=age, race=race, beard=beard, makeup=makeup)
def _gone(n, w):
    def f(*a, **k): raise ValueError(f'{n} はなくなった。{w}')
    return f
_LINES = dict(body=_body_new, body_lines=body_lines, face_lines=face_lines, face=_gone('face', '顔の形は face_lines に線で書く。細かい直しは sculpt'), human=_gone('human', '人は body → body_lines → face_lines で、形から作る'), anime=_gone('anime', '人は body → body_lines → face_lines で、形から作る'), human_faces=_gone('human_faces', '顔の形は face_lines に線で書く'), animal=_gone('animal', '4本足の生き物は creature に寸法を書いて作る'))
