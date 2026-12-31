# ===== 部分だけの作り直し、部品の手直し、自由な骨、汚れの付け方、形の検査 =====
import ast, copy as _cp, hashlib, pickle

# ---- 同じ計算をくり返さない ----
_MEMO = {}


def _hash(*a):
    h = hashlib.sha1()
    for x in a:
        if isinstance(x, np.ndarray): h.update(str((x.shape, x.dtype.str)).encode()); h.update(np.ascontiguousarray(x).tobytes())
        else: h.update(pickle.dumps(x))
    return h.hexdigest()


def _memo(kind, key, make):   # 種類ごとに、最近の12個まで覚える
    d = _MEMO.setdefault(kind, {})
    if key in d: d[key] = d.pop(key); return _cp.deepcopy(d[key])
    v = make(); d[key] = _cp.deepcopy(v)
    while len(d) > 12: d.pop(next(iter(d)))
    return v


_mk_person0 = _mk_person
def _mk_person(b):   # 体の線と顔の線が同じなら、前の計算を使う
    I = {k: v for k, v in b.__dict__.items() if k not in ('c', 'at', 'rot', 'name', 'pose', 'ex', 'ops', 'items', 'wear', 'hairs', 'shade', 'inner')}
    try: key = _hash(pickle.dumps(I))
    except Exception: return _mk_person0(b)
    d = _MEMO.setdefault('体', {})
    if key in d: b.__dict__.update(_cp.deepcopy(d[key])); b.c = {}; b.new(); return b
    n = len(WARN); r = _mk_person0(b)
    if len(WARN) == n:
        try: d[key] = _cp.deepcopy({k: v for k, v in b.__dict__.items() if k not in ('c', 'at', 'rot', 'name', 'pose', 'ex', 'ops', 'items', 'wear', 'hairs', 'shade', 'inner')})
        except Exception: pass
        while len(d) > 6: d.pop(next(iter(d)))
    return r


# ---- 変えていない所は、前に作った物をそのまま使う ----
_ALWAYS = {'look', 'sky', 'view', 'light', 'photo', 'motion', 'gait', 'spin', 'edit', 'link', 'print'}   # 毎回やり直しても、すぐ終わるもの
_PURE = {'clear_glass', 'mat', 'toon', 'sin', 'cos', 'noise', 'fbm', 'soft', 'Vector', 'Matrix', 'grid', 'range', 'len', 'list', 'tuple', 'dict', 'set', 'zip', 'enumerate', 'min', 'max', 'abs', 'round', 'sum', 'int', 'float', 'str', 'sorted', 'reversed', 'map', 'filter', 'any', 'all', 'print', 'pow', 'divmod', 'bool'}
_BODY = {'body_lines', 'face_lines', 'hair', 'hairdo', 'garment', 'skin', 'shoe', 'marks', 'sculpt', 'detail', 'ear', 'nails', 'fabric', 'paint', 'attach', 'wrap', 'around', 'band', 'button', 'sheet', 'loft', 'scalp', 'braid', 'iris', 'lash', 'brow', 'pose', 'express', 'art'}
_LATE = {'pose', 'express'}
_INC = {'ok': False}
_NN = [0]


_MUTM = set('append extend insert pop remove clear sort reverse update setdefault popitem add discard appendleft extendleft popleft rotate difference_update intersection_update symmetric_difference_update fill put resize itemset partition setflags byteswap'.split())
_KEEPM = {m for t in (list, dict, set, str, float, int, tuple, np.ndarray) for m in dir(t)} - _MUTM   # 中身を変えない命令
_IMMF = {'clear_glass', 'mat', 'toon', 'sin', 'cos', 'noise', 'fbm', 'soft', 'range', 'len', 'tuple', 'min', 'max', 'abs', 'round', 'sum', 'int', 'float', 'str', 'any', 'all', 'pow', 'divmod', 'bool'}
_MOVES = {'motion', 'gait', 'spin'}


class _Redo(BaseException): pass


def _rootn(q):   # a.b[0].c() の a
    while True:
        if isinstance(q, (ast.Subscript, ast.Attribute, ast.Starred)): q = q.value
        elif isinstance(q, ast.Call) and isinstance(q.func, ast.Attribute): q = q.func.value
        else: return q.id if isinstance(q, ast.Name) else None


def _scopes(src, node):
    """外の名前として、読むもの・書くもの・関数の中から書くもの"""
    import symtable
    try: T = symtable.symtable(src, 'm', 'exec')
    except SyntaxError: T = symtable.symtable(ast.unparse(node), 'm', 'exec')
    R, W, F = set(), set(), set()
    for q in T.get_symbols():
        if q.is_referenced(): R.add(q.get_name())
        if q.is_assigned() or q.is_imported() or q.is_namespace(): W.add(q.get_name())
    def go(t):
        for q in t.get_symbols():
            if q.is_global():
                if q.is_referenced(): R.add(q.get_name())
                if q.is_assigned(): F.add(q.get_name())
        for c in t.get_children(): go(c)
    for c in T.get_children(): go(c)
    return R, W, F


def _fresh(node):   # この文の中で、使う前に必ず入れ直す名前(くり返しの数や、一時的な入れ物)
    st, ld = {}, {}
    def tg(t, e):
        if isinstance(t, ast.Name): st.setdefault(t.id, e)
        elif isinstance(t, (ast.Tuple, ast.List)): [tg(x, e) for x in t.elts]
        elif isinstance(t, ast.Starred): tg(t.value, e)
    end = lambda n: (n.end_lineno, n.end_col_offset)
    def go(l):
        for n in l:
            if isinstance(n, ast.For): tg(n.target, end(n.iter)); go(n.body)
            elif isinstance(n, ast.Assign): [tg(t, end(n)) for t in n.targets]
            elif isinstance(n, ast.With): [i.optional_vars is not None and tg(i.optional_vars, end(i.context_expr)) for i in n.items]; go(n.body)
    if not isinstance(node, ast.For): return set()
    go([node])
    for n in ast.walk(node):
        q = n.target if isinstance(n, ast.AugAssign) else n
        if isinstance(q, ast.Name) and (isinstance(q.ctx, ast.Load) or q is not n): p = (q.lineno, q.col_offset); ld[q.id] = min(ld.get(q.id, p), p)
    return {x for x, e in st.items() if x not in ld or ld[x] >= e}


