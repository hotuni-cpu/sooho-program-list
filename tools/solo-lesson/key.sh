#!/bin/bash
# key.sh e02 2 -> 일회용 열쇠의 지문과 등록에 넣을 값만 보여 준다
cd /home/claude/vid; umask 077; openssl rand -hex 24 | tr -d '\n' > /tmp/k$2; echo "hash $(sha256sum < /tmp/k$2 | cut -d' ' -f1) size $(stat -c%s ep/$1.mp4) dur $(ffprobe -v error -show_entries format=duration -of csv=p=0 ep/$1.mp4)"
