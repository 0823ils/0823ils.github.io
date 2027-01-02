/* ジャンルを自動でつけるための言葉の表。サイト本体（作品名だけで判定）と enrich_db.py（説明文も使って判定）の両方が読む。
   = の右は JSON として読むので、コメントや末尾のカンマは入れない。
     title … 作品名に出てきたら、そのジャンル
     text  … 使い方・メモに出てきても、そのジャンル（「music by ○○」のように、どの作品にも出る言葉は入れない）
   英数字の言葉は、単語の途中では当てない（「ai」が「rain」に当たらないように） */
window.TWC_GENRE_RULES = {
  "3d": {
    "title": ["3d", "3dエンジン", "3次元", "三次元", "ボクセル", "voxel", "raycaster", "raycasting", "レイキャスト", "raytracer", "raytracing", "ray tracing", "ray tracer", "レイトレ", "raymarching", "raymarcher", "レイマーチング", "bsp", "ポリゴン", "polygon", "obj loader"],
    "text": ["3d engine", "3dエンジン", "raycaster", "raycasting", "レイキャスト", "raytracing", "ray tracing", "レイトレーシング", "raymarching", "レイマーチング", "bsp tree", "z-buffer", "zバッファ"]
  },
  "physics": {
    "title": ["physics", "物理", "物理演算", "verlet", "ベレ", "fluid", "流体", "cloth", "布シミュレーション", "softbody", "soft body", "ragdoll", "gravity", "重力", "collision", "当たり判定", "粒子", "particle simulation", "pendulum", "振り子"],
    "text": ["physics engine", "物理エンジン", "物理演算", "verlet", "fluid simulation", "流体シミュレーション", "softbody", "soft body", "rigid body", "剛体"]
  },
  "engine": {
    "title": ["engine", "エンジン", "framework", "フレームワーク"],
    "text": ["game engine", "ゲームエンジン", "3d engine", "3dエンジン", "physics engine", "物理エンジン"]
  },
  "render": {
    "title": ["render", "renderer", "rendering", "レンダラー", "レンダリング", "描画", "rasterizer", "ラスタライザ", "ラスタライズ", "scanline", "スキャンライン", "shader", "シェーダー", "triangle fill", "triangle filler", "tri fill", "三角形塗り", "texture", "テクスチャ", "グリレン", "grid render", "gridrender", "anti aliasing", "アンチエイリアス", "svg renderer", "dithering", "ディザリング", "raytracer", "raytracing", "ray tracing", "raymarching", "レイトレ", "レイマーチング"],
    "text": ["rasterizer", "ラスタライザ", "ラスタライズ", "scanline", "shader", "シェーダー", "triangle filler", "texture mapping", "テクスチャマッピング", "raytracing", "ray tracing", "レイトレーシング", "raymarching"]
  },
  "algorithm": {
    "title": ["algorithm", "アルゴリズム", "pathfinding", "path finding", "経路探索", "sorting", "sorter", "ソート", "maze generator", "迷路生成", "perlin", "パーリン", "simplex noise", "noise generator", "ノイズ", "game of life", "ライフゲーム", "cellular automata", "セルオートマトン", "compression", "圧縮", "encoder", "decoder", "encryption", "暗号", "hash", "sha256", "sudoku solver", "solver", "k-d tree", "kd tree", "quadtree", "octree", "二分探索", "binary tree", "地形生成", "terrain generation"],
    "text": ["pathfinding", "経路探索", "perlin noise", "パーリンノイズ", "simplex noise", "cellular automata", "セルオートマトン", "quadtree", "octree", "quicksort", "クイックソート", "merge sort", "マージソート", "huffman", "ハフマン"]
  },
  "math": {
    "title": ["math", "maths", "数学", "fractal", "フラクタル", "mandelbrot", "マンデルブロ", "julia set", "ジュリア集合", "buddhabrot", "bezier", "ベジェ", "ベジエ", "spline", "スプライン", "fourier", "フーリエ", "matrix library", "行列", "calculator", "電卓", "関数", "graphing", "グラフ描画", "幾何", "geometry", "円周率", "素数", "prime number", "prime numbers", "微分", "積分", "三角関数"],
    "text": ["mandelbrot", "マンデルブロ", "fourier", "フーリエ", "bezier curve", "ベジェ曲線", "quaternion", "クォータニオン"]
  },
  "tool": {
    "title": ["tool", "tools", "ツール", "editor", "エディタ", "エディター", "converter", "変換", "generator", "ジェネレーター", "library", "ライブラリ", "compiler", "コンパイラ", "interpreter", "インタプリタ", "emulator", "エミュレータ", "エミュレーター", "operating system", "template", "テンプレ", "テンプレート", "detector", "profiler", "text engine", "テキストエンジン"],
    "text": ["compiler", "コンパイラ", "interpreter", "インタプリタ", "emulator", "エミュレータ", "エミュレーター"]
  },
  "media": {
    "title": ["bad apple", "gif", "video player", "動画再生", "image renderer", "画像", "png", "jpeg", "jpg", "photo", "image viewer", "movie player", "webcam", "カメラ"],
    "text": ["png decoder", "jpeg decoder", "gif decoder", "video player"]
  },
  "audio": {
    "title": ["synth", "synthesizer", "シンセ", "シンセサイザー", "daw", "midi", "piano", "ピアノ", "music maker", "sequencer", "シーケンサー", "visualizer", "visualiser", "ビジュアライザー", "audio", "オーディオ", "音声", "text to speech", "drum machine"],
    "text": ["synthesizer", "シンセサイザー", "midi", "audio visualizer"]
  },
  "ai": {
    "title": ["neural network", "neural networks", "ニューラルネットワーク", "ニューラル", "machine learning", "機械学習", "deep learning", "深層学習", "perceptron", "パーセプトロン", "genetic algorithm", "遺伝的アルゴリズム", "reinforcement learning", "強化学習", "llm", "chess ai", "将棋ai", "オセロai", "ai learns", "neat", "minimax", "文字認識", "digit recognition"],
    "text": ["neural network", "ニューラルネットワーク", "machine learning", "機械学習", "genetic algorithm", "遺伝的アルゴリズム", "backpropagation", "minimax", "ミニマックス"]
  }
};
