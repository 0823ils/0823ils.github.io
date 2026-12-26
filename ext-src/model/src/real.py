# ---- 現実風の体: MakeHuman の CC0 データから、sculpt.py と同じ命令で使える土台を作る ----
_VB = {'root': 'hips', 'pelvis': 'hips', 'spine05': 'hips', 'spine04': 'spine', 'spine03': 'chest', 'spine02': 'chest', 'breast': 'chest', 'spine01': 'upperChest', 'neck01': 'neck', 'neck02': 'neck', 'neck03': 'neck', 'clavicle': 'Shoulder', 'shoulder01': 'Shoulder', 'upperarm01': 'UpperArm', 'upperarm02': 'UpperArm', 'lowerarm01': 'LowerArm', 'lowerarm02': 'LowerArm', 'wrist': 'Hand', 'upperleg01': 'UpperLeg', 'upperleg02': 'UpperLeg', 'lowerleg01': 'LowerLeg', 'lowerleg02': 'LowerLeg', 'foot': 'Foot'}
_VJ = dict(hips='spine05', spine='spine04', chest='spine03', upperChest='spine01', neck='neck01', head='head', Shoulder='clavicle', UpperArm='upperarm01', LowerArm='lowerarm01', Hand='wrist', UpperLeg='upperleg01', LowerLeg='lowerleg01', Foot='foot', Toes='toe2-1', Eye='eye')
_REX = {'joy': {'mouth-corner-puller': .85, 'mouth-upward-retraction': .18, '=mouth-dimples-in': .5, '=l-cheek-volume-incr': .55, '=r-cheek-volume-incr': .55, '=l-cheek-trans-up': .35, '=r-cheek-trans-up': .35, 'eye-left-slit': .55, 'eye-right-slit': .55, 'mouth-open': .10}, 'fun': {'mouth-corner-puller': .55, '=mouth-dimples-in': .35, '=l-cheek-volume-incr': .35, '=r-cheek-volume-incr': .35, '=l-cheek-trans-up': .2, '=r-cheek-trans-up': .2, 'eye-left-slit': .22, 'eye-right-slit': .22, 'eyebrows-left-extern-up': .12, 'eyebrows-right-extern-up': .12}, 'angry': {'eyebrows-left-down': 1, 'eyebrows-right-down': 1, 'mouth-compression': .5, 'nose-compression': .4}, 'sorrow': {'eyebrows-left-inner-up': 1, 'eyebrows-right-inner-up': 1, 'mouth-depression': .7}, 'surprised': {'eyebrows-left-up': 1, 'eyebrows-right-up': 1, 'eye-left-opened-up': .8, 'eye-right-opened-up': .8, 'mouth-open': .45},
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
       'mouth-lowerlip-volume-decr': .42, 'mouth-upperlip-volume-decr': .45, 'mouth-scale-depth-decr': .55, 'mouth-trans-backward': .22, 'mouth-scale-horiz-decr': .32, 'mouth-cupidsbow-incr': .30, 'mouth-angles-up': .55, 'mouth-lowerlip-width-decr': .15, 'head-fat-decr': .55, 'chin-width-decr': .62, 'chin-bones-decr': .30, 'l-eye-trans-down': .10, 'r-eye-trans-down': .10, 'head-oval': .35, 'chin-height-decr': .15, 'l-cheek-bones-incr': .25, 'r-cheek-bones-incr': .25, 'neck-scale-horiz-decr': .45}
