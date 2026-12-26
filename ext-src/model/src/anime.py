# ---- アニメ調の人 ----
def _toon(color, key=None):
    c = _hex(color); k = 'toon' + ''.join('%02x' % int(x * 255) for x in c)
    if k in _M: return _M[k]
    m = bpy.data.materials.new(k); p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); p.inputs['Base Color'].default_value = (*_lin(c), 1); p.inputs['Roughness'].default_value = .9; m['size'] = 1.; m['grain'] = 0; _M[k] = m; return m


def _curve(xs, ys, x):   # なめらかな折れ線
    xs, ys = np.array(xs, float), np.array(ys, float); i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2); h = xs[1:] - xs[:-1]; d = (ys[1:] - ys[:-1]) / h; m = np.concatenate([[d[0]], np.where(d[1:] * d[:-1] > 0, 2 * d[1:] * d[:-1] / (d[1:] + d[:-1] + 1e-12), 0), [d[-1]]])
    t = (x - xs[i]) / h[i]; return ys[i] * (1 + 2 * t) * (1 - t) ** 2 + h[i] * m[i] * t * (1 - t) ** 2 + ys[i + 1] * t * t * (3 - 2 * t) + h[i] * m[i + 1] * t * t * (t - 1)


_HY = [-1, -.97, -.88, -.74, -.55, -.34, -.1, .2, .5, .78, .93, 1]
def _hw(y): return _curve(_HY, [0, .15, .31, .5, .68, .79, .85, .87, .81, .59, .35, 0], y)
def _hf(y): return _curve(_HY, [.5, .58, .66, .71, .74, .76, .775, .80, .75, .54, .32, 0], y)
def _hbk(y): return _curve(_HY, [-.5, -.42, -.24, .06, .42, .70, .88, .95, .88, .62, .36, 0], y)


def _hs(a, y, off=0., hang=-.2):
    """頭の表面。a=向き(0が正面)、y=高さ-1〜1"""
    q = np.maximum(y, hang); w, f, b = _hw(q), _hf(q), _hbk(q); c = np.cos(a); return np.stack([(w + off) * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .92, y + off * np.clip(y, 0, 1), np.where(c > 0, (f + off) * np.abs(c) ** .82, -(b + off) * np.abs(c) ** .9)], -1)


def _face_tex(skin, eye, brow, expr, sex, n, lash='#2a1c22'):
    Y, X = np.mgrid[0:n, 0:n].astype(np.float32); X = (X + .5) / n * 2 - 1; Y = (Y + .5) / n * 2 - 1; px = 2.2 / n; im = np.ones((n, n, 3), np.float32) * skin
    def fill(d, col, a=1.):   # d>0 が内側（単位は顔の座標）
        nonlocal im
        k = (np.clip(d / px + .5, 0, 1) * a)[..., None]; im = im * (1 - k) + np.asarray(col, np.float32) * k
    ell = lambda x, y, cx, cy, rx, ry: (1 - np.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)) * min(rx, ry)
    male = sex == 'male'; lk = _hex(lash); e = _hex(eye); bc = _hex(brow) * .75; red = np.array([.96, .45, .42])
    soft = lambda cx, cy, rx, ry: np.clip(1 - ((np.abs(X) - cx) / rx) ** 2 - ((Y - cy) / ry) ** 2, 0, 1)
    b = soft(.44, -.44, .2, .1)[..., None] * (.18 if male else .42); im = im * (1 - b) + red * b   # ほお
    EX, EY = .365, -.145; W, H = (.2, .165) if male else (.208, .232); H *= {'surprise': 1.12, 'smile': .96, 'angry': .86, 'sad': .92}.get(expr, 1)
    for s in (-1, 1):
        x = (X * s - EX) / W; y = (Y - EY) / H; closed = expr in ('sleep', 'laugh') or (expr == 'wink' and s == 1); xx = np.clip(x, -1, 1)
        tilt = {'angry': .28, 'sad': -.22}.get(expr, 0) + (.1 if male else .02)   # つり目・たれ目
        if closed:
            g = (.18 - .5 * xx ** 2) if expr != 'sleep' else (-.42 + .42 * xx ** 2); th = .075 * (1 - np.abs(xx) ** 3) + .035; fill(np.minimum((th - np.abs(y - g)) * H, (1.02 - np.abs(x)) * W), lk)
        else:
            up = .92 * (1 - np.abs(xx + .08) ** 2.7 / 1.23) + tilt * xx - .06; lo = -.9 * (1 - np.abs(xx - .06) ** 2.6 / 1.17) + tilt * .5 * xx; ins = np.minimum(np.minimum(up - y, y - lo) * H, (1 - np.abs(x)) * W)
            fill(ins, [.985, .985, 1.]); ix, iy, rx, ry = -.03, .0, (.62 if not male else .54), (.86 if not male else .8); I = np.minimum(ell(x, y, ix, iy, rx, ry) * min(W, H), ins); t = np.clip((y - iy) / ry * .5 + .5, 0, 1)[..., None]
            col = e * (1 - t) * 1.25 + e * .42 * t + (1 - t) ** 3 * .28; fill(I, e * .3); fill(np.minimum(ell(x, y, ix, iy, rx * .9, ry * .92) * min(W, H), ins), np.clip(col, 0, 1)); fill(np.minimum(ell(x, y, ix, iy + .06, rx * .42, ry * .46) * min(W, H), ins), e * .16)
            fill(np.minimum(np.minimum(ell(x, y, ix, iy - .16, rx * .74, ry * .68), -ell(x, y, ix, iy + .08, rx * .74, ry * .68)) * min(W, H), ins), np.clip(e * 1.35 + .22, 0, 1), .75)
            sh = np.clip((y - up + .42) / .3, 0, 1) * (ins > 0) * .34; im = im * (1 - sh[..., None]) + im * np.array([.55, .55, .75]) * sh[..., None]   # まぶたの影
            fill(np.minimum(ell(x * s, y, ix * s - .24, .4, .2, .23) * min(W, H), ins + .004), [1, 1, 1]); fill(np.minimum(ell(x * s, y, ix * s + .24, -.4, .1, .12) * min(W, H), ins), [1, 1, 1], .95)
            tk = (.1 + .13 * np.clip((x + 1) / 2, 0, 1)) * (.7 if male else 1); xo = 1.16 if not male else 1.08; up2 = .92 * (1 - np.abs(np.clip(x, -1.05, 1.0) + .08) ** 2.7 / 1.23) + tilt * x - .06; wing = np.clip(x - .86, 0, 1) * 1.1   # 上のまつ毛
            fill(np.minimum(np.minimum(y - up2 + .05 - wing * .6, up2 + tk + wing * .55 - y) * H, np.minimum(xo - x, x + 1.03) * W), lk)
            if not male:
                for q0, ln in ((.98, .34), (.8, .3)): fill(np.minimum((.05 * (1 - np.clip((x - q0) / ln, 0, 1)) - np.abs(y - (.42 + (q0 - .8) * -1.3) - (x - q0) * .75)) * H, np.minimum(x - q0, q0 + ln - x) * W), lk)
            fill(np.minimum((.035 - np.abs(y - lo + .02)) * H, np.minimum(1.0 - x, x - .05) * W), lk * .6 + skin * .4); fill(np.minimum((.028 - np.abs(y - up2 - tk - .17)) * H, np.minimum(.8 - x, x + .72) * W), skin * [.72, .5, .48])
        bu = {'angry': (-.2, .42), 'sad': (.08, -.4), 'surprise': (.3, 0)}.get(expr, (0, .04)); by = 1.62 + bu[0] + .3 * (1 - xx ** 2) - .3 + bu[1] * xx; fill(np.minimum(((.1 if male else .062) * (1 - .55 * np.clip((x + .9) / 1.9, 0, 1)) - np.abs(y * H / .215 - by)) * .215, (1.0 - np.abs(x - .02)) * W), bc)
    fill(ell(X, Y, .012, -.47, .016, .011), skin * [.8, .55, .52])   # 鼻
    mx, my = X / .15, Y + .69; dk = np.array([.55, .2, .2])
    if expr in ('laugh', 'surprise', 'smile_open'):
        w = {'surprise': .5}.get(expr, 1.); t = my - .035; u = X / (.135 * w); top = .03 * u ** 2 if expr != 'surprise' else .045 * np.sqrt(np.clip(1 - u ** 2, 0, 1)); bot = -.125 * np.sqrt(np.clip(1 - u ** 2, 0, 1)) + .03 * u ** 2; d = np.minimum(np.minimum(top - t, t - bot), (1 - np.abs(u)) * .13); fill(d + .009, dk * .7); fill(d, [.72, .2, .22]); fill(np.minimum(ell(X, t, 0, -.12, .085 * w, .05), d), [.95, .5, .5])
        if expr != 'surprise': fill(np.minimum(np.minimum(t - top + .022, top - t), d), [1, 1, 1])
    else:
        g = {'neutral': .012, 'smile': .034, 'wink': .034, 'sad': -.026, 'angry': -.022, 'sleep': .015}.get(expr, .02); c = g * np.clip(mx, -1, 1) ** 2; fill(np.minimum(.0065 * (1.25 - np.abs(mx) * .6) - np.abs(my - c), (1 - np.abs(mx)) * .1), dk)
    return np.clip(im, 0, 1)