class _St:   # 1つの文が、何を読んで何を作るか
    def __init__(s, node, src):
        s.node, s.src = node, src; s.isdef = isinstance(node, (ast.FunctionDef, ast.ClassDef, ast.Import, ast.ImportFrom)); s.R, s.W, s.F = _scopes(src, node); s.R -= _fresh(node)
        s.c0, s.str0, s.f0, s.cont, s.objm, s.aug, s.args, s.alias = set(), set(), set(), set(), set(), set(), [], []; s.disp = False
        for n in ast.walk(node):
            if isinstance(n, ast.Constant) and isinstance(n.value, str): s.str0.add(n.value)
            elif isinstance(n, ast.Call):
                f = n.func
                if isinstance(f, ast.Name):
                    s.c0.add(f.id); s.args.append((f.id, [_rootn(a) for a in n.args], {k.arg: _rootn(k.value) for k in n.keywords}))
                    if n.args and isinstance(n.args[0], ast.Constant) and isinstance(n.args[0].value, str) and f.id not in ('look', 'sky', 'mat', 'toon', 'view'): s.f0.add(n.args[0].value)
                elif isinstance(f, ast.Attribute) and f.attr not in _KEEPM: (s.cont if f.attr in _MUTM else s.objm).add(_rootn(f.value))
            elif isinstance(n, ast.Subscript) and not isinstance(n.ctx, ast.Load): s.cont.add(_rootn(n))
            elif isinstance(n, ast.Attribute) and not isinstance(n.ctx, ast.Load): s.objm.add(_rootn(n))
            elif isinstance(n, ast.AugAssign) and isinstance(n.target, ast.Name): s.aug.add(n.target.id); s.cont.add(n.target.id)
            elif isinstance(n, (ast.List, ast.Dict, ast.Set, ast.ListComp, ast.DictComp, ast.SetComp, ast.GeneratorExp, ast.Lambda)) and not (isinstance(n, ast.List) and isinstance(n.ctx, ast.Store)): s.disp = True
            if isinstance(n, (ast.For, ast.comprehension)): s.alias.append(({m.id for m in ast.walk(n.target) if isinstance(m, ast.Name)}, {m.id for m in ast.walk(n.iter) if isinstance(m, ast.Name)}))
            elif isinstance(n, ast.Assign) and not isinstance(node, ast.Assign) and _rootn(n.value): s.alias.append(({m.id for t in n.targets for m in ast.walk(t) if isinstance(m, ast.Name) and isinstance(m.ctx, ast.Store)}, {_rootn(n.value)}))
        a = node.args if isinstance(node, ast.FunctionDef) else None; s.par = [x.arg for x in a.posonlyargs + a.args] if a else []; s.kwp = s.par + [x.arg for x in a.kwonlyargs] if a else []; s.spread()

    def spread(s):   # w が parts の中身なら、w を変えることは parts を変えること
        for _ in range(4):
            n = len(s.cont) + len(s.objm)
            for t, v in s.alias:
                if t & s.cont: s.cont |= v
                if t & s.objm: s.objm |= v
            if len(s.cont) + len(s.objm) == n: break


def _plan(code):
    """文どうしのつながりを調べて、いっしょに作り直す組に分ける"""
    tree = ast.parse(code, 'model.py'); S = []
    for n in tree.body:
        src = ast.get_source_segment(code, n) or ''
        for d in reversed(getattr(n, 'decorator_list', [])): src = '@' + (ast.get_source_segment(code, d) or '') + '\n' + src
        S.append(_St(n, src))
    if S and isinstance(S[0].node, ast.Expr) and isinstance(S[0].node.value, ast.Constant): S[0].str0 = set()
    user = set().union(*[s.W | s.F for s in S]) if S else set(); defs = {}
    for s in S:
        if isinstance(s.node, ast.FunctionDef): defs.setdefault(s.node.name, []).append(s)
    for _ in range(6):   # 渡した物の中身を変える関数。呼んだ側が変えたことにする
        n = sum(len(s.cont) + len(s.objm) for s in S)
        for s in S:
            for f, ar, kw in s.args:
                for d in defs.get(f, ()):
                    for k in ('cont', 'objm'): m = getattr(d, k); getattr(s, k).update({a for p, a in zip(d.par, ar) if p in m and a} | {a for p, a in kw.items() if p in m and a})
            s.spread()
        if n == sum(len(s.cont) + len(s.objm) for s in S): break
    for s in S: s.cont &= s.R | s.W | s.F; s.objm &= s.R | s.W | s.F
    hard, demote = set(), set()   # hard: 中身が後で変わる入れ物。demote: 毎回やり直すと、結果が変わってしまう文
    for _ in range(40):
        D = {}; n0 = len(hard) + len(demote)
        for i, s in enumerate(S):
            s.reads, s.calls, s.strs, s.firsts, s.tm, s.to, s.tw = set(s.R), set(s.c0), set(s.str0), set(s.f0), set(s.cont), set(s.objm), set(s.W); s.vis = {}; wd = {}; q_ = list(s.R)
            while q_ and not s.isdef:
                x = q_.pop(); q = D.get(x)
                if q is None or id(q) in s.vis: continue
                s.vis[id(q)] = q
                if q.isdef: s.calls |= q.c0; s.strs |= q.str0; s.firsts |= q.f0; s.reads |= q.R; s.tm |= q.cont; s.to |= q.objm; s.tw |= q.F; q_ += q.R
                else: s.vis.update(q.vis)
            s.deps = ''.join(sorted(q.src for q in s.vis.values())); s.known = {w for q in s.vis.values() for w in q.W}; free = s.calls - _PURE - {x for x in s.calls if x in D}
            s.imm = not s.isdef and isinstance(s.node, (ast.Assign, ast.AnnAssign)) and not s.disp and not (s.c0 - _IMMF) and all(D[x].imm for x in s.R if x in D and not D[x].isdef)
            s.plain = s.isdef or (isinstance(s.node, (ast.Assign, ast.AnnAssign)) and not free and all(x in D for x in s.reads if x in user) and not ((s.tm | s.to) & user) and s.tw == s.W and not any(w in hard for w in s.W))
            s.always = not s.plain and i not in demote and bool(s.calls) and not (free - _ALWAYS) and not (s.to & user) and s.tw == s.W
            for w in s.tw:
                if s.plain: D[w] = s
                else: D.pop(w, None)
        N = [s for s in S if not s.plain and not s.always]; rd = set().union(*[s.reads | s.tm | s.known for s in N]) if N else set(); wr = set().union(*[s.tw for s in N]) if N else set(); aug = set().union(*[s.aug for s in S]) if S else set()
        P_ = [s for s in S if s.plain and not s.isdef]; can = {w for s in P_ for w in s.W if not s.imm or w in aug}
        for s in N: hard |= (s.tm | s.to | (s.tw & s.reads) | (s.tw - s.W)) & can
        for i, s in enumerate(S):
            if not s.always: continue
            m = s.tm & user
            if (m & (wr - s.W)) or (m & rd) or (s.W & rd): demote.add(i); hard |= m & can
        for s in P_:
            if s.W & hard and not s.imm: hard |= {x for x in s.R if x in can}
        for s in P_:   # 別の名前で同じ入れ物を指している
            if s.R & hard and not s.imm and _rootn(s.node.value): hard |= s.W
        if len(hard) + len(demote) == n0: break
    wild = any(s.reads & {'bpy', 'globals', 'exec', 'eval', 'clear', 'locals', 'open'} or 'bpy' in s.W for s in S)
    P = list(range(len(S)))
    def root(i):
        while P[i] != i: P[i] = P[P[i]]; i = P[i]
        return i
    own, nm, last = {}, {}, None; body = set()
    for i, s in enumerate(S):
        if s.plain or s.always: continue
        for x in s.reads | s.tm | s.to:
            if x in own: P[root(i)] = root(own[x])
        if 'body' in s.calls: last = i
        elif s.calls & _BODY and last is not None and not any(x in own and root(own[x]) in {root(b) for b in body} for x in s.reads): P[root(i)] = root(last)
        if 'body' in s.calls: body.add(i)
        for x in s.tw: own[x] = i
        for x in s.firsts:
            if x in nm: P[root(i)] = root(nm[x])
            nm.setdefault(x, i)
    for i, s in enumerate(S):   # 名前の文字で指す時も、同じ組にする
        if s.plain or s.always: continue
        for x in s.strs:
            if x in nm: P[root(i)] = root(nm[x])
    C = {}
    for i, s in enumerate(S):
        if s.plain or s.always: s.comp = None; continue
        s.comp = root(i); C.setdefault(s.comp, []).append(i)
    lk = '|'.join(s.src + s.deps for s in S if 'link' in s.calls); mv = {x for s in S if s.calls & {'motion', 'gait'} for x in s.reads | s.strs}; g = '|'.join(s.src + s.deps for s in S if 'look' in s.calls); keys = {}
    for c, l in C.items():
        late = []
        for i in reversed(l):
            if S[i].calls & _LATE and not (S[i].calls - _LATE - _PURE) and not S[i].tw and not S[i].tm: late.insert(0, i)
            else: break
        for i in l: S[i].late = i in late
        hv = any(x in mv for i in l for x in S[i].tw | S[i].firsts); mx = lk if any(S[i].calls & {'motion', 'spin'} for i in l) else ''
        if any(S[i].calls & {'link', 'edit', 'photo'} for i in l): _NN[0] += 1; mx = ('毎回', _NN[0])   # 形を作る文の中で、親子や手直しもしている。使い回すと抜けるので、毎回作る
        keys[c] = (_hash([g, hv, mx] + [S[i].src + '\0' + S[i].deps for i in l if i not in late]), _hash([S[i].src + '\0' + S[i].deps for i in late]))
    al = [s for s in S if s.always]; _INC['mvsrc'] = _hash([s.src + s.deps for s in al] + sorted({str(keys[own[x]] if own[x] in keys else keys[root(own[x])]) for s in al for x in s.reads if x in own}))
    return S, C, keys, wild


