# ---- 作り込み: 土台の体に、顔の形・毛束・服・絵を、形から作っていく。作る時はTポーズ、最後に骨で動かす ----
from mathutils.bvhtree import BVHTree as _BVH
from mathutils.kdtree import KDTree as _KD
_BD, _AT, _CV = {}, {}, {}
_POSE, _EXPR = json.loads('''[{"tpose":{},"stand":{"leftUpperArm":[0,0,-74],"leftLowerArm":[0,-12,0],"leftHand":[0,0,4],"leftIndexProximal":[0,0,-12],"leftIndexIntermediate":[0,0,-12],"leftIndexDistal":[0,0,-12],"leftMiddleProximal":[0,0,-12],"leftMiddleIntermediate":[0,0,-12],"leftMiddleDistal":[0,0,-12],"leftRingProximal":[0,0,-12],"leftRingIntermediate":[0,0,-12],"leftRingDistal":[0,0,-12],"leftLittleProximal":[0,0,-12],"leftLittleIntermediate":[0,0,-12],"leftLittleDistal":[0,0,-12]},"apose":{"leftUpperArm":[0,0,-45]},"wave":{"leftUpperArm":[0,0,-74],"leftLowerArm":[0,-12,0],"leftHand":[0,0,4],"leftIndexProximal":[0,0,-12],"leftIndexIntermediate":[0,0,-12],"leftIndexDistal":[0,0,-12],"leftMiddleProximal":[0,0,-12],"leftMiddleIntermediate":[0,0,-12],"leftMiddleDistal":[0,0,-12],"leftRingProximal":[0,0,-12],"leftRingIntermediate":[0,0,-12],"leftRingDistal":[0,0,-12],"leftLittleProximal":[0,0,-12],"leftLittleIntermediate":[0,0,-12],"leftLittleDistal":[0,0,-12],"rightUpperArm":[0,0,-28],"rightLowerArm":[0,0,-82],"rightHand":[0,0,-8],"head":[0,0,-6],"rightIndexProximal":[0,0,4],"rightIndexIntermediate":[0,0,4],"rightIndexDistal":[0,0,4],"rightMiddleProximal":[0,0,4],"rightMiddleIntermediate":[0,0,4],"rightMiddleDistal":[0,0,4],"rightRingProximal":[0,0,4],"rightRingIntermediate":[0,0,4],"rightRingDistal":[0,0,4],"rightLittleProximal":[0,0,4],"rightLittleIntermediate":[0,0,4],"rightLittleDistal":[0,0,4]},"peace":{"leftUpperArm":[0,0,-74],"leftLowerArm":[0,-12,0],"leftHand":[0,0,4],"leftIndexProximal":[0,0,-12],"leftIndexIntermediate":[0,0,-12],"leftIndexDistal":[0,0,-12],"leftMiddleProximal":[0,0,-12],"leftMiddleIntermediate":[0,0,-12],"leftMiddleDistal":[0,0,-12],"leftRingProximal":[0,0,-12],"leftRingIntermediate":[0,0,-12],"leftRingDistal":[0,0,-12],"leftLittleProximal":[0,0,-12],"leftLittleIntermediate":[0,0,-12],"leftLittleDistal":[0,0,-12],"rightUpperArm":[0,30,52],"rightLowerArm":[0,60,-118],"rightHand":[0,0,0],"rightRingProximal":[0,0,80],"rightRingIntermediate":[0,0,90],"rightLittleProximal":[0,0,80],"rightLittleIntermediate":[0,0,90],"rightIndexProximal":[0,8,0],"rightMiddleProximal":[0,-8,0],"rightThumbProximal":[0,40,0],"rightIndexIntermediate":[0,0,0],"rightMiddleIntermediate":[0,0,0],"head":[0,0,8]},"run":{"leftUpperArm":[0,-38,-66],"leftLowerArm":[0,-85,0],"rightUpperArm":[0,-42,62],"rightLowerArm":[0,85,0],"leftIndexProximal":[0,0,-55],"leftIndexIntermediate":[0,0,-55],"leftIndexDistal":[0,0,-55],"leftMiddleProximal":[0,0,-55],"leftMiddleIntermediate":[0,0,-55],"leftMiddleDistal":[0,0,-55],"leftRingProximal":[0,0,-55],"leftRingIntermediate":[0,0,-55],"leftRingDistal":[0,0,-55],"leftLittleProximal":[0,0,-55],"leftLittleIntermediate":[0,0,-55],"leftLittleDistal":[0,0,-55],"leftUpperLeg":[28,0,0],"leftLowerLeg":[62,0,0],"leftFoot":[18,0,0],"rightUpperLeg":[-58,0,0],"rightLowerLeg":[52,0,0],"spine":[10,0,0],"chest":[4,8,0],"head":[-10,0,0]},"walk":{"leftUpperArm":[0,-18,-72],"leftLowerArm":[0,-18,0],"rightUpperArm":[0,-18,72],"rightLowerArm":[0,22,0],"leftIndexProximal":[0,0,-18],"leftIndexIntermediate":[0,0,-18],"leftIndexDistal":[0,0,-18],"leftMiddleProximal":[0,0,-18],"leftMiddleIntermediate":[0,0,-18],"leftMiddleDistal":[0,0,-18],"leftRingProximal":[0,0,-18],"leftRingIntermediate":[0,0,-18],"leftRingDistal":[0,0,-18],"leftLittleProximal":[0,0,-18],"leftLittleIntermediate":[0,0,-18],"leftLittleDistal":[0,0,-18],"leftUpperLeg":[18,0,0],"leftLowerLeg":[16,0,0],"leftFoot":[8,0,0],"rightUpperLeg":[-22,0,0],"rightLowerLeg":[6,0,0]},"sit":{"leftUpperArm":[0,-30,-66],"leftLowerArm":[0,-42,0],"leftHand":[0,0,4],"leftIndexProximal":[0,0,-12],"leftIndexIntermediate":[0,0,-12],"leftIndexDistal":[0,0,-12],"leftMiddleProximal":[0,0,-12],"leftMiddleIntermediate":[0,0,-12],"leftMiddleDistal":[0,0,-12],"leftRingProximal":[0,0,-12],"leftRingIntermediate":[0,0,-12],"leftRingDistal":[0,0,-12],"leftLittleProximal":[0,0,-12],"leftLittleIntermediate":[0,0,-12],"leftLittleDistal":[0,0,-12],"leftUpperLeg":[-88,0,0],"leftLowerLeg":[88,0,0]},"fight":{"leftUpperArm":[0,-62,-38],"leftLowerArm":[0,-96,0],"rightUpperArm":[0,34,60],"rightLowerArm":[0,112,0],"leftIndexProximal":[0,0,-78],"leftIndexIntermediate":[0,0,-78],"leftIndexDistal":[0,0,-78],"leftMiddleProximal":[0,0,-78],"leftMiddleIntermediate":[0,0,-78],"leftMiddleDistal":[0,0,-78],"leftRingProximal":[0,0,-78],"leftRingIntermediate":[0,0,-78],"leftRingDistal":[0,0,-78],"leftLittleProximal":[0,0,-78],"leftLittleIntermediate":[0,0,-78],"leftLittleDistal":[0,0,-78],"leftUpperLeg":[-26,0,14],"leftLowerLeg":[30,0,0],"rightUpperLeg":[16,0,-14],"rightLowerLeg":[22,0,0],"spine":[6,-14,0],"head":[0,12,0]},"cheer":{"leftUpperArm":[0,0,62],"leftLowerArm":[0,0,18],"leftIndexProximal":[0,0,-70],"leftIndexIntermediate":[0,0,-70],"leftIndexDistal":[0,0,-70],"leftMiddleProximal":[0,0,-70],"leftMiddleIntermediate":[0,0,-70],"leftMiddleDistal":[0,0,-70],"leftRingProximal":[0,0,-70],"leftRingIntermediate":[0,0,-70],"leftRingDistal":[0,0,-70],"leftLittleProximal":[0,0,-70],"leftLittleIntermediate":[0,0,-70],"leftLittleDistal":[0,0,-70],"head":[-8,0,0],"chest":[-6,0,0]},"jump":{"leftUpperArm":[0,0,50],"leftLowerArm":[0,0,12],"leftIndexProximal":[0,0,-10],"leftIndexIntermediate":[0,0,-10],"leftIndexDistal":[0,0,-10],"leftMiddleProximal":[0,0,-10],"leftMiddleIntermediate":[0,0,-10],"leftMiddleDistal":[0,0,-10],"leftRingProximal":[0,0,-10],"leftRingIntermediate":[0,0,-10],"leftRingDistal":[0,0,-10],"leftLittleProximal":[0,0,-10],"leftLittleIntermediate":[0,0,-10],"leftLittleDistal":[0,0,-10],"leftUpperLeg":[8,0,6],"leftLowerLeg":[70,0,0],"rightUpperLeg":[-22,0,-4],"rightLowerLeg":[78,0,0],"leftFoot":[30,0,0],"head":[-8,0,0]},"hips":{"leftUpperArm":[0,22,-46],"leftLowerArm":[0,-14,-84],"leftHand":[0,0,30],"leftIndexProximal":[0,0,-30],"leftIndexIntermediate":[0,0,-30],"leftIndexDistal":[0,0,-30],"leftMiddleProximal":[0,0,-30],"leftMiddleIntermediate":[0,0,-30],"leftMiddleDistal":[0,0,-30],"leftRingProximal":[0,0,-30],"leftRingIntermediate":[0,0,-30],"leftRingDistal":[0,0,-30],"leftLittleProximal":[0,0,-30],"leftLittleIntermediate":[0,0,-30],"leftLittleDistal":[0,0,-30],"chest":[-4,0,0]},"think":{"leftUpperArm":[0,0,-74],"leftLowerArm":[0,-12,0],"leftHand":[0,0,4],"leftIndexProximal":[0,0,-12],"leftIndexIntermediate":[0,0,-12],"leftIndexDistal":[0,0,-12],"leftMiddleProximal":[0,0,-12],"leftMiddleIntermediate":[0,0,-12],"leftMiddleDistal":[0,0,-12],"leftRingProximal":[0,0,-12],"leftRingIntermediate":[0,0,-12],"leftRingDistal":[0,0,-12],"leftLittleProximal":[0,0,-12],"leftLittleIntermediate":[0,0,-12],"leftLittleDistal":[0,0,-12],"rightUpperArm":[0,52,58],"rightLowerArm":[0,128,0],"rightHand":[0,0,10],"rightIndexProximal":[0,0,-50],"rightIndexIntermediate":[0,0,-50],"rightIndexDistal":[0,0,-50],"rightMiddleProximal":[0,0,-50],"rightMiddleIntermediate":[0,0,-50],"rightMiddleDistal":[0,0,-50],"rightRingProximal":[0,0,-50],"rightRingIntermediate":[0,0,-50],"rightRingDistal":[0,0,-50],"rightLittleProximal":[0,0,-50],"rightLittleIntermediate":[0,0,-50],"rightLittleDistal":[0,0,-50],"head":[6,0,-8]},"shy":{"leftUpperArm":[0,-42,-62],"leftLowerArm":[0,-72,0],"leftHand":[0,-20,0],"leftIndexProximal":[0,0,-20],"leftIndexIntermediate":[0,0,-20],"leftIndexDistal":[0,0,-20],"leftMiddleProximal":[0,0,-20],"leftMiddleIntermediate":[0,0,-20],"leftMiddleDistal":[0,0,-20],"leftRingProximal":[0,0,-20],"leftRingIntermediate":[0,0,-20],"leftRingDistal":[0,0,-20],"leftLittleProximal":[0,0,-20],"leftLittleIntermediate":[0,0,-20],"leftLittleDistal":[0,0,-20],"leftUpperLeg":[0,-6,-3],"head":[8,0,8]},"fly":{"leftUpperArm":[0,28,-20],"leftUpperLeg":[14,0,4],"leftLowerLeg":[24,0,0],"leftFoot":[34,0,0],"spine":[-4,0,0]}},{"normal":{},"smile":{"fun":0.8},"happy":{"joy":1},"sad":{"sorrow":1},"angry":{"angry":1},"surprised":{"surprised":1},"sleep":{"blink":1},"wink":{"blink_l":1,"fun":0.9},"talk":{"a":0.7},"shout":{"a":1,"angry":0.5},"laugh":{"joy":1,"a":0.6}}]''')
_SCUL = {}


def _nz(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)
def _hx(c):   # '#rrggbb' か '#rrggbbaa' -> 4つの数
    if isinstance(c, str) and len(c.lstrip('#')) == 8: h = c.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4, 6)], np.float32)
    return np.append(_hex(c), 1).astype(np.float32)
def _mul(c, k, s=0.):   # 明るさ k 倍、s だけ濃く
    c = _hex(c); g = c.mean(); return '#' + ''.join('%02x' % int(round(float(x) * 255)) for x in np.clip((g + (c - g) * (1 + s)) * k, 0, 1))
def _hex2(c): return '#' + ''.join('%02x' % int(round(float(x) * 255)) for x in np.clip(_hex(c), 0, 1))
def _spl(P, n, close=False):   # 点をなめらかにつないで n 個に
    P = np.array(P, float); m = len(P)
    if m == 1: return np.repeat(P, n, 0)
    if m == 2 and not close: return P[0] + (P[1] - P[0]) * np.linspace(0, 1, n)[:, None]
    ix = (lambda i: i % m) if close else (lambda i: np.clip(i, 0, m - 1)); D = np.linalg.norm(P[ix(np.arange(1, m + (1 if close else 0)))] - P[np.arange(m if close else m - 1)], axis=1); s = np.concatenate([[0], np.cumsum(D)])
    q = np.linspace(0, s[-1], n, endpoint=not close); i = np.clip(np.searchsorted(s, q, 'right') - 1, 0, len(D) - 1); t = ((q - s[i]) / np.maximum(D[i], 1e-12))[:, None]; a, b, c, d = (P[ix(i + k)] for k in (-1, 0, 1, 2))
    return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
def _ip(v, s):   # 数か、(根元,…,先) の並びを s(0〜1) で読む
    v = np.atleast_1d(np.array(v, float)); return np.interp(s, np.linspace(0, 1, len(v)), v)
def _sm(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def _vn(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return _nz(N)
def _nbr(F, n):   # となりの点の表 (平均を取るため)
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E = np.unique(np.sort(E, 1), axis=0); return np.concatenate([E, E[:, ::-1]])
def _lap(V, E, k=.5, w=None):
    S = np.zeros_like(V); np.add.at(S, E[:, 0], V[E[:, 1]]); c = np.bincount(E[:, 0], minlength=len(V))[:, None]; d = np.where(c > 0, S / np.maximum(c, 1) - V, 0) * k; return V + (d if w is None else d * w[:, None])


class _Body:
    def tree(b, key='all'):
        k = ('t', key)
        if k not in b.c:
            W = b.W; J = {n: i for i, n in enumerate(b.jn)}; arm = sum(W[:, i] for n, i in J.items() if any(q in n for q in ('Arm', 'Hand', 'Index', 'Middle', 'Ring', 'Little', 'Thumb'))); leg = sum(W[:, i] for n, i in J.items() if any(q in n for q in ('Leg', 'Foot', 'Toes'))); hd = W[:, J['head']] + W[:, J['leftEye']] + W[:, J['rightEye']]
            f = {'all': 0 * arm + 1, 'noarm': 1 - arm, 'head': hd, 'arm_L': arm * (b.V[:, 0] > 0), 'arm_R': arm * (b.V[:, 0] < 0), 'leg_L': leg * (b.V[:, 0] > 0), 'leg_R': leg * (b.V[:, 0] < 0), 'neck': 1 - arm}[key]
            F = b.F[(b.G < 2) & (f[b.F].mean(1) > .5)]; b.c[k] = _BVH.FromPolygons([Vector(p) for p in b.V.tolist()], F.tolist())
        return b.c[k]
    def near(b, P, key='all'):   # いちばん近い体の表面: 場所, 外向き, 外側への距離
        t = b.tree(key); L, N = np.zeros((len(P), 3)), np.zeros((len(P), 3))
        for i, p in enumerate(np.asarray(P, float).tolist()): l, n, _, _ = t.find_nearest(Vector(p)); L[i] = l; N[i] = n
        d = P - L; return L, N, np.linalg.norm(d, axis=1) * np.where((d * N).sum(1) < 0, -1, 1)
    def kd(b, face=False):
        k = ('k', face)
        if k not in b.c:
            I = np.unique(b.F[(b.G == 1) if face else (b.G < 2)]); t = _KD(len(I))
            for i in I.tolist(): t.insert(Vector(b.V[i].tolist()), i)
            t.balance(); b.c[k] = t
        return b.c[k]
    def mix(b, P, face=False, n=4):   # 近い体の点の番号と、混ぜる割合
        t = b.kd(face); I = np.zeros((len(P), n), int); D = np.zeros((len(P), n))
        for i, p in enumerate(np.asarray(P, float).tolist()):
            for k, (c, j, d) in enumerate(t.find_n(Vector(p), n)): I[i, k] = j; D[i, k] = d
        w = 1 / (D + 1e-4) ** 2; return I, w / w.sum(1, keepdims=True)
    def hit(b, o, d, key):   # 外から内へ。最初に当たる所
        r = b.tree(key).ray_cast(Vector(o), Vector(d)); return r[0], r[1]
    def new(b): b.c.clear()


def _bd(b): return b if isinstance(b, _Body) else _BD[b] if b in _BD else list(_BD.values())[-1]


def body(name='体', sex='female', height=None, head=1., legs=1., arms=1., shoulders=1., bust=1., waist=1., hips=1., thick=1., hands=1., feet=1., neck=1., skin=None, inner='#f4f2f0', at=(0, 0, 0), rot=0, style='anime', age=25, weight=.45, muscle=None, race='asian', face=None, seed=0, beard=0., beauty=.9, makeup=None):
    """土台の体と顔。髪も服もない。数は倍率。inner は肌着の色"""
    if style not in ('anime', 'real'): raise ValueError("style は 'anime' か 'real'。3DCG風は、animeの体に look('cg') を使う")
    if style == 'real':
        b = _Body(); b.name, b.sex, b.c = name, sex, {}; _real_body(b, name, sex, height, dict(age=age, weight=weight, muscle=muscle if muscle is not None else .55 if sex == 'male' else .3, race=race, face=dict(face or {}), seed=seed, skin=skin, beard=beard, beauty=beauty, **({} if makeup is None else {'makeup': makeup}), fit=dict(head=head, legs=legs, arms=arms, shoulders=shoulders, thick=thick, waist=waist, hips=hips, hands=hands, feet=feet, neck=neck))); b.skin, b.inner = skin or _hex2(b.base_), inner; b.at, b.rot = tuple(at), rot; b.pose, b.ex, b.ops, b.items = {}, {}, [], {}; b.wear = []; b.hairs = []; b.shade = {}; _BD[name] = b; return b
    skin = skin or ('#ffe6d6' if sex != 'male' else '#fbdcc8'); head, legs, shoulders = head * (1.05 if sex != 'male' else 1.02), legs * 1.02, shoulders * (1. if sex != 'male' else 1.03)
    z = np.load(_need('/assets/body_%s.npz' % ('m' if sex == 'male' else 'f'), 'body_m' if sex == 'male' else 'body_f')); b = _Body(); b.name, b.sex, b.c = name, sex, {}
    b.F, b.G = z['F'].astype(int), z['G'].astype(int); b.UV = z['UV'].astype(float); b.UV[..., 1] = 1 - b.UV[..., 1]; b.jn = [str(x) for x in z['jn']]; b.jp = z['jp'].astype(int); V, J = z['P'].astype(float), z['jt'].astype(float)
    b.W = np.zeros((len(V), len(b.jn))); np.add.at(b.W, (np.arange(len(V))[:, None], z['ji'].astype(int)), z['jw'] / 255.); b.W /= b.W.sum(1, keepdims=True); b.M = {k[2:]: z[k].astype(float) for k in z.files if k[:2] == 'm_'}; b.jx = {n: i for i, n in enumerate(b.jn)}
    # 体の比率: 骨ごとに伸び縮みさせる
    fin = ('Index', 'Middle', 'Ring', 'Little', 'Thumb', 'Hand'); S = np.ones((len(b.jn), 3)); L = np.ones(len(b.jn))
    for n, i in b.jx.items():
        if n in ('head', 'leftEye', 'rightEye'): S[i] = head; L[i] = head
        elif any(q in n for q in fin): S[i] = hands; L[i] = hands
        elif 'Arm' in n: S[i] = (arms, thick, thick); L[i] = arms
        elif 'Leg' in n: S[i] = (thick, thick, legs); L[i] = legs
        elif 'Foot' in n or 'Toes' in n: S[i] = feet; L[i] = feet
        elif n == 'neck': S[i] = (thick, thick, neck); L[i] = neck
        else: S[i] = (thick, thick, 1)
    N = J.copy(); order = sorted(range(len(b.jn)), key=lambda i: (lambda f: f(f, i))(lambda f, k: 0 if b.jp[k] < 0 else 1 + f(f, b.jp[k])))
    for i in order:
        p = b.jp[i]
        if p >= 0: o = J[i] - J[p]; N[i] = N[p] + (o * (shoulders, 1, 1) if 'Shoulder' in b.jn[i] or 'UpperArm' in b.jn[i] else o * (hips, 1, 1) if 'UpperLeg' in b.jn[i] else o * L[p])
    V2 = np.zeros_like(V)
    for i in range(len(b.jn)):
        w = b.W[:, i]; k = w > 0; V2[k] += w[k, None] * ((V[k] - J[i]) * S[i] + N[i])
    for e in b.M: b.M[e] = b.M[e] * head
    zc, zh, zs, zu = (N[b.jx[k], 2] for k in ('chest', 'hips', 'spine', 'upperChest')); X = V2; tor = 1 - sum(b.W[:, i] for n, i in b.jx.items() if 'Arm' in n or any(q in n for q in fin) or 'head' == n or 'Eye' in n)
    g = lambda c, r: np.exp(-((X[:, 2] - c) / r) ** 2) * tor
    X[:, 0] *= 1 + (waist - 1) * g((zc + zs) / 2, .07) + (hips - 1) * g(zh - .03, .11); y0 = N[b.jx['spine'], 1]; X[:, 1] = y0 + (X[:, 1] - y0) * (1 + (waist - 1) * .8 * g((zc + zs) / 2, .07) + (hips - 1) * .8 * g(zh - .03, .11))
    fr = X[:, 1] < y0 - .02; mx = X[:, 1].min(initial=0, where=fr & (tor > .9)); bz = X[np.argmin(np.where((tor > .9) & (np.abs(X[:, 2] - (zc + zu) / 2) < .09), X[:, 1], 9)), 2]; k = np.exp(-((X[:, 2] - bz) / .055) ** 2) * tor * np.clip((y0 - .03 - X[:, 1]) / .05, 0, 1); X[:, 1] += (X[:, 1] - y0 + .05) * (bust - 1) * k
    sk = np.unique(b.F[b.G < 2]); lo = X[sk, 2].min(); X[:, 2] -= lo; N[:, 2] -= lo; k = (height / X[sk, 2].max()) if height else 1.
    b.V, b.J = X * k, N * k; b.M = {e: m * k for e, m in b.M.items()}; b.k = k * head; b.skin, b.inner = skin, inner; b.at, b.rot = tuple(at), rot; b.pose, b.ex, b.ops, b.items = {}, {}, [], {}; b.wear = []; b.hairs = []
    b.shade = {}; _BD[name] = b; _rims(b); b.bz = (bz - lo) * k; detail(b, 'face'); b.V0 = b.V.copy(); b.V1 = None; globals()['face'](b, **dict(face or {})); b.V1 = b.V.copy(); return b


def _rims(b):   # 目と口のふち
    if getattr(b, 'real', False): return
    E = {}
    for f in b.F[b.G < 2].tolist():
        for i in range(3): e = (f[i], f[(i + 1) % 3]); E[tuple(sorted(e))] = E.get(tuple(sorted(e)), 0) + 1
    nb = {}
    for (p, q), n in E.items():
        if n == 1: nb.setdefault(p, []).append(q); nb.setdefault(q, []).append(p)
    seen, L = set(), []; hz = b.J[b.jx['head'], 2]
    for a in nb:
        if a in seen or b.V[a, 2] < hz - (.02 if not getattr(b, 'lined', None) else .07 * b.k): continue
        l = [a]; seen.add(a)
        while True:
            q = [x for x in nb[l[-1]] if x not in seen]
            if not q: break
            l.append(q[0]); seen.add(q[0])
        L.append(np.array(l))
    L.sort(key=lambda l: abs(b.V[l, 0].mean())); b.mouth = L[0]; b.rim = {'L': max(L[1:3], key=lambda l: b.V[l, 0].mean()), 'R': min(L[1:3], key=lambda l: b.V[l, 0].mean())}


class _Marks(dict):
    def __str__(s): return ' '.join('%s(%g,%g,%g)' % (k, *v) for k, v in s.items() if not k.endswith('_R'))


def marks(b=None):
    """体の目印の場所 {名前: (x,y,z)}。_L が左(+x)"""
    b = _bd(b); V, J, X = b.V, b.J, b.jx; m = {}; f = np.unique(b.F[b.G == 1]); r = b.rim['L']; e = V[r]
    m['eye_L'] = e.mean(0); m['eye_in_L'] = e[e[:, 0].argmin()]; m['eye_out_L'] = e[e[:, 0].argmax()]; m['eye_top_L'] = e[e[:, 2].argmax()]; m['eye_low_L'] = e[e[:, 2].argmin()]
    mo = V[b.mouth]; m['mouth'] = np.array([0, mo[:, 1].min(), mo[:, 2].mean()]); m['mouth_L'] = mo[mo[:, 0].argmax()]; mid = f[np.abs(V[f, 0]) < .006 * b.k]
    q = mid[(V[mid, 2] > m['mouth'][2] + .008 * b.k) & (V[mid, 2] < m['eye_L'][2])]; q = q if len(q) else mid[[np.abs(V[mid, 2] - (m['mouth'][2] + m['eye_L'][2]) / 2).argmin()]]; m['nose'] = V[q[V[q, 1].argmin()]]; q = mid[V[mid, 2] < m['mouth'][2] - .006 * b.k]; q = q if len(q) else mid[[V[mid, 2].argmin()]]; m['chin'] = V[q[(V[q, 1] + V[q, 2]).argmin()]]
    def ray(x, z, k='noarm'): h, _ = b.hit((x, -1, z), (0, 1, 0), k); return np.array(h) if h else np.array([x, 0, z])
    s = b.k; m['cheek_L'] = ray(m['eye_L'][0] * 1.1, m['nose'][2] - .004 * s); hc = _hc(b)[0]; m['jaw_L'] = ray(.05 * s, (m['chin'][2] + m['mouth'][2]) / 2 + .012 * s); m['forehead'] = ray(0, m['eye_L'][2] + .05 * s)
    h = V[np.unique(b.F[b.G < 2])]; hh = h[h[:, 2] > J[X['head'], 2] + .03 * s]; m['head_top'] = np.array([0, hc[1], hh[:, 2].max()]); m['head_back'] = np.array([0, hh[:, 1].max(), hc[2]]); m['ear_L'] = hh[hh[:, 0].argmax()]; m['head_center'] = hc
    m['neck'] = ray(0, J[X['neck'], 2] + .02); m['chest'] = ray(0, b.bz); m['bust_L'] = ray(.055, b.bz); m['waist'] = ray(0, getattr(b, 'wz', None) or (J[X['chest'], 2] + J[X['spine'], 2]) / 2); m['back'] = np.array([0, b.hit((0, 1, J[X['upperChest'], 2]), (0, -1, 0), 'noarm')[0][1], J[X['upperChest'], 2]]); m['hip_L'] = np.array([V[(np.abs(V[:, 2] - J[X['hips'], 2] + .04) < .03)][:, 0].max(), 0, J[X['hips'], 2] - .04]); m['crotch'] = np.array([0, 0, J[X['leftUpperLeg'], 2] - .06])
    for a, n in dict(shoulder_L='leftUpperArm', elbow_L='leftLowerArm', wrist_L='leftHand', palm_L='leftMiddleProximal', knee_L='leftLowerLeg', ankle_L='leftFoot', toe_L='leftToes').items():
        if n in X: m[a] = J[X[n]]
    for k in list(m):
        if k.endswith('_L'): m[k[:-2] + '_R'] = m[k] * (-1, 1, 1)
    return _Marks((k, tuple(round(float(x), 3) for x in v)) for k, v in m.items())


def _hc(b):   # 頭の中心と大きさ
    if 'hc' not in b.c: V = b.V[np.unique(b.F[b.G < 2])]; e = b.V[b.rim['L']][:, 2].mean(); H = V[V[:, 2] > e + .02 * b.k]; b.c['hc'] = (np.array([0, (H[:, 1].min() + H[:, 1].max()) / 2, e + .03 * b.k]), .1 * b.k)
    return b.c['hc']


def _split(V, F, m, *A):   # m の三角だけを割る。となりとの間にすき間は作らない。Loop のなめらかさつき
    n = len(V); E = np.sort(np.stack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], 1).reshape(-1, 2), 1); e, ei = np.unique(E, axis=0, return_inverse=True); ei = ei.ravel().reshape(-1, 3); cut = np.zeros(len(e), bool); cut[ei[m].ravel()] = True; idx = np.full(len(e), -1); idx[cut] = n + np.arange(cut.sum()); ec = e[cut]
    cnt = np.bincount(ei.ravel(), minlength=len(e)); op = np.zeros((len(e), 3)); opp = F[:, [2, 0, 1]].ravel(); np.add.at(op, ei.ravel(), V[opp]); inn = cnt == 2; mid = (V[e[:, 0]] + V[e[:, 1]]) / 2; mp = np.where(inn[:, None], mid * .75 + op * .125, mid)
    full = np.ones(n, bool); full[e[~cut].ravel()] = False; use = np.zeros(n, bool); use[ec.ravel()] = True; bd = np.zeros(n, bool); bd[e[~inn].ravel()] = True; nb = np.concatenate([e, e[:, ::-1]]); S = np.zeros_like(V); np.add.at(S, nb[:, 0], V[nb[:, 1]]); k = np.bincount(nb[:, 0], minlength=n); mv = full & use & ~bd; V1 = V.copy(); q = S / np.maximum(k, 1)[:, None]; V1[mv] = V[mv] * .625 + q[mv] * .375
    out, src, bary = [], [], []; eye = np.eye(3); h = {0: (eye[0] + eye[1]) / 2, 1: (eye[1] + eye[2]) / 2, 2: (eye[2] + eye[0]) / 2}; code = cut[ei]; t = np.arange(len(F)); pat = {0: [(0, 1, 2)]}
    for c in range(8):   # 0〜2 は角、3〜5 は辺の中点(01,12,20)
        a, b_, d = c & 1, c >> 1 & 1, c >> 2 & 1
        p = {0: [(0, 1, 2)], 7: [(0, 3, 5), (3, 1, 4), (5, 4, 2), (3, 4, 5)], 1: [(0, 3, 2), (3, 1, 2)], 2: [(0, 1, 4), (0, 4, 2)], 4: [(0, 1, 5), (5, 1, 2)], 3: [(3, 1, 4), (0, 3, 4), (0, 4, 2)], 6: [(4, 2, 5), (0, 1, 4), (0, 4, 5)], 5: [(0, 3, 5), (3, 1, 2), (3, 2, 5)]}[c]
        I = t[(code[:, 0] == a) & (code[:, 1] == b_) & (code[:, 2] == d)]
        if not len(I): continue
        al = np.concatenate([F[I], idx[ei[I]]], 1); B = np.concatenate([eye, [h[0], h[1], h[2]]])
        for q in p: out.append(al[:, q]); src.append(I); bary.append(np.repeat(B[list(q)][None], len(I), 0))
    F2 = np.concatenate(out); src = np.concatenate(src); bary = np.concatenate(bary); return np.concatenate([V1, mp[cut]]), F2, src, bary, [np.concatenate([a, (a[ec[:, 0]] + a[ec[:, 1]]) / 2]) for a in A]


