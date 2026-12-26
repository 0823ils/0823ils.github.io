# 光の舘: 1階カフェ / 2階ライブラリー / 3階住まい / 屋上庭園。中まで全部作ってある
sky('evening')
stone = mat('travertine', '#cdbfa8', wear=.12, res=1024); white = mat('plain', '#e6e1d8', rough=.85); marble = mat('marble', res=1024); green = mat('marble', '#3d5a4c', seed=4)
oak = mat('parquet', '#a98560', res=1024); wood = mat('wood', '#8b5d38'); walnut = mat('wood', '#5b3a25'); slat = mat('wood', '#a57b55'); terr = mat('terrazzo', '#d9d3c7', res=1024); deck = mat('planks', '#8a6647', wear=.2)
bronze = mat('metal', '#6a523c', rough=.32); black = mat('painted', '#1d1e20', rough=.4); brass = mat('metal', '#c79a4b', rough=.22); steel = mat('metal', '#c4c7c9', rough=.25); con = mat('concrete', '#a5a29b', wear=.2)
glass = mat('glass', '#1d2b2c', alpha=.13); clear_ = mat('glass', '#3a4c4c', alpha=.14); amber = mat('plain', '#8a4a16', rough=.08)
linen = mat('fabric', '#d6cdbd'); olive = mat('fabric', '#6b6f4c'); rust_ = mat('fabric', '#a4562f'); navy = mat('fabric', '#33415a'); tan = mat('leather', '#8f5a34'); dark = mat('leather', '#2c2522')
warm = mat('plain', '#ffd9a6', glow=5); bulb = mat('plain', '#ffc27a', glow=14); strip_ = mat('plain', '#ffcf96', glow=6); soil = mat('dirt', '#3b2f25'); leafA, leafB, leafC = mat('plain', '#4f6f34', rough=.55), mat('plain', '#6c8a42', rough=.55), mat('plain', '#36532b', rough=.5); bark = mat('bark')
n_ = [0]
def U(s='x'): n_[0] += 1; return f'{s}{n_[0]}'
def B(size, at, m, bevel=.008, rot=(0, 0, 0)): return box(U('b'), size, at, m, rot, bevel)
def C(r, h, at, m, r2=None, sides=20, rot=(0, 0, 0)): return cyl(U('c'), r, h, at, m, r2, rot, sides, .004)
def G(name, objs, places=None, rots=None):
    o = join(U(name), objs); return copies(o, places, rots) if places else o

# ===== 骨組み =====
G0, G1, G2, RF = 0, 4.6, 8.3, 11.9
def slab(z, rects, floor, th=.34, ceil=True):
    for x0, x1, y0, y1 in rects:
        B((x1 - x0, y1 - y0, .05), ((x0 + x1) / 2, (y0 + y1) / 2, z - .05), floor, 0); B((x1 - x0, y1 - y0, th - .05), ((x0 + x1) / 2, (y0 + y1) / 2, z - th), white, 0)
slab(G0, [(-8, 8, -6, 6)], terr, .3)
slab(G1, [(-8, 8, -6, 4.45), (-8, -.4, 4.45, 6), (7.3, 8, 4.45, 6)], oak)
slab(G2, [(-8, 8, -6, 3.0), (-8, -.4, 3.0, 4.45), (5.7, 8, 3.0, 4.45), (-8, 8, 4.45, 6)], oak)
slab(RF, [(-8, 8, -6, 4.45), (5.8, 8, 4.45, 6), (-8, -.2, 4.45, 6)], deck)
# 外まわりの白い帯。下に木の天井と細い明かり
for z, ov in ((G1, .75), (G2, 1.7), (RF, 1.0)):
    B((16.6, ov, .4), (.3 - .3, -6 - ov / 2, z - .37), white, .02); B((ov * .6, 12 + ov, .4), (8 + ov * .3, -ov / 2, z - .37), white, .02)
    B((16.4, ov - .12, .03), (0, -6 - ov / 2 + .02, z - .4), slat, 0); B((12, .03, .025), (2, -5.96, z - .42), strip_, 0); B((12.2, .05, .03), (1.9, -6 - ov + .16, z - .425), bronze, 0)
# 石の塔（階段とエレベーターの芯）
H = 14.3
B((3.8, .3, H), (-6.1, -6.1, -.3), stone, .02); B((.3, 12.2, H), (-8.05, 0, -.3), stone, .02)
B((.22, 4.2, H - .4), (-4.2, -3.9, -.3), stone, 0)
for z, h in ((G0, 4.26), (G1, 3.36), (G2, 3.26)): B((.22, 1.5, h), (-4.2, 5.2, z), white, 0); B((.22, 3.0, h - 2.5), (-4.2, 2.9, z + 2.5), white, 0); B((.22, .6, h), (-4.2, 1.1, z), white, 0); B((.22, 1.2, h - 2.3), (-4.2, .2, z + 2.3), white, 0); B((.22, 1.4, h), (-4.2, -1.1, z), stone, 0)
B((4.1, 12.2, .25), (-6.1, 0, H - .3), white, .02)
for i in range(3):
    x = -7.2 + i * .55; B((.1, .06, 9.6), (x, -6.27, 2.2), bronze, 0); B((.035, .07, 9.4), (x, -6.28, 2.3), strip_, 0)
text('縦名', '光の舘', .62, (-4.95, -6.27, 9.2), warm, vertical=True, depth=.05, font='mincho')
# 裏と横の壁
def wall_y(z, h, xs, y=5.9, m=white, wz=1.0, wh=1.7, ww=1.3):   # 窓のある壁
    e = [-4.2] + [v for x in xs for v in (x - ww / 2, x + ww / 2)] + [8]
    for a, b in zip(e[::2], e[1::2]): B((b - a, .22, h), ((a + b) / 2, y, z), m, 0)
    for x in xs:
        B((ww, .22, wz), (x, y, z), m, 0); B((ww, .22, h - wz - wh), (x, y, z + wz + wh), m, 0); B((ww, .02, wh), (x, y, z + wz), glass, 0)
        for dx in (-ww / 2 + .03, ww / 2 - .03, 0): B((.05, .12, wh), (x + dx, y, z + wz), bronze, 0)
        for dz in (0, wh - .05): B((ww, .12, .05), (x, y, z + wz + dz), bronze, 0)
        B((ww + .1, .34, .04), (x, y - .08, z + wz - .04), stone, .004)