# ---- 入れ物(リストや辞書)の中身の控え。使い回した所でも、その時の中身に戻す ----
from collections import deque as _deque
from types import FunctionType as _FT, MethodType as _MT, CellType as _CT
import operator as _op
_PRIM = {int, float, str, bool, type(None), bytes, complex, range}


def _snap(x):
    t = type(x)
    return x.copy() if t in (list, dict, set, _deque, np.ndarray, Vector, Matrix) else (x.cell_contents,)


def _same(x, s):
    t = type(x)
    if t in (list, _deque): return len(x) == len(s) and all(map(_op.is_, x, s))
    if t is dict: return len(x) == len(s) and all(map(_op.is_, x, s)) and all(map(_op.is_, x.values(), s.values()))
    if t is np.ndarray: return x.shape == s.shape and x.tobytes() == s.tobytes()
    if t is _CT: return x.cell_contents is s[0]
    return x == s


def _back(x, s):
    t = type(x)
    if t is list: x[:] = s
    elif t is np.ndarray: x[...] = s
    elif t in (Vector, Matrix): x[:] = s
    elif t is _CT: x.cell_contents = s[0]
    else: x.clear(); (x.extend if t is _deque else x.update)(s)


def _walkc(roots):   # 名前からたどれる入れ物を、全部さがす
    out, seen, st = {}, set(), list(roots)
    while st:
        x = st.pop(); t = type(x)
        if t in _PRIM or id(x) in seen: continue
        seen.add(id(x))
        if t in (list, tuple, set, frozenset, _deque): kid = x if set(map(type, x)) - _PRIM else ()
        elif t is dict: kid = list(x.values()) + [k for k in x if type(k) not in _PRIM]
        elif t is np.ndarray: kid = x.ravel().tolist() if x.dtype == object else ()
        elif t is _FT: kid = [*(x.__defaults__ or ()), *(x.__kwdefaults__ or {}).values(), *(x.__closure__ or ())] if x.__module__ == 'model' else ()
        elif t is _MT: kid = (x.__self__,)
        elif t is _CT:
            try: kid = (x.cell_contents,)
            except ValueError: continue
        elif t is type: kid = [v for k, v in vars(x).items() if k[:2] != '__' or k == '__init__'] if x.__module__ == 'model' else ()
        elif t.__module__ == 'model': kid = (vars(x), t) if hasattr(x, '__dict__') else (t,)
        elif t in (Vector, Matrix): kid = ()
        else: continue
        st.extend(kid)
        if t in (list, dict, set, _deque, np.ndarray, _CT, Vector, Matrix): out[id(x)] = (x, _snap(x))
    return out


_PV = []   # 動きのために移した中心
_TOUCH = [None]   # 部品を名前や変数でさわった時に、だれの部品かを調べる
_get0, _bd0 = get, _bd
def get(o):
    r = _get0(o)
    if _TOUCH[0] and hasattr(r, 'name'): _TOUCH[0](r.name)
    return r


def _bd(b):
    r = _bd0(b)
    if _TOUCH[0]: _TOUCH[0](('b', r.name))
    return r


_pivot0 = pivot
def pivot(o, at): r = _pivot0(o, at); _PV.append((r.name, tuple(round(float(x), 3) + 0. for x in at))); return r


API.update(get=get, pivot=pivot)


def _names(): return {o.name for o in bpy.data.objects}


_DICTS = lambda: (_BD, _AT, _CV, _KD_, _RIG, _GR)
_POSE_A = ('pose', 'aim', 'legs', 'pname', 'side', 'ex')


def _undress(b):   # 着せる前(Tポーズ)に戻す
    k = b.__dict__.pop('_done', None); b.__dict__.pop('_anim', None)
    if not k: return
    for o, M, V in k['keep']:
        try: o.matrix_basis = M; o.data.vertices.foreach_set('co', V); o.data.update()
        except ReferenceError: pass
    for n in k['made']:
        if n in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[n])
        _AT.pop(n, None)


def _sweep():   # どこからも使われていない形・絵・材質を捨てる
    live = {m.as_pointer() for m in _M.values()}; hold = {id_.as_pointer() for _, id_ in _EB_mesh.values()} if _EB_mesh else set()
    for x in list(bpy.data.meshes):
        if x.users == 0 and x.as_pointer() not in hold: bpy.data.meshes.remove(x)
    for x in list(bpy.data.materials):
        if x.users == 0 and x.as_pointer() not in live: bpy.data.materials.remove(x)
    for x in list(bpy.data.images):
        if x.users == 0: bpy.data.images.remove(x)
    for x in list(bpy.data.lights):
        if x.users == 0: bpy.data.lights.remove(x)


def _run_code(code):
    """コードを動かす。戻り値は、使い回した組と、全部の組の数"""
    global G
    import sys
    S, C, keys, wild = _plan(code)
    def wipe():   # とちゅうまでの print と注意を消す
        WARN.clear()
        try: sys.stdout.seek(0); sys.stdout.truncate(0)
        except Exception: pass
    old = _INC.get('comps'); ban = set()
    try:
        if not _INC['ok'] or wild: raise _Redo
        while True:
            try: return _run_plan(S, C, keys, False, old, ban)
            except _Redo as e:   # 使い回せない組が分かった時は、そこだけ作り直す
                if not e.args or len(ban) > 24: raise
                ban |= e.args[0]; _TOUCH[0] = None; wipe()
    except _Redo:
        _TOUCH[0] = None; wipe()
        q = _INC.get('mvsrc', ''); clear(); G = {}; _INC.clear(); _INC.update(ok=False, mvsrc=q); r = _run_plan(S, C, keys, True); _INC['ok'] = _INC['ok'] and not wild; return r
    finally: _TOUCH[0] = None