def detail(o, where='all', times=1):
    """面を細かくなめらかに割って、細かく彫れるようにする。o は体か物。where: all face hand head foot、または (場所, 半径)"""
    if isinstance(o, _Body) or (isinstance(o, str) and o in _BD):
        b = _bd(o); g = {'face': None, 'head': ('head',), 'hand': ('Hand', 'Index', 'Middle', 'Ring', 'Little', 'Thumb'), 'foot': ('Foot', 'Toes')}
        for _ in range(times):
            c = b.V[b.F].mean(1)
            if isinstance(where, str):
                if where not in g and where != 'all': raise ValueError('detail の where は all face head hand foot か (場所, 半径)')
                m = b.G < 2 if where == 'all' else b.G == 1 if where == 'face' else (b.G < 2) & (sum(b.W[:, i] for n, i in b.jx.items() if any(q in n for q in g[where]))[b.F].mean(1) > .5)
            else: p = _pt(b, where[0]); m = (b.G < 2) & (np.minimum(np.linalg.norm(c - p, axis=1), np.linalg.norm(c - p * (-1, 1, 1), axis=1)) < where[1])
            ks = list(b.M); V, F, src, B, A = _split(b.V, b.F, m, b.W, *[b.M[k] for k in ks]); b.UV = np.einsum('tab,tbc->tac', B, b.UV[src]); b.G = b.G[src]; b.V, b.F, b.W = V, F, A[0]; b.M = dict(zip(ks, A[1:])); b.new(); _rims(b)
        return b
    o = get(o); me = o.data; F, lt = _tris(me, True); V = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3).astype(float); uv = None
    if len(me.uv_layers): L = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', L); uv = L.reshape(-1, 2)[lt]
    at = _AT.get(o.name); w = at and at.get('w'); mi = np.array([t.material_index for t in me.loop_triangles])
    for _ in range(times):
        m = np.ones(len(F), bool)
        if not isinstance(where, str): p = _pt(_bd(None), where[0]) if isinstance(where[0], str) else np.array(where[0], float); m = np.linalg.norm(V[F].mean(1) + np.array(o.location) - p, axis=1) < where[1]
        ex = [w] if isinstance(w, np.ndarray) and len(w) == len(V) else []; V, F, src, B, A = _split(V, F, m, *ex); w = A[0] if A else w; mi = mi[src]; uv = np.einsum('tab,tbc->tac', B, uv[src]) if uv is not None else None
    n = bpy.data.meshes.new(me.name); n.from_pydata(V.tolist(), [], F.tolist()); n.polygons.foreach_set('material_index', mi.astype(np.int32)); [n.materials.append(x) for x in me.materials]; n['uv'] = me.get('uv', 'box'); n['smooth'] = me.get('smooth', 38.)
    if uv is not None: n.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel())
    n.update(); o.data = n
    if at: at.update(w=w if not isinstance(w, np.ndarray) or len(w) == len(V) else None, n=len(V)); [at.pop(k, None) for k in ('mp', 'T', 'n0', 'pin', 'soft', 'nrm')]
    if o.name in _CV: _CV[o.name][1] = None
    return o


def _pt(b, p):
    if isinstance(p, str):
        m = marks(b)
        if p not in m: raise ValueError(f'目印「{p}」はない。使えるのは ' + ' '.join(m))
        return np.array(m[p])
    return np.array(p, float)


def sculpt(o, strokes, sym=True):
    """粘土のように形を変える。strokes=[('grab',場所,半径,(dx,dy,dz)),('puff',場所,半径,ふくらみm),('scale',場所,半径,(sx,sy,sz)),('turn',場所,半径,(rx,ry,rz)),('smooth'|'flat'|'pinch',場所,半径,強さ0〜1)]。場所は座標か目印の名前。sym で左右同じに"""
    B = isinstance(o, _Body) or (isinstance(o, str) and o in _BD)
    if B: b = _bd(o); V, F = b.V, b.F
    else:
        o = get(o); me = o.data; b = _AT.get(o.name, {}).get('b') or (list(_BD.values())[-1] if _BD else None); bpy.context.view_layer.update(); Mx = np.array(o.matrix_basis); V = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3).astype(float) @ Mx[:3, :3].T + Mx[:3, 3]; F = _tris(me)
    E = None; hits = []
    for st in strokes:
        if st[0] in ('carve', 'ridge'):   # ('carve',[点,…],半径,深さ) 線にそって彫る。ridge は盛り上げる
            op, pts, r, a = st[:4]; Q = np.array([_pt(b, q) if isinstance(q, str) else np.array(q, float) for q in pts]); Q = _spl(Q, max(12, len(Q) * 8)) if len(Q) > 1 else Q; D0 = np.zeros_like(V); N = _vn(V, F); n0 = 0; tk = _KD(len(V)); [tk.insert(v, i) for i, v in enumerate(V.tolist())]; tk.balance(); Q = np.array([tk.find(q)[0] for q in Q.tolist()]); 
            for _ in range(4): Q[1:-1] = Q[1:-1] * .4 + (Q[:-2] + Q[2:]) * .3   # 線は表面に合わせる
            Q = _spl(Q, min(200, max(12, int(np.linalg.norm(np.diff(Q, axis=0), axis=1).sum() / r * 4)))) if len(Q) > 1 else Q
            for sg in ((1, -1) if sym and np.abs(Q[:, 0]).max() > 1e-4 else (1,)):
                q = Q * (sg, 1, 1); best = np.full(len(V), 9.); lo, hi = q.min(0) - r * 1.5, q.max(0) + r * 1.5; I = np.flatnonzero(((V > lo) & (V < hi)).all(1)); d = np.min(np.linalg.norm(V[I][:, None] - q[None], axis=2), axis=1) if len(I) else np.zeros(0); u = d / r; w = np.where(u < 1, (1 - u * u) ** 2, 0); n0 += int((w > 0).sum()); D0[I] += N[I] * w[:, None] * (a if op == 'ridge' else -a)
            if n0 < 4: WARN.append(f'sculpt: {op} の線の近くに点が足りない。先に detail(物, (場所, 半径)) で細かくする')
            V = V + D0; continue
        op, p, r, a = st[:4]; p = _pt(b, p) if isinstance(p, str) else np.array(p, float); D0 = np.zeros_like(V); N = _vn(V, F) if op in ('puff', 'flat') else None; n0 = 0
        for sg in ((1, -1) if sym and abs(p[0]) > 1e-4 else (1,)):
            c = p * (sg, 1, 1); d = V - c; u = np.linalg.norm(d, axis=1) / r; w = np.where(u < 1, (1 - u * u) ** 2, 0); n0 += int((w > 0).sum()); wv = w[:, None]
            if op == 'grab': D0 += wv * np.array(a, float) * ((sg if abs(p[0]) > 1e-4 or not sym else 0), 1, 1)
            elif op == 'puff': D0 += wv * N * a
            elif op == 'scale': D0 += wv * d * (np.array(a if np.ndim(a) else (a, a, a), float) - 1)
            elif op == 'turn': R = np.array(Euler([math.radians(x) for x in (a[0], a[1] * sg, a[2] * sg)]).to_matrix()); D0 += wv * (d @ R.T - d)
            elif op == 'pinch': n = _nz((N if N is not None else _vn(V, F)).T @ w); D0 -= wv * (d - (d @ n)[:, None] * n) * a
            elif op == 'flat': n = _nz(N.T @ w); q = (V.T @ w) / max(w.sum(), 1e-9); D0 -= wv * ((V - q) @ n)[:, None] * n * a
            elif op == 'smooth':
                E = _nbr(F, len(V)) if E is None else E; Q = V
                for _ in range(4): Q = _lap(Q, E, .5, w * min(a, 1))
                D0 += Q - V
            else: raise ValueError('sculpt の動きは grab puff scale turn smooth flat pinch carve ridge')
        if not n0: WARN.append(f'sculpt: {op} {tuple(round(float(x), 3) for x in p)} の近くに点がない')
        V = V + D0
    if B: b.V = V; b.new(); return b
    inv = np.linalg.inv(Mx); me.vertices.foreach_set('co', (V @ inv[:3, :3].T + inv[:3, 3]).astype(np.float32).ravel()); me.update(); return o


def face(b=None, eye=1., eye_w=1., eye_h=1., eye_gap=0., eye_y=0., eye_tilt=0., jaw=1., chin=0., chin_w=1., cheek=0., nose=0., nose_y=0., mouth_w=1., mouth_y=0., head_w=1., blush='#ff9a8a60', lip='#d9726c', line='#8a4038', nose_color='#d99a88'):
    """顔の形。eye* は倍率、eye_gap/eye_y/chin/cheek/nose/mouth_y は動かすmm、eye_tilt は度(+でつり目)。blush lip line nose_color は色(None で描かない)"""
    b = _bd(b)
    if getattr(b, 'real', False):   # 現実風は、顔の項目で変える
        f = dict(b.p['face']); add = lambda k, v: f.__setitem__(k, f.get(k, 0) + v) if v else None; add('eye-scale', (eye - 1) * 3); add('eye-height2', (eye_h - 1) * 3); add('eye-trans', eye_y / 5); add('chin-width', (chin_w - 1) * 3); add('chin-height', chin / 5); add('cheek-volume', cheek / 4); add('nose-scale-depth', nose / 4); add('nose-trans', nose_y / 5); add('mouth-scale-horiz', (mouth_w - 1) * 3); add('mouth-trans', mouth_y / 5); add('head-scale-horiz', (head_w - 1) * 5); add('chin-bones', (jaw - 1) * 4); keep = {k: getattr(b, k) for k in ('hairc',)}; ht = float(b.V[:, 2].max()); b.p['face'] = f; b.c = {}; _real_body(b, b.name, b.sex, ht, b.p); b.__dict__.update(keep); return b
    if getattr(b, 'V1', None) is not None and b.V1.shape == b.V.shape and np.array_equal(b.V, b.V1): b.V = b.V0.copy(); b.new()   # 初めの顔は、1回だけかける
    fem = b.sex != 'male'; eye, eye_h, eye_y, eye_tilt, jaw, chin_w, chin, cheek = eye * (1.17 if fem else 1.07), eye_h * (1.02 if fem else .98), eye_y - (1.0 if fem else 0), eye_tilt + (1.5 if fem else 2.5), jaw * (.985 if fem else .97), chin_w * (.96 if fem else .95), chin - (1.2 if fem else -.5), cheek + (.5 if fem else -.5)
    s = b.k; m = {k: np.array(v) for k, v in marks(b).items()}; mm = .001 * s; S = []
    if eye != 1 or eye_w != 1 or eye_h != 1: S.append(('scale', m['eye_L'], .062 * s, (1 + (eye * eye_w - 1) * 1.25, 1, 1 + (eye * eye_h - 1) * 1.25)))
    if eye_tilt: S.append(('turn', m['eye_L'], .06 * s, (0, -eye_tilt * 1.2, 0)))
    if eye_gap or eye_y: S.append(('grab', m['eye_L'], .07 * s, (eye_gap / 2 * mm * 1.2, 0, eye_y * mm * 1.2)))
    if mouth_w != 1: S.append(('scale', m['mouth'], .035 * s, (1 + (mouth_w - 1) * 1.3, 1, 1)))
    if mouth_y: S.append(('grab', m['mouth'], .035 * s, (0, 0, mouth_y * mm)))
    if nose or nose_y: S.append(('grab', m['nose'], .016 * s, (0, -nose * mm, nose_y * mm)))
    if cheek: S.append(('puff', m['cheek_L'] - (0, 0, .012 * s), .04 * s, cheek * mm))
    if S: sculpt(b, S)
    V = b.V; hc = _hc(b)[0]; hw = b.W[:, b.jx['head']] + b.W[:, b.jx['leftEye']] + b.W[:, b.jx['rightEye']]; ez, cz = m['eye_L'][2], m['chin'][2]; fr = _sm(-(V[:, 1] - hc[1]), -.045 * s, .02 * s)
    low = hw * _sm(ez - .008 * s - V[:, 2], 0, .03 * s) * fr; V[:, 0] *= 1 + (jaw - 1) * low; tip = hw * _sm(ez - V[:, 2], .3 * (ez - cz), 1.0 * (ez - cz)) * fr; V[:, 0] *= 1 + (chin_w - 1) * tip; V[:, 2] -= chin * mm * tip ** 2; V[:, 0] *= 1 + (head_w - 1) * hw
    b.new(); b.shade = dict(blush=blush, lip=lip, line=line, nose=nose_color); return b


