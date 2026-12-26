# ---- 現実風の体: MakeHuman の CC0 データから、sculpt.py と同じ命令で使える土台を作る ----
_VB = {'root': 'hips', 'pelvis': 'hips', 'spine05': 'hips', 'spine04': 'spine', 'spine03': 'chest', 'spine02': 'chest', 'breast': 'chest', 'spine01': 'upperChest', 'neck01': 'neck', 'neck02': 'neck', 'neck03': 'neck', 'clavicle': 'Shoulder', 'shoulder01': 'Shoulder', 'upperarm01': 'UpperArm', 'upperarm02': 'UpperArm', 'lowerarm01': 'LowerArm', 'lowerarm02': 'LowerArm', 'wrist': 'Hand', 'upperleg01': 'UpperLeg', 'upperleg02': 'UpperLeg', 'lowerleg01': 'LowerLeg', 'lowerleg02': 'LowerLeg', 'foot': 'Foot'}
_VJ = dict(hips='spine05', spine='spine04', chest='spine03', upperChest='spine01', neck='neck01', head='head', Shoulder='clavicle', UpperArm='upperarm01', LowerArm='lowerarm01', Hand='wrist', UpperLeg='upperleg01', LowerLeg='lowerleg01', Foot='foot', Toes='toe2-1', Eye='eye')
_REX = {'joy': {'mouth-corner-puller': .7, 'eye-left-slit': .5, 'eye-right-slit': .5}, 'fun': {'mouth-corner-puller': .42, 'eye-left-slit': 0, 'eye-right-slit': 0}, 'angry': {'eyebrows-left-down': 1, 'eyebrows-right-down': 1, 'mouth-compression': .5, 'nose-compression': .4}, 'sorrow': {'eyebrows-left-inner-up': 1, 'eyebrows-right-inner-up': 1, 'mouth-depression': .7}, 'surprised': {'eyebrows-left-up': 1, 'eyebrows-right-up': 1, 'eye-left-opened-up': .8, 'eye-right-opened-up': .8, 'mouth-open': .45},
        'blink': {'eye-left-closure': 1, 'eye-right-closure': 1}, 'blink_l': {'eye-left-closure': 1}, 'blink_r': {'eye-right-closure': 1}, 'a': {'mouth-open': .9}, 'i': {'mouth-retraction': .7, 'mouth-open': .15}, 'u': {'mouth-pursing': .8, 'mouth-open': .15}, 'e': {'mouth-retraction': .4, 'mouth-open': .4}, 'o': {'mouth-pursing': .5, 'mouth-open': .6}}


def _blur3(X, E, n):
    for _ in range(n): X = _lap(X, E, .6)
    return X


def _blur(v, E, n):
    X = v[:, None].astype(float)
    for _ in range(n): X = _lap(X, E, .6)
    return X[:, 0]


# 整った顔: 平均の顔に足す量 (beauty=0〜1)
_BF = {'l-eye-scale-incr': .50, 'r-eye-scale-incr': .50, 'l-eye-height2-incr': .55, 'r-eye-height2-incr': .55, 'l-eye-height1-incr': .25, 'r-eye-height1-incr': .25, 'l-eye-corner2-up': .35, 'r-eye-corner2-up': .35, 'l-eye-bag-decr': .5, 'r-eye-bag-decr': .5, 'l-eye-eyefold-up': .35, 'r-eye-eyefold-up': .35, 'nose-scale-horiz-decr': .45, 'nose-width2-decr': .35, 'nose-width3-decr': .30, 'nose-point-width-decr': .35, 'nose-flaring-decr': .35, 'nose-scale-depth-decr': .12, 'nose-point-up': .15,
       'mouth-lowerlip-volume-decr': .42, 'mouth-upperlip-volume-decr': .45, 'mouth-scale-depth-decr': .55, 'mouth-trans-backward': .22, 'mouth-scale-horiz-decr': .10, 'mouth-cupidsbow-incr': .30, 'mouth-angles-up': .30, 'head-fat-decr': .50, 'chin-width-decr': .55, 'head-oval': .35, 'chin-height-decr': .15, 'l-cheek-bones-incr': .25, 'r-cheek-bones-incr': .25, 'neck-scale-horiz-decr': .45}
_BM = {'l-eye-scale-incr': .30, 'r-eye-scale-incr': .30, 'l-eye-height2-incr': .40, 'r-eye-height2-incr': .40, 'l-eye-height1-incr': .15, 'r-eye-height1-incr': .15, 'l-eye-bag-decr': .5, 'r-eye-bag-decr': .5, 'l-eye-corner2-up': .15, 'r-eye-corner2-up': .15, 'nose-scale-horiz-decr': .50, 'nose-width2-decr': .35, 'nose-width3-decr': .25, 'nose-flaring-decr': .3, 'nose-scale-depth-decr': .60, 'nose-hump-decr': .4, 'mouth-lowerlip-volume-decr': .15, 'mouth-scale-depth-decr': .35, 'mouth-angles-up': .20, 'head-fat-decr': .55, 'chin-width-decr': .12, 'chin-prominent-incr': .25, 'chin-bones-incr': .20, 'nose-scale-vert-decr': .28, 'l-cheek-bones-incr': .35, 'r-cheek-bones-incr': .35, 'head-oval': .15}