_BM = {'l-eye-scale-incr': .30, 'r-eye-scale-incr': .30, 'l-eye-height2-incr': .40, 'r-eye-height2-incr': .40, 'l-eye-height1-incr': .15, 'r-eye-height1-incr': .15, 'l-eye-bag-decr': .5, 'r-eye-bag-decr': .5, 'l-eye-corner2-up': .15, 'r-eye-corner2-up': .15, 'nose-scale-horiz-decr': .50, 'nose-width2-decr': .35, 'nose-width3-decr': .25, 'nose-flaring-decr': .3, 'nose-scale-depth-decr': .60, 'nose-hump-decr': .4, 'mouth-lowerlip-volume-decr': .15, 'mouth-scale-depth-decr': .35, 'mouth-angles-up': .42, 'mouth-scale-horiz-decr': .30, 'head-fat-decr': .60, 'chin-width-decr': .12, 'chin-prominent-incr': .25, 'chin-bones-incr': .20, 'nose-scale-vert-decr': .28, 'l-cheek-bones-incr': .35, 'r-cheek-bones-incr': .35, 'head-oval': .15}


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
        for k, w in t.items(): _target(X, k[1:] if k[0] == '=' else 'ex-' + k, w)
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
    C = np.repeat(base[None], len(V), 0); mix = lambda c, col, k: c * (1 - k[:, None]) + col * k[:, None]; C = mix(C, C * [1.01, .74, .68], np.clip(nos * .26 + chk * (.20 if sex != 'male' else .10) + ear_ * .45 + ext * .32 + lid * .2, 0, .75)); C = mix(C, base * ([.90, .60, .59] if sex != 'male' else [.92, .76, .73]), lip * (.72 if sex != 'male' else .60)); C = mix(C, C * .86, lid * .3)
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
    for P, w, th, cv in paths:
        s0 = np.linspace(0, 1, len(P)); s = np.linspace(0, 1, K); w = np.interp(s, s0, w); Q = np.stack([np.interp(s, s0, P[:, i]) for i in range(3)], 1); T = _nz(np.gradient(Q, axis=0)); h = Q - hc; h[:, 2] = np.where(h[:, 2] > 0, h[:, 2], 0); O = _nz(h + 1e-9); O = _nz(O - T * (O * T).sum(1, keepdims=True)); S = np.cross(T, O); wm = max(float(w.max()), .003); n = int(np.clip(wm * 2 / .0042, 3, 16)); prof = np.maximum(w / wm, .22) * .55 + .45
        for i in range(n):
            a = (i + .5) / n * 2 - 1 + r.uniform(-.25, .25); d = r.uniform(-.004, .007) * b.k; e = r.uniform(.86, 1.06); ss = np.clip(s * e, 0, 1); q = np.stack([np.interp(ss, s, Q[:, k]) for k in range(3)], 1) + S * (a * wm * prof)[:, None] + O * (d + .003 * b.k + .004 * b.k * (1 - a * a)) * np.minimum(1, s * 5 + .25)[:, None]; f = r.uniform(0, 6.28); q = q + S * (np.sin(s * 5 + f) * .0025 * b.k * s)[:, None]; q = q if cv else _offeye(b, q, .001, r); Ls.append(q); Ws.append(np.interp(s, [0, .15, .7, 1], [.0038, .0058, .0050, .0018]) * b.k * 1.15); Ns.append(O)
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
    q = b.items.get('brow') or {}; c = np.array(_hex(q.get('color') or (_hex2(np.array(_hex(_hex2(b.hairc)))[:3] * .72 + np.asarray(b.base_)[:3] * .20) if b.hairc is not None else '#2a1c14')), float); r = _RNG(7); L, N = [], []; t = b.tree('head'); male = b.sex == 'male'; el = b.eyes_['L'][0]; er = b.eyes_['R'][0]; ec, ed = (el + er) / 2, float(np.linalg.norm(el - er)); th = q.get('thick', 3.) / 3; an = math.tan(math.radians(q.get('angle', 0))); y0 = q.get('y', 0) * .001; dl = sum((b.M[e] * v for e, v in b.ex.items()), np.zeros_like(b.V))
    ln_ = q.get('len', 1.); cv = q.get('curve', 1.)
    for i in range(560):
        u = r.uniform(0, 1); g = 1 if i % 2 else -1; x = (.185 + u * .68 * ln_) * ed; wd = (.043 if male else .030) * th * np.interp(u, [0, .2, .6, 1], [.70, 1., .80, .20]); z = (.372 if not male else .335) * ed + ed * cv * np.interp(u, [0, .3, .66, 1], [-.012, .016, .050 if not male else .040, .012]) + r.uniform(-1, 1) * wd * ed + y0 + (u - .3) * ed * .6 * an; h = t.ray_cast(Vector((g * x, ec[1] - .2, ec[2] + z)), Vector((0, 1, 0)))
        if h[0] is None: continue
        if u < .16 and r.uniform(0, 1) < .60 - 2 * u: continue
        nn = np.array(h[1]); d = np.array([g * 1., 0, np.interp(u, [0, .2, .6, 1], [.75, .30, .05, -.35]) + r.uniform(-.12, .12)]); d = _nz(d - nn * (d @ nn)); L.append([np.array(h[0]) + d * k * .0030 * b.k * 1.2 + nn * (.0002 + .0007 * k * (3 - k) / 2) for k in range(4)]); N.append([nn] * 4)
    if L: L, N = np.array(L), np.array(N); o = _cards(nr('_まゆ'), L, np.full(L.shape[:2], .00030) * [1, 1, .8, .3] * b.k * 1.2, N, r.integers(0, 4, len(L)), _strand(c, 'まゆ'), b, 'head'); _AT[o.name].update(face=True); made.append(o.name)
    bd = b.p.get('beard', 0)
    if bd:
        m_ = b.C[:, 6]; f = b.F[(m_[b.F] > .35).all(1)]
        if len(f): n = int(4200 * min(1, bd + .35)); i = r.integers(0, len(f), n); u, v = r.random(n)[:, None], r.random(n)[:, None]; k = (u + v > 1); u, v = np.where(k, 1 - u, u), np.where(k, 1 - v, v); Nv = _vn(b.V, b.F); A = lambda X: X[f[i, 0]] * (1 - u - v) + X[f[i, 1]] * u + X[f[i, 2]] * v; p, nn = A(b.V), _nz(A(Nv)); d = _nz(nn * .5 + [0, -.15, -1.]); ln = .0055 + .008 * bd + .05 * max(0, bd - .6); L = np.stack([p + d * k / 3 * ln + nn * .0008 for k in range(4)], 1); o = _cards(nr('_ひげ'), L, np.full(L.shape[:2], .00075) * [1, 1, .8, .5], np.repeat(nn[:, None], 4, 1), r.integers(0, 4, n), _strand(c, 'ひげ'), b, 'head'); _AT[o.name].update(face=True); made.append(o.name)
    return made


