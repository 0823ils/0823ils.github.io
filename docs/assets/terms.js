/* 技術の言葉の小さな辞書。検索の「似た言葉でも探す」と、作品と解説をつなぐのに使う(サイト本体と BoostFrog の作品情報が読む)。
   1行が1つの技術: 先頭が表示名(日本語, 英語)。そのあとは、作品名やタグで使われる書き方。足すときは、この表に1行足すだけでよい */
(function () {
  var G = [
    ['パーリンノイズ', 'Perlin Noise'],
    ['シンプレックスノイズ', 'Simplex Noise'],
    ['地形生成', 'Terrain Generation', 'Terrain'],
    ['ボクセル', 'Voxel', 'マインクラフト', 'Minecraft'],
    ['レイトレーシング', 'Raytracing', 'Ray Tracing', 'Raytracer', 'Ray Tracer', 'レイトレ', 'パストレーシング', 'Path Tracing', 'Pathtracer'],
    ['レイマーチング', 'Raymarching', 'Ray Marching', 'Raymarcher'],
    ['レイキャスト', 'Raycasting', 'Raycaster', 'Raycast', 'レイキャスティング'],
    ['ラスタライズ', 'Rasterizer', 'Rasterization', 'ラスタライザ'],
    ['三角形塗り', 'Triangle Filler', 'Triangle Fill', 'Tri Fill'],
    ['テクスチャ', 'Texture Mapping', 'Texture', 'Textured'],
    ['シェーダー', 'Shader', 'シェーダ'],
    ['物理演算', 'Physics Engine', 'Physics', '物理エンジン'],
    ['流体', 'Fluid Simulation', 'Fluid', '流体シミュレーション'],
    ['布', 'Cloth Simulation', 'Cloth', 'ベレ', 'Verlet'],
    ['当たり判定', 'Collision Detection', 'Collision'],
    ['経路探索', 'Pathfinding', 'Path Finding', 'A*'],
    ['ニューラルネットワーク', 'Neural Network', '機械学習', 'Machine Learning'],
    ['ライフゲーム', 'Game of Life', 'セルオートマトン', 'Cellular Automata'],
    ['フラクタル', 'Fractal', 'マンデルブロ', 'Mandelbrot'],
    ['並べ替え', 'Sorting', 'ソート', 'Sort'],
    ['迷路生成', 'Maze Generator', '迷路', 'Maze'],
    ['逆運動学', 'Inverse Kinematics', 'IK'],
    ['ベジェ曲線', 'Bezier Curve', 'Bezier', 'ベジェ', 'ベジエ曲線'],
    ['エミュレーター', 'Emulator', 'エミュレータ'],
    ['マルチプレイ', 'Multiplayer', 'クラウド変数', 'Cloud Variables'],
    ['3Dエンジン', '3D Engine']
  ];
  // 同じ言葉かどうか: 全角・大文字・ひらがな・空白・ハイフンのちがいは無視する
  function norm(x) {
    return String(x || '').normalize('NFKC').toLowerCase().replace(/[\u3041-\u3096]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); }).replace(/[\s\-_・]+/g, '');
  }
  function find(w) { var n = norm(w); return n ? G.filter(function (g) { return g.some(function (x) { return norm(x) === n; }); })[0] || null : null; }
  window.TWC_TERMS = {
    norm: norm,
    // 検索語と同じ技術の、別の書き方
    // (空白だけのちがいも、検索では別の言葉になるので出す。検索語をそのまま含む言葉は、今の結果に入っているので出さない)
    alts: function (q) { var g = find(q), k = String(q).normalize('NFKC').toLowerCase().trim(); return g ? g.filter(function (x) { return x.toLowerCase().indexOf(k) < 0; }).sort(function (a, b) { return (norm(b) === norm(q)) - (norm(a) === norm(q)); }) : []; },
    group: find,
    label: function (g, en) { return en ? g[1] : g[0]; },
    // 作品名に出てくる技術。英字は、単語の途中では当てない(「ik」が「Mike」に当たらないように)
    inTitle: function (title) {
      var t = String(title || '').normalize('NFKC'), k = norm(t), out = G.filter(function (g) {
        return g.some(function (x) {
          if (/^[\x00-\x7f]+$/.test(x)) return new RegExp('(^|[^a-z0-9])' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s_-]*') + 's?($|[^a-z0-9])', 'i').test(t);
          return norm(x).length > 1 && k.indexOf(norm(x)) >= 0;
        });
      });
      return out.slice(0, 4);
    }
  };
})();