def _real_body(b, name, sex, height, p):
    H = _hd(); V = H['V'].astype(float).copy(); age = max(5, min(90, p['age'])); we, mu = p['weight'], p['muscle']; race = p['race']; race = {'asian': 1 - .42 * p.get('beauty', .9), 'european': .42 * p.get('beauty', .9)} if race == 'asian' else race; sx = [('male' if sex == 'male' else 'female', 1)]
    ag = [('child', 1)] if age <= 11 else [('child', (22 - age) / 11), ('young', (age - 11) / 11)] if age < 22 else [('young', 1)] if age <= 28 else [('young', max(0, (85 - age) / 57)), ('old', min(1, (age - 28) / 57))]; tri = lambda x, n: [('min' + n, max(0, 1 - 2 * x)), ('average' + n, 1 - abs(2 * x - 1)), ('max' + n, max(0, 2 * x - 1))]; rc = race if isinstance(race, dict) else {race: 1}
    for s, a in sx:
        for g, w in ag:
            for r, c in rc.items(): _target(V, f'{ {"european": "caucasian"}.get(r, r)}-{s}-{g}', w * c / sum(rc.values()))
            for m, c in tri(mu, 'muscle'):
                for k, d in tri(we, 'weight'):
                    if w * c * d > .001: _target(V, f'universal-{s}-{g}-{m}-{k}', w * c * d)
            if g == 'young': _target(V, s + '-ideal', w * .6)
    q = _RNG(p['seed'] * 31 + 5)
    if p['seed']:
        for t in ('nose-width2', 'nose-scale-vert', 'nose-scale-depth', 'nose-hump', 'mouth-scale-horiz', 'mouth-upperlip-volume', 'mouth-lowerlip-volume', 'chin-width', 'chin-height', 'chin-prominent', 'head-scale-horiz', 'head-fat', '@eye-scale', '@eye-height2', '@cheek-bones', '@cheek-volume', '@ear-scale'):
            w = float(q.uniform(-.55, .55)); e = '-incr' if w > 0 else '-decr'
            for z in (('l-', 'r-') if t[0] == '@' else ('',)): _target(V, z + t.lstrip('@') + e, abs(w))
    for k, w in (_BM if sex == 'male' else _BF).items(): _target(V, k, w * p.get('beauty', .9))
    for k, w in p['face'].items():
        ns = [k] if k in H['names'] else [z + k + e for z in ('', 'l-', 'r-') for e in ({True: ('-incr', '-up', '-out', '-convex', '-forward', ''), False: ('-decr', '-down', '-in', '-concave', '-backward')}[w >= 0]) if z + k + e in H['names']]
        if not ns: raise ValueError(f'顔の項目「{k}」はありません。print(human_faces()) で一覧が見られます')
        for n in ns: _target(V, n, abs(w))
    FB, TB = H['F_body'].astype(int), H['T_body'].astype(int); fb = np.unique(FB); hgt = height or (1.08 + (age - 5) * .058 if age < 12 else 1.48 + (age - 12) * .017 if age < 18 else 1.62) + (.13 if sex == 'male' and age >= 16 else 0); sc = hgt * 10 / (V[fb, 1].max() - V[fb, 1].min()); V *= sc; V[:, 1] -= V[fb, 1].min(); bn = [x[0] for x in H['bones']]; bi = H['bi']; D = {}
    for e, t in _REX.items():
        X = np.zeros_like(V)
        for k, w in t.items(): _target(X, 'ex-' + k, w)
        D[e] = X * sc
    GR, GT = _skeleton(V, {'base': 'tpose', 'leg_L': (0, 3), 'leg_R': (0, 3), 'hand': 0}); wi, ww = H['wi'], H['ww'].astype(float); ww /= np.maximum(ww.sum(1, keepdims=True), 1e-9); P = _skin(V, wi, ww, GR, GT); foot = P[fb, 1].min(); P[:, 1] -= foot; J = np.array([V[x[2]].mean(0) for x in H['bones']]); JT = np.einsum('nij,nj->ni', GR, J) + GT - (0, foot, 0)
    # 骨の名前と重みを、同じ形にそろえる
    names, par = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head'], [-1, 0, 1, 2, 3, 4]; src = [_VJ[n] for n in names]
    for s, x in (('left', 'L'), ('right', 'R')):
        i0 = len(names); names += [s + n for n in ('Shoulder', 'UpperArm', 'LowerArm', 'Hand')]; par += [3, i0, i0 + 1, i0 + 2]; src += [f'{_VJ[n]}.{x}' for n in ('Shoulder', 'UpperArm', 'LowerArm', 'Hand')]
        for k, f in enumerate(('Thumb', 'Index', 'Middle', 'Ring', 'Little')):
            for j, g in enumerate(('Proximal', 'Intermediate', 'Distal')): par.append(i0 + 3 if j == 0 else len(names) - 1); names.append(s + f + g); src.append(f'finger{k + 1}-{j + 1}.{x}')
        i1 = len(names); names += [s + n for n in ('UpperLeg', 'LowerLeg', 'Foot', 'Toes')]; par += [0, i1, i1 + 1, i1 + 2]; src += [f'{_VJ[n]}.{x}' for n in ('UpperLeg', 'LowerLeg', 'Foot', 'Toes')]; names.append(s + 'Eye'); par.append(5); src.append('eye.' + x)
    jx = {n: i for i, n in enumerate(names)}
    def to(n):
        r, _, x = n.partition('.'); s = {'L': 'left', 'R': 'right'}.get(x, '')
        if r[:6] == 'finger': return s + ('Thumb', 'Index', 'Middle', 'Ring', 'Little')[int(r[6]) - 1] + ('Proximal', 'Intermediate', 'Distal')[int(r[8]) - 1]
        if r[:3] == 'toe': return s + 'Toes'
        if r[:4] == 'meta': return s + 'Hand'
        t = _VB.get(r, 'head'); return s + t if t[0].isupper() else t
    mp = np.array([jx[to(n)] for n in bn]); W = np.zeros((len(V), len(names))); [np.add.at(W, (np.arange(len(V)), mp[wi[:, k]]), ww[:, k]) for k in range(4)]
    idx = np.full(len(V), -1); idx[fb] = np.arange(len(fb)); T4 = idx[FB]; b.F = np.concatenate([T4[:, [0, 1, 2]], T4[:, [0, 2, 3]]]); U4 = H['VT'].astype(float)[TB]; b.UV = np.concatenate([U4[:, [0, 1, 2]], U4[:, [0, 2, 3]]]); ok = (b.F[:, 0] != b.F[:, 1]) & (b.F[:, 1] != b.F[:, 2]) & (b.F[:, 0] != b.F[:, 2]); b.F, b.UV = b.F[ok], b.UV[ok]
    b.jn, b.jp, b.jx, b.J = names, np.array(par), jx, _BL(JT[[bi[s] for s in src]]); b.V, b.W = _BL(P)[fb], W[fb]; b.M = {e: _BL(X)[fb] for e, X in D.items()}; hv = b.W[:, 5] > .5; b.G = np.where(hv[b.F].all(1), 1, 0); b.k = hgt / 1.62 * (.80 if age > 14 else .86)
    E_ = _nbr(b.F, len(b.V)); bw = np.zeros(len(V)); [np.add.at(bw, np.arange(len(V)), ww[:, k] * np.isin(wi[:, k], [bi['breast.L'], bi['breast.R']])) for k in range(4)]; bw = bw[fb]; z0_ = b.J[jx['leftUpperLeg']][2]; ce_ = [b.V[(bw > bw.max() * .8) & (b.V[:, 0] * g > 0)].mean(0) for g in (1, -1)] if bw.max() > 0 else []; rb_ = .082 * hgt / 1.62; dd_ = np.min([np.hypot(b.V[:, 0] - c[0], b.V[:, 2] - c[2]) for c in ce_], axis=0) / rb_ if len(ce_) else np.ones(len(b.V)) * 9; armw = b.W[:, jx['leftUpperArm']] + b.W[:, jx['rightUpperArm']] + b.W[:, jx['leftShoulder']] * .5 + b.W[:, jx['rightShoulder']] * .5; f0_ = (1 - _sm(dd_, .95, 1.2)) * (b.V[:, 1] < b.J[jx['chest']][1] - .02) * (1 - _sm(armw, .05, .3)); fr_ = np.maximum(0 * f0_, _sm(.075 - np.abs(b.V[:, 0]), 0, .03) * _sm(b.V[:, 2], z0_ - .13, z0_ - .09) * _sm(-b.V[:, 2], -z0_ - .03, -z0_ + .02)); m0 = b.V.copy()
    si = np.flatnonzero(f0_ > 0); e2 = E_[f0_[E_[:, 0]] > 0]; ix_ = np.unique(np.concatenate([si, e2.ravel()])); mp_ = np.full(len(b.V), -1); mp_[ix_] = np.arange(len(ix_)); e3 = mp_[e2]; q_ = b.V[ix_]; f3_ = f0_[ix_]
    for i_ in range(700): q_ = _lap(q_, e3, .9, f3_)
    n_ = _nz(_blur3(_vn(b.V, b.F)[ix_], e3, 20)); h_ = ((b.V[ix_] - q_) * n_).sum(1); u_ = np.clip(1 - (dd_[ix_] * .95) ** 2, 0, 1); dome = u_ ** 1.35 * np.sqrt(f3_); q_ = q_ + n_ * (dome * np.quantile(h_[u_ > .5], .9) * (.62 if sex != 'male' else .35))[:, None] if (u_ > .5).any() else q_; b.V[ix_] = q_
    for i_ in range(80): b.V = _lap(b.V, E_, .6 if i_ % 2 == 0 else -.5 if i_ < 60 else .3, fr_)   # 体は人形のようになめらかに
    dom = np.array(bn)[wi[:, 0]]; headv = mp[wi[:, 0]] == 5; el, er = V[np.unique(H['F_helper-l-eye'])], V[np.unique(H['F_helper-r-eye'])]; ec = (el.mean(0) + er.mean(0)) / 2; ed = np.linalg.norm(el.mean(0) - er.mean(0)); U = (V - ec) / ed
    # 肌の色のもと
    base = _hex({'pale': '#f4dccf', 'light': '#efd0ba', 'medium': '#d8ab8a', 'tan': '#b98462', 'brown': '#8a5a3d', 'dark': '#5c3a29'}.get(p['skin'] or ({'asian': 'light', 'african': 'dark'}.get(race, 'pale') if isinstance(race, str) else 'light'), p['skin'] or '#efd0ba')).astype(float); y = V[:, 1]; lip = np.clip(_mask(('mouth-upperlip-volume-incr', 'mouth-lowerlip-volume-incr')) * 2.2 - .35, 0, 1); ear_ = np.clip(np.abs(U[:, 0]) * 1.4 - 1.35, 0, 1) * headv; nos = np.clip(1 - np.linalg.norm((U - [0, -.62, .55]) / [.42, .4, .5], axis=1), 0, 1); chk = np.clip(1 - np.linalg.norm((np.abs(U) - [.78, .62, .2]) / [.55, .5, .8], axis=1), 0, 1) * (U[:, 1] < -.1) * headv
    lid = np.clip(1.15 - np.linalg.norm((np.stack([np.abs(U[:, 0]) - .5, U[:, 1], U[:, 2] - .15], 1)) / [.42, .3, .6], axis=1), 0, 1) * headv; ext = np.isin(dom, [x for x in bn if x[:6] == 'finger' or x[:3] == 'toe']) * 1.; brd = np.clip(1.2 - np.linalg.norm((U - [0, -1.45, .1]) / [1.0, .75, 1.2], axis=1), 0, 1) * headv * (1 - lip) * (U[:, 1] < -.85)
    ang = np.degrees(np.arctan2(np.abs(U[:, 0]), U[:, 2] + 1.35)); line = np.interp(ang, [0, 22, 38, 52, 62, 80, 100, 130, 180], [1.2, 1.15, .88, .5, .15, -.05, -.75, -1.05, -1.15]); scalp_ = np.clip((U[:, 1] - line) / .16 + .5, 0, 1) * headv
    C = np.repeat(base[None], len(V), 0); mix = lambda c, col, k: c * (1 - k[:, None]) + col * k[:, None]; C = mix(C, C * [1.01, .74, .68], np.clip(nos * .26 + chk * (.20 if sex != 'male' else .10) + ear_ * .45 + ext * .32 + lid * .2, 0, .75)); C = mix(C, base * ([.93, .62, .62] if sex != 'male' else [.94, .80, .77]), lip * .85); C = mix(C, C * .86, lid * .3)
    b.C = np.concatenate([C, lip[:, None], (nos + lid * .5)[:, None], scalp_[:, None], brd[:, None]], 1)[fb]; b.age, b.real, b.base_, b.p = age, True, base, p; b.hairc = None; b.cap_ = None
    # 目とまつ毛、口
    b.eyes_, b.lash_, b.rimi = {}, {}, {}; kd = _KD(len(fb)); PB = _BL(P); [kd.insert(PB[i].tolist(), k) for k, i in enumerate(fb.tolist())]; kd.balance()
    for sd, x in (('L', 'l'), ('R', 'r')):
        q_ = P[np.unique(H[f'F_helper-{x}-eye'])]; c = (q_.max(0) + q_.min(0)) / 2; r = (q_.max(0) - q_.min(0)).max() / 2 * .985; b.eyes_[sd] = (_BL(c), r * .1); LF = H[f'F_helper-{x}-eyelashes'].astype(int); u = np.unique(LF); rr = np.linalg.norm(P[u] - c, axis=1); inner = u[rr < np.quantile(rr, .4)]; b.rimi[sd] = np.unique([kd.find(PB[i].tolist())[1] for i in inner]); z_ = np.full(len(V), -1); z_[u] = np.arange(len(u)); q4 = P[LF] - c; R_ = np.linalg.norm(q4, axis=2) / r - 1; lt = np.stack([q4[..., 0] / r * .5 + .5, np.clip((R_ - R_.min()) / (R_.max() - R_.min()), 0, 1)], -1); b.lash_[sd] = (PB[u], z_[LF], lt, {e: _BL(X)[u] for e, X in D.items()})
    lu, ll = _mask(('mouth-upperlip-volume-incr',))[fb], _mask(('mouth-lowerlip-volume-incr',))[fb]; m_ = np.flatnonzero((lu > .08) & (ll > .08) & (np.abs(b.V[:, 0]) < ed * .06)); b.mouth = m_ if len(m_) > 5 else np.flatnonzero(b.C[:, 3] > .7); b.rim = b.rimi; b.teeth = {g: (PB[np.unique(H['F_helper-' + g])], np.unique(H['F_helper-' + g], return_inverse=True)[1].reshape(H['F_helper-' + g].shape), {e: _BL(X)[np.unique(H['F_helper-' + g])] for e, X in D.items()}) for g in ('upper-teeth', 'lower-teeth', 'tongue')}
    _fit(b, p.get('fit') or {}, sex, hgt); b.bz = float(b.J[jx['chest']][2] * .45 + b.J[jx['upperChest']][2] * .55); SCENE['look'] = 'real'; return b