# ---- 絵を描く ----
def _ink(I, X, Y, ops, sym=False, px=None):
    """I(…,4) の上に、座標 X,Y で ops を順に描く"""
    sh = X.shape; X, Y, I = X.ravel(), Y.ravel(), I.reshape(-1, 4)
    for op in ops:
        k = op[0]
        for sg in ((1, -1) if sym and k != 'fill' else (1,)):
            x = X * sg; soft = 0.
            if k == 'fill': a, c = np.ones(len(x)), _hx(op[1])
            elif k == 'fade':   # ('fade',(x0,y0),(x1,y1),色0,色1)
                (x0, y0), (x1, y1) = op[1:3]; dx, dy = x1 - x0, y1 - y0; t = np.clip(((x - x0) * dx + (Y - y0) * dy) / (dx * dx + dy * dy), 0, 1)[:, None]; c0, c1 = _hx(op[3]), _hx(op[4]); c = c0 + (c1 - c0) * t; a = np.ones(len(x))
            elif k == 'oval':   # ('oval',(x,y),(rx,ry),色,ぼかし0〜1,角度)
                (cx, cy), (rx, ry) = op[1], op[2]; soft = op[4] if len(op) > 4 else 0; an = math.radians(op[5]) if len(op) > 5 else 0; u, v = x - cx, Y - cy; u, v = u * math.cos(an) + v * math.sin(an), v * math.cos(an) - u * math.sin(an); d = np.sqrt((u / rx) ** 2 + (v / ry) ** 2); e = max(soft, 1.2 * px / min(rx, ry)); a = np.clip((1 + e * .5 - d) / e, 0, 1); a = a * a * (3 - 2 * a) if soft else a; c = _hx(op[3])
            elif k == 'ring':   # ('ring',(x,y),(rx,ry),太さ,色)
                (cx, cy), (rx, ry) = op[1], op[2]; d = np.abs(np.sqrt(((x - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2) - 1) * min(rx, ry); a = np.clip((op[3] / 2 - d) / px + .5, 0, 1); c = _hx(op[4])
            elif k == 'rays':   # ('rays',(x,y),(内,外),本数,色) 中心から外への細い線
                (cx, cy), (r0, r1) = op[1], op[2]; u, v = x - cx, Y - cy; d = np.hypot(u, v); q = (np.arctan2(v, u) / (2 * np.pi) * op[3]); h = np.sin(np.floor(q) * 12.99) * .5 + .5; a = np.clip(1 - np.abs(q % 1 - .5) * 2.6, 0, 1) * _sm(d, r0, r0 + (r1 - r0) * .3) * (1 - _sm(d, r0 + (r1 - r0) * (.55 + .4 * h), r1)); c = _hx(op[4])
            elif k == 'brush':   # ('brush',[点,…],太さ,色,{'soft':0〜1,'dry':かすれ0〜1,'mode':'normal'|'multiply'|'screen','taper':True})
                q = op[4] if len(op) > 4 else {}; P = np.array(op[1], float); P = _spl(P, max(len(P) * 6, 16)) if len(P) > 1 else np.repeat(P, 2, 0); n = len(P); u = np.linspace(0, 1, n); W2 = _ip(op[2], u) / 2 * (np.sin(np.pi * np.clip(u * .92 + .04, 0, 1)) ** .45 if q.get('taper', True) and n > 2 else 1); mg = float(W2.max()) * 1.3 + 2 * px; lo, hi = P.min(0) - mg, P.max(0) + mg; Q = np.flatnonzero((x > lo[0]) & (x < hi[0]) & (Y > lo[1]) & (Y < hi[1])); a = np.zeros(len(x)); c = _hx(op[3])
                if len(Q):
                    qx, qy = x[Q], Y[Q]; best = np.full(len(Q), 9.); ac = np.zeros(len(Q)); al_ = np.zeros(len(Q)); S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
                    for i in range(n - 1):
                        p, e = P[i], P[i + 1] - P[i]; t = np.clip(((qx - p[0]) * e[0] + (qy - p[1]) * e[1]) / max(e @ e, 1e-12), 0, 1); dx, dy = qx - p[0] - e[0] * t, qy - p[1] - e[1] * t; w = np.maximum(W2[i] + (W2[i + 1] - W2[i]) * t, 1e-6); d = np.hypot(dx, dy) / w; m_ = d < best; best = np.where(m_, d, best); ac = np.where(m_, (dx * e[1] - dy * e[0]) / (np.linalg.norm(e) + 1e-12) / w, ac); al_ = np.where(m_, S[i] + np.linalg.norm(e) * t, al_)
                    sf = max(q.get('soft', .35), 1.5 * px / max(W2.max(), 1e-9)); v = np.clip((1 - best) / sf, 0, 1); v = v * v * (3 - 2 * v); dr = q.get('dry', .25); br = np.sin(ac * 23 + 3 * np.sin(ac * 7.3)) * .5 + .5; br = br * .65 + .35 * (np.sin(al_ / max(W2.max(), 1e-9) * 3.1 + ac * 9) * .5 + .5); a[Q] = v * (1 - dr * br ** 1.5)
                md = q.get('mode', 'normal')
                if md != 'normal': c = np.concatenate([(I[:, :3] * c[:3] if md == 'multiply' else 1 - (1 - I[:, :3]) * (1 - c[:3])), np.full((len(I), 1), c[3])], 1)
            elif k in ('line', 'shape'):
                P = np.array(op[1], float); c = _hx(op[3] if k == 'line' else op[2]); wd = op[2] if k == 'line' else 0; soft = 0 if k == 'line' or len(op) < 4 else op[3]
                if k == 'line' and len(P) > 2: P = _spl(P, max(len(P) * 5, 12))
                W2 = _ip(wd, np.linspace(0, 1, len(P))) / 2; mg = float(np.max(W2)) + 2 * px + soft; lo, hi = P.min(0) - mg, P.max(0) + mg; Q = np.flatnonzero((x > lo[0]) & (x < hi[0]) & (Y > lo[1]) & (Y < hi[1])); a = np.zeros(len(x))
                if len(Q):
                    qx, qy = x[Q], Y[Q]; best = np.full(len(Q), 9.); ins = np.zeros(len(Q), bool); m = len(P)
                    for i in range(m - 1 if k == 'line' else m):
                        p, q = P[i], P[(i + 1) % m]; dx, dy = q - p; t = np.clip(((qx - p[0]) * dx + (qy - p[1]) * dy) / max(dx * dx + dy * dy, 1e-12), 0, 1); d = np.hypot(qx - p[0] - dx * t, qy - p[1] - dy * t)
                        if k == 'line': d = d - (W2[i] + (W2[i + 1] - W2[i]) * t)
                        elif (p[1] > 0) is not None: ins ^= ((p[1] > qy) != (q[1] > qy)) & (qx < p[0] + (qy - p[1]) * dx / (dy if abs(dy) > 1e-12 else 1e-12))
                        best = np.minimum(best, d)
                    if k == 'shape': best = np.where(ins, -best, best)
                    a[Q] = np.clip(.5 - best / max(px, soft), 0, 1)
            else: raise ValueError('絵の命令は fill fade oval ring rays line shape brush')
            al = (a * (c[:, 3] if c.ndim > 1 else c[3]))[:, None]; I[:, :3] += (c[..., :3] - I[:, :3]) * al; I[:, 3:] = np.maximum(I[:, 3:], al)
    return I.reshape(*sh, 4)


PAT = 'denim knit weave leather satin velvet plaid stripes dots check fur scales lace brushed camo'.split()


def _pattern(kind, X, Y, c, size, c2, rs=3):   # 布や革の細かい模様。X,Y は表面の座標(m)
    tau = 2 * np.pi; z = size; f = lambda v: v - np.floor(v); c = np.broadcast_to(_hex(c), (len(X), 3)).copy(); d = _hex(c2) if c2 is not None else None
    def nz(x, y):   # なめらかなでこぼこ
        i, j = np.floor(x), np.floor(y); u, v = x - i, y - j; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); h = lambda a, b: f(np.sin(a * 127.1 + b * 311.7 + rs) * 43758.5453); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v
    if kind == 'denim': q = np.sin((X + Y) * tau / (.0045 * z)); g = nz(X / .012, Y / .05); k = 1 + .10 * q + .22 * (g - .5) + .10 * (nz(X / .09, Y / .12) - .4); return np.clip(c * k[:, None] + .05 * np.maximum(q, 0)[:, None], 0, 1)
    if kind == 'knit': p = .012 * z; u = f(X / p); v = f(Y / p * 1.0 + np.abs(u - .5) * 1.1); k = 1 - .30 * np.exp(-((v - .5) / .13) ** 2) - .22 * np.exp(-((np.minimum(u, 1 - u)) / .08) ** 2) + .08 * (nz(X / .003, Y / .003) - .5); return np.clip(c * k[:, None], 0, 1)
    if kind == 'weave': p = .005 * z; k = 1 + .09 * np.sin(X * tau / p) * np.sin(Y * tau / p) + .10 * (nz(X / .004, Y / .03) - .5) + .08 * (nz(X / .03, Y / .004) - .5); return np.clip(c * k[:, None], 0, 1)
    if kind == 'leather':
        p = .011 * z; best = np.full(len(X), 9.); sec = best.copy(); i, j = np.floor(X / p), np.floor(Y / p)
        for a in (-1, 0, 1):
            for b in (-1, 0, 1): hx, hy = f(np.sin((i + a) * 127.1 + (j + b) * 311.7) * 43758.5), f(np.sin((i + a) * 269.5 + (j + b) * 183.3) * 43758.5); e = np.hypot(X / p - i - a - hx, Y / p - j - b - hy); sec = np.where(e < best, best, np.minimum(sec, e)); best = np.minimum(best, e)
        k = 1 - .26 * np.exp(-((sec - best) / .09) ** 2) + .16 * (nz(X / .05, Y / .05) - .45); return np.clip(c * k[:, None], 0, 1)
    if kind in ('satin', 'velvet'): k = 1 + .10 * (nz(X / .05, Y / .09) - .5); return np.clip(c * k[:, None], 0, 1)
    if kind == 'brushed': k = 1 + .16 * (nz(X / .06, Y / .0012) - .5) + .08 * (nz(X / .02, Y / .003) - .5); return np.clip(c * k[:, None], 0, 1)
    d = d if d is not None else np.clip(_hex(c[0]) * .55, 0, 1) if _hex(c[0]).mean() > .45 else np.clip(_hex(c[0]) * .5 + .45, 0, 1); p = .05 * z
    if kind == 'stripes': a = np.clip((np.abs(f(X / p) - .5) - .25) / .02 + .5, 0, 1)
    elif kind == 'check': a = ((np.floor(X / p) + np.floor(Y / p)) % 2)
    elif kind == 'dots': r = np.floor(Y / p); a = np.clip((.24 - np.hypot(f(X / p + .5 * (r % 2)) - .5, f(Y / p) - .5)) / .03 + .5, 0, 1)
    elif kind == 'plaid': b1 = lambda v: (np.abs(f(v / p) - .5) < .2) * .42 + (np.abs(f(v / p + .5) - .5) < .035) * .45; a = np.clip(b1(X) + b1(Y), 0, 1); a = a * (.88 + .12 * np.sign(np.sin((X + Y) * tau / .004)))
    elif kind == 'scales': p *= .5; r = np.floor(Y / p); u, v = f(X / p + .5 * (r % 2)) - .5, f(Y / p); a = np.exp(-((np.hypot(u, (v - 1) * .8) - .52) / .09) ** 2) * .8
    elif kind == 'fur': a = np.clip(nz(X / .003 / z, Y / .025 / z) * 1.1 - .25, 0, 1) * .75
    elif kind == 'lace': p *= .45; u, v = f(X / p) - .5, f(Y / p) - .5; r = np.hypot(u, v); a = np.clip((np.abs(r - .33) - .07) / .03, 0, 1) * np.clip((np.abs(np.sin(np.arctan2(v, u) * 3)) * .3 - (r - .12)) * -9, 0, 1)
    elif kind == 'camo': a = (nz(X / p / 1.2, Y / p / 1.2) + .5 * nz(X / p * 2, Y / p * 2) > .78) * 1.
    else: raise ValueError('模様は ' + ' '.join(PAT))
    return c + (d - c) * np.asarray(a, float)[:, None]


def fabric(o, kind='weave', color=None, color2=None, size=1., shine=None):
    """布や革の質感を付ける。kind: denim knit weave leather satin velvet brushed(ヘアライン金属) / 模様 plaid stripes dots check scales fur lace camo(color2=2色目)。size=目の大きさの倍率。このあと paint で上から描ける"""
    if isinstance(o, list): return [fabric(q, kind, color, color2, size, shine) for q in o]
    if isinstance(o, (list, tuple)): return [fabric(x, kind, color, color2, size, shine) for x in o]
    if kind not in PAT: raise ValueError('fabric の種類は ' + ' '.join(PAT))
    o = get(o); paint(o, [], 'all'); I, pm = _CV[o.name]; P, N, M = pm; c = color or _hex2(np.median(I[M][:, :3], 0) if M.any() else I[0, 0, :3]); ax = np.abs(N).argmax(-1)[M]; Q = P[M]; X = np.where(ax == 0, Q[:, 1], Q[:, 0]); Y = np.where(ax == 2, Q[:, 1], Q[:, 2]); I[M, :3] = _pattern(kind, X.astype(float), Y.astype(float), c, size, color2); I[~M, :3] = _hex(c)
    n_ = I.shape[0]; I2 = I.reshape(-1, I.shape[2])
    for ax_, d in ((0, 1), (0, -1), (1, 1), (1, -1)): r = np.flatnonzero(np.roll(M, d, ax_) & ~M); y_, x_ = r // n_, r % n_; I2[r] = I2[((y_ - d) % n_) * n_ + x_ if ax_ == 0 else y_ * n_ + (x_ - d) % n_]
    _KD_[o.name] = shine or {'leather': 'leather', 'satin': 'satin', 'velvet': 'velvet', 'brushed': 'metal'}.get(kind, ''); o.data.materials.clear(); o.data.materials.append(_tm('toon_絵' + o.name, I, kd=_KD_[o.name])); return o


_KD_, _NM = {}, {}
SHINE = 'metal leather satin velvet gem gloss'.split()


def toon(color, kind=None):
    """アニメ調の質感。kind: metal(金・銀・鉄) leather satin velvet gem(宝石) gloss(つるつる)"""
    if kind is None: return _toon(color)
    if kind not in SHINE: raise ValueError('toon の種類は ' + ' '.join(SHINE))
    k = 'toonk_%s_%s' % (kind, _hex2(color)[1:])
    if k in _M: return _M[k]
    m = _toon(color).copy(); m.name = k; _pbr(m, kind); _M[k] = m; return m


def _pbr(m, kind):   # 高画質や、ほかのソフトで開いた時の本物の質感
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); q = {'metal': (1, .28), 'leather': (0, .42), 'satin': (0, .3), 'velvet': (0, 1), 'gem': (.1, .05), 'gloss': (0, .12)}.get(kind)
    if q: p.inputs['Metallic'].default_value, p.inputs['Roughness'].default_value = q


def look(kind='anime'):
    """塗り方。anime(影2色と線) soft(影がなめらか、線は細い) cg(3DCG映画風。やわらかい光、線なし) real(本物の光。線なし)"""
    if kind not in ('anime', 'soft', 'cg', 'real'): raise ValueError('look は anime soft cg real')
    SCENE['look'] = kind


_RS = {}
def _raster(UV, n):   # 展開図の1点1点が、どの三角形のどこか。同じ展開図なら使い回す
    key = (n, len(UV), hash(np.asarray(UV, np.float32).tobytes()))
    if key in _RS: return _RS[key]
    D = np.full(n * n, -1, np.int32); BA = np.zeros((n * n, 2), np.float32); uv = (UV * n).astype(np.float32); el = np.stack([np.linalg.norm(uv[:, (i + 1) % 3] - uv[:, (i + 2) % 3], axis=1) for i in range(3)], 1); k0 = el.argmax(1); c0 = np.stack([k0, (k0 + 1) % 3, (k0 + 2) % 3], 1); uv = uv[np.arange(len(uv))[:, None], c0]   # いちばん長い辺の向かいの角から、縦と横を別々に刻む
    sz = np.ceil(np.stack([np.linalg.norm(uv[:, 1] - uv[:, 0], axis=1), np.linalg.norm(uv[:, 2] - uv[:, 0], axis=1)], 1) * 1.3).astype(int) + 1; sz = np.minimum(np.where(sz > 8, (sz + 7) // 8 * 8, np.maximum(sz, 2)), n * 2); ky = sz[:, 0] * 10000 + sz[:, 1]
    for s in np.unique(ky):
        sa, sb = int(s) // 10000, int(s) % 10000; i, j = np.meshgrid(np.arange(sa + 1) / sa, np.arange(sb + 1) / sb); k = i + j <= 1.0001 + .5 / max(sa, sb); i, j = i[k], j[k]; B = np.stack([np.maximum(0, 1 - i - j), i, j], 1).astype(np.float32); I = np.flatnonzero(ky == s)
        for h in range(0, len(I), max(1, 400000 // len(B))):
            t = I[h:h + max(1, 400000 // len(B))]; q = np.matmul(B, uv[t]); ix = (np.floor(q[..., 1]).astype(np.int32) % n * n + np.floor(q[..., 0]).astype(np.int32) % n).ravel(); D[ix] = np.repeat(t, len(B)); BA[ix] = np.tile(B[:, 1:], (len(t), 1))
    M = (D >= 0).reshape(n, n)
    for _ in range(4):   # ふちを4点ぶん広げる
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            r = np.flatnonzero(np.roll(M, d, ax) & ~M); y, x = r // n, r % n; s = ((y - d) % n) * n + x if ax == 0 else y * n + (x - d) % n; D[r] = D[s]; BA[r] = BA[s]; M.ravel()[r] = True
    ix = np.flatnonzero(D >= 0); t = D[ix]; b = BA[ix]; r = (ix, t, c0[t], np.stack([1 - b[:, 0] - b[:, 1], b[:, 0], b[:, 1]], 1), M)
    if len(_RS) > 2: _RS.pop(next(iter(_RS)))
    _RS[key] = r; return r


def _posmap(T, N, UV, n):   # 絵の1点1点が、体のどこにあたるか
    ix, t, c, b, M = _raster(UV, n); P, Q = np.zeros((n * n, 3), np.float32), np.zeros((n * n, 3), np.float32); T = np.asarray(T, np.float32); Nm = np.asarray(N, np.float32).mean(1); P[ix] = sum(T[t, c[:, i]] * b[:, i:i + 1] for i in range(3)); Q[ix] = Nm[t]; return P.reshape(n, n, 3), Q.reshape(n, n, 3), M.copy()


_SIDE = {'front': (0, 2, 1, 1, -1), 'back': (0, 2, 1, 1, 1), 'left': (1, 2, 1, 0, 1), 'right': (1, 2, 1, 0, -1), 'top': (0, 1, 1, 2, 1), 'bottom': (0, 1, 1, 2, -1)}


def _project(I, pm, ops, side, sym, px):
    if side == 'uv': n = I.shape[0]; g = (np.arange(n) + .5) / n; X, Y = np.meshgrid(g, g); return _ink(I, X, Y, ops, False, 1. / n)
    P, N, M = pm
    if side == 'all': k = M
    else:
        if side not in _SIDE: raise ValueError('side は front back left right top bottom all uv')
        a, c, _, ax, sg = _SIDE[side]; k = M & (N[..., ax] * sg > .02)
    a, c = (0, 2) if side == 'all' else _SIDE[side][:2]; J = I[k]; I[k] = _ink(J, P[k][:, a], P[k][:, c], ops, sym, px); return I


def paint(o, ops, side='front', sym=False, base=None, size=1024):
    """絵を描く。o は体か物。side: 'front' など、その向きから見た座標(m)で描く。'uv' なら 0〜1。ops=[('fill',色),('oval',(x,z),(rx,rz),色,ぼかし,角度),('ring',(x,z),(rx,rz),太さ,色),('line',[(x,z),…],太さか[太さ…],色),('shape',[(x,z),…],色,ぼかし),('fade',(x0,z0),(x1,z1),色0,色1)]。色は '#rrggbbaa' で透ける"""
    if isinstance(o, _Body) or (isinstance(o, str) and o in _BD): b = _bd(o); b.ops.append((list(ops), side, sym)); return b
    if isinstance(o, (list, tuple)): return [paint(x, ops, side, sym, base, size) for x in o]
    o = get(o); me = o.data; key = o.name
    if key not in _CV:
        if base is None: m = me.materials[0] if len(me.materials) else None; p = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m else None; c = np.array(p.inputs['Base Color'].default_value[:3]) if p else np.ones(3); base = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
        if me.get('uv') != 'keep': _atlas(o)
        I = np.ones((size, size, 4), np.float32); I[..., :3] = _hex(base); _CV[key] = [I, None]
    I, pm = _CV[key]; n = I.shape[0]
    if side != 'uv' and pm is None: bpy.context.view_layer.update(); F, lt = _tris(me, True); V = _wv(o); N = _vn(V, F); L = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', L); pm = _CV[key][1] = _posmap(V[F], N[F], L.reshape(-1, 2)[lt].astype(float), n)
    ext = max(o.dimensions) if side != 'uv' else 1; _project(I, pm, ops, side, sym, ext / n); me.materials.clear(); me.materials.append(_tm('toon_絵' + key, I, kd=_KD_.get(key, ''))); return o


def _tm(name, I, kind='toon', kd=''):   # 絵を貼ったアニメ調の質感
    if kd: name = 'toonk_%s_%s' % (kd, name)
    m = bpy.data.materials.get(name)
    if m: bpy.data.materials.remove(m)
    m = bpy.data.materials.new(name); nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); p.inputs['Roughness'].default_value = .9; t = nt.nodes.new('ShaderNodeTexImage'); t.image = _img(name + '_i%d' % len(bpy.data.images), np.clip(I[..., :3], 0, 1), True); nt.links.new(t.outputs[0], p.inputs['Base Color']); m['size'] = 1.; m['grain'] = 0; kd and _pbr(m, kd); nm = _NM.get(name.split('toon_絵')[-1])
    if nm is not None and '絵' in name: q = nt.nodes.new('ShaderNodeNormalMap'); t = nt.nodes.new('ShaderNodeTexImage'); t.image = _img(name + '_n%d' % len(bpy.data.images), nm, False); nt.links.new(t.outputs[0], q.inputs['Color']); nt.links.new(q.outputs[0], p.inputs['Normal'])
    return m


def art(name, ops, base='#ffffff', size=512):
    """絵の質感を作る。座標は 0〜1(右が+x、上が+y)。around lock sheet などの mat に使える"""
    I = np.ones((size, size, 4), np.float32); I[..., :3] = _hex(base); return _tm('toon_' + name, _project(I, None, ops, 'uv', False, 0))


def _tris(me, loops=False):
    me.calc_loop_triangles(); n = len(me.loop_triangles); F = np.zeros(n * 3, np.int32); me.loop_triangles.foreach_get('vertices', F); F = F.reshape(-1, 3).astype(int)
    if not loops: return F
    L = np.zeros(n * 3, np.int32); me.loop_triangles.foreach_get('loops', L); return F, L.reshape(-1, 3).astype(int)
def _wv(o):
    me = o.data; V = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); M = np.array(o.matrix_basis); return V.reshape(-1, 3).astype(float) @ M[:3, :3].T + M[:3, 3]


def _atlas(o):   # 前半分と後ろ半分に広げる
    me = o.data; bpy.context.view_layer.update(); V = _wv(o); n = len(me.polygons); N = np.zeros(n * 3, np.float32); me.polygons.foreach_get('normal', N); N = N.reshape(-1, 3); lo, hi = V.min(0), V.max(0); s = max((hi[0] - lo[0]) * 2.04, hi[2] - lo[2], 1e-6); li = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); ct = np.zeros(n, np.int32); me.polygons.foreach_get('loop_total', ct); bk = np.repeat(N[:, 1] > 0, ct)
    U = np.stack([(V[li, 0] - lo[0]) / s + bk * ((hi[0] - lo[0]) * 1.02 / s), (V[li, 2] - lo[2]) / s], 1) * .99 + .005; L = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap'); L.data.foreach_set('uv', U.astype(np.float32).ravel()); me['uv'] = 'keep'


# ---- 物を作って、体に付ける ----
def _mk(name, V, F, m, b=None, UV=None, w=None, smooth=180., **k):   # F は三角か四角の並び。UV は点ごと
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(V, float).tolist(), [], [list(f) for f in F]); me.update(); o = _obj(name, me, (0, 0, 0), (0, 0, 0), None, 'keep' if UV is not None else 'box', smooth); me.materials.clear()
    for x in (m if isinstance(m, (list, tuple)) else [m]): me.materials.append(x if isinstance(x, bpy.types.Material) else _toon(x))
    if UV is not None: li = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(UV, np.float32)[li].ravel())
    _CV.pop(name, None)
    if b is not None: _AT[name] = dict(b=b, w=w, n=len(V), **k)
    return o


def _faces(o, where):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); f = [f for f in bm.faces if where is None or where(*(f.calc_center_median() + Vector(o.location)), *f.normal)]
    if not f: bm.free(); raise ValueError('where に当てはまる面がない')
    return bm, f


def extrude(o, where=None, by=.02, scale=1., steps=1):
    """面を押し出す。where=lambda x,y,z,nx,ny,nz: 条件(場所と面の向き)。by は面の外向きの長さm(-で中へ)か (dx,dy,dz)、scale で先を細く"""
    o = get(o); bm, f = _faces(o, where)
    for _ in range(steps):
        n = sum((x.normal * x.calc_area() for x in f), Vector()); n = n.normalized() if n.length > 1e-9 else Vector((0, 0, 1)); g = bmesh.ops.extrude_face_region(bm, geom=f); v = [x for x in g['geom'] if isinstance(x, bmesh.types.BMVert)]; bmesh.ops.delete(bm, geom=f, context='FACES_ONLY'); f = [x for x in g['geom'] if isinstance(x, bmesh.types.BMFace)]
        bmesh.ops.translate(bm, vec=n * by / steps if not isinstance(by, (tuple, list)) else Vector(by) / steps, verts=v)
        if scale != 1: c = sum((x.co for x in v), Vector()) / len(v); k = scale ** (1 / steps); [setattr(x, 'co', c + (x.co - c) * k) for x in v]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data['uv'] = 'box'; o.data.update(); return o


def inset(o, where=None, width=.01, depth=0.):
    """面の内側に、一回り小さい面を作る。depth で段差(パネル、ふち、ポケット)"""
    o = get(o); bm, f = _faces(o, where); bmesh.ops.inset_region(bm, faces=f, thickness=width, depth=depth, use_even_offset=True, use_boundary=True); bm.to_mesh(o.data); bm.free(); o.data['uv'] = 'box'; o.data.update(); return o


