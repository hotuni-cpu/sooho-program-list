#!/usr/bin/env bash
set -euo pipefail
APK="${1:?APK required}"
OLD="${2:-}"
# Stay offline: never contact the real score or ensemble server.
adb wait-for-device
adb root
adb wait-for-device
adb shell 'iptables -I OUTPUT 1 ! -o lo -j REJECT'
adb shell 'ip6tables -I OUTPUT 1 ! -o lo -j REJECT'
adb shell cmd connectivity airplane-mode enable || true
adb shell svc wifi disable || true
adb shell svc data disable || true
# The Google APIs emulator's Pixel Launcher may ANR while offline. Suppress OS error
# dialogs only on this disposable emulator; still assert real app UI and process state.
adb shell settings put global hide_error_dialogs 1
adb shell settings put global anr_show_background 0
adb shell am force-stop com.google.android.apps.nexuslauncher || true
if [[ -n "$OLD" && -f "$OLD" ]]; then
  adb install -g "$OLD"
  adb shell am start -W -n kr.sooho.app/.MainActivity
  sleep 3
  echo 'Testing previous APK -> corrected APK upgrade'
else
  adb install -g "$APK"
  echo 'Testing package replacement with current APK'
fi
adb install -r -g "$APK"
adb logcat -c
diagnose() {
  echo '--- native launch and crash diagnostics ---'
  adb logcat -d -s SoohoLaunch:I AndroidRuntime:E ActivityTaskManager:I | tail -120 || true
  adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' || true
  if [[ -f /tmp/sooho-ui.xml ]]; then cat /tmp/sooho-ui.xml; fi
}
trap 'diagnose' ERR
current_menu() {
  for n in $(seq 1 8); do
    adb shell uiautomator dump /sdcard/sooho-ui.xml >/dev/null || true
    adb pull /sdcard/sooho-ui.xml /tmp/sooho-ui.xml >/dev/null || true
    if grep -q '수호의 프로그램 리스트' /tmp/sooho-ui.xml && grep -q '기타프로 페이지 뷰어' /tmp/sooho-ui.xml; then
      echo 'Native menu text visible'; return 0
    fi
    if grep -q "Pixel Launcher isn't responding" /tmp/sooho-ui.xml; then
      # Only dismiss the known emulator launcher dialog, not any Sooho app dialog.
      xy="$(python3 - <<'PY'
import re, xml.etree.ElementTree as ET
for node in ET.parse('/tmp/sooho-ui.xml').iter('node'):
    if node.get('resource-id') == 'android:id/aerr_close':
        a,b,c,d=map(int,re.findall(r'\d+',node.get('bounds','')))
        print((a+c)//2,(b+d)//2)
        break
PY
)"
      if [[ -n "$xy" ]]; then adb shell input tap $xy; fi
      adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n kr.sooho.app/.MainActivity
    fi
    sleep 2
  done
  diagnose
  return 1
}
# Exercise the install-success launch which previously left the Activity empty.
adb shell am force-stop kr.sooho.app
adb shell am start -W -n kr.sooho.app/.MainActivity -a kr.sooho.app.INSTALLED --ei android.content.pm.extra.STATUS 0
sleep 2
current_menu
# Pending user action without confirmation Intent must not produce a blank screen either.
adb shell am start -W -n kr.sooho.app/.MainActivity -a kr.sooho.app.INSTALLED --ei android.content.pm.extra.STATUS -1
sleep 2
current_menu
adb shell input keyevent KEYCODE_HOME
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n kr.sooho.app/.MainActivity
sleep 2
current_menu
logs="$(adb logcat -d -s SoohoLaunch:I)"
printf '%s\n' "$logs"
grep -Eq 'native menu ready items=[1-9][0-9]* ' <<<"$logs"
grep -q 'legacy installer result=0 native home preserved' <<<"$logs"
grep -q 'legacy installer result=-1 native home preserved' <<<"$logs"
if grep -q 'created instance=' <<<"$logs"; then echo 'WebView created before native list selection'; exit 1; fi
echo 'PASS: actual native list displayed after package replacement, success/pending intents and launcher resume.'
# Tap real native list card and wait for the actual content-backed WebView frame.
coords="$(python3 - <<'PY'
import re, xml.etree.ElementTree as ET
for node in ET.parse('/tmp/sooho-ui.xml').iter('node'):
    if '기타프로 페이지 뷰어' in node.get('content-desc',''):
        a,b,c,d=map(int,re.findall(r'\d+',node.get('bounds','')))
        print((a+c)//2,(b+d)//2)
        break
else:
    raise SystemExit('Viewer card absent')
PY
)"
adb shell input tap $coords
for n in $(seq 1 65); do
  logs="$(adb logcat -d -s SoohoLaunch:I)"
  if grep -q 'ready local=true' <<<"$logs"; then break; fi
  sleep 1
done
printf '%s\n' "$logs"
grep -q 'ready local=true' <<<"$logs"
before="$(grep -c 'created instance=' <<<"$logs")"
ready="$(grep 'ready local=true instance=' <<<"$logs" | tail -1)"
last_created="$(grep 'created instance=' <<<"$logs" | tail -1)"
test "${ready##*instance=}" = "${last_created##*instance=}"
test "$before" -ge 1
# WebView's accessibility tree may be temporarily unavailable while Chromium initializes.
# Prefer real UI tree; independently sample the actual framebuffer to reject an all-white view.
for n in $(seq 1 5); do
  adb shell uiautomator dump /sdcard/sooho-viewer.xml >/dev/null || true
  if adb pull /sdcard/sooho-viewer.xml /tmp/sooho-viewer.xml >/dev/null 2>&1; then
    if grep -q '수호의 프로그램 리스트' /tmp/sooho-viewer.xml; then
      echo 'Native menu was not replaced by program view'; exit 1
    fi
    if grep -q 'android.webkit.WebView' /tmp/sooho-viewer.xml; then
      echo 'WebView UI tree visible'; break
    fi
  fi
  sleep 2
done
adb exec-out screencap > /tmp/sooho-viewer.raw
python3 - <<'PY'
import struct
b=open('/tmp/sooho-viewer.raw','rb').read()
w,h,fmt=struct.unpack_from('<III',b)
offset=len(b)-w*h*4
assert w>0 and h>0 and offset in (12,16) and fmt in (1,2), (w,h,fmt,offset)
colors=set()
nonwhite=0
total=0
for y in range(h//10,h*9//10,8):
    for x in range(w//20,w*19//20,8):
        rgb=tuple(b[offset+(y*w+x)*4:offset+(y*w+x)*4+3])
        colors.add(rgb)
        total+=1
        if min(rgb)<240: nonwhite+=1
assert len(colors)>10 and nonwhite/total>.02, ('blank framebuffer',len(colors),nonwhite,total)
print('Visible viewer framebuffer:',len(colors),'colors;',round(nonwhite/total*100,1),'% nonwhite samples')
PY
adb shell input keyevent KEYCODE_HOME
sleep 2
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n kr.sooho.app/.MainActivity
sleep 2
after="$(adb logcat -d -s SoohoLaunch:I)"
test "$(grep -c 'created instance=' <<<"$after")" -eq "$before"
current="$(adb shell dumpsys activity activities)"
foreground="$(grep -E 'topResumedActivity|mResumedActivity' <<<"$current" || true)"
printf 'After Home > icon foreground: %s\n' "$foreground"
grep -q 'kr.sooho.app/.MainActivity' <<<"$foreground"
echo 'PASS: offline viewer rendered in the same internal WebView and launcher reused it.'
