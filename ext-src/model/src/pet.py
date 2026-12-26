# ===== 毛のある動物: 骨組みから形を作り、細い毛を全身に生やす =====
# 値は肩の高さ1に対する割合。L=体の長さ、ch=胸の太さ、wa=腰の太さ、nk=首(長さ,角度)、hr=頭の半径、mz=鼻先(長さ,太さ)、ear=耳(形,大きさ)、lg=脚の太さ、tail=(長さ,太さ,上向きの角度,曲がり)、col=(体,腹や口もと,差し色)、fur=毛の長さ(m)、coat=色の分け方
_PET = dict(L=1.02, ch=.225, wa=.165, nk=(.22, 55), hr=.165, mz=(.190, .080), ear=('point', 1.), lg=.060, tail=(.55, .045, 60, 10), fur=.022, coat='plain', H=.5, eye='#4a2a16', curly=0., leg=1.)
BREEDS = {
    'dog': dict(H=.52, col=('#c08a52', '#f1e4cc', '#8a5a30'), ear=('flop', 1.), coat='saddle'),
    'shiba': dict(H=.39, L=1.0, ch=.235, wa=.19, hr=.192, mz=(.150, .072), ear=('point', .92), tail=(.75, .070, 95, 40), fur=.022, col=('#d2883f', '#fbf3e6', '#d2883f'), coat='urajiro', nk=(.20, 58)),
    'akita': dict(H=.66, L=1.02, ch=.24, wa=.195, hr=.165, mz=(.165, .080), ear=('point', .75), tail=(.72, .072, 95, 38), fur=.032, col=('#c98a4c', '#fbf3e6', '#c98a4c'), coat='urajiro', nk=(.21, 58)),
    'golden': dict(H=.58, L=1.10, ch=.235, wa=.18, hr=.168, mz=(.190, .086), ear=('flop', 1.0), tail=(.72, .055, 10, -3), fur=.045, col=('#d9a45c', '#f0d5a4', '#c98d45'), coat='plain'),
    'labrador': dict(H=.57, L=1.06, ch=.235, wa=.185, hr=.170, mz=(.185, .088), ear=('flop', .95), tail=(.62, .048, 25, 2), fur=.013, col=('#e2c794', '#f2e2bd', '#d1b07a'), coat='plain'),
    'husky': dict(H=.57, L=1.05, ch=.225, wa=.175, hr=.170, mz=(.180, .076), ear=('point', .95), tail=(.70, .070, 80, 24), fur=.036, col=('#5d6068', '#f7f5f0', '#3a3c42'), coat='mask', eye='#8fc4ea'),
    'shepherd': dict(H=.62, L=1.12, ch=.225, wa=.165, hr=.145, mz=(.215, .078), ear=('point', 1.25), tail=(.75, .055, -35, 8), fur=.028, col=('#b57c42', '#cfa26a', '#231d1a'), coat='saddle'),
    'corgi': dict(H=.30, L=1.65, ch=.33, wa=.28, hr=.235, mz=(.215, .098), ear=('point', .95), tail=(.10, .08, 40, 0), fur=.022, col=('#cf8a45', '#fdf7ec', '#cf8a45'), coat='collar', lg=.088, nk=(.24, 55), leg=.62),
    'beagle': dict(H=.37, L=1.10, ch=.25, wa=.19, hr=.172, mz=(.190, .088), ear=('flop', 1.35), tail=(.60, .042, 75, 5), fur=.010, col=('#a9652f', '#fbf6ea', '#2c211c'), coat='tricolor', lg=.066),
    'dachshund': dict(H=.24, L=2.05, ch=.36, wa=.30, hr=.225, mz=(.330, .092), ear=('flop', 1.25), tail=(.80, .050, 20, 3), fur=.010, col=('#7a3f22', '#a8653a', '#4a2616'), coat='plain', lg=.090, nk=(.32, 55), leg=.55),
    'pomeranian': dict(H=.24, L=.95, ch=.34, wa=.30, hr=.215, mz=(.120, .072), ear=('point', .62), tail=(.62, .11, 110, 24), fur=.052, col=('#dd9a52', '#f6dfb8', '#dd9a52'), coat='plain', lg=.062, nk=(.16, 66)),
    'poodle': dict(H=.30, L=.98, ch=.27, wa=.22, hr=.215, mz=(.200, .076), ear=('flop', 1.15), tail=(.34, .075, 85, 4), fur=.030, col=('#b5764a', '#c58a5e', '#9a5f38'), coat='plain', curly=1., lg=.075, nk=(.28, 66)),
    'pug': dict(H=.31, L=1.05, ch=.33, wa=.27, hr=.235, mz=(.060, .125), ear=('flop', .62), tail=(.42, .050, 120, 48), fur=.009, col=('#dcc094', '#e6cfa6', '#1f1a19'), coat='blackface', lg=.082, nk=(.20, 60)),
    'dalmatian': dict(H=.57, L=1.02, ch=.225, wa=.165, hr=.148, mz=(.205, .080), ear=('flop', 1.0), tail=(.65, .038, 25, 6), fur=.009, col=('#f8f6f2', '#fbfaf7', '#1d1a1a'), coat='spots'),
    'wolf': dict(H=.75, L=1.10, ch=.215, wa=.160, hr=.145, mz=(.215, .076), ear=('point', .85), tail=(.62, .070, -50, 4), fur=.050, col=('#8a8178', '#ddd6ca', '#3f3a37'), coat='wolf', eye='#c79a3a'),
    'fox': dict(H=.38, L=1.15, ch=.195, wa=.150, hr=.150, mz=(.200, .056), ear=('point', 1.2), tail=(1.05, .115, -20, 6), fur=.034, col=('#cf6a28', '#faf3e8', '#2a1d18'), coat='fox', eye='#b5722a', lg=.046),
    'cat': dict(H=.26, L=1.22, ch=.225, wa=.205, hr=.205, mz=(.060, .098), ear=('point', 1.15), tail=(1.05, .052, 55, 11), fur=.013, col=('#a89684', '#f4eee4', '#574a40'), coat='tabby', eye='#a9b34a', lg=.056, nk=(.20, 52)),
    'rabbit': dict(H=.18, L=1.15, ch=.30, wa=.36, hr=.245, mz=(.100, .110), ear=('long', 1.), tail=(.14, .11, 60, 0), fur=.017, col=('#c9b196', '#f7f1e6', '#a68d70'), coat='urajiro', lg=.075, nk=(.12, 58), leg=.8),
    'bear': dict(H=.98, L=1.20, ch=.31, wa=.31, hr=.175, mz=(.165, .080), ear=('round', .8), tail=(.08, .06, -20, 0), fur=.060, col=('#5a3b2a', '#7a573e', '#3a261c'), coat='plain', lg=.105, nk=(.22, 20)),
    'panda': dict(H=.80, L=1.18, ch=.33, wa=.34, hr=.215, mz=(.110, .095), ear=('round', .95), tail=(.08, .07, -20, 0), fur=.055, col=('#f7f4ee', '#f7f4ee', '#1b1918'), coat='panda', lg=.115, nk=(.18, 25)),
    'lion': dict(H=1.05, L=1.20, ch=.225, wa=.175, hr=.150, mz=(.150, .092), ear=('round', .75), tail=(.80, .024, -35, 8), fur=.018, col=('#c99a5c', '#ecd6ac', '#6b3f1f'), coat='mane', eye='#b88a3a', lg=.068, nk=(.28, 38)),
    'tiger': dict(H=.98, L=1.28, ch=.225, wa=.185, hr=.155, mz=(.140, .094), ear=('round', .75), tail=(.90, .034, -30, 9), fur=.018, col=('#d9832f', '#fbf4e6', '#1d1614'), coat='tiger', eye='#b8963a', lg=.072, nk=(.24, 38)),
}


