#!/bin/bash
# 소리가 끝난 편부터 두 갈래로 그리고, 붙이고, 열쇠까지 만든다
cd /home/claude/vid; for e in "$@"; do while [ ! -e ep/p$e.ok ]; do sleep 2; done
 { python3 prac.py $e part 0 2 & python3 prac.py $e part 1 2 & wait; printf "file 'p$e.0.mp4'\nfile 'p$e.1.mp4'\n" > ep/p$e.txt
 ffmpeg -y -loglevel error -f concat -safe 0 -i ep/p$e.txt -i ep/p$e.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 128k -movflags +faststart ep/p$e.mp4 && rm ep/p$e.?.mp4 ep/p$e.wav && echo DONE; } > ep/p$e.log 2>&1
 ./key.sh p$e $((60+10#$e)) > ep/p$e.key 2>&1; done
