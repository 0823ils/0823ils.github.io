mkdir -p smoke; adb install -r apps/android/app/build/outputs/apk/debug/app-debug.apk
P=io.github.twc0823ils.boostfrog; adb logcat -c
adb shell am start -W -n $P/.MainActivity; sleep 45; adb exec-out screencap -p > smoke/1.png
adb shell am force-stop $P
adb shell run-as $P ls files/web.next files/web > smoke/files.txt 2>&1
adb shell am start -W -n $P/.MainActivity; sleep 25; adb exec-out screencap -p > smoke/2.png
adb shell run-as $P ls files/web.next files/web >> smoke/files.txt 2>&1
adb shell pidof $P || { adb shell am start -W -n $P/.MainActivity; sleep 30; }   # エミュレーター側の都合で終了していたら、開き直す
timeout 300 node apps/android/smoke.mjs > smoke/smoke.txt 2>&1; adb exec-out screencap -p > smoke/3.png
adb logcat -d | grep -E "chromium|AndroidRuntime|boostfrog" | tail -80 > smoke/log.txt; cat smoke/files.txt
