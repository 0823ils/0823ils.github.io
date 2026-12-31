# ===== 動き: 体や生き物に骨を入れ、数字で決めた動きを GLB に書きこむ =====
import re
_FAM = []
_MV, _RIG = {}, {}   # 動き: {持ち主: {名前: (秒, fps, 関数)}}、生き物の骨


def _own(o):
    if isinstance(o, _Body): return ('b', o.name)
    if isinstance(o, str) and o in _BD: return ('b', o)
    n = o if isinstance(o, str) else o.name
    if n in _GR: return ('g', n)
    return ('c', n) if n in _RIG else ('o', n)


_REC = []   # 付けた動きの控え。形を使い回す時に、同じ動きを付け直す


def _reg(k, name, T, fps, f, loop):   # 同じ名前なら重ねる(歩きながら手をふる、など)
    _REC.append((k, name, T, fps, f, loop)); d = _MV.setdefault(k, {}); name = str(name); o = d.get(name)
    if o:
        T0, p0, g, l0 = o; A, B = (T0, T) if T0 >= T else (T, T0); n = max(1, round(A / B)) if l0 and loop else 1; r0, r1 = (1. if T0 >= T else T0 * n / A), (1. if T > T0 else T * n / A); L0, L1 = l0, loop
        def h(t):
            x, y = g(t * r0 % T0 if L0 else min(t, T0)), f(t * r1 % T if L1 else min(t, T)); z = {**x, **y}
            for q in ('move', 'turn'):
                if q in x and q in y: z[q] = np.asarray(x[q], float) + np.asarray(y[q], float)
            return z
        h.parts = (g, f); h.speed = max(getattr(g, 'speed', 0), getattr(f, 'speed', 0)); d[name] = (A, max(p0, fps), h, l0 or loop); return
    d[name] = (T, fps, f, loop)


def _rest(f, base): f.base = base; [_rest(q, base) for q in getattr(f, 'parts', ())]


def pivot(o, at):
    """物の回る中心(ドアのちょうつがい、車輪の軸)を at=(x,y,z) に移す。見た目は変わらない"""
    from mathutils import Matrix, Vector
    o = get(o); o.data = o.data.copy() if o.data.users > 1 else o.data; M = o.matrix_basis.copy(); l = M.inverted() @ Vector(at); o.data.transform(Matrix.Translation(-l)); M.translation = Vector(at); o.matrix_basis = M; o.data.update(); return o


def _mid(o): v = _wv(get(o)); return (v.min(0) + v.max(0)) / 2


def _keys(keys, secs, loop):   # [(秒, {名前: 値})] を、なめらかに読む関数にする
    ks = sorted(((float(t), dict(d)) for t, d in keys), key=lambda x: x[0]); names = sorted({k for _, d in ks for k in d}); C = {}
    def build(base):   # 書かなかった所は、もとの形
      for k in names:
        z = next(np.array(d[k], float) for _, d in ks if k in d); r = base.get(k); r = None if r is None else np.resize(np.array(r, float), z.shape) if z.shape else np.float64(np.ravel(r)[-1]); pt = [(t, np.array(d[k], float) if k in d else r) for t, d in ks if k in d or r is not None]; T, V = np.array([p[0] for p in pt]), np.array([p[1] for p in pt])
        if loop and T[-1] < secs - 1e-6: T, V = np.append(T, T[0] + secs), np.concatenate([V, V[:1]])
        C[k] = (T, V)
    def at(t):
        r = {}
        b_ = getattr(at, 'base', {})
        if not C or at.__dict__.get('of') is not b_: C.clear(); build(b_); at.of = b_
        for k, (T, V) in C.items():
            n = len(T)
            if n == 1: r[k] = V[0]; continue
            x = T[0] + (t - T[0]) % secs if loop else min(max(t, T[0]), T[-1]); i = int(np.clip(np.searchsorted(T, x, 'right') - 1, 0, n - 2)); h = T[i + 1] - T[i]; u = (x - T[i]) / max(h, 1e-9)
            def m(j):
                if loop: a, c = (j - 1, j + 1) if 0 < j < n - 1 else (n - 2, 1); dt = (T[j] - T[j - 1] if j > 0 else T[n - 1] - T[n - 2]) + (T[j + 1] - T[j] if j < n - 1 else T[1] - T[0]); return (V[c] - V[a]) / max(dt, 1e-9)
                return (V[j + 1] - V[j - 1]) / (T[j + 1] - T[j - 1]) if 0 < j < n - 1 else V[j] * 0
            r[k] = V[i] * (1 + 2 * u) * (1 - u) ** 2 + h * m(i) * u * (1 - u) ** 2 + V[i + 1] * u * u * (3 - 2 * u) + h * m(i + 1) * u * u * (u - 1)
        return r
    return at


def motion(who, name, keys, secs=None, loop=True, fps=24, at=None):
    """動きを付ける。who=体(body)、生き物(creature)、ふつうの物。keys=[(秒, dict(…)),…] その時の形。間はなめらかにつながる
    体: pose と同じ書き方(hand_R=(x,y,z) foot_L=(x,y,z) look=(左右,上下) 骨の名前=(x,y,z度))と、move=(x,y,z)腰の移動m turn=体の向き度。書かない所は、もとのポーズのまま
    生き物: 骨の名前=(x,y,z度) body neck head tail1〜tail4 ear_L ear_R leg_FL leg_FR leg_BL leg_BR(付け根) knee_FL… foot_FL…、move turn。x=前後にかたむく y=体の軸でひねる z=左右を向く
    物: move=(x,y,z)m turn=(x,y,z)度 size=倍率。物の真ん中を中心に回る。at=(x,y,z) で中心を決める(ドアのちょうつがいなど)。並びを渡すと、ひとまとまりで動く
    同じ物に同じ名前でもう一度書くと重なる(gait で歩かせて、motion で手をふる)"""
    if isinstance(who, (list, tuple)):
        ro_ = any('turn' in d or 'size' in d for _, d in keys); c = at if at is not None else np.mean([_mid(q) for q in who], 0) if ro_ else None; [motion(q, name, keys, secs, loop, fps, tuple(c) if c is not None else None) for q in who]; return who
    if not _FAM and _own(who)[0] == 'o' and _family(who if isinstance(who, str) else who.name):   # 親を動かすと、子も一緒
        fam = [who] + [q for n in _family(who if isinstance(who, str) else who.name) for q in _find(n)]; _FAM.append(1)
        try: motion(fam, name, keys, secs, loop, fps, tuple(at) if at is not None else tuple(_joint(get(who))))
        finally: _FAM.clear()
        return who
    k = _own(who); T = float(secs or max(t for t, _ in keys) or 1.); f = _keys(keys, T, loop); k[0] == 'o' and (at is not None or any('turn' in d or 'size' in d for _, d in keys)) and pivot(who, at if at is not None else _mid(who)); _reg(k, name, T, fps, f, loop); return who


