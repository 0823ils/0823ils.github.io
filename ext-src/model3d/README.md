# 拡張機能「3D」（twc3d）

`docs/boostfrog/ext/model3d.js` のソース。GLB の3Dモデルを、リストに入れずに、そのままステージに描く。

- モデルは、見本の絵の PNG の中（`glTf` という付け足しの区画）に入れて、コスチュームとして作品に持たせる。保存・共同編集・複製は、ふつうの絵と同じ。
- 描く順番は、背景のすぐ前、ペンとスプライトの後ろ。
- 動きのないモデルは、同じ材質どうしをまとめて描く。部品のブロックを使ったスプライトだけ、ばらした形に入れかえる。
- 遠いモデルは、三角形の少ない形で描く（meshoptimizer）。
- `look.js` は、`ext-src/model` の画面と同じ塗り方（アニメ塗りなど）。

作り直し方: `npm i three@0.180.0 three-mesh-bvh@0.9.2 meshoptimizer@1.3.0 esbuild` をしたフォルダを渡して `bash build.sh フォルダ`

ライセンス: three.js、three-mesh-bvh、meshoptimizer は MIT。