def _real_skin(b, m):   # 肌の絵: 赤み、毛穴、しみ、髪の生えぎわ
    n = 2048; N = _vn(b.V, b.F); f = b.F; P1 = _posmap(b.C[f][..., :3], b.C[f][..., 3:6], b.UV, n); pm = _posmap(b.V[f], N[f], b.UV, n); C, X, M = P1[0].copy(), P1[1], P1[2]; Bd = _posmap(np.repeat(b.C[f][..., 6:7], 3, 2), N[f], b.UV, n)[0][..., 0]; hcol = b.hairc; lip, nl, sc = _posmap(np.zeros_like(b.V[f]) + b.C[f][..., 3:4], np.repeat(b.C[f][..., 4:5], 3, 2) * 1., b.UV, n)[0][..., 0], None, None
    sm = lambda A: _posmap(np.repeat(A[f][..., None], 3, 2), N[f], b.UV, n)[0][..., 0]; nl, sc = sm(b.C[:, 4]), sm(b.C[:, 5]); s = b.p['seed']; up2 = lambda a: np.repeat(np.repeat(a, 2, 0), 2, 1); f1, f2, f3 = up2(noise(1024, 2.2, 3 + s)), up2(noise(1024, 1.0, 4 + s)), noise(n, .2, 5 + s); im = C * (1 + (f1[..., None] - .5) * [.03, .055, .06] + (f2[..., None] - .5) * [.03, .04, .04])
    if b.age > 45: q = np.clip((noise(n, 1.1, 9 + s) - .78) * 6, 0, 1)[..., None] * min(1, (b.age - 45) / 30) * .35; im = im * (1 - q * [.35, .5, .55])
    if hcol is not None: im = im + (hcol * .55 + b.base_ * .03 - im) * (sc * .97)[..., None]
    bd = b.p.get('beard', 0)
    if bd: c = hcol if hcol is not None else np.array([.12, .09, .07]); k = np.clip(Bd * bd, 0, .85)[..., None]; im = im * (1 - k) + (im * .55 + c * .3) * k
    mk = b.p.get('makeup', .7 if b.sex != 'male' else .25); P = pm[0]; col_ = _hex(b.p.get('shadow') or '#a8605c').astype(float)
    for sd in 'LR':
        rv = b.V[b.rim[sd]]; c = b.eyes_[sd][0]; up = rv[rv[:, 2] > np.interp(rv[:, 0], [rv[:, 0].min(), rv[:, 0].max()], [rv[rv[:, 0].argmin(), 2], rv[rv[:, 0].argmax(), 2]])]; up = up[np.argsort(up[:, 0])]; up = _spl(up, 40) if len(up) > 3 else up; lw = rv[np.argsort(rv[:, 0])]; k = np.flatnonzero((np.linalg.norm(P - c, axis=2) < .034 * b.k).ravel() & pm[2].ravel())
        if not len(k): continue
        q = P.reshape(-1, 3)[k]; dm = np.linalg.norm(q[:, None] - up[None], axis=2); d = dm.min(1); hi = q[:, 2] - up[dm.argmin(1), 2]; dl = np.linalg.norm(q[:, None] - lw[None], axis=2).min(1); line = np.exp(-(d / (.0011 * b.k)) ** 2) * (.35 + .55 * mk); sh_ = np.clip(1 - np.abs(hi - .0035 * b.k) / (.0075 * b.k), 0, 1) * (d < .013 * b.k) * mk * .34; red = np.exp(-(dl / (.0016 * b.k)) ** 2) * .22; A = im.reshape(-1, 3); a = A[k]; a = a * (1 - sh_[:, None]) + a * col_ * 1.35 * sh_[:, None]; a = a * (1 - red[:, None]) + a * [.92, .62, .60] * red[:, None]; a = a * (1 - line[:, None]) + np.array([.10, .06, .055]) * line[:, None]; A[k] = a
    lp_ = _sm(lip, .30, .62); lc = (lip > .02) * (lp_ - lip) * .55; im = im * (1 - lc[..., None] * [.10, .30, .28]); I = np.ones((n, n, 4), np.float32); I[..., :3] = np.clip(im, 0, 1); hgt = np.clip(f3 * .5 + f2 * .5, 0, 1); nrm = _hnormal(hgt, .42 + max(0, b.age - 40) / 100); Rg = np.clip(.56 + (f2 - .5) * .25 - lip * .22 - nl * .1, .2, 1); return I, pm, nrm, Rg


