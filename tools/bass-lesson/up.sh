#!/bin/bash
# up.sh key 1  : 한 번 쓰는 열쇠를 만들고 표에 적을 값(지문·크기·길이·제목)을 보여 준다
# up.sh put 1  : 올리고 다시 받아 똑같은지 본다
D=$(dirname "$(readlink -f "$0")"); n=$2; f=/home/claude/vid/ep/$(printf b%02d $n).mp4; U=https://sooho-guest.hotuni.workers.dev/g/v/bass-$n.mp4
if [ "$1" = key ]; then umask 077; openssl rand -hex 24 | tr -d '\n' > /tmp/bk$n
  python3 - "$n" "$D" "$(sha256sum < /tmp/bk$n | cut -d' ' -f1)" "$(stat -c%s $f)" "$(ffprobe -v error -show_entries format=duration -of csv=p=0 $f)" <<'P'
import sys,re,json
n,D,h,z,d=sys.argv[1:]; m=re.search(r"INTRO\('((?:[^'\\]|\\.)*)','([^']*)'",open(f'{D}/ep/b{int(n):02d}.py',encoding='utf8').read())
print(json.dumps(dict(hash=h,id='bass-'+n,title=m[1].replace('\\n',' '),desc=m[2],dur=round(float(d)),size=int(z)),ensure_ascii=False))
P
else curl -sS -m 300 -X PUT -H "Authorization: Bearer $(cat /tmp/bk$n)" -H 'Content-Type: video/mp4' -H 'Expect:' --data-binary @$f $U; echo
  [ "$(curl -sS -m 300 "$U?c=$RANDOM" | sha256sum)" = "$(sha256sum < $f)" ] && rm -f /tmp/bk$n && echo "SAME $n" || echo "DIFFERENT $n"; fi
