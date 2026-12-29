#!/bin/bash
# 소리가 끝난 편부터 차례로 그리고 열쇠까지 만든다
cd /home/claude/vid; for e in "$@"; do while [ ! -e ep/e$e.ok ]; do sleep 2; done; ./render.sh e$e > ep/e$e.log 2>&1; ./key.sh e$e $e > ep/e$e.key 2>&1; done