def _run_plan(S, C, keys, full, old=None, ban=()):
    global G
    byk = {}; [byk.setdefault(v['key'][0], []).append(v) for v in ({} if full else old).values() if id(v) not in ban]; use, poseonly = {}, set()
    for c in C:
        l = byk.get(keys[c][0])
        if not l: continue
        v = next((q for q in l if q['key'][1] == keys[c][1]), l[0]); l.remove(v); use[c] = v; v['key'][1] != keys[c][1] and poseonly.add(c)
    while True:   # おたがいの部品をさわっている組は、両方そのままの時だけ使い回す
        on = {id(v) for v in use.values()}; ng = [c for c, v in use.items() if any(id(t) not in on for t in v['tie'])]
        if not ng: break
        for c in ng: del use[c]; poseonly.discard(c)
    if not full and not use: raise _Redo
    if not full:
        _unedit(); keepn = set().union(*[v['objs'] for v in use.values()]); own = {n for v in use.values() for n in v['dk']}
        for v in use.values():
            for q in v['objs'] - _names():
                raise _Redo   # 使い回すはずの物が消えている
        for c in poseonly:
            for n in use[c]['bodies']:
                if n in _BD: _undress(_BD[n]); [_BD[n].__dict__.pop(k, None) if x is _St else setattr(_BD[n], k, _cp.copy(x)) for k, x in use[c]['pose0'].get(n, {}).items()]
        made = {q for n in own if n in _BD for q in _BD[n].__dict__.get('_done', {}).get('made', ())}
        for o in list(bpy.data.objects):
            if o.name not in keepn and o.name not in made: bpy.data.objects.remove(o)
        for d in _DICTS():
            for k in [k for k in d if k not in own and k not in keepn and k not in made]: del d[k]
    SCENE.clear(); _MV.clear(); _REC.clear(); _LK.clear(); _ED.clear(); _PH.clear()
    if not full: _sweep()
    _rnd.seed(1); np.random.seed(1); G = dict(API); G.update(random=_rnd, __name__='model')
    comps = {}; _INC['comps'] = comps; _INC['ok'] = True; have = _names(); dk = [set(d) for d in _DICTS()]; last = {}
    for c, l in C.items(): last[l[-1]] = c
    cur = {c: dict(key=keys[c], objs=set(), dk=set(), vals={}, jr={}, tie=[], piv=set(), bodies=[], rng={}, sc=[], mv=[], pose0={}, warn=[]) for c in C if c not in use}
    box_, soft, st = {}, set(), dict(v=None, bad=False, redo=False); whose = {n: v for v in use.values() for n in v['objs'] | {('b', q) for q in v['bodies']}}
    for c, v in use.items(): v['key'] = keys[c]; c in poseonly and ban.add(id(v))   # ポーズを付け直した物は、やり直す時は使い回さない
    reused = {id(v) for v in use.values()}; piv = {}
    def tie(v, w):
        if not any(t is w for t in v['tie']): v['tie'].append(w); w['tie'].append(v)
    def touch(n):
        v = st['v']; w = whose.get(n)
        if v is None or w is None or w is v: return
        if id(w) in reused and id(v) not in reused: st['redo'] = {id(w)}; raise _Redo(st['redo'])   # 使い回した部品を、新しい文がさわる。元の形から作り直す
        tie(v, w)
    for i, s in enumerate(S):
        c = s.comp; k0 = (_g.k, _rnd.getstate())
        if c is not None and c in use and not (c in poseonly and s.late):
            v = use[c]; j = C[c].index(i); r = v['rng'].get(j)
            if r:
                if r[0] != k0: raise _Redo
                _g.k = r[1][0]; _rnd.setstate(r[1][1])
            for x, q in v['jr'].get(j, ()): _back(x, q); box_.setdefault(id(x), (x, v))
            G.update(v['vals'].get(j, {}))
            for k, x in v['sc']: _sc_add(k, x) if k[0] == j else None
            [_reg(*x) for q, x in v['mv'] if q == j]
            [WARN.append(w) for q, w in v['warn'] if q == j]
            if i in last: comps[c] = v
            continue
        ex = compile(ast.Module([s.node], []), 'model.py', 'exec')
        if s.plain: exec(ex, G); continue
        v = cur.get(c) or use.get(c)
        if c is not None and s.late:
            for n in v['bodies']: v['pose0'].setdefault(n, {k: _cp.copy(_BD[n].__dict__[k]) if k in _BD[n].__dict__ else _St for k in _POSE_A})
        s0 = {k: (len(x) if isinstance(x, list) else x) for k, x in SCENE.items()}; nw = len(WARN); nm = len(_REC)
        nam = [n for n in s.reads | s.tm | s.to | s.tw | s.known if n not in API]; bf = _walkc([G[n] for n in nam if n in G]); st['v'] = v; _TOUCH[0] = touch; _PV.clear()
        for q, (x, _) in bf.items(): box_.setdefault(q, (x, None))
        if v is not None and soft & bf.keys(): st['bad'] = True
        try: exec(ex, G)
        except BaseException: [comps.setdefault(q, w) for q, w in use.items()]; raise
        finally:
            _TOUCH[0] = None; jr = []
            for q, (x, z) in bf.items():   # 中身が変わった入れ物
                if _same(x, z): continue
                w = box_[q][1]
                if v is None: st['bad'] = st['bad'] or w is not None; soft.add(q)
                elif w is None: st['bad'] = True   # 毎回作る入れ物を、使い回す文が変えている。次は全部作り直す
                else: w is not v and tie(v, w); jr.append((x, _snap(x)))
            for q, (x, z) in _walkc([G[n] for n in nam if n in G]).items():
                if q not in box_: box_[q] = (x, v); v is not None and jr.append((x, z))
            if st['bad']: _INC['ok'] = False
        if st['redo']: raise _Redo(st['redo'])
        now = _names()
        if c is None:
            for n, a in _PV:
                if n in whose: piv.setdefault(id(whose[n]), set()).add((n, a))
            if now != have and not (s.calls & {'light'}): _INC['ok'] = False   # 思わぬ所で物が増減した。次は全部作り直す
            have = now; dk = [set(d) for d in _DICTS()]; continue
        j = C[c].index(i); gone = have - now; v['jr'][j] = jr; v['vals'][j] = {n: G[n] for n in s.tw if n in G}
        if gone and any(gone & w['objs'] for q, w in list(cur.items()) + list(use.items()) if q != c): _INC['ok'] = False
        v['objs'] = (v['objs'] - gone) | (now - have); k1 = (_g.k, _rnd.getstate())
        if k1 != k0: v['rng'][j] = (k0, k1)
        n2 = [set(d) for d in _DICTS()]; [v['dk'].update(a - b_) for a, b_ in zip(n2, dk)]; dk = n2; v['bodies'] = [n for n in _BD if n in v['dk']]; v['warn'] += [(j, w) for w in WARN[nw:]]; v['mv'] = [q for q in v['mv'] if q[0] != j] + [(j, x) for x in _REC[nm:]]
        for n in (now - have) | {('b', q) for q in v['bodies']}: whose[n] = v
        for k, x in SCENE.items():
            if isinstance(x, list):
                for q in x[s0.get(k, 0) if isinstance(s0.get(k, 0), int) else 0:]: v['sc'].append(((j, k, 'l'), q))
            elif s0.get(k) != x: v['sc'].append(((j, k, 'v'), x))
        have0, have = have, now
        if i in last: comps[c] = v
        v.setdefault('nl', {}).update({n: j for n in now - have0})
    ng = {id(v) for v in use.values() if v['piv'] != piv.get(id(v), set())}   # 動きを外した・中心を変えた物は、元の形から作り直す
    if ng: raise _Redo(ng)
    for v in comps.values(): v['piv'] = piv.get(id(v), set())
    _INC['line'] = {n: S[C[c][j]].node.lineno for c, v in comps.items() for n, j in v.get('nl', {}).items()}
    return len(use), len(C)


def _sc_add(k, x):
    if k[2] == 'l': SCENE.setdefault(k[1], []).append(x)
    else: SCENE[k[1]] = x


def _pre():   # 書き出しの前: 体に着せて、ポーズを付ける。変わっていない体は、前に着せたまま使う
    SCENE.pop('heads', None); SCENE.pop('wear', None)
    for n, b in list(_BD.items()):
        k = b.__dict__.get('_done'); lk = SCENE.get('look')
        if k and k['look'] == lk and all(q in bpy.data.objects for q in k['made']):
            for a in ('heads', 'wear'): SCENE.setdefault(a, []).extend(k[a])
            WARN.extend(k['warn']); continue
        nw = len(WARN); keep, made = _dress(b); b._done = dict(keep=keep, made=made, look=lk, heads=SCENE['heads'][-1:], wear=SCENE['wear'][-1:], warn=WARN[nw:])