def hairdo(b=None, back=.36, front=.15, side=None, part=0., sweep=0., up=0., gap=.3, volume=.5, curl=.1, wave=0., out=0., layer=.25, tie=(), tied=1., messy=.12, thick=1.):
    """髪型の毛束を、長さと流れの数字から作る。hair の locks に渡す。長さはつむじからのm(.13 短い .2 耳 .28 あご .36 肩 .5 胸 .7 腰)。back=後ろ、front=前髪(0でなし)、side=横(書かなければ自動)、part=分け目の向き度(0まん中 左+ 右-)、sweep=前髪を分け目から横へ流す強さ0〜1、up=前髪を立ち上げる0〜1、gap=前髪のすき間0〜1、volume=ふくらみ、curl=内巻き、out=外はね、wave=うねりm、layer=段。tie=[(向き度,高さ度,長さm,まるめる半径m),…] で結ぶ場所をいくつでも、tied=結ぶ毛の割合0〜1。戻り値に足し算で毛束を増やせる"""
    b = _bd(b); L = back; v = volume; lf = .007 + .013 * v; W = .058 * thick; out_ = []; k = dict(curl=curl, out=out, wave=wave * 1., jitter=messy, waves=max(1.5, L * 8)); real = getattr(b, 'real', False); fr = front or 0; tie = [tie] if tie and not isinstance(tie[0], (list, tuple)) else list(tie or []); wf = (.047 - .020 * gap) * thick
    if fr and up > .3: out_ += [dict(num=9, az=(-55, 55), el=(38, 44, 38), len=fr * .8, width=.044 * thick, lift=.012, rise=(.75 * up, .88 * up, .75 * up), turn=(-60, 60), jitter=messy, out=-.1), dict(num=8, az=(-60, 60), el=64, len=fr * .9, width=.05 * thick, lift=lf, rise=.5 * up, jitter=messy)]
    elif fr and sweep < .3: out_ += [dict(num=7, az=(-42 + part * .3, 42 + part * .3), el=69, len=tuple(fr * x for x in (1.15, 1.04, .98, 1.04, 1.15)), width=wf, lift=lf * .85, jitter=messy, curl=.12, turn=(-30 * sweep, 30 * sweep))]
    elif fr and abs(part) > 9:   # 横分け: 分け目の反対側へ、ななめに流す
        h = -1 if part < 0 else 1; f = fr / .17; tn = lambda a: h * -a * (.6 + .6 * sweep); out_ += [dict(num=5, az=part, el=(42, 80), len=.24 * f, width=.046 * thick, lift=lf * .9, turn=(tn(-70), tn(-50)), jitter=.05, curl=.15), dict(num=6, az=(part + h * 8, part - h * 72), el=70, len=tuple(x * f for x in (.15, .172, .195, .22, .24)), width=(.047 - .012 * gap) * thick, lift=lf, turn=(tn(16), tn(38)), jitter=messy, curl=.18), dict(num=3, az=(part + h * 32, part + h * 14), el=66, len=(.24 * f, .19 * f), width=.04 * thick, lift=lf, jitter=messy, curl=.15)]
    elif fr:   # まん中から左右へ
        for g in (1, -1): ln = max(fr, .17) * 1.35; out_ += [dict(num=6, az=part + g * 2.5, el=(40, 84), len=ln, width=.046 * thick, lift=lf * 1.1, turn=(g * (66 + 18 * sweep), g * (54 + 14 * sweep)), jitter=.04, curl=.2, outer=True), dict(num=2, az=(g * 34, g * 52), el=66, len=ln, width=(.046 - .010 * gap) * thick, lift=lf, turn=(g * 44 * sweep, g * 16 * sweep), jitter=messy, curl=.2)]
    else:
        for g in (1, -1): out_ += [dict(num=6, az=g * 2.5 + part, el=(40, 84), len=min(.30, max(L, .2)), width=.048 * thick, lift=lf * 1.1, turn=(g * 88, g * 70), jitter=.04, curl=.1)]
    s = min(L, .27) if side is None else side; hf = tied < .9; L0 = L
    if tie:   # 結ぶ: 頭に沿って、結び目へ集める
        hc = _hc(b)[0]; rx, rf, rb, rz = _hr(b); K = b.k; D = lambda a, e: np.array([math.sin(math.radians(a)) * math.cos(math.radians(e)), -math.cos(math.radians(a)) * math.cos(math.radians(e)), math.sin(math.radians(e))]); sf = lambda d, l: hc + d / math.sqrt((d[0] / rx) ** 2 + (d[1] / (rf if d[1] < 0 else rb)) ** 2 + (d[2] / rz) ** 2) + d * l
        T = [((180 if abs(t[0]) > 175 else t[0]), t[1], t[2] if len(t) > 2 else L, t[3] if len(t) > 3 else 0.) for t in tie]; ad = lambda a, c: abs((a - c + 180) % 360 - 180)
        for ti, (ta, te, tl_, tr_) in enumerate(T):
            td = D(ta, te); R0 = []; el0 = lambda a: np.interp(abs(a), [0, 40, 62, 85, 110, 180], [44, 40, 24, 12, -12, -36])
            for a in np.linspace(-172, 172, 34 if not hf else 20):
                if len(T) > 1 and min(range(len(T)), key=lambda q_: ad(a, T[q_][0])) != ti: continue
                if hf and abs(a) > 60 + 80 * tied: continue
                if fr and up <= .3 and abs(a) < 30: e = 74
                else: e = el0(a) + (0 if not hf else 18)
                R0.append((a, e))
            for i, (a, e) in enumerate(R0):
                d0 = D(a, e); pts = []
                for t in np.linspace(0, 1, 7): w_ = math.acos(max(-1, min(1, float(d0 @ td)))); d = (d0 * math.sin((1 - t) * w_) + td * math.sin(t * w_)) / max(math.sin(w_), 1e-4) if w_ > .02 else td; pts.append(sf(_nz(d), (.004 + (.010 + .010 * v) * math.sin(math.pi * min(1, t * 1.1)) + .008 * t) * K).tolist())
                out_.append(dict(points=pts, width=(.05 * thick * K, .055 * thick * K, .02 * K), thick=.4))
            q = sf(td, .018 * K); nn = _nz(td * (1, 1, .25))
            if tr_:
                for i in range(14): a = i * 2 * math.pi / 14; u = _nz(np.cross(nn, (0, 0, 1.)) + 1e-6); w_ = np.cross(nn, u); c = q + nn * .025 * K; rr = tr_; out_.append(dict(points=[(c + (u * math.cos(a + t * 2.4) + w_ * math.sin(a + t * 2.4)) * rr * math.sin(.35 + t * 2.4) + nn * rr * math.cos(.35 + t * 2.4)).tolist() for t in np.linspace(0, 1, 7)], width=(.02 * K, .036 * K, .02 * K), thick=.55))
            else:
                r = _RNG(int(abs(ta)) + 5); TL = tl_
                for i in range(13 if TL else 0):
                    a = i * 2.4; o = np.array([math.cos(a), math.sin(a) * .8, 0]) * .016 * K * (1 + .5 * v) * (i / 13) ** .5; ln = TL * r.uniform(.82, 1.05); sd = _nz(np.array([nn[0], nn[1], 0])); pts = [(q - nn * .012 * K + o * .3).tolist()]
                    for t in np.linspace(.12, 1, 7): bulge = math.sin(min(1, t * 1.5) * math.pi) * (.35 + .3 * v); pts.append((q + sd * ln * (.20 + .06 * v) * math.sin(min(1, t * 1.6) * math.pi / 2) - np.array([0, 0, 1]) * ln * (t ** 1.35 * .97 - .10 * math.sin(math.pi * min(1, t * 2))) + o * (1.2 + 2.4 * bulge) + sd * curl * ln * .35 * max(0, t - .6) * -1 + np.array([math.sin(t * 9 + i), math.cos(t * 9 + i), 0]) * wave * t).tolist())
                    out_.append(dict(points=pts, width=(.022 * K, .046 * K, .05 * K, .042 * K, .022 * K, 0), thick=.45))
        if fr and up <= .3: out_.append(dict(num=2, az=(-66, 66), el=60, len=side or .26, width=.028 * thick, lift=lf, curl=.1))
        if not hf: return out_
    if L > .17:
        if up <= .3 or L > .22: out_ += [dict(num=2, az=(-57, 57), el=64, len=.21 if L > .22 else L, width=.044 * thick, lift=lf, curl=.12, jitter=messy), dict(num=2, az=(-73, 73), el=61, len=s, width=.044 * thick, lift=lf, **{**k, 'jitter': messy})]
        out_ += [dict(num=14, az=(80, 280), el=75, len=(L * 1.02, L * 1.16, L * 1.02), width=W, lift=lf * 1.15, **k), dict(num=13, az=(82, 278), el=48, len=L * (1.0 - .10 * layer), width=W, lift=lf * .8, **k), dict(num=11, az=(88, 272), el=20, len=L * (.86 - .15 * layer), width=.052 * thick, lift=.006, **k), dict(num=9, az=(100, 260), el=-8, len=L * (.68 - .2 * layer), width=.046 * thick, lift=.004, **k)]
        if layer > .3: out_ += [dict(num=11, az=(70, 290), el=80, len=L * (1 - .55 * layer), width=.05 * thick, lift=lf * 1.45, **{**k, 'out': out + .08})]
    else:   # 短髪
        out_ += [dict(num=11, az=(62, 298), el=72, len=L * 1.05, width=.05 * thick, lift=lf, **{**k, 'out': out + .10 * v}), dict(num=11, az=(66, 294), el=46, len=L * .85, width=.05 * thick, lift=lf * .75, **k), dict(num=11, az=(74, 286), el=22, len=L * .6, width=.046 * thick, lift=.006, **k), dict(num=10, az=(92, 268), el=0, len=L * .48, width=.042 * thick, lift=.004, **k), dict(num=8, az=(100, 260), el=-20, len=L * .36, width=.038 * thick, lift=.003, **k)]
    return out_