def _fit(b, q, sex, hgt):   # 体形: 骨ごとの伸び縮み
    m = sex == 'male'; be = b.p.get('beauty', .9) if b.age > 14 else 0; g = lambda k, d: float(q.get(k, 1.)) * (1 + (d - 1) * be); head, legs, arms, sh, th, wa, hi, hands, feet, nk = (g(k, d) for k, d in (('head', .94), ('legs', 1.075), ('arms', 1.0), ('shoulders', .93 if m else .87), ('thick', .95 if m else .90), ('waist', .94 if m else .90), ('hips', .97 if m else .95), ('hands', .97), ('feet', .95), ('neck', 1.06))); fin = ('Index', 'Middle', 'Ring', 'Little', 'Thumb', 'Hand'); V, J = b.V, b.J; n = len(b.jn); S = np.ones((n, 3)); L = np.ones(n)
    for k, i in b.jx.items():
        if k == 'head' or 'Eye' in k: S[i] = head; L[i] = head
        elif any(z in k for z in fin): S[i] = hands; L[i] = hands
        elif 'Arm' in k: th_ = th * (.93 if m else .97); S[i] = (arms, th_, th_); L[i] = arms
        elif 'Leg' in k: S[i] = (th, th, legs); L[i] = legs
        elif 'Foot' in k or 'Toes' in k: S[i] = feet; L[i] = feet
        elif k == 'neck': S[i] = (th ** .7, th ** .7, nk); L[i] = nk
        elif 'Shoulder' in k: S[i] = (sh, (1 + th) / 2, (1 + th) / 2)
        else: S[i] = ((sh + 1) / 2 if k == 'upperChest' else 1, (1 + th) / 2, 1)
    N = J.copy()
    for i in range(n):
        p = b.jp[i]
        if p >= 0: o = J[i] - J[p]; N[i] = N[p] + (o * (sh, 1, 1) if 'Shoulder' in b.jn[i] or 'UpperArm' in b.jn[i] else o * (hi, 1, 1) if 'UpperLeg' in b.jn[i] else o * L[p])
    X = np.zeros_like(V)
    for i in range(n): w = b.W[:, i]; k = w > 0; X[k] += w[k, None] * ((V[k] - J[i]) * S[i] + N[i])
    J2 = lambda k: N[b.jx[k], 2]; tor = 1 - sum(b.W[:, i] for k, i in b.jx.items() if 'Arm' in k or any(z in k for z in fin) or k == 'head' or 'Eye' in k); f = lambda c, r: np.exp(-((X[:, 2] - c) / r) ** 2) * tor; cw = (J2('chest') + J2('spine')) / 2; y0 = N[b.jx['spine'], 1]; kx = 1 + (wa - 1) * f(cw, .085) + (hi - 1) * f(J2('hips') - .03, .11); X[:, 0] *= kx; X[:, 1] = y0 + (X[:, 1] - y0) * (1 + (kx - 1) * .7)
    lo = X[:, 2].min(); k = hgt / (X[:, 2].max() - lo); hj, hn = J[b.jx['head']], N[b.jx['head']]; T = lambda A: ((A - hj) * head + hn - (0, 0, lo)) * k; b.V, b.J = (X - (0, 0, lo)) * k, (N - (0, 0, lo)) * k; hs = head * k; b.M = {e: m_ * hs for e, m_ in b.M.items()}; b.eyes_ = {s: (T(c), r * hs) for s, (c, r) in b.eyes_.items()}; b.lash_ = {s: (T(A), F, u, {e: m_ * hs for e, m_ in M.items()}) for s, (A, F, u, M) in b.lash_.items()}; b.teeth = {g_: (T(A), F, {e: m_ * hs for e, m_ in M.items()}) for g_, (A, F, M) in b.teeth.items()}; b.k *= hs


def _strand(col, name):   # 髪の束の絵(4種類): 細い線を重ねる
    key = 'rhair_' + name + '_'.join('%.2f' % x for x in col)
    if key in _M: return _M[key]
    n = 512; r = _RNG(9); vv = np.arange(n) / n; xx = np.arange(128)[None]; al = np.zeros((n, n), np.float32); s = np.zeros((n, n), np.float32) + .72   # 細い線。先へいくほど細くなって消える
    for g in range(4):
        A, B = al[:, g * 128:(g + 1) * 128], s[:, g * 128:(g + 1) * 128]
        for i in range(34):
            x0 = r.uniform(8, 120); am, ph, en = r.uniform(-7, 7), r.uniform(0, 6), r.uniform(.66, 1.0); wd = r.uniform(1.6, 3.4); sh = r.uniform(.62, 1.35); xs = x0 + am * np.sin(vv * 4 + ph) + (64 - x0) * .35 * vv ** 2; w_ = wd * np.sqrt(np.clip(1 - vv / en, 0, 1)) * np.minimum(1, vv * 12 + .4); d = np.abs(xx - xs[:, None]); c = np.clip(w_[:, None] - d + .5, 0, 1); hi = c > A * .98; B[:] = np.where(hi, sh * (1.08 - .30 * np.clip(d / np.maximum(w_[:, None], .3), 0, 1)), B); A[:] = np.maximum(A, c)
    al[:, ::128] = 0; al[:, 127::128] = 0; s *= np.repeat(np.array([.84, 1.0, 1.14, .93], np.float32), 128)[None]; m = _matimg(key, np.clip(col * 1.1 * s[..., None] * (.62 + .55 * np.minimum(1, vv[:, None, None] * 2.2)), 0, 1).astype(np.float32), rough=.5, alpha=al); m.name = key[:50]; return m


