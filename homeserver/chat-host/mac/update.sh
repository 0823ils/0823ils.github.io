#!/bin/bash
# 共同編集とAIのサーバー(collab.mjs / collab-ai.mjs)を、GitHubの最新版にして、再起動する。部屋や作品、設定(.env)には触らない。
# 使い方: curl -fsSL https://raw.githubusercontent.com/0823ils/0823ils.github.io/main/homeserver/chat-host/mac/update.sh | bash
set -euo pipefail
SRC="${TWC_SRC:-https://raw.githubusercontent.com/0823ils/0823ils.github.io/main/homeserver/chat-host}"
LABEL=com.twc.chathost; PL="$HOME/Library/LaunchAgents/$LABEL.plist"; DIR="${1:-}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ -z "$DIR" ] && [ -f "$PL" ]; then DIR="$(/usr/libexec/PlistBuddy -c 'Print :WorkingDirectory' "$PL" 2>/dev/null || true)"; fi
if [ -z "$DIR" ]; then for d in "$HOME/twc-chat-host" "$HOME/Downloads/twc-chat-host"; do [ -f "$d/server.mjs" ] && DIR="$d" && break; done; fi
if [ -z "$DIR" ] || [ ! -f "$DIR/collab.mjs" ]; then echo "サーバーのフォルダが見つかりません。最後に「 -s -- フォルダの場所」を付けて、もう一度実行してください"; exit 1; fi
echo "フォルダ: $DIR"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
for f in collab.mjs collab-ai.mjs progress-nudge.mjs duel.mjs; do
  curl -fsSL "$SRC/$f?$(date +%s)" -o "$TMP/$f"
  node --check "$TMP/$f" || { echo "$f が正しく取れませんでした。何も変えていません"; exit 1; }
done
BK="$DIR/backup-collab/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$BK"
cp "$DIR/collab.mjs" "$DIR/collab-ai.mjs" "$BK/"
cp "$TMP/collab.mjs" "$TMP/collab-ai.mjs" "$TMP/progress-nudge.mjs" "$TMP/duel.mjs" "$DIR/"
echo "入れ替えました: $(sed -n "s/^const VERSION = '\(.*\)';.*/\1/p" "$DIR/collab-ai.mjs")（前の版の控え: $BK）"
if command -v launchctl >/dev/null && launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; then
  launchctl kickstart -k "gui/$(id -u)/$LABEL"; sleep 4
  if launchctl print "gui/$(id -u)/$LABEL" | grep -q 'state = running'; then echo "再起動しました。これで終わりです"
  else
    cp "$BK/collab.mjs" "$BK/collab-ai.mjs" "$DIR/"; launchctl kickstart -k "gui/$(id -u)/$LABEL" || true
    echo "新しい版で起動できなかったので、前の版に戻しました。このログを見せてください:"; tail -20 "$DIR/data/server.log" || true; exit 1
  fi
else echo "あとは、サーバーを止めて(Control+C)、起動し直してください"; fi