AHAIR = {'short': ('mid', -.45, -.55, None), 'boy': ('spiky', -.3, -.62, None), 'messy': ('spiky', -.5, -.85, None), 'bob': ('mid', -.95, -1.05, None), 'medium': ('mid', -1.5, -1.9, None), 'long': ('mid', -2.1, -4.6, None), 'wavy': ('part', -2.3, -4.0, None), 'hime': ('flat', -1.05, -5.0, None), 'twintails': ('mid', -1.0, -.5, 'twin'), 'ponytail': ('part', -1.0, -.5, 'pony'), 'bun': ('mid', -.95, -.5, 'bun')}


def _anime_head(name, style, hc, eye, expr, sex, skin, M, sc, seed, extras, n, push=lambda X: X):
    """M: 頭の座標 → Blender座標"""
    q = _RNG(seed + 11); out = []; A = np.concatenate([np.linspace(-math.pi, -1.25, 9)[:-1], np.linspace(-1.25, 1.25, 41), np.linspace(1.25, math.pi, 9)[1:]]); yy = np.concatenate([[-1.], np.linspace(-.985, .9, 52), [.95, .985, 1.]]); a, y = np.meshgrid(A, yy); S = _hs(a, y, 0, -2); x_, y_ = S[..., 0], S[..., 1]
    nose = .085 * np.exp(-(x_ / .05) ** 2) * np.clip(np.interp(y_, [-.6, -.485, -.45, -.12], [0, .45, 1, .0]), 0, 1) ** 1.3; S[..., 2] += (nose - .035 * np.exp(-((np.abs(x_) - .36) / .2) ** 2 - ((y_ + .14) / .22) ** 2) + .012 * np.exp(-(x_ / .12) ** 2 - ((y_ + .7) / .06) ** 2)) * (np.cos(a) > 0)
    R, C = a.shape; idx = np.arange(R * C).reshape(R, C); F = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4); V = S.reshape(-1, 3); fr = (np.abs(a[:-1, :-1]) < 1.24) & (np.abs(a[:-1, 1:]) < 1.24); fr = fr.reshape(-1); UV = V[F][:, :, :2] * .5 + .5; UV[~fr] = .004
    tex = _face_tex(skin, eye, hc * 1. if hc.mean() < .75 else hc * .8, expr, sex, n); key = f'toonface{len(_M)}'; fm = _matimg(key, tex.astype(np.float32), rough=.9); out.append((name + '_顔', V, F, fm, UV))
    for s in (1, -1):   # 耳
        t = np.linspace(0, 2 * math.pi, 13)[:-1]; rg = []
        for k_, d in ((0, .0), (.75, .05), (1, .1), (.6, .07), (.0, .045)): rg.append(np.stack([s * (.79 + d * 1.1 + .02 * np.sin(t)), -.2 + .17 * k_ * np.sin(t) * 1.15, -.08 + .1 * k_ * np.cos(t) - d * .8], 1))
        E = np.concatenate(rg); f = [[r * 12 + i, r * 12 + (i + 1) % 12, (r + 1) * 12 + (i + 1) % 12, (r + 1) * 12 + i] for r in range(4) for i in range(12)]; out.append((name + f'_耳{s}', E, np.array(f)[:, ::s], _toon(skin), None))
    if style == 'bald': return _anime_put(out, M)
    m = 256; v, u = np.mgrid[0:m, 0:m].astype(np.float32) / m; g = np.interp(v, [0, .12, .3, .5, 1], [.8, .92, 1, 1.0, 1.1])[..., None]; H = hc * g; z = .2 + .022 * np.abs((u * 5) % 1 - .5) * 2; band = np.clip((.028 - np.abs(v - z)) * m / 3, 0, 1) * (np.sin(u * 40) > -.75); hi = np.clip(hc * 1.12 + .26, 0, 1); H = H * (1 - band[..., None] * .75) + hi * band[..., None] * .75; ln = np.clip((.02 - np.abs((u * 3 + .5) % 1 - .5)) * 60, 0, 1)[..., None] * .18; H = H * (1 - ln)
    hm = _matimg(f'toonhair{len(_M)}', np.clip(H, 0, 1).astype(np.float32), rough=.9)
    sec = np.array([[-1, 0], [-.55, .62], [0, .85], [.55, .62], [1, 0], [0, -.4]])
    def lock(L, N, W, T=.3, vv=None, name_='毛'):
        """1本の束。L=中心線 N=外向き W=幅"""
        k = len(L); s = np.linspace(0, 1, k); t = _norm(np.gradient(L, axis=0)); N = _norm(N - t * (N * t).sum(1, keepdims=True)); B = np.cross(t, N); p = np.minimum(1, .6 + s * 2.5) * np.clip(1 - s ** 3.4, 0, 1) ** .85; w = W / 2 * p; X = L[:, None] + B[:, None] * (sec[None, :, 0:1] * w[:, None, None]) + N[:, None] * (sec[None, :, 1:2] * w[:, None, None] * T * 2); X = X.reshape(-1, 3); vv = s if vv is None else vv; F, U = [], []
        for i in range(k - 1):
            for j in range(6):
                j2 = (j + 1) % 6; F.append([i * 6 + j, i * 6 + j2, i * 6 + 6 + j2, i * 6 + 6 + j]); uu = (j / 4 if j < 5 else .5, j2 / 4 if 0 < j2 < 5 else (0 if j2 == 0 else .5)); U.append([[uu[0], vv[i]], [uu[1], vv[i]], [uu[1], vv[i + 1]], [uu[0], vv[i + 1]]])
        out.append((f'{name}_{name_}{len(out)}', X, np.array(F), hm, np.array(U) * .98 + .01))
    vy = lambda y, yt: np.where(y > -1, (1.1 - y) / 2.1 * .5, .5 + (-1 - y) / max(.01, -1 - min(yt, -1.01)) * .5)
    def strip(a0, a1, yt, W, off, k=None, flare=0., wave=0., y0=.985):
        k = k or (17 if yt > -1.2 else 26); s = np.linspace(0, 1, 60); y = y0 - (y0 - yt) * s ** 1.75; aa = a0 + (a1 - a0) * s; P = _hs(aa, y, off * np.minimum(1, .35 + s * 3)); down = np.clip((-.2 - y) / 2, 0, 3); rad = _norm(P * [1, 0, 1] + 1e-9); P = P + rad * (flare * down - .1 * down * (yt < -1.2))[:, None]
        if wave: P += np.stack([np.cos(aa), 0 * aa, -np.sin(aa)], 1) * (np.sin(down * 4.2 + a0 * 7) * wave * np.minimum(1, down * 1.5))[:, None] + rad * (np.cos(down * 4.2 + a0 * 7) * wave * .5 * np.minimum(1, down))[:, None]
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); e = np.linspace(0, d[-1], k); L = np.stack([np.interp(e, d, P[:, i]) for i in range(3)], 1); L = push(L) if yt < -1 else L; N = _norm(L * [1, .9, 1] * np.where(L[:, 1:2] > -.1, 1, [1, 0, 1]) + 1e-9); lock(L, N, W, .24, vy(L[:, 1], yt))
    bang, sd, bk, ex = AHAIR[style]; wv = .11 if style == 'wavy' else 0.
    cap = [i for i, f in enumerate(F) if True]; cy = np.interp(np.abs(a), [0, .7, 1.05, 1.5, 2.1, math.pi], [.62, .5, .1, -.1, -.75, -.8]); Sc = _hs(a, np.maximum(y, cy), .055); ok = (y > cy - .08); Fk = F[ok.reshape(-1)[F].any(1)]; out.append((name + '_頭髪', Sc.reshape(-1, 3), Fk, hm, np.stack([np.full(Fk.shape, .5), (1.1 - Sc.reshape(-1, 3)[Fk][..., 1]) / 2.1 * .5], -1)))
    up = ex is not None
    nb = 15; al = np.linspace(1.35, 2 * math.pi - 1.35, nb)   # 後ろ
    for r, (o, sh) in enumerate(((.075, 0), (.12, .5))):
        for i, z0 in enumerate(al + sh * (al[1] - al[0])):
            if z0 > al[-1]: continue
            strip(z0, z0 + q.uniform(-.06, .06) * (1 if bk > -1.2 else .5), bk * q.uniform(.9, 1.06) - (0 if r else .04), .46 if bk > -1.2 else .5, o, flare=.1 if bk > -1.2 else .03, wave=wv)
    if not up or True:   # 横
        for s in (1, -1):
            strip(s * .95, s * 1.12, sd, .33, .11, flare=-.02, wave=wv); strip(s * 1.3, s * 1.36, sd * .92, .4, .1, wave=wv); strip(s * 1.1, s * 1.24, sd * 1.05 if sd < -.6 else sd - .15, .3, .14, wave=wv)
    B = {'mid': [(-.8, -.95, -.3), (-.55, -.62, .0), (-.3, -.3, .06), (-.06, .02, -.03), (.2, .26, .07), (.46, .55, .02), (.75, .9, -.26)], 'spiky': [(-.8, -1.0, -.25), (-.55, -.78, .02), (-.3, -.48, .1), (-.05, -.2, .02), (.2, .06, .12), (.42, .36, .0), (.65, .72, .06), (.82, 1.0, -.22)], 'part': [(.2, -.95, -.42), (.18, -.72, .0), (.2, -.45, .16), (.26, .72, .02), (.28, 1.0, -.4), (.24, .5, .2), (.1, -.2, .32)], 'flat': [(z0, z0, .1) for z0 in np.linspace(-.85, .85, 9)]}[bang]
    for r, (o, dy) in enumerate(((.1, 0), (.145, .06))):
        for i, (a0, a1, yt) in enumerate(B):
            if r and i % 2: continue
            strip(a0 * .8, a1 + q.uniform(-.03, .03), yt + dy + q.uniform(-.03, .03), .36 if bang != 'flat' else .27, o, 14)
    def tail(P0, d0, ln, W, k=18, cnt=9, spread=.14):
        for i in range(cnt):
            ph = 2 * math.pi * i / cnt; d = _norm(np.array(d0, float)); e1 = _norm(np.cross(d, [0, 1, .3])); e2 = np.cross(d, e1); r_ = (e1 * math.cos(ph) + e2 * math.sin(ph)) * (0 if i == 0 else 1); p = np.array(P0, float) + r_ * .05; L = [p]; dd = _norm(d + r_ * .5)
            for j in range(k - 1): dd = _norm(dd + np.array([0, -.2, 0]) - r_ * .055); L.append(L[-1] + dd * ln / k * q.uniform(.95, 1.03) + r_ * spread * .12 * max(0, 1 - j / 5))
            L = push(np.array(L)); N = np.repeat((r_ if i else np.cross(d, [1, 0, 0]))[None], k, 0) + 1e-6; lock(L, N, W, .34, np.linspace(.12, 1, k))
    rb = _toon(extras.get('ribbon', '#d8475a')) if isinstance(extras, dict) else _toon('#d8475a')
    def ribbon(c, s=1., n_=(0, 0, 1)):
        n_ = _norm(np.array(n_, float)); r_ = _norm(np.cross([0, 1, 0], n_)); u_ = np.cross(n_, r_)
        for g_ in (1, -1):
            pr = [(0, .05, .05), (.12, .13, .1), (.3, .2, .12), (.42, .17, .07), (.44, .0, .0)]; X = np.array([c + r_ * g_ * a_ * s + u_ * (h_ * math.sin(t) + a_ * .12) * s + n_ * d_ * math.cos(t) * s for a_, h_, d_ in pr for t in np.linspace(0, 2 * math.pi, 11)[:-1]]); f = np.array([[r * 10 + i, r * 10 + (i + 1) % 10, r * 10 + 10 + (i + 1) % 10, r * 10 + 10 + i] for r in range(4) for i in range(10)]); out.append((f'{name}_リボン{len(out)}', X, f[:, ::-g_], rb, None))
            X = np.array([c + (r_ * g_ * (.04 + .2 * t) - u_ * (.05 + .38 * t) + n_ * .03) * s + r_ * w * (.05 + .05 * t) * s + n_ * z_ * s for t in (0, .5, 1) for w, z_ in ((-1, 0), (1, 0), (1, -.02), (-1, -.02))]); f = np.array([[r * 4 + i, r * 4 + (i + 1) % 4, r * 4 + 4 + (i + 1) % 4, r * 4 + 4 + i] for r in range(2) for i in range(4)] + [[8, 9, 10, 11]]); out.append((f'{name}_リボン{len(out)}', X, f, rb, None))
    if ex == 'twin':
        for s in (1, -1): c = np.array([s * .82, .42, -.42]); tail(c, (s * 1., .28, -.12), 4.4, .5); ribbon(c + [s * .06, .06, .1], .8, (s, .1, .6))
    if ex == 'pony': c = np.array([0, .55, -.98]); tail(c, (0, .5, -1), 4.2, .52, cnt=11); ribbon(c + [0, .05, -.03], .9, (0, .2, -1))
    if ex == 'bun':
        c = np.array([0, .72, -.95]); a2, b2 = np.meshgrid(np.linspace(0, 2 * math.pi, 21), np.linspace(-math.pi / 2, math.pi / 2, 13)); rr = .42 * (1 + .05 * np.sin(a2 * 4 + b2 * 5)); X = np.stack([rr * np.cos(b2) * np.cos(a2), rr * np.sin(b2) * .85, rr * np.cos(b2) * np.sin(a2)], -1).reshape(-1, 3) + c; ii = np.arange(13 * 21).reshape(13, 21); f = np.stack([ii[:-1, :-1], ii[1:, :-1], ii[1:, 1:], ii[:-1, 1:]], -1).reshape(-1, 4); out.append((name + '_おだんご', X, f, hm, np.stack([np.repeat((f % 21 / 21.)[..., None], 1, 2)[..., 0], np.clip(f // 21 / 13., 0, 1) * .4 + .08], -1)))
    ex_ = set(extras or ())
    if 'cat_ears' in ex_ or 'dog_ears' in ex_:
        for s in (1, -1):
            c = np.array([s * .5, .86, -.05]); tipd = np.array([s * .2, .62, 0]) if 'cat_ears' in ex_ else np.array([s * .55, -.05, .05])
            for k_, (sz, mt, fz) in enumerate(((1, hm, 0), (.62, _toon('#f3b5b5'), .055))):
                ring = [c + np.array([math.cos(t) * .26 * sz, math.sin(t) * .06 * sz + .02 * k_, math.sin(t) * .1 * sz + fz + .02]) for t in np.linspace(0, 2 * math.pi, 13)[:-1]]; mid = [c + tipd * .5 * (sz if k_ else 1) + (p - c) * .72 for p in ring]; X = np.array(ring + mid + [c + tipd * sz + [0, 0, fz * .5]]); f = [[i, (i + 1) % 12, 12 + (i + 1) % 12, 12 + i] for i in range(12)] + [[12 + i, 12 + (i + 1) % 12, 24, 12 + i] for i in range(12)]; f = np.array(f)[:, ::-1] if False else np.array(f); f[12:, 3] = f[12:, 0]; out.append((f'{name}_けも耳{len(out)}', X, f, mt, np.full((24, 4, 2), .4) if mt is hm else None))
    if 'neck_ribbon' in ex_: ribbon(push(np.array([[0, -1.72, .62]]))[0] + [0, 0, .06], .95, (0, .25, 1))
    if 'ribbon' in ex_ and ex is None: ribbon(np.array([0, 1.06, -.2]), 1.25, (0, .1, 1))
    if 'glasses' in ex_:
        gm = _toon('#33303a')
        for s in (1, -1):
            t = np.linspace(0, 2 * math.pi, 25)[:-1]; X = []
            for tt in t: p = np.array([s * .37 + .255 * math.cos(tt), -.16 + .235 * math.sin(tt), .86 - .12 * (.37 + s * .255 * math.cos(tt)) ** 2]); X += [p + np.array([math.cos(tt) * r_, math.sin(tt) * r_, z_]) for r_, z_ in ((0, .012), (.013, 0), (0, -.012), (-.013, 0))]
            f = [[i * 4 + j, i * 4 + (j + 1) % 4, (i + 1) % 24 * 4 + (j + 1) % 4, (i + 1) % 24 * 4 + j] for i in range(24) for j in range(4)]; out.append((f'{name}_めがね{s}', np.array(X), np.array(f)[:, ::-1], gm, None))
    return _anime_put(out, M)


def _anime_put(out, M):
    r = []
    for nm, V, F, m, UV in out:
        X = M(V); F = np.asarray(F); c = X[np.unique(F)].mean(0); me = _raw(nm, X, F, m, UV); r.append(_add(nm, me))
        if '_顔' in nm or '_頭髪' in nm: continue
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return r


def anime(name='人', sex='female', age=17, hair='long', hair_color='#e8b04a', eyes='#3f8fd6', expression='smile', pose='stand', skin='#fbe0d0', height=None, extras=(), clothes=None, **k):
    """アニメ調の人"""
    return human(name, sex, age, height, k.pop('weight', .36), k.pop('muscle', .42 if sex != 'male' else .5), 'asian', skin, None, k.pop('seed', 0), expression, pose, hair, hair_color, eyes, 0, clothes, k.pop('shoes', '#4a3a36'), k.pop('at', (0, 0, 0)), k.pop('rot', 0), k.pop('detail', 1), style='anime', extras=extras)


# ---- 粘土（丸い部品をなめらかにつなぐ）と動物 ----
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


ANIMALS = {  # 肩の高さ, 体の長さ, 胸, 腰, 首(長さ, 角度), 頭, 鼻先(長さ, 太さ), 耳, 脚の太さ, 尾(長さ, 太さ, 上向き), 色(体, 腹, 差し色), 毛
    'dog': (.52, .62, .135, .10, (.2, 52), .092, (.115, .042), 'flop', .036, (.3, .026, 50), ('#b9793f', '#ead9bd', '#8a5428'), .03), 'shiba': (.39, .42, .115, .09, (.14, 58), .092, (.075, .036), 'point', .029, (.24, .045, 115), ('#c97f3d', '#f4eadb', '#c97f3d'), .024),
    'wolf': (.72, .82, .17, .12, (.24, 38), .11, (.15, .045), 'point', .042, (.42, .05, -25), ('#6d6a66', '#c9c3b8', '#3d3b3a'), .05), 'fox': (.38, .5, .09, .07, (.14, 42), .075, (.1, .026), 'big', .021, (.42, .062, -12), ('#c4622a', '#f1ebe0', '#2b2220'), .032),
    'cat': (.26, .34, .068, .062, (.09, 48), .062, (.022, .026), 'point', .018, (.3, .015, 40), ('#8d8579', '#e4ddd0', '#4c463f'), .014), 'rabbit': (.17, .24, .066, .078, (.05, 55), .05, (.022, .024), 'long', .017, (.03, .03, 40), ('#b8a48c', '#efe7db', '#8f7b64'), .02),
    'horse': (1.5, 1.45, .3, .27, (.75, 50), .15, (.4, .085), 'small', .062, (.75, .06, -70), ('#7a4a2b', '#7a4a2b', '#1f1512'), 0), 'deer': (.98, .95, .185, .15, (.5, 60), .098, (.17, .042), 'leaf', .032, (.12, .035, -30), ('#a1713f', '#e9dcc4', '#6b4a2a'), 0),
    'cow': (1.35, 1.6, .37, .36, (.38, 22), .17, (.28, .12), 'side', .082, (.8, .025, -80), ('#f1ede6', '#f1ede6', '#241f1d'), 0), 'pig': (.62, .95, .24, .24, (.1, 10), .15, (.15, .068), 'tri', .055, (.12, .014, 60), ('#e5aa9e', '#efbdb2', '#cf8c81'), 0),
    'bear': (.98, 1.15, .31, .31, (.24, 16), .17, (.17, .075), 'round', .1, (.06, .05, -20), ('#54382a', '#6b4a37', '#3a261c'), .06), 'sheep': (.7, .8, .24, .23, (.2, 45), .095, (.13, .05), 'side', .035, (.12, .05, -50), ('#eee8dc', '#eee8dc', '#332c29'), .075), 'lion': (1.0, 1.25, .24, .19, (.32, 32), .15, (.17, .075), 'round', .066, (.8, .024, -40), ('#c1955a', '#e6cfa4', '#7b4a22'), .03)}


def _animal(name='犬', kind='dog', size=None, color=None, belly=None, accent=None, pose='stand', pattern=None, fur=None, eye=None, style='real', at=(0, 0, 0), rot=0, fat=1., seed=0, collar=None, res=None):
    """4本足の動物。size=肩の高さ。pattern: spots stripes patches None"""
    if kind not in ANIMALS: raise ValueError(f'動物「{kind}」はありません。使えるのは ' + ' '.join(ANIMALS) + '。ほかの生き物は clay で作れます')
    H, Ln, rc, rw, (nl, na), hr, (sl, sr), ear, lr, (tl, tr, ta), (c0, c1, c2), fr = ANIMALS[kind]; c0, c1, c2 = color or c0, belly or (c1 if not color else '#' + ''.join('%02x' % int(min(1, x * .5 + .5) * 255) for x in _hex(color))), accent or (c2 if not color else '#' + ''.join('%02x' % int(x * .55 * 255) for x in _hex(color))); fur = fr if fur is None else fur; toon = style == 'anime'; k = (size or H) / H
    if toon: hr *= 1.28; sl *= .8
    V3 = lambda *a: np.array(a, float); f = fat; hoof = kind in ('horse', 'deer', 'cow', 'pig', 'sheep'); top = H - rc * .15; sh = V3(0, -Ln / 2, top); hp = V3(0, Ln / 2, top - (rc - rw) * .1); sit = pose == 'sit'
    if sit: hp = V3(0, Ln * .22, rw * 1.25 + lr); sh = V3(0, -Ln * .24, H * .98)
    B = [(sh - V3(0, 0, rc * .45), rc * f, (sh + hp) / 2 - V3(0, 0, rc * .5), (rc * .55 + rw * .45) * f, c0), ((sh + hp) / 2 - V3(0, 0, rc * .5), (rc * .55 + rw * .45) * f, hp - V3(0, 0, rw * .5), rw * 1.02 * f, c0), (sh + V3(0, .04 * H, -rc * .92), rc * .62 * f, (sh * .45 + hp * .55) - V3(0, 0, rc * .98), rw * .55 * f, c1)]
    a = math.radians(na + (12 if sit else 0)); nb_ = sh + V3(0, -rc * .35, -rc * .1); hd = nb_ + V3(0, -math.cos(a), math.sin(a)) * (nl + hr * .55); nr = hr * (.8 if not hoof else .72); B += [(nb_, max(rc * .66, nr) * (1.0 if kind != 'cow' else 1.1), hd + V3(0, hr * .35, -hr * .3), nr, c0), (nb_ + V3(0, -rc * .25, -rc * .5), rc * .5, hd + V3(0, 0, -hr * .65), nr * .55, c1)]
    dr = V3(0, -1, -.16 if not hoof else -.62); dr = _norm(dr); sn = hd + dr * (hr * .72 + sl); B += [(hd, hr, hd + V3(0, -hr * .12, hr * .05), hr * .98, c0), (hd + dr * hr * .5 - V3(0, 0, hr * .18), max(sr * 1.35, hr * .52), sn, sr, c1 if kind in ('shiba', 'fox', 'wolf', 'dog', 'cat', 'rabbit', 'bear', 'lion') else c0), (hd + dr * hr * .45 - V3(0, 0, hr * .42), sr * .95, sn - V3(0, -sl * .18, sr * .75), sr * .62, c1)]
    for s in (1, -1):
        if kind not in ('horse', 'cow', 'pig', 'deer'): B.append((hd + V3(s * hr * .5, -hr * .3, -hr * .38), hr * .5, hd + V3(s * hr * .4, -hr * .55, -hr * .45), hr * .38, c1))
        B.append((sn - dr * sr * .3 + V3(s * sr * .42, 0, -sr * .28), sr * .68, sn - dr * sr * .8 + V3(s * sr * .5, 0, -sr * .35), sr * .62, c1 if not hoof else c0))
    ph = {'walk': (24, -20, -22, 20), 'run': (46, 38, -46, -38)}.get(pose, (0, 0, 0, 0)); foot = c2 if kind in ('fox', 'horse', 'sheep', 'deer') else c1 if kind in ('shiba',) else c0; wx = rc * .56
    for i, (s, fb) in enumerate(((1, 0), (-1, 0), (1, 1), (-1, 1))):
        t = math.radians(ph[i]); rt = lambda v, an: V3(v[0], v[1] * math.cos(an) - v[2] * math.sin(an), v[1] * math.sin(an) + v[2] * math.cos(an)); zt = H - rc * .7
        if not fb:
            p0 = V3(s * wx, sh[1] + rc * .1, sh[2] - rc * .75); ln1, ln2 = p0[2] * .47, p0[2] * .45; bend = max(0, -ph[i]) * .012 + (.9 if pose == 'run' and s > 0 else 0); p1 = p0 + rt(V3(0, ln1 * .1, -ln1), -t); p2 = p1 + rt(V3(0, -ln2 * .04, -ln2), -t + bend); B += [(p0, lr * 2.1, p1, lr * 1.15, c0), (p1, lr * 1.12, p2, lr * .82, foot)]
        elif sit:
            p0 = hp + V3(s * rw * .75, 0, -rw * .1); p1 = V3(s * rw * 1.15, hp[1] - Ln * .3, rw * 1.15); p2 = V3(s * rw * 1.1, hp[1] + rw * .1, lr * 1.2); B += [(p0, rw * .75, p1, lr * 1.7, c0), (p1, lr * 1.5, p2, lr, foot)]; p2 = p2 + V3(0, -rw * .9, 0); B.append((V3(s * rw * 1.1, hp[1] + rw * .1, lr * 1.0), lr, p2, lr * .9, foot))
        else:
            p0 = V3(s * wx * .95, hp[1] - rw * .1, hp[2] - rw * .6); q0 = p0[2]; p1 = p0 + rt(V3(0, -q0 * .1, -q0 * .38), -t); p15 = p1 + rt(V3(0, q0 * .24, -q0 * .27), -t); p2 = p15 + rt(V3(0, -q0 * .06, -q0 * .3), -t * .6); B += [(p0, lr * 2.9, p1, lr * 1.75, c0), (p1, lr * 1.6, p15, lr * .95, c0), (p15, lr * .92, p2, lr * .8, foot)]
        if pose == 'stand' or (sit and not fb): p2[2] = lr * .8
        if not (sit and fb): B.append((p2 + V3(0, lr * .1, 0), lr * .95, p2 + V3(0, -lr * (1.15 if not hoof else .3), -lr * .1), lr * (.9 if not hoof else 1.0), foot if not hoof else '#2b2320'))
    b0 = hp + V3(0, rw * .75, rw * .15); an = math.radians(ta if not sit else min(ta, 20)); pts = [b0]; seg = 7; cu = {'shiba': 34, 'pig': 60, 'dog': 9, 'cat': 14}.get(kind, 4)
    for i in range(seg): pts.append(pts[-1] + V3(0, math.cos(an), math.sin(an)) * tl / seg); an += math.radians(cu)
    for i in range(seg): w1, w2 = (math.sin(math.pi * min(1, .25 + .75 * j / seg)) ** .6 if kind in ('fox', 'wolf', 'shiba', 'horse') else 1 - .45 * j / seg for j in (i, i + 1)); B.append((pts[i], max(tr * w1, tr * .35), pts[i + 1], max(tr * w2, tr * .35), c1 if kind == 'fox' and i >= seg - 2 else c2 if kind in ('horse', 'lion') and (kind == 'horse' or i == seg - 1) else c0))
    if kind == 'lion': B += [(nb_ + V3(0, -.02, .02), rc * 1.25, hd + V3(0, hr * .6, 0), hr * 1.6, c2), (hd + V3(0, hr * .55, hr * .2), hr * 1.45, hd + V3(0, hr * .5, -hr * .8), hr * 1.35, c2)]
    if kind == 'horse': B += [(nb_ + (hd - nb_) * t_ + V3(0, nr * (.95 - .1 * t_), nr * .55), .05, nb_ + (hd - nb_) * (t_ + .2) + V3(0, nr * .9, nr * .55), .05, c2) for t_ in np.linspace(-.1, .9, 6)]
    q = _RNG(seed + 3); fr1, fr2 = q.standard_normal(3), q.standard_normal(3); base, acc_ = _hex(c0), _hex(c2)
    def paint(V, N, C):
        z = V / H; w = np.zeros(len(V))
        if pattern == 'spots' or pattern == 'patches' or (kind == 'cow' and pattern is None):
            s_ = 22 if pattern == 'spots' else 6.5; g = sum(np.sin(z @ (_RNG(i + seed * 9).standard_normal(3) * s_ * .55) + i * 2.1) for i in range(5)); w = np.clip((g - (1.5 if pattern == 'spots' else .75)) * 4, 0, 1)
        elif pattern == 'stripes': w = np.clip((np.sin(z[:, 1] * 34 + np.sin(z[:, 2] * 9) * 1.4 + np.sin(z[:, 0] * 11)) - .35) * 3, 0, 1) * np.clip((z[:, 2] - .35) * 4, 0, 1)
        elif kind in ('dog', 'wolf', 'shiba') : w = np.clip((N[:, 2] - .45) * 1.6, 0, .55) * (z[:, 2] > .45)
        return (C * (1 - w[:, None]) + acc_ * w[:, None]) * (.93 + .07 * np.sin(z @ fr1 * 25)[:, None])
    o = clay(name, B, min(rc * .45, hr * .5), res or (100 if fur == 0 else 74), colors=paint, fur=0, toon=toon); objs = [o]; T = (lambda c: _toon(c)) if toon else (lambda c: mat('plain', c, rough=.6))
    me = o.data; nv = len(me.vertices); co = np.zeros(nv * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    ed = {'flop': (1.25, .5, .16, V3(.55, .12, -.95)), 'point': (.95, .5, .2, V3(.24, .05, 1)), 'big': (1.45, .62, .2, V3(.32, .02, 1)), 'long': (2.7, .42, .22, V3(.16, .3, 1)), 'small': (.85, .3, .2, V3(.2, 0, 1)), 'leaf': (1.5, .52, .2, V3(1, .25, .55)), 'side': (1.05, .42, .2, V3(1, .15, -.08)), 'tri': (.85, .55, .16, V3(.45, -.6, .55)), 'round': (.52, .52, .28, V3(.45, .1, .8))}[ear]
    for s in (1, -1):   # 耳
        d = _norm(ed[3] * [s, 1, 1]); b_ = hd + V3(s * hr * (.62 if ear != 'long' else .4), hr * .12, hr * (.62 if ear not in ('leaf', 'side') else .35)); w_ = _norm(np.cross(d, V3(0, -1, 0) if ear != 'flop' else V3(s, 0, .3))); n_ = np.cross(w_, d) * s; n_ = n_ if n_[1] < 0 or ear == 'flop' else -n_; L_ = hr * ed[0]; W_ = hr * ed[1]
        for j, (sc_, cc, up_) in enumerate(((1, c2 if kind in ('dog', 'fox') else c0, 0), (.68, '#d9a49a' if not (kind in ('wolf', 'bear')) else c1, 1))):
            X = []; prof = [(-.12, .75), (.1, .98), (.35, 1), (.6, .76), (.82, .42), (1, .04)] if ear not in ('round', 'flop', 'side') else [(-.12, .7), (.2, .95), (.5, 1), (.75, .86), (.93, .5), (1, .05)]
            for t_, wd in prof:
                for ag in np.linspace(0, 2 * math.pi, 13)[:-1]: X.append(b_ + d * L_ * (t_ * sc_ + (.06 if j else 0)) + w_ * math.cos(ag) * W_ * wd * sc_ + n_ * (math.sin(ag) * hr * ed[2] * wd * (.5 if math.sin(ag) > 0 else 1) * sc_ + (hr * .055 if j else 0) - (abs(math.cos(ag)) ** 2) * -hr * .05))
            f_ = [[r * 12 + i, r * 12 + (i + 1) % 12, r * 12 + 12 + (i + 1) % 12, r * 12 + 12 + i] for r in range(5) for i in range(12)]; me2 = _raw(f'{name}_耳{s}{j}', np.array(X), np.array(f_), T(cc)); bm = bmesh.new(); bm.from_mesh(me2); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me2); bm.free(); objs.append(_add(f'{name}_耳{s}{j}', me2))
    ec = eye or {'cat': '#a9a03c', 'wolf': '#c79a3a', 'fox': '#b5722a', 'lion': '#b88a3a'}.get(kind, '#3a2216'); er = hr * (.2 if not toon else .3) * {'horse': .8, 'cow': .7, 'pig': .6, 'bear': .7}.get(kind, 1); from mathutils.bvhtree import BVHTree; pf = [tuple(p.vertices) for p in me.polygons]; tree = BVHTree.FromPolygons(co.tolist(), pf); side = hoof or kind == 'rabbit'
    for s in (1, -1):   # 目: 顔の表面にうめこむ
        dv = _norm(V3(s * (.62 if not side else 1.), -1 if not side else -.42, .34 if not hoof else .22)); h_ = tree.ray_cast(Vector(hd + dv * hr * 4), Vector(-dv)); p = np.array(h_[0]) if h_[0] is not None else hd + dv * hr; vs, F_, U_ = _ball(er); z_ = _norm(dv * [1, 1, .4] + V3(0, -.35, 0)); x_ = _norm(np.cross(V3(0, 0, 1), z_)); y_ = np.cross(z_, x_); R_ = np.stack([x_, y_, z_], 1); objs.append(_add(f'{name}_目{s}', _raw('目', vs @ R_.T + p - z_ * er * .42, F_, _peteye(ec, kind == 'cat' or kind == 'fox', toon), U_)))
    np_ = sn + dr * sr * .62 + V3(0, 0, sr * .28); objs.append(ball(f'{name}_鼻', (sr * (.62 if not hoof else .0001), sr * .5, sr * .42), np_ - V3(0, 0, sr * .42), T('#1d1716' if kind not in ('cat', 'rabbit') else '#b8756c') if toon else mat('plain', '#1d1716' if kind not in ('cat', 'rabbit') else '#a8665d', rough=.3), detail=2))
    if kind == 'pig':
        for s in (1, -1): objs.append(ball(f'{name}_鼻孔{s}', (sr * .16, sr * .1, sr * .24), sn + dr * sr * .95 + V3(s * sr * .36, 0, -sr * .2), T('#7a3f38'), detail=1))
    hm = mat('plain', '#cdbfa5', rough=.5) if not toon else _toon('#e6dcc4')
    if kind == 'cow':
        for s in (1, -1): p = hd + V3(s * hr * .55, .02, hr * .75); objs.append(tube(f'{name}_角{s}', [tuple(p), tuple(p + V3(s * .12, 0, .03)), tuple(p + V3(s * .2, -.03, .14))], [.035, .026, .006], hm, 8, True))
    if kind == 'deer' and accent != 'none':
        for s in (1, -1):
            p = hd + V3(s * hr * .4, .02, hr * .8); m1, m2, m3 = p + V3(s * .08, .08, .14), p + V3(s * .2, .1, .3), p + V3(s * .17, -.02, .5); objs.append(tube(f'{name}_角{s}', [tuple(x) for x in (p, m1, m2, m3)], [.016, .014, .011, .004], hm, 7, True))
            for j, (b1, e1) in enumerate(((m1, V3(s * .02, -.15, .1)), (m2, V3(s * .1, -.08, .14)))): objs.append(tube(f'{name}_枝{s}{j}', [tuple(b1), tuple(b1 + e1 * .5 + V3(0, 0, -.01)), tuple(b1 + e1)], [.011, .008, .003], hm, 6, True))
    if collar: d = _norm(hd - nb_); c_ = nb_ + (hd - nb_) * .62; e1 = V3(1, 0, 0); e2 = np.cross(d, e1); rr = nr * 1.12 + fur * .3 + rc * .06; objs.append(tube(f'{name}_首輪', [tuple(c_ + (e1 * math.cos(t) + e2 * math.sin(t)) * rr) for t in np.linspace(0, 2 * math.pi, 24, endpoint=False)], hr * .11, _toon(collar) if toon else mat('leather', collar), 8, close=True))
    if fur > 0 and not toon:
        F_ = np.array([p if len(p) == 4 else (*p, p[0]) for p in pf]); c4 = np.zeros(nv * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', c4); lin = c4.reshape(-1, 4)[:, :3]; srgb = np.where(lin < .0031308, lin * 12.92, 1.055 * np.maximum(lin, 0) ** (1 / 2.4) - .055); keep = np.linalg.norm(co - sn, axis=1) > sr * 1.9; keep &= co[:, 2] > lr * .7
        for s in (1, -1): keep &= np.linalg.norm(co - (hd + _norm(V3(s * .62, -1, .34)) * hr), axis=1) > er * 1.35
        objs.append(_fur(name + '_毛', co, F_[keep[F_].all(1)], _normals(co, F_), srgb, fur))
    o = join(name, objs); z = min(v.co.z for v in o.data.vertices); o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation((0, 0, -z))); o.location = at; o.rotation_euler = (0, 0, math.radians(rot)); return o


def _peteye(color, slit, toon):
    key = ('toon' if toon else '') + 'pet' + str(color) + str(slit)
    if key in _M: return _M[key]
    n = 256; v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n - .5; r = np.hypot(u, v) * 2 / .98; c = _hex(color); im = np.repeat((c * (.9 if slit else 1.25))[None], n * n, 0).reshape(n, n, 3) * (1.15 - np.clip(r / .62, 0, 1)[..., None] * .5); im = np.where((r > .62)[..., None], .03, im); p = np.hypot(u * (3.2 if slit else 1), v) * 2 < (.27 if slit or toon else .26); im = np.where(p[..., None], .01, im)
    if not toon: hl = np.clip((.050 - np.hypot(u + .075, v - .085)) / .010, 0, 1)[..., None]; im = im * (1 - hl) + hl
    if toon: hl = np.hypot(u + .07, v - .08) < .045; im = np.where(hl[..., None], 1., im); hl = np.hypot(u - .06, v + .08) < .02; im = np.where(hl[..., None], 1., im)
    return _matimg(key, np.clip(im, 0, 1).astype(np.float32), rough=.05 if not toon else .9)


API.update(anime=anime, clay=clay, toon=_toon)