def _cards(name, L, W, Nn, var, m, b, w):
    """細い毛の板。L [本数,点,3] W [本数,点] Nn 外向き。Blender の座標"""
    n, k = L.shape[:2]; t = _nz(np.gradient(L, axis=1)); sd = _nz(np.cross(t, Nn)); X = np.stack([L - sd * W[..., None], L + sd * W[..., None]], 2).reshape(-1, 3); nn = _nz(np.cross(sd, t)); nn = nn * np.sign((nn * Nn).sum(-1, keepdims=True) + 1e-9); nn = _nz(nn * .4 + Nn * .6); NN = np.repeat(nn[:, :, None], 2, 2).reshape(-1, 3)
    i = (np.arange(n)[:, None] * k + np.arange(k - 1)) * 2; F = np.stack([i, i + 1, i + 3, i + 2], -1).reshape(-1, 4); u0 = np.asarray(var)[:, None] * .25; v = np.tile(np.linspace(0, .998, k), (n, 1)); U = np.stack([np.stack([u0 + .01 + 0 * v, v], -1), np.stack([u0 + .24 + 0 * v, v], -1)], 2).reshape(-1, 2)
    o = _mk(name, X, F.tolist(), m, b, U, w, 180.); _AT[name]['nrm'] = NN; o.data['smooth'] = -1.; return o


def _real_hair(name, b, paths, color, bone):
    """毛束の通り道を、たくさんの細い毛の板に分ける"""
    r = _RNG(len(name) * 7 + 5); c = np.clip(np.array(_hex(color), float), 0, 1); hc = _hc(b)[0]; m = _strand(c, ''); K = 18; Ls, Ws, Ns = [], [], []; b.hairc = c; t = b.tree('noarm')
    for P, w, th in paths:
        s0 = np.linspace(0, 1, len(P)); s = np.linspace(0, 1, K); w = np.interp(s, s0, w); Q = np.stack([np.interp(s, s0, P[:, i]) for i in range(3)], 1); T = _nz(np.gradient(Q, axis=0)); h = Q - hc; h[:, 2] = np.where(h[:, 2] > 0, h[:, 2], 0); O = _nz(h + 1e-9); O = _nz(O - T * (O * T).sum(1, keepdims=True)); S = np.cross(T, O); wm = max(float(w.max()), .003); n = int(np.clip(wm * 2 / .0042, 3, 16)); prof = np.maximum(w / wm, .22) * .55 + .45
        for i in range(n):
            a = (i + .5) / n * 2 - 1 + r.uniform(-.25, .25); d = r.uniform(-.004, .007) * b.k; e = r.uniform(.86, 1.06); ss = np.clip(s * e, 0, 1); q = np.stack([np.interp(ss, s, Q[:, k]) for k in range(3)], 1) + S * (a * wm * prof)[:, None] + O * (d + .003 * b.k + .004 * b.k * (1 - a * a)) * np.minimum(1, s * 5 + .25)[:, None]; f = r.uniform(0, 6.28); q = q + S * (np.sin(s * 5 + f) * .0025 * b.k * s)[:, None]; Ls.append(q); Ws.append(np.interp(s, [0, .15, .7, 1], [.0038, .0058, .0050, .0018]) * b.k * 1.15); Ns.append(O)
    L, W, N = np.array(Ls), np.array(Ws), np.array(Ns)
    if bone == 'head': X = np.repeat(L[:, :, None], 2, 2).reshape(-1, 3); Wt = np.zeros((len(X), len(b.jn))); nz = b.J[b.jx['neck'], 2]; k = _sm(nz + .03 - X[:, 2], 0, .3) * .65; Wt[:, b.jx['head']] = 1 - k; Wt[:, b.jx['upperChest']] = k
    else: Wt = bone
    o = _cards(name, L, W, N, r.integers(0, 4, len(L)), m, b, Wt); b.hairs.append(o.name); return o


def _real_face(b):   # 目玉、まつ毛、まゆ、歯
    made = []; hd = b.jx['head']; q = b.items.get('iris') or {}; col = q.get('color', '#4a2e1c'); nr = lambda n: b.name + n
    for sd in 'LR':
        c, r = b.eyes_[sd]; vs, fs, uv = _ball(r); X = np.stack([vs[:, 0], -vs[:, 2], vs[:, 1]], 1) + c; sz = q.get('look', (0, 0)); a, e = -sz[0] * .06, sz[1] * .06; Rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); Rx = np.array([[1, 0, 0], [0, math.cos(-e), -math.sin(-e)], [0, math.sin(-e), math.cos(-e)]]); X = (X - c) @ (Rz @ Rx).T + c; key = np.unique(np.round(X, 7), axis=0)
        me = bpy.data.meshes.new(nr('_目' + sd)); me.from_pydata(X.tolist(), [], fs.tolist()); me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.reshape(-1, 2).astype(np.float32).ravel()); me['uv'] = 'keep'; me['smooth'] = 180.; me.update(); o = _obj(nr('_目' + sd), me, (0, 0, 0), (0, 0, 0), _eye(col), 'keep', 180.); _AT[o.name] = dict(b=b, w='head', n=len(X)); made.append(o.name)
        X, F, lt, M = b.lash_[sd]; dn_ = X[:, 2] < c[2] - .001; rd_ = np.linalg.norm(X - c, axis=1); X = np.where(dn_[:, None], c + (X - c) * ((r * 1.0 + (rd_ - r) * .35) / np.maximum(rd_, 1e-6))[:, None], c + (X - c) * ((r + (rd_ - r) * 1.12) / np.maximum(rd_, 1e-6))[:, None]); X = X + sum((M[e] * v for e, v in b.ex.items()), np.zeros_like(X)); me = _raw('まつ毛', X, F, _lash(), lt); o = bpy.data.objects.new(nr('_まつ毛' + sd), me); bpy.context.scene.collection.objects.link(o); _AT[o.name] = dict(b=b, w='head', n=len(me.vertices)); made.append(o.name)
    if b.ex.get('a', 0) + b.ex.get('surprised', 0) + b.ex.get('o', 0) + b.ex.get('e', 0) > .1:
        for g, (X, F, M) in b.teeth.items(): X = X + sum((M[e] * v for e, v in b.ex.items()), np.zeros_like(X)); me = _raw(g, X, F, mat('plain', '#e9e2d3' if g != 'tongue' else '#a84c4a', rough=.28)); o = bpy.data.objects.new(nr('_' + g), me); bpy.context.scene.collection.objects.link(o); _AT[o.name] = dict(b=b, w='head', n=len(me.vertices)); made.append(o.name)
    q = b.items.get('brow') or {}; c = np.array(_hex(q.get('color') or (_mul(_hex2(b.hairc), .82) if b.hairc is not None else '#2a1c14')), float); r = _RNG(7); L, N = [], []; t = b.tree('head'); male = b.sex == 'male'; el = b.eyes_['L'][0]; er = b.eyes_['R'][0]; ec, ed = (el + er) / 2, float(np.linalg.norm(el - er)); th = q.get('thick', 3.) / 3; an = math.tan(math.radians(q.get('angle', 0))); y0 = q.get('y', 0) * .001; dl = sum((b.M[e] * v for e, v in b.ex.items()), np.zeros_like(b.V))
    ln_ = q.get('len', 1.); cv = q.get('curve', 1.)
    for i in range(420):
        u = r.uniform(0, 1); g = 1 if i % 2 else -1; x = (.185 + u * .68 * ln_) * ed; wd = (.040 if male else .032) * th * np.interp(u, [0, .2, .6, 1], [.55, .95, .85, .16]); z = (.405 if not male else .36) * ed + ed * cv * np.interp(u, [0, .3, .62, 1], [0, .035, .062 if not male else .045, -.012]) + r.uniform(-1, 1) * wd * ed + y0 + (u - .3) * ed * .6 * an; h = t.ray_cast(Vector((g * x, ec[1] - .2, ec[2] + z)), Vector((0, 1, 0)))
        if h[0] is None: continue
        if u < .12 and r.uniform(0, 1) < .45: continue
        nn = np.array(h[1]); d = np.array([g * 1., 0, np.interp(u, [0, .2, .6, 1], [.75, .30, .05, -.35]) + r.uniform(-.12, .12)]); d = _nz(d - nn * (d @ nn)); L.append([np.array(h[0]) + d * k * .0030 * b.k * 1.2 + nn * (.0002 + .0007 * k * (3 - k) / 2) for k in range(4)]); N.append([nn] * 4)
    if L: L, N = np.array(L), np.array(N); o = _cards(nr('_まゆ'), L, np.full(L.shape[:2], .00030) * [1, 1, .8, .3] * b.k * 1.2, N, r.integers(0, 4, len(L)), _strand(c, 'まゆ'), b, 'head'); _AT[o.name].update(face=True); made.append(o.name)
    bd = b.p.get('beard', 0)
    if bd:
        m_ = b.C[:, 6]; f = b.F[(m_[b.F] > .35).all(1)]
        if len(f): n = int(4200 * min(1, bd + .35)); i = r.integers(0, len(f), n); u, v = r.random(n)[:, None], r.random(n)[:, None]; k = (u + v > 1); u, v = np.where(k, 1 - u, u), np.where(k, 1 - v, v); Nv = _vn(b.V, b.F); A = lambda X: X[f[i, 0]] * (1 - u - v) + X[f[i, 1]] * u + X[f[i, 2]] * v; p, nn = A(b.V), _nz(A(Nv)); d = _nz(nn * .5 + [0, -.15, -1.]); ln = .0055 + .008 * bd + .05 * max(0, bd - .6); L = np.stack([p + d * k / 3 * ln + nn * .0008 for k in range(4)], 1); o = _cards(nr('_ひげ'), L, np.full(L.shape[:2], .00075) * [1, 1, .8, .5], np.repeat(nn[:, None], 4, 1), r.integers(0, 4, n), _strand(c, 'ひげ'), b, 'head'); _AT[o.name].update(face=True); made.append(o.name)
    return made


