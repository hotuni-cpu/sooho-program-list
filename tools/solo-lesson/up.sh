#!/bin/bash
# up.sh e02 2 : 올리고, 다시 받아 똑같은지 본다
cd /home/claude/vid; U=https://sooho-guest.hotuni.workers.dev/g/v/solo-$2.mp4
curl -sS -m 300 -X PUT -H "Authorization: Bearer $(cat /tmp/k$2)" -H 'Content-Type: video/mp4' -H 'Expect:' --data-binary @ep/$1.mp4 $U; echo; rm -f /tmp/k$2
[ "$(curl -sS -m 300 $U | sha256sum)" = "$(sha256sum < ep/$1.mp4)" ] && echo SAME || echo DIFFERENT
