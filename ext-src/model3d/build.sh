#!/bin/bash
# three@0.180.0 three-mesh-bvh@0.9.2 meshoptimizer@1.3.0 esbuild を npm i してあるフォルダを、1つ目に渡す
set -e; R="$(cd "$(dirname "$0")/../.." && pwd)"; O="$R/docs/boostfrog/ext/model3d.js"; mkdir -p "$1/_m3"; cp "$R"/ext-src/model3d/*.js "$1/_m3/"; cd "$1"
npx esbuild _m3/main.js --bundle --minify --format=iife --charset=utf8 --legal-comments=none --outfile=_m3/o.out
{ echo "// Name: 3D"; echo "// ID: twc3d"; echo "// Description: GLBの3Dモデルを、そのままステージに出して動かす。"; echo "// もとのコード: https://github.com/0823ils/0823ils.github.io/tree/main/ext-src/model3d"; echo "/* three.js"; cat node_modules/three/LICENSE; echo "three-mesh-bvh"; cat node_modules/three-mesh-bvh/LICENSE; echo "meshoptimizer"; cat node_modules/meshoptimizer/LICENSE.md; echo "*/"; cat _m3/o.out; } > "$O"; rm -r _m3; ls -l "$O"; gzip -c "$O" | wc -c
