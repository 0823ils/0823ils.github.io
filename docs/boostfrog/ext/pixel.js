// Name: ピクセル
// ID: twcpixel
// Description: 画面の1点の色を読む。画面が変わったあとの最初の1回だけ、画面全体を読み込んで、次からはその控えを見る。
(function (Scratch) {
  'use strict';
  if (!Scratch.extensions.unsandboxed) throw new Error('「隔離せずに実行」で読み込んでください');
  const rt = Scratch.vm.runtime, N = d => ({ type: Scratch.ArgumentType.NUMBER, defaultValue: d }), HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
  let R = null, gl = null, fb = null, tex = null, W = 0, H = 0, px = null, fresh = false, owed = false;
  function setup(r) {
    R = r; gl = r._gl; fb = null; px = null; W = H = 0; fresh = owed = false; const draw = r.draw;
    r.draw = function () { if (owed) { this.dirty = true; owed = false; } return draw.apply(this, arguments); };   // 読むために下ろした「描き直す」の印を、本当に描くときに戻す
  }
  function read() {
    const r = rt.renderer; if (!r) return false; if (r !== R) setup(r);
    const w = Math.round(r._nativeSize[0]), h = Math.round(r._nativeSize[1]); if (fresh && !r.dirty && w === W && h === H) return true;
    r._doExitDrawRegion(); if (gl.isContextLost()) return false;
    if (!fb || w !== W || h !== H) {
      if (fb) { gl.deleteFramebuffer(fb); gl.deleteTexture(tex); } fb = gl.createFramebuffer(); tex = gl.createTexture(); W = w; H = h; hw = w / 2; hh = h / 2; px = new Uint8Array(w * h * 4); const old = gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindTexture(gl.TEXTURE_2D, old);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }
    // 描く途中で、ペンのたまった線を焼き込むと、描き先が変わることがある。先に焼き込んでおく
    for (const id of r._drawList) { const d = r._allDrawables[id]; if (d && d.skin && d.getVisible()) d.skin.getTexture(d.scale); } r._doExitDrawRegion();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); const c = r._backgroundColor4f; gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    r._drawThese(r._drawList, 'default', r._projection, { framebufferWidth: w, framebufferHeight: h }); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (r.dirty) owed = true; r.dirty = false; fresh = true; return true;
  }
  let hw = 0, hh = 0;
  function at(x, y) {   // 控えの中の位置。画面の外は -1
    if (!(fresh && R === rt.renderer && !R.dirty && R._nativeSize[0] === W && R._nativeSize[1] === H) && !read()) return -1;
    x += hw; y += hh; if (!(x >= 0 && y >= 0 && x <= W && y <= H)) return -1;
    return ((y === H ? H - 1 : y | 0) * W + (x === W ? W - 1 : x | 0)) << 2;
  }
  const color = (x, y) => { const i = at(x, y); return i < 0 ? '' : '#' + HEX[px[i]] + HEX[px[i + 1]] + HEX[px[i + 2]]; }, part = (x, y, k) => { const i = at(x, y); return i < 0 ? '' : px[i + k]; }, CH = { r: 0, g: 1, b: 2 };
  /* BoostFrogのコンパイラには、ブロックの呼び出しの手間を省いて、関数を直接呼ぶコードを渡す */
  rt.__twcpixel = { color, part };
  const comp = rt.compilerExtensions || (rt.compilerExtensions = new Map());
  comp.set('twcpixel_color', { type: 'string', pure: true, compile: u => `runtime.__twcpixel.color(${u.input.number('X')}, ${u.input.number('Y')})` });
  comp.set('twcpixel_part', { type: 'any', pure: true, compile: u => `runtime.__twcpixel.part(${u.input.number('X')}, ${u.input.number('Y')}, ${CH[JSON.parse(u.field('PART'))] || 0})` });
  class Pixel {
    getInfo() {
      const B = Scratch.BlockType, a = { X: N(0), Y: N(0) };
      return {
        id: 'twcpixel', name: 'ピクセル', color1: '#8a5a9e', color2: '#754b87', color3: '#603d70',
        blocks: [
          { opcode: 'color', blockType: B.REPORTER, text: 'ピクセル x: [X] y: [Y] の色', arguments: a },
          { opcode: 'part', blockType: B.REPORTER, text: 'ピクセル x: [X] y: [Y] の [PART]', arguments: { ...a, PART: { type: Scratch.ArgumentType.STRING, menu: 'part', defaultValue: 'r' } } }
        ],
        menus: { part: { acceptReporters: false, items: [{ text: '赤', value: 'r' }, { text: '緑', value: 'g' }, { text: '青', value: 'b' }] } }
      };
    }
    color(a) { return color(Number(a.X) || 0, Number(a.Y) || 0); }
    part(a) { return part(Number(a.X) || 0, Number(a.Y) || 0, CH[a.PART] || 0); }
  }
  Scratch.extensions.register(new Pixel());
})(Scratch);
