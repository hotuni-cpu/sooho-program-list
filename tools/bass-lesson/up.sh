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
else m=$(md5sum < $f | cut -d' ' -f1)      # Backblaze 는 붐비면 중간에 거절한다(2026-12-30). 표는 성공해야 없어지므로 다시 올린다. 확인은 통째로 다시 받지 않고 지문(etag = md5)과 크기로 한다
  for i in 1 2 3 4 5; do r=$(curl -sS -m 300 -X PUT -H "Authorization: Bearer $(cat /tmp/bk$n)" -H 'Content-Type: video/mp4' -H 'Expect:' --data-binary @$f $U); echo "$r"; echo "$r" | grep -q '"ok":true' && break; sleep $((i*3)); done
  echo "$r" | grep -q '"ok":true' && for i in 1 2 3 4 5; do h=$(curl -sSI -m 60 "$U?c=$RANDOM" | tr -d '\r'); echo "$h" | grep -qi "^etag:.*$m" && echo "$h" | grep -qi "^content-length: $(stat -c%s $f)$" && { rm -f /tmp/bk$n; echo "SAME $n"; exit; }; sleep 3; done; echo "DIFFERENT $n"; fi