def bevel(o, r=.01, steps=2, angle=30):
    """角を丸くけずる"""
    o = get(o); bm = bmesh.new(); bm.from_mesh(o.data); e = [x for x in bm.edges if len(x.link_faces) == 2 and x.calc_face_angle(0) > math.radians(angle)]
    if e: bmesh.ops.bevel(bm, geom=e, offset=r, segments=steps, profile=.5, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(o.data); bm.free(); o.data['uv'] = 'box'; o.data.update(); return o


def sweep(name, outline, points, mat=None, scale=1., twist=0., close=False, caps=True, curve=True):
    """断面の形 outline=[(x,y),…] を、通り道 points にそって伸ばす。額縁、手すり、レール、つる、巻き貝、ロープ。scale は数か (始め,…,終わり)、twist は全体のねじり度。curve=False で角ばった通り道"""
    P = np.array(points, float); n = len(P); P = P if not curve else _spl(P, max(n * 6, 24), close) if n > 2 else _spl(P, 12); n = len(P); O = np.array(outline, float); m = len(O); T = _nz(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if close else _nz(np.gradient(P, axis=0)); u = np.array([0, 0, 1.]) if abs(T[0][2]) < .9 else np.array([0, 1., 0]); V = []
    for i in range(n): u = _nz(u - T[i] * (u @ T[i])); s = np.cross(T[i], u); k = float(_ip(scale, i / (n - 1))); a = math.radians(twist) * i / (n - 1); c, d = math.cos(a), math.sin(a); V.append(P[i] + ((O[:, :1] * c - O[:, 1:] * d) * s + (O[:, :1] * d + O[:, 1:] * c) * u) * k)
    V = np.concatenate(V); F = [[r * m + k, r * m + (k + 1) % m, ((r + 1) % n) * m + (k + 1) % m, ((r + 1) % n) * m + k] for r in range(n if close else n - 1) for k in range(m)]
    if caps and not close: F += [list(range(m))[::-1], [(n - 1) * m + k for k in range(m)]]
    bm = bmesh.new(); vs = [bm.verts.new(v) for v in V.tolist()]; [bm.faces.new([vs[i] for i in f]) for f in F]; return _put(name, bm, (0, 0, 0), (0, 0, 0), mat, 'box', 45)


def union(o, *others):
    """いくつかの物を、つなぎ目のない1つの形に合体する(others は消える)"""
    for c in others: c = get(c); _mod(o, 'BOOLEAN', object=c, operation='UNION', solver='EXACT'); bpy.data.objects.remove(c)
    return get(o)


def warp(o, f):
    """点を好きに動かす。f=lambda x,y,z: (新x,新y,新z)。x,y,z は全部の点の並び(np が使える)。ねじる、すぼめる、波うたせる。面が足りない時は先に detail"""
    o = get(o); me = o.data; V = _wv(o); R_ = f(V[:, 0], V[:, 1], V[:, 2]); X = np.stack([np.asarray(q, float) * np.ones(len(V)) for q in R_], 1); M = np.linalg.inv(np.array(o.matrix_basis)); me.vertices.foreach_set('co', (X @ M[:3, :3].T + M[:3, 3]).astype(np.float32).ravel()); me.update(); return o


def displace(o, f, times=0):
    """表面をへこませ・ふくらませる。f=lambda x,y,z: 高さm。times で先に細かく割る"""
    o = get(o)
    if times: detail(o, 'all', times)
    me = o.data; V = _wv(o); N = _vn(V, _tris(me)); h = np.asarray(f(V[:, 0], V[:, 1], V[:, 2]), float) * np.ones(len(V)); return warp(o, lambda x, y, z: tuple((V + N * h[:, None]).T))


def terrain(name, size=(40, 40), height=lambda x, y: 0 * x, mat='grass', n=90, at=(0, 0, 0)):
    """地面。height=lambda x,y: 高さm(np と fbm(x,y,大きさ) が使える)"""
    x, y = np.meshgrid(np.linspace(-size[0] / 2, size[0] / 2, n), np.linspace(-size[1] / 2, size[1] / 2, n)); z = np.asarray(height(x, y), float) * np.ones_like(x); return mesh(name, np.stack([x, y, z], -1).reshape(-1, 3).tolist(), _gridf(n, n), at, mat, smooth=60)


def fbm(x, y, size=5., octaves=5, seed=0):
    """自然なでこぼこ(0〜1)。山、岩、雲、よごれの分布に"""
    x, y = np.asarray(x, float) / size, np.asarray(y, float) / size; o, a, t = 0 * x + 0 * y, 1., 0.
    for k in range(octaves):
        i, j = np.floor(x), np.floor(y); u, v = x - i, y - j; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); h = lambda p, q: (lambda w: w - np.floor(w))(np.sin(p * 127.1 + q * 311.7 + seed * 17.3 + k * 5.1) * 43758.5453); o = o + a * ((h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v); t += a; a *= .5; x, y = x * 2.03 + 11.3, y * 2.03 + 7.7
    return o / t


def scatter(o, on, count=100, where=None, scale=(.8, 1.2), tilt=0., seed=0, upright=True):
    """物 o を、on の表面にばらまく(草、石、花、木、ビス)。where=lambda x,y,z,nx,ny,nz: 置く条件。upright=False で面の向きに立てる"""
    o, g = get(o), get(on); bpy.context.view_layer.update(); V = _wv(g); F = _tris(g.data); a = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); A = np.linalg.norm(a, axis=1); N = a / np.maximum(A, 1e-12)[:, None]; c = V[F].mean(1)
    if where: k = np.array([bool(where(*p, *n)) for p, n in zip(c.tolist(), N.tolist())]); A = A * k
    if A.sum() <= 0: raise ValueError('scatter: 置ける所がない。where を見直す')
    r = _RNG(seed + 3); i = np.searchsorted(np.cumsum(A) / A.sum(), r.random(count)); i = np.minimum(i, len(F) - 1); u, v = r.random(count), r.random(count); k = u + v > 1; u, v = np.where(k, 1 - u, u), np.where(k, 1 - v, v); P = V[F[i, 0]] * (1 - u - v)[:, None] + V[F[i, 1]] * u[:, None] + V[F[i, 2]] * v[:, None]; out = []
    for j in range(count):
        q = o if j == 0 else o.copy()
        if j: bpy.context.scene.collection.objects.link(q)
        q.location = P[j]; s = float(r.uniform(*scale)); q.scale = (s, s, s); e = Matrix.Rotation(float(r.uniform(0, 6.283)), 3, 'Z')
        if not upright: e = Vector(N[i[j]]).to_track_quat('Z', 'Y').to_matrix() @ e
        if tilt: e = Euler((math.radians(float(r.uniform(-tilt, tilt))), math.radians(float(r.uniform(-tilt, tilt))), 0)).to_matrix() @ e
        q.rotation_euler = e.to_euler(); out.append(q)
    return out


def _leafm(c):
    k = 'leaf' + _hex2(c)[1:]
    if k in _M: return _M[k]
    m = mat('plain', c, rough=.62).copy(); m.name = k; m['size'] = 1.; m['grain'] = 0; _M[k] = m; return m


def tree(name='木', height=5., kind='round', at=(0, 0, 0), leaf='#4f7f35', bark='#5a4330', seed=0, leaves=1., taper=0., droop=0., fronds=0, trunk=1., spread=1.):
    """木を1本。taper=上ほど細くなる度合い(0 まるい〜1 円すい)、droop=枝のたれ具合0〜1、fronds=てっぺんの大きな葉の枚数(0でふつうの葉)、trunk=幹の太さ(0 で幹なしのしげみ)、spread=横への広がり、leaves=葉の量(0 で枯れ木)。戻り値は1つの物。scatter や copies で増やせる"""
    kind = 'palm' if fronds else 'bush' if not trunk else 'pine' if taper > .5 else 'willow' if droop > .4 else 'dead' if not leaves else kind; nf = int(fronds) or 13
    r = _RNG(seed * 13 + 7); br, tips = [], []; H = height; pine = kind == 'pine'
    def grow(p, d, ln, rad, lv):
        n = 5; pts = [p]; q = p.copy(); e = d.copy()
        for i in range(n): e = _nz(e + r.standard_normal(3) * (.012 if lv == 9 else .10 if lv == 0 else .16) + np.array([0, 0, .10 if kind != 'willow' or lv < 2 else -.45])); q = q + e * ln / n; pts.append(q.copy())
        br.append((pts, [rad * (1 - .55 * i / n) for i in range(n + 1)]))
        if lv >= (2 if kind != 'dead' else 3): tips.extend(pts[2:]); return
        c = (5 if lv == 0 else 4)
        for i in range(c): t = .45 + .55 * i / (c - 1); k = min(int(t * n), n); a = i * 2.4 + r.uniform(0, 1) + lv; s = _nz(np.array([math.cos(a), math.sin(a), 0])); nd = _nz(e * (.55 if lv else .5) + s * (.85 if lv == 0 else .8)); grow(pts[k], nd, ln * r.uniform(.5, .68), rad * .5, lv + 1)
    objs = []; lm = toon(leaf) if SCENE.get('look') in ('anime', 'soft') else _leafm(leaf); bk = toon(bark) if SCENE.get('look') in ('anime', 'soft') else mat('bark', bark)
    if kind == 'palm':
        P = [np.array([math.sin(t * 1.2) * H * .12, 0, t * H]) for t in np.linspace(0, 1, 8)]; br.append((P, np.linspace(H * .035, H * .022, 8).tolist())); L = []
        for i in range(nf): a = i * 6.2832 / nf * (1 if nf < 9 else 5) + .3 * (i % 2); L.append([P[-1] + np.array([math.cos(a), math.sin(a), 0]) * H * .36 * t + np.array([0, 0, H * (.20 * t - .34 * t * t)]) for t in np.linspace(0, 1, 7)])
        V, F = [], []
        for l in L:
            T = _nz(np.gradient(np.array(l), axis=0)); S = _nz(np.cross(T, (0, 0, 1.)))
            for i in range(1, 7):
                for sg in (1, -1):
                    for h in (0, .5): p = l[i - 1] + (l[i] - l[i - 1]) * h; o0 = len(V); w = H * .11 * math.sin(math.pi * min(1, (i + h) / 7.2)); V += [p, p + T[i] * H * .02, p + S[i] * sg * w + T[i] * H * .05 + np.array([0, 0, -w * .45])]; F.append([o0, o0 + 1, o0 + 2])
        objs.append(mesh(name + '葉', [tuple(v) for v in V], F, mat=lm, smooth=180))
    elif kind != 'bush': grow(np.zeros(3), np.array([0, 0, 1.]), H * (.92 if pine else .52), H * trunk * (.022 if pine else .035), 0 if not pine else 9)
    if br: objs += [tube(name + '枝%d' % i, [tuple(p) for p in ps], rs, bk, 7 if i == 0 else 5) for i, (ps, rs) in enumerate(br)]
    if kind != 'dead' and kind != 'palm' and leaves:
        if pine: C = [(np.array([0, 0, H * (.16 + .80 * t)]) + np.array([math.cos(a), math.sin(a), 0]) * H * .27 * (1 - t) * q, H * .075 * (1.25 - t)) for i, t in enumerate(np.linspace(0, 1, int(230 * leaves))) for a, q in ((i * 2.4, r.uniform(.25, 1)),)]
        elif kind == 'bush': C = [(_nz(r.standard_normal(3) * (1, 1, .8)) * H * .5 * r.uniform(.6, 1) * (1, 1, .8) + (0, 0, H * .42), H * .16) for _ in range(int(60 * leaves))]
        else: C = [(t + r.standard_normal(3) * H * .035, H * .068) for t in tips[::max(1, int(len(tips) / (150 * leaves)))]]
        V, F, N_ = [], [], []
        for c, s in C:   # 葉のかたまり: 小さな葉をたくさん
            c = np.array(c); 
            for _ in range(13 if not pine else 9):
                d = _nz(r.standard_normal(3)); p = c + d * s * r.uniform(.5, 1.1); t = _nz(np.cross(d, r.standard_normal(3))); u = np.cross(d, t); l = s * (1.15 if kind != 'willow' else .8); w = l * (.62 if not pine else .24); t = _nz(t + ((0, 0, -.6) if kind == 'willow' or pine else (0, 0, .1))); o0 = len(V); V += [p, p + t * l * .5 + u * w * .5 + d * l * .12, p + t * l, p + t * l * .5 - u * w * .5 + d * l * .12]; F.append([o0, o0 + 1, o0 + 2, o0 + 3]); N_ += [_nz(d * .7 + _nz(c + 1e-6 - (0, 0, H * .55)) * .6)] * 4
        g = mesh(name + '葉', [tuple(v) for v in V], F, mat=lm, smooth=180); g.data['smooth'] = -1.; g.data.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); g.data.normals_split_custom_set_from_vertices([tuple(x) for x in N_]); objs.append(g)
    o = join(name, objs)
    if spread != 1: o.data.transform(Matrix.Diagonal((spread, spread, 1, 1)))
    o.location = at; return o


def ear(b=None, size=1., point=0., angle=0.):
    """耳の形。size=大きさ、point=とがらせる長さmm(エルフ耳は25〜45)、angle=外への開き度"""
    b = _bd(b); s = b.k; m = np.array(marks(b)['ear_L']); detail(b, (tuple(m), .036 * s))
    X = b.V; hd = b.W[:, b.jx['head']] > .5; ex = _hr(b)[0]; k = _sm(np.abs(X[:, 0]), ex + .001 * s, ex + .010 * s) * hd * (np.linalg.norm((X - m)[:, 1:], axis=1) < .05 * s); sg = np.sign(X[:, 0]); c = np.stack([sg * ex, np.full(len(X), m[1] - .006 * s), np.full(len(X), m[2] + .004 * s)], 1); d = X - c
    X2 = c + d * size; L = point * .001 * s; t = np.clip(d[:, 2] / (.026 * s), 0, 1); q = 1 - .8 * t ** 1.6 * min(1, point / 20); X2[:, 1] = c[:, 1] + d[:, 1] * size * q + L * .55 * t ** 1.5; X2[:, 0] += sg * L * .62 * t ** 1.5; X2[:, 2] += L * .42 * t ** 1.5; a = math.radians(angle); X2[:, 0] += sg * math.sin(a) * np.maximum(d[:, 1], 0); b.V = X + (X2 - X) * k[:, None]; b.new(); return b


def nails(b=None, color='#f3b3a8', length=0.):
    """爪。length=のばすmm。color=None でなし"""
    b = _bd(b); b.items['nails'] = dict(color=color, length=length); return b


def _nails(b):
    q = b.items.get('nails') or dict(color=_mul(b.skin, 1.0, .35) if not getattr(b, 'real', False) else _hex2(np.clip(np.asarray(b.base_)[:3] * (1.06, .92, .90) + (.02, .02, .02), 0, 1)), length=0.); s = b.k; V, F, W = [], [], []; t = b.tree('arm_L')
    if not q['color']: return []
    for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Little'):
        if 'left' + f + 'Distal' not in b.jx: continue
        j = b.jx['left' + f + 'Distal']; p = b.jp[j]; d = _nz(b.J[j] - b.J[p]); i = np.flatnonzero(b.W[:, j] > .5)
        if not len(i): continue
        tip = b.V[i][((b.V[i] - b.J[j]) @ d).argmax()]; L = (tip - b.J[j]) @ d; cn = b.V[i][((b.V[i] - b.J[j]) @ d) > L * .4].mean(0); up = np.array([0, -.75, .65]) if f == 'Thumb' else np.array([0, 0, 1.]); up = _nz(up - d * (up @ d)); sd = np.cross(d, up); w = (.0034 if f == 'Little' else .0042 if f != 'Thumb' else .0052) * s; ln = .0050 * s * (1.2 if f == 'Thumb' else 1); c0 = b.J[j] + d * (L - ln * 1.05); c0 = c0 + (cn - c0) - d * ((cn - c0) @ d); o = len(V) and sum(len(x) for x in V); R_ = []
        for a in (-1, -.5, 0, .5, 1.):
            for u in (-1, -.55, 0, .55, 1.):
                ww = w * math.sqrt(max(0, 1 - (abs(a) ** 3) * .75)); x = c0 + d * a * ln + sd * u * ww; h = t.ray_cast(Vector(x + up * .03 * s), Vector(-up), .05 * s)[0]; x = (np.array(h) if h is not None else x) + up * .0005 * s * (1.3 - u * u); R_.append(x + (d * q['length'] * .001 * s if a == 1. else 0))
        V.append(np.array(R_)); g = np.array(_gridf(5, 5)) + o; F += (g[:, ::-1] if np.cross(R_[1] - R_[0], R_[5] - R_[0]) @ up < 0 else g).tolist(); w_ = np.zeros((25, len(b.jn))); w_[:, j] = 1; W.append(w_)
    if not V: return []
    V, W = np.concatenate(V), np.concatenate(W); n = len(V); W2 = np.zeros_like(W); [W2.__setitem__((slice(None), b.jx['right' + k[4:]]), W[:, i]) for k, i in b.jx.items() if k[:4] == 'left' and 'right' + k[4:] in b.jx]; mt = _toon(q['color']).copy() if not getattr(b, 'real', False) else mat('plain', q['color'], rough=.22).copy(); mt.name = ('toonpet_爪_' if not getattr(b, 'real', False) else 'nail_') + b.name
    o = _mk(b.name + '_爪', np.concatenate([V, V * (-1, 1, 1)]), F + [[x + n for x in f[::-1]] for f in F], mt, b, None, np.concatenate([W, W2]), 180.); return [o.name]


def attach(o, bone=None, b=None):
    """自分で作った物を体に付けて、ポーズと一緒に動かす。bone='rightHand' など。なしなら近い体に合わせてしなる"""
    for x in (o if isinstance(o, (list, tuple)) else [o]):
        x = get(x); d = _bd(b)
        if bone and bone not in d.jx: raise ValueError('骨は ' + ' '.join(n for n in d.jn if 'Eye' not in n))
        _AT[x.name] = dict(b=d, w=bone, n=len(x.data.vertices))
    return o


def _clip(V, F, A, s):   # s>0 の側だけを、きれいな切り口で残す。A は点ごとの値
    k = s > 0; c = k[F].sum(1); out = [F[c == 3]]; Vn, An = [], []; E = {}; n = len(V); new = []
    def cut(a, b):
        e = (a, b) if a < b else (b, a)
        if e not in E: t = s[e[0]] / (s[e[0]] - s[e[1]]); E[e] = n + len(Vn); Vn.append(V[e[0]] + (V[e[1]] - V[e[0]]) * t); An.append(A[e[0]] + (A[e[1]] - A[e[0]]) * t)
        return E[e]
    for f in F[(c == 1) | (c == 2)].tolist():
        kk = [k[i] for i in f]; i = kk.index(sum(kk) == 1); a, b, d = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; p, q = cut(a, b), cut(a, d); new += [[a, p, q]] if sum(kk) == 1 else [[p, b, d], [p, d, q]]
    if Vn: V, A = np.concatenate([V, Vn]), np.concatenate([A, An]); out.append(np.array(new, int).reshape(-1, 3))
    F = np.concatenate(out); u, inv = np.unique(F, return_inverse=True); return V[u], inv.reshape(-1, 3), A[u]


def _isl(V, F, A, r=.06):   # 小さな切れ端を捨てる
    if not len(F): return V, F, A
    L = np.arange(len(V))
    while True:
        m = L[F].min(1); N = L.copy(); [np.minimum.at(N, F[:, k], m) for k in range(3)]; N = N[N]
        if (N == L).all(): break
        L = N
    g, c = np.unique(L[F[:, 0]], return_counts=True); ok = np.isin(L[F[:, 0]], g[c > c.max() * r]); F = F[ok]; u, inv = np.unique(F, return_inverse=True); return V[u], inv.reshape(-1, 3), A[u]


def _edges(F):   # ふちの辺 (向きつき)
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); k = np.sort(E, 1); _, i, c = np.unique(k, axis=0, return_index=True, return_counts=True); return E[i[c == 1]]


def _parts(b):
    W, X = b.W, b.jx; g = {}
    def s(*q): return sum((W[:, i] for n, i in X.items() if any(k in n for k in q)), np.zeros(len(W)))
    return dict(arm=s('UpperArm', 'LowerArm', 'Hand', 'Index', 'Middle', 'Ring', 'Little', 'Thumb'), leg=s('Leg', 'Foot', 'Toes'), head=s('head', 'Eye'), neck=s('neck'))


def limb_t(b, P):   # 腕と脚に沿った割合 (肩0〜手首1、股0〜足首1)
    J, X = b.J, b.jx; r = {}
    for k, (a, m, c) in dict(arm=('UpperArm', 'LowerArm', 'Hand'), leg=('UpperLeg', 'LowerLeg', 'Foot')).items():
        A, C = J[X['left' + a]], J[X['left' + c]]; q = np.abs(P[:, 0:1]) * (1, 0, 0) + P * (0, 1, 1); d = C - A; r[k] = (q - A) @ d / (d @ d)
    return r


def _drape(b, P, W, g, k):   # 体のおうとつを、布がぴんと渡るようにならす(胴)
    q = _parts(b); J, X = b.J, b.jx; B = b.V[(q['arm'] < .3) & (b.W[:, [i for n, i in X.items() if 'Leg' in n or 'Foot' in n or 'Toes' in n]].sum(1) < .75)]; z0, z1 = J[X['leftUpperLeg'], 2] - .06, J[X['leftUpperArm'], 2] - .035; zs = np.linspace(z0, z1, 26); H = np.zeros((26, 72)); yc = lambda z: np.interp(z, [J[X[k_], 2] for k_ in ('hips', 'spine', 'chest', 'upperChest', 'neck')], [J[X[k_], 1] for k_ in ('hips', 'spine', 'chest', 'upperChest', 'neck')])
    for i, z in enumerate(zs): c = B[np.abs(B[:, 2] - z) < .016]; H[i] = _hull(np.stack([c[:, 0], c[:, 1] - yc(z)], 1), 0, 0, 72) if len(c) > 8 else H[i - 1]
    H0 = H.copy(); up = np.maximum.accumulate(H[::-1], 0)[::-1] * 0 + H
    for _ in range(3): up[1:-1] = np.maximum(up[1:-1], (up[:-2] + up[2:]) / 2 * .995)
    for _ in range(3): up[1:-1] = up[1:-1] * .5 + (up[:-2] + up[2:]) * .25
    up = np.maximum(up, H0); a = np.arctan2(P[:, 1] - yc(P[:, 2]), P[:, 0]) % (2 * np.pi) / (2 * np.pi) * 72; i0 = a.astype(int) % 72; fa = a - np.floor(a); zf = np.clip((P[:, 2] - z0) / (z1 - z0) * 25, 0, 24.999); j = zf.astype(int); fz = zf - j; G = lambda A: (A[j, i0] * (1 - fa) + A[j, (i0 + 1) % 72] * fa) * (1 - fz) + (A[j + 1, i0] * (1 - fa) + A[j + 1, (i0 + 1) % 72] * fa) * fz
    r = np.hypot(P[:, 0], P[:, 1] - yc(P[:, 2])); arm = W[:, [i for n, i in X.items() if 'Arm' in n or 'Hand' in n]].sum(1); leg = W[:, [i for n, i in X.items() if 'Leg' in n]].sum(1); w = k * _sm(z1 + .01 - P[:, 2], 0, .07) * _sm(P[:, 2], z0 - .02, z0 + .05) * (1 - _sm(arm, .12, .45)) * (1 - _sm(leg, .5, .8)); R_ = G(up) + g; r2 = r + np.maximum(0, R_ - r) * w; f = r2 / np.maximum(r, 1e-6); Q = P.copy(); Q[:, 0] *= f; Q[:, 1] = yc(P[:, 2]) + (P[:, 1] - yc(P[:, 2])) * f; return Q


def wrap(name, b=None, parts='torso', color='#e8e8ee', gap=.006, top=None, bottom=None, arm=None, leg=None, neck=None, where=None, loose=0., hem=.008, flare=None, soft=None):
    """体の表面をはがして、ふくらませた服。parts は torso arms legs hands feet neck head を空白で並べる。arm=(0,.35) で腕のどこまで、leg=(0,.3) も同じ。top bottom は高さm。neck=(深さ, 幅) で襟ぐり。where=lambda x,y,z: 正の所だけ残す式(m)。loose 0〜1 でしわや谷をならしてゆったり"""
    b = _bd(b); q = _parts(b); ps = parts.split() if isinstance(parts, str) else list(parts); V = b.V; t = limb_t(b, V); J, X = b.J, b.jx; F = b.F[b.G < 2]; s = np.ones(len(V)) * 9
    f = lambda c: np.minimum(s, c); a0 = float(J[X['leftHand'], 0] - J[X['leftUpperArm'], 0]); l0 = float(J[X['leftUpperLeg'], 2] - J[X['leftFoot'], 2]); inarm = q['arm'] > .35; ax = np.abs(V[:, 0]) - J[X['leftUpperArm'], 0]; zz = J[X['leftUpperLeg'], 2]
    if 'torso' in ps or 'neck' in ps or 'head' in ps:
        if 'arms' not in ps and 'hands' not in ps: s = f(-ax - .004 + np.where(V[:, 2] < J[X['leftUpperArm'], 2] - .06, 1, 0))
        if 'legs' not in ps: s = f(V[:, 2] - (zz - .075) - np.maximum(0, np.abs(V[:, 0]) - .012) * .55)
    else:
        if 'arms' in ps or 'hands' in ps:
            if not ('legs' in ps or 'feet' in ps): s = f(ax)
        elif 'legs' in ps or 'feet' in ps: s = f(zz - V[:, 2] + .04)
    ar = arm or ((0, 1) if 'arms' in ps and 'hands' not in ps else (.97, 9) if 'hands' in ps and 'arms' not in ps else None); lg = leg or ((0, 1) if 'legs' in ps and 'feet' not in ps else (.92, 9) if 'feet' in ps and 'legs' not in ps else None); arz = (ax > -.03) & (V[:, 2] > zz + .15)
    if ar: s = np.where(arz, np.minimum(s, np.minimum((ar[1] - t['arm']) * a0, (t['arm'] - ar[0]) * a0 if ar[0] > 0 else 9)), s)
    if lg: lz = V[:, 2] < zz + (.06 if 'torso' not in ps else .02); s = np.where(lz, np.minimum(s, np.minimum((lg[1] - t['leg']) * l0, (t['leg'] - lg[0]) * l0 if lg[0] > 0 else 9)), s)
    nz = J[X['neck'], 2] + (.010 if getattr(b, 'real', False) else 0)
    if 'neck' not in ps and 'head' not in ps:
        d, w = neck or ((.02, .072) if getattr(b, 'real', False) else (.02, .055)); bk = V[:, 1] > J[X['neck'], 1]; r = np.sqrt((V[:, 0] / w) ** 2 + np.where(bk, ((nz + .035 - V[:, 2]) / .035) ** 2, ((nz + .02 - V[:, 2]) / (d + .02)) ** 2)); s = f(np.where(V[:, 2] > nz - d - .05, (r - 1) * min(w, d + .02), 9)); s = f(nz + .045 - V[:, 2])
    elif 'head' not in ps:
        if getattr(b, 'real', False): ch = np.array(marks(b)['chin']); s = f(np.minimum(J[X['head'], 2] + .01, ch[2] - .022 + np.clip(V[:, 1] - ch[1], 0, .2) * .30) - V[:, 2])
        else: s = f(J[X['head'], 2] - .012 - V[:, 2])
    if top is not None: s = f(top - V[:, 2])
    if bottom is not None: s = f(V[:, 2] - bottom)
    if where: s = f(np.asarray(where(V[:, 0], V[:, 1], V[:, 2]), float) * np.ones(len(V)))
    N = _vn(V, F); A = np.concatenate([b.W, N], 1); soft = (.6 if loose >= .3 and not ('feet' in ps or 'hands' in ps) else 0) if soft is None else soft
    if (soft or loose) and not getattr(b, 'real', False): V, F, A, s = _midsub(V, F[(s[F] > -.05).any(1)], A, s)
    V1, F1, A1 = _clip(V, F, A, s); V1, F1, A1 = _isl(V1, F1, A1)
    if not len(F1): raise ValueError('wrap: 残る所がない。top bottom where を見直す')
    N1 = _nz(A1[:, -3:]); W1 = A1[:, :-3]; E = _nbr(F1, len(V1)); ed = np.unique(_edges(F1));
    if getattr(b, 'real', False): N1 = _nz(_blur3(N1, E, 40)); V1 = _lap(_lap(V1, E, .5), E, .5)
    fix = np.ones(len(V1)); fix[ed] = .0; g = float(gap); g_ = g * (1 - .45 * np.clip(W1[:, [i for n_, i in b.jx.items() if 'Arm' in n_ or 'Hand' in n_]].sum(1), 0, 1)) if g > .008 and getattr(b, 'real', False) else np.full(len(V1), g); P = V1 + N1 * g_[:, None]; k = int(24 * loose + .5) if not getattr(b, 'real', False) else 160 if 'feet' in ps and 'legs' not in ps else int(40 + 130 * loose)
    rl_ = getattr(b, 'real', False) and not ('feet' in ps and 'legs' not in ps)
    for i in range(k): P = _lap(P, E, .5 if not rl_ or i % 2 == 0 else -.51, fix)
    P = _rimsm(P, F1, 8 if not getattr(b, 'real', False) else 60)
    if k and getattr(b, 'real', False) and 'feet' in ps and 'legs' not in ps: P = P + _vn(P, F1) * (g * .5 + .002)
    elif k and getattr(b, 'real', False):
        for _ in range(2): _, Nq, dq = b.near(P); P = P + Nq * np.clip(g_ * .95 - dq, 0, .06)[:, None]; P = _lap(P, E, .35, fix)
        _, Nq, dq = b.near(P); P = P + Nq * np.clip(g_ * .7 - dq, 0, .06)[:, None]
    if k and rl_ and 'torso' in ps and loose > .15: P = _drape(b, P, W1, g, min(1., .55 + loose))
    if k and getattr(b, 'real', False): pass
    elif k: P = P + N1 * np.maximum(0, g * .75 - ((P - V1) * N1).sum(1))[:, None]
    if flare: P = P + _nz(N1 * (1, 1, .0)) * np.interp(P[:, 2], *zip(*sorted(flare)))[:, None]
    o = _shell(name, P, F1, W1, b, color, hem, g); _AT[o.name].update(soft=soft, gap=g); b.wear.append(o.name); return o