def spin(o, axis='x', turns=1., secs=1., name='回る', at=None):
    """物を回し続ける。axis=回す軸、turns=secs 秒で何回転(負で逆)。車輪、歯車、風車。並びを渡すと、1つずつその場で回る。at=(x,y,z) を書くと、全部がそこを中心に回る"""
    for q in o if isinstance(o, (list, tuple)) else [o]:
        i = 'xyz'.index(axis); _own(q)[0] == 'o' and pivot(q, at if at is not None else _mid(q)); _reg(_own(q), name, float(secs), 24, lambda t, i=i: {'turn': np.array([360. * turns * t / secs if j == i else 0. for j in range(3)])}, True)
    return o


def _step(ph, d, lift):   # 足の道: ph 0〜1、d=地面についている割合 → (前後 -1前〜1後ろ, 上 0〜1, 足首の角度)
    ph = ph % 1.
    if ph < d: u = ph / d; return 2 * u - 1, 0., (0. if u < .55 else -46. * ((u - .55) / .45) ** 1.6) + (14. * (1 - u / .14) if u < .14 else 0.)
    u = (ph - d) / (1 - d); e = u * u * (3 - 2 * u); return 1 - 2 * e, math.sin(math.pi * u ** .8) * lift, -46. * (1 - u) ** 2 * (1 - e) + 14. * e ** 3


def gait(who, name='歩く', speed=1.3, stride=None, lift=None, bounce=None, swing=1., lean=None, sway=1., wag=0., nod=1., fps=24):
    """歩く・走る動きを、速さから計算する(その場で足ぶみ。地面を speed で動かすか、作品の側で進める)。who=体か生き物。speed=m/秒(人は 1.3 で歩き、3 で小走り、6 で全力。生き物は大きさに合わせて、歩き→速足→かけ足に自然に変わる)
    stride=歩幅m lift=足を上げる高さm bounce=上下のゆれm swing=腕の振り0〜2 lean=前かがみ度 sway=腰のゆれ0〜2 wag=しっぽを振る度 nod=頭のゆれ。secs は自動(左右1歩ずつ)"""
    k = _own(who)
    if k[0] == 'b':
        b = _bd(who); J, X = b.J, b.jx; Ll = float(J[X['leftUpperLeg'], 2] - J[X['leftFoot'], 2]); fr = speed / math.sqrt(9.8 * Ll); run = float(_sm(np.array(fr), .60, .95)); st = stride or Ll * (.42 + .62 * min(fr, 2.6) ** .8) * (1 + .35 * run); T = 2 * st / speed; d = .62 - .27 * run - .04 * min(fr, 2); lf = lift if lift is not None else Ll * (.10 + .30 * run); bo = bounce if bounce is not None else Ll * (.022 + .035 * run); ln = lean if lean is not None else 2 + 9 * run; ank = float(J[X['leftFoot'], 0]) * (.55 if getattr(b, 'real', False) else .62); bend = 14 + 72 * run; drop = Ll * (.018 + .050 * run)
        def f(t):
            u = t / T; r = {}; c, s_ = math.cos(2 * math.pi * u), math.sin(2 * math.pi * u); reach = st * d
            for sd, o_, sg in (('L', 0., 1), ('R', .5, -1)): y, z, a = _step(u + o_ + d / 2, d, 1.); r['foot_' + sd] = np.array([ank * sg * (1 - .35 * run), y * reach * .5 - .012, z * lf * (1.0 if y > 0 else .72) + max(0., -a - 8) / 46 * .035 * Ll * 2]); r['pitch_' + sd] = np.array(a * (1 + .25 * run))
            bob = math.cos(4 * math.pi * u + (math.pi if run > .5 else 0)); r['move'] = np.array([.022 * sway * s_ * (1 - run * .6) * Ll, 0, -drop - bo * bob]); hy = 7 * sway * c * (1 + .4 * run); r['hips'] = np.array([-ln * .35, hy, 2.6 * sway * s_]); r['spine'] = np.array([-ln * .35, -hy * .7, -1.6 * sway * s_]); r['chest'] = np.array([-ln * .30, -hy * 1.0, -1.2 * sway * s_]); r['neck'] = np.array([ln * .45, hy * .3, 0]); r['head'] = np.array([ln * .45, hy * .4, 0]); A = (24 + 20 * run) * swing
            for sd, sg in (('left', 1), ('right', -1)): w = -c * sg * A; r[sd + 'Shoulder'] = np.array([0, w * .10, -sg * (12 if getattr(b, 'real', False) else 0)]); r[sd + 'UpperArm'] = np.array([w - 6 * run, 0, -sg * ((66 if getattr(b, 'real', False) else 76) - 6 * run)]); r[sd + 'LowerArm'] = np.array([0, -sg * (bend + max(0., -w if False else w) * (.35 + .25 * run)), 0]); r[sd + 'Hand'] = np.array([0, 0, 0])
            return r
        f.speed = speed; _reg(k, name, T, max(fps, int(12 / T) + 1), f, True); return who
    if k[0] != 'c': raise ValueError('gait は体(body)か生き物(creature)に使う。物は motion か spin')
    g = _RIG[k[1]]; h = g['h']; fr = speed / math.sqrt(9.8 * h); w1, w2 = float(_sm(np.array(fr), .55, .80)), float(_sm(np.array(fr), 1.35, 1.75)); st = stride or h * (.55 + .75 * min(fr, 3) ** .75) * (1 + .55 * w2); T = 2 * st / speed; d = .64 - .20 * w1 - .16 * w2; lf = lift if lift is not None else h * (.09 + .07 * w1 + .10 * w2); bo = bounce if bounce is not None else h * (.008 + .022 * w1 + .045 * w2); m_ = lambda a, b_, c: (a if w1 < .5 else b_) if w2 < .5 else c; off = dict(BL=m_(0., 0., .0), FL=m_(.25, .5, .52), BR=m_(.5, .5, .10), FR=m_(.75, 0., .64)); ln = lean or 0.
    def f(t):
        u = t / T; r = {'legs': {}}; s_, c = math.sin(2 * math.pi * u), math.cos(2 * math.pi * u)
        for q, o_ in off.items(): y, z, a = _step(u + o_, d, 1.); r['legs'][q] = (y * st * d * .5, z * lf, a)
        bob = math.cos(4 * math.pi * u); r['move'] = np.array([.010 * h * sway * s_ * (1 - w2), 0, -h * (.012 + .02 * w1) - (bo * bob if w2 < .5 else bo * c)]); r['body'] = np.array([(7 * w2 * s_ + ln), 2.2 * sway * s_ * (1 - w2), 2.0 * sway * c * (1 - w2)]); r['neck'] = np.array([(3.5 * (1 - w2) * math.cos(4 * math.pi * u + .8) - 8 * w2 * s_) * nod, 0, 0]); r['head'] = np.array([(-2. * (1 - w2) * math.cos(4 * math.pi * u + .8) + 5 * w2 * s_) * nod, 0, 0]); wg = wag or 5 * (1 - w2)
        for i in range(4): r['tail%d' % (i + 1)] = np.array([w2 * 9 * math.sin(2 * math.pi * u - i * .6), 0, wg * (.5 + .25 * i) * math.sin(2 * math.pi * u * (2 if wag else 1) - i * .7)])
        for e, sg in (('ear_L', 1), ('ear_R', -1)): r[e] = np.array([(3 + 6 * w2) * math.sin(4 * math.pi * u + 1), 0, 0])
        return r
    if g['pose'] not in ('stand', 'walk', 'run'): raise ValueError('gait は立っている生き物に使う。creature の pose を stand か walk に')
    f.speed = speed; _reg(k, name, T, max(fps, int(12 / T) + 1), f, True); return who