def _prof(v, z, d=0.):   # 数か [(高さ,値),…] を、その高さの値にする
    return np.full(np.shape(z), float(v)) if np.isscalar(v) else np.interp(z, *zip(*sorted((float(a), float(c)) for a, c in v))) if v is not None else np.full(np.shape(z), d)


def skin(b, x, z, lift=.004, back=False):
    """体か、今着ている服の表面の場所 (x, y, z)。正面(back=True で後ろ)から当てる。ネクタイ、ポケット、リボン、飾りを服の上に置く時に使う"""
    b = _bd(b); g = 1 if back else -1; h = b.hit((x, g, z), (0, -g, 0), 'noarm')[0]; y = [h[1]] if h is not None else []
    for w in b.wear:
        o = bpy.data.objects.get(w)
        if o: t = _BVH.FromPolygons([Vector(p) for p in _wv(o).tolist()], _tris(o.data).tolist()); q = t.ray_cast(Vector((x, g, z)), Vector((0, -g, 0)))[0]; y += [q[1]] if q is not None else []
    return (float(x), float((max(y) if back else min(y)) + g * lift) if y else 0., float(z))


def _drops(o, b, kind='', pleats=0, k=1., mid=True):   # すその布: 縦に落ちるしわ、すその折り返しと脇の縫い目
    paint(o, [], 'all'); key = o.name; I, pm = _CV[key]; P, N, M = pm; n = I.shape[0]; Q = P[M].astype(float); s = b.k; cy = float(np.median(Q[:, 1])); an = np.arctan2(Q[:, 0], -(Q[:, 1] - cy)); r_ = _RNG(len(key) * 5 + 2); ph = r_.uniform(0, 6.28, 9); ib = ((an + np.pi) / (2 * np.pi) * 179.99).astype(int); zb = np.full(180, 9.); np.minimum.at(zb, ib, Q[:, 2]); zb = np.where(zb > 8, zb.min(), zb); zt = Q[:, 2].max(); h = Q[:, 2] - zb[ib]; v = np.clip(h / max(zt - zb.min(), 1e-3), 0, 1); hide = {'leather': .7, 'knit': .5, 'denim': .7}.get(kind, 1.) * k; H = np.zeros(len(Q)); G = np.zeros(len(Q)); St = np.zeros(len(Q)); rr = float(np.median(np.hypot(Q[:, 0], Q[:, 1] - cy)))
    if not pleats: w = an + .10 * np.sin(v * 5 + ph[0]) + .05 * np.sin(v * 11 + an * 3 + ph[1]); H += hide * .0075 * s * (1 - v) ** .7 * ((1 - np.abs(np.sin(w * 4.5 + ph[2]))) ** 1.6 + .6 * (1 - np.abs(np.sin(w * 7 + ph[3]))) ** 2.2 * (.5 + .5 * np.sin(an * 2 + ph[4])))
    H += hide * .0035 * s * np.clip((v - .80) / .2, 0, 1) * (1 - np.abs(np.sin(an * 26 + 1.2 * np.sin(v * 30 + ph[5])))) ** 1.5 * (1 if not pleats else .4)
    def sm(d, on, off=.0035): nonlocal H, G, St; d = np.where(on, d, 9.); c = np.exp(-(d / .0013) ** 2); H -= c * .0010; G += c; e = np.exp(-((np.abs(d) - off) / .0007) ** 2); St += e; H -= e * .00025
    sm(h - .024, True, .0); H += .0009 * (h < .024); sm((np.abs(an) - np.pi / 2) * rr, Q[:, 2] > 0)
    if mid and not pleats: sm(Q[:, 0], np.abs(an) > 2.2)
    _bakecloth(o, I, M, H, G, St, kind, .0046 * hide * s, Q, 2 * np.pi * rr / n, max(zt - zb.min(), .02) / n)


def _bakecloth(o, I, M, H, G, St, kind, amp, Q, px, py):   # 高さと縫い目を、でこぼこの絵と色にする
    n = I.shape[0]; key = o.name; L = I[M][:, :3].mean(1); bl = {'knit': .0022, 'weave': .0007, 'denim': .0008, 'leather': .0010}.get(kind, 0); F = np.zeros((n, n), np.float32); F[M] = H
    if bl: T = np.zeros((n, n), np.float32); T[M] = (L - np.median(L)) / max(.05, float(L.std()) * 3) * bl; F += np.clip(T, -bl, bl)
    for _ in range(3):
        for a_, d_ in ((0, 1), (0, -1), (1, 1), (1, -1)): r = np.roll(M, d_, a_) & ~M; F[r] = np.roll(F, d_, a_)[r]
    Nn = np.dstack([(np.roll(F, 1, 1) - np.roll(F, -1, 1)) * .5 / px, (np.roll(F, 1, 0) - np.roll(F, -1, 0)) * .5 / py, np.ones(F.shape, np.float32)]); _NM[key] = Nn / np.linalg.norm(Nn, axis=2, keepdims=True) * .5 + .5; lo = np.clip(1 - np.clip(H / max(amp, 1e-6), 0, 1.2) / 1.2, 0, 1); q = I[M]; q[:, :3] *= (1 - .06 * lo - .34 * np.clip(G, 0, 1))[:, None]
    if kind == 'denim': ds = np.clip(St, 0, 1) * (np.sin((Q[:, 0] + Q[:, 2] + Q[:, 1]) * 2 * np.pi / .0045) > -.3); q[:, :3] = q[:, :3] * (1 - ds[:, None] * .75) + np.array([.72, .50, .24]) * ds[:, None] * .75
    I[M] = q; paint(o, [], 'all')