wall_y(G0, 4.26, (-2.4, 6.6), wz=1.2, wh=2); wall_y(G1, 3.36, (-2.4, 6.4)); wall_y(G2, 3.26, (-2.6, 6.6))
# ガラスの外壁: 前と右
xs = [-4.1 + i * 1.484 for i in range(9)]
for z, h in ((G0, 4.2), (G1, 3.3), (G2, 3.2)):
    door = z == G0
    for i in range(8):
        cx = (xs[i] + xs[i + 1]) / 2
        if door and i in (3, 4): B((1.42, .02, h - 2.75), (cx, -5.72, z + 2.75), glass, 0); continue
        if z == G2 and i in (3, 4): continue
        B((1.42, .02, h), (cx, -5.72, z), glass, 0)
    G('m', [B((.06, .16, h), (0, 0, 0), bronze, .004), B((.03, .34, h), (0, -.24, 0), bronze, .004)], [(x, -5.72, z) for x in xs])
    B((11.9, .12, .07), (1.84, -5.72, z), bronze, 0); B((11.9, .12, .09), (1.84, -5.72, z + h - .05), bronze, 0)
    if door: B((11.9, .1, .06), (1.84, -5.72, z + 2.72), bronze, 0)
    ys = [-5.7 + i * 1.48 for i in range(5)]
    for i in range(4): B((.02, 1.42, h), (7.78, (ys[i] + ys[i + 1]) / 2, z), glass, 0)
    G('m', [B((.16, .06, h), (0, 0, 0), bronze, .004), B((.34, .03, h), (.24, 0, 0), bronze, .004)], [(7.78, y, z) for y in ys])
    B((.12, 5.95, .07), (7.78, -2.74, z), bronze, 0); B((.12, 5.95, .09), (7.78, -2.74, z + h - .05), bronze, 0)
    B((.2, 5.8, h + .1), (7.85, 3.05, z), white, 0)
copies(box('木格子', (.13, .05, 11.4), mat=slat, bevel=.004), [(8.05, .5 + i * .155, .3) for i in range(36)])
B((.05, 5.6, .07), (8.0, 3.2, 1.4), bronze, 0); B((.05, 5.6, .07), (8.0, 3.2, 6.6), bronze, 0); B((.05, 5.6, .07), (8.0, 3.2, 10.6), bronze, 0)
# 入口: 自動ドア（少し開いている）、ひさし、表札
for x, s in ((1.35, -1), (2.35, 1)):
    xx = 1.836 + s * (1.02); G('d', [B((1.0, .025, 2.6), (0, 0, .05), clear_, 0), B((1.0, .05, .06), (0, 0, .02), bronze), B((1.0, .05, .06), (0, 0, 2.62), bronze), B((.05, .05, 2.66), (-s * .5, 0, .02), bronze), C(.016, 1.3, (-s * .4, -.07, .7), brass)], [(xx, -5.66, 0)])
B((4.2, 2.0, .14), (1.84, -6.95, 2.86), bronze, .02); B((4.0, 1.8, .02), (1.84, -6.95, 2.845), slat, 0); G('dl', [C(.06, .02, (0, 0, 0), bulb, sides=12)], [(1.84 + a, -7, 2.83) for a in (-1.4, -.47, .47, 1.4)])
text('カフェ名', '喫茶と本 ひかり', .3, (1.84, -7.96, 2.9), brass, depth=.03, font='mincho')
# 3階のバルコニーの手すり
def rail(p0, p1, z, h=1.05):
    a, b = Vector(p0), Vector(p1); d = b - a; L = d.length; an = math.degrees(math.atan2(d.y, d.x)); c = (a + b) / 2; B((L, .02, h - .08), (c.x, c.y, z + .03), clear_, 0, (0, 0, an)); B((L, .06, .035), (c.x, c.y, z + h - .04), bronze, .008, (0, 0, an)); B((L, .07, .06), (c.x, c.y, z), bronze, 0, (0, 0, an))
rail((-4.1, -7.58), (9.0, -7.58), G2); rail((-4.1, -7.58), (-4.1, -6.2), G2); rail((-4.1, -6.85), (8.55, -6.85), RF, 1.1); rail((8.52, -6.85), (8.52, 6), RF, 1.1); rail((-8, 5.95), (8.5, 5.95), RF, 1.1); rail((-4.1, -6.85), (-4.1, -.2), RF, .9)

# ===== 階段 =====
def stair(x0, d, y, z0, rise, n, w=1.3):
    t = .28; h = rise / n; P = [(x0 + d * (i + .5) * t, y, z0 + (i + 1) * h - .06) for i in range(n)]; copies(box(U('段'), (.31, w, .06), mat=walnut, bevel=.008), P[:-1]); xe = x0 + d * n * t
    for s in (-1, 1):
        yy = y + s * (w / 2 + .03); an = math.degrees(math.atan2(rise, n * t)) * -d; L = math.hypot(rise, n * t); B((L, .04, .3), ((x0 + xe) / 2, yy, z0 + rise / 2 - .2), black, .004, (0, an, 0))
    yy = y - w / 2 - .06
    mesh(U('手すりガラス'), [(x0, yy, z0 + .1), (xe, yy, z0 + rise + .02), (xe, yy, z0 + rise + 1), (x0, yy, z0 + 1.05)], [(0, 1, 2, 3)], mat=clear_); tube(U('手すり'), [(x0, yy, z0 + 1.0), (xe, yy, z0 + rise + .97)], .025, brass, sides=8)
    copies(box(U('段明'), (.02, w - .2, .012), mat=strip_, bevel=0), [(p[0] - d * .12, y, p[2] - .012) for p in P[1:-1:2]])
stair(7.2, -1, 5.2, G0, 4.6, 26); stair(-.3, 1, 3.72, G1, 3.7, 21, 1.25); stair(5.7, -1, 5.2, G2, 3.6, 21)
rail((-.4, 4.4), (7.3, 4.4), G1, 1); rail((-.3, 2.98), (5.7, 2.98), G2, 1); rail((-.2, 4.42), (5.8, 4.42), RF, 1)

