# 古い角のホテル
brick = mat('brick', wear=.45); con = mat('concrete', wear=.5); trim = mat('plaster', '#cfc3aa', wear=.4)
frame = mat('painted', '#2d4a40', wear=.3); rust = mat('rust'); steel = mat('metal', wear=.3)
glass = mat('glass', '#7d9aa3'); dark = mat('plain', '#15181a'); warm = mat('plain', '#ffc987', glow=2.2)

W, D, F = 11, 8, 4                      # 幅、奥行、上の階数
H = 4 + F * 3.2
wall = box('壁', (W, D, H), mat=brick, bevel=0)
xs = grid(4, F, 2.5, 3.2, z=4.9, plane='xz', at=(0, -D/2, 0))
ys = grid(3, F, 2.4, 3.2, z=4.9, plane='yz', at=(W/2, 0, 0))
box('型', (1.1, .5, 1.7), bevel=0)
kata = [box(f'型{i}', (1.1, .5, 1.7), p, bevel=0) for i, p in enumerate(xs)] + [box(f'型y{i}', (.5, 1.1, 1.7), p, bevel=0) for i, p in enumerate(ys)]
bpy.data.objects.remove(get('型'))
shop = box('型店', (9.6, .8, 2.7), (0, -D/2, .5), bevel=0)
cut(wall, shop, *kata)

def window(name, lit):
    return [box('w1', (1.16, .1, .08), (0, 0, 0), frame), box('w2', (1.16, .1, .08), (0, 0, 1.62), frame),
            box('w3', (.08, .1, 1.7), (-.54, 0, 0), frame), box('w4', (.08, .1, 1.7), (.54, 0, 0), frame),
            box('w5', (1.1, .12, .07), (0, -.01, .82), frame), box('w6', (.04, .06, 1.7), (0, 0, 0), frame),
            box('w7', (1.1, .02, 1.7), (0, .03, 0), glass, bevel=0), box('w8', (1.1, .02, 1.7), (0, .2, 0), warm if lit else dark, bevel=0),
            box('w9', (1.5, .34, .12), (0, -.16, -.12), trim), box('w10', (1.4, .14, .24), (0, -.2, 1.7), trim)]
lit = [i % 7 in (1, 4) for i in range(99)]
P = [((x, y + .1, z), (0, 0, 0)) for x, y, z in xs] + [((x - .1, y, z), (0, 0, 90)) for x, y, z in ys]
for on in (True, False):
    q = [p for i, p in enumerate(P) if lit[i] == on]
    group('窓明' if on else '窓', window('w', on), [p for p, _ in q], [r for _, r in q])

# 1階の店
box('店の奥', (9.6, .1, 2.7), (0, -D/2 + .38, .5), warm, bevel=0)
box('店ガラス', (9.6, .03, 2.7), (0, -D/2 + .1, .5), glass, bevel=0)
box('腰壁', (9.7, .2, .5), (0, -D/2 - .02, .3), mat('tile', '#31534a', wear=.3))
copies(box('方立', (.09, .16, 2.8), (0, 0, 0), frame), [(x, -D/2 + .06, .45) for x in (-4.75, -3.2, -1.6, 0, 1.6, 3.2, 4.75)])
box('看板', (9.9, .22, .7), (0, -D/2 - .1, 3.3), frame)
text('店名', 'GRAND HOTEL', .5, (0, -D/2 - .22, 3.48), mat('metal', '#d9b65a'), depth=.06)
prism('日よけ', [(0, 0), (1.3, -.5), (1.3, -.56), (0, -.08)], 9.8, (-4.9, -D/2 - .1, 3.3), mat('fabric', '#8c2f28', wear=.3), rot=(90, 0, -90)).location = (4.9, -D/2 - .1, 3.3)

