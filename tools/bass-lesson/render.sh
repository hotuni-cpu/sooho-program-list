#!/bin/bash
# render.sh 1 : 두 갈래로 그리고, 붙이고, 소리를 넣는다. 끝나면 ep/b01.mp4
B=$(dirname "$(readlink -f "$0")")/beng.py; cd /home/claude/vid; n=$(printf b%02d $1); rm -f ep/$n.?.mp4 ep/$n.mp4
OMP_NUM_THREADS=1 python3 $B $1 part 0 2 & OMP_NUM_THREADS=1 python3 $B $1 part 1 2 & wait
printf "file '$n.0.mp4'\nfile '$n.1.mp4'\n" > ep/$n.txt
ffmpeg -y -loglevel error -f concat -safe 0 -i ep/$n.txt -i ep/$n.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a $([ $(stat -c%s ep/$n.wav) -gt 340000000 ] && echo 112k || echo 144k) -movflags +faststart ep/$n.tmp.mp4 && rm ep/$n.?.mp4 && mv ep/$n.tmp.mp4 ep/$n.mp4 && echo DONE $n $(stat -c%s ep/$n.mp4) $(ffprobe -v error -show_entries format=duration -of csv=p=0 ep/$n.mp4)