# ===== エレベーター、洗面 =====
for z in (G0, G1, G2):
    B((.06, 1.24, 2.34), (-4.12, .2, z), bronze, .01); G('ev', [B((.03, .57, 2.2), (0, -.29, 0), steel, .003), B((.03, .57, 2.2), (0, .29, 0), steel, .003)], [(-4.06, .2, z)]); B((.03, .1, .24), (-4.07, 1.08, z + 1.05), black); B((.04, .03, .03), (-4.055, 1.08, z + 1.18), bulb, 0); B((.04, .3, .1), (-4.07, .2, z + 2.42), black); text(U('階'), str({G0: 1, G1: 2, G2: 3}[z]) + 'F', .5, (-4.05, -1.1, z + 1.6), brass, rot=(90, 0, 90), depth=.02)
    B((3.6, 5.6, .02), (-6.1, 3.0, z), marble, 0); B((3.4, .12, 3.1), (-6.1, .9, z), white, 0); B((3.4, .5, .08), (-6.1, 5.4, z + .82), green, .01); B((3.2, .44, .5), (-6.1, 5.42, z + .3), walnut); B((3.0, .02, 1.2), (-6.1, 5.75, z + 1.15), mat('metal', '#dfe3e4', rough=.03), 0); B((3.0, .03, .03), (-6.1, 5.74, z + 2.38), strip_, 0)
    G('sk', [lathe(U('l'), [(0, .02), (.17, .02), (.21, .12), (.2, .12), (.15, .04), (0, .04)], (0, 0, 0), white, sides=24), tube(U('t'), [(0, .2, 0), (0, .2, .3), (0, .1, .32)], .012, brass, 8, True)], [(-6.8, 5.35, z + .9), (-5.4, 5.35, z + .9)])

# ===== 家具の部品 =====
def legs(w, d, h, r=.018, m=walnut, sp=.04): return [tube(U('l'), [(sx * w / 2, sy * d / 2, h), (sx * (w / 2 + sp), sy * (d / 2 + sp), 0)], [r, r * .7], m, 8) for sx in (-1, 1) for sy in (-1, 1)]
def chair(seat, m=walnut):
    back = [(.24 * sin(a), .2 - .08 * (1 - cos(a)) * 1.2, .62 + .02 * cos(a)) for a in range(-80, 81, 20)]
    return [cushion((.46, .45, .07), (0, -.02, .43), seat), tube(U('t'), back, .02, m, 8), tube(U('t'), [(p[0], p[1] + .02, p[2] + .16) for p in back], .022, m, 8), *[tube(U('t'), [(back[i][0], back[i][1], .44), (back[i][0], back[i][1] + .02, .79)], .012, m, 6) for i in (0, 2, 4, 6, 8)], *legs(.34, .32, .45)]
def table(r, h=.74, top=marble): return [lathe(U('t'), [(0, h - .03), (r - .02, h - .03), (r, h - .015), (r - .01, h), (0, h)], (0, 0, 0), top, sides=36), C(.03, h - .05, (0, 0, .02), brass), C(r * .55, .02, (0, 0, 0), brass, sides=28)]
def cup(p, m=white): return [lathe(U('c'), [(0, 0), (.028, 0), (.04, .055), (.036, .055), (.025, .008), (0, .008)], p, m, sides=14), lathe(U('c'), [(0, 0), (.05, .002), (.066, .01), (0, .006)], (p[0], p[1], p[2] - .004), m, sides=16)]
def cushion(s, at, m, rot=(0, 0, 0)): return smooth(box(U('q'), s, at, m, rot, min(s) * .3), 1)
def sofa(w, m, pill=(rust_, linen)):
    n = max(2, round(w / .85)); o = [B((w, .86, .16), (0, 0, .16), walnut, .02), *[C(.022, .16, (sx * (w / 2 - .12), sy * .33, 0), brass) for sx in (-1, 1) for sy in (-1, 1)]]
    for i in range(n): x = (i - (n - 1) / 2) * (w - .36) / n; o += [cushion(((w - .3) / n, .78, .25), (x, -.05, .29), m), cushion(((w - .3) / n, .26, .54), (x, .3, .42), m, (-9, 0, 0))]
    for s in (-1, 1): o.append(cushion((.24, .92, .5), (s * (w / 2 - .06), 0, .2), m))
    for i, p in enumerate(pill): o.append(cushion((.44, .17, .42), ((-1) ** i * (w / 2 - .5), .06, .5), p, (-20, 0, (-1) ** i * 9)))
    return o
def pendant(L, r=.19, m=brass, h=.2): return [tube(U('t'), [(0, 0, 0), (0, 0, -L)], .006, black, 6), lathe(U('p'), [(.03, h + .03), (.045, h), (r * .7, h * .5), (r, 0), (r - .008, 0), (r * .68, h * .48), (.03, h - .01)], (0, 0, -L - h), m, sides=28), ball(U('b'), .05, (0, 0, -L - h + .02), bulb, detail=2)]
def globe(L, r=.13): return [tube(U('t'), [(0, 0, 0), (0, 0, -L)], .005, brass, 6), C(.03, .05, (0, 0, -L - .03), brass), ball(U('g'), r, (0, 0, -L - 2 * r - .02), warm, detail=3)]
def vase(p, h=.26, m=None): return lathe(U('v'), [(0, 0), (.05, 0), (.085, h * .35), (.05, h * .8), (.055, h), (.045, h), (.04, h * .8), (0, h * .7)], p, m or green, sides=20)
BOOK = [mat('plain', c, rough=.7) for c in ('#7b2f2a', '#294a5c', '#c2a15a', '#d9d1bf', '#3f4c36', '#1f2226', '#a8653c', '#8a93a0')]
def books(w, p, seed=0, flat=False):
    q = random.Random(seed); x = 0; o = []
    while x < w - .05:
        t = q.uniform(.018, .05); h = q.uniform(.19, .29); d = q.uniform(.14, .19); a = 0 if q.random() < .93 else 9; o.append(B((t * .94, d, h), (p[0] + x + t / 2, p[1], p[2]), q.choice(BOOK), 0, (0, a, 0))); x += t + (.03 if a else 0)
        if q.random() < .06: x += q.uniform(.08, .22)
    return o
def shelf(w, h, rows, seed=0, d=.3, fill=.95):
    o = [B((w, .02, h), (0, d / 2, 0), walnut, 0), *[B((.035, d, h), (s * w / 2, 0, 0), walnut, .003) for s in (-1, 1)]]
    for i in range(rows + 1): o.append(B((w, d, .03), (0, 0, i * (h - .03) / rows), walnut, .003))
    for i in range(rows): z = i * (h - .03) / rows + .03; o += books(w * fill, (-w / 2 + .04, .02, z), seed * 31 + i); o.append(B((w - .1, .012, .008), (0, -d / 2 + .03, (i + 1) * (h - .03) / rows - .008), strip_, 0))
    return o