def _real_skin(b, m):   # 肌の絵: 赤み、毛穴、しみ、髪の生えぎわ
    n = 1024; N = _vn(b.V, b.F); f = b.F; P1 = _posmap(b.C[f][..., :3], b.C[f][..., 3:6], b.UV, n); pm = _posmap(b.V[f], N[f], b.UV, n); C, X, M = P1[0].copy(), P1[1], P1[2]; Bd = _posmap(np.repeat(b.C[f][..., 6:7], 3, 2), N[f], b.UV, n)[0][..., 0]; hcol = b.hairc; lip, nl, sc = _posmap(np.zeros_like(b.V[f]) + b.C[f][..., 3:4], np.repeat(b.C[f][..., 4:5], 3, 2) * 1., b.UV, n)[0][..., 0], None, None
    sm = lambda A: _posmap(np.repeat(A[f][..., None], 3, 2), N[f], b.UV, n)[0][..., 0]; nl, sc = sm(b.C[:, 4]), sm(b.C[:, 5]); s = b.p['seed']; f1, f2, f3 = noise(n, 2.2, 3 + s), noise(n, 1.0, 4 + s), noise(n, .2, 5 + s); im = C * (1 + (f1[..., None] - .5) * [.03, .055, .06] + (f2[..., None] - .5) * [.03, .04, .04])
    if b.age > 45: q = np.clip((noise(n, 1.1, 9 + s) - .78) * 6, 0, 1)[..., None] * min(1, (b.age - 45) / 30) * .35; im = im * (1 - q * [.35, .5, .55])
    if hcol is not None: im = im + (hcol * .55 + b.base_ * .03 - im) * (sc * .97)[..., None]
    bd = b.p.get('beard', 0)
    if bd: c = hcol if hcol is not None else np.array([.12, .09, .07]); k = np.clip(Bd * bd, 0, .85)[..., None]; im = im * (1 - k) + (im * .55 + c * .3) * k
    mk = b.p.get('makeup', .7 if b.sex != 'male' else .25); P = pm[0]; col_ = _hex(b.p.get('shadow') or '#a8605c').astype(float)
    for sd in 'LR':
        rv = b.V[b.rim[sd]]; c = b.eyes_[sd][0]; up = rv[rv[:, 2] > np.interp(rv[:, 0], [rv[:, 0].min(), rv[:, 0].max()], [rv[rv[:, 0].argmin(), 2], rv[rv[:, 0].argmax(), 2]])]; up = up[np.argsort(up[:, 0])]; up = _spl(up, 40) if len(up) > 3 else up; lw = rv[np.argsort(rv[:, 0])]; k = np.flatnonzero((np.linalg.norm(P - c, axis=2) < .034 * b.k).ravel() & pm[2].ravel())
        if not len(k): continue
        q = P.reshape(-1, 3)[k]; dm = np.linalg.norm(q[:, None] - up[None], axis=2); d = dm.min(1); hi = q[:, 2] - up[dm.argmin(1), 2]; dl = np.linalg.norm(q[:, None] - lw[None], axis=2).min(1); line = np.exp(-(d / (.0011 * b.k)) ** 2) * (.35 + .55 * mk); sh_ = np.clip(1 - np.abs(hi - .0035 * b.k) / (.0075 * b.k), 0, 1) * (d < .013 * b.k) * mk * .34; red = np.exp(-(dl / (.0016 * b.k)) ** 2) * .22; A = im.reshape(-1, 3); a = A[k]; a = a * (1 - sh_[:, None]) + a * col_ * 1.35 * sh_[:, None]; a = a * (1 - red[:, None]) + a * [.92, .62, .60] * red[:, None]; a = a * (1 - line[:, None]) + np.array([.10, .06, .055]) * line[:, None]; A[k] = a
    I = np.ones((n, n, 4), np.float32); I[..., :3] = np.clip(im, 0, 1); hgt = np.clip(f3 * .5 + f2 * .5, 0, 1); nrm = _hnormal(hgt, .22 + max(0, b.age - 40) / 160); Rg = np.clip(.56 + (f2 - .5) * .25 - lip * .22 - nl * .1, .2, 1); return I, pm, nrm, Rg


