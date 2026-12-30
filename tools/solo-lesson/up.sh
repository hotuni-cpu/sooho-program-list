#!/bin/bash
# up.sh p91 151 : 올리고, 다시 받아 똑같은지 본다. B2 가 바빠 확인에 실패하면 같은 표로 세 번까지 다시 올린다(표는 성공해야 지워진다)
cd /home/claude/vid; U=https://sooho-guest.hotuni.workers.dev/g/v/solo-$2.mp4
for t in 1 2 3 4; do R=$(curl -sS -m 300 -X PUT -H "Authorization: Bearer $(cat /tmp/k$2)" -H 'Content-Type: video/mp4' -H 'Expect:' --data-binary @ep/$1.mp4 $U); echo "$2 $t $R"; case "$R" in *'"ok":true'*) rm -f /tmp/k$2; break;; esac; sleep 8; done
for t in 1 2 3; do [ "$(curl -sS -m 300 $U | sha256sum)" = "$(sha256sum < ep/$1.mp4)" ] && echo SAME && exit; sleep 5; done; echo DIFFERENT