# ===== 植物 =====
def leaves(name, pts, size, mats, seed=0, up=.35):
    q = np.random.default_rng(seed); n = len(pts); d = q.standard_normal((n, 3)); d[:, 2] = np.abs(d[:, 2]) * .4 - .15 + up * q.random(n); d /= np.linalg.norm(d, axis=1, keepdims=True); s = np.cross(d, q.standard_normal((n, 3))); s /= np.linalg.norm(s, axis=1, keepdims=True); nn = np.cross(d, s); L = size * q.uniform(.65, 1.25, n)[:, None]; w = L * .3
    P = np.asarray(pts); V = np.stack([P, P + d * L * .45 + s * w - nn * L * .06, P + d * L - nn * L * .16, P + d * L * .45 - s * w - nn * L * .06, P + d * L * .5 + nn * L * .05], 1).reshape(-1, 3); b = np.arange(n)[:, None] * 5; F = np.concatenate([b + [0, 1, 4], b + [1, 2, 4], b + [0, 4, 3], b + [4, 2, 3]], 1).reshape(-1, 3)
    o = mesh(U(name), V.tolist(), F.tolist(), mat=mats[0], smooth=180)
    for m in mats[1:]: o.data.materials.append(m)
    o.data.polygons.foreach_set('material_index', np.repeat(q.integers(0, len(mats), n), 4).astype(np.int32)); return o
def tree(h, r, seed=0, n=2600, size=.13, trunk=.07):
    q = np.random.default_rng(seed); o = []; tips = []
    for k in range(3 if h > 3 else 2):   # 株立ち
        a = q.uniform(0, 6.28); b = np.array([.12 * math.cos(a + k * 2.1), .12 * math.sin(a + k * 2.1), 0]); P = [b]; d = np.array([math.cos(a + k * 2.1) * .22, math.sin(a + k * 2.1) * .22, 1])
        for i in range(6): P.append(P[-1] + d * h * .13 + q.normal(0, .03, 3) * h * .25)
        o.append(tube(U('幹'), [tuple(p) for p in P], [trunk * (1 - i / 9) for i in range(7)], bark, 8, True))
        for i in range(2, 7):
            for j in range(3):
                e = P[i] + np.array([*(q.normal(0, 1, 2) * r * .55), q.uniform(.1, .5) * r]); m = (P[i] + e) / 2 + np.array([0, 0, .08 * r]); o.append(tube(U('枝'), [tuple(P[i]), tuple(m), tuple(e)], [trunk * .4, trunk * .25, trunk * .08], bark, 5, True)); tips += [e, m * .4 + e * .6]
    tips = np.array(tips); i = q.integers(0, len(tips), n); pts = tips[i] + q.normal(0, 1, (n, 3)) * r * np.array([.24, .24, .17]); return o + [leaves('葉', pts, size, (leafA, leafB, leafC, leafA), seed)]
def bush(w, d, h, n, size=.07, seed=0): q = np.random.default_rng(seed); p = q.random((n, 3)) * [w, d, h] - [w / 2, d / 2, 0]; p[:, 2] = h * (1 - q.random(n) ** 2 * .7) * (1 - .25 * (np.abs(p[:, 0] / w * 2) ** 4 + np.abs(p[:, 1] / d * 2) ** 4) / 2); return leaves('しげみ', p, size, (leafA, leafB, leafC), seed, .7)
def potplant(seed=0, h=1.3, m=None):   # 大きな葉の鉢植え
    q = random.Random(seed); o = [lathe(U('鉢'), [(0, 0), (.17, 0), (.24, .42), (.21, .42), (.19, .36), (0, .36)], (0, 0, 0), m or white, sides=28), C(.2, .02, (0, 0, .35), soil)]
    for i in range(13):
        a = i * 137.5; L = h * q.uniform(.45, .85); tip = (cos(a) * L * .55, sin(a) * L * .55, .36 + L * .85); o.append(tube(U('茎'), [(0, 0, .36), (tip[0] * .35, tip[1] * .35, .36 + L * .55), tip], .008, leafC, 5, True)); s = q.uniform(.17, .27)
        V = [(0, 0, 0)]; F = []
        for t, w in ((.2, .62), (.5, .8), (.8, .5)): V += [(-w * s, t * s * 2, -.05 * s), (0, t * s * 2, .1 * s), (w * s, t * s * 2, -.05 * s)]
        V.append((0, 2 * s, -.1 * s)); F = [(0, 2, 1), (0, 3, 2), (1, 2, 5, 4), (2, 3, 6, 5), (4, 5, 8, 7), (5, 6, 9, 8), (7, 8, 10), (8, 9, 10)]; o.append(mesh(U('葉'), V, F, tip, leafC if i % 3 else leafA, (-28, 0, a - 90), 180))
    return o