def _coat(kind, c0, c1, c2, z, u, N, head, hp, seed):
    """毛色。z=高さ0〜1、u=体の前後0(胸)〜1(しり)、N=面の向き、head=頭の重み、hp=頭の中の場所(頭の半径が1。x横 y奥 z上)"""
    A, B, D = _hex(c0), _hex(c1), _hex(c2); n = len(z); C = np.repeat(A[None], n, 0); sm = lambda x, a, b: _sm(x, a, b); mix = lambda C, K, w: C * (1 - np.clip(w, 0, 1)[:, None]) + K * np.clip(w, 0, 1)[:, None]; hx, hy, hz = np.abs(hp[:, 0]), hp[:, 1], hp[:, 2]; bd = 1 - head; low = sm(-N[:, 2], .15, .75) * bd; q = _RNG(seed + 11); ns = lambda f: sum(np.sin(hpw @ (q.standard_normal(3) * f) + q.uniform(0, 6)) for _ in range(4)) / 2.5; hpw = np.stack([hp[:, 0] * .3, u * 2.4, z], 1)
    mzl = sm(-hy, .75, 1.0) * sm(-hz, -.16, .12); chk = sm(hx, .40, .72) * sm(-hz, .00, .35) * sm(-hy, -.2, .25)
    if kind in ('urajiro', 'collar', 'fox', 'tricolor'): C = mix(C, B, head * np.maximum(np.maximum(mzl, chk), sm(-hz, .42, .72))); C = mix(C, B, low); C = mix(C, B, bd * sm(-N[:, 1], .25, .75) * sm(.22 - u, 0, .14)); 
    if kind == 'urajiro': C = mix(C, B, bd * sm(.42 - z, 0, .22) * .92); C = mix(C, B, head * np.exp(-((hx - .36) / .10) ** 2 - ((hz - .42) / .07) ** 2) * (hy < -.4) * .85); C = mix(C, _hex(c0) * .82, bd * sm(N[:, 2], .5, .95) * .35)
    if kind == 'collar': C = mix(C, B, bd * sm(.30 - u, 0, .10) * sm(.98 - z, -.1, .2)); C = mix(C, B, bd * sm(.50 - z, 0, .10)); C = mix(C, B, head * np.exp(-(hx / (.13 + .25 * np.clip(-hy - .7, 0, 1))) ** 2) * (hy < .1))
    if kind == 'fox': C = mix(C, D, bd * sm(.52 - z, 0, .12))
    if kind == 'mask': C = mix(C, B, low); C = mix(C, B, bd * sm(.62 - z, 0, .16)); C = mix(C, B, bd * sm(-N[:, 1], .2, .7) * sm(.25 - u, 0, .15)); f = (hy < -.05); w = np.maximum(sm(-hz, -.02, .14), np.exp(-((hx - .42) / .17) ** 2 - ((hz - .34) / .15) ** 2) * 1.6) * f; w = np.maximum(w, np.exp(-(hx / .07) ** 2) * f * (hz > .3) * .9); C = mix(C, B, head * np.clip(w, 0, 1)); C = mix(C, D, head * (hy < -.55) * np.exp(-((hz - .52) / .12) ** 2 - ((hx - .16) / .14) ** 2) * .5); C = mix(C, D, bd * sm(N[:, 2], .5, .9) * .45)
    if kind == 'saddle': C = mix(C, B, low * .9); C = mix(C, D, bd * sm(N[:, 2] + (z - .72) * 2.2 + ns(3) * .12, .20, .60) * sm(u, .05, .25) * (.95 if c2 == '#231d1a' else .5)); C = mix(C, D, head * sm(-hy, .85, 1.15) * (.9 if c2 == '#231d1a' else 0)); C = mix(C, B, head * mzl * (0 if c2 == '#231d1a' else .85))
    if kind == 'tricolor': C = mix(C, D, bd * sm(N[:, 2] + (z - .66) * 2.2 + ns(3) * .18, -.05, .22)); C = mix(C, B, bd * sm(.52 - z + ns(4) * .03, 0, .06)); C = mix(C, B, head * np.exp(-(hx / (.10 + .30 * np.clip(-hy - .7, 0, 1))) ** 2) * (hy < .0))
    if kind == 'wolf': C = mix(C, B, np.maximum(low, bd * sm(.55 - z, 0, .25) * .8)); C = mix(C, B, head * np.maximum(mzl * .9, chk * .9)); C = mix(C, D, np.maximum(bd * sm(N[:, 2] + ns(5) * .25, .35, .85) * .75, head * (hz > .3) * .45)); C = mix(C, D, head * (hy < -.75) * np.exp(-(hx / .13) ** 2) * (hz > -.12) * .5)
    if kind == 'tabby':
        C = mix(C, B, np.maximum(low, head * np.maximum(mzl, sm(-hz, .35, .6)))); st = np.sin(u * 40 + np.sin(z * 9) * 1.2 + ns(3) * .8); C = mix(C, D, bd * sm(st, .25, .65) * sm(z, .35, .6) * .75); C = mix(C, D, bd * sm(np.sin(z * 60), .3, .7) * sm(.5 - z, 0, .1) * .6); C = mix(C, D, head * sm(np.sin(hx * 15 + 1.2), .4, .8) * sm(hz, .30, .55) * .8); C = mix(C, D, head * sm(np.sin(hz * 22 + hx * 6), .55, .85) * sm(hx, .60, .75) * .7); C = mix(C, B, bd * sm(.16 - z, 0, .08) * .9)
    if kind == 'tiger': C = mix(C, B, np.maximum(low, head * np.maximum(np.maximum(mzl, chk), np.exp(-((hx - .40) / .16) ** 2 - ((hz - .42) / .12) ** 2)))); st = np.sin(u * 34 + np.sin(z * 11) * 1.5 + ns(4) * 1.0); C = mix(C, D, bd * sm(st, .55, .75)); C = mix(C, D, head * sm(np.sin(hz * 17 + hx * 5), .55, .8) * np.maximum(sm(hz, .45, .6), sm(hx, .55, .7)))
    if kind == 'spots' or kind == 'patches':
        P = q.uniform(0, 1, (90 if kind == 'spots' else 12, 2)); an = np.arctan2(N[:, 0], N[:, 2]) / 6.283 + .5; r_ = q.uniform(.35, 1., len(P)) * (.024 if kind == 'spots' else .12); d = np.min(np.stack([np.hypot((u - p[0]) * 1.1, (an - p[1]) * 1.4) / r for p, r in zip(P, r_)]), 0); C = mix(C, D, sm(1.15 - d, 0, .3) * bd); e = np.min(np.stack([np.linalg.norm(hp - _nz(q.standard_normal(3)) * 1.0, axis=1) / q.uniform(.08, .16) for _ in range(16)]), 0) if kind == 'spots' else np.linalg.norm(hp - (.5, -.5, .4), axis=1) / .5; C = mix(C, D, sm(1.15 - e, 0, .3) * head)
    if kind == 'blackface': C = mix(C, D, head * np.maximum(sm(-hy, .70, .95) * sm(.25 - hz, 0, .3), np.exp(-((hx - .42) / .22) ** 2 - ((hz - .1) / .2) ** 2) * (hy < -.4) * .9)); C = mix(C, B, low)
    if kind == 'panda': C = mix(C, D, bd * np.maximum(sm(.60 - z, 0, .05), sm(.24 - np.abs(u - .16), 0, .05))); C = mix(C, D, head * sm(1.2 - np.hypot((hx - .43 - (.06 - hz) * .25) / .20, (hz - .06) / .26), 0, .25) * (hy < -.2))
    if kind == 'mane' or kind == 'plain': C = mix(C, B, np.maximum(low * .8, head * mzl * .7))
    return C * (1 + ns(9)[:, None] * .035)


