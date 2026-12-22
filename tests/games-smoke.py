#!/usr/bin/env python3
# 앱 안 재이의 게임 시험: 목록 카드 → 앱 안 화면 → 양지초등학교 → 새 게스트 → Download/Jay games 에 파일이 생기는지, 지우고 열어도 불러오는지
import os, re, subprocess, sys, time, xml.etree.ElementTree as ET
os.makedirs('shots', exist_ok=True); APK = sys.argv[1]; PKG = 'kr.sooho.app'
def adb(*a, ok=False):
    r = subprocess.run(['adb', *a], capture_output=True, text=True); 
    if r.returncode and not ok: print(a, r.stdout, r.stderr)
    return r.stdout
def sh(c): return adb('shell', c, ok=True)
def shot(n): subprocess.run('adb exec-out screencap -p > shots/%s.png' % n, shell=True)
def nodes():
    sh('uiautomator dump /sdcard/u.xml'); adb('pull', '/sdcard/u.xml', '/tmp/u.xml', ok=True)
    try: return list(ET.parse('/tmp/u.xml').iter('node'))
    except Exception: return []
def find(t, tries=20, scroll=False):
    for i in range(tries):
        for n in nodes():
            if re.search(t, (n.get('text') or '') + '|' + (n.get('content-desc') or '')):
                a, b, c, d = map(int, re.findall(r'\d+', n.get('bounds')))
                if d > b and c > a: return (a + c) // 2, (b + d) // 2
        if scroll: sh('input swipe 540 1700 540 900 300')
        time.sleep(2)
    shot('missing'); print('못 찾음', t, [((n.get('text') or '')[:20]) for n in nodes() if n.get('text')][:60]); print(sh('logcat -d -s chromium:I AndroidRuntime:E | tail -40')); sys.exit(1)
def tap(t, **k): x, y = find(t, **k); sh('input tap %d %d' % (x, y)); time.sleep(1.5)
def files(): return sh('ls -l "/sdcard/Download/Jay games/"')
sh('settings put global hide_error_dialogs 1'); sh('settings put secure immersive_mode_confirmations confirmed'); adb('install', '-g', APK); adb('root', ok=True); time.sleep(3); adb('wait-for-device')
sh('am start -W -n %s/.MainActivity' % PKG); time.sleep(4); shot('1-list')
tap('재이의 게임', scroll=True); time.sleep(8); shot('2-games')
print('지금 화면', re.findall(r'topResumedActivity.*', sh('dumpsys activity activities'))[:1])
tap('양지초등학교', scroll=True); time.sleep(25); shot('3-school')
tap('새 게스트', tries=40); sh('input text mina'); sh('input keyevent 4'); time.sleep(1); shot('4-name')
tap(r'^남자\|'); time.sleep(6); shot('5-made'); print(files())
f = files(); assert '사용자 목록.json' in f, '저장 안 됨'
print(sh('cat "/sdcard/Download/Jay games/양지초등학교 사용자 목록.json"'))
# 게임에 들어갔다가 홈으로 나가면 기록 파일이 생기는지
tap('^mina'); time.sleep(45); shot('6-in'); sh('input keyevent KEYCODE_HOME'); time.sleep(6); f = files(); print(f); assert '기록 mina.json' in f, '기록 저장 안 됨'
print(sh('cat "/sdcard/Download/Jay games/양지초등학교 기록 mina.json"')[:300])
def reopen(): sh('am start -W -n %s/.MainActivity' % PKG); time.sleep(5); tap('재이의 게임', scroll=True); time.sleep(8); tap('양지초등학교', scroll=True); time.sleep(25)
# 앱을 껐다 켜도 그대로인지
sh('am force-stop ' + PKG); reopen(); find('mina', tries=30); shot('7-again')
# 앱 자료를 지운 뒤: 모든 파일 접근이 켜져 있으면 폴더의 기록에서 불러온다
sh('pm clear ' + PKG); time.sleep(6); sh('appops set --uid %s MANAGE_EXTERNAL_STORAGE allow' % PKG); reopen(); find('mina', tries=30); shot('8-back')
# 꺼져 있으면 예전 파일은 못 읽지만 새 기록은 옆 이름으로 저장된다
sh('appops set --uid %s MANAGE_EXTERNAL_STORAGE default' % PKG); sh('pm clear ' + PKG); time.sleep(6); reopen(); tap('새 게스트', tries=40); sh('input text bora'); sh('input keyevent 4'); time.sleep(1); tap(r'^남자\\|'); time.sleep(6); f = files(); print(f); assert '사용자 목록 2.json' in f, '옆 이름 저장 안 됨'
print(sh('logcat -d -s AndroidRuntime:E | tail -20')); print('앱 안 게임 저장·불러오기 — 통과')
