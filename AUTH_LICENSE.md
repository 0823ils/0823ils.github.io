# 認証部分のライセンス（MIT）

scratch-TWC の **Scratch アカウントのコメントによるログイン（本人確認）の仕組み** は、次の条件で、自由に使い・改変できます。

対象: `worker/src/index.js` の「認証」の部分（`/api/auth/start`・`/api/auth/verify`、`authStart`・`authVerify`・`signToken`・`verifyToken` と、それらが使う関数）。

```
MIT License

Copyright (c) 2026 0823ils (scratch-TWC)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## お願い（法的な条件ではありません）
- 使うときは、GitHub のリポジトリ（https://github.com/0823ils/0823ils.github.io）へのクレジットを書いてください。
- 認証に使う Scratch の作品は、ご自分のサイト用に新しく作ってください（scratch-TWC の作品は共用しないでください）。

## 対象外
チャット、記事、動画、収集など、認証以外のコードと、サーバーの秘密の情報（`.env`・鍵）は、この許可に含まれません。