def _post(): pass


_body_anim0 = _body_anim
def _body_anim(b):
    k = _hash(repr([(n, m[0], m[1], m[3]) for n, m in _MV.get(('b', b.name), {}).items()]), _INC.get('mvsrc', '')); a = b.__dict__.get('_anim')
    if a and a[0] == k: return a[1]
    r0 = b.rig; b.rig = dict(r0, w=dict(r0['w'])); r = _body_anim0(b); b.rig = r0; b._anim = (k, r); return r


# ---- 部品の手直し ----
_ED, _LK, _EB, _EB_mesh = [], {}, {}, {}
_PH = {}


def link(parent, *kids):
    """親子にする。親を edit や motion で動かすと、子も一緒に動く。link('右翼','羽1','羽2')"""
    n = lambda o: o if isinstance(o, str) else o.name
    for k in kids:
        for q in k if isinstance(k, (list, tuple)) else [k]:
            if n(q) == n(parent): continue
            _LK.setdefault(n(parent), []).append(n(q))
    return parent


def _family(n, seen=None):
    seen = seen if seen is not None else set(); r = []
    for k in _LK.get(n, []):
        if k not in seen: seen.add(k); r += [k] + _family(k, seen)
    return r


def edit(name, move=None, turn=None, size=None, color=None, mat=None, at=None, where=None, soft=0., hide=False):
    """できあがった部品を、名前で手直しする。ほかの部品は作り直さない。move=(x,y,z)m turn=(x,y,z)度 size=倍率か(x,y,z) color=色 mat=質感 at=回す中心(書かなければ付け根)
    where=lambda x,y,z: 条件(作品の中の場所)で、その点だけ。soft=境目のなめらかさm。hide=True で消す"""
    for n in name if isinstance(name, (list, tuple)) else [name]: _ED.append((n if isinstance(n, str) else n.name, dict(move=move, turn=turn, size=size, color=color, mat=mat, at=at, where=where, soft=soft, hide=hide)))


def _find(n):
    if n in bpy.data.objects: return [bpy.data.objects[n]]
    r = [o for o in bpy.context.scene.objects if o.type == 'MESH' and (o.name.split('.')[0] == n)]
    return r


def _backup(o):
    if o.name in _EB: return
    _EB[o.name] = (o.matrix_basis.copy(), o.data); _EB_mesh[o.name] = (o.name, o.data); o.data.use_fake_user = True; o.data = o.data.copy()


def _unedit():
    for n, (M, me) in list(_EB.items()):
        o = bpy.data.objects.get(n)
        if o is None: me.use_fake_user = False; continue
        d = o.data; o.matrix_basis = M; o.data = me; me.use_fake_user = False
        if bpy.context.scene.objects.get(n) is None: bpy.context.scene.collection.objects.link(o)
        if d != me and d.users == 0: bpy.data.meshes.remove(d)
    _EB.clear(); _EB_mesh.clear()


def _joint(o):   # 付け根: いちばん大きいとなりの物と重なっている所の真ん中。なければ物の真ん中
    V = _wv(o); lo, hi = V.min(0), V.max(0); c = (lo + hi) / 2; d = np.linalg.norm(hi - lo); best = None
    for q in bpy.context.scene.objects:
        if q.type != 'MESH' or q == o or q.name in _LK.get(o.name, []): continue
        B = np.array([q.matrix_basis @ Vector(v) for v in q.bound_box]); a, b_ = np.maximum(lo, B.min(0) - d * .01), np.minimum(hi, B.max(0) + d * .01)
        if (a > b_).any(): continue
        v = float(np.prod(B.max(0) - B.min(0) + 1e-6))
        if best is None or v > best[0]: best = (v, a, b_)
    if best is None or v_big(best, lo, hi): return c
    k = ((V >= best[1]) & (V <= best[2])).all(1); return V[k].mean(0) if k.any() else (best[1] + best[2]) / 2


def v_big(b, lo, hi): return bool(((b[2] - b[1]) > (hi - lo) * .7).all())