# ===== 1階: 喫茶 =====
B((5.6, .72, 1.02), (.2, 2.2, 0), green, .01); B((5.8, .86, .06), (.2, 2.17, 1.02), marble, .012); copies(box('腰板', (.045, .03, .9), mat=slat, bevel=.004), [(-2.52 + i * .085, 1.825, .06) for i in range(65)]); B((5.5, .02, .02), (.2, 1.86, .98), strip_, 0)
G('席', [C(.19, .02, (0, 0, 0), brass, sides=24), C(.025, .68, (0, 0, .02), brass), cushion((.4, .4, .1), (0, 0, .68), tan), tube(U('t'), [(.16 * cos(a), .16 * sin(a), .28) for a in range(0, 360, 24)], .01, brass, 6, close=True)], [(-1.9 + i * .85, 1.35, 0) for i in range(6)])
G('吊り', pendant(1.35, .2), [(-1.9 + i * 1.05, 1.95, 4.24) for i in range(5)])
# 棚とびん
o = [B((5.4, .04, 2.5), (.2, 3.0, 1.0), walnut, 0)]
for k in range(4): o += [B((5.4, .3, .035), (.2, 2.86, 1.35 + k * .5), walnut, .004), B((5.3, .015, .01), (.2, 2.73, 1.34 + k * .5), strip_, 0)]
G('棚', o); B((5.4, .5, .9), (.2, 2.95 + .1, 0), walnut)
bot = lambda m, h=.3: [lathe(U('び'), [(0, 0), (.04, 0), (.042, h * .55), (.016, h * .75), (.016, h), (0, h)], (0, 0, 0), m, sides=12), C(.018, .03, (0, 0, h - .01), brass, sides=10)]
q = random.Random(3); P = [(-2.35 + i * .105 + q.uniform(-.015, .015), 2.86 + q.uniform(-.05, .05), 1.385 + k * .5) for k in range(3) for i in range(50) if q.random() < .8]; q.shuffle(P)
for i, m in enumerate((amber, mat('plain', '#2c5f3f', rough=.08), mat('plain', '#cfd9d2', rough=.06), mat('plain', '#8d2420', rough=.08))): G('瓶', bot(m, .26 + i * .025), P[i::4])
G('皿', [lathe(U('皿'), [(0, .01 * i), (.09, .012 * i + .012), (0, .012 * i + .008)], (0, 0, 0), white, sides=18) for i in range(6)] , [(-2.1 + i * .5, 2.86, 2.885) for i in range(10)])
# エスプレッソマシン、菓子のケース
G('機械', [B((.95, .5, .42), (0, 0, .1), steel, .03), B((.98, .54, .05), (0, 0, .52), black, .01), B((.9, .5, .06), (0, 0, .02), black), *[C(.035, .1, (x, -.27, .3), steel) for x in (-.25, .1)], *[tube(U('t'), [(x, -.28, .31), (x, -.46, .29)], .014, walnut, 8) for x in (-.25, .1)], tube(U('t'), [(.38, -.24, .4), (.4, -.34, .3), (.4, -.36, .14)], .008, steel, 6, True), *[c for i in range(6) for c in cup((-.38 + i * .15, .02, .575))]], [(-1.6, 2.35, 1.08)])
case = [B((1.3, .5, .03), (0, 0, z), marble if z == 0 else clear_, 0) for z in (0, .24, .47)] + [B((1.3, .012, .5), (0, -.25, 0), clear_, 0), *[B((.012, .5, .5), (s * .65, 0, 0), clear_, 0) for s in (-1, 1)], B((1.28, .02, .012), (0, -.22, .46), strip_, 0)]
for i in range(8): x = -.52 + i * .15; case += [lathe(U('菓'), [(0, 0), (.045, 0), (.055, .045), (.04, .075), (0, .09)], (x, -.05, .03), mat('plain', ('#c98a4b', '#5a2f1c', '#e8d3a2', '#b5403c')[i % 4], rough=.6), sides=12), ball(U('菓'), (.055, .035, .025), (x, -.02, .27), mat('plain', ('#c07f3d', '#d9a35c')[i % 2], rough=.55), detail=2)]
G('ケース', case, [(1.9, 2.2, 1.08)])
G('杯', [c for i in range(3) for c in cup((i * .3, 0, 0))], [(-.5, 1.95, 1.084)])
# 客席
G('椅子', chair(tan), [(-2.6, -4.55, 0), (-2.6, -3.15, 0), (-.3, -4.55, 0), (-.3, -3.15, 0), (4.6, -4.75, 0), (4.6, -3.35, 0), (6.7, -4.75, 0), (6.7, -3.35, 0)], [(0, 0, a) for a in (180, 0, 176, 4, 182, -3, 180, 5)])
G('卓', table(.42), [(-2.6, -3.85, 0), (-.3, -3.85, 0), (4.6, -4.05, 0), (6.7, -4.05, 0)]); G('珈琲', [*cup((-.12, -.16, 0)), *cup((.12, .16, 0)), vase((0, 0, 0), .16, clear_), leaves('花', np.random.default_rng(1).normal(0, .035, (26, 3)) + [0, 0, .22], .05, (mat('plain', '#e9d6c8'), leafB))], [(-2.6, -3.85, .745), (-.3, -3.85, .745), (4.6, -4.05, .745), (6.7, -4.05, .745)])
G('丸灯', globe(1.5, .15), [(-2.6, -3.85, 4.24), (-.3, -3.85, 4.24), (4.6, -4.05, 4.24), (6.7, -4.05, 4.24)])
G('長いす', sofa(2.6, olive), [(5.9, .55, 0)], [(0, 0, 0)]); G('長いす', sofa(1.75, olive, (linen,)), [(7.15, -1.35, 0)], [(0, 0, -90)]); B((3.2, 2.4, .015), (5.6, -.85, 0), mat('fabric', '#b9a88c'), 0); G('低卓', [lathe(U('t'), [(0, .3), (.48, .3), (.5, .33), (.49, .35), (0, .35)], (0, 0, 0), walnut, sides=36), *legs(.5, .5, .31), *books(.12, (-.2, .1, .35), 5), *cup((.18, -.12, .355))], [(5.7, -.75, 0)])
G('大木', [lathe(U('大鉢'), [(0, 0), (.42, 0), (.55, .55), (.5, .55), (.46, .48), (0, .48)], (0, 0, 0), con, sides=36), C(.47, .02, (0, 0, .47), soil), *[move(p, (0, 0, .45)) for p in tree(3.2, 1.05, 5, 1500, .12, .045)]], [(2.6, -1.0, 0)])
G('鉢', potplant(1), [(-3.6, -5.2, 0), (7.2, 1.6, 0)]); G('鉢', potplant(2, 1.0, con), [(-3.55, 3.4, 0), (3.6, 1.9, 0)])
copies(box('天井木', (.06, 9.9, .09), mat=slat, bevel=.004), [(-3.95 + i * .2, -.75, 4.15) for i in range(58) if True])
# 絵
for (x, y, z, w, h, r), cs in zip(((-4.08, -4.2, 1.5, 1.1, 1.5, 90), (-4.08, -2.6, 1.5, 1.1, 1.5, 90), (2.2, 5.77, G2 + .9, 1.6, 1.2, 0), (-4.08, -4.0, G2 + 1.3, 1.6, 1.1, 90), (-4.08, -3.6, G1 + 1.3, 1.5, 1.1, 90)), (('#d9b48a', '#8c3f2b', '#2f3f4a'), ('#e3d8c2', '#3d5a4c', '#c98f4a'), ('#ddd3c2', '#4f6a7a', '#c46a3c'), ('#20303c', '#d8a24a', '#e8e0d0'), ('#efe7d8', '#6e2f2a', '#2a3a4a'))):
    a = [B((w, .04, h), (0, 0, 0), black, .004), B((w - .06, .05, h - .06), (0, 0, .03), mat('plain', cs[0], rough=.8), 0), lathe(U('絵'), [(0, 0), (w * .24, 0), (w * .24, .006), (0, .006)], (w * .08, -.024, h * .6), mat('plain', cs[1], rough=.8), (90, 0, 0), 40), B((w * .7, .056, h * .2), (-w * .06, 0, h * .16), mat('plain', cs[2], rough=.8), 0)]; G('絵', a, [(x, y, z)], [(0, 0, r)])