def _q(R):   # 回転行列 → 四元数(x,y,z,w)
    m = R; t = np.trace(m)
    if t > 0: s = math.sqrt(t + 1) * 2; return np.array([(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, .25 * s])
    i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3; s = math.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k])) * 2; q = np.zeros(4); q[i] = .25 * s; q[3] = (m[k, j] - m[j, k]) / s; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s; return q


def _eu(v):   # 度 (x, y, z) → 行列。Blender の向き
    x, y, z = (math.radians(float(a)) for a in v); cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z); return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])


_GB = np.array([[1., 0, 0], [0, 0, 1], [0, -1, 0]])   # Blender → GLB の向き


def _frames(T, fps, loop): n = max(2, int(round(T * fps))) + 1; return np.linspace(0, T, min(n, max(97, int(T * 24) + 1)))


def _toward(u, v):   # u を v へ回す、いちばん短い回し方
    u, v = u / np.linalg.norm(u), v / np.linalg.norm(v); w = np.cross(u, v); c = float(u @ v)
    if c < -.9999: return np.eye(3)
    K = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)


def _hang(b, g):   # すそと長い髪に、ぶらさがる骨を足す。重ね着のすそは同じ骨で一緒に動く
    R0, P0, X = g['R'], g['P'], b.jx; H = []; nj = len(b.jn); sk = []; g['prof'] = []
    for hair in (False, True):
        pj = X['head'] if hair else X['hips']; lo_ = lambda q: R0[pj].T @ (P0[X[q]] - P0[pj]); pv = lo_('neck')[2] + .005 if hair else lo_('leftUpperLeg')[2] + .015; K = 10 if hair else 14; G = []
        for n, Y, X0, a in g['soft']:
            if n not in g['w'] or not (n in b.hairs if hair else a.get('skirt')): continue
            L = (Y - P0[pj]) @ R0[pj]
            if L[:, 2].min() < pv - (.10 if hair else .05): G.append((n, Y, L))
        if not G: continue
        cy = lo_('neck')[1] if hair else np.median(np.concatenate([L[L[:, 2] < pv + .03, 1] for _, _, L in G])); c = np.array([0, cy, pv]); ang = np.arange(K) * 2 * np.pi / K; Az = [np.arctan2(L[:, 0], -(L[:, 1] - cy)) for _, _, L in G]; Rr = [np.hypot(L[:, 0], L[:, 1] - cy) for _, _, L in G]; ok = []
        for k in range(K):
            d = np.array([math.sin(ang[k]), -math.cos(ang[k]), 0]); best = None; zl = 9.
            for (n, Y, L), az, r in zip(G, Az, Rr):
                s = (np.abs((az - ang[k] + np.pi) % (2 * np.pi) - np.pi) < np.pi / K * 1.25) & (L[:, 2] < pv + .03)
                if s.sum() < 4: continue
                z, rs = L[s, 2], r[s]; lo = np.percentile(z, 4); zl = min(zl, lo); t = np.abs(z - pv) < .05; rt = rs[t].mean() if t.sum() > 2 else rs.mean(); e = z < lo + max(.03, (pv - lo) * .12)
                if best is None or (rt < best[0] if not hair else lo < best[2]):   # いちばん内側の布で、すきまを測る
                    zz = np.linspace(pv - .02, lo, 9); h_ = (pv - lo) / 14 + .012; pr = np.array([np.percentile(rs[np.abs(z - q) < h_], 12) if (np.abs(z - q) < h_).sum() > 2 else np.nan for q in zz]); pr = np.interp(zz[::-1], zz[::-1][~np.isnan(pr[::-1])], pr[::-1][~np.isnan(pr[::-1])])[::-1] if not np.isnan(pr).all() else np.full(9, rt); best = (rt, rs[e].mean(), lo, np.arctan2(pr - rt, pv - zz), np.hypot(pr - rt, pv - zz))
            if best is None: ok.append(None); continue
            rt, re, lo, fa, fr = best; w_ = (pv - zl) / max(pv - lo, .01); C_ = c + d * rt; E_ = C_ + (d * (re - rt) + (0, 0, lo - pv)) * max(1, w_); ok.append((C_, E_, fr, fa))
        good = [k for k in range(K) if ok[k]]
        if not good: continue
        src = [k if ok[k] else min(good, key=lambda q: min((q - k) % K, (k - q) % K)) for k in range(K)]; base = nj + len(H)
        for (n, Y, L), az in zip(G, Az):
            f_ = (az / (2 * np.pi) * K) % K; i0 = np.floor(f_).astype(int) % K; u = f_ - np.floor(f_); u = u * u * (3 - 2 * u); w = _sm(pv + (.02 if hair else .07) - L[:, 2], 0, .16 if hair else .085); W = g['w'][n]; q = np.zeros((len(W), K)); q[np.arange(len(W)), i0] += (1 - u) * w; q[np.arange(len(W)), (i0 + 1) % K] += u * w; t = _sm(pv + .12 - L[:, 2], 0, .05); W0 = np.zeros((len(W), nj)); W0[:, pj] = 1; g['w'][n] = (W * (1 - w[:, None]) if hair else W * (1 - t)[:, None] + W0 * (t - w).clip(0)[:, None], base, q)
            if not hair: sk.append((n, Y))
        H += [(pj, hair, k, ok[src[k]][0], ok[src[k]][1], K) for k in range(K)]; g['prof'] += [ok[src[k]][2:] for k in range(K)]
    N = nj + len(H)
    for n, W in list(g['w'].items()):
        if isinstance(W, tuple): Z = np.zeros((len(W[0]), N)); Z[:, :nj] = W[0]; Z[:, W[1]:W[1] + W[2].shape[1]] = W[2]; g['w'][n] = Z
        elif len(W[0]) < N: g['w'][n] = np.concatenate([W, np.zeros((len(W), N - W.shape[1]))], 1)
    for n, Y, X0, a in g['soft']:   # すその上のボタンなどは、布と一緒に
        if n in b.hairs or a.get('skirt') or a.get('limb') or isinstance(a.get('mp'), np.ndarray) or not sk or len(Y) > 6000 or isinstance(a.get('w'), str) or g['w'][n][:, [i for k, i in X.items() if 'Arm' in k or 'Hand' in k or any(q in k for q in ('Thumb', 'Index', 'Middle', 'Ring', 'Little'))]].sum(1).mean() > .3: continue
        for sn, SY in sk:
            t = _KD(len(SY)); [t.insert(p, i) for i, p in enumerate(SY.tolist())]; t.balance(); f = [t.find(p) for p in Y.tolist()]; d = np.array([q[2] for q in f])
            if d.min() < .012 and np.median(d) < .03: g['w'][n] = g['w'][sn][[q[1] for q in f]]
    return H


