# AIモデリング

`docs/boostfrog/model.html` のソース。Blender の WebAssembly 版（[@knervous/blender-web](https://github.com/knervous/blender-wasm) 0.0.5）を、画面なしで動かす。
Blender の本体は jsDelivr の npm 配布から読み込み、このリポジトリには入れていない。

作り直し方: このフォルダで `npm i three@0.188.0 esbuild @knervous/blender-web@0.0.5` のあと `node build.mjs`

ライセンス: このフォルダと `model.html` は GPL-3.0-or-later（Blender と blender-web に合わせる）。three.js は MIT。作ったモデルは対象外。