def _dense(o, step):   # 長い辺を割って、点を増やす
    me = o.data; bm = bmesh.new(); bm.from_mesh(me)
    for _ in range(7):
        e = [x for x in bm.edges if x.calc_length() > step]
        if not e or len(bm.verts) > 400000: break
        bmesh.ops.subdivide_edges(bm, edges=e, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(me); bm.free(); me.update()


def _recolor(m, c):   # 質感はそのまま、色だけ変える
    n = m.name
    if n.startswith('toonk_'): return toon(c, n.split('_')[1])
    if re_toon(n): return _toon(c)
    k = 'recolor|' + n + '|' + str(c)
    if k in _M: return _M[k]
    q = m.copy(); q.name = 'c_' + n[:40]; p = next(x for x in q.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); s = p.inputs['Base Color']; t = _hex(c)
    for a in ('size', 'grain'): q[a] = m.get(a, 1. if a == 'size' else 0)
    if s.is_linked and s.links[0].from_node.type == 'TEX_IMAGE':
        nd = s.links[0].from_node; im = nd.image; w, h = im.size; a = np.zeros(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4); av = a[..., :3].reshape(-1, 3).mean(0); L = a[..., :3] @ np.array([.3, .59, .11], np.float32); nd.image = _img(q.name + '_c', np.clip(L[..., None] / max(float(L.mean()), .02) * t, 0, 1).astype(np.float32), True) if w == h else im
    else: s.default_value = (*_lin(t), 1)
    e = p.inputs.get('Emission Strength')
    if e and e.default_value > 0: p.inputs['Emission Color'].default_value = (*_lin(t), 1)
    _M[k] = q; return q


def re_toon(n): return n.startswith('toon') and len(n) >= 10 and all(c in '0123456789abcdef' for c in n[4:10])


def _wmask(V, f, soft):
    r = None
    try: r = np.asarray(f(V[:, 0], V[:, 1], V[:, 2]))
    except Exception: pass
    if r is None or r.shape != (len(V),): r = np.array([f(*p) for p in V.tolist()])
    w = r.astype(float).clip(0, 1)
    if soft > 0 and 0 < (w > .5).sum() < len(w):
        i = np.flatnonzero(w > .5); t = _KD(len(i)); [t.insert(p, k) for k, p in enumerate(V[i].tolist())]; t.balance(); d = np.array([t.find(p)[2] for p in V.tolist()]); w = np.maximum(w, 1 - _sm(d, 0, soft))
    return w


def _edits():
    done = []
    for n, e in _ED:
        L = _find(n)
        if not L: WARN.append(f'edit: 「{n}」という部品はない'); continue
        bpy.context.view_layer.update(); at = None; mv, tn, sz = e['move'], e['turn'], e['size']; geo = mv is not None or tn is not None or sz is not None
        for o in L + ([x for k in _family(n) for x in _find(k)] if geo and e['where'] is None or e['hide'] else []):
            kid = o not in L; _backup(o)
            if e['hide']:
                if bpy.context.scene.objects.get(o.name): [c.objects.unlink(o) for c in list(o.users_collection)]
                continue
            w = None
            if e['where'] is not None:
                V = _wv(o); st = float(np.linalg.norm(V.max(0) - V.min(0))) / 30
                if o.name not in _AT and len(V) < 4000: _dense(o, st); V = _wv(o)
                w = _wmask(V, e['where'], e['soft'])
                if w.max() < .01: WARN.append(f'edit: 「{n}」の where に当てはまる点がない'); continue
            if geo and at is None:
                if e['at'] is not None: at = np.array(e['at'], float)
                elif w is not None: q = (w > .02) & (w < .98) if e['soft'] > 0 else np.zeros(len(w), bool); q = q if q.any() else (w > .5) & (np.linalg.norm(V - V[w <= .5].mean(0), axis=1) <= np.percentile(np.linalg.norm(V[w > .5] - V[w <= .5].mean(0), axis=1), 12)) if (w <= .5).any() else w > .5; at = V[q].mean(0) if q.any() else V.mean(0)
                else: at = _joint(o)
            if geo:
                R = _eu(np.broadcast_to(np.asarray(tn if tn is not None else 0., float), 3)); s = np.broadcast_to(np.asarray(sz if sz is not None else 1., float), 3); A = R @ np.diag(s); d = np.asarray(mv if mv is not None else (0, 0, 0), float)
                if w is None: M = np.eye(4); M[:3, :3] = A; M[:3, 3] = at + d - A @ at; o.matrix_basis = Matrix(M.tolist()) @ o.matrix_basis
                else: q = (V - at) @ A.T + at + d; X = V + (q - V) * w[:, None]; iv = np.array(o.matrix_basis.inverted()); o.data.vertices.foreach_set('co', (X @ iv[:3, :3].T + iv[:3, 3]).astype(np.float32).ravel()); o.data.update()
                if not kid: done.append(o.name)
            if (e['color'] is not None or e['mat'] is not None) and not kid:
                new = [(_mat(e['mat']) if e['mat'] is not None else m) for m in o.data.materials]
                if e['color'] is not None: new = [_recolor(m, e['color']) if m else _mat(e['color']) for m in new]
                if w is None:
                    for i, m in enumerate(new): o.data.materials[i] = m
                else:
                    k = len(o.data.materials); [o.data.materials.append(m) for m in new]; f = np.array([w[list(p.vertices)].mean() > .5 for p in o.data.polygons]); mi = np.zeros(len(f), np.int32); o.data.polygons.foreach_get('material_index', mi); o.data.polygons.foreach_set('material_index', np.where(f, mi + k, mi).astype(np.int32)); o.data.update()


# ---- 汚れ・傷・色むらを、場所を選んで付ける ----
def stain(o, color='#3a2c22', where='edge', amount=.7, size=.12, mat=None, seed=0):
    """場所を選んで、汚れや傷を付ける。where: edge=角 hollow=すき間 low=下の方 top=上向きの面 under=下向きの面、または lambda x,y,z,nx,ny,nz: 0〜1。size=むらの大きさm
    mat を書くと、色ではなく、そこだけ別の質感になる(塗装のはげた所に金属を出すなど)"""
    o = get(o); me = o.data
    if me.users > 1: o.data = me = me.copy()
    V = _wv(o); dg = float(np.linalg.norm(V.max(0) - V.min(0))); step = max(dg / 60, min(size * .5, dg / 14))
    if o.name not in _AT and len(V) < 60000: _uv(me); _dense(o, step); me['uv'] = 'keep'; V = _wv(o)
    T = _tris(me); N = _vn(V, T)
    if callable(where):
        try: w = np.asarray(where(V[:, 0], V[:, 1], V[:, 2], N[:, 0], N[:, 1], N[:, 2]), float); assert w.shape == (len(V),)
        except Exception: w = np.array([float(where(*a, *b_)) for a, b_ in zip(V.tolist(), N.tolist())])
    elif where in ('edge', 'hollow'):
        _, iv = np.unique(np.round(V / max(dg * 1e-5, 1e-6)), axis=0, return_inverse=True); iv = iv.ravel(); m_ = iv.max() + 1; P = np.zeros((m_, 3)); np.add.at(P, iv, V); P /= np.bincount(iv)[:, None]; F = iv[T]; Q = np.zeros((m_, 3)); np.add.at(Q, iv, N); Q = _nz(Q); E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); d = P[E[:, 1]] - P[E[:, 0]]; l = np.linalg.norm(d, axis=1); k = l > 1e-9; c = np.zeros(m_); np.add.at(c, E[k, 0], ((Q[E[k, 1]] - Q[E[k, 0]]) * d[k]).sum(1) / l[k]); c /= np.maximum(np.bincount(E[k, 0], minlength=m_), 1); c = c if where == 'edge' else -c
        w = np.clip(c / .22, 0, 1); w = np.maximum(w, _blur(w, E, 1)); w = w[iv]
    elif where in ('low', 'top', 'under'): z = (V[:, 2] - V[:, 2].min()) / max(np.ptp(V[:, 2]), 1e-6); w = 1 - _sm(z, 0, .45) if where == 'low' else _sm(N[:, 2] * (1 if where == 'top' else -1), .45, .9)
    else: raise ValueError('stain の where は edge hollow low top under か lambda')
    k = 1 / max(size, 1e-4); f = lambda q, s_: np.array([_nz3(p, seed + s_) for p in (V * q).tolist()]); n = .6 * f(k, 1) + .4 * f(k * 2.7, 7); w = np.clip(w, 0, 1) * _sm(n, -.35, .30) * amount
    if mat is not None:
        j = len(me.materials); me.materials.append(_mat(mat)); t = np.array([w[list(p.vertices)].mean() > .32 for p in me.polygons]); mi = np.zeros(len(t), np.int32); me.polygons.foreach_get('material_index', mi); me.polygons.foreach_set('material_index', np.where(t, j, mi).astype(np.int32)); me.update(); return o
    base = np.array([.6, .6, .6]); b0 = next((m for m in me.materials if m), None)
    if b0:
        p = next((x for x in b0.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None); s = p and p.inputs['Base Color']
        if s and s.is_linked and s.links[0].from_node.type == 'TEX_IMAGE': im = s.links[0].from_node.image; a = np.zeros(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); base = _lin(a.reshape(-1, 4)[::97, :3].mean(0))
        elif s: base = np.array(s.default_value[:3])
    g = np.clip(_lin(_hex(color)) / np.maximum(base, .02), 0, 1); a = me.color_attributes.get('Col')
    if a is None: a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); c = np.ones((len(V), 4), np.float32)
    else: c = np.zeros(len(V) * 4, np.float32); a.data.foreach_get('color', c); c = c.reshape(-1, 4)
    c[:, :3] *= 1 - w[:, None] * (1 - g); a.data.foreach_set('color', c.astype(np.float32).ravel()); me.color_attributes.active_color = a; me.color_attributes.render_color_index = me.color_attributes.active_color_index; me.update(); return o


def _nz3(p, s):
    from mathutils import noise as _n
    return _n.noise((p[0] + s * 3.7, p[1] - s * 1.3, p[2] + s * .9))


# ---- 自由な骨: 翼・首・しっぽ・触手・尾びれなど、どんな形にも入れる ----
_GR = {}