def _sway(b, g, H, ts, RS, PS, loop, speed):   # ぶらさがる骨の向きを、重さ・ゆれ・脚から決める
    X = b.jx; nT = len(ts); dt = (ts[-1] - ts[0]) / max(nT - 1, 1); n = len(H); s = b.k; R0, P0 = g['R'], g['P']; out = np.zeros((nT, n, 3, 3)); real = getattr(b, 'real', False)
    if not n: return out
    pj = np.array([h[0] for h in H]); hair = np.array([h[1] for h in H]); C, E = np.array([h[3] for h in H]), np.array([h[4] for h in H]); U = E - C; Ln = np.linalg.norm(U, axis=1); az = np.array([h[2] * 2 * np.pi / h[5] for h in H]); D = np.stack([np.sin(az), -np.cos(az), 0 * az], 1); Tn = np.stack([np.cos(az), np.sin(az), 0 * az], 1); f0 = np.arctan2((U * D).sum(1), -U[:, 2])
    lj = [X[q + k] for q in ('left', 'right') for k in ('UpperLeg', 'LowerLeg', 'Foot')]; Vb, Wb = g['V'], g['w'][b.name][:, :len(b.jn)]; hp_ = b.J[X['leftUpperLeg'], 2]; sel = np.flatnonzero((Wb[:, lj].sum(1) > .25) & (b.V[:, 2] < hp_ + .06)); sel = sel[np.linspace(0, len(sel) - 1, min(1400, len(sel))).astype(int)]; Vb, Wb = Vb[sel], Wb[sel]
    def need(R, P):   # 脚の肌にふれない、いちばん小さい開き
        q = np.einsum('vab,vb->va', np.tensordot(Wb, R, 1), Vb) + Wb @ (P - np.einsum('jab,jb->ja', R, b.J)); q = (q - P[X['hips']]) @ R[X['hips']]; d = q[None] - C[:, None]; l = np.abs((d * Tn[:, None]).sum(2)); o, z = (d * D[:, None]).sum(2), -d[..., 2]; rho = np.hypot(o, z); v = (l < .088) & (rho > .05) & (rho < Ln[:, None] + .07) & (o > -.05) & (z > -.10); return np.maximum(0, np.where(v, np.arctan2(o, z) + .022 / np.maximum(rho, .05) - np.stack([np.interp(rho[i], *g['prof'][i]) for i in range(len(rho))]), -9).max(1))
    bs = need(R0, P0); th = np.array([need(RS[i], PS[i]) - bs for i in range(nT)]); th[:, hair] = 0
    for a, h in enumerate(H):   # となりとなじませる
        if h[2] == 0 and not h[1]:
            K = h[5]; q = th[:, a:a + K]
            for _ in range(3): q = np.maximum(q, .30 * np.roll(q, 1, 1) + .40 * q + .30 * np.roll(q, -1, 1))
            if loop:
                for _ in range(max(1, int(.05 / max(dt, 1e-3)))): p = q[:-1]; p = np.maximum(p, .25 * np.roll(p, 1, 0) + .5 * p + .25 * np.roll(p, -1, 0)); q = np.concatenate([p, p[:1]])
            th[:, a:a + K] = q
    x = v = None; reps = 4 if loop else 1; w_ = np.array([-.30, .10, 0]) * 0; ch = X['upperChest'] if 'upperChest' in X else X['chest']; c0 = P0[ch]; cr0 = np.einsum('ji,nj->ni', R0[ch], np.einsum('nij,nj->ni', R0[pj], E) + P0[pj] - c0)
    for rp in range(reps):
        for i in range(nT):
            Rp = RS[i][pj]; piv = np.einsum('nij,nj->ni', Rp, C) + PS[i][pj]; u = np.einsum('nij,nj->ni', Rp, U); ur = np.einsum('nij,nj->ni', R0[pj], U); tg = u * np.where(hair, .35, .72)[:, None] + ur * np.where(hair, .65, .28)[:, None] + np.array([0, 1., .12]) * (min(speed, 7) ** 1.2 * .020 * Ln * np.where(hair, 1., .45))[:, None]; tg = piv + tg / np.linalg.norm(tg, axis=1, keepdims=True) * Ln[:, None]
            if x is None: x, v = tg.copy(), np.zeros_like(tg)
            m = max(1, int(math.ceil(dt / .008))); h = dt / m; om = np.sqrt(9.8 / np.maximum(Ln, .08))[:, None] * np.where(hair, 1.25, 1.9)[:, None]
            for _ in range(m if i or rp else 0): v += ((tg - x) * om ** 2 - v * om * 1.05) * h; x = x + v * h
            q = x - piv; q = q / np.linalg.norm(q, axis=1, keepdims=True) * Ln[:, None]; loc = np.einsum('nji,nj->ni', Rp, q)
            o = (loc * D).sum(1); t = (loc * Tn).sum(1).clip(-.35 * Ln, .35 * Ln); z = -loc[:, 2]; an = np.arctan2(o, z); lo = f0 + th[i]; an = np.where(hair, an, np.clip(np.maximum(an, lo), lo, lo + .25)); rr = np.hypot(o, z); loc = D * (np.sin(an) * rr)[:, None] + Tn * t[:, None] + np.array([0, 0, -1.]) * (np.cos(an) * rr)[:, None]
            if hair.any():   # 髪は、背中と肩の中へ入らない
                e = np.einsum('nij,nj->ni', Rp, loc) + piv; cl = (e - PS[i][ch]) @ RS[i][ch]; a0, a1 = np.hypot(cr0[:, 0], cr0[:, 1]), np.hypot(cl[:, 0], cl[:, 1]); k = hair & (a1 < a0) & (cl[:, 2] < .12); cl[k, :2] *= (a0[k] / np.maximum(a1[k], 1e-6))[:, None]; e2 = cl @ RS[i][ch].T + PS[i][ch]; loc = np.where(k[:, None], np.einsum('nji,nj->ni', Rp, e2 - piv), loc)
            x = np.einsum('nij,nj->ni', Rp, loc / np.linalg.norm(loc, axis=1, keepdims=True) * Ln[:, None]) + piv
            for j in range(n): out[i, j] = Rp[j] @ _toward(U[j], loc[j]) @ R0[pj[j]].T
    if loop:   # 終わりと始まりをつなぐ
        d = [_toward(np.array([0, 0, 1.]), np.array([0, 0, 1.]))]; out[-1] = out[0]
    return out


