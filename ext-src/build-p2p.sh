#!/bin/bash
# npm i trystero@0.27.0 esbuild をしてあるフォルダを、1つ目に渡す
set -e; R="$(cd "$(dirname "$0")/.." && pwd)"; O="${2:-$R/docs/boostfrog/ext/p2p.js}"; cp "$R/ext-src/p2p.mjs" "$1/_p2p.mjs"; cd "$1"
npx esbuild _p2p.mjs --bundle --minify --format=iife --charset=utf8 --legal-comments=none --outfile=_p2p.js ${3:+"$3"}
{ echo "// Name: 通信（P2P）"; echo "// ID: twcp2p"; echo "// もとのコード: https://github.com/0823ils/0823ils.github.io/blob/main/ext-src/p2p.mjs"; echo "/* Trystero"; cat node_modules/trystero/LICENSE; echo "*/"; cat _p2p.js; } > "$O"; rm _p2p.mjs _p2p.js; ls -l "$O"
