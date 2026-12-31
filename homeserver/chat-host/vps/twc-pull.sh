#!/bin/bash
# さくらのサーバーで、2分おきに動く。GitHubの deploy.txt の番号が上がっていたら、書いてあるプログラムだけを入れ替えて、起動し直す。
# 返事がなければ前の版に戻す。部屋・チャット・設定(.env)には触らない。止める時: sudo systemctl disable --now twc-pull.timer
set -uo pipefail
SRC="${TWC_SRC:-https://raw.githubusercontent.com/0823ils/0823ils.github.io/main/homeserver/chat-host}"
D="${TWC_DIR:-/home/ubuntu/twc-chat-host}"; S="${TWC_STATE:-/var/lib/twc-pull}"; U="${TWC_USER:-ubuntu}"; API="${TWC_API:-http://127.0.0.1:8787}"
mkdir -p "$S"; exec 9>"$S/lock"; flock -n 9 || exit 0
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
get() { curl -fsSL -m 60 --max-filesize 5000000 "$SRC/$1?$(date +%s)" -o "$W/$1"; }
say() { echo "$2"; printf '{"v":%s,"ok":%s,"msg":"%s","at":"%s"}\n' "$V" "$1" "$2" "$(date -u +%FT%TZ)" > "$W/st"; install -o "$U" -g "$U" -m 644 "$W/st" "$D/deploy-status.json"; }
alive() { for i in 1 2 3 4 5 6 7 8 9 10; do sleep 2; curl -fsS -m 5 -o /dev/null "$API/health" && curl -fsS -m 5 -o /dev/null "$API/api/collab/rooms" && return 0; done; return 1; }
get deploy.txt || exit 0
V=$(sed -n '1s/^v \([0-9]\{1,6\}\)$/\1/p' "$W/deploy.txt"); [ -n "$V" ] || exit 0
[ "$V" = "$(cat "$S/v" 2>/dev/null)" ] && exit 0
L=()
while read -r h f; do
  [[ "$h" =~ ^[0-9a-f]{64}$ && "$f" =~ ^[a-z][a-z0-9-]{0,40}\.mjs$ ]] || { echo "deploy.txt の書き方が違います"; exit 0; }
  get "$f" && echo "$h  $W/$f" | sha256sum -c --quiet - || { echo "$f がまだそろっていません。次にもう一度"; exit 0; }
  node --check "$W/$f" || { echo "$V" > "$S/v"; say false "$f は動かないので入れませんでした"; exit 1; }
  L+=("$f")
done < <(tail -n +2 "$W/deploy.txt" | grep -v '^$')
B="$S/backup/$(date +%Y%m%d-%H%M%S)-v$V"; mkdir -p "$B"
for f in "${L[@]}"; do [ -f "$D/$f" ] && cp -p "$D/$f" "$B/"; done
for f in "${L[@]}"; do install -o "$U" -g "$U" -m 600 "$W/$f" "$D/$f"; done
echo "$V" > "$S/v"; systemctl restart twc
if alive; then say true "入れ替えました"; else
  for f in "${L[@]}"; do if [ -f "$B/$f" ]; then cp -p "$B/$f" "$D/$f"; else rm -f "$D/$f"; fi; done
  systemctl restart twc; if alive; then say false "動かなかったので、前の版に戻しました"; else say false "前の版に戻しましたが、返事がありません"; fi; exit 1
fi
ls -1dt "$S"/backup/* | tail -n +11 | xargs -r rm -rf
