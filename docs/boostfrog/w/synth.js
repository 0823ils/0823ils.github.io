/* AIが「高さ・長さ・音量の変化・ノイズ」を書いた指示から、音(WAV)を作る。
   できた音は普通の音として入るので、Scratchでもそのまま鳴る */
(function (root) {
  'use strict';
  var bad = function (m) { throw new Error('音の指示: ' + m); };
  var KEYS = { top: ['seconds', 'rate', 'loop', 'gain', 'layers', 'echo'],
    layer: ['wave', 'freq', 'notes', 'start', 'seconds', 'volume', 'attack', 'decay', 'release', 'lowpass', 'highpass', 'q', 'vibrato', 'tremolo', 'fm', 'duty', 'seed'],
    note: ['at', 'seconds', 'freq', 'volume'], echo: ['time', 'feedback', 'mix'], vibrato: ['rate', 'depth'], tremolo: ['rate', 'depth'], fm: ['ratio', 'index', 'decay'] };
  var WAVES = ['sine', 'triangle', 'square', 'saw', 'noise', 'pink', 'brown'];
  function chk(o, k, w) { if (!o || typeof o !== 'object' || Array.isArray(o)) bad(w + ' は { } で書いてください'); Object.keys(o).forEach(function (x) { if (KEYS[k].indexOf(x) < 0) bad(w + ' に ' + x + ' はありません（' + KEYS[k].join(', ') + '）'); }); }
  function num(v, d, a, b, w) { if (v === undefined || v === null) return d; v = Number(v); if (!isFinite(v) || v < a || v > b) bad(w + ' は ' + a + '〜' + b + ' の数にしてください'); return v; }
  function hz(v, w) {   // 440 か "A4" "C#5" "Bb3"
    var m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(String(v)); if (m) return 440 * Math.pow(2, ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + (Number(m[3]) + 1) * 12 - 69) / 12);
    return num(v, 440, 1, 20000, w);
  }
  /* 数、または [[秒, 値], ...]。間はなめらかにつなぐ(exp なら比で) */
  function curve(v, d, conv, exp, w) {
    if (v === undefined || v === null) return d === null ? null : function () { return d; };
    if (!Array.isArray(v)) { var c = conv(v, w); return function () { return c; }; }
    if (!v.length || v.length > 200) bad(w + ' の点は 1〜200個にしてください');
    var p = v.map(function (q) { if (!Array.isArray(q) || q.length !== 2) bad(w + ' は [[秒, 値], ...] で書いてください'); return [num(q[0], 0, 0, 60, w + ' の秒'), conv(q[1], w)]; }), i = 0;
    for (var k = 1; k < p.length; k++) if (p[k][0] < p[k - 1][0]) bad(w + ' は、早い順に並べてください');
    return function (t) {
      if (i && t < p[i][0]) i = 0; while (i < p.length - 1 && t >= p[i + 1][0]) i++;
      if (t <= p[0][0] || i === p.length - 1) return p[i][1];
      var a = p[i], b = p[i + 1], f = (t - a[0]) / (b[0] - a[0]); return exp ? a[1] * Math.pow(b[1] / a[1], f) : a[1] + (b[1] - a[1]) * f;
    };
  }
  function filter(type, cut, q, sr) {
    var x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2, n = 0;
    return function (x, t) {
      if (n++ % 32 === 0) { var w = 2 * Math.PI * Math.min(cut(t), sr * .45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al; b1 = (type ? -(1 + c) : 1 - c) / a0; b0 = b2 = (type ? (1 + c) / 2 : (1 - c) / 2) / a0; a1 = -2 * c / a0; a2 = (1 - al) / a0; }
      var y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y;
    };
  }
  function blep(p, d) { if (p < d) { p /= d; return p + p - p * p - 1; } if (p > 1 - d) { p = (p - 1) / d; return p * p + p + p + 1; } return 0; }
  function voice(out, sr, L, at, sec, f, vol, W, total) {
    var wave = L.wave, noise = /^(noise|pink|brown)$/.test(wave), at0 = Math.round(at * sr), rel = num(L.release, .02, 0, 10, W + '.release'), att = num(L.attack, .005, 0, 10, W + '.attack'), dec = num(L.decay, 0, 0, 60, W + '.decay'),
      vb = L.vibrato || {}, tr = L.tremolo || {}, fm = L.fm, q = num(L.q, .707, .1, 20, W + '.q'), duty = num(L.duty, .5, .05, .95, W + '.duty'),
      vr = num(vb.rate, 5, 0, 50, W + '.vibrato.rate'), vd = num(vb.depth, .3, 0, 24, W + '.vibrato.depth'), tR = num(tr.rate, 5, 0, 50, W + '.tremolo.rate'), tD = num(tr.depth, .5, 0, 1, W + '.tremolo.depth'),
      fr = fm && num(fm.ratio, 1, 0, 20, W + '.fm.ratio'), fi = fm && num(fm.index, 2, 0, 50, W + '.fm.index'), fd = fm && num(fm.decay, 0, 0, 60, W + '.fm.decay'),
      lp = curve(L.lowpass, null, function (v, w) { return num(v, 0, 10, 20000, w); }, true, W + '.lowpass'), hp = curve(L.highpass, null, function (v, w) { return num(v, 0, 10, 20000, w); }, true, W + '.highpass');
    lp = lp && filter(0, lp, q, sr); hp = hp && filter(1, hp, q, sr);
    var rs = (num(L.seed, 1, 0, 1e9, W + '.seed') * 2654435761 + at0 + 1) >>> 0, p = 0, mp = 0, b = [0, 0, 0], br = 0, n = Math.min(Math.round((sec + rel) * sr), out.length - at0);
    for (var i = 0; i < n; i++) {
      var t = i / sr, x;
      if (noise) {
        rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; rs >>>= 0; x = rs / 2147483648 - 1;
        if (wave === 'pink') { b[0] = .99765 * b[0] + x * .099046; b[1] = .963 * b[1] + x * .2965164; b[2] = .57 * b[2] + x * 1.0526913; x = (b[0] + b[1] + b[2] + x * .1848) * .25; }
        else if (wave === 'brown') { br = (br + .02 * x) / 1.02; x = br * 3.5; }
      } else {
        var h = f(t); if (L.vibrato) h *= Math.pow(2, vd * Math.sin(2 * Math.PI * vr * t) / 12);
        var d = Math.min(h / sr, .45), ph = p;
        if (fm) { mp += h * fr / sr; mp -= Math.floor(mp); ph += fi * (fd ? Math.exp(-t / fd) : 1) * Math.sin(2 * Math.PI * mp) / (2 * Math.PI); ph -= Math.floor(ph); }
        if (wave === 'sine') x = Math.sin(2 * Math.PI * ph); else if (wave === 'triangle') x = 1 - 4 * Math.abs(ph - .5);
        else if (wave === 'saw') x = 2 * ph - 1 - blep(ph, d); else { var u = ph + 1 - duty; u -= Math.floor(u); x = (ph < duty ? 1 : -1) + blep(ph, d) - blep(u, d); }
        p += d; p -= Math.floor(p);
      }
      if (lp) x = lp(x, t); if (hp) x = hp(x, t);
      var g = vol(t); if (t < att) g *= t / att; if (dec) g *= Math.exp(-t / dec); if (t > sec) g *= rel ? Math.max(0, 1 - (t - sec) / rel) : 0; if (L.tremolo) g *= 1 - tD * (.5 - .5 * Math.cos(2 * Math.PI * tR * t));
      out[at0 + i] += x * g;
    }
  }
  function make(S) {
    if (typeof S === 'string') try { S = JSON.parse(S); } catch (_) { bad('JSONとして読めません'); }
    chk(S, 'top', 'sound'); var sec = num(S.seconds, NaN, .02, 30, 'seconds'); if (!(sec > 0)) bad('seconds（長さ・秒）が必要です');
    var sr = num(S.rate, 22050, 8000, 48000, 'rate') | 0, gain = num(S.gain, .8, .01, 1, 'gain'), N = Math.round(sec * sr), Ls = S.layers, xf = S.loop ? Math.min(Math.round(sr * Math.min(1, sec / 4)), N >> 1) : 0, out = new Float32Array(N + xf), work = 0;
    if (!Array.isArray(Ls) || !Ls.length || Ls.length > 16) bad('layers は 1〜16個にしてください');
    Ls.forEach(function (L, i) {
      var W = 'layers[' + i + ']'; chk(L, 'layer', W); ['vibrato', 'tremolo', 'fm'].forEach(function (k) { if (L[k]) chk(L[k], k, W + '.' + k); });
      if (WAVES.indexOf(L.wave) < 0) bad(W + '.wave は ' + WAVES.join(' / ') + ' のどれかにしてください');
      var st = num(L.start, 0, 0, sec, W + '.start'), cv = function (v, w) { return num(v, 1, 0, 4, w); };
      if (L.notes) {
        if (!Array.isArray(L.notes) || !L.notes.length || L.notes.length > 1000) bad(W + '.notes は 1〜1000個にしてください');
        L.notes.forEach(function (n, j) { var w = W + '.notes[' + j + ']'; chk(n, 'note', w); var a = st + num(n.at, 0, 0, sec, w + '.at'), s = num(n.seconds, .25, .005, 30, w + '.seconds'), v = num(n.volume, 1, 0, 4, w + '.volume'), all = curve(L.volume, 1, cv, false, W + '.volume');
          if (a >= sec) return; if ((work += Math.min(s, sec - a) + 1) > 1200) bad('音符が多すぎるか、長すぎます'); voice(out, sr, L, a, s, curve(n.freq === undefined ? L.freq : n.freq, 440, hz, true, w + '.freq'), function (t) { return v * all(a - st + t); }, W, sec); });
      } else voice(out, sr, L, st, L.seconds === undefined ? out.length / sr - st : num(L.seconds, 1, .005, 30, W + '.seconds'), curve(L.freq, 440, hz, true, W + '.freq'), curve(L.volume, 1, cv, false, W + '.volume'), W, sec);
    });
    if (S.echo) { chk(S.echo, 'echo', 'echo'); var dl = Math.max(1, Math.round(num(S.echo.time, .25, .01, 2, 'echo.time') * sr)), fb = num(S.echo.feedback, .4, 0, .9, 'echo.feedback'), mx = num(S.echo.mix, .35, 0, 1, 'echo.mix'), eb = new Float32Array(out.length); for (var e = dl; e < out.length; e++) { eb[e] = out[e - dl] + eb[e - dl] * fb; } for (e = 0; e < out.length; e++) out[e] += eb[e] * mx; }
    for (var i = 0; i < xf; i++) { var k = i / xf; out[i] = out[i] * Math.sqrt(k) + out[N + i] * Math.sqrt(1 - k); }   // 終わりと始めを重ねて、くり返しの継ぎ目を消す
    out = out.subarray(0, N); var pk = 0; for (i = 0; i < N; i++) { if (!isFinite(out[i])) bad('音が計算できませんでした'); pk = Math.max(pk, Math.abs(out[i])); }
    if (pk < 1e-5) bad('何も鳴らない音になりました');
    if (!S.loop) { var fo = Math.min(Math.round(sr * .005), N); for (i = 0; i < fo; i++) out[N - 1 - i] *= i / fo; }   // 終わりで「プツッ」と鳴らないように
    var b = new ArrayBuffer(44 + N * 2), v = new DataView(b), str = function (o, s) { for (var q = 0; q < s.length; q++) v.setUint8(o + q, s.charCodeAt(q)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + N * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, N * 2, true);
    for (i = 0; i < N; i++) { out[i] *= gain / pk; v.setInt16(44 + i * 2, Math.round(out[i] * 32767), true); }
    return { wav: new Uint8Array(b), rate: sr, sampleCount: N, about: about(out, sr) };
  }
  /* AIは聞けないので、できた音のようすを数字で返す */
  function about(d, sr) {
    var K = Math.min(8, Math.max(1, Math.floor(d.length / 512))), o = [], F = 1024, bands = [[0, 200, '低い'], [200, 1000, '中くらい'], [1000, 4000, '高い'], [4000, 24000, 'とても高い']];
    for (var k = 0; k < K; k++) {
      var a = Math.floor(d.length * k / K), z = Math.floor(d.length * (k + 1) / K), s = 0, i; for (i = a; i < z; i++) s += d[i] * d[i]; s = Math.sqrt(s / (z - a));
      var m = Math.max(0, Math.min(d.length - F, ((a + z) >> 1) - F / 2)), re = new Float64Array(F), im = new Float64Array(F); for (i = 0; i < F; i++) re[i] = (d[m + i] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / F)); fft(re, im);
      var sum = 0, bs = [0, 0, 0, 0], top = 0, ti = 0; for (i = 1; i < F / 2; i++) { var p = re[i] * re[i] + im[i] * im[i], h = i * sr / F; sum += p; if (p > top) { top = p; ti = i; } for (var g = 0; g < 4; g++) if (h >= bands[g][0] && h < bands[g][1]) bs[g] += p; }
      o.push('  ' + (a / sr).toFixed(2) + '〜' + (z / sr).toFixed(2) + '秒: 大きさ ' + Math.round(s * 100) + (s < .002 ? '（ほぼ無音）' : '、一番強い高さ 約' + Math.round(ti * sr / F) + 'Hz、' + bands.map(function (x, q) { return x[2] + Math.round(bs[q] / (sum || 1) * 100) + '%'; }).join(' ')));
    }
    return '長さ ' + (d.length / sr).toFixed(2) + '秒、' + sr + 'Hz、' + Math.round((44 + d.length * 2) / 1024) + 'KB\n' + o.join('\n');
  }
  function fft(re, im) {
    var n = re.length, i, j, k, t; for (i = 1, j = 0; i < n; i++) { for (k = n >> 1; j & k; k >>= 1) j ^= k; j ^= k; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; } }
    for (var L = 2; L <= n; L <<= 1) { var w = -2 * Math.PI / L; for (i = 0; i < n; i += L) for (k = 0; k < L / 2; k++) { var c = Math.cos(w * k), s = Math.sin(w * k), a = i + k, b = a + L / 2, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
  }
  root.__twSynth = make;
})(typeof window === 'undefined' ? globalThis : window);