def _furry(name, V, F, N, col, ln, flow, cnt, curly=0., seed=0, w_=.21):
    """毛を生やす。ln=点ごとの長さ、flow=点ごとの毛の流れ"""
    q = _RNG(seed + 5); T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]); a = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1); l_ = ln[T].mean(1); p_ = a / np.clip(l_, 1e-4, np.median(l_[l_ > 0]) * 1.2) ** 1.3 * (l_ > 0); i = q.choice(len(T), cnt, p=p_ / p_.sum()); u, v = q.random(cnt)[:, None], q.random(cnt)[:, None]; k = u + v > 1; u, v = np.where(k, 1 - u, u), np.where(k, 1 - v, v); t = T[i]; lp = lambda X: X[t[:, 0]] * (1 - u - v) + X[t[:, 1]] * u + X[t[:, 2]] * v
    p, n, c, L0 = lp(V), _nz(lp(N)), lp(col), lp(ln[:, None])[:, 0] * q.uniform(.78, 1.18, cnt); f = lp(flow); f = _nz(f - n * (f * n).sum(1, keepdims=True)); d = _nz(n * (.34 + .45 * curly) + f + q.standard_normal((cnt, 3)) * (.13 + .55 * curly)); P = [p - n * L0[:, None] * .12]; sd0 = _nz(np.cross(d, n)); seg = 2
    for k in range(seg): d = _nz(d - n * .16 * (k > 0) + np.array([0, 0, -.10 * k]) + sd0 * curly * (.9 if k % 2 else -.9)); P.append(P[-1] + d * (L0 / seg)[:, None])
    P = np.stack(P, 1); t_ = _nz(np.gradient(P, axis=1)); sd = _nz(np.cross(t_, n[:, None])); w = np.maximum(L0, .006)[:, None] * w_ * np.array([1., 1., .5]); X = np.stack([P - sd * w[..., None], P + sd * w[..., None]], 2).reshape(-1, 3); b = (np.arange(cnt)[:, None] * (seg + 1) + np.arange(seg)) * 2; Fq = np.stack([b, b + 1, b + 3, b + 2], -1).reshape(-1, 4); g = q.integers(0, 4, cnt)[:, None] * .25; v0 = np.arange(seg) / seg * .998; z = 0 * v0
    g = g * .8; UV = np.stack([np.stack([g + .008 + z, g * 0 + v0], -1), np.stack([g + .192 + z, g * 0 + v0], -1), np.stack([g + .192 + z, g * 0 + v0 + .998 / seg], -1), np.stack([g + .008 + z, g * 0 + v0 + .998 / seg], -1)], 2).reshape(-1, 4, 2)
    if 'fur_' not in _M:
        m = 512; r = _RNG(4); al = np.zeros((m, m), np.float32); sh = np.full((m, m), 1., np.float32); vv = np.arange(m) / m; xx = np.arange(128)[None]
        for G in range(4):
            A, S = al[:, G * 128:(G + 1) * 128], sh[:, G * 128:(G + 1) * 128]
            for _ in range(30): x0 = r.uniform(10, 118); en = r.uniform(.55, 1.); wd = r.uniform(1.8, 4.2); s_ = r.uniform(.90, 1.08); xs = x0 + r.uniform(-10, 10) * vv ** 2; ww = wd * np.sqrt(np.clip(1 - vv / en, 0, 1)) + .0; dd = np.abs(xx - xs[:, None]); cc = np.clip(ww[:, None] - dd + .5, 0, 1); hi = cc > A * .98; S[:] = np.where(hi, s_ * (1.03 - .06 * np.clip(dd / np.maximum(ww[:, None], .3), 0, 1)), S); A[:] = np.maximum(A, cc)
        al *= np.clip(vv[:, None] * 7, 0, 1); al[:, ::128] = 0; al[:, 127::128] = 0; al = np.concatenate([al, np.ones((m, 128), np.float32)], 1); sh = np.concatenate([sh, np.full((m, 128), 1., np.float32)], 1); im = np.clip(sh * .95, 0, 1); _M['fur_'] = _matimg('fur_', np.repeat(im[..., None], 3, 2).astype(np.float32), rough=.85, alpha=al); _M['fur_'].name = 'fur_'
    nn = _nz(n[:, None] * .90 + t_ * .12); NN = np.repeat(nn[:, :, None], 2, 2).reshape(-1, 3); me = _raw(name, X, Fq, _M['fur_'], UV, NN); me['uv'] = 'keep'; cc = np.repeat(np.clip(c * q.uniform(.92, 1.08, cnt)[:, None], 0, 1), (seg + 1) * 2, 0); _setcol(me, cc); return _add(name, me)