def hairdo(b=None, length=.36, bang='full', volume=.5, curl=.1, wave=0., out=0., tie=None, layer=.25, part=None, messy=.12, thick=1.):
    """髪型の毛束を、長さと形から作る。hair の locks に渡す: hair('髪',b,hairdo(b,...),color)。length=つむじからの長さm(.2耳 .28あご .36肩 .5胸 .7腰)、bang=full(ぱっつん) see(すき間あり) side(横へ流す) center(真ん中分け) up(上げる) none、volume=ふくらみ0〜1、curl=内巻き out=外はね wave=うねりm、tie=None ponytail twintail bun half、layer=段の量0〜1。戻り値に足し算で毛束を増やせる"""
    b = _bd(b); L = length; v = volume; lf = .007 + .013 * v; W = .058 * thick; out_ = []; k = dict(curl=curl, out=out, wave=wave * 1., jitter=messy, waves=max(1.5, L * 8))
    if bang not in ('full', 'see', 'side', 'center', 'up', 'none'): raise ValueError('bang は full see side center up none')
    if tie not in (None, 'ponytail', 'twintail', 'bun', 'half'): raise ValueError('tie は ponytail twintail bun half')
    if bang in ('full', 'see'): out_ += [dict(num=7 if bang == 'full' else 6, az=(-42, 42), el=69, len=(.168, .152, .143, .152, .168), width=(.047 if bang == 'full' else .032) * thick, lift=lf * .85, jitter=messy, curl=.12)]
    if bang == 'side': out_ += [dict(num=5, az=-26, el=(42, 80), len=.24, width=.046 * thick, lift=lf * .9, turn=(-70, -50), jitter=.05, curl=.15), dict(num=6, az=(-34, 46), el=70, len=(.15, .175, .20, .23, .25), width=.046 * thick, lift=lf, turn=(14, 34), jitter=messy, curl=.18), dict(num=3, az=(-58, -40), el=66, len=(.24, .19), width=.04 * thick, lift=lf, jitter=messy, curl=.15)]
    if bang == 'center': out_ += [dict(num=6, az=g * 2.5, el=(40, 84), len=min(.26, max(L, .2)), width=.046 * thick, lift=lf * 1.1, turn=(g * 82, g * 66), jitter=.04, curl=.2, outer=True) for g in (1, -1)] + [dict(num=2, az=(g * 34, g * 52), el=66, len=min(.25, max(L, .2)), width=.046 * thick, lift=lf, turn=(g * 40, g * 14), jitter=messy, curl=.2) for g in (1, -1)]
    if bang == 'none': out_ += [dict(num=6, az=g * 2.5 - 10, el=(40, 84), len=min(.30, max(L, .2)), width=.048 * thick, lift=lf * 1.1, turn=(g * 88, g * 70), jitter=.04, curl=.1) for g in (1, -1)]
    if bang == 'up': out_ += [dict(num=9, az=(-55, 55), el=(38, 44, 38), len=.11, width=.044 * thick, lift=.012, rise=(.62, .72, .62), turn=(-60, 60), jitter=messy, out=-.1), dict(num=8, az=(-60, 60), el=64, len=.12, width=.05 * thick, lift=lf, rise=.42, jitter=messy)]
    if not getattr(b, 'real', False):   # アニメの顔は目が大きいので、前髪を短めに
        for q in out_: q['len'] = tuple(x * .93 for x in q['len']) if isinstance(q.get('len'), tuple) else q.get('len', .16) * (.93 if q.get('len', 0) < .25 else 1)
    s = min(L, .27)
    if tie in ('ponytail', 'twintail', 'bun', 'half'):   # 結ぶ: 頭に沿って、結び目へ集める
        hc = _hc(b)[0]; rx, rf, rb, rz = _hr(b); K = b.k; D = lambda a, e: np.array([math.sin(math.radians(a)) * math.cos(math.radians(e)), -math.cos(math.radians(a)) * math.cos(math.radians(e)), math.sin(math.radians(e))]); sf = lambda d, l: hc + d / math.sqrt((d[0] / rx) ** 2 + (d[1] / (rf if d[1] < 0 else rb)) ** 2 + (d[2] / rz) ** 2) + d * l
        T = [(180, 34)] if tie in ('ponytail', 'half') else [(180, 48)] if tie == 'bun' else [(118, 34), (-118, 34)]
        for ta, te in T:
            td = D(ta, te); R0 = []; el0 = lambda a: np.interp(abs(a), [0, 40, 62, 85, 110, 180], [44, 40, 24, 12, -12, -36])
            for a in np.linspace(-172, 172, 34 if tie != 'half' else 20):
                if tie == 'twintail' and a * ta < 0: continue
                if tie == 'half' and abs(a) > 100: continue
                if bang != 'none' and bang != 'up' and abs(a) < 30: e = 74
                else: e = el0(a) + (0 if tie != 'half' else 18)
                R0.append((a, e))
            for i, (a, e) in enumerate(R0):
                d0 = D(a, e); pts = []
                for t in np.linspace(0, 1, 7): w_ = math.acos(max(-1, min(1, float(d0 @ td)))); d = (d0 * math.sin((1 - t) * w_) + td * math.sin(t * w_)) / max(math.sin(w_), 1e-4) if w_ > .02 else td; pts.append(sf(_nz(d), (.004 + (.010 + .010 * v) * math.sin(math.pi * min(1, t * 1.1)) + .008 * t) * K).tolist())
                out_.append(dict(points=pts, width=(.05 * thick * K, .055 * thick * K, .02 * K), thick=.4))
            q = sf(td, .018 * K); nn = _nz(td * (1, 1, .25))
            if tie == 'bun':
                for i in range(14): a = i * 2 * math.pi / 14; u = _nz(np.cross(nn, (0, 0, 1.)) + 1e-6); w_ = np.cross(nn, u); c = q + nn * .025 * K; rr = .042 * K; out_.append(dict(points=[(c + (u * math.cos(a + t * 2.4) + w_ * math.sin(a + t * 2.4)) * rr * math.sin(.35 + t * 2.4) + nn * rr * math.cos(.35 + t * 2.4)).tolist() for t in np.linspace(0, 1, 7)], width=(.02 * K, .036 * K, .02 * K), thick=.55))
            else:
                r = _RNG(int(abs(ta)) + 5); TL = L * .95 if tie != 'half' else 0
                for i in range(13 if TL else 0):
                    a = i * 2.4; o = np.array([math.cos(a), math.sin(a) * .8, 0]) * .016 * K * (1 + .5 * v) * (i / 13) ** .5; ln = TL * r.uniform(.82, 1.05); sd = _nz(np.array([nn[0], nn[1], 0])); pts = [(q - nn * .012 * K + o * .3).tolist()]
                    for t in np.linspace(.12, 1, 7): bulge = math.sin(min(1, t * 1.5) * math.pi) * (.35 + .3 * v); pts.append((q + sd * ln * (.20 + .06 * v) * math.sin(min(1, t * 1.6) * math.pi / 2) - np.array([0, 0, 1]) * ln * (t ** 1.35 * .97 - .10 * math.sin(math.pi * min(1, t * 2))) + o * (1.2 + 2.4 * bulge) + sd * curl * ln * .35 * max(0, t - .6) * -1 + np.array([math.sin(t * 9 + i), math.cos(t * 9 + i), 0]) * wave * t).tolist())
                    out_.append(dict(points=pts, width=(.022 * K, .046 * K, .05 * K, .042 * K, .022 * K, 0), thick=.45))
        if bang not in ('none', 'up'): out_.append(dict(num=2, az=(-66, 66), el=60, len=min(.26, .26), width=.028 * thick, lift=lf, curl=.1))
        if tie != 'half': return out_
    if L > .17:
        if bang != 'up' or L > .22: out_ += [dict(num=2, az=(-57, 57), el=64, len=.21 if L > .22 else L, width=.044 * thick, lift=lf, curl=.12, jitter=messy), dict(num=2, az=(-73, 73), el=61, len=s, width=.044 * thick, lift=lf, **{**k, 'jitter': messy})]
        out_ += [dict(num=14, az=(80, 280), el=75, len=(L * 1.02, L * 1.16, L * 1.02), width=W, lift=lf * 1.15, **k), dict(num=13, az=(82, 278), el=48, len=L * (1.0 - .10 * layer), width=W, lift=lf * .8, **k), dict(num=11, az=(88, 272), el=20, len=L * (.86 - .15 * layer), width=.052 * thick, lift=.006, **k), dict(num=9, az=(100, 260), el=-8, len=L * (.68 - .2 * layer), width=.046 * thick, lift=.004, **k)]
        if layer > .3: out_ += [dict(num=11, az=(70, 290), el=80, len=L * (1 - .55 * layer), width=.05 * thick, lift=lf * 1.45, **{**k, 'out': out + .08})]
    else:   # 短髪
        out_ += [dict(num=11, az=(62, 298), el=72, len=L * 1.05, width=.05 * thick, lift=lf, **{**k, 'out': out + .10 * v}), dict(num=11, az=(66, 294), el=46, len=L * .85, width=.05 * thick, lift=lf * .75, **k), dict(num=11, az=(74, 286), el=22, len=L * .6, width=.046 * thick, lift=.006, **k), dict(num=10, az=(92, 268), el=0, len=L * .48, width=.042 * thick, lift=.004, **k), dict(num=8, az=(100, 260), el=-20, len=L * .36, width=.038 * thick, lift=.003, **k)]
    if part is not None:
        for q in out_: q.setdefault('part', part)
    return out_


WEAR = dict(top='tshirt shirt knit turtleneck hoodie tank sailor', outer='jacket blazer coat leather cardigan', bottom='jeans slacks shorts skirt pleats longskirt leggings', one='dress', feet='tights socks sneakers loafers boots heels', extra='scarf tie ribbon belt gloves')