def _body_anim(b):   # 体: 骨の場所(仕上げた形)と、動きごとの向き・腰の移動
    g = b.rig; R0, P0, Rz = g['R'], g['P'], g['Rz']; put = lambda x: (x - (0, 0, g['mz'])) @ Rz.T + b.at; H = _hang(b, g); keep = (b.pose, getattr(b, 'aim', {}), getattr(b, 'legs', False), getattr(b, 'side', 1)); out = {}
    rb = {**{k: b.pose.get(k, (0, 0, 0)) for k in b.jn}, 'move': 0., 'turn': 0., 'look': keep[1].get('look', (0, 0)), 'pitch_L': 0., 'pitch_R': 0.}
    for s_, q in (('L', 'left'), ('R', 'right')): rb['hand_' + s_] = P0[b.jx[q + 'Hand']]; rb['elbow_' + s_] = P0[b.jx[q + 'LowerArm']]; rb['foot_' + s_] = P0[b.jx[q + 'Foot']] - (0, 0, b.J[b.jx[q + 'Foot'], 2])
    for name, (T, fps, f, loop) in _MV.get(('b', b.name), {}).items():
        _rest(f, rb)
        ts = _frames(T, fps, loop); QS, MS, RS, PS = [], [], [], []
        for t in ts:
            r = f(float(t)); r = dict(r); mv = np.asarray(r.pop('move', (0, 0, 0)), float); tn = float(np.ravel(r.pop('turn', 0.))[-1]); am = {k: r.pop(k) for k in list(r) if k[:5] in ('hand_', 'foot_', 'elbow', 'pitch') or k == 'look'}; full = 'foot_L' in am and 'foot_R' in am
            for k in r:
                if k not in b.jx: raise ValueError(f'動き「{name}」: 骨「{k}」はない。使えるのは ' + ' '.join(n for n in b.jn if 'Eye' not in n) + ' と hand_L hand_R foot_L foot_R look elbow_L elbow_R move turn')
            b.pose = {**keep[0], **{k: list(np.ravel(v)) for k, v in r.items()}}; b.aim = {**({} if full and 'leftUpperArm' in r else keep[1]), **{k: (tuple(np.ravel(v)) if np.ndim(v) else float(v)) for k, v in am.items()}}; b.legs = keep[2] and not full; b.mv = mv
            R, P = _bones(b); Y = _eu((0, 0, tn)); Q = np.einsum('ij,njk,nkl->nil', Rz @ Y, R, np.transpose(R0, (0, 2, 1))) @ Rz.T; QS.append(Q); MS.append(put((P[0] @ Y.T)[None])[0]); RS.append(Y @ R); PS.append(P @ Y.T)
        QS = np.array(QS)
        if H: S_ = _sway(b, g, H, ts, RS, PS, loop, getattr(f, 'speed', 0.)); QS = np.concatenate([QS, np.einsum('ij,tnjk->tnik', Rz, S_) @ Rz.T], 1)
        out[name] = (ts, QS, np.array(MS), loop)
    b.pose, b.aim, b.legs, b.side = keep; b.mv = None; PH = np.array([R0[h[0]] @ h[3] + P0[h[0]] for h in H]).reshape(-1, 3); return dict(names=list(b.jn) + [('髪' if h[1] else 'すそ') + str(i) for i, h in enumerate(H)], par=list(b.jp) + [h[0] for h in H], pos=put(np.concatenate([P0, PH])), anim=out, w={**g['w']})


def _ik2(a, m, e, to, fwd):   # 2本の骨を、a から to へ届かせる。前後と上下の面の中で
    l1, l2 = np.linalg.norm(m - a), np.linalg.norm(e - m); d = to - a; D = float(np.clip(np.linalg.norm(d), abs(l1 - l2) + 1e-4, (l1 + l2) * .9995)); d = d / max(np.linalg.norm(d), 1e-9); x = (l1 * l1 - l2 * l2 + D * D) / (2 * D); h = math.sqrt(max(0, l1 * l1 - x * x)); n = np.cross((1., 0, 0), d); n = n if n @ fwd > 0 else -n; k = a + d * x + n * h; return k, a + d * D


def _rx(u, v):   # u を v へ回す(x軸まわり)
    a = math.atan2(v[2], v[1]) - math.atan2(u[2], u[1]); return np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])


