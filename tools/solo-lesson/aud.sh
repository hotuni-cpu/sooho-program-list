#!/bin/bash
cd /home/claude/vid; for e in "$@"; do OMP_NUM_THREADS=1 python3 eng.py e$e audio > ep/e$e.aud 2>&1; touch ep/e$e.ok; done