def wear(b, kind, color='#dfe3e8', color2=None, length=None, sleeve=None, pattern=None, fit=.5, open=None, name=None):
    """服の型紙。体に合わせて形から作る。下着→下→上→上着→くつ の順に呼ぶ。kind は WEAR の名前。length=丈(0短い〜1長い)、sleeve=そで(0なし .35半そで 1長そで)、pattern=fabric の種類(knit denim plaid stripes …)、fit=ゆとり0〜1、open=前の開きm(上着)。戻り値は作った物の並び。このあと paint button band sculpt で変えられる"""
    b = _bd(b); m = {k: np.array(v) for k, v in marks(b).items()}; J, X = b.J, b.jx; real = getattr(b, 'real', False); H = float(b.V[:, 2].max()) / 1.6; w = m['waist'][2]; n = J[X['neck'], 2]; cr = J[X['leftUpperLeg'], 2] - .06; kn, an = J[X['leftLowerLeg'], 2], J[X['leftFoot'], 2]; nm = name or {'tshirt': 'Tシャツ', 'shirt': 'シャツ', 'knit': 'ニット', 'turtleneck': 'タートル', 'hoodie': 'パーカー', 'tank': 'タンク', 'sailor': 'セーラー', 'jacket': 'ジャケット', 'blazer': 'ブレザー', 'coat': 'コート', 'leather': '革ジャン', 'cardigan': 'カーディガン', 'jeans': 'ジーンズ', 'slacks': 'スラックス', 'shorts': '短パン', 'skirt': 'スカート', 'pleats': 'プリーツ', 'longskirt': 'ロングスカート', 'leggings': 'レギンス', 'dress': 'ワンピース', 'tights': 'タイツ', 'socks': 'くつした', 'sneakers': 'スニーカー', 'loafers': 'ローファー', 'boots': 'ブーツ', 'heels': 'ヒール', 'scarf': 'マフラー', 'tie': 'ネクタイ', 'ribbon': 'リボン', 'belt': 'ベルト', 'gloves': '手ぶくろ'}.get(kind, kind); out = []; c2 = color2 or _mul(color, .72, .1); nw = .072 if real else .055; fb = lambda o, k, *a, **q: fabric(o, k, *a, **q) if k else o; sl = sleeve; nz = n + (.012 if real else .0); front = lambda z: float((lambda h: h[0][1] if h[0] is not None else -.1)(b.hit((0, -1, z), (0, 1, 0), 'noarm')))
    fk = 1. if real else .45; low = lambda d: w - (w - cr) * (.55 if length is None else length) * d; g0 = .006 + .010 * fit
    def collar(col, gap, z1=None, wd=.045, stand=.0, nm2='えり', k=1.):   # 折りえり: 首の後ろから前の合わせまで
        z1 = z1 if z1 is not None else n - .10 * H; a = (nw + .003) * k; y0 = J[X['neck'], 1]; ag = [0, 50, 95, 130]; G_ = []
        for q, (sx, bk) in zip(ag, ((0, 1), (.80, .72), (.98, -.10), (.80, -.62))): zz = nz + stand + (.036, .032, .020, .002)[len(G_)] * H; G_.append([(a * sx, y0 + .014 * H + a * .92 * bk, zz), ((a + .012) * sx, y0 + .014 * H + (a + .010) * .92 * bk, zz - .008 * H), ((a + wd * .75) * sx, y0 + .014 * H + (a + wd * .6) * .92 * bk, zz - (.040, .040, .046, .058)[len(G_)] * H)])
        zm = (z1 + n) / 2; G_ += [[(.034, front(zm), zm + .012), (.040, front(zm), zm + .006), (.036 + wd * 1.25, front(zm), zm - .012)], [(.012, front(z1), z1 + .004), (.016, front(z1), z1), (.020, front(z1), z1 - .006)]]; Q = np.array(G_, float); sh_ = Q.shape; Q = Q.reshape(-1, 3)
        for _ in range(3): _, Nq, dq = b.near(Q); Q = Q + Nq * np.clip(gap + .007 - dq, -.02 if False else 0, .05)[:, None]
        Q = Q.reshape(sh_); Q[0, :, 0] = 0; q = sheet(nm + nm2, Q.tolist(), col, thick=.004, sym=True); _over(b, q, o, .007); return q
        z1 = z1 if z1 is not None else n - .10 * H; f = lambda z: front(z) - gap - .010; a = nw + .004; return sheet(nm + nm2, [[(.0, J[X['neck'], 1] + .062 * H, nz + .038 * H + stand), (.0, J[X['neck'], 1] + .078 * H, nz + .024 * H + stand * .5), (.0, J[X['neck'], 1] + .085 * H, nz - .012 * H)], [(a * .82, J[X['neck'], 1] + .030 * H, nz + .034 * H + stand), (a + .014, J[X['neck'], 1] + .034 * H, nz + .020 * H), (a + wd * .8, J[X['neck'], 1] + .040 * H, nz - .012 * H)], [(a * .88, J[X['neck'], 1] - .032 * H, nz + .012 * H + stand * .6), (a + .020, J[X['neck'], 1] - .044 * H, nz + .002 * H), (a + wd, J[X['neck'], 1] - .046 * H, nz - .034 * H)], [(.034, f(n - .035 * H) + .004, n - .035 * H), (.052, f(n - .045 * H) - .004, n - .052 * H), (.034 + wd * 1.15, f(n - .055 * H), n - .075 * H)], [(.014, f(z1), z1 + .01), (.020, f(z1) - .004, z1), (.026, f(z1), z1 - .01)]], col, thick=.004, sym=True)
    if kind in ('tshirt', 'shirt', 'knit', 'turtleneck', 'hoodie', 'tank', 'sailor'):
        d = {'tshirt': (.36, .030), 'shirt': (.98, .020), 'knit': (.97, .030), 'turtleneck': (.97, .02), 'hoodie': (.97, .03), 'tank': (0, .06), 'sailor': (.36, .045)}[kind]; sl = d[0] if sl is None else sl; g = {'hoodie': .014, 'knit': .009, 'turtleneck': .008}.get(kind, .006) + .006 * fit; o = wrap(nm, b, 'torso' + (' arms' if sl > 0 else '') + (' neck' if kind == 'turtleneck' else ''), color, gap=g, arm=(0, sl) if sl > 0 else None, bottom=low(1.) if length is not None or kind in ('knit', 'hoodie') else low(.75), neck=(d[1], nw + (.006 if kind != 'shirt' else 0)), loose=.35 + .5 * fit); out.append(o); fb(o, pattern or {'knit': 'knit', 'turtleneck': 'knit'}.get(kind) or ('weave' if real else None), color, color2 if pattern in ('plaid', 'stripes', 'dots', 'check') else None, size=.75 if kind in ('knit', 'turtleneck') else 1.)
        if kind == 'shirt': out += collar(color, g, n - .055 * H, .034, .006); out.append(button(nm + 'ボタン', [(0, front(n - .08 * H) - g, n - .08 * H), (0, front(low(1.) + .05) - g, low(1.) + .05)], .0048 * H, c2 if color2 else '#f4f1ea', on=o, n=6))
        if kind == 'hoodie': out.append(around(nm + 'フード', b, 'neck', [(-.34, .020), (-.05, .042), (.32, .052), (.60, .040)] if not real else [(-.30, .03), (.0, .046), (.34, .048), (.52, .036)], color, open=(0, 40), thick=.009)); out += band(nm + 'ひも', [(.026, front(n - .03) - g - .01, n - .035 * H), (.032, front(n - .16 * H) - g, n - .16 * H)], .0055, '#f2f2f0', on=o, sym=True, thick=.004); z = w - .03 * H; out.append(sheet(nm + 'ポケット', [[(x, front(zz) - g - .010, zz) for x in np.linspace(-a, a, 5)] for zz, a in ((z + .055 * H, .06), (z, .095), (z - .055 * H, .105))], c2, thick=.004))
        if kind in ('knit', 'hoodie') and sl > .8: out += around(nm + 'そで口', b, 'arm', [(sl - .06, .004), (sl, .002)], c2 if color2 else color); out.append(around(nm + 'すそ', b, 'torso', [(low(1.) + .035, .003), (low(1.) - .005, .001)], c2 if color2 else color))
        if kind == 'sailor': cc = color2 or '#2f4a86'; out += collar(cc, g, n - .125 * H, .062, 0.); out += around(nm + 'そで口', b, 'arm', [(sl - .06, .004), (sl + .01, .006)], cc); y = J[X['neck'], 1]; out.append(sheet(nm + '後ろえり', [[(-.075 * H, y + .035, nz + .012), (0, y + .078, nz + .020), (.075 * H, y + .035, nz + .012)], [(-.115 * H, y + .070, n - .05 * H), (0, y + .098, n - .045 * H), (.115 * H, y + .070, n - .05 * H)], [(-.115 * H, m['back'][1] + .030, n - .16 * H), (0, m['back'][1] + .026, n - .165 * H), (.115 * H, m['back'][1] + .030, n - .16 * H)]], cc))
    elif kind in ('jacket', 'blazer', 'coat', 'leather', 'cardigan'):
        sl = .98 if sl is None else sl; op = open if open is not None else {'coat': .045, 'blazer': .02, 'cardigan': .035}.get(kind, .04); g = (.013 if real else .016) + .008 * fit; bt = low(1.1 if kind != 'jacket' else .6) if kind != 'coat' else w - .03; z1 = {'coat': w + .06 * H, 'blazer': w + .05 * H, 'cardigan': w + .10 * H}.get(kind, n - .12 * H); col = toon(color, 'leather') if kind == 'leather' else color
        o = wrap(nm, b, 'torso arms', col, gap=g, arm=(0, sl), bottom=bt, neck=(.10, nw + .004), loose=.30 + .4 * fit, where=lambda x, y, z: np.where(y < J[X['spine'], 1], np.abs(x) - op * .5 - np.clip((z - z1) / max(n - z1, .02), 0, 1) * .030, 1)); out.append(o); pt = pattern or {'leather': 'leather', 'cardigan': 'knit'}.get(kind) or ('weave' if real else None); fb(o, pt, color, color2 if pattern else None)
        if kind == 'coat': L = w - .02 - (w - an) * (.55 if length is None else .25 + .65 * length); q = around(nm + 'すそ', b, 'torso', [(w - .005, .004), (w - .10 * H, .008), ((w + L) / 2, .016), (L, .024 + .03 * fit)], color, open=(0, 14 + op * 160), thick=.006); out.append(q); fb(q, pt, color); q = around(nm + 'ベルト', b, 'torso', [(w + .018, .008), (w - .022, .008)], c2, thick=.004); out.append(q); fb(q, pt, c2)
        if kind != 'cardigan': q = collar(col if kind != 'blazer' else c2 if color2 else color, g + (.010 if real else .004), z1, .060 if kind == 'coat' else .044, .0, k=1.12); fb(q, pt if kind != 'leather' else 'leather', color if not (kind == 'blazer' and color2) else c2); out += q
        if kind in ('coat', 'blazer', 'cardigan'): zs = [z1 - .01, w + .015] if kind != 'cardigan' else [z1 - .01, bt + .03]; out.append(button(nm + 'ボタン', [(op * .5 + .016, front(zs[0]) - g - .004, zs[0]), (op * .5 + .016, front(zs[1]) - g - .004, zs[1])], .009 * H, '#3a2c22' if kind != 'blazer' else toon('#d8b25a', 'metal'), on=o, n=2 if kind == 'blazer' else 3, sym=kind == 'coat'))
    elif kind in ('jeans', 'slacks', 'shorts', 'leggings'):
        L = {'jeans': 1., 'slacks': 1., 'shorts': .32, 'leggings': .98}[kind] if length is None else .15 + .85 * length; g = {'leggings': .003}.get(kind, .006 + .010 * fit); o = wrap(nm, b, 'torso legs', color, gap=g, top=w + .006, leg=(0, L), loose={'leggings': .1}.get(kind, .4 + .5 * fit), flare=None if kind in ('leggings', 'shorts') else [(kn + .10 * H, 0.), (kn - .04 * H, (.008 + .010 * fit) * fk), (an + .05, (.016 + .016 * fit) * fk), (an, (.010 + .014 * fit) * fk)]); out.append(o); fb(o, pattern or {'jeans': 'denim', 'slacks': 'weave' if real else None}.get(kind), color)
        if kind != 'leggings': out.append(around(nm + '腰', b, 'torso', [(w + .012, .003), (w - .024, .003)], c2 if color2 else _mul(color, .85), thick=.003)); out.append(button(nm + 'ボタン', [(0, front(w - .005) - g, w - .006)], .007 * H, toon('#c9a56a', 'metal') if kind == 'jeans' else c2))
    elif kind in ('skirt', 'pleats', 'longskirt', 'dress'):
        L0 = {'skirt': .36, 'pleats': .34, 'longskirt': .85, 'dress': .5}[kind] if length is None else .15 + .85 * length; zb = w - (w - an) * L0; fl = .5 * (w - zb) * (.30 + .35 * fit) * (.72 if real else 1)
        if kind == 'dress': sl = .3 if sl is None else sl; o = wrap(nm, b, 'torso' + (' arms' if sl > 0 else ''), color, gap=.007, arm=(0, sl) if sl > 0 else None, bottom=w - .02, neck=(.045, nw + .01), loose=.4); out.append(o); fb(o, pattern, color, color2 if pattern else None)
        q = around(nm + ('すそ' if kind == 'dress' else ''), b, 'torso', [(w + .004, .003), (w - .03, .008), (w - (w - zb) * .45, fl * .55), (zb, fl)], color, pleats={'pleats': 20, 'skirt': 11, 'longskirt': 13, 'dress': 13}[kind], depth={'pleats': .012, 'skirt': .010}.get(kind, .016), style='box' if kind == 'pleats' else 'wave'); out.append(q); fb(q, pattern, color, color2 if pattern else None)
        q = around(nm + '腰', b, 'torso', [(w + .020, .007), (w - .018, .007)], c2 if color2 and not pattern else _mul(color, .82), thick=.004); out.append(q)
    elif kind in ('tights', 'socks'): out.append(wrap(nm, b, 'legs feet', color, gap=.0028, leg=((0, 9) if kind == 'tights' else (.6 if length is None else .92 - .6 * length, 9)), loose=.05))
    elif kind in ('sneakers', 'loafers', 'boots', 'heels'):
        out += shoe(nm, b, color if kind == 'sneakers' else toon(color, 'leather' if kind != 'heels' else 'gloss'), sole=color2 or {'sneakers': '#fbfbf9'}.get(kind, '#1f1a18'), height={'boots': .10 if length is None else .04 + .30 * length, 'sneakers': .012}.get(kind, .0), heel={'heels': .055, 'boots': .025}.get(kind, 0), thick={'sneakers': .024, 'heels': .006, 'boots': .014}.get(kind, .012))
        if kind == 'sneakers':
            for sd in 'LR': o = get(nm + '_' + sd); a = J[X['leftFoot']] * ((1 if sd == 'L' else -1), 1, 1); t = J[X['leftToes']] * ((1 if sd == 'L' else -1), 1, 1); out += [band(nm + 'ひも%s%d' % (sd, i), [(a[0] + (t[0] - a[0]) * k - .024 * H, a[1] + (t[1] - a[1]) * k, a[2] + .08 * H), (a[0] + (t[0] - a[0]) * k, a[1] + (t[1] - a[1]) * k, a[2] + .10 * H), (a[0] + (t[0] - a[0]) * k + .024 * H, a[1] + (t[1] - a[1]) * k, a[2] + .08 * H)], .0065 * H, color2 or '#ffffff', on=o, thick=.003, bone='leftFoot' if sd == 'L' else 'rightFoot') for i, k in enumerate((.40, .60, .80))]
    elif kind == 'gloves': out.append(wrap(nm, b, 'hands', toon(color, 'leather'), gap=.0025, arm=(.90, 9)))
    elif kind == 'belt': out.append(around(nm, b, 'torso', [(w + .016, .003), (w - .018, .003)], toon(color, 'leather'), thick=.004)); o = box(nm + '金具', (.044 * H, .008, .036 * H), (0, front(w) - .03, w - .019 * H), toon(color2 or '#d8b25a', 'metal'), bevel=.003); inset(o, lambda x, y, z, nx, ny, nz: ny < -.9, .006 * H, -.003); attach(o, 'hips', b); out.append(o)
    elif kind == 'scarf': out.append(around(nm, b, 'neck', [(-.30, .020), (-.05, .042), (.25, .046), (.55, .036), (.70, .012)], color, thick=.010, pleats=7, depth=.004)); y = front(n - .06 * H); out.append(sheet(nm + '端', [[(-.075 * H, y - .045, n + .01 * H), (-.045 * H, y - .058, n + .012 * H), (-.015 * H, y - .050, n + .01 * H)], [(-.080 * H, y - .052, n - .13 * H), (-.045 * H, y - .058, n - .13 * H), (-.008 * H, y - .052, n - .13 * H)], [(-.088 * H, front(n - .28 * H) - .040, n - .29 * H), (-.048 * H, front(n - .28 * H) - .046, n - .29 * H), (-.008 * H, front(n - .28 * H) - .040, n - .29 * H)]], color, thick=.010, bone='upperChest')); fb(out, pattern or 'knit', color, color2)
    elif kind in ('tie', 'ribbon'):
        z = n - .045 * H if kind == 'tie' else n - .11 * H if color2 is None else n - .09 * H; y = front(z) - .022; o = ball(nm + '結び目', (.011 * H, .009 * H, .013 * H), (0, y - .004, z - .013 * H), _mul(color, .85)); attach(o, 'upperChest', b); out.append(o)
        if kind == 'tie': f = lambda q: front(q) - .020; out.append(sheet(nm, [[(-a, f(q) + .003, q), (0, f(q) - .004, q), (a, f(q) + .003, q)] for q, a in ((z, .010 * H), (z - .10 * H, .018 * H), (z - .22 * H, .027 * H), (z - .27 * H, .026 * H), (z - .305 * H, .002 * H))], color, thick=.003, bone='upperChest'))
        else: out += sheet(nm, [[(.004, y, z + .010 * H), (.032 * H, y - .014, z + .030 * H), (.064 * H, y - .004, z + .036 * H)], [(.004, y - .008, z), (.034 * H, y - .030, z), (.070 * H, y - .014, z)], [(.004, y, z - .010 * H), (.032 * H, y - .014, z - .026 * H), (.062 * H, y - .004, z - .032 * H)]], color, sym=True, bone='upperChest'); out += sheet(nm + 'たれ', [[(0, y - .003, z), (.016 * H, y - .005, z - .004)], [(.012 * H, y - .012, z - .05 * H), (.036 * H, y - .008, z - .05 * H)], [(.022 * H, front(z - .1 * H) - .024, z - .10 * H), (.050 * H, front(z - .1 * H) - .018, z - .092 * H)]], color, sym=True, bone='upperChest')
    else: raise ValueError('wear の種類は ' + ' / '.join(WEAR.values()))
    return out


API.update({k: globals()[k] for k in 'body hairdo wear shoe sweep union warp displace terrain fbm scatter tree marks sculpt detail extrude inset bevel ear nails fabric toon look face paint art attach wrap around band button sheet loft scalp hair braid iris lash brow pose express'.split()})