def _petrig(name, V, sz, L, sh, hp, n0, hd, Rh, hr, ch, wa, nr, ml, TP, tr, E, es, hw, pose, fin, Sc):   # 生き物の骨と重み
    A = lambda *a: np.array(a, float); mid = (sh + hp) / 2; nm, par, P, S = ['body', 'neck', 'head'], [-1, 0, 1], [mid, n0 + (0, ch * .15, 0), hd + Rh @ A(0, .40, -.30) * hr], []; i_ = lambda k: nm.index(k); jm = P[2]
    S += [(0, sh, ch, mid, ch * .92), (0, mid, ch * .92, hp, wa), (1, P[1] * .6 + jm * .4, nr * 1.05, jm, nr), (2, hd + Rh @ A(0, .1, .05) * hr, hr * .95, hd + Rh @ A(0, -.8, -.2) * hr, hr * .6), (2, hd + Rh @ A(0, -.8, -.2) * hr, hr * .5, hd + Rh @ A(0, -.8, -.25) * hr + Rh @ A(0, -ml, 0), hr * .4)]; tip, bend = {}, {}
    for q, (p0, p1, p2, p3, lg) in L.items():
        a = len(nm); nm += ['leg_' + q, 'knee_' + q, 'foot_' + q]; par += [0, a, a + 1]; P += [p0, p1, p2]; r0 = ch * .34 if q[0] == 'F' else wa * .5; S += [(a, p0 * .7 + p1 * .3, r0, p1, lg * 1.2), (a + 1, p1, lg * 1.2, p2, lg), (a + 2, p2, lg, p3, lg * 1.05), (a + 2, p3, lg * 1.05, p3 + (0, -lg * 1.1, 0), lg * .6)]
        d = p2 - p0; k = p1 - p0; k = k - d * ((k @ d) / max(d @ d, 1e-9)); k[0] = 0; bend[q] = k / np.linalg.norm(k) if np.linalg.norm(k) > .004 else A(0, 1. if q[0] == 'F' else -1., 0); z0 = p0[2]; tip[q] = A(p3[0], p0[1] + (z0 * (.0736 - .040 - .0168) if q[0] == 'F' else z0 * .09), lg * .72)
    n = len(TP) - 1
    for i in range(4): a, b_ = TP[int(round(i * n / 4))], TP[int(round((i + 1) * n / 4))]; nm.append(f'tail{i + 1}'); par.append(0 if i == 0 else len(nm) - 2); P.append(a); S.append((len(nm) - 1, a * (1 if i else .7) + b_ * (0 if i else .3), tr * 1.1, b_, tr))
    for s, q in ((1, 'L'), (-1, 'R')): nm.append('ear_' + q); par.append(2); P.append(hw(E[0][0] * s, E[0][1], E[0][2]))
    def wt(X):
        G = np.full((len(X), len(nm)), 9.)
        for j, a, r, b_, r2 in S: d = b_ - a; t = np.clip((X - a) @ d / max(d @ d, 1e-12), 0, 1); G[:, j] = np.minimum(G[:, j], np.linalg.norm(X - a - d * t[:, None], axis=1) - r - (r2 - r) * t)
        for q, (p0, p1, p2, p3, lg) in L.items():   # 反対の脚には付かない
            a = i_('leg_' + q); G[X[:, 0] * p0[0] < 0, a:a + 3] += .5
        g_ = G - G.min(1, keepdims=True); W = np.exp(-g_ / .022) * (g_ < .10); return W / W.sum(1, keepdims=True)
    W, o = [], 0
    for k, m in sz:
        X = V[o:o + m]; o += m; w = np.zeros((m, len(nm))); t = k[len(name):]
        if t.startswith('_耳'): e = i_('ear_L' if t.startswith('_耳1') else 'ear_R'); u = _sm(np.linalg.norm(X - P[e], axis=1), 0, es * .35); w[:, e] = u; w[:, 2] = 1 - u
        elif t.startswith('_毛'):   # 毛は1本ずつ、根元に付いて動く
            r = X.reshape(-1, 6, 3)[:, :2].mean(1) if m % 6 == 0 else X; w = wt(r)
            for e, s in ((i_('ear_L'), 1), (i_('ear_R'), -1)): et = P[e] + _nz(Rh @ A(E[1][0] * s, E[1][1], E[1][2])) * es; d = et - P[e]; tt = np.clip((r - P[e]) @ d / (d @ d), 0, 1); on = (np.linalg.norm(r - P[e] - d * tt[:, None], axis=1) < es * E[3] * 1.15) & (tt > .25); w[on] = 0; w[on, e] = _sm(tt[on], .1, .5); w[on, 2] = 1 - w[on, e]
            w = np.repeat(w, 6, 0) if m % 6 == 0 else w
        elif t.startswith('_首輪') or t.startswith('_鈴'): w[:] = wt(X.mean(0)[None]) if t.startswith('_鈴') else wt(X)
        elif t.startswith('_'): w[:, 2] = 1
        else: w = wt(X)
        W.append(w)
    F = lambda d: {k: fin(v) for k, v in d.items()}
    return dict(names=nm, par=par, pos=np.array([fin(p) for p in P]), w=np.concatenate(W), tip=F(tip), rest=F({q: v[3] for q, v in L.items()}), bend=bend, h=float(fin(A(0, 0, max(v[0][2] for v in L.values())))[2]) * 1.15, pose=pose)


def _creature_anim(n):
    g = _RIG[n]; nm, par, P0 = g['names'], g['par'], g['pos']; ix = {k: i for i, k in enumerate(nm)}; o = bpy.data.objects.get(n); M = np.array(o.matrix_basis) if o else np.eye(4); Rz, T0 = M[:3, :3], M[:3, 3]; sc = np.cbrt(max(np.linalg.det(Rz), 1e-9)); Rz = Rz / sc; out = {}
    for name, (T, fps, f, loop) in _MV.get(('c', n), {}).items():
        _rest(f, {**{k: 0. for k in nm}, 'move': 0., 'turn': 0., **{'foot_%s_to' % q: Rz @ v * sc + T0 for q, v in g['tip'].items()}})
        ts = _frames(T, fps, loop); QS, MS = [], []
        for t in ts:
            r = dict(f(float(t))); legs = r.pop('legs', None); to_ = {q: (Rz.T @ (np.asarray(r.pop('foot_%s_to' % q), float) - T0)) / sc - g['tip'][q] for q in g['tip'] if 'foot_%s_to' % q in r}; legs = {**(legs or {}), **{q: (float(v[1]), float(v[2]), 0.) for q, v in to_.items()}} if to_ else legs; mv = np.asarray(r.pop('move', (0, 0, 0)), float); tn = float(np.ravel(r.pop('turn', 0.))[-1])
            for k in r:
                if k not in ix: raise ValueError(f'動き「{name}」: 骨「{k}」はない。使えるのは ' + ' '.join(nm[1:]) + ' と、足先を届かせる foot_FL_to(FR BL BR も) と move turn')
            Q = [np.eye(3)] * len(nm); P = [None] * len(nm)
            for i, k in enumerate(nm):
                p = par[i]
                if p < 0: Q[i] = _eu((0, 0, tn)) @ (_eu(r[k]) if k in r else np.eye(3)); P[i] = P0[i] + mv; continue
                P[i] = P[p] + Q[p] @ (P0[i] - P0[p]); Q[i] = Q[p] @ (_eu(r[k]) if k in r else np.eye(3))
            if legs:
                for q, (dy, dz, a) in legs.items():
                    i0, i1, i2 = ix['leg_' + q], ix['knee_' + q], ix['foot_' + q]; an = _eu((-a * .8, 0, 0)); tip = g['tip'][q]; foot = P0[i2] - g['rest'][q]; to = tip + (0, dy, dz) + an @ foot; to = to + (mv * (1, 0, 0)); k_, e_ = _ik2(P[i0], P0[i1] - P0[i0] + P[i0], P0[i2] - P0[i0] + P[i0], to, g['bend'][q]); Q[i0] = _rx(P0[i1] - P0[i0], k_ - P[i0]); P[i1] = k_; Q[i1] = _rx(P0[i2] - P0[i1], e_ - k_); P[i2] = e_; Q[i2] = an
            QS.append(np.array([Rz @ q @ Rz.T for q in Q])); MS.append(Rz @ P[0] * sc + T0)
        out[name] = (ts, np.array(QS), np.array(MS), loop)
    return dict(names=nm, par=par, pos=(P0 @ Rz.T) * sc + T0, anim=out, w={n: g['w']})