def rig(name, chains, parts=None, center=None, rigid=None, blend=.35):
    """好きな形に骨を入れる。chains={'首':[(x,y,z)付け根,…,先],'右翼':[…]} 点と点の間が1本の骨で、名前は 首1 首2 …。chains の中の (親の骨,[点,…]) で、ほかの骨の先につなげる
    parts=骨と一緒に動く物の並び(書かなければ、体・生き物・光をのぞく全部) center=胴の中心 rigid={'角':'首3'} 曲がらずに骨に付いて動く物
    このあと motion(name,'羽ばたく',[(0,dict(右翼=(0,-25,0),左翼=(0,25,0))),(.4,…)])。骨1本は 首2=(x,y,z度)、まとめて曲げるなら 首=(x,y,z度)、先を場所へ届かせるなら 首_to=(x,y,z)、全体は move turn"""
    nm, par, P, seg, ch = ['胴'], [-1], [None], [], {}
    st = [np.array((c[1] if isinstance(c[0], str) else c)[0], float) for c in chains.values()]; P[0] = np.array(center, float) if center is not None else np.mean(st, 0)
    for k, c in chains.items():
        to, pt = (c[0], c[1]) if isinstance(c[0], str) else ('胴', c); pt = np.array(pt, float)
        if len(pt) < 2: raise ValueError(f'rig: 「{k}」は、付け根と先の2点以上を書く')
        if to not in nm: raise ValueError(f'rig: 「{k}」の親「{to}」はない。先に書いた骨から選ぶ: ' + ' '.join(nm))
        ids = []
        for i in range(len(pt) - 1): nm.append(f'{k}{i + 1}'); par.append(nm.index(to) if i == 0 else len(nm) - 2); P.append(pt[i]); ids.append(len(nm) - 1)
        ch[k] = (ids, pt)
    skip = set(_BD) | set(_AT) | set(_RIG)
    ob = [get(o) for o in (parts if parts is not None else [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name not in skip])]; ob = [o for q in ob for o in (q if isinstance(q, (list, tuple)) else [q])]; name = name if isinstance(name, str) else name.name
    _GR[name] = dict(names=nm, par=par, pos=np.array(P), ch=ch, objs=[o.name for o in ob], rigid={(k if isinstance(k, str) else k.name): v for k, v in (rigid or {}).items()}, blend=blend); return name


def _gweights(g):   # 骨の重み。仕上がった形から計算する
    P, ch, nm = g['pos'], g['ch'], g['names']; W = {}; big = max([np.linalg.norm(np.ptp(c[1], 0)) for c in ch.values()] + [1e-3])
    A0 = [(P[0], c[1][0]) for c in ch.values() if g['par'][c[0][0]] == 0]
    def seg(X, a, b): d = b - a; t = np.clip((X - a) @ d / max(d @ d, 1e-12), 0, 1); return np.linalg.norm(X - a - t[:, None] * d, axis=1), t
    def wt(X, use=None):   # use: この物がかかわる骨だけにしぼる
        n = len(X); D = [np.min([seg(X, a, b)[0] for a, b in A0], 0) if A0 else np.linalg.norm(X - P[0], axis=1)]; S = [None]; K = [None]
        for k, (ids, pt) in ch.items():
            if use is not None and k not in use: continue
            l = np.linalg.norm(np.diff(pt, axis=0), axis=1); q = [seg(X, pt[i], pt[i + 1]) for i in range(len(ids))]; dd = np.array([x[0] for x in q]); i = dd.argmin(0); t = np.array([x[1] for x in q])[i, np.arange(n)]; f = (X - pt[0]) @ (pt[1] - pt[0]) / l[0] ** 2; D.append(dd.min(0) + np.maximum(0, -f) * l[0] * .8); S.append(i + t); K.append((k, ids, pt, l, f))
        D = np.array(D); m = D.argmin(0); w = np.zeros((n, len(nm))); w[m == 0, 0] = 1
        for j in range(1, len(D)):
            q = np.flatnonzero(m == j)
            if not len(q): continue
            k, ids, pt, l, f = K[j]; s = S[j][q]; i = np.minimum(s.astype(int), len(ids) - 1); u = s - i; b = g['blend']; ids = np.array(ids)
            up, dn = np.clip((u - (1 - b)) / (2 * b), 0, .5), np.clip((b - u) / (2 * b), 0, .5); up[i == len(ids) - 1] = 0; pr = np.where(i == 0, g['par'][ids[0]], ids[np.maximum(i - 1, 0)]); nx = ids[np.minimum(i + 1, len(ids) - 1)]; np.add.at(w, (q, ids[i]), 1 - up - dn); np.add.at(w, (q, nx), up); np.add.at(w, (q, pr), dn)
        return w
    allv = [_wv(bpy.data.objects[n]) for n in g['objs'] if n in bpy.data.objects]; whole = float(np.linalg.norm(np.concatenate(allv).max(0) - np.concatenate(allv).min(0))) if allv else 1.
    for n in g['objs']:
        o = bpy.data.objects.get(n)
        if o is None or bpy.context.scene.objects.get(n) is None: continue
        if o.data.users - bool(o.data.use_fake_user) > 1: o.data = o.data.copy()
        X = _wv(o); r = g['rigid'].get(n)
        if r is not None:
            if r not in nm: raise ValueError(f'rig の rigid: 骨「{r}」はない。' + ' '.join(nm))
            w = np.zeros((len(X), len(nm))); w[:, nm.index(r)] = 1
        elif np.linalg.norm(np.ptp(X, 0)) < whole * .07: w = np.repeat(wt(X.mean(0)[None]), len(X), 0)   # 小さい物(目、ねじ)は、形をくずさずに付いて動く
        else:   # 胴の形に、首の付け根が少しだけ入っているような時は、引っぱられないようにする
            lo, hi = X.min(0), X.max(0); e = np.linalg.norm(hi - lo) * .04; use = set()
            for k, (ids, pt) in ch.items():
                S_ = np.concatenate([a + (b_ - a) * np.linspace(0, 1, 9)[:, None] for a, b_ in zip(pt, pt[1:])]); r_ = ((S_ >= lo - e) & (S_ <= hi + e)).all(1).mean(); (r_ > .45 or not ((P[0] >= lo) & (P[0] <= hi)).all()) and use.add(k)
            w = wt(X, use)
        W[n] = w
    return W


def _reach(P, to, it=16):   # 何本つながっていても、先を to へ届かせる。長さは変えない
    P = [p.copy() for p in P]; l = [np.linalg.norm(b - a) for a, b in zip(P, P[1:])]; a0 = P[0].copy(); L = sum(l); d = to - a0; n = np.linalg.norm(d)
    if n > L * .999: to = a0 + d / max(n, 1e-9) * L * .999
    for _ in range(it):
        P[-1] = to.copy()
        for i in range(len(P) - 2, -1, -1): v = P[i] - P[i + 1]; P[i] = P[i + 1] + v / max(np.linalg.norm(v), 1e-9) * l[i]
        P[0] = a0.copy()
        for i in range(len(P) - 1): v = P[i + 1] - P[i]; P[i + 1] = P[i] + v / max(np.linalg.norm(v), 1e-9) * l[i]
        if np.linalg.norm(P[-1] - to) < L * 1e-4: break
    return P


def _generic_anim(n):
    g = _GR[n]; nm, par, P0, ch = g['names'], g['par'], g['pos'], g['ch']; ix = {k: i for i, k in enumerate(nm)}; out = {}; base = {**{k: 0. for k in nm}, **{k: 0. for k in ch}, 'move': 0., 'turn': 0., **{k + '_to': c[1][-1] for k, c in ch.items()}}
    for name, (T, fps, f, loop) in _MV.get(('g', n), {}).items():
        _rest(f, base); ts = _frames(T, fps, loop); QS, MS = [], []
        for t in ts:
            r = dict(f(float(t))); mv = np.asarray(r.pop('move', (0, 0, 0)), float); tn = r.pop('turn', 0.); tn = _eu(np.ravel(tn)) if np.size(tn) == 3 else _eu((0, 0, float(np.ravel(tn)[-1]))); z = np.zeros((len(nm), 3)); ik = {}
            for k, v in r.items():
                v = np.asarray(v, float)
                if k in ch: z[ch[k][0]] += np.broadcast_to(v, 3) / len(ch[k][0])
                elif k in ix: z[ix[k]] += np.broadcast_to(v, 3)
                elif k.endswith('_to') and k[:-3] in ch: ik[k[:-3]] = v
                else: raise ValueError(f'動き「{name}」: 骨「{k}」はない。使えるのは ' + ' '.join(nm + list(ch)) + ' と、先を届かせる ' + ' '.join(k + '_to' for k in ch) + ' move turn')
            for k, l in g.get('lim', {}).items(): z[ix[k]] = np.clip(z[ix[k]], l[:, 0], l[:, 1])
            Q, P = [None] * len(nm), [None] * len(nm); own = {}
            for k in ik:
                for q, i in enumerate(ch[k][0]): own[i] = (k, q)
            sol = {}
            for i in range(len(nm)):
                p = par[i]
                if p < 0: Q[i] = tn @ _eu(z[i]); P[i] = P0[i] + mv; continue
                P[i] = P[p] + Q[p] @ (P0[i] - P0[p])
                if i in own:
                    k, q = own[i]; ids, pt = ch[k]
                    if q == 0:   # まず曲げてから、先を届かせる
                        A, B, S_ = Q[p], P[i], [P[i]]
                        for e in range(len(ids)): A = A @ _eu(z[ids[e]]); B = B + A @ (pt[e + 1] - pt[e]); S_.append(B)
                        sol[k] = _reach(S_, np.asarray(ik[k], float))
                    s = sol[k]; P[i] = s[q]; Q[i] = _toward(Q[p] @ (pt[q + 1] - pt[q]), s[q + 1] - s[q]) @ Q[p]
                else: Q[i] = Q[p] @ _eu(z[i])
            QS.append(np.array(Q)); MS.append(P[0])
        out[name] = (ts, np.array(QS), np.array(MS), loop)
    return dict(names=[k for k in nm], par=par, pos=P0, anim=out, w=_gweights(g))


