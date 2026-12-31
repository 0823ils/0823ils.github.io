# AIモデリング

`docs/boostfrog/w/model.html` のソース。Blender の WebAssembly 版（[@knervous/blender-web](https://github.com/knervous/blender-wasm) 0.0.5）を、画面なしで動かす。
Blender の本体は jsDelivr の npm 配布から読み込み、このリポジトリには入れていない。

作り直し方: このフォルダで `npm i three@0.180.0 three-gpu-pathtracer@0.0.24 three-mesh-bvh@0.9.2 meshoptimizer@1.3.0 esbuild mp4-muxer@5.2.2 @knervous/blender-web@0.0.5 --legacy-peer-deps` のあと `node build.mjs`

ライセンス: このフォルダと `model.html` は GPL-3.0-or-later（Blender と blender-web に合わせる）。three.js は MIT。作ったモデルは対象外。

人の体・顔・髪・肌・服・動物は、どれも計算で作る。出来合いの人形や体のデータは入っていない。
高画質の画像: three-gpu-pathtracer、three-mesh-bvh（MIT）。日本語の文字: Noto Sans JP、Dela Gothic One、Yusei Magic、Shippori Mincho（SIL OFL 1.1）を jsDelivr から読み込む。

## キャラ
体と顔は `src/people.py` が、AI が書く線(`body_lines` `face_lines`)の数字から、点・面・骨・重み・表情・絵の座標を全部計算して作る。体は立体の式(なめらかにつないだ筒)の表面に格子を置き、頭は輪郭と横顔の線から作った面に、書かれた線の通りに目と口の穴をあけて三角を張る。
`src/sculpt.py` は毛束・服・絵・ポーズ、`src/real.py` は現実風の肌・目玉・毛、`src/base.py` は共通の小さな道具。OBJファイルに保存する時に三角形を減らすのは meshoptimizer(MIT)。作品に入れる時は減らさない。
髪型 `hairdo` と服の型紙 `garment` も `src/real.py`。4本足の生き物 `creature` は `src/pet.py`、建物 `build` と窓・戸・屋根は `src/build.py`。どれも寸法や形の数字から作る。
乗り物・機械・家具（`hull` `wheel` `gear` `seat` `cabinet` など）は `src/craftwork.py`。動き（`gait` `motion` `spin`）は `src/move.py` で骨と重みを作り、書き出した GLB に足す。
