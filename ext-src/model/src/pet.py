# ===== 毛のある動物: 骨組みから形を作り、細い毛を全身に生やす =====
class _Spot:   # 毛色の式に渡す、体の場所
    pass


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


def creature(name='生き物', height=.5, color='#c08a52', under=None, coat=(), length=None, chest=None, waist=None, neck=None, neck_w=None, head=None, muzzle=None, nod=0., jaw=1., legs=None, ear=None, ear_to=(.3, .05, 1.), ear_round=0., ear_cup=1., ear_color=None, ear_in='#dba79a', tail=None, tail_w=None, tail_fur=None, eye=None, eye_color='#4a2a16', eye_slit=0., eye_side=0., nose='#1a1414', nose_w=1., hoof=None, horns=(), fur=None, curl=0., chest_fur=1.5, mane=None, ruff=None, whiskers=0, mouth=0., pose='stand', stride=0., look=(0, 0), collar=None, style='real', at=(0, 0, 0), rot=0, seed=0, res=None, hairs=14000):
    """4本足の生き物を、寸法から作る。長さはm。実物の寸法を思い出して書く(書かない所は height からの割合で、ふつうの体つきになる)
    height=肩の高さ length=胸からしりまで chest=胸の太さ(直径) waist=腰の太さ neck=(長さ, 上向き度) neck_w=首の太さ head=頭の幅 muzzle=(鼻先の長さ, 太さ) nod=顔の下向き度 jaw=ほおの張り legs=脚の太さ
    ear=(長さ, 幅) ear_to=耳ののびる向き(外, 後ろ, 上。上を負にするとたれ耳) ear_round=耳の先の丸さ0〜1 ear_cup=前への丸まり tail=[(後ろ, 上),…] しっぽの付け根からの通り道 tail_w=太さか[根元,…,先] tail_fur=しっぽの毛の長さ
    eye=目の直径 eye_side=目の位置0正面〜1真横 eye_slit=ひとみの細さ0〜1 nose=鼻の色(None で鼻の穴だけ) hoof=ひづめの色(None で肉球の足) horns=[([(横,前後,上),…頭の幅の半分を1とした通り道], 太さm, 色),…]
    fur=毛の長さ(0でなし) curl=巻き毛0〜1 chest_fur=胸の毛の倍率 mane=(長さ, 色)首の上のたてがみ ruff=(長さ, 色)首まわりのたてがみ whiskers=ひげの数 mouth=口の開き0〜1 stride=脚を前後に開く度
    color=体 under=腹と口もとの色 coat=[模様,…] 上から順に重ねる。(色, lambda p: 濃さ0〜1) p の場所: p.x 横 p.y 前後(0胸〜1しり) p.z 高さ(0地面〜1背中) p.up 面の上向き(-1〜1) p.head 頭0〜1 p.tail しっぽ(付け根0〜先1、ほかは-1) p.fx p.fy p.fz 頭の中の場所(頭の幅の半分が1、fy は前が負)。('side',[paint と同じ絵の命令,…]) 横から見た y,z(m) ('face',[…]) 正面から見た fx,fz に描く"""
    hg = float(height); q_ = lambda v, d: (v if v is not None else d * hg) / hg; A = lambda *a: np.array(a, float); toon = style == 'anime'; L = q_(length, 1.04); ch = q_(chest, .46) / 2; wa = q_(waist, .35) / 2; hr = q_(head, .33) / 2; nk = neck or (.21 * hg, 56); q = {'nk': (nk[0] / hg, nk[1]), 'curly': curl}; mz = muzzle or (.19 * hg, .16 * hg); ml, mr = mz[0] / hg, mz[1] / hg / 2; lg = q_(legs, .12) / 2; op = mouth; short = 1; H = hg; fl = 0 if toon else (fur if fur is not None else .045 * hg ** .8) / hg; hf = hoof is not None; f = 1.; c0 = color; c1 = under or _mul(color, 1.35, -.05); kind = ''
    if toon: hr *= 1.32; ml *= .72; lg *= 1.05
    _L = {}; top = 1. - ch * .10; sit, lie = pose == 'sit', pose == 'lie'; B = []; add = lambda a, r, b, s, bl=.10: B.append((A(*a), r, A(*b), s, None, bl)); dz = 0.
    sh = A(0, -L / 2 + ch * .35, top - ch); hp = A(0, L / 2 - wa * .55, top - wa * 1.02)
    if sit: hp = A(0, L * .17, wa * 1.20); sh = A(0, -L * .20, .98 - ch * 1.05)
    if lie: hp = A(0, L / 2 - wa * .6, wa * 1.02); sh = A(0, -L / 2 + ch * .3, ch * 1.08)
    mid = sh * .52 + hp * .48; add(sh, ch, mid + (0, 0, ch * .02), ch * .90); add(mid + (0, 0, ch * .02), ch * .88, hp, wa); add(sh + (0, -ch * .32, -ch * .10), ch * .74, sh + (0, ch * .4, -ch * .30), ch * .78)
    a = math.radians(q['nk'][1] + (14 if sit else 0) - (10 if pose == 'run' else 0)); n0 = sh + (0, -ch * .28, ch * .42); hd = n0 + A(0, -math.cos(a), math.sin(a)) * (q['nk'][0] + hr * .55); nr = hr * .74 if neck_w is None else neck_w / hg / 2; add(n0 + (0, ch * .25, -ch * .05), ch * .80, hd + (0, hr * .42, -hr * .34), nr, .14)
    yw, pt = math.radians(look[0]), math.radians(look[1] - nod); Rh = A([math.cos(yw), -math.sin(yw), 0], [math.sin(yw), math.cos(yw), 0], [0, 0, 1]) @ A([1, 0, 0], [0, math.cos(pt), math.sin(pt)], [0, -math.sin(pt), math.cos(pt)]); hw = lambda x, y, z: hd + Rh @ (A(x, y, z) * hr); hb = hr * .34; cat = eye_slit > 0 or ml < hr * .75; m_, r_ = ml / hr, mr / hr
    hadd = lambda p, r, p2, s, bl=None: B.append((hw(*p), r * hr, hw(*p2), s * hr, None, bl or hb))
    # 頭: 後頭部、ひたい、まゆ、ほお、鼻すじ、上くちびる、下あご
    hadd((0, .22, .06), .86, (0, -.18, .08), .84); hadd((0, -.30, .20), .62, (0, -.52, .10), .52)
    for s in (1, -1): hadd((s * .30, -.52, .30), .27, (s * .46, -.34, .30), .24); hadd((s * .46 * jaw, -.10, -.26), .48 * jaw ** .5, (s * .34 * jaw, -.50, -.34), .40); hadd((s * r_ * .42, -.80, -.36), r_ * .66, (s * r_ * .40, -.72 - m_ * .92, -.34 - .04 * m_), r_ * (.58 if not cat else .74), hr * .16)
    hadd((0, -.55, -.08), min(.56, r_ * 1.16), (0, -.78 - m_ * .98, -.20), r_ * (.62 if not cat else .56), hr * .26); jo = op * .30; je = A(0, -.72 - m_ * .80, -.34 - r_ * .82 - jo * (.5 + m_ * .55)); hadd((0, -.42, -.52 - jo * .10), .30 + r_ * .10, tuple(je), r_ * .42, hr * .13)
    ns = hw(0, -.80 - m_ * .98 - r_ * .34, -.16 + r_ * .10)
    hv = []
    # 脚
    ph = {'walk': (26, -22, -24, 22), 'run': (52, 40, -50, -42)}.get(pose, (stride, -stride, -stride, stride)); wx = ch * .52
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
        _L['BF'[fb == 0] + 'LR'[s < 0]] = (p0.copy(), p1.copy(), (p15 if not fb and not lie else p2 if lie else hk).copy(), p2, lg)
        fw = A(0, -1, 0); paws.append(p2)
        if hf: add(p2 + (0, lg * .15, lg * .5), lg * .80, p2 + (0, -lg * .22, -lg * .10), lg * 1.02, .02); hv.append(p2 + (0, -lg * .22, -lg * .10)); continue
        add(p2 + (0, lg * .1, 0), lg * .86, p2 + fw * lg * .55 - (0, 0, lg * .06), lg * .84, .03)
        for j in (-1.5, -.5, .5, 1.5): add(p2 + (j * lg * .42, -lg * (.72 - .05 * j * j), -lg * .16), lg * .36, p2 + (j * lg * .48, -lg * (1.18 - .10 * j * j), -lg * .24), lg * .33, .008)
    # 尾
    sg = 9; p0 = hp + (0, wa * .80, wa * .52 if not sit else -wa * .2); tp = [(0., t[0], t[1]) if len(t) == 2 else t for t in (tail or [(.18 * hg, .10 * hg), (.34 * hg, .28 * hg), (.40 * hg, .46 * hg)])]; tp = [(0, 0, 0)] + [t for t in tp if abs(t[1]) + abs(t[2]) + abs(t[0]) > 1e-6]; tp = _spl(np.array(tp, float) / hg, sg + 1) if len(tp) > 2 else np.linspace(tp[0], A(*tp[-1]) / hg, sg + 1); tw_ = tail_w if tail_w is not None else .085 * hg; tw_ = [tw_, tw_ * .55] if np.isscalar(tw_) else list(tw_); tw = lambda j: float(np.interp(j / sg, np.linspace(0, 1, len(tw_)), tw_)) / hg / 2; tr = max(tw(j) for j in range(sg + 1)); tp = [np.array([p0[0] + t[0], p0[1] + t[1], max(p0[2] + t[2], tr * 1.1)]) for t in tp]
    for i in range(sg): add(tp[i], tw(i), tp[i + 1], tw(i + 1), .03)
    if ruff: add(n0 + (0, 0, .02), ch * .98, hd + (0, hr * .8, -hr * .3), hr * 1.20, .12)
    if curl > .6: add(hw(0, .05, .55), hr * .75, hw(0, -.10, .70), hr * .62, .06); add(tp[-2], tr * 1.7, tp[-1], tr * 1.7, .03); [add(p + (0, 0, lg * 1.8), lg * 1.75, p + (0, 0, lg * 3.4), lg * 1.6, .03) for p in paws if not (sit or lie)]
    fz = lambda z: z
    TP = np.array(tp); info = {}
    def paint(V, N, C):
        dt = np.min(np.stack([np.linalg.norm(V - (TP[i] * (1 - k) + TP[i + 1] * k), axis=1) for i in range(sg) for k in (0, .5)]), 0); tail = _sm(tr * 2.0 - dt, 0, tr * .6) * (V[:, 1] > hp[1] + wa * .55); hp_ = (V - hd) @ Rh / hr; dh = np.linalg.norm(V - hd - Rh @ A(0, -.35, -.05) * hr, axis=1); head = _sm(hr * 1.42 + ml * .6 - dh, 0, hr * .22); u = (V[:, 1] - sh[1] + ch * .6) / (L); C = np.repeat(_hex(c0)[None].astype(float), len(V), 0) * (.97 + .05 * np.sin(V @ A(9., 23., 17.) + np.sin(V @ A(31., 7., 13.)) * 2)[:, None] * (0 if toon else 1)); tt = np.clip(((V - TP[0]) * _nz(TP[-1] - TP[0])).sum(1) / max(np.linalg.norm(TP[-1] - TP[0]), 1e-6), 0, 1)
        for w, c_ in ((np.clip(_sm(-N[:, 2], .15, .75) * (1 - head) + head * _sm(-hp_[:, 1], .75, 1.05) * _sm(-hp_[:, 2], -.16, .12), 0, 1), c1),): C = C * (1 - w[:, None]) + _hex(c_) * w[:, None]
        P_ = _Spot(); P_.x, P_.y, P_.z, P_.up, P_.head, P_.fx, P_.fy, P_.fz = V[:, 0] * hg, u, V[:, 2], N[:, 2], head, np.abs(hp_[:, 0]), hp_[:, 1], hp_[:, 2]; P_.tail = np.where(tail > .3, tt, -1.); P_.front = -N[:, 1]; P_.sx = hp_[:, 0]; P_.p = V * hg
        for m in coat:
            if m[0] in ('side', 'face'):
                I_ = np.concatenate([C, np.ones((len(C), 1))], 1).astype(np.float32); X_, Y_, ok = (V[:, 1] * hg, V[:, 2] * hg, 1 - head * 0) if m[0] == 'side' else (hp_[:, 0], hp_[:, 2], head * (hp_[:, 1] < .1)); J_ = I_.copy(); _ink(J_, X_.copy(), Y_.copy(), m[1], len(m) > 2 and m[2], .004 * (hg if m[0] == 'side' else 6)); C = C + (J_[:, :3] - C) * np.asarray(ok, float)[:, None]; continue
            w = np.clip(np.asarray(m[1](P_), float) * np.ones(len(C)), 0, 1)[:, None]; C = C * (1 - w) + _hex(m[0]) * w
        if ruff: w = _sm(np.linalg.norm(hp_ - A(0, -.55, -.1), axis=1), 1.0, 1.25) * _sm(sh[1] + ch * .55 - V[:, 1], 0, ch * .5) * _sm(V[:, 2] - sh[2] + ch * .8, 0, ch * .6); C = C * (1 - w[:, None]) + _hex(ruff[1]) * w[:, None]; info['mane'] = w
        if mane: ab = hd + Rh @ A(0, .35, .75) * hr - n0; tn_ = np.clip(((V - n0 - (0, 0, ch * .5)) @ ab) / max(ab @ ab, 1e-6), -.25, 1.05); w = _sm(.030 + nr * .28 - np.abs(V[:, 0]), 0, .02) * _sm(N @ _nz(A(0, 1., .9)), .25, .6) * (tn_ > -.2) * (tn_ < 1.04) * (np.linalg.norm(V - n0 - (0, 0, ch * .4) - tn_[:, None] * ab, axis=1) < max(ch, nr) * 1.5); w = np.maximum(w, head * _sm(.35 - np.abs(hp_[:, 0]), 0, .15) * _sm(hp_[:, 2], .45, .7) * (hp_[:, 1] > -.55)); C = C * (1 - w[:, None]) + _hex(mane[1]) * w[:, None]; info['crest'] = w
        if hf: dh_ = np.min(np.stack([np.linalg.norm((V - q__) * (1, 1, .8), axis=1) for q__ in hv]), 0); w = _sm(lg * 1.45 - dh_, 0, lg * .15) * (V[:, 2] < lg * 1.15); C = C * (1 - w[:, None]) + _hex(hoof) * w[:, None]; info['hoof'] = w
        # 口の線、目のまわり、つま先
        ax = np.abs(hp_[:, 0]); dk = _hex('#2a1c18')
        if op == 0: zc = -.36 - r_ * .52 - .05 * m_ + .10 * _sm(ax, r_ * .2, r_ * .9) * 0; w = np.exp(-((hp_[:, 2] - zc) / .045) ** 2) * (hp_[:, 1] < -.62) * (ax < r_ * 1.25) * .8; C = C * (1 - w[:, None]) + dk * w[:, None]
        else: w = _sm(je[2] + r_ * .48 + jo * .22 - hp_[:, 2], -.10, .0) * _sm(hp_[:, 2] - je[2] - r_ * .24, -.02, .05) * (hp_[:, 1] < -.55) * (ax < r_ * .95) * (N @ (Rh @ A(0, 0, 1)) > -.2); C = C * (1 - w[:, None]) + _hex('#7a2f30') * w[:, None]
        ey = np.linalg.norm(np.stack([ax, hp_[:, 1], hp_[:, 2]], 1) - eyp, axis=1); w = _sm(er_ * (1.34 if not toon else 0) - ey, 0, er_ * .25); C = C * (1 - w[:, None] * .92) + dk * .7 * w[:, None] * .92; info.update(head=head, tail=tail, hp=hp_, ey=ey, tt=tt); return C
    SCENE['pet'] = True; er_ = (eye / hg / 2 / hr if eye else .20) * (1.6 if toon else 1.); eyp = A(.42, -.72, .08) * (1 - eye_side) + A(.80, -.40, .16) * eye_side
    o = clay(name, B, .05, res or (104 if not toon else 130), colors=paint, toon=toon); me = o.data; nv = len(me.vertices); V = np.zeros(nv * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3); pf = [tuple(p.vertices) for p in me.polygons]; F = np.array([p if len(p) == 4 else (*p, p[0]) for p in pf]); N = _normals(V, F); N = -N if ((V - V.mean(0)) * N).sum() < 0 else N; from mathutils.bvhtree import BVHTree; tree = BVHTree.FromPolygons(V.tolist(), pf); objs = [o]; T = (lambda c: _toon(c)) if toon else (lambda c: mat('plain', c, rough=.55)); c4 = np.zeros(nv * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', c4); lin = c4.reshape(-1, 4)[:, :3]; col = np.where(lin < .0031308, lin * 12.92, 1.055 * np.maximum(lin, 0) ** (1 / 2.4) - .055); fV, fF, fN, fC, fL, fD = [V], [F], [N], [col], [], []; off = nv
    # 目
    for s in (1, -1):
        e = A(eyp[0] * s, eyp[1], eyp[2]); c = hw(*e); h_ = tree.find_nearest(Vector(c)); sp = np.array(h_[0]); d = _nz(Rh @ A(s * (.30 + .9 * eye_side), -1, .08)); r = er_ * hr; vs, Fe, Ue = _ball(r); x_ = _nz(np.cross(A(0, 0, 1), d)); y_ = np.cross(d, x_); R_ = np.stack([x_, y_, d], 1); P = sp - _nz(np.array(h_[1])) * 0 - d * r * (.40 if not toon else .62); objs.append(_add(f'{name}_目{s}', _raw('目', vs @ R_.T + P, Fe, _peteye(eye_color, eye_slit > .3, toon), Ue)))
        if not toon:   # まぶた
            up = []; 
            for sgn, k0, th in ((1, .20, .16), (-1, -.40, .10)):
                g = np.linspace(-1.25, 1.25, 11); pts = [P + r * 1.03 * (x_ * math.sin(t) + (y_ * sgn * math.cos(t) * (.62 if sgn > 0 else .66)) + d * (.76 - .30 * abs(math.sin(t)))) for t in g]; objs.append(tube(f'{name}_まぶた{s}{sgn}', [tuple(p) for p in pts], [r * (.03 + th * math.cos(t * 1.15)) for t in g], mat('plain', '#1f1512', rough=.4), 6, True))
    # 鼻
    nw = r_ * hr * .60 * nose_w; ncol = nose or c1; g = ball(f'{name}_鼻', (nw, nw * .72, nw * .66), (0, 0, 0), _toon(ncol) if toon else mat('plain', ncol, rough=.28), detail=3); gv = [np.array(v.co) for v in g.data.vertices]
    for v, p in zip(g.data.vertices, gv):
        x, y, z = (p - (0, 0, nw * .33 * 0)) / nw; z -= .66 if max(q_[2] for q_ in gv) > nw * 1.2 else 0; wd = 1. if z > 0 else 1 + z * .75; nl = math.exp(-((abs(x) - .46) / .16) ** 2 - ((z + .10) / .17) ** 2) * (y < 0) * .26; v.co = (ns + Rh @ (A(x * wd, y + nl, z) * nw)).tolist()
    if nose: objs.append(g)
    else:
        bpy.data.objects.remove(g)
        for s_ in (1, -1): c_ = hw(s_ * r_ * .42, -.78 - m_ * .98 - r_ * .30, -.20 + r_ * .02); l_ = tree.find_nearest(Vector(c_)); d_ = _nz(np.array(l_[1])); d_ = d_ if d_ @ (np.array(l_[0]) - hd) > 0 else -d_; o_ = ball(f'{name}_鼻孔{s_}', (r_ * hr * .17, r_ * hr * .10, r_ * hr * .24), (0, 0, 0), _toon('#3a2422') if toon else mat('plain', '#2a1a18', rough=.5), detail=2); o_.location = (np.array(l_[0]) - (0, 0, r_ * hr * .24) - d_ * r_ * hr * .04).tolist(); objs.append(o_)
    if op:   # 舌
        tg = [hw(0, -.62 - m_ * .35, je[2] + r_ * .46), hw(0, -.68 - m_ * .70, je[2] + r_ * .52), hw(0, -.76 - m_ * .98, je[2] + r_ * .46), hw(0, -.80 - m_ * 1.06, je[2] + r_ * .10), hw(0, -.80 - m_ * 1.04, je[2] - r_ * (.05 + .4 * op))]; rr_ = r_ * hr; X = []; Xw = Rh @ A(1, 0, 0)
        tg = _spl(np.array(tg), 12); ww = np.interp(np.linspace(0, 1, 12), [0, .4, .85, 1], [.34, .38, .34, .12]); tn = _nz(np.gradient(tg, axis=0)); up_ = _nz(np.cross(tn, Xw)); up_ = up_ * np.sign((up_[0] @ (Rh @ A(0, 0, 1))) or 1)
        for t, w, n_ in zip(tg, ww, up_):
            for a_ in np.linspace(0, 2 * np.pi, 10, endpoint=False): X.append(t + Xw * math.cos(a_) * w * rr_ + n_ * (math.sin(a_) * .10 - .10 * math.cos(a_ * 1.) ** 2 * -1 * .6) * rr_)
        objs.append(_add(name + '_舌', _raw('舌', np.array(X), np.array([[r * 10 + i, r * 10 + (i + 1) % 10, r * 10 + 10 + (i + 1) % 10, r * 10 + 10 + i] for r in range(11) for i in range(10)]), _toon('#e2747c') if toon else mat('plain', '#cf6a70', rough=.35))))
    # 耳: うすい葉の形。外側と、内側
    el_, ew_ = (ear[0] / hg, ear[1] / hg) if ear else (hr * 1.05, hr * .92); es = el_; et_ = _nz(A(*ear_to)); fp = et_[2] < 0; dn_ = _sm(-et_[2], -.25, .35); E = (A(.54, .16, .60) * (1 - dn_) + A(.60, .10, .52) * dn_, et_, 1., ew_ / 2 / el_, .22 * ear_cup * ew_ / el_ * (1 - dn_)); ec = _hex(ear_color) if ear_color else None; PW = [np.array(x) for x in ([.92, 1., .82, .48, .19, .02], [.80, 1., 1.02, .84, .45, .05])]
    for s in (1, -1):
        b_ = hw(E[0][0] * s, E[0][1], E[0][2]); d = _nz(Rh @ A(E[1][0] * s, E[1][1], E[1][2])); fw = _nz(Rh @ (A(s * .42, -1, .12) * (1 - dn_) + A(-s * 1., .45, -.20) * dn_)); fw = _nz(fw - d * (fw @ d)); sw = np.cross(d, fw); nu, nt = 11, 11; G = np.zeros((2, nt, nu, 3)); tt_ = np.linspace(-.12, 1, nt); pw = np.interp(tt_, [-.12, .15, .45, .75, .93, 1], PW[0] * (1 - ear_round) + PW[1] * ear_round); pw = pw * (1 - .38 * dn_ * _sm(.42 - tt_, 0, .4)); ecs = ec if ec is not None else np.clip(col[np.linalg.norm(V - b_, axis=1).argmin()], 0, 1)
        for j, t in enumerate(tt_):
            cen = b_ + d * es * E[2] * t + (fw * (-.05 * math.sin(t * 3)) * (1 - dn_) + (fw * -(.30 * math.sin(max(0, t) * 2.6)) + Rh @ A(s * .08, 0, 0)) * dn_) * es
            for i, x in enumerate(np.linspace(-1, 1, nu)): cup = (x * x) * E[3] * (.62 * ear_cup * (1 - dn_) - .12 * dn_) * pw[j]; base = cen + sw * x * pw[j] * es * E[3] + fw * es * cup * (1 - .4 * t); G[0, j, i] = base - fw * es * .055 * (1 - x * x) ** .5 * pw[j] ** .5; G[1, j, i] = base + fw * es * .012 * (1 - x * x) ** .5
        X = G.reshape(-1, 3); Q = []; K = lambda l, j, i: l * nt * nu + j * nu + i
        for j in range(nt - 1):
            for i in range(nu - 1): Q += [[K(0, j, i), K(0, j, i + 1), K(0, j + 1, i + 1), K(0, j + 1, i)], [K(1, j, i), K(1, j + 1, i), K(1, j + 1, i + 1), K(1, j, i + 1)]]
        Q = np.array(Q); Nq = _normals(X, Q)
        if (Nq[:nt * nu] @ fw).mean() > 0: Q = Q[:, ::-1]; Nq = -Nq
        t2 = np.tile(np.repeat(tt_, nu), 2); inn = np.repeat([0, 1], nt * nu); ed_ = np.tile(np.abs(np.linspace(-1, 1, nu)), nt * 2); cc = np.repeat(ecs[None], len(X), 0); pk = (inn * _sm(.86 - ed_, 0, .25) * _sm(.88 - t2, 0, .25))[:, None] * (.85 - .35 * dn_); cc = cc * (1 - pk) + _hex(ear_in) * pk
        m2 = _raw(f'{name}_耳{s}', X, Q, _vcol(toon)); m2['uv'] = 'keep'; objs.append(_add(f'{name}_耳{s}', m2)); _setcol(m2, cc)
        fV.append(X); fF.append(Q + off); fN.append(Nq); fC.append(cc); off += len(X); fL.append(np.where(inn == 0, 1, _sm(ed_, .55, .8) * .8 + .0) * (.42 + .33 * dn_)); fD.append(np.repeat(d[None], len(X), 0))
    # 毛
    if fl > 0:
        h_, tl_, hp_ = info['head'], info['tail'], info['hp']; nose = np.linalg.norm(V - ns, axis=1) / hr; face = h_ * _sm(-hp_[:, 1], -.10, .45); ln = np.ones(nv); lowz = _sm(V[:, 2], lg * 1.2, sh[2] - ch * .4); ln *= .34 + .66 * lowz; ln *= 1 + .55 * _sm(-N[:, 1], .2, .8) * _sm(sh[1] + ch * .2 - V[:, 1], 0, ch * .4) * (1 - h_) * (chest_fur - 1) / .55 * _sm(V[:, 2] - sh[2] + ch * .9, 0, ch * .3); ln = ln * (1 - tl_) + tl_ * (tail_fur / hg / fl if tail_fur else .9); ln = ln * (1 - h_) + h_ * (.62 - .34 * _sm(-hp_[:, 1], -.2, .35) + .30 * _sm(np.abs(hp_[:, 0]), .55, .9) * _sm(-hp_[:, 2], -.1, .3)); ln *= 1 - .62 * h_ * _sm(-hp_[:, 1], .55, .85)
        if q['curly']: ln = np.maximum(ln, .62 * (1 - h_ * _sm(-hp_[:, 1], .45, .75) * .6))
        if 'mane' in info: ln = ln * (1 - info['mane']) + info['mane'] * ruff[0] / hg / fl
        if 'crest' in info: ln = np.where(info['crest'] > .35, info['crest'] * mane[0] / hg / fl, ln)
        if 'hoof' in info: ln = ln * (info['hoof'] < .3)
        mf = max(1., .010 / H / max(fl * ln.max(), 1e-6)); ln = np.where((nose < r_ * .42) | (info['ey'] < er_ * 1.12), 0, ln * fl)
        ln = np.where((h_ > .5) & (hp_[:, 1] < -.55) & (np.abs(hp_[:, 2] - (je[2] + r_ * .46)) < .10 + jo * .2) & (np.abs(hp_[:, 0]) < r_ * .9) & (op > 0), 0, ln)
        bodyf = A(0, 1., -.30); fD0 = np.repeat(bodyf[None], nv, 0); w = _sm(sh[2] - ch * .7 - V[:, 2], 0, ch * .4)[:, None]; fD0 = fD0 * (1 - w) + A(0, .12, -1.) * w; fr_ = V - (hd + Rh @ A(0, -1.25 - m_ * .3, -.10) * hr); fD0 = fD0 * (1 - h_[:, None]) + _nz(fr_) * h_[:, None]; ck = _sm(-N[:, 1], .3, .8)[:, None] * (1 - h_[:, None]) * (V[:, 1] < sh[1])[:, None]; fD0 = fD0 * (1 - ck) + A(0, -.05, -1.) * ck
        if 'crest' in info: cw_ = (info['crest'] > .35)[:, None]; fD0 = np.where(cw_, A(.95, .10, -.35) if seed % 2 == 0 else A(-.95, .10, -.35), fD0)
        ti = np.clip((info['tt'] * sg).astype(int), 0, sg - 1); td = _nz(TP[1:] - TP[:-1])[ti]; fD0 = fD0 * (1 - tl_[:, None]) + td * tl_[:, None]; fL = [ln] + [x * fl * (1 if fl * H < .04 else .7) for x in fL]; fD = [fD0] + fD; objs.append(_furry(name + '_毛', np.concatenate(fV), np.concatenate(fF), np.concatenate(fN), np.clip(np.concatenate(fC) * 1.06, 0, 1), np.concatenate(fL), np.concatenate(fD), int(hairs), q['curly'], seed))
        if whiskers:   # ひげ
            for s in (1, -1):
                for j in range(int(whiskers)): p = hw(s * r_ * .85, -.74 - m_ * .7, -.30 - .07 * j); e = p + Rh @ A(s * .9, .10 + .10 * j, .12 - .14 * j) * hr; objs.append(tube(f'{name}_ひげ{s}{j}', [tuple(p), tuple((p + e) / 2 + (0, 0, hr * .05)), tuple(e)], [hr * .008, hr * .006, hr * .001], mat('plain', '#f3efe8', rough=.5), 4, True))
    for pt_, th_, cl_ in horns:
        for s in ((1, -1) if max(abs(t[0]) for t in pt_) > .05 else (1,)): X_ = _spl(np.array([hw(t[0] * s, t[1], t[2]) for t in pt_]), 14) if len(pt_) > 2 else np.array([hw(t[0] * s, t[1], t[2]) for t in pt_]); objs.append(tube(f'{name}_角{s}{len(objs)}', [tuple(x) for x in X_], [th_ / hg / 2 * (1 - .82 * i / (len(X_) - 1)) for i in range(len(X_))], _toon(cl_) if toon else mat('plain', cl_, rough=.5), 9, True))
    if collar: d = _nz(hd - n0); c_ = n0 + (hd - n0) * .50; e1 = A(1, 0, 0); e2 = np.cross(d, e1); rr = nr * 1.16 + fl * .45; cm = _toon(collar) if toon else mat('leather', collar); objs.append(tube(f'{name}_首輪', [tuple(c_ + (e1 * math.cos(t) + e2 * math.sin(t)) * rr) for t in np.linspace(0, 2 * math.pi, 32, endpoint=False)], hr * .10, cm, 8, close=True)); tp_ = c_ + _nz(A(0, -1, 0) - d * -d[1]) * (rr + hr * .10) - (0, 0, hr * .16); objs.append(ball(f'{name}_鈴', (hr * .13,) * 3, (tp_[0], tp_[1], tp_[2] - hr * .13), mat('metal', '#d8b25a', rough=.25)))
    if fl > 0:   # 体と毛を、同じ質感にまとめる
        for x in objs:
            if x.data.materials and x.data.materials[0].name.startswith('vcol'): x.data.materials[0] = _M['fur_']; l_ = x.data.uv_layers.get('UVMap') or x.data.uv_layers.new(name='UVMap'); l_.data.foreach_set('uv', np.tile(np.array([.9, .5], np.float32), len(x.data.loops)))
    sz_ = [(x.name, len(x.data.vertices)) for x in objs]; o = join(name, objs); W = np.zeros(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', W); W = W.reshape(-1, 3); W[:, 2] = fz(W[:, 2]); mz_ = W[:, 2].min(); W[:, 2] -= mz_; Sc = H * (1 if short == 1 else 1 / max(1 - (sh[2] - ch * .9) * (1 - short), .3)); _RIG[name] = _petrig(name, W + (0, 0, mz_), sz_, _L, sh, hp, n0, hd, Rh, hr, ch, wa, nr, ml, TP, tr, E, es, hw, pose, lambda p: (np.asarray(p, float) - (0, 0, mz_)) * Sc, Sc); o.data.vertices.foreach_set('co', (W * Sc).ravel()); o.data.update(); o.location = at; o.rotation_euler = (0, 0, math.radians(rot)); return o


API.update(creature=creature, animal=_animal, soft=_sm)