def _folds(o, b, kind='', seams=True, k=1.):
    """服のしわと縫い目: 体のどこにあたるかから高さを作り、でこぼこの絵にする"""
    paint(o, [], 'all'); key = o.name; I, pm = _CV[key]
    if pm is None: return
    P, N, M = pm; n = I.shape[0]; Q = P[M].astype(float); Nq = N[M]; J, X = b.J, b.jx; t = limb_t(b, Q); s = b.k; H = np.zeros(len(Q)); G = np.zeros(len(Q)); St = np.zeros(len(Q)); ax = np.abs(Q[:, 0]); r_ = _RNG(len(key) * 3 + 1); ph = r_.uniform(0, 6.28, 12)
    w1 = np.sin(Q[:, 0] * 21 + ph[0] + 2 * np.sin(Q[:, 2] * 13 + ph[1])) + np.sin(Q[:, 1] * 27 + ph[2] + 2 * np.sin(Q[:, 2] * 17 + ph[3])); w2 = np.sin(Q[:, 0] * 47 + ph[4]) * np.sin(Q[:, 2] * 41 + ph[5]) + np.sin(Q[:, 1] * 53 + ph[6]) * .6; rg = lambda v: (1 - np.abs(np.sin(v / 2))) ** 1.7; g = lambda v, c, w: np.exp(-((v - c) / w) ** 2)
    ua, la, ha = (J[X['left' + q]] for q in ('UpperArm', 'LowerArm', 'Hand')); uk, lk, fk = (J[X['left' + q]] for q in ('UpperLeg', 'LowerLeg', 'Foot')); La, Ll = np.linalg.norm(ha - ua), np.linalg.norm(fk - uk); arm = (ax > ua[0] - .01) & (Q[:, 2] > uk[2] + .16); leg = (Q[:, 2] < uk[2] - .02) & ~arm; tor = ~arm & ~leg; ta, tl = t['arm'], t['leg']; te = np.linalg.norm(la - ua) / La; tk = np.linalg.norm(lk - uk) / Ll; hide = {'leather': .8, 'knit': .55, 'denim': .9}.get(kind, 1.) * k; amp = .0046 * hide * s
    if arm.any():
        an = np.arctan2(Q[:, 2] - ua[2], -(Q[:, 1] - la[1])); inn = .55 + .45 * np.cos(an - .2); pa = ta * La * 2 * np.pi / .034
        H += arm * amp * (1.25 * g(ta, te, .13) * inn * rg(pa + 1.5 * np.sin(an * 1.0 + ph[7]) + w1 * 1.1) + .75 * g(ta, .93, .11) * rg(pa * .92 + 1.2 * np.sin(an + ph[8]) + w1) + .30 * rg(pa * .33 + 2.2 * np.sin(an + 1) + w1 * 1.5))
    d = np.stack([ax - ua[0] + .02, (Q[:, 2] - ua[2] + .055)], 1); rr = np.hypot(d[:, 0], d[:, 1]); aa = np.arctan2(d[:, 1], d[:, 0]); H += ~leg * amp * 1.05 * g(rr, .055 * s, .065 * s) * rg(aa * 11 + w1 * .8 + ph[9])   # わき
    w_ = marks(b)['waist'][2]; H += tor * amp * (.60 * g(Q[:, 2], w_ + .015, .055 * s) * rg(Q[:, 2] * 2 * np.pi / .030 + w1 * 1.5) + .34 * rg(ax * 34 + Q[:, 2] * 17 + w1 * 1.7) * g(Q[:, 2], w_ + .17, .14))
    if leg.any():
        w3 = np.sin(Q[:, 0] * 31 + ph[2]) * 1.2 + np.sin(Q[:, 2] * 23 + ph[4] + 1.5 * np.sin(Q[:, 0] * 25 + ph[5])) * 1.4 + np.sign(Q[:, 0]) * 1.1
        lx = np.arctan2(Q[:, 0] - np.sign(Q[:, 0]) * lk[0], -(Q[:, 1] - lk[1])); pl = tl * Ll * 2 * np.pi / .042; bk = .55 - .45 * np.cos(lx)
        H += leg * amp * (.95 * g(tl, tk, .085) * (.22 + bk) * rg(pl * .8 + 2.6 * np.sin(lx * .5 + ph[10]) + w1 * 1.6 + w3) + .45 * g(tl, tk * .62, .12) * rg(pl * .45 + 3.2 * np.sin(lx + ph[3]) + w3 * 1.6) + 1.35 * g(tl, .985, .085) * rg(pl * .9 + 2.4 * np.sin(lx + ph[11]) + w1 * 1.5 + w3 * .8) + .26 * rg(pl * .28 + 2 * np.sin(lx) + w1 * 1.4))
        cz = uk[2] - .045; d = np.stack([ax, Q[:, 2] - cz], 1); rr = np.hypot(d[:, 0], d[:, 1]); aa = np.arctan2(d[:, 1], d[:, 0]); H += ~arm * (Nq[:, 1] < .3) * amp * .95 * g(rr, .065 * s, .055 * s) * rg(aa * 9 + w1 * .7)
    H += amp * .05 * w2
    if seams:
        def sm(v, on, off=.0035): nonlocal H, G, St; v = np.where(on, v, 9.); c = np.exp(-(v / .0013) ** 2); H -= c * .0010; G += c; e = np.exp(-((np.abs(v) - off) / .0007) ** 2); St += e; H -= e * .00025
        hasA, hasL = arm.sum() > 2000, leg.sum() > 4000
        if hasA: sm((ta - .02) * La, ax > ua[0] - .05); sm(Q[:, 1] - ua[1], arm & (Nq[:, 2] < 0)); q = np.percentile(ta[arm], 99.5); sm((ta - q) * La + .018, arm)
        sm(Q[:, 0], tor & (Nq[:, 1] > .25))
        zb = Q[:, 2].min()
        if not hasL: sm(Q[:, 2] - zb - .016, tor | leg)
        else: sm((tl - np.percentile(tl[leg], 99.3)) * Ll + .016, leg); sm(Q[:, 0], (Nq[:, 1] < -.2) & (Q[:, 2] > uk[2] - .05)); sm(np.hypot(ax - .155 * s, Q[:, 2] - w_ - .012) - .085 * s, (Nq[:, 1] < -.15) & (Q[:, 2] > uk[2] - .02)); sm(np.maximum(np.abs(ax - .080 * s) - .055 * s, np.abs(Q[:, 2] - uk[2] - .015) - .062 * s), Nq[:, 1] > .3)
    L = I[M][:, :3].mean(1); bl = {'knit': .0022, 'weave': .0007, 'denim': .0008, 'leather': .0010}.get(kind, 0); F = np.zeros((n, n), np.float32); F[M] = H
    if bl: T = np.zeros((n, n), np.float32); T[M] = (L - np.median(L)) / max(.05, float(L.std()) * 3) * bl; F += np.clip(T, -bl, bl)
    for _ in range(3):
        for a_, d_ in ((0, 1), (0, -1), (1, 1), (1, -1)): r = np.roll(M, d_, a_) & ~M; F[r] = np.roll(F, d_, a_)[r]
    v = _wv(o); px = max((v[:, 0].max() - v[:, 0].min()) * 2.04, v[:, 2].max() - v[:, 2].min()) / n; _NM[key] = _hnormal(F, .5 / px); lo = np.clip(1 - np.clip(H / max(amp, 1e-6), 0, 1.2) / 1.2, 0, 1); q = I[M]; q[:, :3] *= (1 - .06 * lo - .34 * np.clip(G, 0, 1))[:, None]
    if kind == 'denim': ds = np.clip(St, 0, 1) * (np.sin((Q[:, 0] + Q[:, 2] + Q[:, 1]) * 2 * np.pi / .0045) > -.3); q[:, :3] = q[:, :3] * (1 - ds[:, None] * .75) + np.array([.72, .50, .24]) * ds[:, None] * .75; wr = np.clip(g(tl, tk * .55, .22) * leg * (Nq[:, 1] < -.3), 0, 1); q[:, :3] = q[:, :3] * (1 - .20 * wr[:, None]) + np.array([.62, .70, .80]) * .20 * wr[:, None]
    I[M] = q; paint(o, [], 'all')