# 段差、帯、屋上
box('土台', (W + .3, D + .3, .3), mat=con)
for i in range(F): box(f'帯{i}', (W + .16, D + .16, .16), (0, 0, 4 + i * 3.2), trim)
box('軒', (W + .9, D + .9, .3), (0, 0, H - .1), trim); box('軒下', (W + .5, D + .5, .25), (0, 0, H - .35), trim)
copies(box('持送り', (.16, .5, .4), (0, 0, 0), trim), [(x * .9 - W/2 + .55, -D/2 - .2, H - .5) for x in range(12)])
for n, s, p in (('a', (W + .6, .25, .8), (0, -D/2 - .1, 0)), ('b', (W + .6, .25, .8), (0, D/2 + .1, 0)), ('c', (.25, D + .4, .8), (-W/2 - .15, 0, 0)), ('d', (.25, D + .4, .8), (W/2 + .15, 0, 0))):
    box('手すり壁' + n, s, (p[0], p[1], H + .15), brick)
R = H + .2
lathe('水タンク', [(0, 0), (1.05, 0), (1.05, 2), (1.15, 2), (.1, 2.7), (0, 2.7)], (-2.8, 1.4, R + 1.5), mat('planks', '#6d5138', wear=.4), sides=24)
copies(cyl('脚', .06, 1.6, mat=rust), [(-2.8 + a, 1.4 + b, R) for a in (-.7, .7) for b in (-.7, .7)])
for k, z in enumerate((1.8, 2.5, 3.2)): tube(f'たが{k}', [(-2.8 + 1.07 * cos(a), 1.4 + 1.07 * sin(a), R + z) for a in range(0, 360, 15)], .025, rust, sides=5, close=True)
box('階段室', (2.4, 2.4, 2.3), (2.6, 1.5, R), brick); box('階段屋根', (2.7, 2.7, .15), (2.6, 1.5, R + 2.3), con); box('扉', (.9, .08, 2), (2.6, .28, R), steel)
for i in range(3): box(f'室外機{i}', (.9, .4, .7), (-1 + i * 1.1, -2.4, R), steel); cyl(f'羽{i}', .27, .06, (-1 + i * 1.1, -2.58, R + .36), dark, rot=(90, 0, 0))

# 非常階段（正面右）
bar = []
for i in range(F):
    z = 4.6 + i * 3.2; bar += [box(f'床{i}', (3.4, 1.1, .06), (2.6, -D/2 - .6, z), rust)]
    for zz in (.5, 1): tube(f'柵{i}{zz}', [(.9, -D/2, z + zz), (.9, -D/2 - 1.12, z + zz), (4.3, -D/2 - 1.12, z + zz), (4.3, -D/2, z + zz)], .022, rust, sides=6)
    copies(cyl(f'柵棒{i}', .014, 1, mat=rust, sides=6), [(.9 + k * .34, -D/2 - 1.12, z) for k in range(11)])
    if i < F - 1:
        for s in (-.28, .28): tube(f'桁{i}{s}', [(1.2, -D/2 - .75 + s, z + .05), (3.9, -D/2 - .75 + s, z + 3.2)], .035, rust, sides=6)
        copies(box(f'段{i}', (.24, .56, .03), mat=rust), [(1.2 + 2.7 * k / 12, -D/2 - .75, z + 3.15 * k / 12) for k in range(1, 12)])
# 配管、街灯、歩道
for x in (-5.2, 5.25): tube(f'雨どい{x}', [(x, -D/2 - .12, H - .3), (x, -D/2 - .12, .4), (x, -D/2 - .35, .2)], .06, rust)
box('歩道', (W + 6, D + 6, .15), (0, 0, -.13), mat('stone', '#8f8d88', wear=.3)); box('道', (W + 14, 5, .1), (0, -D/2 - 5.4, -.16), mat('asphalt'))
tube('街灯', [(-5, -6.3, 0), (-5, -6.3, 4), (-4.8, -6.3, 4.5), (-4.2, -6.3, 4.6)], [.09, .06, .05, .04], frame, curve=True); ball('電球', .16, (-4.2, -6.3, 4.24), warm); cyl('街灯の台', .2, .5, (-5, -6.3, 0), frame, r2=.1)