def animal(name='犬', kind='dog', size=None, color=None, belly=None, accent=None, pose='stand', pattern=None, fur=None, eye=None, style='real', at=(0, 0, 0), rot=0, fat=1., seed=0, collar=None, look=(0, 0), mouth=None, res=None, hairs=14000, **k_):
    """動物。kind は犬種や種類の名前。size=肩の高さm、color belly accent=体・腹や口もと・差し色、pattern=色の分け方(plain urajiro mask saddle tricolor spots patches tabby tiger fox collar)、fur=毛の長さm(0でなし)、pose=stand sit walk run lie、look=(左右,上下)の顔の向き度、mouth=口の開き0〜1、collar=首輪の色、style='anime' で毛のないアニメ塗り。ほかに L ch wa hr mz ear lg tail nk leg curly で形を直接変えられる"""
    if kind in ANIMALS and kind not in BREEDS: return _animal(name, kind, size, color, belly, accent, pose, pattern, fur, eye, style, at, rot, fat, seed, collar, res)
    if kind not in BREEDS: raise ValueError(f'動物「{kind}」はありません。使えるのは ' + ' '.join([*BREEDS, *(a for a in ANIMALS if a not in BREEDS)]) + '。ほかの生き物は、近い種類の L ch hr mz ear などを変えるか、clay で作れます')
    q = {**_PET, **BREEDS[kind], **k_}; H0 = q['H']; H = size or H0; toon = style == 'anime'; c0, c1, c2 = q['col']; coat = pattern or q['coat']
    if color: c1 = belly or (c1 if coat not in ('plain', 'mane') else _mul(color, 1.25)); c2 = accent or (_mul(color, .6) if coat not in ('urajiro', 'collar') else color); c0 = color
    c1, c2 = belly or c1, accent or c2; fl = (q['fur'] if fur is None else fur) * (H / H0 if fur is None else 1) / H; fl = 0 if toon else fl; eyc = eye or q['eye']; A = lambda *a: np.array(a, float); f = fat; L, ch, wa, hr, lg = q['L'], q['ch'] * f, q['wa'] * f, q['hr'], q['lg']; ml, mr = q['mz']; short = q['leg']; ch0 = ch; op = mouth if mouth is not None else (.55 if kind in ('dog', 'shiba', 'golden', 'labrador', 'husky', 'corgi', 'pomeranian', 'beagle', 'shepherd') else 0.)
    if toon: hr *= 1.32; ml *= .72; lg *= 1.05
    top = 1. - ch * .10; sit, lie = pose == 'sit', pose == 'lie'; B = []; add = lambda a, r, b, s, bl=.10: B.append((A(*a), r, A(*b), s, None, bl)); dz = 0.
    sh = A(0, -L / 2 + ch * .35, top - ch); hp = A(0, L / 2 - wa * .55, top - wa * 1.02)
    if sit: hp = A(0, L * .17, wa * 1.20); sh = A(0, -L * .20, .98 - ch * 1.05)
    if lie: hp = A(0, L / 2 - wa * .6, wa * 1.02); sh = A(0, -L / 2 + ch * .3, ch * 1.08)
    mid = sh * .52 + hp * .48; add(sh, ch, mid + (0, 0, ch * .02), ch * .90); add(mid + (0, 0, ch * .02), ch * .88, hp, wa); add(sh + (0, -ch * .32, -ch * .10), ch * .74, sh + (0, ch * .4, -ch * .30), ch * .78)
    a = math.radians(q['nk'][1] + (14 if sit else 0) - (10 if pose == 'run' else 0)); n0 = sh + (0, -ch * .28, ch * .42); hd = n0 + A(0, -math.cos(a), math.sin(a)) * (q['nk'][0] + hr * .55); nr = hr * .74; add(n0 + (0, ch * .25, -ch * .05), ch * .80, hd + (0, hr * .42, -hr * .34), nr, .14)
    yw, pt = math.radians(look[0]), math.radians(look[1] - (0 if kind not in ('bear',) else 8)); Rh = A([math.cos(yw), -math.sin(yw), 0], [math.sin(yw), math.cos(yw), 0], [0, 0, 1]) @ A([1, 0, 0], [0, math.cos(pt), math.sin(pt)], [0, -math.sin(pt), math.cos(pt)]); hw = lambda x, y, z: hd + Rh @ (A(x, y, z) * hr); hb = hr * .34; cat = kind in ('cat', 'lion', 'tiger'); m_, r_ = ml / hr, mr / hr
    hadd = lambda p, r, p2, s, bl=None: B.append((hw(*p), r * hr, hw(*p2), s * hr, None, bl or hb))
    # 頭: 後頭部、ひたい、まゆ、ほお、鼻すじ、上くちびる、下あご
    hadd((0, .22, .06), .86, (0, -.18, .08), .84); hadd((0, -.30, .20), .62, (0, -.52, .10), .52)
    for s in (1, -1): hadd((s * .30, -.52, .30), .27, (s * .46, -.34, .30), .24); hadd((s * .46, -.10, -.26), .48, (s * .34, -.50, -.34), .40); hadd((s * r_ * .42, -.80, -.36), r_ * .66, (s * r_ * .40, -.72 - m_ * .92, -.34 - .04 * m_), r_ * (.58 if not cat else .74), hr * .16)
    hadd((0, -.55, -.08), min(.56, r_ * 1.16), (0, -.78 - m_ * .98, -.20), r_ * (.62 if not cat else .56), hr * .26); jo = op * .30; je = A(0, -.72 - m_ * .80, -.34 - r_ * .82 - jo * (.5 + m_ * .55)); hadd((0, -.42, -.52 - jo * .10), .30 + r_ * .10, tuple(je), r_ * .42, hr * .13)
    ns = hw(0, -.80 - m_ * .98 - r_ * .34, -.16 + r_ * .10)
    # 脚
    ph = {'walk': (26, -22, -24, 22), 'run': (52, 40, -50, -42)}.get(pose, (0, 0, 0, 0)); wx = ch * .52
    rt = lambda v, an: A(v[0], v[1] * math.cos(an) - v[2] * math.sin(an), v[1] * math.sin(an) + v[2] * math.cos(an)); paws = []
    for i, (s, fb) in enumerate(((1, 0), (-1, 0), (1, 1), (-1, 1))):
        t = math.radians(ph[i])
        if not fb:
            p0 = A(s * wx, sh[1] - ch * .05, sh[2] - ch * .10)
            if lie: p1 = A(s * wx * 1.25, sh[1] + ch * .35, lg * 1.3); p2 = A(s * wx * 1.1, sh[1] - ch * 1.75, lg * .8); add(p0, ch * .50, p1, lg * 1.25, .08); add(p1, lg * 1.15, p2, lg * .85, .05)
            else:
                z0 = p0[2]; l1, l2, l3 = z0 * .46, z0 * .40, z0 * .14; bn = .95 if pose == 'run' and s > 0 else max(0, -ph[i]) * .014; p1 = p0 + rt(A(0, l1 * .16, -l1), -t); p15 = p1 + rt(A(0, -l2 * .10, -l2), -t + bn); p2 = p15 + rt(A(0, -l3 * .12, -l3 * .82), -t + bn * .8); add(p0 + (0, 0, ch * .1), ch * .46, p0 * .45 + p1 * .55, lg * 1.55, .10); add(p0 * .45 + p1 * .55, lg * 1.50, p1, lg * 1.10, .06); add(p1, lg * 1.08, p15, lg * .84, .04); add(p15, lg * .84, p2, lg * .86, .03)
        elif sit:
            p0 = hp + (s * wa * .62, -wa * .1, wa * .10); p1 = A(s * wa * 1.02, hp[1] - wa * 1.35, wa * .98); hk = A(s * wa * .98, hp[1] + wa * .10, lg * 1.0); p2 = A(s * wa * 1.05, hp[1] - wa * 1.45, lg * .72); add(p0, wa * .74, p1, lg * 1.75, .10); add(p1, lg * 1.5, hk, lg * 1.0, .05); add(hk, lg * .95, p2, lg * .85, .03)
        elif lie: p0 = hp + (s * wa * .55, 0, 0); p1 = A(s * wa * 1.20, hp[1] - wa * 1.2, wa * .75); p2 = A(s * wa * 1.30, hp[1] - wa * 1.35, lg * .8); add(p0, wa * .72, p1, lg * 1.6, .10); add(A(s * wa * 1.25, hp[1] + wa * .1, lg), lg, p2, lg * .85, .04)
        else:
            p0 = A(s * wx * .92, hp[1] - wa * .05, hp[2] - wa * .05); z0 = p0[2]; p1 = p0 + rt(A(0, -z0 * .16, -z0 * .40), -t); hk = p1 + rt(A(0, z0 * .30, -z0 * .28), -t); p2 = hk + rt(A(0, -z0 * .05, -z0 * .27), -t * .5); add(p0, wa * .78, p1, lg * 1.70, .10); add(p1, lg * 1.55, hk, lg * .92, .05); add(hk, lg * .88, p2, lg * .84, .03)
        if pose == 'stand' or sit or lie: p2[2] = lg * .72
        fw = A(0, -1, 0); paws.append(p2)
        add(p2 + (0, lg * .1, 0), lg * .86, p2 + fw * lg * .55 - (0, 0, lg * .06), lg * .84, .03)
        for j in (-1.5, -.5, .5, 1.5): add(p2 + (j * lg * .42, -lg * (.72 - .05 * j * j), -lg * .16), lg * .36, p2 + (j * lg * .48, -lg * (1.18 - .10 * j * j), -lg * .24), lg * .33, .008)
    # 尾
    tl, tr, ta, tc = q['tail']; an = math.radians(ta if not (sit or lie) else min(ta, 5) if ta < 70 else ta); p = hp + (0, wa * .80, wa * .52 if not sit else -wa * .2); tp = [p]; sg = 9
    for i in range(sg): p = p + A(math.sin(i * .5) * .008, math.cos(an), math.sin(an)) * tl / sg; p[2] = max(p[2], tr * 1.1); tp.append(p); an += math.radians(tc * (1 if not sit or ta >= 70 else 0))
    bush = kind in ('fox', 'wolf', 'husky', 'shiba', 'akita', 'golden', 'shepherd', 'pomeranian'); tw = lambda j: tr * ((.55 + .75 * math.sin(math.pi * min(1, .12 + .80 * j / sg)) ** .8) if bush else 1.15 - .6 * j / sg)
    for i in range(sg): add(tp[i], tw(i), tp[i + 1], tw(i + 1), .03)
    if coat == 'mane': add(n0 + (0, 0, .02), ch * .98, hd + (0, hr * .8, -hr * .3), hr * 1.25, .12)
    if q['curly']: add(hw(0, .05, .55), hr * .75, hw(0, -.10, .70), hr * .62, .06); add(tp[-2], tr * 1.7, tp[-1], tr * 1.7, .03); [add(p + (0, 0, lg * 1.8), lg * 1.75, p + (0, 0, lg * 3.4), lg * 1.6, .03) for p in paws if not (sit or lie)]
    if short < 1:   # 短い脚
        zt = sh[2] - ch * .9; fz = lambda z: np.where(z < zt, z * short, z - zt * (1 - short)); 
    else: fz = lambda z: z
    TP = np.array(tp); info = {}
    def paint(V, N, C):
        dt = np.min(np.stack([np.linalg.norm(V - (TP[i] * (1 - k) + TP[i + 1] * k), axis=1) for i in range(sg) for k in (0, .5)]), 0); tail = _sm(tr * 2.0 - dt, 0, tr * .6) * (V[:, 1] > hp[1] + wa * .55); hp_ = (V - hd) @ Rh / hr; dh = np.linalg.norm(V - hd - Rh @ A(0, -.35, -.05) * hr, axis=1); head = _sm(hr * 1.42 + ml * .6 - dh, 0, hr * .22); u = (V[:, 1] - sh[1] + ch * .6) / (L); C = _coat(coat, c0, c1, c2, V[:, 2] if short == 1 else V[:, 2], u, N, head, hp_, seed); tt = np.clip(((V - TP[0]) * _nz(TP[-1] - TP[0])).sum(1) / max(np.linalg.norm(TP[-1] - TP[0]), 1e-6), 0, 1)
        if coat in ('fox', 'tricolor'): w = tail * _sm(tt, .66, .76); C = C * (1 - w[:, None]) + _hex(c1) * w[:, None]
        elif coat in ('mane', 'wolf', 'saddle'): w = tail * _sm(tt, .8, .92) * (1 if coat != 'saddle' or c2 == '#231d1a' else 0); C = C * (1 - w[:, None]) + _hex(c2) * w[:, None]
        elif coat in ('tiger', 'tabby'): w = tail * _sm(np.sin(tt * 34), .1, .5); C = C * (1 - w[:, None]) + _hex(c2) * w[:, None] * 1.
        elif coat in ('urajiro', 'mask'): w = tail * _sm((V - TP[len(TP) // 2])[:, 1] * 0 + N[:, 1] * (1 if coat == 'urajiro' else -1), .1, .6) * .8; C = C * (1 - w[:, None]) + _hex(c1) * w[:, None]
        if coat == 'mane': w = _sm(np.linalg.norm(hp_ - A(0, -.55, -.1), axis=1), 1.0, 1.25) * _sm(sh[1] + ch * .55 - V[:, 1], 0, ch * .5) * _sm(V[:, 2] - sh[2] + ch * .8, 0, ch * .6); C = C * (1 - w[:, None]) + _hex(c2) * w[:, None]; info['mane'] = w
        # 口の線、目のまわり、つま先
        ax = np.abs(hp_[:, 0]); dk = _hex('#2a1c18')
        if op == 0: zc = -.36 - r_ * .52 - .05 * m_ + .10 * _sm(ax, r_ * .2, r_ * .9) * 0; w = np.exp(-((hp_[:, 2] - zc) / .045) ** 2) * (hp_[:, 1] < -.62) * (ax < r_ * 1.25) * .8; C = C * (1 - w[:, None]) + dk * w[:, None]
        else: w = _sm(je[2] + r_ * .48 + jo * .22 - hp_[:, 2], -.10, .0) * _sm(hp_[:, 2] - je[2] - r_ * .24, -.02, .05) * (hp_[:, 1] < -.55) * (ax < r_ * .95) * (N @ (Rh @ A(0, 0, 1)) > -.2); C = C * (1 - w[:, None]) + _hex('#7a2f30') * w[:, None]
        ey = np.linalg.norm(np.stack([ax, hp_[:, 1], hp_[:, 2]], 1) - eyp, axis=1); w = _sm(er_ * (1.34 if not toon else 0) - ey, 0, er_ * .25); C = C * (1 - w[:, None] * .92) + dk * .7 * w[:, None] * .92; info.update(head=head, tail=tail, hp=hp_, ey=ey, tt=tt); return C
    SCENE['pet'] = True; er_ = {'cat': .245, 'shiba': .195, 'rabbit': .21, 'bear': .11, 'panda': .12, 'wolf': .135, 'lion': .14, 'tiger': .14, 'pug': .27, 'pomeranian': .225, 'corgi': .20, 'beagle': .21}.get(kind, .200) * (1.6 if toon else 1.); eyp = A(.42, -.72, .08) if kind not in ('rabbit',) else A(.72, -.42, .12); eyp = eyp + ((.0, -.02, .0) if cat else (0, 0, 0))
    o = clay(name, B, .05, res or (104 if not toon else 130), colors=paint, toon=toon); me = o.data; nv = len(me.vertices); V = np.zeros(nv * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3); pf = [tuple(p.vertices) for p in me.polygons]; F = np.array([p if len(p) == 4 else (*p, p[0]) for p in pf]); N = _normals(V, F); N = -N if ((V - V.mean(0)) * N).sum() < 0 else N; from mathutils.bvhtree import BVHTree; tree = BVHTree.FromPolygons(V.tolist(), pf); objs = [o]; T = (lambda c: _toon(c)) if toon else (lambda c: mat('plain', c, rough=.55)); c4 = np.zeros(nv * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', c4); lin = c4.reshape(-1, 4)[:, :3]; col = np.where(lin < .0031308, lin * 12.92, 1.055 * np.maximum(lin, 0) ** (1 / 2.4) - .055); fV, fF, fN, fC, fL, fD = [V], [F], [N], [col], [], []; off = nv
    # 目
    for s in (1, -1):
        e = A(eyp[0] * s, eyp[1], eyp[2]); c = hw(*e); h_ = tree.find_nearest(Vector(c)); sp = np.array(h_[0]); d = _nz(Rh @ A(s * (.30 if kind != 'rabbit' else 1.), -1, .08)); r = er_ * hr; vs, Fe, Ue = _ball(r); x_ = _nz(np.cross(A(0, 0, 1), d)); y_ = np.cross(d, x_); R_ = np.stack([x_, y_, d], 1); P = sp - _nz(np.array(h_[1])) * 0 - d * r * (.40 if not toon else .62); objs.append(_add(f'{name}_目{s}', _raw('目', vs @ R_.T + P, Fe, _peteye(eyc, kind in ('cat', 'fox'), toon), Ue)))
        if not toon:   # まぶた
            up = []; 
            for sgn, k0, th in ((1, .20, .16), (-1, -.40, .10)):
                g = np.linspace(-1.25, 1.25, 11); pts = [P + r * 1.03 * (x_ * math.sin(t) + (y_ * sgn * math.cos(t) * (.62 if sgn > 0 else .66)) + d * (.76 - .30 * abs(math.sin(t)))) for t in g]; objs.append(tube(f'{name}_まぶた{s}{sgn}', [tuple(p) for p in pts], [r * (.03 + th * math.cos(t * 1.15)) for t in g], mat('plain', '#1f1512', rough=.4), 6, True))
    # 鼻
    nw = r_ * hr * (.60 if not cat and kind != 'rabbit' else .30) * (1 if kind not in ('bear', 'panda') else .85); ncol = '#1a1414' if kind not in ('cat', 'rabbit', 'lion', 'tiger') else '#c07a70'; g = ball(f'{name}_鼻', (nw, nw * .72, nw * .66), (0, 0, 0), _toon(ncol) if toon else mat('plain', ncol, rough=.28), detail=3); gv = [np.array(v.co) for v in g.data.vertices]
    for v, p in zip(g.data.vertices, gv):
        x, y, z = (p - (0, 0, nw * .33 * 0)) / nw; z -= .66 if max(q_[2] for q_ in gv) > nw * 1.2 else 0; wd = 1. if z > 0 else 1 + z * .75; nl = math.exp(-((abs(x) - .46) / .16) ** 2 - ((z + .10) / .17) ** 2) * (y < 0) * .26; v.co = (ns + Rh @ (A(x * wd, y + nl, z) * nw)).tolist()
    objs.append(g)
    if op:   # 舌
        tg = [hw(0, -.62 - m_ * .35, je[2] + r_ * .46), hw(0, -.68 - m_ * .70, je[2] + r_ * .52), hw(0, -.76 - m_ * .98, je[2] + r_ * .46), hw(0, -.80 - m_ * 1.06, je[2] + r_ * .10), hw(0, -.80 - m_ * 1.04, je[2] - r_ * (.05 + .4 * op))]; rr_ = r_ * hr; X = []; Xw = Rh @ A(1, 0, 0)
        tg = _spl(np.array(tg), 12); ww = np.interp(np.linspace(0, 1, 12), [0, .4, .85, 1], [.34, .38, .34, .12]); tn = _nz(np.gradient(tg, axis=0)); up_ = _nz(np.cross(tn, Xw)); up_ = up_ * np.sign((up_[0] @ (Rh @ A(0, 0, 1))) or 1)
        for t, w, n_ in zip(tg, ww, up_):
            for a_ in np.linspace(0, 2 * np.pi, 10, endpoint=False): X.append(t + Xw * math.cos(a_) * w * rr_ + n_ * (math.sin(a_) * .10 - .10 * math.cos(a_ * 1.) ** 2 * -1 * .6) * rr_)
        objs.append(_add(name + '_舌', _raw('舌', np.array(X), np.array([[r * 10 + i, r * 10 + (i + 1) % 10, r * 10 + 10 + (i + 1) % 10, r * 10 + 10 + i] for r in range(11) for i in range(10)]), _toon('#e2747c') if toon else mat('plain', '#cf6a70', rough=.35))))
    # 耳: うすい葉の形。外側と、内側
    et, es = q['ear']; es *= hr; E = {'point': ((.52, .16, .60), (.26, .10, 1.), 1.02, .46, .10), 'flop': ((.60, .10, .52), (.52, -.16, -.86), 1.30, .50, .0), 'long': ((.34, .22, .72), (.13, .26, 1.), 2.5, .34, .12), 'round': ((.62, .20, .56), (.55, .06, .80), .62, .42, .16)}[et]; ec = _hex(c0 if coat not in ('fox', 'panda', 'wolf', 'mask') else c2); ec = _hex(c0) * .82 if kind in ('dog', 'golden', 'labrador') else _hex(c2) if kind in ('shepherd', 'pug', 'dalmatian') else ec
    for s in (1, -1):
        b_ = hw(E[0][0] * s, E[0][1], E[0][2]); d = _nz(Rh @ A(E[1][0] * s, E[1][1], E[1][2])); fw = _nz(Rh @ (A(s * .42, -1, .12) if et != 'flop' else A(-s * 1., .45, -.20))); fw = _nz(fw - d * (fw @ d)); sw = np.cross(d, fw); nu, nt = 11, 11; G = np.zeros((2, nt, nu, 3)); tt_ = np.linspace(-.12, 1, nt); pw = [np.interp(tt_, x, y) for x, y in ({'point': ([-.12, .15, .45, .75, .93, 1], [.92, 1., .82, .48, .19, .02]), 'flop': ([-.12, .1, .4, .7, .92, 1], [.55, .72, 1., .92, .50, .05]), 'long': ([-.12, .1, .45, .75, .94, 1], [.55, .72, 1., .85, .42, .04]), 'round': ([-.12, .2, .5, .8, .95, 1], [.85, 1., .98, .70, .35, .05])}[et],)][0]
        for j, t in enumerate(tt_):
            cen = b_ + d * es * E[2] * t + (fw * (-.05 * math.sin(t * 3)) * es if et != 'flop' else (fw * -(.30 * math.sin(max(0, t) * 2.6)) + Rh @ A(s * .08, 0, 0)) * es)
            for i, x in enumerate(np.linspace(-1, 1, nu)): cup = (x * x) * E[3] * (.62 if et != 'flop' else -.12) * pw[j]; base = cen + sw * x * pw[j] * es * E[3] + fw * es * cup * (1 - .4 * t); G[0, j, i] = base - fw * es * .055 * (1 - x * x) ** .5 * pw[j] ** .5; G[1, j, i] = base + fw * es * .012 * (1 - x * x) ** .5
        X = G.reshape(-1, 3); Q = []; K = lambda l, j, i: l * nt * nu + j * nu + i
        for j in range(nt - 1):
            for i in range(nu - 1): Q += [[K(0, j, i), K(0, j, i + 1), K(0, j + 1, i + 1), K(0, j + 1, i)], [K(1, j, i), K(1, j + 1, i), K(1, j + 1, i + 1), K(1, j, i + 1)]]
        Q = np.array(Q); Nq = _normals(X, Q)
        if (Nq[:nt * nu] @ fw).mean() > 0: Q = Q[:, ::-1]; Nq = -Nq
        t2 = np.tile(np.repeat(tt_, nu), 2); inn = np.repeat([0, 1], nt * nu); ed_ = np.tile(np.abs(np.linspace(-1, 1, nu)), nt * 2); cc = np.repeat(ec[None], len(X), 0); pk = (inn * _sm(.86 - ed_, 0, .25) * _sm(.88 - t2, 0, .25))[:, None] * (.85 if et != 'flop' else .5); cc = cc * (1 - pk) + _hex('#dba79a' if kind not in ('bear', 'panda', 'wolf') else '#5a4038') * pk
        if coat == 'fox': cc[:nt * nu] = _hex(c2)
        m2 = _raw(f'{name}_耳{s}', X, Q, _vcol(toon)); m2['uv'] = 'keep'; objs.append(_add(f'{name}_耳{s}', m2)); _setcol(m2, cc)
        fV.append(X); fF.append(Q + off); fN.append(Nq); fC.append(cc); off += len(X); fL.append(np.where(inn == 0, 1, _sm(ed_, .55, .8) * .8 + .0) * (.42 if et != 'flop' else .75)); fD.append(np.repeat(d[None], len(X), 0))
    # 毛
    if fl > 0:
        h_, tl_, hp_ = info['head'], info['tail'], info['hp']; nose = np.linalg.norm(V - ns, axis=1) / hr; face = h_ * _sm(-hp_[:, 1], -.10, .45); ln = np.ones(nv); lowz = _sm(V[:, 2], lg * 1.2, sh[2] - ch * .4); ln *= .34 + .66 * lowz; ln *= 1 + .55 * _sm(-N[:, 1], .2, .8) * _sm(sh[1] + ch * .2 - V[:, 1], 0, ch * .4) * (1 - h_) * _sm(V[:, 2] - sh[2] + ch * .9, 0, ch * .3); ln *= 1 + .5 * tl_ * bush; ln = ln * (1 - h_) + h_ * (.62 - .34 * _sm(-hp_[:, 1], -.2, .35) + .30 * _sm(np.abs(hp_[:, 0]), .55, .9) * _sm(-hp_[:, 2], -.1, .3)); ln *= 1 - .62 * h_ * _sm(-hp_[:, 1], .55, .85)
        if q['curly']: ln = np.maximum(ln, .62 * (1 - h_ * _sm(-hp_[:, 1], .45, .75) * .6))
        if 'mane' in info: ln = ln * (1 - info['mane']) + info['mane'] * 7.5
        mf = max(1., .010 / H / max(fl * ln.max(), 1e-6)); ln = np.where((nose < r_ * .42) | (info['ey'] < er_ * 1.12), 0, ln * fl)
        ln = np.where((h_ > .5) & (hp_[:, 1] < -.55) & (np.abs(hp_[:, 2] - (je[2] + r_ * .46)) < .10 + jo * .2) & (np.abs(hp_[:, 0]) < r_ * .9) & (op > 0), 0, ln)
        bodyf = A(0, 1., -.30); fD0 = np.repeat(bodyf[None], nv, 0); w = _sm(sh[2] - ch * .7 - V[:, 2], 0, ch * .4)[:, None]; fD0 = fD0 * (1 - w) + A(0, .12, -1.) * w; fr_ = V - (hd + Rh @ A(0, -1.25 - m_ * .3, -.10) * hr); fD0 = fD0 * (1 - h_[:, None]) + _nz(fr_) * h_[:, None]; ck = _sm(-N[:, 1], .3, .8)[:, None] * (1 - h_[:, None]) * (V[:, 1] < sh[1])[:, None]; fD0 = fD0 * (1 - ck) + A(0, -.05, -1.) * ck
        ti = np.clip((info['tt'] * sg).astype(int), 0, sg - 1); td = _nz(TP[1:] - TP[:-1])[ti]; fD0 = fD0 * (1 - tl_[:, None]) + td * tl_[:, None]; fL = [ln] + [x * fl * (1 if fl * H < .04 else .7) for x in fL]; fD = [fD0] + fD; objs.append(_furry(name + '_毛', np.concatenate(fV), np.concatenate(fF), np.concatenate(fN), np.clip(np.concatenate(fC) * 1.06, 0, 1), np.concatenate(fL), np.concatenate(fD), int(hairs), q['curly'], seed))
        if kind in ('cat', 'lion', 'tiger', 'rabbit', 'fox'):   # ひげ
            for s in (1, -1):
                for j in range(4): p = hw(s * r_ * .85, -.74 - m_ * .7, -.30 - .07 * j); e = p + Rh @ A(s * .9, .10 + .10 * j, .12 - .14 * j) * hr; objs.append(tube(f'{name}_ひげ{s}{j}', [tuple(p), tuple((p + e) / 2 + (0, 0, hr * .05)), tuple(e)], [hr * .008, hr * .006, hr * .001], mat('plain', '#f3efe8', rough=.5), 4, True))
    if collar: d = _nz(hd - n0); c_ = n0 + (hd - n0) * .50; e1 = A(1, 0, 0); e2 = np.cross(d, e1); rr = nr * 1.16 + fl * .45; cm = _toon(collar) if toon else mat('leather', collar); objs.append(tube(f'{name}_首輪', [tuple(c_ + (e1 * math.cos(t) + e2 * math.sin(t)) * rr) for t in np.linspace(0, 2 * math.pi, 32, endpoint=False)], hr * .10, cm, 8, close=True)); tp_ = c_ + _nz(A(0, -1, 0) - d * -d[1]) * (rr + hr * .10) - (0, 0, hr * .16); objs.append(ball(f'{name}_鈴', (hr * .13,) * 3, (tp_[0], tp_[1], tp_[2] - hr * .13), mat('metal', '#d8b25a', rough=.25)))
    if fl > 0:   # 体と毛を、同じ質感にまとめる
        for x in objs:
            if x.data.materials and x.data.materials[0].name.startswith('vcol'): x.data.materials[0] = _M['fur_']; l_ = x.data.uv_layers.get('UVMap') or x.data.uv_layers.new(name='UVMap'); l_.data.foreach_set('uv', np.tile(np.array([.9, .5], np.float32), len(x.data.loops)))
    o = join(name, objs); W = np.zeros(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', W); W = W.reshape(-1, 3); W[:, 2] = fz(W[:, 2]); W[:, 2] -= W[:, 2].min(); o.data.vertices.foreach_set('co', (W * H * (1 if short == 1 else 1 / max(1 - (sh[2] - ch * .9) * (1 - short), .3))).ravel()); o.data.update(); o.location = at; o.rotation_euler = (0, 0, math.radians(rot)); return o


API.update(animal=animal, ANIMALS=[*BREEDS, *(a for a in ANIMALS if a not in BREEDS)])


