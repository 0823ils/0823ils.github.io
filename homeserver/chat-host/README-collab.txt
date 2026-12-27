共同編集 サーバー更新メモ
- 部屋と作品は、サーバーのフォルダ（server.mjs と同じ場所）の data-collab/ に、ずっと保存されます。
  編集の20秒後に自動保存。全員が退出しても、次に入った人は、保存された作品から始まります。
  部屋を消したいときは、サーバーを止めて data-collab/<部屋ID> のフォルダを消してください。
- 保存先を変えるときは、環境変数 COLLAB_DIR を指定します。
- AIとの共同開発: 部屋の設定で「AIがこの部屋を読んだり編集したりできるようにする」をONにすると、合言葉が出ます。
  AIの側（claude.aiならカスタムコネクタ）に <サーバーのURL>/api/collab/mcp を登録して、合言葉を伝えます。
  AIの機能は collab-ai.mjs に入っています（collab.mjs と同じフォルダに置く。なくても、共同編集は動きます）。
- 新しい版にするとき（Mac）は、ターミナルで次の1行を実行します。部屋・作品・設定は変わりません。
  curl -fsSL https://raw.githubusercontent.com/0823ils/0823ils.github.io/main/homeserver/chat-host/mac/update.sh | bash