def _wattr(o, W):   # 強い順に4本の骨だけ。骨が4本より少ない時は、重み0で4本にそろえる
    n = len(o.data.vertices); W = np.asarray(W, float); W = np.pad(W, ((0, 0), (0, max(0, 4 - W.shape[1])))); i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    if len(W) != n: raise ValueError(f'「{o.name}」の点の数({n})と、骨の重みの数({len(W)})が合わない')
    for k, v in (('_J', i), ('_W', w)):
        a = o.data.attributes.get(k)
        if a: o.data.attributes.remove(a)
        o.data.attributes.new(k, 'QUATERNION', 'POINT').data.foreach_set('value', v.astype(np.float32).ravel())


def _rig_pre():   # 書き出す前: 点に骨の重みを付ける
    R = []; _SCUL.pop('rig', None)
    for m in bpy.data.meshes:   # 前に作った時(途中で止まった時も)の重みが、使い回した形に残っていたら消す
        for k in ('_J', '_W'):
            a = m.attributes.get(k)
            if a: m.attributes.remove(a)
    for k in _MV:
        if k[0] == 'b' and k[1] in _BD: R.append(_body_anim(_BD[k[1]]))
        elif k[0] == 'c' and k[1] in _RIG and k[1] in bpy.data.objects: R.append(_creature_anim(k[1]))
        elif k[0] == 'g' and k[1] in _GR: R.append(_generic_anim(k[1]))
        elif k[0] == 's' and k[1] in bpy.data.objects: R.append(_sim_anim(k[1]))
    for g in R:
        for n, W in g['w'].items():
            if n in bpy.data.objects: _wattr(bpy.data.objects[n], W)
    _SCUL['rig'] = R; mv = {}
    for k, d in _MV.items():
        for n, (T, fps, f, loop) in d.items(): mv[n] = [n, round(max(T, mv.get(n, [0, 0])[1]), 3), bool(loop)]
    for q in SCENE.get('phys', []): mv[q['name']] = [q['name'], round(max(q['secs'] + q['wait'], mv.get(q['name'], [0, 0])[1]), 3), False]
    SCENE['moves'] = list(mv.values()); return bool(_MV)