# ===== 2階: ライブラリー =====
for i, x in enumerate((-3.0, -.9)): G('本棚', shelf(1.9, 3.1, 8, i + 1), [(x, 5.55, G1) if x < -2 else (x, 5.55, G1)]) if i == 0 else None
G('本棚', shelf(2.4, 3.1, 8, 7), [(-4.0, -4.4, G1)], [(0, 0, 90)]); G('本棚', shelf(2.4, 3.1, 8, 9), [(7.6, 1.9, G1), ], [(0, 0, -90)]); G('本棚', shelf(1.9, 1.25, 3, 11, .34), [(-1.6, 1.6, G1), (.35, 1.6, G1)]); G('本棚', shelf(1.9, 1.25, 3, 12, .34), [(-1.6, 1.96, G1), (.35, 1.96, G1)], [(0, 0, 180)] * 2)
B((4.6, 1.15, .06), (.6, -3.7, G1 + .7), walnut, .015); G('脚', [B((.06, 1.0, .7), (0, 0, 0), black, .006), B((.3, 1.0, .03), (0, 0, 0), black)], [(-1.4, -3.7, G1), (2.6, -3.7, G1)])
G('椅子', chair(navy), [(-.9 + i * 1.0, -4.55, G1) for i in range(4)] + [(-.9 + i * 1.0, -2.85, G1) for i in range(4)], [(0, 0, 180 + a) for a in (4, -3, 0, 6)] + [(0, 0, a) for a in (-4, 0, 5, 14)])
G('机灯', [C(.09, .015, (0, 0, 0), brass), C(.01, .34, (0, 0, 0), brass), lathe(U('笠'), [(0, .06), (.05, .055), (.13, 0), (.125, 0), (.045, .05), (0, .052)], (0, 0, .32), mat('painted', '#23493a', rough=.2), sides=26), ball(U('b'), .028, (0, 0, .315), bulb, detail=2)], [(-1.0, -3.7, G1 + .76), (.6, -3.7, G1 + .76), (2.2, -3.7, G1 + .76)])
G('PC', [B((.33, .23, .012), (0, 0, 0), steel, .004), B((.33, .008, .22), (0, .13, .01), black, .003, (-14, 0, 0)), B((.31, .004, .2), (0, .1235, .02), mat('plain', '#9fc4dc', glow=1.5), 0, (-14, 0, 0)), B((.28, .1, .003), (0, .03, .012), black, 0)], [(-.9, -4.0, G1 + .76), (1.1, -4.0, G1 + .76), (.15, -3.4, G1 + .76)], [(0, 0, 180), (0, 0, 176), (0, 0, 0)]); G('積本', [B((.2 - i * .012, .27 - i * .01, .032), (0, 0, i * .033), BOOK[i], .003, (0, 0, i * 11 % 17)) for i in range(5)], [(1.75, -3.35, G1 + .76), (-1.45, -3.9, G1 + .76), (4.55, -.55, G1 + .36)])
G('吊り', pendant(1.05, .26, black, .24), [(-.7, -3.7, G1 + 3.36), (.6, -3.7, G1 + 3.36), (1.9, -3.7, G1 + 3.36)])
def lounge(m): return [cushion((.72, .72, .2), (0, 0, .3), m), cushion((.72, .2, .66), (0, .34, .4), m, (-14, 0, 0)), *[cushion((.16, .72, .3), (s * .4, .02, .34), m) for s in (-1, 1)], *legs(.56, .54, .32, .02)]
G('安楽椅子', lounge(rust_), [(4.4, -4.3, G1), (6.6, -4.2, G1), (6.3, -.3, G1)], [(0, 0, 150), (0, 0, 215), (0, 0, -60)]); G('安楽椅子', lounge(linen), [(3.4, -.2, G1), (4.7, .9, G1)], [(0, 0, 75), (0, 0, 5)]); G('小卓', table(.27, .5, walnut), [(5.5, -4.6, G1)]); G('小卓', [lathe(U('t'), [(0, .31), (.5, .31), (.52, .34), (0, .36)], (0, 0, 0), marble, sides=36), *legs(.5, .5, .32, .02, brass)], [(4.75, -.6, G1)])
B((3.7, 3.0, .015), (4.9, -.4, G1), mat('fabric', '#6f3b2e'), 0); B((3.4, 2.7, .02), (4.9, -.4, G1), mat('fabric', '#c8b08a', seed=3), 0); G('床灯', [C(.16, .02, (0, 0, 0), black), C(.012, 1.6, (0, 0, 0), brass), lathe(U('笠'), [(.12, .26), (.2, 0), (.196, 0), (.117, .26)], (0, 0, 1.45), mat('plain', '#ffe3bd', glow=2.2), sides=28)], [(6.95, .6, G1), (-3.7, -2.7, G1), (-3.6, 1.7, G2), (7.2, -5.1, G2)])
G('鉢', potplant(4, 1.5), [(7.1, -5.1, G1), (-3.6, 2.9, G1), (2.4, 2.1, G1)])
copies(box('天井木2', (11.6, .06, .08), mat=slat, bevel=.004), [(1.8, -5.5 + i * .24, G1 + 3.27) for i in range(34)])

