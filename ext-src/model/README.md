# AIモデリング

`docs/boostfrog/model.html` のソース。Blender の WebAssembly 版（[@knervous/blender-web](https://github.com/knervous/blender-wasm) 0.0.5）を、画面なしで動かす。
Blender の本体は jsDelivr の npm 配布から読み込み、このリポジトリには入れていない。

作り直し方: このフォルダで `npm i three@0.180.0 three-gpu-pathtracer@0.0.24 three-mesh-bvh@0.9.2 esbuild @knervous/blender-web@0.0.5 --legacy-peer-deps` のあと `node build.mjs`

ライセンス: このフォルダと `model.html` は GPL-3.0-or-later（Blender と blender-web に合わせる）。three.js は MIT。作ったモデルは対象外。

人の体（`docs/boostfrog/human.bin`）: [MakeHuman](https://github.com/makehumancommunity/makehuman) の素体・変形・骨（CC0 1.0）を `pack-human.py` で詰め直したもの。MakeHuman のプログラムは使っていない。
髪・肌・服は `src/human.py`、アニメ調の人と動物は `src/anime.py` で計算して作る。
高画質の画像: three-gpu-pathtracer、three-mesh-bvh（MIT）。日本語の文字: Noto Sans JP、Dela Gothic One、Yusei Magic、Shippori Mincho（SIL OFL 1.1）を jsDelivr から読み込む。

## キャラ
体と顔の形は、毎回 AI が書く線(`src/lines.py` の `body_lines` `face_lines`)だけで決まり、書かれていないと作れない。土台のデータから使うのは、骨と、どの点がどの骨で動くかと、表情の動き方だけ。
`src/sculpt.py`。体と顔の土台(`docs/boostfrog/body_f.npz` `body_m.npz`、CC0、`pack-base.py` で作る)から、顔の形・毛束・服・絵・ポーズを命令で作る。三角形を減らすのは meshoptimizer(MIT)。
現実風の体は `src/real.py`（MakeHuman の CC0 データを、同じ命令で使える土台にする）。
髪型 `hairdo` と服の型紙 `garment` も `src/real.py`。4本足の生き物 `creature` は `src/pet.py`、建物 `build` と窓・戸・屋根は `src/build.py`。どれも寸法や形の数字から作る。
乗り物・機械・家具（`hull` `wheel` `gear` `seat` `cabinet` など）は `src/craftwork.py`。動き（`gait` `motion` `spin`）は `src/move.py` で骨と重みを作り、書き出した GLB に足す。