def garment(name, b, color='#dfe3e8', top=None, bottom=None, sleeve=None, leg=None, neck=(.03, .06), high=0., ease=.008, open=None, collar=None, lapel=None, stand=0., cuff=None, hem=None, waist=None, hood=0., buttons=None, pleats=0, depth=.012, sharp=0., thick=.004, weave=None, folds=1.):
    """服を1着、寸法から仕立てる(型紙)。長さはm、高さは床から。
    top=上のはしの高さ(書かなければ肩から) bottom=すその高さ sleeve=そで(0肩〜1手首、書かなければそでなし) leg=ズボンの脚(0股〜1足首) neck=(襟ぐりの深さ, 首まわりの半径) high=首を上へおおう高さ
    ease=体からのゆとり。数か[(高さ, m),…]。すそを広げるとスカートやコートになる open=前の開き。幅mか[(高さ, 幅),…]
    collar=えりの幅。数か[(0後ろ〜1前, 幅),…] lapel=えりの折り返しが終わる高さ stand=えりの立ち上がり hood=フードのふくらみm
    cuff hem waist=(幅, 色[, 出っぱり]) そで口・すそ・腰の帯 buttons=(中心からのx, 上の高さ, 下の高さ, 数, 半径, 色) pleats=ひだの数 depth=ひだの深さ sharp=ひだの折り目0丸い〜1きっちり
    folds=しわの強さ0〜2 weave=織りや材質(fabric の名前か、(名前, 2色目, 目の大きさ))。戻り値は部品の並び。内側に着る物から順に作る"""
    b = _bd(b); real = getattr(b, 'real', False); H = float(b.V[:, 2].max()) / 1.6; m = {k: np.array(v) for k, v in marks(b).items()}; J, X = b.J, b.jx; n = float(J[X['neck'], 2]); w = float(m['waist'][2]); cr = float(J[X['leftUpperLeg'], 2]) - .05; an = float(J[X['leftFoot'], 2]); nz = n + (.012 if real else 0.); out = []; g = lambda z: _prof(ease, z); gt = float(np.clip(g(np.linspace(w, n - .1 * H, 5)).mean(), .003, .05)); loose = float(np.clip((gt - .003) / .022, .05, 1.)); wv = weave if isinstance(weave, (tuple, list)) else (weave, None, 1.) if weave else None; fb = lambda o, c=color: [fabric(q, wv[0], c if isinstance(c, str) else None, *([wv[1]] if len(wv) > 1 and wv[1] else []), **({'size': wv[2]} if len(wv) > 2 else {})) for q in (o if isinstance(o, list) else [o])] if wv else None; op = (lambda z: _prof(open, z)) if open else None; low = bottom if bottom is not None else w - .12 * H; main = None; front = lambda z: skin(b, 0, z, 0)[1]
    zj = w - .02 if waist or w - low > .45 * (w - an) and _prof(ease, low) - gt > .05 or pleats else cr + .12   # 上と下の布のつなぎ目
    if leg is not None:   # ズボン
        zt = top if top is not None else w + .006; zs = np.linspace(an, cr, 7); fl = [(float(z), float(max(0, g(z) - gt))) for z in zs]; main = wrap(name, b, 'torso legs', color, gap=max(.003, min(gt, .016)), top=zt, leg=(0, leg), loose=loose, flare=fl if max(f[1] for f in fl) > .001 else None); out.append(main); fb(main)
    elif top is None or top > n - .06:   # 上半身から
        zb = low if low > cr - .02 else zj; mg = max(.0025, min(gt, .024)); wh = (lambda x, y, z: np.where(y < J[X['spine'], 1] - (.045 if real else .02), np.abs(x) - op(z) * .5, 1)) if open else None
        main = wrap(name, b, 'torso' + (' arms' if sleeve else '') + (' neck' if high else ''), color, gap=mg, arm=(0, sleeve) if sleeve else None, top=n + high if high else None, bottom=zb, neck=(neck[0], neck[1]), loose=loose * (.75 if open else 1), where=wh); out.append(main); fb(main)
    if leg is None and low <= cr - .02:   # 腰から下へ広がる布
        zt = (zj + .016 if main else top if top is not None else w + .01); pts = np.linspace(zt, low, 6); pr = [(float(z), float(max(.003 if i == 0 else .005, g(z)) if not main else (-.004 if i == 0 else max(.002, g(z) - gt + .002)))) for i, z in enumerate(pts)]; av = math.degrees(float(op(low + .05)) / .17) if open else 0
        q = around(name + ('すそ' if main else ''), b, 'torso', pr, color, open=(0, max(6., av)) if open else None, pleats=pleats, depth=depth, style='box' if sharp >= .5 else 'wave', thick=thick); out.append(q); fb(q); main = main or q
    if real or SCENE.get('look') == 'cg':
        kd_ = wv[0] if wv else (color.name.split('_')[1] if not isinstance(color, str) and color.name.startswith('toonk') else '')
        for q in out:
            if _AT[q.name].get('limb') is None: _folds(q, b, kd_, True, folds)
            elif q.name in (name, name + 'すそ'): _drops(q, b, kd_, pleats, folds, not open or True)
    if collar is not None:
        cw = lambda u: float(_prof(collar, u)); z1 = lapel if lapel is not None else n - .055 * H; mg = max(.003, min(gt, .024)); a = (neck[1] + .003) * (1.10 if open else 1.); y0 = J[X['neck'], 1]; G_ = []
        for i, (sx, bk, zz, dn) in enumerate(((0, 1, .036, .040), (.80, .72, .032, .040), (.98, -.10, .020, .046), (.80, -.62, .002, .058))): z = nz + stand + zz * H; wd = cw(i / 5); G_.append([(a * sx, y0 + .014 * H + a * .92 * bk, z), ((a + .012) * sx, y0 + .014 * H + (a + .010) * .92 * bk, z - .008 * H), ((a + wd * .75) * sx, y0 + .014 * H + (a + wd * .6) * .92 * bk, z - dn * H * min(1.6, wd / .045))])
        zm = (z1 + n) / 2; o0 = float(op(zm)) * .5 if open else 0.; o1 = float(op(z1)) * .5 if open else 0.; G_ += [[(max(.034, o0), front(zm), zm + .012), (max(.040, o0 + .006), front(zm), zm + .006), (max(.036, o0) + cw(.8) * 1.25, front(zm), zm - .012)], [(max(.010, o1), front(z1), z1 + .004), (max(.014, o1 + .004), front(z1), z1), (max(.018, o1 + .008), front(z1), z1 - .006)]]; Q = np.array(G_, float); sh = Q.shape; Q = Q.reshape(-1, 3)
        for _ in range(3): _, Nq, dq = b.near(Q); Q = Q + Nq * np.clip(mg + .011 - dq, 0, .05)[:, None]
        Q = Q.reshape(sh); Q[0, :, 0] = 0; q = sheet(name + 'えり', Q.tolist(), color, thick=.004, sym=True); _over(b, q, main, .008)
        for o in q: A = _AT[o.name]; n0 = A['solid']; T = _tris(o.data); A.update(mp=np.concatenate([np.arange(n0)] * 2), n0=n0, T=T[(T < n0).all(1)], limb='collar')
        fb(q); out += q
    if hood: h = hood; q = around(name + 'フード', b, 'neck', [(-.34, .016 + h * .1), (-.05, h * .85), (.32, h), (.60, h * .75)] if not real else [(-.30, .02 + h * .15), (.0, h * .9), (.34, h), (.52, h * .72)], color, open=(0, 40), thick=.009); fb(q); out.append(q)
    sp = lambda t: (float(t[0]), t[1] if len(t) > 1 else color, float(t[2]) if len(t) > 2 else .007)
    if cuff and sleeve: d, c, e = sp(cuff); al = float(np.linalg.norm(J[X['leftHand']] - J[X['leftUpperArm']])); q = around(name + 'そで口', b, 'arm', [(sleeve - d / al, e), (sleeve + .008, e * .7)], c); fb(q, c); out += q
    if cuff and leg: d, c, e = sp(cuff); ll = float(J[X['leftUpperLeg'], 2] - an); q = around(name + 'すそ口', b, 'leg', [(leg - d / ll, e), (leg + .006, e)], c); fb(q, c); out += q
    if hem and low > cr - .02: d, c, e = sp(hem); q = around(name + 'すそ帯', b, 'torso', [(low + d, e), (low - .004, e * .5)], c); fb(q, c); out.append(q)
    if waist: d, c, e = sp(waist); zt = min(top, w + .03) if top is not None and main is not None and (leg is not None or top <= n - .06) else w + .5 * d; q = around(name + '腰', b, 'torso', [(zt + .012, e), (zt + .012 - d, e)], c, thick=.004); fb(q, c); out.append(q)
    if buttons: bx, z0, z1, num, r, c = (list(buttons) + ['#3a2c22'])[:6]; q = button(name + 'ボタン', [skin(b, bx, z0, 0), skin(b, bx, z1, 0)], r, c, on=main, n=int(num), sym=abs(bx) > .04 and not (open and abs(bx) < .06)); out += q if isinstance(q, list) else [q]
    return out


API.update({k: globals()[k] for k in 'body hairdo garment skin shoe sweep union warp displace terrain fbm scatter tree marks sculpt detail extrude inset bevel ear nails fabric toon look face paint art attach wrap around band button sheet loft scalp hair braid iris lash brow pose express'.split()})