# ===== 3階: 住まい =====
G('ソファ', sofa(3.0, linen, (rust_, navy)), [(5.2, .6, G2)]); G('ソファ', lounge(tan), [(3.1, -.9, G2), (7.0, -1.2, G2)], [(0, 0, 70), (0, 0, -80)]); B((4.4, 3.2, .015), (5.1, -.9, G2), mat('fabric', '#cfc4b0', seed=5), 0)
G('低卓', [B((1.3, .7, .05), (0, 0, .33), marble, .012), B((1.1, .5, .03), (0, 0, .12), walnut), *[B((.03, .03, .33), (sx * .58, sy * .28, 0), brass, 0) for sx in (-1, 1) for sy in (-1, 1)], vase((-.35, .05, .38), .24), leaves('枝葉', np.random.default_rng(4).normal(0, .09, (60, 3)) + [-.35, .05, .78], .08, (leafB, leafA)), *[B((.22, .3, .03), (.3, 0, .38 + i * .031), BOOK[i + 2], .003, (0, 0, i * 8)) for i in range(3)]], [(5.1, -1.0, G2)])
# 台所
B((3.0, .95, .88), (.3, .0, G2), walnut, .01); B((3.2, 1.1, .06), (.3, 0, G2 + .88), marble, .012); B((3.1, .02, .05), (.3, -.5, G2 + .8), strip_, 0); G('高椅子', [cushion((.4, .38, .09), (0, 0, .64), linen), tube(U('t'), [(.19 * sin(a), .16, .82 + 0 * a) for a in (-70, -35, 0, 35, 70)], .014, walnut, 7), *legs(.3, .3, .66, .016), tube(U('t'), [(-.19, -.19, .24), (.19, -.19, .24)], .009, brass, 6)], [(-.65 + i * .95, -.95, G2) for i in range(3)], [(0, 0, 180)] * 3); G('丸灯', globe(.85, .12), [(-.65 + i * .95, 0, G2 + 3.26) for i in range(3)])
B((3.6, .62, .88), (-2.1 + .1, 2.4, G2), mat('painted', '#34473f', rough=.45), .008); B((3.6, .66, .04), (-2.0, 2.39, G2 + .88), marble); B((3.6, .04, 2.6), (-2.0, 2.73, G2), green, 0); B((3.6, .04, 2.6), (-2.0, 2.79, G2), white, 0); B((3.3, .28, .04), (-2.0, 2.56, G2 + 1.55), walnut); B((3.2, .02, .012), (-2.0, 2.5, G2 + 1.54), strip_, 0); G('器', [*cup((0, 0, 0)), *cup((.13, 0, 0)), vase((.32, 0, 0), .2, white), lathe(U('b'), [(0, 0), (.05, 0), (.1, .07), (.095, .07), (0, .01)], (.55, 0, 0), stone, sides=20)], [(-3.4, 2.56, G2 + 1.59), (-2.5, 2.56, G2 + 1.59), (-1.6, 2.56, G2 + 1.59)]); B((.6, .5, .012), (-1.4, 2.4, G2 + .92), black, .002); tube('蛇口', [(-2.7, 2.62, G2 + .9), (-2.7, 2.62, G2 + 1.28), (-2.7, 2.42, G2 + 1.3), (-2.7, 2.42, G2 + 1.18)], .014, brass, 8, True); G('果物', [lathe(U('b'), [(0, 0), (.1, .01), (.17, .09), (.165, .09), (0, .02)], (0, 0, 0), brass, sides=24), *[ball(U('o'), .04, (.07 * cos(a), .07 * sin(a), .04), mat('plain', c, rough=.45), detail=2) for a, c in ((0, '#c8502c'), (90, '#d99a2f'), (180, '#c8502c'), (270, '#7d9a3a'))]], [(1.2, .05, G2 + .94)])
# 寝る所（格子で仕切る）
copies(box('仕切り', (.05, .09, 3.2), mat=slat, bevel=.004), [(-.9, -5.4 + i * .17, G2) for i in range(20)]); G('寝台', [B((1.9, 2.15, .24), (0, 0, .08), walnut, .02), cushion((1.86, 2.1, .3), (0, 0, .26), linen), cushion((1.96, 1.5, .2), (0, -.36, .42), mat('fabric', '#e9e3d6')), cushion((1.98, .55, .13), (0, -.72, .53), rust_), *[cushion((.72, .42, .2), (s * .46, .76, .5), mat('fabric', '#f1ece2'), (18, 0, 0)) for s in (-1, 1)], B((2.5, .08, 1.15), (0, 1.12, 0), tan, .03)], [(-2.75, -3.6, G2)], [(0, 0, 90)]) ; G('枕元', [B((.42, .4, .42), (0, 0, .05), walnut, .01), C(.05, .16, (0, 0, .47), brass), ball(U('g'), .09, (0, 0, .62), warm, detail=2)], [(-3.75, -5.1, G2), (-3.75, -2.1, G2)])
def curtain(w, h): return mesh(U('幕'), [(-w / 2 + w * i / 60, .05 * math.sin(i * .95) + .012 * math.sin(i * 2.7), z * h) for z in (0, .5, 1) for i in range(61)], [(r * 61 + i, r * 61 + i + 1, r * 61 + 62 + i, r * 61 + 61 + i) for r in range(2) for i in range(60)], mat=mat('fabric', '#e6dfd0', seed=8), smooth=180)
G('カーテン', [curtain(1.1, 3.15)], [(-3.45, -5.5, G2 + .02), (-1.6, -5.5, G2 + .02), (6.9, -5.5, G2 + .02)]); G('鉢', potplant(6, 1.4, con), [(7.2, 1.7, G2), (2.3, -5.1, G2)])
copies(box('天井木3', (.06, 8.4, .07), mat=slat, bevel=.004), [(2.6 + i * .2, -1.6, RF - .42) for i in range(26)])
G('食卓', [B((2.2, 1.0, .05), (0, 0, .7), wood, .012), *legs(1.8, .7, .71, .03, wood)], [(2.6, -3.6, G2)]); G('椅子', chair(linen, wood), [(1.95, -4.4, G2), (3.2, -4.4, G2), (1.95, -2.8, G2), (3.2, -2.8, G2)], [(0, 0, 180), (0, 0, 184), (0, 0, 0), (0, 0, -6)]); G('皿', [lathe(U('皿'), [(0, 0), (.07, .002), (.12, .018), (0, .008)], (0, 0, 0), white, sides=22)], [(x, y, G2 + .752) for x in (1.95, 3.2) for y in (-3.95, -3.25)]); G('吊り', pendant(1.1, .34, linen, .22), [(2.6, -3.6, G2 + 3.2)])

# ===== 屋上: 庭と水 =====
B((5.4, 2.5, .5), (5.2, -4.6, RF), stone, .02); B((5.0, 2.1, .02), (5.2, -4.6, RF + .47), mat('water', '#2f7f86', alpha=.82), 0); B((5.02, .03, .02), (5.2, -3.57, RF + .44), strip_, 0); B((5.02, .03, .02), (5.2, -5.63, RF + .44), strip_, 0)
for x in (-3.4, -.1, 2.1):
    for y in (-5.6, -2.6): B((.12, .12, 2.6), (x, y, RF), walnut) if x != 2.1 or True else None