# ---- 書き出した後: Blender の書き出しに入らない質感を足す ----
def _matpost(path='/out/model.glb'):
    M = {m.name: m for m in bpy.data.materials if m.get('coat') or m.get('brush')}
    if not M: return
    b = open(path, 'rb').read(); n = int.from_bytes(b[12:16], 'little'); j = json.loads(b[20:20 + n]); used = set(j.get('extensionsUsed', [])); hit = False
    for m in j.get('materials', []):
        q = M.get(m.get('name'))
        if not q: continue
        e = m.setdefault('extensions', {}); hit = True
        if q.get('coat'): e['KHR_materials_clearcoat'] = {'clearcoatFactor': float(q['coat']), 'clearcoatRoughnessFactor': float(q.get('coat_rough', .03))}; used.add('KHR_materials_clearcoat')
        if q.get('brush'): e['KHR_materials_anisotropy'] = {'anisotropyStrength': float(q['brush']), 'anisotropyRotation': math.radians(float(q.get('brush_turn', 0)))}; used.add('KHR_materials_anisotropy')
    if not hit: return
    j['extensionsUsed'] = sorted(used); h = json.dumps(j, ensure_ascii=False, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); r = b[20 + n:]
    with open(path, 'wb') as f: f.write(b[:8] + (20 + len(h) + len(r)).to_bytes(4, 'little') + len(h).to_bytes(4, 'little') + b'JSON' + h + r)


# ---- 形の検査 ----
def _check():
    """重なった面、どこにもつながっていないかけら、裏返しの形を探す"""
    out = []; C, A, I, N_ = [], [], [], []; ob = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name not in _AT and o.name not in _BD and o.name not in _RIG and not any(o.name.startswith(k + '_') for k in _RIG)]; box_ = []
    for i, o in enumerate(ob):
        me = o.data; n = len(me.polygons)
        if not n: continue
        V = _wv(o); c = np.zeros(n * 3, np.float32); me.polygons.foreach_get('center', c); M = np.array(o.matrix_basis); c = c.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]; T = _tris(me); a = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); s = float((V[T[:, 0]] * a).sum() / 6); ar = np.zeros(n, np.float32); me.polygons.foreach_get('area', ar); C.append(c); A.append(ar); I.append(np.full(n, i)); lo, hi = V.min(0), V.max(0); box_.append((o.name, lo, hi))
        E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); _, iv = np.unique(np.round(V, 5), axis=0, return_inverse=True); iv = iv.ravel(); E = np.sort(iv[E], 1); u, k = np.unique(E, axis=0, return_counts=True); closed = (k == 2).all()
        if closed and s < -1e-9 * max(1, float(np.prod(hi - lo))) and np.linalg.det(M[:3, :3]) > 0: out.append(dict(kind='裏返し', a=o.name, at=((lo + hi) / 2).tolist(), r=float(np.linalg.norm(hi - lo)) / 2))
        if 1 < iv.max() + 1 <= 60000 and len(ob) <= 400:   # かけら
            lb = np.arange(iv.max() + 1)
            for _ in range(200):
                q = lb.copy(); np.minimum.at(q, u[:, 0], lb[u[:, 1]]); np.minimum.at(q, u[:, 1], q[u[:, 0]]); q = q[q]
                if (q == lb).all(): break
                lb = q
            ids = np.unique(lb)
            if 1 < len(ids) <= 200:
                P = np.zeros((iv.max() + 1, 3)); P[iv] = V; B = [(P[lb == q].min(0), P[lb == q].max(0)) for q in ids]; L_, H_ = np.array([x[0] for x in B]), np.array([x[1] for x in B])
                for q in range(len(ids)):
                    t = ((L_[q] <= H_ + .01) & (H_[q] >= L_ - .01)).all(1); t[q] = False
                    if not t.any(): box_.append((o.name, L_[q], H_[q], 1))
    whole = [b for b in box_ if len(b) == 3]
    for n, lo, hi, _ in [b for b in box_ if len(b) == 4][:60]:
        if lo[2] > .03 and not any(m != n and (lo <= h + .01).all() and (hi >= l - .01).all() for m, l, h in whole): out.append(dict(kind='はなれたかけら', a=n, at=((lo + hi) / 2).tolist(), r=float(np.linalg.norm(hi - lo)) / 2))
    if C:
        C, A, I = np.concatenate(C), np.concatenate(A), np.concatenate(I); k = np.round(np.concatenate([C / .0006, np.log(np.maximum(A, 1e-12))[:, None] * 20], 1)).astype(np.int64); _, iv, ct = np.unique(k, axis=0, return_inverse=True, return_counts=True); iv = iv.ravel(); d = np.flatnonzero((ct[iv] > 1) & (A > 1e-7)); g = {}
        for q in d[np.argsort(iv[d], kind='stable')].tolist(): g.setdefault(iv[q], []).append(q)
        pr = {}
        for l in g.values():
            a, b = sorted((ob[I[l[0]]].name, ob[I[l[1]]].name)); pr.setdefault((a, b), []).append(l[0])
        for (a, b), l in sorted(pr.items(), key=lambda x: -float(A[x[1]].sum()))[:12]: q = l[int(np.argmax(A[l]))]; out.append(dict(kind='重なった面', a=a, b=b, n=len(l), at=C[q].tolist(), r=float(max(math.sqrt(float(A[q])) * 1.2, .01))))
    return out


def photo(bright=1., bloom=0., blur=0., focus=None, sun=None, soft=None, ao=1., env=1., hdri=None):
    """写し方。bright=明るさの倍率 bloom=光のにじみ0〜1 blur=前後のぼけ0〜1 focus=(x,y,z)ピントの場所 sun=(横の向き度,高さ度) soft=影のふちのやわらかさ0〜1 ao=すき間の影0〜2 env=まわりの明るさの倍率 hdri=まわりの景色の画像のURL(.hdr か 横2:縦1の絵)"""
    _PH.update(bright=float(bright), bloom=float(bloom), blur=float(blur), focus=[float(x) for x in focus] if focus is not None else None, sun=[float(x) for x in sun] if sun is not None else None, soft=None if soft is None else float(soft), ao=float(ao), env=float(env), hdri=hdri); SCENE['photo'] = dict(_PH)


API.update(edit=edit, link=link, stain=stain, rig=rig, photo=photo)
