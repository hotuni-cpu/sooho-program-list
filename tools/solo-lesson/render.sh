#!/bin/bash
# render.sh e02 : 두 갈래로 그리고, 붙이고, 소리 넣기
cd /home/claude/vid; n=$1; rm -f ep/$n.?.mp4
python3 eng.py $n part 0 2 & python3 eng.py $n part 1 2 & wait
printf "file '$n.0.mp4'\nfile '$n.1.mp4'\n" > ep/$n.txt
ffmpeg -y -loglevel error -f concat -safe 0 -i ep/$n.txt -i ep/$n.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 160k -movflags +faststart ep/$n.mp4 && rm ep/$n.?.mp4 && ls -l ep/$n.mp4 && ffprobe -v error -show_entries format=duration ep/$n.mp4 && echo DONE