for y in (-5.6, -2.6): B((5.9, .1, .2), (-.65, y, RF + 2.6), walnut)
copies(box('棚木', (.05, 3.5, .14), mat=slat, bevel=.004), [(-3.4 + i * .23, -4.1, RF + 2.78) for i in range(25)]); G('外ソファ', sofa(2.3, linen, (olive, rust_)), [(-2.0, -3.0, RF)]); G('外ソファ', lounge(linen), [(-2.9, -4.9, RF), (-1.0, -4.9, RF)], [(0, 0, 160), (0, 0, 200)]); G('火', [lathe(U('火鉢'), [(0, 0), (.3, 0), (.42, .32), (.36, .34), (.3, .26), (0, .26)], (0, 0, 0), con, sides=30), *[ball(U('炎'), (.05, .05, .11), (.12 * cos(a), .12 * sin(a), .27), bulb, detail=2) for a in range(0, 360, 60)]], [(-2.0, -4.2, RF)])
for i in range(3): a = [(-3.4 + 5.5 * t / 12, -5.5 + i * 1.4, RF + 2.62 - .16 * math.sin(math.pi * t / 12)) for t in range(13)]; tube(U('線'), a, .005, black, 5); copies(ball(U('球'), .035, mat=bulb, detail=1), [(p[0], p[1], p[2] - .08) for p in a[1:-1:2]])
def planter(w, d, at, n, h=.5, seed=0): B((w, d, h), at, con, .015); B((w - .1, d - .1, .02), (at[0], at[1], at[2] + h - .03), soil, 0); o = bush(w - .08, d - .05, .42, n, .075, seed); o.location = (at[0], at[1], at[2] + h - .06)
planter(5.0, .55, (-1.0, 3.6, RF), 1500, seed=1); planter(.55, 5.2, (7.9, .3, RF), 1500, seed=2); planter(3.6, .5, (-2.1, -6.45, RF), 1100, .4, 3)
T1 = G('木', tree(3.4, 1.15, 11, 2600, .12, .05)); T2 = G('木', tree(4.6, 1.5, 12, 3600, .14, .07)); copies(T1, [(-3.0, 1.6, RF + .42), (6.9, 2.6, RF + .42), (2.0, .6, RF + .42), (-10.4, -7.6, .1), (10.8, 1.5, 0), (10.9, -8.6, .1)], [(0, 0, a) for a in (0, 80, 200, 140, 40, 250)]); copies(T2, [(-7.4, -9.3, .1), (8.2, -9.6, .1), (-11.2, -1.5, 0), (11.4, -3.6, 0), (-10.8, 4.6, 0)], [(0, 0, a) for a in (0, 130, 220, 310, 70)])
G('木鉢', [B((1.1, 1.1, .5), (0, 0, 0), con, .02), B((1.0, 1.0, .02), (0, 0, .46), soil, 0)], [(-3.0, 1.6, RF), (6.9, 2.6, RF), (2.0, .6, RF)]); G('寝いす', [B((.66, 1.9, .06), (0, 0, .26), slat, .01), cushion((.62, 1.25, .1), (0, -.3, .31), linen), cushion((.62, .7, .1), (0, .6, .42), linen, (32, 0, 0)), *legs(.5, 1.6, .27, .022, slat, 0)], [(4.0, -2.3, RF), (5.1, -2.3, RF), (6.2, -2.3, RF)])
# 塔屋（屋上への出口）
B((6.6, .1, 2.7), (2.9, 5.93, RF), glass, 0); [B((.03, 1.5, 2.7), (x, 5.2, RF), glass, 0) for x in (-.35, 6.0)]; B((6.9, 1.9, .16), (2.8, 5.15, RF + 2.7), bronze, .01)

# ===== 外 =====
pave = mat('stone', '#aaa59b', wear=.1, size=1.5); B((30, 24, .2), (0, 0, -.5), pave, 0); B((17.4, 13.6, .3), (0, -.6, -.31), stone, .02); B((40, 7, .12), (0, -16.6, -.5), mat('asphalt', '#3a3b3e'), 0); B((40, .25, .22), (0, -13.05, -.5), con, .02); copies(box('白線', (1.6, .12, .012), mat=white, bevel=0), [(-15 + i * 3.4, -16.6, -.385) for i in range(10)])
for i in range(2): B((5.2 + i * .8, .45, .15), (1.84, -7.55 - i * .42, -.16 - i * .15), stone, .012)
for x, w in ((-6.3, 5.6), (6.9, 6.2)): B((w, 1.5, .55), (x, -9.3, -.32), stone, .02); B((w - .16, 1.34, .02), (x, -9.3, .2), soil, 0); o = bush(w - .1, 1.35, .5, 3200, .085, int(w * 10)); o.location = (x, -9.3, .2); B((w - .2, .02, .025), (x, -10.07, -.12), strip_, 0); B((w - .8, .42, .07), (x, -10.35, .02), slat, .01); [B((.08, .36, .3), (x + s * (w / 2 - .7), -10.35, -.3), black) for s in (-1, 1)]
G('低灯', [C(.05, .62, (0, 0, 0), black), C(.055, .06, (0, 0, .56), bulb), C(.06, .02, (0, 0, .62), black)], [(x, y, -.3) for x, y in ((-1.4, -8.4), (-1.4, -10.4), (-1.4, -12.2), (5.0, -7.9), (3.3, -10.9), (3.3, -12.4), (10.4, -6), (-9.8, -5))]); G('自転車置場', [tube(U('輪'), [(0, .35 * cos(a), .35 + .35 * sin(a)) for a in range(0, 181, 15)], .02, steel, 8)], [(8.6 + i * .5, -11.6, -.3) for i in range(4)])
human('客', 'female', 29, seed=4, race='asian', hair='bob', pose={'base': 'sit', 'elbow_R': 95, 'arm_R': (35, 5)}, expression='smile', clothes={'top': ('sweater', '#c9b48f'), 'bottom': ('pants', '#33363c')}, at=(4.6, -4.62, .015), rot=180, detail=.5) if False else None

for p, w in (((-1.4, -3.4, 3.0), 70), ((5.6, -3.4, 3.0), 70), ((.2, 1.5, 3.0), 60), ((5.4, .2, 2.6), 45), ((.6, -3.6, G1 + 2.5), 70), ((5.0, -1.2, G1 + 2.4), 60), ((-1.0, 3.2, G1 + 2.6), 45), ((5.0, -1.2, G2 + 2.5), 65), ((.3, -.4, G2 + 2.4), 50), ((-2.5, -3.6, G2 + 2.1), 28), ((2.6, -3.6, G2 + 1.9), 28), ((-1.0, -4.2, RF + 2.3), 30), ((1.84, -7.3, 2.6), 30)): light(p, '#ffe2c0', w * 1.7)
view('外観', (-9.5, -24, 2.0), (.6, 0, 6.4), 44); view('入口', (3.4, -12.6, 1.5), (1.2, 0, 2.4), 58); view('1階 喫茶', (7.3, -5.2, 1.65), (-1.6, 1.6, 1.5), 62); view('カウンター', (-3.7, -.7, 1.6), (1.6, 2.6, 1.25), 56); view('2階 書斎', (7.2, -5.2, G1 + 1.7), (-1.6, 1.8, G1 + 1.05), 62); view('階段', (7.0, .9, G1 + 1.75), (-.4, 4.9, G1 + 1.35), 60); view('3階 居間', (7.1, -5.0, G2 + 1.65), (.2, 1.6, G2 + 1.0), 62); view('寝室', (-1.35, -1.5, G2 + 1.6), (-3.2, -5.0, G2 + .75), 66); view('屋上', (7.9, -1.0, RF + 2.1), (-2.2, -4.4, RF + .9), 60)