def _rimsm(P, F, k=8):   # 切り口のがたがたをならす
    e = _edges(F); e = np.concatenate([e, e[:, ::-1]]); c = np.bincount(e[:, 0], minlength=len(P)); ok = (c == 2)[:, None]
    for i in range(k): S = np.zeros_like(P); np.add.at(S, e[:, 0], P[e[:, 1]]); P = P + np.where(ok, S / np.maximum(c, 1)[:, None] - P, 0) * (.55 if i % 2 == 0 else -.4)
    return P


def _midsub(V, F, A, s):   # 細かく割る(布のしわ用)
    F = F[:, :3]; E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); e, i = np.unique(E, axis=0, return_inverse=True); i = i.ravel(); n, m = len(V), len(F); a, b, c = (i[k * m:(k + 1) * m] + n for k in range(3)); x, y, z = F.T; mid = lambda q: np.concatenate([q, (q[e[:, 0]] + q[e[:, 1]]) / 2])
    return mid(V), np.concatenate([np.stack(t, 1) for t in ((x, a, c), (a, y, b), (c, b, z), (a, b, c))]), mid(A), mid(s)


def _layer(Y, T, t, ed, gap):   # 先に着た服より外側へ出す。ed はふちの三角(そこでは判定しない)
    k = 0
    for _ in range(3):
        n = 0
        for i, p in enumerate(Y.tolist()):
            l, q, f, d = t.find_nearest(p, .03)
            if l is None: continue
            q = np.array(q); e = np.array(p) - np.array(l)
            if f in ed and np.linalg.norm(e - q * (e @ q)) > .0015: continue
            d = d if (np.array(p) - np.array(l)) @ q > 0 else -d
            if d < gap: Y[i] = np.array(p) + q * min(gap - d, .012); n += 1
        k += n
        if not n: break
    return Y


def _cloth(a, X0, Xr, t, soft):
    """布の計算: 骨で動かした後の形 X0 から始めて、重さ・伸びにくさ・体とのぶつかりで落ち着かせる。Xr は型紙(元の形)"""
    n = a['n0']; mp = a['mp']; T = a['T']; key = np.round(Xr[:n], 5); _, f, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); R_, X = Xr[f], X0[f].copy(); T = inv[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; m = len(X)
    E = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0); L = np.linalg.norm(R_[E[:, 0]] - R_[E[:, 1]], axis=1); L = L * (1 + .07 * soft); dg = np.bincount(E.ravel(), minlength=m).astype(float); G = X.copy(); pin = np.zeros(m)
    if a.get('pin') is not None: pin[inv[a['pin']]] = 1
    w = 1 - pin; Xp = X.copy(); mg = None; hold = .16 * (1 - soft) + .012; hw = np.maximum(pin, hold)[:, None]; hg = L.mean()
    def near(X):
        Q, N = np.zeros_like(X), np.zeros_like(X)
        for i, p in enumerate(X.tolist()):
            l, k, _, _ = t.find_nearest(p); Q[i] = l; N[i] = k
        d = X - Q; return Q, N, np.linalg.norm(d, axis=1) * np.where((d * N).sum(1) < 0, -1, 1)
    q, N, d = near(X); mg = np.clip(np.minimum(d, .045), a.get('gap', .003) * .95, None); W1, W2 = w[E[:, 0]], w[E[:, 1]]; ws = np.maximum(W1 + W2, 1e-9); st = 26
    for k in range(st):
        v = (X - Xp) * .86; Xp = X.copy(); X = X + (v + np.array([0, 0, -.00055 - .0007 * soft])) * w[:, None]
        for _ in range(5): e = X[E[:, 1]] - X[E[:, 0]]; l = np.linalg.norm(e, axis=1); c = (e * ((l - L) / np.maximum(l, 1e-9) / ws)[:, None]); D = np.zeros_like(X); np.add.at(D, E[:, 0], c * W1[:, None]); np.add.at(D, E[:, 1], -c * W2[:, None]); X = X + D / np.maximum(dg, 1)[:, None] * 1.9
        X = X + (G - X) * hw * (1 if k < st - 1 else .3)
        if k % 5 == 4 or k == st - 1: q, N, d = near(X); b_ = (d < mg) & (d > -.035); X[b_] += N[b_] * np.minimum(mg - d, .008)[b_, None]
    nb = np.concatenate([E, E[:, ::-1]]); X = _lap(X, nb, .35, w); q, N, d = near(X); b_ = (d < mg * .8) & (d > -.035); X[b_] += N[b_] * (mg * .8 - d)[b_, None]
    out = X0.copy(); D = (X - X0[f])[inv]; return X0 + D[mp]


def _shell(name, P, F, W, b, color, hem, g):   # ふちを内側へ折って、厚みを見せる
    ed = _edges(F); N = _vn(P, F); n = len(P); u, inv = np.unique(ed, return_inverse=True); inv = inv.reshape(-1, 2); m = len(u); A = _vn(P, F)[u]; r = P[u] - A * min(g * .9, .006); E = _nbr(F, n); c = np.zeros_like(P); np.add.at(c, E[:, 0], P[E[:, 1]]); cn = np.bincount(E[:, 0], minlength=n)[:, None]; inn = _nz((c / np.maximum(cn, 1) - P)[u]); r2 = r + inn * hem * .5
    V = np.concatenate([P, P[u], r, r2]); Q = []
    for a, d in inv.tolist(): x, y = n + a, n + d; Q += [[y, x, x + m, y + m], [y + m, x + m, x + 2 * m, y + 2 * m]]
    o = _mk(name, V, F.tolist() + Q, color, b, None, np.concatenate([W, W[u], W[u], W[u]])); _AT[name].update(mp=np.concatenate([np.arange(n), u, u, u]), T=F, n0=n); _atlas(o); return o


def _hull(P, c, U, n):   # 切り口の点の、外側をぴんと張った時の半径
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); h = np.max((P - c) @ np.stack([np.cos(a), np.sin(a)]), axis=0); d = (a[:, None] - a[None] + np.pi) % (2 * np.pi) - np.pi; q = np.where(np.abs(d) < 1.35, h[None] / np.maximum(np.cos(d), .05), 9); return q.min(1)


def around(name, b=None, limb='torso', profile=((1.0, .01), (.8, .05)), color='#e8e8ee', pleats=0, depth=.01, style='wave', open=None, hem=None, both=True, n=None, rows=None, close=False, thick=.003, squash=1., twist=0., over=True, soft=None):
    """体のまわりを一周する布。スカート、そで、コート、えり、くつ、よろい、帽子。limb: torso(tは高さm) arm(肩0〜手首1〜) leg(股0〜足首1〜) neck(根元0〜あご1) head(目の高さ0〜頭の上1)。profile=[(t, 体からのすき間m),…] を並べた順に。pleats=ひだの数、depth=ひだの深さ、style=wave box knife。open=(角度, 開く幅の角度) で前開きなど(0=前 90=左)。hem=lambda 角度: 高さの足し引きm。close で終わりをふさぐ"""
    b = _bd(b); J, X = b.J, b.jx; out = []; hcz = J[X['head'], 2] - .02
    for sd in (('L', 'R') if limb in ('arm', 'leg') and both else ('L',)):
        nm = name + ('_' + sd if limb in ('arm', 'leg') and both else ''); sg = 1 if sd == 'L' else -1; pr = np.array(profile, float); nr = rows or max(6, 5 * (len(pr) - 1) + 1); s = np.linspace(0, 1, nr); D = np.linspace(0, 1, len(pr)); T, Gp = _curve(D, pr[:, 0], s) if len(pr) > 2 else np.interp(s, D, pr[:, 0]), _curve(D, pr[:, 1], s) if len(pr) > 2 else np.interp(s, D, pr[:, 1]); na = n or (max(48, int(pleats) * (8 if style != 'wave' else 6)) if limb == 'torso' or pleats else 28); aa = np.linspace(0, 2 * np.pi, na, endpoint=False)
        if open: hw = math.radians(open[1]) / 2; na += 1; aa = math.radians(open[0]) + hw + np.linspace(0, 2 * np.pi - 2 * hw, na)
        def frame(t):   # 中心, 前, 左, 上へ
            if limb == 'torso': return np.array([0, float(np.interp(t, *zip(*sorted((J[X[k], 2], J[X[k], 1]) for k in ('hips', 'spine', 'chest', 'upperChest', 'neck'))))), t]), np.array([0, -1., 0]), np.array([1., 0, 0])
            if limb == 'neck': A, B = J[X['neck']] + (0, 0, -.01), J[X['head']]; d = _nz(B - A); fr = _nz(np.array([0, -1, 0]) - d * -d[1]); return A + (B - A) * t, fr, np.cross(d, fr) * 1.
            if limb == 'head': hc, r = _hc(b); tp = b.V[np.unique(b.F[b.G < 2]), 2].max(); return np.array([0, hc[1], hc[2] - .03 * b.k + (tp - hc[2] + .03 * b.k) * t]), np.array([0, -1., 0]), np.array([1., 0, 0])
            k = ('UpperArm', 'LowerArm', 'Hand') if limb == 'arm' else ('UpperLeg', 'LowerLeg', 'Foot'); P = [J[X['left' + x]] for x in k]; l1, l2 = np.linalg.norm(P[1] - P[0]), np.linalg.norm(P[2] - P[1]); h = l1 / (l1 + l2); d = _nz(P[1] - P[0]) if t < h else _nz(P[2] - P[1]); c = P[0] + (P[1] - P[0]) * (t / h) if t < h else P[1] + (P[2] - P[1]) * ((t - h) / (1 - h)); dd = _nz(P[2] - P[0]); fr = _nz(np.array([0, -1., 0]) + dd * dd[1]); return c, fr, _nz(np.cross(fr, dd))
        lay = []
        for wn in (b.wear + (b.hairs if limb == 'head' else []) if over else []):
            wo = bpy.data.objects.get(wn)
            if not wo: continue
            lm = _AT.get(wn, {}).get('limb')
            if limb in ('torso', 'neck') and lm in ('arm', 'leg') or limb == 'neck' and lm == 'torso': continue
            v = _wv(wo); f = _tris(wo.data); c = v[f].mean(1); xa = J[X['leftUpperArm'], 0] + .01; ar = (np.abs(c[:, 0]) > xa) & (c[:, 2] > J[X['leftUpperLeg'], 2] + .2); lg = c[:, 2] < J[X['leftUpperLeg'], 2] - .02
            f = f[{'torso': ~ar, 'arm': ar & (c[:, 0] > 0), 'leg': lg & (c[:, 0] > 0) if _AT.get(wn, {}).get('limb') != 'torso' else lg & False, 'neck': (np.abs(c[:, 0]) < .075 * b.k) & (c[:, 2] > J[X['neck'], 2] - .03), 'head': c[:, 2] > hcz}[limb]]
            if len(f): lay.append(_BVH.FromPolygons([Vector(p) for p in v.tolist()], f.tolist()))
        key = {'torso': 'noarm', 'neck': 'neck', 'head': 'head'}.get(limb, limb + '_L'); ra = np.linspace(0, 2 * np.pi, 48, endpoint=False); memo = {}
        def ring(t):
            k = round(float(t), 3)
            if k not in memo:
                c, fr, lf = frame(t); q = []; R = .45 if limb == 'torso' else .16 if limb == 'neck' else .3
                for an in ra:
                    d = fr * math.cos(an) + lf * math.sin(an); h, _ = b.hit(c + d * R, -d, key); hs = [np.array(h) - c] if h else []
                    for y in lay:
                        e = y.ray_cast(Vector(c + d * R), Vector(-d))[0]
                        if e is not None and 0 < (np.array(e) - c) @ d < (.15 * b.k if limb == 'head' else 9): hs.append(np.array(e) - c)
                    if hs: e = max(hs, key=lambda e: e @ d); q.append((e @ fr, e @ lf))
                memo[k] = _hull(np.array(q), 0, 0, 72) if len(q) > 5 else None
            return memo[k]
        zh = J[X['hips'], 2] - .03; lim = {'arm': (.04, 1.0), 'leg': (.12, 1.), 'neck': (.0, .75), 'head': (-.1, .97)}.get(limb); hipr = ring(zh) if limb == 'torso' and T.min() < zh else None; V, U, prev = [], [], None; dn = np.zeros(3)
        ln = np.concatenate([[0], np.cumsum(np.hypot(np.diff(T) * (1 if limb in ('torso',) else .4 if limb != 'head' else .15), np.diff(Gp)))]); ln /= max(ln[-1], 1e-9)
        for i, t in enumerate(T):
            c, fr, lf = frame(t); r = ring(float(np.clip(t, *lim)) if lim else max(t, .05)); r = prev if r is None else r
            if hipr is not None and t < zh: r = np.maximum(hipr, r) if r is not None else hipr
            if limb == 'torso' and t < zh and prev is not None and i and T[i] < T[i - 1]: r = np.maximum(r, prev)
            if limb == 'head' and t > .97: r = r * max(0, 1 - (t - .97) * 4)
            if r is None: raise ValueError(f'around: t={t:.2f} の所に体がない')
            prev = r; an = aa + math.radians(twist) * s[i]; rr = np.interp(an % (2 * np.pi), np.linspace(0, 2 * np.pi, 73), np.append(r, r[0])) + Gp[i]
            if pleats:
                ph = an * pleats / (2 * np.pi) % 1; w = np.cos(ph * 2 * np.pi) if style == 'wave' else (np.interp(ph, [0, .12, .5, .62, 1], [-1, 1, 1, -1, -1]) if style == 'box' else np.interp(ph, [0, .85, 1], [-1, 1, -1])); rr = rr + w * _ip(depth, s[i]) * (s[i] if np.ndim(depth) == 0 else 1)
            p = c + (fr * np.cos(an)[:, None] + lf * squash * np.sin(an)[:, None]) * rr[:, None]
            if hem: p[:, 2] += np.array([float(hem(math.degrees(x) % 360)) for x in an]) * s[i] ** 2
            V.append(p); U.append(np.stack([(aa - aa[0]) / (aa[-1] - aa[0] if open else 2 * np.pi), np.full(na, 1 - ln[i])], 1))
        V, U = np.concatenate(V), np.concatenate(U)
        if not open: V = V.reshape(nr, na, 3); V = np.concatenate([V, V[:, :1]], 1).reshape(-1, 3); U = U.reshape(nr, na, 2); U = np.concatenate([U, np.stack([np.ones((nr, 1)), U[:, :1, 1]], 2)], 1).reshape(-1, 2); na += 1
        F = _gridf(nr, na)
        if close: V = np.concatenate([V, V[-na:].mean(0, keepdims=True)]); U = np.concatenate([U, [[.5, 0]]]); F += [[(nr - 1) * na + k, (nr - 1) * na + k + 1, len(V) - 1] for k in range(na - 1)]
        if sg < 0: V = V * (-1, 1, 1)
        w = _skirtw(b, V) if limb == 'torso' and V[:, 2].min() < J[X['spine'], 2] + .02 else 'head' if limb == 'head' else None; sk_ = limb == 'torso' and V[:, 2].min() < J[X['leftUpperLeg'], 2] - .03
        o = _solid(nm, V, F, U, thick, color, b, w, limb=limb); sf = (.45 if (limb == 'torso' and T.min() < zh - .06 or limb == 'arm' and Gp.max() > .015) and not style == 'hard' and thick < .005 else 0) if soft is None else soft; _AT[nm].update(ring=(nr, na) if not open and not close and limb == 'torso' else None, grid=(nr, na) if open and limb == 'torso' and not close and nr > 5 else None, uvw=True, skirt=sk_, soft=sf, n0=len(V), T=np.array([f[:3] for f in F] + [[f[0], f[2], f[3]] for f in F if len(f) > 3]), mp=np.concatenate([np.arange(len(V))] * (2 if thick else 1)), pin=np.arange(na * 2) if limb != 'arm' else np.concatenate([np.arange(na), np.arange((nr - 1) * na, nr * na)]), gap=float(Gp.min()), band=limb == 'torso' and np.ptp(T) < .09 or limb == 'arm' and np.ptp(T) < .12); Tq = _AT[nm]['T']; Tq = Tq[:, ::-1] if ((V - V.mean(0)) * _vn(V, Tq)).sum() < 0 else Tq; _AT[nm]['T'] = Tq; b.wear.append(o.name); out.append(o)
    return out[0] if len(out) == 1 else out


def _gridf(r, c): i, j = np.meshgrid(np.arange(r - 1), np.arange(c - 1), indexing='ij'); a = (i * c + j).ravel(); return np.stack([a, a + 1, a + c + 1, a + c], 1).tolist()


def _solid(name, V, F, U, thick, color, b, w=None, **k):   # 薄い面に厚みを付ける(外向きをそろえる)
    T = np.array([f[:3] for f in F] + [[f[0], f[2], f[3]] for f in F if len(f) > 3]); N = _vn(V, T); key = np.round(V, 5); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); S = np.zeros((inv.max() + 1, 3)); np.add.at(S, inv, N); N = _nz(S[inv]); c = V.mean(0)
    if ((V - c) * N).sum() < 0 and not k.pop('keepn', False): F = [f[::-1] for f in F]; T = T[:, ::-1]; N = -N
    k.pop('keepn', 0)
    if not thick: return _mk(name, V, F, color, b, U, w, **k)
    n = len(V); T2 = inv[T]; T2 = T2[(T2[:, 0] != T2[:, 1]) & (T2[:, 1] != T2[:, 2]) & (T2[:, 0] != T2[:, 2])]; ed = {tuple(e) for e in _edges(T2).tolist()}; Q = []
    for f in F:
        for i in range(len(f)):
            x, y = f[i], f[(i + 1) % len(f)]
            if (int(inv[x]), int(inv[y])) in ed: Q.append([y, x, x + n, y + n])
    W = np.concatenate([w, w]) if isinstance(w, np.ndarray) else w; return _mk(name, np.concatenate([V, V - N * thick]), F + [[x + n for x in f[::-1]] for f in F] + Q, color, b, np.concatenate([U, U]), W, 50., solid=n, **k)


def _skirtw(b, V):   # スカートのすそは、左右の脚になめらかに付いて動く
    I, w = b.mix(V); W = (b.W[I] * w[..., None]).sum(1); X = b.jx; zt = b.J[X['leftUpperLeg'], 2]; k = _sm(zt + .02 - V[:, 2], 0, .22); L = _sm(V[:, 0], -.09, .09); A = np.zeros_like(W); A[:, X['leftUpperLeg']] = L * .8; A[:, X['rightUpperLeg']] = (1 - L) * .8; A[:, X['hips']] = .2; up = V[:, 2] > zt + .1; B = np.zeros_like(W); B[:, X['hips']] = 1; e = _sm(zt + .12 - V[:, 2], 0, .1)[:, None]; W = W * (1 - e) + B * e; return W * (1 - k[:, None]) + A * k[:, None]


def shoe(name='くつ', b=None, color='#3a2a24', sole='#2a2422', gap=.006, height=.0, thick=.016, heel=0., toe=.0, laces=0, lace='#ffffff'):
    """足の形に合わせたくつ(左右)。height=足首より上への高さm(ブーツは .1〜)、thick=底の厚み、heel=かかとの高さm、toe=つま先をのばすm。sole=底の色(None で底なし)"""
    b = _bd(b); out = []; s = b.k; J = b.J; X = b.jx
    for sd, sg in (('left', 1), ('right', -1)):
        w = b.W[:, X[sd + 'Foot']] + b.W[:, X[sd + 'Toes']] + b.W[:, X[sd + 'LowerLeg']]; an = J[X[sd + 'Foot']]; zt = an[2] + .012 * s + height; P = b.V[(w > .5) & (b.V[:, 2] < zt)]; y0, y1 = P[:, 1].max(), P[:, 1].min(); ys = y0 + (y1 - y0) * (1 - np.cos(np.linspace(.12, np.pi - .10, 22))) / 2; R_ = []; na = 28; th = np.linspace(0, 2 * np.pi, na, endpoint=False)
        for i, y in enumerate(ys):
            q = P[np.abs(P[:, 1] - y) < .013 * s][:, [0, 2]]; q = q if len(q) > 5 else P[np.argsort(np.abs(P[:, 1] - y))[:12]][:, [0, 2]]; c = np.array([(q[:, 0].min() + q[:, 0].max()) / 2, min(.035 * s, (q[:, 1].max()) * .5)]); r = np.interp(th, np.linspace(0, 2 * np.pi, 73), np.append(_hull(q, c, 0, 72), 0) if False else (lambda h: np.append(h, h[0]))(_hull(q, c, 0, 72))) + gap; R_.append(np.stack([c[0] + np.cos(th) * r, np.full(na, y), np.maximum(c[1] + np.sin(th) * r, .001)], 1))
        G = np.array(R_)
        for _ in range(3): G[1:-1] = G[1:-1] * .5 + (G[:-2] + G[2:]) * .25; G = G * .5 + (np.roll(G, 1, 1) + np.roll(G, -1, 1)) * .25
        G[..., 2] = np.maximum(G[..., 2], .001); e0, e1 = G[0].mean(0) + (0, gap + .004 * s, 0), G[-1].mean(0) - (0, gap + .004 * s + toe, 0)
        def cap(A, e, f): return [e + (A - e) * k + (0, f * (1 - k * k) ** .5 * 0, 0) for k in ()]
        A0 = [e0 + (G[0] - e0) * (k, 0, k) + (0, 0, 0) for k in (.35, .75)]; A1 = [e1 + (G[-1] - e1) * (k, 1 - k2, k) for k, k2 in ((.92, .45), (.62, .85))]; G = np.concatenate([np.array(A0) if len(A0) else G[:0], G, np.array(A1)]); G[..., 2] = np.maximum(G[..., 2], .001)
        lift = heel * _sm(G[..., 1], y1 + (y0 - y1) * .35, y1 + (y0 - y1) * .8) if heel else 0 * G[..., 0]; nr = len(G); V = np.concatenate([G.reshape(-1, 3), [G[0].mean(0), G[-1].mean(0)]]); F = [[r * na + k, r * na + (k + 1) % na, (r + 1) * na + (k + 1) % na, (r + 1) * na + k] for r in range(nr - 1) for k in range(na)] + [[(k + 1) % na, k, nr * na] for k in range(na)] + [[(nr - 1) * na + k, (nr - 1) * na + (k + 1) % na, nr * na + 1] for k in range(na)]
        T = np.array([f[:3] for f in F]); F = [f[::-1] for f in F] if ((V - V.mean(0)) * _vn(V, T)).sum() < 0 else F; W = np.zeros((len(V), len(b.jn))); t = _sm(J[X[sd + 'Toes']][1] - V[:, 1], -.012, .012); u = _sm(V[:, 2], an[2], an[2] + .06 * s); W[:, X[sd + 'Toes']] = t; W[:, X[sd + 'Foot']] = (1 - t) * (1 - u); W[:, X[sd + 'LowerLeg']] = (1 - t) * u; U = np.stack([V[:, 0] * 3 % 1, V[:, 2] * 3 % 1], 1)
        nm = name + ('_L' if sg > 0 else '_R'); o = _mk(nm, V, F, color, b, None, W, 180.); b.wear.append(nm); out.append(o)
        if sole:   # 底
            ring = np.concatenate([G[:, :, :2][:, [int(np.argmin(np.abs(th - a)))], :].reshape(-1, 2) for a in (0, np.pi)]); c = ring.mean(0); an_ = np.linspace(0, 2 * np.pi, 40, endpoint=False); low = G[G[..., 2] < .03 * s][:, :2]; a_ = np.stack([np.cos(an_), np.sin(an_)], 1); pt = np.array([low[(low @ d).argmax()] for d in a_]); pt = np.unique(np.round(pt, 5), axis=0); o_ = pt.mean(0); pt = pt[np.argsort(np.arctan2(pt[:, 1] - o_[1], pt[:, 0] - o_[0]))]; pt = _spl(pt, 44, True); pt = o_ + (pt - o_) * 1.03; m = len(pt); L = [(1.0, -thick), (1.02, -thick * .5), (1.02, .006 * s), (.985, .010 * s)]; Q = np.concatenate([np.concatenate([o_ + (pt - o_) * k, np.full((m, 1), z)], 1) for k, z in L]); FF = [[r * m + k, r * m + (k + 1) % m, (r + 1) * m + (k + 1) % m, (r + 1) * m + k] for r in range(3) for k in range(m)] + [list(range(m))[::-1]] + [[3 * m + k for k in range(m)]]; W2 = np.zeros((len(Q), len(b.jn))); t = _sm(J[X[sd + 'Toes']][1] - Q[:, 1], -.012, .012); W2[:, X[sd + 'Toes']] = t; W2[:, X[sd + 'Foot']] = 1 - t
            if heel: Q[:m, 2] -= heel * _sm(Q[:m, 1], y1 + (y0 - y1) * .55, y1 + (y0 - y1) * .72)
            out.append(_mk(nm + '底', Q, FF, sole, b, None, W2, 40.))
    if laces:
        for sd, sg in (('L', 1), ('R', -1)): a, t = J[X['leftFoot']] * (sg, 1, 1), J[X['leftToes']] * (sg, 1, 1); out += [band(name + 'ひも%s%d' % (sd, i), [(a[0] + (t[0] - a[0]) * k + x * .024 * s, a[1] + (t[1] - a[1]) * k, a[2] + (.10 if x == 0 else .08) * s) for x in (-1, 0, 1)], .0065 * s, lace, on=get(name + '_' + sd), thick=.003, bone='leftFoot' if sg > 0 else 'rightFoot') for i, k in enumerate(np.linspace(.36, .84, int(laces)))]
    return out