def _rig_post(path='/out/model.glb'):   # 書き出した GLB に、骨と動きを足す
    R = _SCUL.pop('rig', [])
    if not _MV and not _MO: return
    b = open(path, 'rb').read(); n = int.from_bytes(b[12:16], 'little'); j = json.loads(b[20:20 + n]); B = bytearray(b[28 + n:]); nodes, acc, bv = j['nodes'], j['accessors'], j['bufferViews']; by = {}; [by.setdefault(x.get('name'), []).append(i) for i, x in enumerate(nodes)]; mg = lambda a: {5126: np.float32, 5123: np.uint16, 5121: np.uint8, 5125: np.uint32}[a['componentType']]
    def put(a, typ, ct, mm=False, tgt=None):
        a = np.ascontiguousarray(a); B.extend(b'\0' * (-len(B) % 4)); bv.append({'buffer': 0, 'byteOffset': len(B), 'byteLength': a.nbytes, **({'target': tgt} if tgt else {})}); B.extend(a.tobytes()); acc.append({'bufferView': len(bv) - 1, 'componentType': ct, 'count': len(a), 'type': typ, **({'min': np.atleast_1d(a.min(0)).astype(float).tolist(), 'max': np.atleast_1d(a.max(0)).astype(float).tolist()} if mm else {})}); return len(acc) - 1
    def read(i): a = acc[i]; v = bv[a['bufferView']]; c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); return np.frombuffer(bytes(B[o:o + a['count'] * c * np.dtype(mg(a)).itemsize]), mg(a)).reshape(a['count'], c)
    AN = {}; j.setdefault('skins', []); done = {}
    once = {n for d in _MV.values() for n, m in d.items() if not m[3]}
    def anim(name): return AN.setdefault(name, {'name': name, 'channels': [], 'samplers': [], **({'extras': {'once': 1}} if name in once else {})})
    def chan(A, node, path_, tm, val): A['samplers'].append({'input': tm, 'output': put(val.astype(np.float32), 'VEC4' if path_ == 'rotation' else 'VEC3', 5126), 'interpolation': 'LINEAR'}); A['channels'].append({'sampler': len(A['samplers']) - 1, 'target': {'node': node, 'path': path_}})
    for g in R:
        pos = g['pos'] @ _GB.T; base = len(nodes); pr = g['par']; order = list(range(len(g['names'])))
        for i in order: p = pr[i]; nodes.append({'name': '骨_' + g['names'][i], 'translation': (pos[i] - (pos[p] if p >= 0 else 0)).tolist(), 'rotation': [0, 0, 0, 1]})
        for i in order:
            c = [base + q for q in order if pr[q] == i]
            if c: nodes[base + i]['children'] = c
        j['scenes'][j.get('scene', 0)]['nodes'].append(base + pr.index(-1)); I = np.tile(np.eye(4, dtype=np.float32), (len(pos), 1, 1)); I[:, 3, :3] = -pos; j['skins'].append({'inverseBindMatrices': put(I.reshape(-1, 16), 'MAT4', 5126), 'joints': [base + i for i in order], 'skeleton': base + pr.index(-1)}); sk = len(j['skins']) - 1
        for n_ in g['w']:
            for i in by.get(n_, []):
                x = nodes[i]; nodes[i]['skin'] = sk
                if any(k in x for k in ('translation', 'rotation', 'scale')):   # 骨と一緒に動く物は、置き場所を骨の側へ移す
                    M = np.eye(4); a, b_, c, w = x.pop('rotation', (0, 0, 0, 1)); M[:3, :3] = np.array([[1 - 2 * (b_ * b_ + c * c), 2 * (a * b_ - c * w), 2 * (a * c + b_ * w)], [2 * (a * b_ + c * w), 1 - 2 * (a * a + c * c), 2 * (b_ * c - a * w)], [2 * (a * c - b_ * w), 2 * (b_ * c + a * w), 1 - 2 * (a * a + b_ * b_)]]) * np.array(x.pop('scale', (1, 1, 1))); M[:3, 3] = x.pop('translation', (0, 0, 0)); K = np.transpose(I, (0, 2, 1)) @ M; j['skins'].append({**j['skins'][sk], 'inverseBindMatrices': put(np.transpose(K, (0, 2, 1)).astype(np.float32).reshape(-1, 16), 'MAT4', 5126)}); x['skin'] = len(j['skins']) - 1
        for name, (ts, QS, MS, loop) in g['anim'].items():
            A = anim(name); tm = put(ts.astype(np.float32), 'SCALAR', 5126, True); QG = np.einsum('ij,tnjk,lk->tnil', _GB, QS, _GB)
            for i in order:
                p = pr[i]; L = QG[:, i] if p < 0 else np.einsum('tji,tjk->tik', QG[:, p], QG[:, i])
                if p >= 0 and np.abs(L - np.eye(3)).max() < 1e-5: continue
                q = np.array([_q(m) for m in L]); s = np.sign((q[1:] * q[:-1]).sum(1)); s[s == 0] = 1; q[1:] *= np.cumprod(s)[:, None]; chan(A, base + i, 'rotation', tm, q)
            chan(A, base + pr.index(-1), 'translation', tm, MS @ _GB.T)
            if name in g.get('tr', {}): [chan(A, base + i, 'translation', tm, g['tr'][name][:, i - 1] @ _GB.T) for i in order[1:]]
            if name in g.get('sc', {}): [chan(A, base + i, 'scale', tm, g['sc'][name][:, i - 1]) for i in order[1:]]
    for (k, n_), d in _MV.items():   # ふつうの物
        if k != 'o': continue
        ids = by.get(n_, [])
        for name, (T, fps, f, loop) in d.items():
            mo_ = _MO.get(n_.split('.')[0] if n_ not in _MO else n_, []); _rest(f, {'move': 0., 'turn': 0., 'size': 1., **{q: 0. for q in mo_}}); A = anim(name); ts = _frames(T, fps, loop); K = [f(float(t)) for t in ts]
            if K and 'turn' in K[0] and np.ptp([np.ravel(x.get('turn', 0))[-3:] for x in K], 0).max() > 300: ts = _frames(T, max(fps, 24 * abs(np.ptp([np.ravel(x['turn'])[-3:] for x in K], 0).max()) / 360 / T * .5), loop); K = [f(float(t)) for t in ts]
            tm = put(ts.astype(np.float32), 'SCALAR', 5126, True)
            for i in ids:
                x = nodes[i]; t0 = np.array(x.get('translation', (0, 0, 0)), float); q0 = np.array(x.get('rotation', (0, 0, 0, 1)), float); a, b_, c, w = q0; R0 = np.array([[1 - 2 * (b_ * b_ + c * c), 2 * (a * b_ - c * w), 2 * (a * c + b_ * w)], [2 * (a * b_ + c * w), 1 - 2 * (a * a + c * c), 2 * (b_ * c - a * w)], [2 * (a * c - b_ * w), 2 * (b_ * c + a * w), 1 - 2 * (a * a + b_ * b_)]])
                if any('turn' in q for q in K): q = np.array([_q(R0 @ _GB @ _eu(np.broadcast_to(np.ravel(v.get('turn', 0.)), 3) if np.size(v.get('turn', 0.)) != 1 else (0, 0, float(np.ravel(v['turn'])[0]))) @ _GB.T) for v in K]); s = np.sign((q[1:] * q[:-1]).sum(1)); s[s == 0] = 1; q[1:] *= np.cumprod(s)[:, None]; chan(A, i, 'rotation', tm, q); x.setdefault('rotation', [0, 0, 0, 1])
                if any('move' in q for q in K): chan(A, i, 'translation', tm, np.array([t0 + _GB @ np.asarray(q.get('move', (0, 0, 0)), float) for q in K])); x.setdefault('translation', [0, 0, 0])
                if mo_ and any(z in q for q in K for z in mo_): A['samplers'].append({'input': tm, 'output': put(np.array([[float(np.ravel(q.get(z, 0.))[0]) for z in mo_] for q in K], np.float32).ravel(), 'SCALAR', 5126), 'interpolation': 'LINEAR'}); A['channels'].append({'sampler': len(A['samplers']) - 1, 'target': {'node': i, 'path': 'weights'}})
                if any('size' in q for q in K): s0 = np.array(x.get('scale', (1, 1, 1)), float); chan(A, i, 'scale', tm, np.array([s0 * np.broadcast_to(np.asarray(q.get('size', 1.), float), 3) for q in K])); x.setdefault('scale', [1, 1, 1])
    MN = {x['mesh']: _MO[x['name']] for x in nodes if x.get('name') in _MO and 'mesh' in x}
    for mi, m in enumerate(j['meshes']):
        for p in m['primitives']:
            q = sorted((k for k in p['attributes'] if re.fullmatch('_M\\d+', k)), key=lambda k: int(k[2:])); tg = [p['attributes'].pop(k) for k in q]
            if tg and mi in MN:
                for t_ in tg:
                    if t_ not in done: done[t_] = put((read(t_) @ _GB.T).astype(np.float32), 'VEC3', 5126, True)
                p['targets'] = [{'POSITION': done[t_]} for t_ in tg]; m['weights'] = [0.] * len(tg); m['extras'] = {**m.get('extras', {}), 'targetNames': MN[mi][:len(tg)]}
    for m in j['meshes']:
        for p in m['primitives']:
            a = p['attributes']; J_, W_ = a.pop('_J', None), a.pop('_W', None)
            if J_ is None or W_ is None: continue
            if J_ not in done: q = read(J_); done[J_] = (put(np.rint(_unq(q)).astype(np.uint8), 'VEC4', 5121, tgt=34962), put(_unq(read(W_)).astype(np.float32), 'VEC4', 5126, tgt=34962))
            a['JOINTS_0'], a['WEIGHTS_0'] = done[J_]
    if not j['skins']: del j['skins']
    j['animations'] = list(AN.values()); B.extend(b'\0' * (-len(B) % 4)); j['buffers'] = [{'byteLength': len(B)}]; h = json.dumps(j, ensure_ascii=False, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    with open(path, 'wb') as f: f.write(b'glTF' + (2).to_bytes(4, 'little') + (28 + len(h) + len(B)).to_bytes(4, 'little') + len(h).to_bytes(4, 'little') + b'JSON' + h + len(B).to_bytes(4, 'little') + b'BIN\0' + bytes(B))


def _unq(q): return q


API.update(pivot=pivot, motion=motion, gait=gait, spin=spin)


