#!/usr/bin/env bash
set -euo pipefail
APK="${1:?APK required}"
# The test is deliberately offline: it must not contact the real shared score or ensemble server.
adb root
adb wait-for-device
adb shell 'iptables -I OUTPUT 1 ! -o lo -j REJECT'
adb shell 'ip6tables -I OUTPUT 1 ! -o lo -j REJECT'
adb shell cmd connectivity airplane-mode enable || true
adb shell svc wifi disable || true
adb shell svc data disable || true
adb install -g "$APK"
adb logcat -c
adb shell am start -W -n kr.sooho.app/.MainActivity
for n in $(seq 1 50); do
  if adb logcat -d -s SoohoLaunch:I | grep -q 'ready local=true'; then break; fi
  sleep 1
done
logs="$(adb logcat -d -s SoohoLaunch:I)"
printf '%s\n' "$logs"
grep -q 'ready local=true' <<<"$logs"
current="$(adb shell dumpsys activity activities)"
grep -E 'topResumedActivity|mResumedActivity' <<<"$current" | grep -q 'kr.sooho.app/.MainActivity'
before="$(grep -c 'created instance=' <<<"$logs")"
test "$before" -eq 1
adb shell input keyevent KEYCODE_HOME
sleep 2
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n kr.sooho.app/.MainActivity
sleep 2
after="$(adb logcat -d -s SoohoLaunch:I)"
test "$(grep -c 'created instance=' <<<"$after")" -eq "$before"
current="$(adb shell dumpsys activity activities)"
grep -E 'topResumedActivity|mResumedActivity' <<<"$current" | grep -q 'kr.sooho.app/.MainActivity'
echo 'PASS: official program menu rendered inside the APK while offline; launcher reused the same WebView.'