def _over(b, objs, cloth, gap=.006):   # えりなどを、服の表面より外に出す
    v = _wv(cloth); f = _tris(cloth.data); t = _BVH.FromPolygons([Vector(p) for p in v.tolist()], f.tolist())
    for o in objs if isinstance(objs, list) else [objs]:
        a = _AT.get(o.name, {}); X = _wv(o); mp = a.get('mp'); mp = np.concatenate([np.arange(a['solid'])] * 2) if mp is None and a.get('solid') and 2 * a['solid'] == len(X) else mp; a = {**a, 'n0': a.get('n0', a.get('solid', len(X)))}; n0 = a.get('n0', len(X)) if mp is not None else len(X); D = np.zeros((n0, 3))
        for _ in range(3):
            for i, p in enumerate((X[:n0] + D).tolist()):
                l, n, k, d = t.find_nearest(Vector(p), .06)
                if l is None: continue
                n = np.array(n); q = np.array(b.near(np.array([p]))[1][0]); n = n if n @ q > 0 else -n; e = np.array(p) - np.array(l); d = e @ n
                if np.linalg.norm(e - n * d) > .004: continue
                if d < gap: D[i] += n * min(gap - d, .03)
        T = a.get('T', _tris(o.data)); T = T[(np.asarray(T)[:, :3] < n0).all(1)]
        if T is not None:
            E = _nbr(np.asarray(T)[:, :3], n0); m = np.linalg.norm(D, axis=1); 
            for _ in range(14): D2 = _blur3(D, E, 1); D = np.where((np.linalg.norm(D2, axis=1) > m)[:, None], D2, D)
            D = _blur3(D, E, 2)
        X = X + (D[mp] if mp is not None else D); o.data.vertices.foreach_set('co', (X - np.array(o.location)).astype(np.float32).ravel()); o.data.update()


def band(name, points, width=.02, color='#444444', b=None, on=None, lift=.003, thick=.0015, close=False, n=None, sym=False, bone=None, face_on=False):
    """表面にぴったりはう帯。ベルト、ふちどり、ボタンの列、リボンのひも。points は通る点(m)。on=服の物 を渡すとその上をはう。width は数か (始め,…,終わり)"""
    b = _bd(b); out = []; P0 = np.array([_pt(b, p) for p in points]); n = n or max(8, len(P0) * 6)
    if on is not None: o = get(on if not isinstance(on, (list, tuple)) else on[0]); V, F = _wv(o), _tris(o.data); t = _BVH.FromPolygons([Vector(p) for p in V.tolist()], F.tolist())
    else: t = b.tree('head' if face_on else 'all')
    for sg in ((1, -1) if sym else (1,)):
        P = _spl(P0 * (sg, 1, 1), n, close); N = np.zeros_like(P)
        for i, p in enumerate(P.tolist()): l, m, _, _ = t.find_nearest(Vector(p)); P[i] = l; N[i] = m
        c = P.mean(0)
        for _ in range(2): P[1:-1] = P[1:-1] * .5 + (P[:-2] + P[2:]) * .25; N[1:-1] = _nz(N[1:-1] * .5 + (N[:-2] + N[2:]) * .25)
        T = _nz(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if close else _nz(np.gradient(P, axis=0)); S = _nz(np.cross(N, T)); w = _ip(width, np.linspace(0, 1, n))[:, None] / 2; m = 3; R = []
        for k in range(m): R.append(P + S * w * (k - 1) + N * lift)
        G = np.stack(R, 1); q = G.reshape(-1, 3)
        for i, p in enumerate(q.tolist()):
            l, mm, _, d = t.find_nearest(Vector(p)); e = np.array(p) - np.array(l)
            if e @ np.array(mm) < lift: q[i] = np.array(l) + np.array(mm) * lift
        U = np.stack([np.repeat(np.linspace(0, 1, n), m), np.tile(np.linspace(0, 1, m), n)], 1); r = n
        if close: q = np.concatenate([q, q[:m]]); U = np.concatenate([U, np.stack([np.ones(m), np.linspace(0, 1, m)], 1)]); r += 1
        F = _gridf(r, m); a = np.cross(q[1] - q[0], q[m] - q[0]) @ N[0]
        if a < 0: F = [f[::-1] for f in F]
        o = _solid(name + ('' if not sym else '_L' if sg > 0 else '_R'), q, F, U, thick, color, b, bone, keepn=True, face=face_on); out.append(o)
    return out if sym else out[0]


def button(name, points, r=.007, color='#f0e6d0', on=None, b=None, n=None, sym=False, thick=.5):
    """ボタン、びょう、丸い飾りを、表面の向きに合わせて置く。points を2点と n にすると、その間に等間隔"""
    b = _bd(b); P = np.array([_pt(b, p) for p in points]); P = _spl(P, n) if n else P; P = np.concatenate([P, P * (-1, 1, 1)]) if sym else P
    if on is not None: o = get(on if not isinstance(on, (list, tuple)) else on[0]); t = _BVH.FromPolygons([Vector(p) for p in _wv(o).tolist()], _tris(o.data).tolist())
    else: t = b.tree('all')
    V, F = [], []; an = np.linspace(0, 2 * np.pi, 14, endpoint=False)
    for p in P.tolist():
        l, m, _, _ = t.find_nearest(Vector(p)); l, m = np.array(l), np.array(m); u = _nz(np.cross(m, (.1, .2, 1))); v = np.cross(m, u); o0 = len(V) and sum(len(x) for x in V)
        rg = [l + m * r * h + (u * np.cos(an)[:, None] + v * np.sin(an)[:, None]) * r * k for k, h in ((1, -.3), (1, .55 * thick), (.8, thick), (.55, thick * .8))]; V.append(np.concatenate(rg + [l[None] + m * r * thick * .8]))
        for i in range(3): F += [[o0 + i * 14 + q, o0 + i * 14 + (q + 1) % 14, o0 + (i + 1) * 14 + (q + 1) % 14, o0 + (i + 1) * 14 + q] for q in range(14)]
        F += [[o0 + 42 + q, o0 + 42 + (q + 1) % 14, o0 + 56] for q in range(14)]
    return _mk(name, np.concatenate(V), F, color, b, None, None, 45.)


def sheet(name, grid, color='#e8e8ee', thick=.003, detail=5, b=None, bone=None, sym=False, attach=True):
    """点の格子 [[(x,y,z),…],…] を、なめらかな1枚の面にする。えり、マント、リボン、羽、耳、よろいの板、飾り。行と列は2つ以上"""
    G = np.array(grid, float); r, c = G.shape[:2]; A = np.stack([_spl(G[i], (c - 1) * detail + 1) for i in range(r)]) if c > 2 else np.stack([_spl(G[i], detail + 1) for i in range(r)]); A = np.stack([_spl(A[:, j], (r - 1) * detail + 1) for j in range(A.shape[1])], 1); nr, nc = A.shape[:2]; u, v = np.meshgrid(np.linspace(0, 1, nc), np.linspace(1, 0, nr)); U = np.stack([u, v], 2).reshape(-1, 2); bb = _bd(b) if _BD and attach else None; o = []
    for sg in ((1, -1) if sym else (1,)): V = A.reshape(-1, 3) * (sg, 1, 1); F = _gridf(nr, nc); o.append(_solid(name + ('' if not sym else '_L' if sg > 0 else '_R'), V, F if sg > 0 else [f[::-1] for f in F], U, thick, color, bb, bone if not (sg < 0 and isinstance(bone, str) and bone[:4] == 'left') else 'right' + bone[4:], keepn=True))
    return o if sym else o[0]


def loft(name, sections, color='#e8e8ee', sides=24, smooth=4, b=None, bone=None, sym=False, attach=True):
    """輪を並べてつなぐ。sections=[((x,y,z),(横半径,前後半径),(rx,ry,rz)度),…]。輪は水平が基準。くつ、角、しっぽ、武器の柄、耳、つぼみ"""
    C = np.array([s[0] for s in sections], float); R = np.array([s[1] if np.ndim(s[1]) else (s[1], s[1]) for s in sections], float); T = np.array([s[2] if len(s) > 2 else (0, 0, 0) for s in sections], float); m = (len(C) - 1) * smooth + 1; q = np.linspace(0, len(C) - 1, m); K = np.concatenate([C, R, T], 1); i = np.clip(q.astype(int), 0, len(C) - 2); t = (q - i)[:, None]; g = lambda k: K[np.clip(i + k, 0, len(C) - 1)]; a, x, y, d = g(-1), g(0), g(1), g(2); K = .5 * (2 * x + (y - a) * t + (2 * a - 5 * x + 4 * y - d) * t * t + (3 * x - a - 3 * y + d) * t ** 3) if len(C) > 2 else x + (y - x) * t
    an = np.linspace(0, 2 * np.pi, sides + 1); V = []
    for k in K: M = np.array(Euler([math.radians(x) for x in k[5:8]]).to_matrix()); p = np.stack([np.sin(an) * max(k[3], 1e-4), -np.cos(an) * max(k[4], 1e-4), 0 * an], 1); V.append(p @ M.T + k[:3])
    V = np.concatenate(V); n = sides + 1; U = np.stack([np.tile(np.linspace(0, 1, n), m), np.repeat(np.linspace(1, 0, m), n)], 1); F = _gridf(m, n); V = np.concatenate([V, V[:n - 1].mean(0, keepdims=True), V[-n:-1].mean(0, keepdims=True)]); U = np.concatenate([U, [[.5, 1], [.5, 0]]]); L = len(V); F += [[k + 1, k, L - 2] for k in range(n - 1)] + [[(m - 1) * n + k, (m - 1) * n + k + 1, L - 1] for k in range(n - 1)]; bb = _bd(b) if _BD and attach else None; o = []
    for sg in ((1, -1) if sym else (1,)):
        o.append(_solid(name + ('' if not sym else '_L' if sg > 0 else '_R'), V * (sg, 1, 1), F if sg > 0 else [f[::-1] for f in F], U, 0, color, bb, bone if not (sg < 0 and isinstance(bone, str) and bone[:4] == 'left') else 'right' + bone[4:]))
        if bb: bb.wear.append(o[-1].name)
    return o if sym else o[0]


# ---- 髪 ----
def scalp(az, el, b=None):
    """頭の表面の場所と外向き。az: 0=前 90=左 180=後ろ、el: 0=耳の高さ 90=てっぺん"""
    b = _bd(b); c, r = _hc(b); a, e = math.radians(az), math.radians(el); d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)]); h, n = b.hit(c + d * .4 * b.k, -d, 'head'); return (np.array(h) if h else c + d * r), d


def _hr(b):   # 頭の丸み: 横・前後・上の半径
    if 'hr' not in b.c:
        hc = _hc(b)[0]; k = b.k; g = lambda d: (lambda h: np.linalg.norm(np.array(h) - hc) if h else .1 * k)(b.hit(hc + np.array(d, float) * .4 * k, -np.array(d, float), 'head')[0]); b.c['hr'] = (g((1, 0, 0)), g((0, -1, 0)), g((0, 1, 0)), g((0, 0, 1)))
    return b.c['hr']


def _flow(b, L):
    """毛束の通り道。頭の丸みに沿って下り、いちばん広い所を過ぎたら首の方へ少しすぼまり、肩や背中に乗って落ちる"""
    k = b.k; ln = L.get('len', .2); n = int(L.get('n', 0)) or int(np.clip(ln / k / .017, 10, 26)); hc = _hc(b)[0]; rx, rf, rb, rz = _hr(b); lift = L.get('lift', .006) * k + .002 * k; az = math.radians((L.get('az', 0) + 180) % 360 - 180); el = math.radians(min(L.get('el', 60), 88)); ga = L.get('gather', .5); pt = L.get('part'); tn = math.radians(L.get('turn', 0)); rise = L.get('rise', 0)
    zn = -.125 * k   # 首の高さ
    def at(a, u, up):   # u: 上半分では てっぺんからの角度、下では高さ
        y = rf if math.cos(a) > 0 else rb; l = lift * min(1, up)
        if u <= math.pi / 2: q, z = math.sin(u) ** .92, (rz + l + .010 * k) * math.cos(u)
        else: z = -(u - math.pi / 2) * .1 * k; t = min(1, z / zn); q = 1 - ga * .42 * t * t * (3 - 2 * t)
        return hc + np.array([math.sin(a) * (rx + l) * q, -math.cos(a) * (y + l) * q, z])
    u = math.pi / 2 - el; ds = ln / (n - 1); P = [at(az, u, .3)]; a = az
    if pt is not None and abs(az) < 1.75: x0 = P[0][0] - pt * .001 * k; tn += math.radians(52) * np.sign(x0 or 1) * _sm(1.75 - abs(az), 0, .9) * (1 if abs(x0) > .004 * k else .7)
    for i in range(1, n * 6):
        s = i / (n * 6 - 1); d = ds * (n - 1) / (n * 6 - 1); dv = math.cos(tn * (1 - s) ** 1.5); dh = math.sin(tn * (1 - s) ** 1.5) + L.get('side', 0) * s; r = max(.03 * k, rx * (math.sin(u) if u < math.pi / 2 else 1)); a += dh * d / r; u += dv * d / ((rz + rx) / 2 if u < math.pi / 2 else .1 * k); P.append(at(a, u, .3 + s * 6))
    P = _spl(np.array(P)[::6], n); s = np.linspace(0, 1, n)[:, None]; m = min(ln, .26 * k); h = P - hc; h[:, 2] = 0; h = _nz(h + 1e-9)
    if rise: _, nr = scalp(math.degrees(az), math.degrees(el), b); q = np.clip(rise, 0, 1) * (1 - .35 * s ** 2); st = P[0] + _nz(nr * .8 + np.array([0, 0, .15]) + _nz(P[-1] - P[0]) * .35) * ln * s; P = P * (1 - q) + st * q
    c = L.get('curl', 0); o = L.get('out', 0); P = P + h * m * (o * 1.1 - c * .9) * s ** 2.6 + np.array([0, 0, 1]) * m * (abs(o) * .30 + abs(c) * .22) * s ** 3
    T = _nz(np.gradient(P, axis=0)); S = _nz(np.cross(T, h)); P = P + S * L.get('bow', 0) * m * (s ** 2.2)   # 毛先のしなり
    w = L.get('wave', 0)
    if w: f = L.get('waves', 3); e = s * f * 2 * np.pi + L.get('phase', 0); P = P + (S * np.sin(e) + h * .5 * np.cos(e)) * w * _sm(s, .1, .6)
    t = b.tree('noarm'); g = np.minimum(1, .3 + 3 * s[:, 0]) * lift; zs = b.J[b.jx['head'], 2] - .03 * k; ra = math.degrees(az)
    for _ in range(3):   # 体と顔にめりこまない
        for i in range(1, n):
            p = P[i]; l, q, _, dd = t.find_nearest(Vector(p))
            if l is None: continue
            l, q = np.array(l), np.array(q); e = p - l; dist = dd if e @ q > 0 else -dd
            if dist < g[i]:
                if p[2] < zs and q[2] > .45: f = -1 if P[0][1] < hc[1] - .02 * k and abs(ra) < 100 else 1; P[i] = p + np.array([0, f * .012 * k, .0]) + q * (g[i] - dist) * .6   # 肩の上は前か後ろへ
                else: P[i] = l + q * g[i]
        P[1:-1] = P[1:-1] * .4 + (P[:-2] + P[2:]) * .3
    if abs(ra) > 55 and not L.get('side') and pt is None or abs(ra) > 75: sg = np.sign(az); q = (P[:, 1] < hc[1] - .01 * k) & (P[:, 2] < hc[2]); P[q, 0] = sg * np.maximum(P[q, 0] * sg, .080 * k if not getattr(b, 'real', False) else rx * 1.0)
    return P


def _offeye(b, P, w, r):   # 前髪が目にかからないようにする。短い束は上まぶたの上で止め、長い束は目の外を通す
    if not hasattr(b, 'eyebox') or b.eyebox[0] is not b.V: 
        if getattr(b, 'real', False): q = [(b.eyes_[s][0], b.eyes_[s][1] * 1.30, b.eyes_[s][1] * .62) for s in 'LR']
        else: f = np.unique(b.F[b.G == 3]); f = f if len(f) else np.unique(b.F[b.G == 2]); v = b.V[f]; q = [((v[k].min(0) + v[k].max(0)) / 2, np.ptp(v[k][:, 0]) * .62, np.ptp(v[k][:, 2]) * .52) for k in (v[:, 0] > 0, v[:, 0] < 0)]
        b.eyebox = (b.V, q)
    k = b.k
    for c, ew, eh in b.eyebox[1]:
        top = c[2] + eh * 1.02 + r.uniform(0, .006) * k; on = (np.abs(P[:, 0] - c[0]) < ew + w * .6) & (P[:, 2] < top) & (P[:, 2] > c[2] - eh * 1.1) & (P[:, 1] < c[1] + .012 * k)
        if not on.any(): continue
        i = int(np.argmax(on))
        if P[-1, 2] < c[2] - eh * 3.2 and i > 0:   # 長い束: 外へよける
            sg = np.sign(c[0]); need = max(0., float(np.max((abs(c[0]) + ew + w - P[on, 0] * sg)))); 
            if need > .020 * k: i_ = max(3, i); d = np.linspace(0, i_, len(P)); P = np.stack([np.interp(d, np.arange(len(P)), P[:, j]) for j in range(3)], 1); continue
            t = _sm(top + .055 * k - P[:, 2], 0, .055 * k); P = P + np.stack([sg * need * t, .35 * need * t, 0 * t], 1); continue
        if i < 2: continue
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); f = np.clip((P[i - 1, 2] - top) / max(P[i - 1, 2] - P[i, 2], 1e-6), 0, 1); e = d[i - 1] + (d[i] - d[i - 1]) * f; P = np.stack([np.interp(np.linspace(0, e, len(P)), d, P[:, j]) for j in range(3)], 1)
    return P


def _expand(L):   # n本ぶんの指定 (az=(−60,60), num=9) を1本ずつに
    k = int(L.get('num', 1))
    if k < 2 and 'points' not in L: return [{a: (v[0] if isinstance(v, (tuple, list)) and a not in ('width', 'thick') else v) for a, v in L.items()}]
    out = []; r = _RNG(int(L.get('seed', 1)) + k); j = L.get('jitter', .12); mix = L.get('mix', .45)
    for i in range(k):
        t = i / (k - 1) if k > 1 else .5; q = {}
        for a, v in L.items():
            if a in ('num', 'seed', 'jitter', 'points', 'mix', 'stray'): continue
            q[a] = float(_ip(v, t)) if isinstance(v, (tuple, list)) and a not in ('width', 'thick') else v
        u = r.uniform(-1, 1, 6); st = abs(L['az'][-1] - L['az'][0]) / max(k - 1, 1) if isinstance(L.get('az'), (tuple, list)) else 0; st = min(st, 14.); ln = q.get('len', .2)
        if j: q['az'] = q.get('az', 0) + u[0] * st * j * 2; q['len'] = ln * (1 + u[1] * j); q['turn'] = q.get('turn', 0) + u[2] * 25 * j; q['phase'] = q.get('phase', 0) + u[3] * 3
        if 'points' in L: q['points'] = L['points']; out.append(q); continue
        big = 1 + mix * (.55 if i % 2 else -.35) + mix * u[4] * .3; q['wscale'] = big; q.setdefault('bow', (.16 if ((q.get('az', 0) + 180) % 360 - 180) * (1 if i % 5 else -1) < 0 else -.16) * (.6 + .5 * abs(u[5]))); out.append(q)
        # 太い束には、枝分かれした先と、細い毛を足す
        if mix and big > 1: out.append({**q, 'wscale': big * .55, 'len': ln * (.86 + .06 * u[3]), 'turn': q['turn'] + (5 if u[2] > 0 else -5), 'lift': q.get('lift', .006) + .003, 'bow': q['bow'] * 1.5})
        if L.get('stray', .2) and i % max(1, round(1 / L.get('stray', .2))) == 0: out.append({**q, 'az': q['az'] + st * .45, 'wscale': .3, 'len': ln * (.93 + .06 * u[1]), 'lift': q.get('lift', .006) + .005, 'bow': q['bow'] * 2.2 + u[0] * .1})
    return out


