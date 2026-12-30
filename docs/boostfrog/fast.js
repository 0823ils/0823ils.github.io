/* 絵を描く所と、さわったかを調べる所を速くする。結果は、もとの処理と同じ。
   ・スプライトとスタンプ: 1つずつ描かずに、まとめて1回で描く(絵は8枚まで、画像効果つきも)
   ・三角形の塗りつぶし: ためておいて、まとめて1回で描く
   ・さわった/色にさわった: 1行ずつまとめて調べる。まん中の行から見るので、当たっている時はすぐ終わる
   ・重なりの順番: 動いた所だけずらす */
(function () {
  'use strict';
  var plain = window.__twPlain;
  window.__twFastRender = function (R) {
    var gl = R._gl, proto = Object.getPrototypeOf(R), twgl = R.exports.twgl;
    tri(R, gl, twgl);
    if (plain) return;
    if (!proto.__fast) {
      proto.__fast = true; touching(proto); order(proto);
      ['_drawThese', 'penStamp'].forEach(function (k) { var old = proto[k]; proto['__old' + k] = old; proto[k] = function () { var f = this['__fast' + k]; return (f || old).apply(this, arguments); }; });
    }
    try { if (gl instanceof WebGL2RenderingContext) batch(R, gl, twgl); } catch (e) { console.warn('[fast]', e); }
  };

  /* gl の命令の前に、たまっている物を描く。描いたあと、つないであった物を元に戻す */
  function guard(gl, names, need, flush) {
    var two = typeof WebGL2RenderingContext === 'function' && gl instanceof WebGL2RenderingContext;
    names.forEach(function (f) {
      var o = gl[f]; if (!o) return;
      gl[f] = function () {
        if (need(arguments)) {
          var q = function (k) { return gl.getParameter(gl[k]); }, c = [], i, a = q('ACTIVE_TEXTURE'), z = q('FRAMEBUFFER_BINDING'), v = q('VIEWPORT'), p = q('CURRENT_PROGRAM'), b = q('ARRAY_BUFFER_BINDING'), w = two ? q('VERTEX_ARRAY_BINDING') : null;
          for (i = 0; i < 8; i++) { gl.activeTexture(gl.TEXTURE0 + i); c.push(q('TEXTURE_BINDING_2D')); }
          flush();
          for (i = 0; i < 8; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, c[i]); }
          gl.activeTexture(a); gl.bindFramebuffer(gl.FRAMEBUFFER, z); gl.viewport(v[0], v[1], v[2], v[3]); gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, b); if (w) gl.bindVertexArray(w);
        }
        return o.apply(gl, arguments);
      };
    });
  }

  /* ---- まとめて描く ---- */
  var F = ['color', 'fisheye', 'whirl', 'pixelate', 'mosaic', 'brightness', 'ghost'];
  function batch(R, gl, twgl) {
    var W = 16, CAP = 1024, data = new Float32Array(W * CAP), n = 0, mask = 0, k = 0, last = 0, tex = [], near = [], SL = 8, proj = null, target = null;
    var old = R.__old_drawThese, oldStamp = R.__oldpenStamp, GU = R.exports.Drawable.prototype.getUniforms, SM = R._shaderManager, GS = SM.getShader, E = R.exports.ShaderManager.EFFECT_INFO, PIX = E.pixelate.mask, progs = new Map(), src = null, busy = false;
    var ibuf = gl.createBuffer(), sN = gl.createSampler(), sL = gl.createSampler();
    [[sN, gl.NEAREST], [sL, gl.LINEAR]].forEach(function (s) { gl.samplerParameteri(s[0], gl.TEXTURE_MIN_FILTER, s[1]); gl.samplerParameteri(s[0], gl.TEXTURE_MAG_FILTER, s[1]); gl.samplerParameteri(s[0], gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(s[0], gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); });

    var none = gl.createTexture(), at = gl.getParameter(gl.ACTIVE_TEXTURE);
    for (var j = SL - 1; j >= 0; j--) { gl.activeTexture(gl.TEXTURE0 + j); gl.bindTexture(gl.TEXTURE_2D, none); }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.activeTexture(at);

    // もとのシェーダーの文を、1つずつの設定(uniform)の代わりに、まとめた表から読む形に書きかえる
    function source() {
      var p = R._shaderManager.getShader('default', 0).program, o = {};
      gl.getAttachedShaders(p).forEach(function (s) { o[gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.VERTEX_SHADER ? 'v' : 'f'] = gl.getShaderSource(s).replace(/^(?:\s*#define [^\n]*\n)+/, ''); });
      return o;
    }
    var FX = { u_color: 'fA.x', u_brightness: 'fA.y', u_ghost: 'fA.z', u_mosaic: 'fA.w', u_fisheye: 'fB.x', u_whirl: 'fB.y', u_pixelate: 'fB.z', u_skinSize: 'vec2(fB.w, fC)' };
    function program(m, multi) {
      var key = m * 2 + (multi ? 1 : 0), q = progs.get(key); if (q !== undefined) return q;
      src = src || source();
      var def = '#define DRAW_MODE_default\n' + F.map(function (e) { return m & E[e].mask ? '#define ENABLE_' + e + '\n' : ''; }).join('');
      var v = '#version 300 es\n' + def + '#define attribute in\n#define varying out\n' + src.v.replace('uniform mat4 u_modelMatrix;',
        'in vec4 i_a; in vec4 i_b; in vec4 i_c; in vec4 i_d;\nflat out vec4 fA; flat out vec4 fB; flat out float fC; flat out int fT;\n#define u_modelMatrix mat4(i_a.x, i_a.y, 0, 0, i_a.z, i_a.w, 0, 0, 0, 0, 1, 0, i_b.x, i_b.y, 0, 1)')
        .replace(/void main\(\)\s*\{/, 'void main() {\nfA = i_c; fB = i_d; fC = i_b.w; fT = int(i_b.z);\n');
      var f = '#version 300 es\n' + def + '#define varying in\n#define texture2D(s, p) pick(p)\n' + src.f.replace(/gl_FragColor/g, 'outC').replace('uniform sampler2D u_skin;',
        'flat in vec4 fA; flat in vec4 fB; flat in float fC; flat in int fT;\nout vec4 outC;\n' + (multi
          ? 'uniform sampler2D u_s[' + SL + '];\nvec4 pick(vec2 p) {\nswitch (fT) {\n' + Array.from({ length: SL - 1 }, function (_, i) { return 'case ' + i + ': return texture(u_s[' + i + '], p);\n'; }).join('') + 'default: return texture(u_s[' + (SL - 1) + '], p);\n}\n}'
          : 'uniform sampler2D u_s[1];\nvec4 pick(vec2 p) { return texture(u_s[0], p); }'));
      f = f.replace(/uniform (?:float|vec2) (u_\w+);/g, function (a, u) { return FX[u] ? '#define ' + u + ' ' + FX[u] : a; });
      var p = gl.createProgram(), add = function (t, s) { var h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; };
      var hs = [add(gl.VERTEX_SHADER, v), add(gl.FRAGMENT_SHADER, f)]; gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('[fast] まとめて描けない', hs.map(function (h) { return gl.getShaderInfoLog(h); }).join('\n'), gl.getProgramInfoLog(p)); progs.set(key, null); return null; }
      hs.forEach(function (h) { gl.deleteShader(h); });
      gl.useProgram(p); gl.uniform1iv(gl.getUniformLocation(p, 'u_s[0]'), multi ? [0, 1, 2, 3, 4, 5, 6, 7] : [0]);
      var vao = gl.createVertexArray(), L = function (a) { return gl.getAttribLocation(p, a); }, B = R._bufferInfo.attribs; gl.bindVertexArray(vao);
      ['a_position', 'a_texCoord'].forEach(function (a) { var l = L(a); if (l < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, B[a].buffer); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); });
      gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
      ['i_a', 'i_b', 'i_c', 'i_d'].forEach(function (a, i) { var l = L(a); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, W * 4, i * 16); gl.vertexAttribDivisor(l, 1); });
      gl.bindVertexArray(null);
      q = { p: p, vao: vao, u: gl.getUniformLocation(p, 'u_projectionMatrix'), m: null }; progs.set(key, q); return q;
    }

    function flush() {
      if (!n) return;
      var c = n, t = k; n = 0; k = 0; last = 0; busy = true;
      var q = program(mask, t > 1);
      if (target) { twgl.bindFramebufferInfo(gl, target._framebuffer); gl.viewport(0, 0, target._size[0], target._size[1]); }
      gl.useProgram(q.p); if (q.m !== proj) { gl.uniformMatrix4fv(q.u, false, proj); q.m = proj; }
      gl.bindVertexArray(q.vao); gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW, 0, c * W);
      for (var i = 0; i < t; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.bindSampler(i, near[i] ? sN : sL); }
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, c);
      gl.bindVertexArray(null); for (i = t - 1; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, none); gl.bindSampler(i, null); tex[i] = null; }   // ペンの絵をつないだまま、ペンに描くとエラーになるので、外しておく
      if (target) twgl.bindFramebufferInfo(gl, null);
      busy = false;
    }
    // ためている間に、絵そのものが変わる・消える時は、先に描いてしまう。拡張機能などが、描き先を直接変える時も
    guard(gl, ['texImage2D', 'texSubImage2D', 'copyTexImage2D', 'copyTexSubImage2D', 'texStorage2D'], function () { return n > 0 && !busy && tex.indexOf(gl.getParameter(gl.TEXTURE_BINDING_2D)) >= 0; }, flush);
    guard(gl, ['deleteTexture'], function (a) { return n > 0 && !busy && tex.indexOf(a[0]) >= 0; }, flush);
    guard(gl, ['bindFramebuffer'], function () { return n > 0 && !busy && target !== null; }, flush);

    function add(u, t, nr, m, skin) {
      if (n && (m !== mask || n === CAP)) flush();
      var s = last;
      if (!(s < k && tex[s] === t && near[s] === nr)) {
        for (s = 0; s < k; s++) if (tex[s] === t && near[s] === nr) break;
        if (s === k) { if (k === SL) { flush(); s = 0; } tex[s] = t; near[s] = nr; k = s + 1; }
        last = s;
      }
      mask = m; var M = u.u_modelMatrix, i = n * W, d = data; n++;
      d[i] = M[0]; d[i + 1] = M[1]; d[i + 2] = M[4]; d[i + 3] = M[5]; d[i + 4] = M[12]; d[i + 5] = M[13]; d[i + 6] = s;
      if (m) {
        d[i + 8] = u.u_color; d[i + 9] = u.u_brightness; d[i + 10] = u.u_ghost; d[i + 11] = u.u_mosaic; d[i + 12] = u.u_fisheye; d[i + 13] = u.u_whirl; d[i + 14] = u.u_pixelate;
        if (m & PIX) { var z = skin.size; d[i + 15] = z[0]; d[i + 7] = z[1]; }
      }
    }

    var sc = [0, 0], ok = -1, bad = function (r, m) { r._doExitDrawRegion(); if (program(m, false) === null || program(m, true) === null) return true; ok = m; return false; };
    // 拡張機能が、1つずつの描き方(重ね方・切り抜きなど)を変えている時は、まとめずに、もとの描き方をする
    R.__fast_drawThese = function (list, mode, pr, o) {
      if (mode !== 'default' || SM.getShader !== GS || o && (o.extraUniforms || o.filter || o.effectMask !== undefined)) return old.apply(this, arguments);
      o = o || {}; this._doExitDrawRegion(); flush(); target = null; proj = pr;
      var fw = o.framebufferWidth, fh = o.framebufferHeight, N = this._nativeSize, S = 'framebufferWidth' in o && 'framebufferHeight' in o && fw !== N[0] && fh !== N[1], D = this._allDrawables;
      for (var i = 0, len = list.length; i < len; i++) {
        var d = D[list[i]]; if (!d._visible && !o.ignoreVisibility) continue;
        var skin = d._skin; if (!skin || o.skipPrivateSkins && skin.private) continue;
        var a = d._scale; if (S) { sc[0] = a[0] * fw / N[0]; sc[1] = a[1] * fh / N[1]; } else { sc[0] = a[0]; sc[1] = a[1]; }
        var t = skin.getTexture(sc); if (!t) continue;
        if (d.getUniforms !== GU || d.enabledEffects !== ok && bad(this, d.enabledEffects)) { flush(); var one = Object.assign({ ignoreVisibility: true }, o); old.call(this, [list[i]], mode, pr, one); continue; }
        var u = d.getUniforms(); if (skin.getUniforms !== SU) skin.getUniforms(sc);
        add(u, t, !!skin.useNearest(sc, d), d.enabledEffects, skin);
      }
      flush(); this._regionId = null;
    };
    var SU = R.exports.Skin.prototype.getUniforms;

    // スタンプ: ペンの絵に描くものを、ためておく。線や三角形、読み出しなど、ほかのことをする前に、まとめて描く
    var box = new R.exports.Rectangle(), cur = null, region = { enter: function () {}, exit: function () { flush(); target = null; } }, P = new WeakMap();
    R.__fastpenStamp = function (pid, id) {
      var d = this._allDrawables[id]; if (!d || !d._skin || !d._skin.isMetricsReady()) return;
      var b = d.getFastBounds(box); if (!this.offscreenTouching) b.clamp(this._xLeft, this._xRight, this._yBottom, this._yTop); if (b.width === 0 || b.height === 0) return;
      var pen = this._allSkins[pid], m = d.enabledEffects, skin = d._skin, N = this._nativeSize, q = pen.renderQuality;
      if (d.getUniforms !== GU || SM.getShader !== GS || m !== ok && bad(this, m)) { this._doExitDrawRegion(); return oldStamp.call(this, pid, id); }
      var a = d._scale, fw = N[0] * q, fh = N[1] * q; if (fw !== N[0] && fh !== N[1]) { sc[0] = a[0] * fw / N[0]; sc[1] = a[1] * fh / N[1]; } else { sc[0] = a[0]; sc[1] = a[1]; }
      var t = skin.getTexture(sc);
      if (t) {
        if (this._regionId !== region || cur !== pen) {
          this._doExitDrawRegion(); this.enterDrawRegion(region); cur = target = pen;
          var z = P.get(pen); if (!z || z.w !== N[0] || z.h !== N[1]) P.set(pen, z = { w: N[0], h: N[1], m: twgl.m4.ortho(-N[0] / 2, N[0] / 2, N[1] / 2, -N[1] / 2, -1, 1) }); proj = z.m;
        }
        var u = d.getUniforms(); if (skin.getUniforms !== SU) skin.getUniforms(sc);
        add(u, t, !!skin.useNearest(sc, d), m, skin);
      }
      pen._silhouetteDirty = true; this.dirty = true;
    };
  }

  /* ---- 三角形 ---- */
  function tri(R, gl, twgl) {
    var CAP = 3000, W = 6, data = null, n = 0, busy = false, prog = null, buf = null, lp, lc, cur = null;
    function init() {
      var p = gl.createProgram(); [[gl.VERTEX_SHADER, 'attribute vec2 p; attribute vec4 c; varying vec4 v; void main() { v = c; gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, 'precision mediump float; varying vec4 v; void main() { gl_FragColor = v; }']].forEach(function (s) { var h = gl.createShader(s[0]); gl.shaderSource(h, s[1]); gl.compileShader(h); gl.attachShader(p, h); });
      gl.linkProgram(p); prog = p; lp = gl.getAttribLocation(p, 'p'); lc = gl.getAttribLocation(p, 'c'); buf = gl.createBuffer(); data = new Float32Array(CAP * W * 3);
    }
    function flush() {
      if (!n) return; var c = n; n = 0; busy = true; twgl.bindFramebufferInfo(gl, cur._framebuffer); gl.viewport(0, 0, cur._size[0], cur._size[1]);
      gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, c * W * 3), gl.STREAM_DRAW);
      gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, W * 4, 0); gl.enableVertexAttribArray(lc); gl.vertexAttribPointer(lc, 4, gl.FLOAT, false, W * 4, 8);
      gl.drawArrays(gl.TRIANGLES, 0, c * 3); twgl.bindFramebufferInfo(gl, null); busy = false;
    }
    guard(gl, ['bindFramebuffer'], function () { return n > 0 && !busy; }, flush);
    var region = { enter: function () {}, exit: flush }, ls = null, col = [0, 0, 0, 1];
    R.penTriangle = function (pid, x1, y1, x2, y2, x3, y3, c, parse) {
      var pen = this._allSkins[pid]; if (!pen || !pen._framebuffer) return;
      if (!prog) init();
      if (this._regionId !== region || cur !== pen) { this._doExitDrawRegion(); this.enterDrawRegion(region); cur = pen; } else if (n === CAP) flush();
      if (c !== ls) { var q = parse(c); ls = c; col[0] = q[0] * q[3]; col[1] = q[1] * q[3]; col[2] = q[2] * q[3]; col[3] = q[3]; }
      var N = this._nativeSize, sx = 2 / N[0], sy = -2 / N[1], i = n * W * 3, d = data, r = col[0], g = col[1], b = col[2], a = col[3]; n++;   // ペンの絵は上下を逆にして持っているので、y の符号を変える
      d[i] = x1 * sx; d[i + 1] = y1 * sy; d[i + 2] = r; d[i + 3] = g; d[i + 4] = b; d[i + 5] = a;
      d[i + 6] = x2 * sx; d[i + 7] = y2 * sy; d[i + 8] = r; d[i + 9] = g; d[i + 10] = b; d[i + 11] = a;
      d[i + 12] = x3 * sx; d[i + 13] = y3 * sy; d[i + 14] = r; d[i + 15] = g; d[i + 16] = b; d[i + 17] = a;
      pen._silhouetteDirty = true; this.dirty = true;
    };
  }

  /* ---- さわったか ---- */
  var row = new Uint8Array(4096), fr = Math.fround, fl = Math.floor, x0 = 0, x1 = 0, left = 0;   // x0〜x1: 1 がある範囲。left: まだきまっていない数
  // 1行のうち、絵のある所に 1 を入れる。1つでもあれば true
  function rowSet(T, y, l, r) {
    var o = y * T.h + T.i, g = T.g, a = T.a, d = T.d, yb = y * T.b, ye = y * T.e, c = T.c, f = T.f, W = T.W, H = T.H, D = T.D, W1 = W - 1, H1 = H - 1, L = T.L, e = 1e-6, m = 0, s = 0, z1 = 0;
    for (var x = l; x <= r; x++) {
      var q = x * g + o, u = fr(.5 - (x * a + yb + c) / q), v = fr((x * d + ye + f) / q + .5), z = 0; if (Math.abs(u) < e) u = 0; if (Math.abs(v) < e) v = 0;
      var X = fl(u * W1), Y = fl(v * H1);
      if (L) { if (X >= -1 && Y >= -1 && X < W && Y < H) { var p = 4 * (Y * W + X) + 3; if (X >= 0 && (Y >= 0 && D[p] > 0 || Y + 1 < H && D[p + 4 * W] > 0) || X + 1 < W && (Y >= 0 && D[p + 4] > 0 || Y + 1 < H && D[p + 4 * W + 4] > 0)) z = 1; } }
      else if (X >= 0 && Y >= 0 && X < W && Y < H && D[4 * (Y * W + X) + 3] > 0) z = 1;
      row[x - l] = z; if (z === 1) { if (m === 0) s = x; m++; z1 = x; }
    }
    x0 = s; x1 = z1; left = m; return m !== 0;
  }
  // 2つの絵が、四角 l〜r, lo〜hi の中で重なっているか
  function pair(P, T, l, r, lo, hi) {
    var g = P.g, a = P.a, c = P.c, d = P.d, f = P.f, W = P.W, H = P.H, D = P.D, W1 = W - 1, H1 = H - 1, L = P.L, e = 1e-6;
    var g2 = T.g, a2 = T.a, c2 = T.c, d2 = T.d, f2 = T.f, Wb = T.W, Hb = T.H, D2 = T.D, W2 = Wb - 1, H2 = Hb - 1, L2 = T.L, q, u, v, X, Y, p;
    for (var y = lo; y <= hi; y++) {
      var o = y * P.h + P.i, yb = y * P.b, ye = y * P.e, o2 = y * T.h + T.i, yb2 = y * T.b, ye2 = y * T.e;
      for (var x = l; x <= r; x++) {
        q = x * g + o; u = fr(.5 - (x * a + yb + c) / q); v = fr((x * d + ye + f) / q + .5); if (Math.abs(u) < e) u = 0; if (Math.abs(v) < e) v = 0;
        X = fl(u * W1); Y = fl(v * H1);
        if (L) { if (!(X >= -1 && Y >= -1 && X < W && Y < H)) continue; p = 4 * (Y * W + X) + 3; if (!(X >= 0 && (Y >= 0 && D[p] > 0 || Y + 1 < H && D[p + 4 * W] > 0) || X + 1 < W && (Y >= 0 && D[p + 4] > 0 || Y + 1 < H && D[p + 4 * W + 4] > 0))) continue; }
        else if (!(X >= 0 && Y >= 0 && X < W && Y < H && D[4 * (Y * W + X) + 3] > 0)) continue;
        q = x * g2 + o2; u = fr(.5 - (x * a2 + yb2 + c2) / q); v = fr((x * d2 + ye2 + f2) / q + .5); if (Math.abs(u) < e) u = 0; if (Math.abs(v) < e) v = 0;
        X = fl(u * W2); Y = fl(v * H2);
        if (L2) { if (!(X >= -1 && Y >= -1 && X < Wb && Y < Hb)) continue; p = 4 * (Y * Wb + X) + 3; if (X >= 0 && (Y >= 0 && D2[p] > 0 || Y + 1 < Hb && D2[p + 4 * Wb] > 0) || X + 1 < Wb && (Y >= 0 && D2[p + 4] > 0 || Y + 1 < Hb && D2[p + 4 * Wb + 4] > 0)) return true; }
        else if (X >= 0 && Y >= 0 && X < Wb && Y < Hb && D2[4 * (Y * Wb + X) + 3] > 0) return true;
      }
    }
    return false;
  }
  // row が 1 の所の色を、上の絵から順に見る。きまった所は 0、すけている絵がある所は 2(あとで、まぜた色を調べる)にする。k はさがす色
  function rowColor(T, y, l, r, base, k0, k1, k2) {
    var o = y * T.h + T.i, g = T.g, a = T.a, d = T.d, yb = y * T.b, ye = y * T.e, c = T.c, f = T.f, W = T.W, H = T.H, D = T.D, W1 = W - 1, H1 = H - 1, e = 1e-6;
    for (var x = l; x <= r; x++) {
      if (row[x - base] !== 1) continue;
      var q = x * g + o, u = fr(.5 - (x * a + yb + c) / q), v = fr((x * d + ye + f) / q + .5); if (Math.abs(u) < e) u = 0; if (Math.abs(v) < e) v = 0;
      if (!(u >= 0 && v >= 0 && u <= 1 && v <= 1)) continue;
      var p = 4 * (Math.max(0, Math.min(fl(v * H1), H1)) * W + Math.max(0, Math.min(fl(u * W1), W1))), A = D[p + 3];
      if (A === 0) continue; left--; if (A !== 255) { row[x - base] = 2; continue; }
      if ((248 & D[p]) === k0 && (248 & D[p + 1]) === k1 && (240 & D[p + 2]) === k2) return true;
      row[x - base] = 0;
    }
    return false;
  }
  function touching(proto) {
    var oldT = proto.isTouchingDrawables, oldC = proto.isTouchingColor, px = new Uint8ClampedArray(4), out = new Uint8ClampedArray(4);
    // 絵のない所を調べなくてすむように、絵のある四角の外は飛ばす。k は、なめらかに拡大した絵がはみ出す分
    var limH = function (T, d) {
      var b = d.getAABB(), s = d._skinScale, m = Math.min(T.W, T.H) - 1, k = m > 0 ? 2 + Math.max(Math.abs(s[0]), Math.abs(s[1])) / m : Infinity;
      T.l = b.left - k; T.r = b.right + k; T.t = b.top + k; T.o = b.bottom - k; return T;
    };
    var lim = function (T, d) { var b = d.getAABB(); T.l = b.left - 1; T.r = b.right + 1; T.t = b.top + 1; T.o = b.bottom - 1; return T; };
    proto.isTouchingDrawables = function (id, list) {
      var me = this._allDrawables[id]; if (!me._visible) return false;
      var C = this._candidatesTouching(id, list || this._drawList); if (C.length === 0) return false;
      me.updateCPURenderAttributes();
      var P = me.pixelTester(), T = [], i, b;
      if (P) for (i = 0; i < C.length; i++) { var t = C[i].drawable.pixelTester(); if (!t) break; T.push(limH(t, C[i].drawable)); }
      b = this._candidatesBounds(C); var l = b.left, r = b.right, lo = b.bottom, hi = b.top;
      if (!P || T.length !== C.length || !(r - l < 4096) || l !== fl(l) || lo !== fl(lo)) return oldT.call(this, id, list || this._drawList);
      for (i = 0; i < T.length; i++) { t = T[i]; t.x0 = Math.max(l, Math.ceil(t.l)); t.x1 = Math.min(r, fl(t.r)); t.y0 = Math.max(lo, Math.ceil(t.o)); t.y1 = Math.min(hi, fl(t.t)); }
      // まん中が当たっていれば、すぐ終わる
      for (i = 0; i < T.length; i++) { t = T[i]; var mx = t.x0 + t.x1 >> 1, my = t.y0 + t.y1 >> 1; if (t.x1 >= t.x0 && t.y1 >= t.y0 && P.hit(mx, my) && t.hit(mx, my)) return true; }
      for (i = 0; i < T.length; i++) { t = T[i]; if (pair(P, t, t.x0, t.x1, t.y0, t.y1)) return true; }
      return false;
    };
    // 色: まとめて調べられる時(画像効果のない絵だけ)は、本当に重なっている広さで、CPUで調べるかGPUで調べるかを決める
    proto.isTouchingColor = function (id, col, mask) {
      var me = this._allDrawables[id], bg = this._backgroundColor3b, C, b, i;
      if (this._debugCanvas || this._useGpuMode !== 'Automatic') return oldC.apply(this, arguments);
      C = this._candidatesTouching(id, this._drawList);
      if ((248 & col[0]) === (248 & bg[0]) && (248 & col[1]) === (248 & bg[1]) && (240 & col[2]) === (240 & bg[2])) { b = this._touchingBounds(id); if (b === null) return false; }
      else { if (C.length === 0) return false; b = this._candidatesBounds(C); }
      var l = b.left, r = b.right, lo = b.bottom, hi = b.top, w = b.width * b.height; for (i = 0; i < C.length; i++) w += C[i].intersection.width * C[i].intersection.height;
      if (w > 2e5 || !(r - l < 4096) || l !== fl(l) || lo !== fl(lo) || mask && me.enabledEffects !== 0) return oldC.apply(this, arguments);
      me.updateCPURenderAttributes(); var P = me.pixelTester(), T = []; if (!P) return oldC.apply(this, arguments);
      for (i = 0; i < C.length; i++) { var d = C[i].drawable, t = d.enabledEffects === 0 ? d.pixelTester() : null; if (!t) return oldC.apply(this, arguments); T.push(lim(t, d)); }
      var c0 = 248 & col[0], c1 = 248 & col[1], c2 = 240 & col[2], m0 = 0, m1 = 0, m2 = 0, self = this; if (mask) { m0 = 252 & mask[0]; m1 = 252 & mask[1]; m2 = 252 & mask[2]; }
      var B4 = this._backgroundColor4f, bgHit = (248 & bg[0]) === c0 && (248 & bg[1]) === c1 && (240 & bg[2]) === c2, solid = B4[3] === 1, U = [], x;
      var hit = function (y) {
        if (!mask) { if (!rowSet(P, y, l, r)) return false; }
        else { left = 0; for (x = l; x <= r; x++) { if (P.color(x, y, px) && px[3] > 0 && (252 & px[0]) === m0 && (252 & px[1]) === m1 && (252 & px[2]) === m2) { row[x - l] = 1; if (left++ === 0) x0 = x; x1 = x; } else row[x - l] = 0; } if (left === 0) return false; }
        var j, w = 0;
        for (j = 0; j < T.length && solid && left > 0; j++) { var t = T[j]; if (y <= t.t && y >= t.o && rowColor(t, y, Math.max(x0, Math.ceil(t.l)), Math.min(x1, fl(t.r)), l, c0, c1, c2)) return true; }
        for (x = x0; x <= x1; x++) {
          j = row[x - l]; if (j === 0) continue; if (j === 1 && solid) { if (bgHit) return true; continue; }
          if (!w) { w = 1; U.length = 0; for (j = 0; j < T.length; j++) if (y <= T[j].t && y >= T[j].o) U.push(T[j]); }
          self._sampleFast(x, y, U, out); if ((248 & out[0]) === c0 && (248 & out[1]) === c1 && (240 & out[2]) === c2) return true;
        }
        return false;
      };
      var h = hi - lo; if (h > 6 && (hit(lo + (h >> 1)) || hit(lo + (h >> 2)) || hit(lo + (h * 3 >> 2)))) return true;
      for (var y = lo; y <= hi; y++) if (hit(y)) return true;
      return false;
    };
  }

  /* ---- 重なりの順番 ---- */
  function order(proto) {
    proto.setDrawableOrder = function (id, ord, group, rel, min) {
      if (!group || !Object.prototype.hasOwnProperty.call(this._layerGroups, group)) return;
      this.dirty = true;
      var g = this._layerGroups[group], o = g.drawListOffset, s = this._endIndexForKnownLayerGroup(g), L = this._drawList, a = o; while (a < s && L[a] !== id) a++;
      if (a >= s) return null; if (ord === 0) return a;
      var e = ord; if (rel) e += a; var n = (min || 0) + o; e = Math.min(Math.max(e, n >= o && n < s ? n : o), s);
      var p = Math.min(e, L.length - 1); if (p !== p) p = 0; else p = Math.trunc(p); if (p > a) { for (; a < p; a++) L[a] = L[a + 1]; L[p] = id; } else if (p < a) { for (; a > p; a--) L[a] = L[a - 1]; L[p] = id; }
      return e;
    };
  }
})();
