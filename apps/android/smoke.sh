mkdir -p smoke; adb install -r apps/android/app/build/outputs/apk/debug/app-debug.apk
P=io.github.twc0823ils.boostfrog; adb logcat -c
adb shell am start -W -n $P/.MainActivity; sleep 45; adb exec-out screencap -p > smoke/1.png
adb shell input keyevent 4; sleep 2; adb shell am force-stop $P
adb shell run-as $P ls files/web.next files/web > smoke/files.txt 2>&1
adb shell am start -W -n $P/.MainActivity; sleep 25; adb exec-out screencap -p > smoke/2.png
adb shell run-as $P ls files/web.next files/web >> smoke/files.txt 2>&1
adb logcat -d | grep -E "chromium|AndroidRuntime|boostfrog" | tail -80 > smoke/log.txt; cat smoke/files.txt