def hair(name, b=None, locks=(), color='#6b4a3a', tip=None, inner=None, shine='#ffffff70', ring=None, width=.03, thick=.35, cap=True, line=None, bone='head', part=None):
    """毛束を1本ずつ作る。locks は dict の並び。頭から生やす: dict(az=向き, el=高さ, len=長さm, width=幅, turn=流れる向きの曲げ度, lift=頭から浮かす, rise=根元の立ち上がり, out=毛先を外へ, curl=巻き, wave=うねり幅m, waves=回数, drop=重さ, side=横へ流す, thick=厚み)。num=本数 と (始め,…,終わり) の値で、並べて一度に。points=[(x,y,z),…] で通り道を直接書ける。width は (根元,中,先) も可"""
    b = _bd(b); hc = _hc(b)[0]; VV, FF, UU, IN = [], [], [], []; RP = []; off = 0; r = _RNG(len(name) + 3); LL = [q for L in locks for q in _expand({**({} if part is None or 'points' in L else {'part': part}), **dict(L)})]
    if not LL and not cap: raise ValueError('locks が空')
    if getattr(b, 'real', False):   # 頭の大きさに合わせる
        for L in LL:
            for a in ('len', 'wave'):
                if a in L: L[a] = L[a] * (b.k if L['len' if 'len' in L else a] < .3 else .92)
    for L in LL:
        if 'points' in L: Pp = np.array([_pt(b, p) for p in L['points']]); ln = np.linalg.norm(np.diff(Pp, axis=0), axis=1).sum(); P = _spl(Pp, int(L.get('n', 0)) or int(np.clip(ln / b.k / .018, 8, 30)))
        else: P = _flow(b, L)
        if not getattr(b, 'real', False) and not L.get('cover') and 'points' not in L: P = _offeye(b, P, float(np.max(width)) * .28, r)
        n = len(P); s = np.linspace(0, 1, n); T = _nz(np.gradient(P, axis=0)); ax = np.tile(hc, (n, 1)); ax[:, 2] = np.minimum(P[:, 2], hc[2]); O = P - ax; bad = np.linalg.norm(O, axis=1) < .01; O[bad] = (0, 0, 1); O = _nz(O); O = _nz(O - T * (O * T).sum(1, keepdims=True))
        for _ in range(3): O[1:-1] = _nz(O[1:-1] * .5 + (O[:-2] + O[2:]) * .25)
        O = _nz(O - T * (O * T).sum(1, keepdims=True)); S = np.cross(T, O); tw = np.radians(_ip(L.get('twist', 0), s))[:, None]; O, S = O * np.cos(tw) + S * np.sin(tw), S * np.cos(tw) - O * np.sin(tw); wv = L.get('width', width); th = L.get('thick', thick)
        w = (_ip(wv, s) if np.ndim(wv) else wv * np.interp(s, [0, .12, .3, .5, .65, .78, .88, .95, 1], [.55, .8, .98, 1, .93, .74, .48, .24, 0.])) / 2; w = np.maximum(w, .0004) * (1 if L.get('raw') else 1); t = w * (_ip(th, s) if np.ndim(th) else th)
        w = w * L.get('wscale', 1); t = t * L.get('wscale', 1) ** .5
        if getattr(b, 'real', False): RP.append((P, w, th, bool(L.get('cover')) or 'points' in L)); continue
        X = np.array([-1, -.5, 0, .5, 1, 0]); Y = np.array([-.2, .72, 1., .72, -.2, -.4]); m = 7; ix = [0, 1, 2, 3, 4, 5, 0]
        V = P[:, None] + S[:, None] * (X[ix] * w[:, None])[..., None] + O[:, None] * (Y[ix] * t[:, None])[..., None]; V = V.reshape(-1, 3); u0 = float(r.uniform(0, 1)); uw = float(np.max(w)) * 2 / (.12 * b.k); uu = u0 + np.array([0, .25, .5, .75, 1, .5, 0]) * uw; UU.append(np.stack([np.tile(uu, n), V[:, 2]], 1)); F = np.array(_gridf(n, m)); a = np.cross(V[1] - V[0], V[m] - V[0]) @ O[0]
        k = np.tile(np.arange(m - 1), n - 1); dk = bool(L.get('under', L.get('el', 60) < 22 and 'points' not in L)); IN += [2 if x >= 4 and inner else 1 if dk else 0 for x in k]; F = F[:, ::-1] if a < 0 else F; FF += (F + off).tolist(); VV.append(V); off += len(V)
    if getattr(b, 'real', False): return _real_hair(name, b, RP, color, bone)
    if cap:
        def hl(x, y, z): d = np.stack([x, y, z], -1) - hc; az = np.degrees(np.arctan2(np.abs(d[..., 0]), -d[..., 1])); el = np.degrees(np.arctan2(d[..., 2], np.hypot(d[..., 0], d[..., 1]))); return np.minimum((_hr(b)[0] + .006 * b.k - np.abs(x)), (el - (np.interp(az, [0, 35, 62, 85, 105, 130, 180], [38, 33, 14, 8, -8, -34, -42]) if line is None else np.interp(np.degrees(np.arctan2(d[..., 0], -d[..., 1])), *zip(*sorted(line))))) * .0017)
        q = _parts(b)['head'] > .3; F = b.F[(b.G < 2) & q[b.F].all(1)]; N = _vn(b.V, F); V, F, A = _clip(b.V, F, N, hl(*b.V.T)); V = V + _nz(A) * .0025 * b.k; an = np.arctan2(V[:, 0] - hc[0], V[:, 1] - hc[1]); UU.append(np.stack([an * .1 / .12 * b.k, V[:, 2]], 1)); VV.append(V); FF += (F + off).tolist(); IN += [0] * len(F)
    V, U = np.concatenate(VV), np.concatenate(UU); zt, zb = V[:, 2].max(), min(V[:, 2].min(), V[:, 2].max() - .16 * b.k); U[:, 1] = (U[:, 1] - zb) / (zt - zb) * .98 + .01; H = 512; WW = 512; C = _hex(color); tp = _hex(tip) if tip else C * np.array([1.03, 1.0, 1.02]); y = np.linspace(0, 1, H)[:, None, None]; x = (np.arange(WW) + .5) / WW; hz = zb + (zt - zb) * (np.arange(H) + .5) / H
    I = tp + (C - tp) * _sm(y, .02, .62 if tip else .3); I = np.repeat(I, WW, 1); rr = _RNG(5); st = np.zeros(WW)
    for f, a in ((7, .5), (13, .5), (29, .45), (53, .35)): st += a * np.sin(2 * np.pi * (f * x + rr.uniform())) * (.6 + .4 * np.sin(2 * np.pi * (2 * x + rr.uniform())))
    I = I * (1 - .11 * np.clip(st - .35, 0, 1)[None, :, None] * 1.6) + .045 * np.clip(-st - .5, 0, 1)[None, :, None]; I *= (1 - .10 * _sm(y, .93, 1.0)) if False else 1
    if shine and SCENE.get('look') not in ('real', 'cg'):
        q = _hx(shine); z0 = ring if ring is not None else hc[2] + .052 * b.k; jag = sum(a * np.abs(((f * x + rr.uniform()) % 1) * 2 - 1) for f, a in ((9, .010), (17, .007), (31, .004))) * b.k; gp = np.clip(.55 + sum(a * np.sin(2 * np.pi * (f * x + rr.uniform())) for f, a in ((3, .5), (5, .4), (11, .35))), 0, 1); up, lo = z0 + (.004 * b.k + jag * .5) * gp, z0 - (.003 * b.k + jag * .8) * gp; dz = (zt - zb) / H * 1.2; al = (gp > .06)[None] * np.clip((up[None] - hz[:, None]) / dz, 0, 1) * np.clip((hz[:, None] - lo[None]) / dz, 0, 1) * q[3]; I = I + (np.minimum(1, (C * .45 + q[:3] * .75)) - I) * al[..., None]
    lum = C.mean(); dkc = np.clip(np.array([.87, .81, .86]) + (.0 if lum > .3 else .05), 0, 1); mt = [_tm('toonh_' + name, np.clip(I, 0, 1)), _tm('toonh_' + name + '_影', np.clip(I * dkc, 0, 1))]
    if inner: J = I * 0 + _hex(inner); mt.append(_tm('toonh_' + name + '_内', np.clip(J * (I / np.maximum(C, .05)).clip(.8, 1.0), 0, 1)))
    if bone == 'head': W = np.zeros((len(V), len(b.jn))); nz = b.J[b.jx['neck'], 2]; k = _sm(nz + .03 - V[:, 2], 0, .3) * .65; W[:, b.jx['head']] = 1 - k; W[:, b.jx['upperChest' if 'upperChest' in b.jx else 'chest']] = k
    else: W = bone
    o = _mk(name, V, FF, mt, b, U, W, 180.)
    o.data.polygons.foreach_set('material_index', np.array(IN, np.int32))
    # 髪全体の丸みに合わせた向き(束ごとに影がちらつかないように)
    h = V - hc; h[:, 2] = np.where(h[:, 2] > 0, h[:, 2] * .9, h[:, 2] * .12 + .012 * b.k); tri = np.array([f[:3] for f in FF]); _AT[name]['nrm'] = _nz(_nz(h) * .72 + _vn(V, tri) * .28); o.data['smooth'] = -1.
    b.hairs.append(o.name); return o


def braid(points, r=.018, turns=6, b=None):
    """三つ編みの通り道。hair の locks に足す: locks=[…]+braid([(…),…])"""
    P = _spl([_pt(_bd(b), p) for p in points], turns * 8 + 1); T = _nz(np.gradient(P, axis=0)); A = _nz(np.cross(T, (0, 1, 0)) + 1e-6); B = np.cross(A, T); t = np.linspace(0, turns * 2 * np.pi, len(P)); q = np.interp(np.linspace(0, 1, len(P)), [0, .8, 1], [1, .85, .5]); out = []
    for k in range(3): a = t + k * 2 * np.pi / 3; X = P + (A * np.sin(a)[:, None] + B * np.sin(2 * a)[:, None] * .5) * r * q[:, None]; out.append(dict(points=X.tolist(), n=len(P), width=tuple(r * 1.75 * q), thick=.62))
    return out


# ---- 目・まゆ ----
def iris(b=None, color='#4a8fd0', color2=None, size=1.05, w=1., h=1., look=(0, 0), ops=None, pupil=None, shine=True, white='#fbf9f8'):
    """瞳。ops を渡すと、0〜1 の丸の中に自分で描ける(中心 .5,.5 半径 .5)。渡さなければ color からふつうの瞳"""
    b = _bd(b); d, l = _mul(color, .32, .25), _mul(color, 1.45, .1); p = pupil or _mul(color, .17, .2)
    if ops is None:
        c2 = color2 or l; ops = [('fill', d), ('oval', (.5, .48), (.445, .45), color), ('fade', (.5, .48), (.5, .10), _hex2(c2) + '00', _hex2(c2) + 'e0'), ('rays', (.5, .5), (.17, .43), 34, _mul(color, 1.7, 0) + '48'), ('rays', (.5, .5), (.2, .45), 21, _mul(color, .45, .3) + '50'), ('fade', (.5, .98), (.5, .40), _mul(color, .20, .35) + 'ff', _mul(color, .35, .3) + '00'),
               ('oval', (.5, .17), (.27, .10), _mul(c2, 1.35, 0) + 'b0', .8), ('ring', (.5, .5), (.24, .29), .03, _mul(color, .5, .3) + '70'), ('oval', (.5, .51), (.155, .205), p, .15), ('oval', (.5, .43), (.075, .08), _mul(color, .6, .3) + '90', .9), ('ring', (.5, .5), (.47, .47), .07, d)]
        if shine: ops += [('oval', (.35, .73), (.14, .12), '#ffffff', 0, 25), ('oval', (.66, .30), (.07, .062), '#fffffff0'), ('oval', (.30, .38), (.035, .032), '#ffffffd0'), ('line', [(.36, .115), (.5, .08), (.64, .115)], [.0, .03, .0], '#ffffffb0')]
    b.items['iris'] = dict(color=color, ops=ops, size=size, w=w, h=h, look=look, white=white); return b


def lash(b=None, color='#3a2226', thick=5., wing=5., wing_up=2., lower=.35, tufts=2, crease='#c98a7a', inner=.3):
    """まつ毛とまぶたの線。thick=上の太さmm、wing=目じりのはねの長さmm、wing_up=はねの上がりmm、lower=下の太さ(割合)、tufts=はねる毛の数、crease=二重の線の色(None でなし)"""
    b = _bd(b); b.items['lash'] = dict(color=color, thick=thick, wing=wing, wing_up=wing_up, lower=lower, tufts=tufts, crease=crease, inner=inner); return b


def brow(b=None, color='#6b4a3a', y=0., len=1., thick=3., angle=0., curve=1., points=None):
    """まゆ。y=上げ下げmm、thick=太さmm、angle=+でつり上がる度、curve=弧の強さ。points=[(x,z),…] で形を直接"""
    b = _bd(b); b.items['brow'] = dict(color=color, y=y, len=len, thick=thick, angle=angle, curve=curve, points=points); return b


def _eyes(b):   # 仕上げの時に、今の顔の形に合わせて作る
    s = b.k; mm = .001 * s; it = b.items; made = []
    for k, f in (('iris', iris), ('lash', lash), ('brow', brow)):
        if k not in it: f(b)
    q = it['lash']; t = b.tree('head'); hd = b.jx['head']
    def snap(P, lift):
        for i, p in enumerate(P.tolist()):
            l, n, _, _ = t.find_nearest(Vector(p)); e = np.array(p) - np.array(l); n = np.array(n)
            if e @ n < lift and np.linalg.norm(e) < .02 * s: P[i] = np.array(l) + n * lift
        return P
    def strip(nm, rows, col, mat_='toonpet_'):
        R = np.stack(rows, 1); n, m = R.shape[:2]; V = R.reshape(-1, 3); F = _gridf(n, m); T = np.array([f[:3] for f in F])
        if _vn(V, T)[:, 1].sum() > 0: F = [f[::-1] for f in F]
        k = _toon(col); key = mat_ + str(col); mt = bpy.data.materials.get(key) or k.copy(); mt.name = key; o = _mk(b.name + nm, V, F, mt, b, None, 'head', 180., face=True, auto=True); made.append(o.name)
    for sd, sg in (('L', 1), ('R', -1)):
        r = b.rim[sd]; P = b.V[r]; ix, ox = (P[:, 0] * sg).argmin(), (P[:, 0] * sg).argmax(); n = len(r); a = [r[(ix + k) % n] for k in range((ox - ix) % n + 1)]; c = [r[(ix - k) % n] for k in range((ix - ox) % n + 1)]; up, dn = (a, c) if b.V[a, 2].mean() > b.V[c, 2].mean() else (c, a); up, dn = b.V[up], b.V[dn]; cen = P.mean(0); fw = np.array([0, -1., 0])
        def rib(nm, Q, th, inn, lift, col, tail=None, m=22):
            Q = _spl(Q, m); T = _nz(np.gradient(Q, axis=0)); O = np.cross(T, fw); O = _nz(O * np.where((O * (Q - cen)).sum(1) < 0, -1, 1)[:, None]); w = th(np.linspace(0, 1, m))[:, None] * mm; A = Q - O * w * inn; B = Q + O * w * .5; C = Q + O * w
            if tail is not None:   # 目じりのはね
                k = 5; e = np.linspace(0, 1, k + 1)[1:, None]; d = np.array([sg * tail[0], tail[0] * .32, tail[1]]) * mm; A = np.concatenate([A, A[-1] + (C[-1] + d - A[-1]) * e]); C = np.concatenate([C, C[-1] + d * e + np.array([0, 0, 1]) * mm * .25 * np.sin(e * np.pi) * tail[1]]); B = (A + C) / 2; C[-1] = B[-1] = A[-1]
            strip(nm, [snap(A, lift * .5 * mm) + fw * lift * mm * .6, snap(B, lift * mm) + fw * lift * mm * .8, snap(C, lift * .6 * mm) + fw * lift * mm * .2], col); return C
        C = rib('_まつ毛' + sd, up, lambda u: q['thick'] * (q['inner'] + (1 - q['inner']) * _sm(u, 0, .75)), .28, .7, q['color'], (q['wing'], q['wing_up']))
        for j in range(int(q['tufts'])):   # はねる毛
            u = .78 + .17 * j / max(1, q['tufts'] - 1); p = C[int(u * 21)]; d = _nz(np.array([sg * (.55 + .4 * j), .25, .75 - .3 * j])); L = q['thick'] * mm * 1.05; e = np.linspace(0, 1, 5)[:, None]; mid = p + d * L * e + np.array([sg, 0, 0]) * mm * .6 * e * e; S = _nz(np.cross(d, fw)) * mm * q['thick'] * .3 * (1 - e); root = np.array([0, 0, -1.2]) * mm * (1 - e); strip('_毛%s%d' % (sd, j), [mid - S + root + fw * .0005 * s, mid + S + root + fw * .0005 * s], q['color'])
        if q['lower']: rib('_下まつ毛' + sd, dn, lambda u: q['thick'] * q['lower'] * _sm(u, .25, .9) + .15, .25, .5, _mul(q['color'], 1.35, .1))
        if q['crease']: rib('_二重' + sd, up[2:-1] + (up[2:-1] - cen) * (0, 0, .0) + np.array([0, 0, q['thick'] + 2.6]) * mm, lambda u: .75 * np.sin(np.pi * np.clip(u, .02, .98)) + .1, .4, .35, q['crease'])
        w = it['brow']; jy = min(1., b.ex.get('joy', 0) + .5 * b.ex.get('fun', 0) * (b.ex.get('a', 0) > .1))
        if w['thick']:
            if w['points']: Q = np.array([(sg * x, -.2 * s, z) for x, z in w['points']])
            else: u = np.linspace(-1, 1, 7); hw = (P[:, 0].max() - P[:, 0].min()) * .58 * w['len']; Q = np.stack([(cen[0] * sg + u * hw + 1 * mm) * sg, np.full(7, -.2 * s), P[:, 2].max() + (13 + w['y'] + w['curve'] * 3.2 * (1 - (u - .25) ** 2) + 2.5 * jy) * mm + u * hw * math.tan(math.radians(w['angle'] - 9 * jy))], 1)
            Q = _spl(Q, 18)
            for i in range(18): h, _ = b.hit(Q[i], (0, 1, 0), 'head'); Q[i] = np.array(h) if h else Q[i] * (1, 0, 1) + (0, cen[1], 0)
            u = np.linspace(0, 1, 18)[:, None]; th = (w['thick'] * mm * np.interp(u, [0, .12, .5, 1], [.55, .95, 1, .06])) / 2; strip('_まゆ' + sd, [Q - np.array([0, 0, 1]) * th + fw * .8 * mm, Q + fw * 1.1 * mm, Q + np.array([0, 0, 1]) * th + fw * .8 * mm], w['color'])
    return made


# ---- ポーズと仕上げ ----
def pose(b=None, base='stand', **bones):
    """骨で動かす。base は名前、bones は leftUpperArm=(x,y,z度) など。左だけ書くと右も鏡うつし(右も書けば別々)"""
    b = _bd(b)
    if base not in _POSE: raise ValueError('ポーズは ' + ' '.join(_POSE))
    aim = {k: bones.pop(k) for k in ('hand_L', 'hand_R', 'foot_L', 'foot_R', 'look', 'elbow_L', 'elbow_R') if k in bones}; p = {**_POSE[base], **bones}
    b.aim = aim; b.legs = base in ('stand', 'wave', 'peace', 'hips', 'think', 'shy', 'cheer') and not any('Leg' in k or 'Foot' in k or k == 'hips' for k in bones)
    if b.legs:   # 片足に体重をかけた、自然な立ち方
        f = -1 if base in ('wave', 'peace', 'think') else 1
        for k, v in dict(hips=(0, 5 * f, 2.6 * f), spine=(1, -2 * f, -2.2 * f), chest=(-2.5, -3 * f, -2.4 * f), neck=(2, 1 * f, 1 * f), head=(0, 3 * f, 2.2 * f)).items():
            if k not in bones: q = p.get(k, (0, 0, 0)); p[k] = [q[i] + v[i] for i in range(3)]
        b.side = f
    if getattr(b, 'real', False):
        for sd, g in (('left', -1), ('right', 1)):
            if sd + 'UpperArm' in p and sd + 'UpperArm' not in bones and abs(p[sd + 'UpperArm'][2] - g * 74) < 3: p[sd + 'UpperArm'] = [0, 0, g * 61]; p.setdefault(sd + 'Shoulder', [0, 0, g * 15]); p[sd + 'LowerArm'] = p.get(sd + 'LowerArm') if sd + 'LowerArm' in bones else [0, g * 14, 0]
    if base in ('stand', 'wave', 'peace', 'think', 'sit', 'shy'):   # 指は小指ほど曲がる
        for sd, sg in (('left', -1), ('right', 1)):
            if (base == 'peace' or base == 'wave' or base == 'think') and sd == 'right': continue
            for q, a in (('Index', 10), ('Middle', 17), ('Ring', 23), ('Little', 28)):
                for i, sgm in enumerate(('Proximal', 'Intermediate', 'Distal')):
                    if sd + q + sgm in b.jx and sd + q + sgm not in bones: p[sd + q + sgm] = [0, 0, sg * a * (1 if i < 2 else .6)]
    for k in bones:
        if k not in b.jx: raise ValueError(f'骨「{k}」はない。使えるのは ' + ' '.join(n for n in b.jn if 'Eye' not in n))
    for k in list(p):
        r = 'right' + k[4:]
        if k[:4] == 'left' and (r not in p or (k in bones and r not in bones and r not in _POSE[base])): p[r] = [p[k][0], -p[k][1], -p[k][2]]
    b.pose, b.pname = p, base; return b


def express(b=None, kind='smile', **k):
    """表情: normal smile happy sad angry surprised sleep wink talk shout laugh。細かくは joy fun angry sorrow surprised blink blink_l blink_r a i u e o =0〜1"""
    b = _bd(b)
    if kind and kind not in _EXPR: raise ValueError('表情は ' + ' '.join(_EXPR))
    b.ex = {**(_EXPR.get(kind) or {}), **k}; bad = [e for e in b.ex if e not in b.M]
    if bad: raise ValueError(f'表情「{bad[0]}」はない。' + ' '.join(b.M))
    return b


def _bones(b):
    C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float); n = len(b.jn); R, P = [None] * n, [None] * n; p = b.pose if b.pose else pose(b).pose
    def go(i):
        if R[i] is not None: return
        x, y, z = (math.radians(v) for v in p.get(b.jn[i], (0, 0, 0))); cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z); q = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]); q = C.T @ q @ C; k = b.jp[i]
        if k < 0: R[i], P[i] = q, b.J[i].copy()
        else: go(k); R[i] = R[k] @ q; P[i] = P[k] + R[k] @ (b.J[i] - b.J[k])
    for i in range(n): go(i)
    R, P = np.array(R), np.array(P); X = b.jx; par = b.jp; sub = lambda i: [j for j in range(n) if (lambda f: f(f, j))(lambda f, q: q == i or (par[q] >= 0 and f(f, par[q])))]
    def turn(i, Q, c=None): c = P[i].copy() if c is None else c; I = sub(i); P[I] = (P[I] - c) @ Q.T + c; R[I] = Q @ R[I]
    def bt(a, c):   # a の向きを c の向きへ回す
        a, c = _nz(a), _nz(c); v = np.cross(a, c); s_, k = np.linalg.norm(v), a @ c
        if s_ < 1e-8: return np.eye(3)
        v = v / s_; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K * s_ + K @ K * (1 - k)
    def ik(i, j, k, to, pole):   # 手先・足先を、その場所へ届かせる
        to = np.array(to, float); l1, l2 = np.linalg.norm(P[j] - P[i]), np.linalg.norm(P[k] - P[j]); d = to - P[i]; D = min(np.linalg.norm(d), (l1 + l2) * .999); d = _nz(d); D = max(D, abs(l1 - l2) + .01); a = (l1 * l1 - l2 * l2 + D * D) / (2 * D); h = math.sqrt(max(0, l1 * l1 - a * a)); pl = np.array(pole, float); pl = _nz(pl - d * (pl @ d)); e = P[i] + d * a + pl * h; turn(i, bt(P[j] - P[i], e - P[i])); turn(j, bt(P[k] - P[j], P[i] + d * D - P[j]))
    aim = getattr(b, 'aim', {}); s = b.k
    if getattr(b, 'mv', None) is not None and not (getattr(b, 'legs', False) or 'foot_L' in aim or 'foot_R' in aim): P += b.mv
    if getattr(b, 'legs', False) or 'foot_L' in aim or 'foot_R' in aim:
        f = getattr(b, 'side', 1); h = X['hips']
        if getattr(b, 'legs', False): P += np.array([.014 * f * s, 0, -.007 * s])
        if getattr(b, 'mv', None) is not None: P += b.mv
        for sd, sg in (('left', 1), ('right', -1)):
            sup = sg == f; J = b.J[X[sd + 'Foot']]; yw = math.radians(8 if sup else 20) * sg; to = J + (np.array([.004 * sg, .012, 0]) if sup else np.array([.030 * sg, -.045, .0])) * s; t = aim.get('foot_' + sd[0].upper()); to = to * ((.70, 1, 1) if getattr(b, 'real', False) else (1, 1, 1))
            if t is None and not getattr(b, 'legs', False): continue
            to = np.array(t) + (0, 0, J[2]) if t is not None else to; ik(X[sd + 'UpperLeg'], X[sd + 'LowerLeg'], X[sd + 'Foot'], to, ((.02 if getattr(b, 'real', False) else .25) * sg, -1, 0)); q = X[sd + 'Foot']; pt_ = math.radians(aim.get('pitch_' + sd[0].upper(), 0.)); Y = np.array([[math.cos(yw), -math.sin(yw), 0], [math.sin(yw), math.cos(yw), 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, math.cos(pt_), math.sin(pt_)], [0, -math.sin(pt_), math.cos(pt_)]]); yw and turn(q, Y @ R[q].T) if not pt_ else turn(q, Y @ R[q].T)
    for sd, sg in (('L', 1), ('R', -1)):
        if 'hand_' + sd in aim: q = 'left' if sg > 0 else 'right'; ik(X[q + 'UpperArm'], X[q + 'LowerArm'], X[q + 'Hand'], aim['hand_' + sd], np.array(aim['elbow_' + sd]) - P[X[q + 'UpperArm']] if 'elbow_' + sd in aim else (.6 * sg, .5, -1))
    if 'look' in aim: q = X['head']; y_, x_ = (math.radians(v) for v in aim['look']); v = np.array([math.sin(y_) * math.cos(x_), -math.cos(y_) * math.cos(x_), math.sin(x_)]); g = R[q] @ (0, -1., 0); turn(X['neck'], bt(g, _nz(g * .6 + v * .4))); turn(q, bt(R[q] @ (0, -1., 0), v))
    return R, P


def _dress(b):   # 形・絵・骨をまとめて、書き出す形にする
    _need_lines(b)
    real = getattr(b, 'real', False); ex0 = dict(b.ex)
    if real and 'blink' in b.M: b.ex['blink'] = min(1., b.ex.get('blink', 0) + .05 * (1 - min(1., b.ex.get('surprised', 0) * 2 + b.ex.get('joy', 0))))
    made = _real_face(b) + (_nails(b) if not any('手' in n for n in b.wear) or 'nails' in b.items else []) if real else _eyes(b) + (_nails(b) if not any('手' in n for n in b.wear) or 'nails' in b.items else []); R, P = _bones(b); T = P - np.einsum('jab,jb->ja', R, b.J); d0 = sum((b.M[e] * v for e, v in b.ex.items()), np.zeros_like(b.V)); V = b.V + d0; it = b.items.get('iris') or {}; s = b.k; keep = []
    lbs = lambda V, W: np.einsum('vab,vb->va', np.tensordot(W, R, 1), V) + W @ T
    q = lambda k, e: max(b.ex.get(k, 0), b.ex.get('blink', 0), b.ex.get('joy', 0)); fi = np.unique(b.F[b.G == 3]); uv = np.zeros((len(V), 2))
    for sg, e in ((1, 'blink_l'), (-1, 'blink_r')) if not real else ():
        i = fi[b.V[fi, 0] * sg > 0]; c = (b.V[i].min(0) + b.V[i].max(0)) / 2; h = (b.V[i].max(0) - b.V[i].min(0)) / 2; uv[i] = (b.V[i] - c)[:, [0, 2]] / h[[0, 2]] / 2 + .5; V[i] = c + (V[i] - c) * (it['size'] * it['w'], 1, it['size'] * it['h']) + np.array([it['look'][0], 0, it['look'][1]]) * .001 * s; V[i, 1] += .014 * s * max(0, q(e, 0) - .4)
    # 服の下にかくれた肌は消す
    hide = np.zeros(len(V), bool); wear = [get(n) for n in b.wear if n in bpy.data.objects]
    if wear:
        N = _vn(b.V, b.F[b.G < 2]); L, FF, o = [], [], 0
        for w in wear: v = _wv(w); L.append(v); FF.append(_tris(w.data) + o); o += len(v)
        L, FF = np.concatenate(L), np.concatenate(FF); t = _BVH.FromPolygons([Vector(p) for p in L.tolist()], FF.tolist())
        for i in np.unique(b.F[b.G == 0]).tolist():
            if b.V[i, 2] > b.J[b.jx['head'], 2]: continue
            n = N[i]; u = _nz(np.cross(n, (.3, .5, .8))); w = np.cross(n, u); h = [t.ray_cast(Vector(b.V[i] - n * .002), Vector(_nz(n + e)), .05)[0] is not None for e in (0 * u, u * .5, w * .5, -u * .5, -w * .5)]; hide[i] = all(h)
            if not hide[i] and (h[0] or t.ray_cast(Vector(b.V[i]), Vector(-n), .006)[0] is not None): V[i] -= n * (.005 if h[0] else .010)   # 少しだけ引っこめて、服から突き出さないように
    if real and hide.any():   # えりやそで口のすき間から見える肌は残す
        E_ = _nbr(b.F, len(V)); h0 = hide.copy()
        for _ in range(4): q_ = hide.copy(); np.logical_and.at(q_, E_[:, 0], hide[E_[:, 1]]); hide = q_
        V = V - _vn(b.V, b.F[b.G < 2]) * (.006 * (h0 & ~hide))[:, None]
    if ('b', b.name) in _MV:   # 動く時、スカートの折れ目から脚が出ないように、かくれている所だけ少し細くする
        zs_ = [_wv(o)[:, 2].min() for o in wear if _AT.get(o.name, {}).get('skirt')]
        if zs_: z0_ = b.J[b.jx['leftUpperLeg'], 2]; k_ = _sm(b.V[:, 2] - min(zs_), .05, .11) * (1 - _sm(b.V[:, 2] - z0_, .06, .12)) * (np.abs(b.V[:, 0]) < .30) * (b.W[:, [i for k, i in b.jx.items() if 'Hand' in k or 'Arm' in k]].sum(1) < .05); V = V - _vn(b.V, b.F[b.G < 2]) * (.010 * s * k_)[:, None]
    W = lbs(V, b.W); mz = 0 if getattr(b, 'pname', 'stand') in ('jump', 'fly') else W[b.G.max() >= 0 and np.unique(b.F[b.G == 0]), 2].min(); items = []; ct = {}; mv = []; nrm = {}; lay = []; z0s = {}; wts = {}; X_ = b.jx; J = b.J
    for n, a in list(_AT.items()):
        if a['b'] is not b or n not in bpy.data.objects: continue
        o = bpy.data.objects[n]
        if o.data.users > 1: o.data = o.data.copy()
        X = _wv(o); w = a['w']
        if a.get('face'): I, m = b.mix(X, True, 3); X = X + (d0[I] * m[..., None]).sum(1)
        if isinstance(w, np.ndarray) and len(w) == len(X): Wt = w
        elif isinstance(w, str): Wt = np.zeros((len(X), len(b.jn))); Wt[:, b.jx[w]] = 1
        else: I, m = b.mix(X); Wt = (b.W[I] * m[..., None]).sum(1)
        Y = lbs(X, Wt); wts[o.name] = Wt
        if a.get('soft') and isinstance(a.get('mp'), np.ndarray) and len(a['mp']) == len(X):
            q = _parts(b)['arm']; lm = a.get('limb'); kk = {'torso': 'n', 'arm': 'a'}.get(lm, '*'); f = b.F[b.G < 2]
            if kk not in ct: f = f[q[f].mean(1) < .5] if kk == 'n' else f[q[f].mean(1) > .3] if kk == 'a' else f; ct[kk] = _BVH.FromPolygons([Vector(p) for p in W.tolist()], f.tolist())
            Y1 = _cloth(a, Y, X, ct[kk], a['soft']); mv.append((X[:a['n0']], (Y1 - Y)[:a['n0']])); Y = Y1
        if isinstance(a.get('mp'), np.ndarray) and len(a['mp']) == len(X):   # 着た順に、内側の服とぶつからないようにする
            n0 = a['n0']; Y0 = Y[:n0].copy(); lm = a.get('limb')
            for t2, ed, l2 in lay:
                if lm in ('arm', 'leg') and l2 in ('arm', 'leg') and lm != l2: continue
                Y0 = _layer(Y0, None, t2, ed, .003 if not getattr(b, 'real', False) else .007)
            if (lm in ('torso', 'neck', 'collar') or a.get('band') or lm is None and real) and lay:   # 押し出しは、まわりとそろえる
                D = Y0 - Y[:n0]; q = np.linalg.norm(D, axis=1)
                if q.max() > .001:
                    E = _nbr(a['T'][:, :3], n0); No = _vn(Y[:n0], a['T'][:, :3]); q = np.minimum(q, .016) if lm is None else q; No = _nz(_blur3(No, E, 6)) if lm is None else No
                    bd_ = bool(a.get('band')); q = np.minimum(q, min(np.percentile(q, 80) + .001, .009)) if bd_ else q
                    for _ in range(26 if bd_ else 4): np.maximum.at(q, E[:, 0], q[E[:, 1]] * (.995 if bd_ else .97))
                    for _ in range(12 if bd_ else 4): q = _blur3(q[:, None], E, 1)[:, 0]
                    Y0 = Y[:n0] + No * np.sign((No * D).sum() + 1e-12) * q[:, None]
            if real and lm is None and isinstance(Wt, np.ndarray):
                aw = Wt[:n0][:, [i for n_, i in b.jx.items() if 'UpperArm' in n_ or 'LowerArm' in n_]].sum(1); k_ = np.clip(aw * (1 - aw) * 5, 0, 1)
                if (k_ > .05).any():
                    E_ = _nbr(a['T'][:, :3], n0); k_ = _blur(k_, E_, 3); eg = np.unique(_edges(a['T'][:, :3])); k_[eg] = 0
                    for i in range(26): Y0 = _lap(Y0, E_, .5 if i % 2 == 0 else -.46, k_)
            _, i0 = np.unique(np.round(X[:n0], 5), axis=0, return_inverse=True); i0 = i0.ravel(); M0 = np.zeros((i0.max() + 1, 3)); np.add.at(M0, i0, Y0); Y0 = (M0 / np.bincount(i0)[:, None])[i0]   # 合わせ目が開かないように
            if a.get('ring') and a.get('band'):   # ベルトは、波打たないように一周ならす
                g_ = Y0.reshape(*a['ring'], 3)[:, :-1].copy(); c_ = g_.mean((0, 1)); rd = np.linalg.norm((g_ - c_)[..., :2], axis=2); r1 = rd.copy(); z1 = g_[..., 2].copy()
                for _ in range(60): z1 = z1 * .5 + (np.roll(z1, 1, 1) + np.roll(z1, -1, 1)) * .25
                for _ in range(10): r1 = np.maximum(r1 * .5 + (np.roll(r1, 1, 1) + np.roll(r1, -1, 1)) * .25, rd - .001)
                r1 = r1 * .5 + r1.max(0, keepdims=True) * .5; g_[..., :2] = c_[:2] + (g_ - c_)[..., :2] * (r1 / np.maximum(rd, 1e-6))[..., None]; g_[..., 2] = z1; Y0 = np.concatenate([g_, g_[:, :1]], 1).reshape(-1, 3)
            if a.get('grid'):
                g_ = Y0.reshape(*a['grid'], 3).copy(); g0 = g_.copy()
                for _ in range(40): g_[1:-1] = g_[1:-1] * .5 + (g_[:-2] + g_[2:]) * .25
                for c_, k_ in ((0, 1.), (1, .7), (2, .4), (3, .15)): g0[:, c_] += (g_[:, c_] - g0[:, c_]) * k_; g0[:, -1 - c_] += (g_[:, -1 - c_] - g0[:, -1 - c_]) * k_
                Y0 = g0.reshape(-1, 3)
            Y = Y + (Y0 - Y[:n0])[a['mp']]; Tt = a['T'][:, :3]; K = np.round(X[:n0], 5); _, iv = np.unique(K, axis=0, return_inverse=True); be = np.unique(_edges(iv.ravel()[Tt])); eb = np.isin(iv.ravel()[Tt], be).any(1); nt = _BVH.FromPolygons([Vector(p) for p in Y[:n0].tolist()], Tt.tolist()); lo_, hi_ = Y.min(0) - .02, Y.max(0) + .02
            for iq in items:   # かくれた内側の布は、少し引っこめる
                a2 = iq[3]
                if not isinstance(a2.get('mp'), np.ndarray) or len(a2['mp']) != len(iq[1]) or iq[0].name in b.hairs or a2.get('limb') == 'collar': continue
                m0 = a2['n0']; Z = iq[1] if not real else z0s.setdefault(iq[0].name, [iq[1].copy(), np.zeros(a2['n0'], bool)])[0]; ii = np.flatnonzero(((Z[:m0] > lo_) & (Z[:m0] < hi_)).all(1))
                if not len(ii): continue
                Kn = _vn(Z[:m0], a2['T'][:, :3]); i2 = a2.setdefault('_wd', np.unique(np.round(iq[2][:m0], 5), axis=0, return_inverse=True)[1].ravel()); K2 = np.zeros((i2.max() + 1, 3)); np.add.at(K2, i2, Kn); Kn = _nz(K2)[i2]; D = np.zeros((m0, 3)); cv_ = np.zeros(m0, bool)
                for i in ii.tolist():
                    if nt.ray_cast(Vector(Z[i] - Kn[i] * (.004 if not real else .030)), Vector(Kn[i]), .024 if not real else .075)[0] is not None: D[i] = -Kn[i] * (.006 if not real else .010); cv_[i] = True
                if real: cv_ |= z0s[iq[0].name][1]; z0s[iq[0].name][1] = cv_; D[cv_] = -Kn[cv_] * .010
                q2 = np.bincount(i2, cv_ * 1.) > 0; cv_ = q2[i2]; D = np.where((cv_ & ~D.any(1))[:, None], -Kn * (.006 if not real else .010), D); Tq = a2['T'][:, :3]; dp = cv_.copy()   # ふちから離れた所は、もっと引っこめる
                for _ in range(2): z_ = ~dp[Tq].all(1); dp[np.unique(Tq[z_])] = False; dp = (np.bincount(i2, ~dp * 1.) == 0)[i2]
                fa_ = np.ones(m0) if not real else np.where(np.abs(iq[2][:m0, 0]) > J[X_['leftUpperArm'], 0] + .03, .35, 1.) ; D[dp] *= (2.2 if not real else 3.2) * fa_[dp][:, None]; iq[1][:] = Z + D[a2['mp']]
            if lm != 'collar' and not a.get('band'): lay.append((_BVH.FromPolygons([Vector(p) for p in Y[:n0].tolist()], Tt.tolist()), set(np.flatnonzero(eb).tolist()), lm))
        items.append((o, Y, X, a))
    if mv:   # 布の上の飾りは、布と一緒に動かす
        q, dv = np.concatenate([x[0] for x in mv]), np.concatenate([x[1] for x in mv]); tk = _KD(len(q))
        for i, p in enumerate(q.tolist()): tk.insert(p, i)
        tk.balance(); its = []
        for o, Y, X, a in items:
            if not a.get('soft') and not a.get('face') and a.get('limb') != 'collar' and o.name not in b.hairs and len(X) < 5000 and not (isinstance(a['w'], str) and a['w'] == 'head'):
                D = np.zeros_like(X); dd = np.zeros(len(X))
                for i, p in enumerate(X.tolist()): _, j, d = tk.find(p); D[i] = dv[j]; dd[i] = d
                k = 1 - _sm(dd, .014, .035); k = np.maximum(k, k.max() * .85) if len(X) < 1500 and a.get('n0') is None and k.max() > 0 else k; Y = Y + D * k[:, None]
            its.append((o, Y, X, a))
        items = its
    soft_ = [x[:3] for x in items]; items = [x[:2] for x in items]
    if b.pose is None or getattr(b, 'pname', 'stand') not in ('jump', 'fly', 'sit'): mz = min([mz] + [x[:, 2].min() for _, x in items])
    if getattr(b, 'pname', '') in ('jump', 'fly'): mz = W[:, 2].min() - .25
    a = math.radians(b.rot); Rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); put = lambda x: (x - (0, 0, mz)) @ Rz.T + b.at
    for o, x in items:
        a = _AT.get(o.name, {})
        if isinstance(a.get('nrm'), np.ndarray) and len(a['nrm']) == len(x): nrm[o.name] = np.einsum('vab,vb->va', np.tensordot(a['w'], R, 1), a['nrm']) @ Rz.T if isinstance(a['w'], np.ndarray) else a['nrm'] @ Rz.T
    for o, x in items: keep.append((o, o.matrix_basis.copy(), _co(o.data))); o.matrix_basis = Matrix(); o.data.vertices.foreach_set('co', put(x).astype(np.float32).ravel()); o.data.update(); (o.name in nrm) and (o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)), o.data.normals_split_custom_set_from_vertices(_nz(nrm[o.name]).tolist()))
    hv = np.arange(len(V)); b.rig = dict(R=R, P=P, Rz=Rz, mz=mz, V=V, T=T, w={**wts, b.name: b.W}, soft=[(o.name, Y, X, _AT.get(o.name, {})) for o, Y, X in soft_])
    # 絵
    m = {k: np.array(v) for k, v in marks(b).items()}; mm = .001 * s; sh = {**dict(blush='#ff9a8a60', lip='#d9726c', line='#8a4038', nose='#d99a88'), **b.shade}; mo = b.V[b.mouth]; mats = []; J, X = b.J, b.jx
    if real:
        I, pm, nrm_, Rg = _real_skin(b, m); Q = pm[0]; zl = J[X['leftUpperLeg'], 2]; ax = np.abs(Q[..., 0]); sp = .085 + .02 * (b.sex == 'male'); nk_ = np.where(Q[..., 1] < J[X['neck'], 1], .12, .06); e = np.minimum.reduce([np.where(ax < .35, Q[..., 2] - (zl - (.10 if b.sex != 'male' else .16)), -1), np.where(Q[..., 2] > J[X['neck'], 2] - nk_, np.hypot(ax / sp, (J[X['neck'], 2] + .02 - Q[..., 2]) / (nk_ + .02)) * sp - sp, 1), J[X['leftUpperArm'], 0] - .010 - ax + np.where(Q[..., 2] < zl + .1, 1, 0), J[X['neck'], 2] + .03 - Q[..., 2]]); al = np.clip(e / .002 + .5, 0, 1)[..., None] * pm[2][..., None]; I[..., :3] += (_hex(b.inner) - I[..., :3]) * al; _shorts(b, I, pm)
        for o, side, sym in b.ops: _project(I, pm, o, side, sym, .6 * s / 1024)
        k = 'rskin_%s_%d' % (b.name, len(_M)); mats = [_matimg(k, np.clip(I[..., :3], 0, 1), nrm_, np.dstack([np.ones_like(Rg), Rg, 0 * Rg]))]; _M.pop(k, None); mats = mats * 2; z0 = 0.
    for g, n in ((0, 512), (1, 1024)) if not real else ():
        f = b.F[b.G == g]; N = _vn(b.V, b.F[b.G < 2]); I = np.ones((n, n, 4), np.float32); I[..., :3] = _hex(b.skin); pm = _posmap(b.V[f], N[f], b.UV[b.G == g], n)
        if g == 0:
            Q = pm[0]; zl = J[X['leftUpperLeg'], 2]; ax = np.abs(Q[..., 0]); e = np.minimum.reduce([Q[..., 2] - (zl - .07) - np.maximum(0, ax - .03) * .75, J[X['upperChest'], 2] + .035 - Q[..., 2] + np.maximum(0, ax - .05) * .6, J[X['leftUpperArm'], 0] - .012 - ax]); al = np.clip(e / .002 + .5, 0, 1)[..., None] * pm[2][..., None]; I[..., :3] += (_hex(b.inner) - I[..., :3]) * al; _shorts(b, I, pm); ops = []
        else:
            ops = []; x0 = mo[:, 0].max(); z0 = mo[:, 2].mean(); ch = m['cheek_L']; no = m['nose']
            if sh['blush']: ops += [('oval', (k * ch[0] * 1.12, ch[2] - 1 * mm), (15 * mm, 8 * mm), sh['blush'], 1.) for k in (1, -1)]
            if sh['nose']: ops += [('oval', (0, no[2] - 1.6 * mm), (2.0 * mm, 1.1 * mm), sh['nose'], .6)]
            if sh['lip']: ops += [('oval', (0, z0 - 4.6 * mm), (x0 * .42, 1.3 * mm), sh['lip'] + '58' if len(sh['lip']) == 7 else sh['lip'], .9)]
            if sh['line']: o = mo[np.argsort(mo[:, 0])]; ops += [('line', [(k * x0 * 1.08, float(np.interp(k * x0, o[:, 0], o[:, 2])) + abs(k) ** 3 * .5 * mm) for k in np.linspace(-1, 1, 9)], [.9 * mm, 1.5 * mm, 1.7 * mm, 1.5 * mm, .9 * mm], sh['line'])]
            _project(I, pm, ops, 'front', False, .24 * s / n * 1.0)
        if SCENE.get('look') not in ('real', 'cg'): _shadow(b, g, I, pm, m)
        for o, side, sym in b.ops: _project(I, pm, o, side, sym, (.24 if g else 1.4) * s / n)
        mats.append(_tm(('toonface_' if g else 'toon_肌_') + b.name, I))
    if not real: wh = np.ones((64, 64, 4), np.float32); wh = _project(wh, None, [('fill', it['white']), ('fade', (.5, .80), (.5, .42), _mul(it['white'], .66, .4), it['white'] + '00')], 'uv', False, 0); ir = np.ones((512, 512, 4), np.float32); ir = _project(ir, None, it['ops'], 'uv', False, 0); mats += [_tm('toonpet_白目_' + b.name, wh), _tm('toonpet_瞳_' + b.name, ir), _toon('#c9605c').copy()]; mats[-1].name = 'toonpet_口_' + b.name
    F, G = b.F, b.G; ok = ~hide[F].all(1); F, G = F[ok], G[ok]; U = b.UV[ok].copy(); k = G == 3; U[k] = uv[F[k]]; 
    if not real: k = G == 2; e = b.V[F[k]]; zz = b.V[np.unique(b.F[b.G == 2]), 2]; U[k] = np.stack([e[..., 0] * 0 + .5, (e[..., 2] - zz.min()) / (zz.max() - zz.min())], -1)
    V2 = put(W); me = bpy.data.meshes.new(b.name); me.from_pydata(V2.tolist(), [], F.tolist()); me.polygons.foreach_set('material_index', G.astype(np.int32)); [me.materials.append(x) for x in mats]; me.uv_layers.new(name='UVMap').data.foreach_set('uv', U.reshape(-1, 2).astype(np.float32).ravel()); me['uv'] = 'keep'; me['smooth'] = -1.; me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.update()
    N = _vn(V, b.F[b.G < 2]); fc = np.unique(b.F[b.G == 1]); hc = _hc(b)[0]; w = np.zeros(len(V)); w[fc] = 1.; hw = b.W[:, X['head']]; w = w * _sm(b.V[:, 2], m['chin'][2] - .01 * s, m['chin'][2] + .02 * s); Sg = _nz((b.V - hc) * (1, 1, .55) + (0, 0, .015 * s)); w = w * (0 if real or SCENE.get('look') in ('real', 'cg') else 1); N = _nz(N * (1 - .78 * w[:, None]) + Sg * .78 * w[:, None]); N = np.einsum('vab,vb->va', np.tensordot(b.W, R, 1), N) @ Rz.T
    try: me.normals_split_custom_set_from_vertices(_nz(N).tolist())
    except Exception as x: WARN.append('normals ' + str(x))
    o = bpy.data.objects.get(b.name)
    if o: bpy.data.objects.remove(o)
    o = bpy.data.objects.new(b.name, me); bpy.context.scene.collection.objects.link(o); hd = put((R[X['head']] @ hc + T[X['head']])[None])[0]; fd = Rz @ R[X['head']] @ np.array([0, -1., 0]); w = lambda n: [round(float(x), 3) for x in put(P[X[n]][None])[0]]
    SCENE.setdefault('wear', []).append([b.name, [q for q in b.wear if q in bpy.data.objects and isinstance(_AT.get(q, {}).get('mp'), np.ndarray)], round(float((V[:, 2].max() - V[:, 2].min()) / max(V[:, 2].max() - m['chin'][2], .01)), 1)])
    SCENE.setdefault('heads', []).append([b.name, [float(x) for x in hd], [float(x) for x in fd], float(.13 * s), w('rightHand'), w('leftHand')]); return keep, made + [b.name]


def _shorts(b, I, pm):   # スカートの下は、いつも濃い色のスパッツ
    zs = [_wv(get(n))[:, 2].min() for n in b.wear if n in bpy.data.objects and _AT.get(n, {}).get('skirt')]
    if not zs: return
    Q = pm[0]; zl = b.J[b.jx['leftUpperLeg'], 2]; e = np.minimum.reduce([Q[..., 2] - max(min(zs) + .045, zl - .26), zl + .16 - Q[..., 2], .32 - np.abs(Q[..., 0])]); al = np.clip(e / .002 + .5, 0, 1)[..., None] * pm[2][..., None]; I[..., :3] += (_hex('#23262f') - I[..., :3]) * al


def _shadow(b, g, I, pm, m):   # アニメの決まった影: 前髪の下、あごの下
    if getattr(b, 'clear', False): return
    s = b.k; P, N, M = pm; sk = _hex(b.skin); sh = np.clip(sk * (.965, .80, .755), 0, 1)
    if g == 0:
        nz, cz = b.J[b.jx['neck'], 2], m['chin'][2]; e = np.minimum.reduce([P[..., 2] - (nz + .30 * (cz - nz)) - np.abs(P[..., 0]) * .55, cz + .012 * s - P[..., 2] + np.maximum(0, P[..., 1] - m['chin'][1]) * .55, .062 * s - np.abs(P[..., 0]), b.J[b.jx['neck'], 1] + .018 * s - P[..., 1]]); a = np.clip(e / (.0012 * s) + .5, 0, 1) * M
        for q, r_, k_ in [(z_ + n_, r_, k_) for z_ in ('left', 'right') for n_, r_, k_ in (('LowerArm', .045, .55), ('UpperArm', .05, .35), ('LowerLeg', .06, .6), ('Foot', .05, .4), ('Toes', .05, .5), ('IndexDistal', .022, .7), ('MiddleDistal', .022, .7), ('RingDistal', .022, .7), ('LittleDistal', .022, .7), ('ThumbDistal', .022, .6), ('MiddleProximal', .035, .35))]:   # 関節や指先の赤み
            if q in b.jx: w_ = (k_ * np.exp(-(np.linalg.norm(P - b.J[b.jx[q]], axis=2) / (r_ * s)) ** 2))[..., None]; I[..., :3] *= 1 - w_ * (.0, .16, .17)
    else:
        L, F, o = [], [], 0
        for n in b.hairs:
            if n in bpy.data.objects: q = bpy.data.objects[n]; v = _wv(q); L.append(v); F.append(_tris(q.data) + o); o += len(v)
        if not L: return
        t = _BVH.FromPolygons([Vector(p) for p in np.concatenate(L).tolist()], np.concatenate(F).tolist()); n = 88; x0, x1, z0, z1 = -.11 * s, .11 * s, m['chin'][2] - .01 * s, m['eye_L'][2] + .085 * s; G = np.zeros((n, n)); d = Vector((.0, -.50, .86)).normalized(); ft = b.tree('head'); y = Vector((0, 1, 0))
        for i in range(n):
            for j in range(n):
                h = ft.ray_cast(Vector((x0 + (x1 - x0) * (j + .5) / n, -1, z0 + (z1 - z0) * (i + .5) / n)), y)
                if h[0] is not None and t.ray_cast(h[0] + h[1] * .0015 * s, d, .034 * s)[0] is not None: G[i, j] = 1
        for _ in range(6): Q = np.pad(G, 1, mode='edge'); G = (Q[1:-1, 1:-1] * 2 + Q[:-2, 1:-1] + Q[2:, 1:-1] + Q[1:-1, :-2] + Q[1:-1, 2:]) / 6
        u = np.clip((P[..., 0] - x0) / (x1 - x0) * n - .5, 0, n - 1.001); v = np.clip((P[..., 2] - z0) / (z1 - z0) * n - .5, 0, n - 1.001); i, j = v.astype(int), u.astype(int); fu, fv = u - j, v - i; H = (G[i, j] * (1 - fu) + G[i, j + 1] * fu) * (1 - fv) + (G[i + 1, j] * (1 - fu) + G[i + 1, j + 1] * fu) * fv; a = np.clip((H - .5) / .16 + .5, 0, 1) * M * (N[..., 1] < .1) * np.clip(1 - (m['eye_L'][2] - .004 * s - P[..., 2]) / (.016 * s) + 9 * np.clip(np.abs(P[..., 0]) / s - .052, 0, 1) * 10, 0, 1)
    a = a[..., None]; I[..., :3] *= 1 - a + a * (sh / np.maximum(sk, .01))


def _co(me): V = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); return V
def _pre():   # 書き出しの前: 体に着せて、ポーズを付ける
    SCENE.pop('heads', None); SCENE.pop('wear', None); _SCUL['k'] = [_dress(b) for b in list(_BD.values())]
def _post():   # 書き出しの後: 続きを作れるように、Tポーズへ戻す
    for keep, made in _SCUL.pop('k', []):
        for o, M, V in keep: o.matrix_basis = M; o.data.vertices.foreach_set('co', V); o.data.update()
        for n in made:
            if n in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[n])
            _AT.pop(n, None)
