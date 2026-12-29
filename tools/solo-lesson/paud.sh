#!/bin/bash
cd /home/claude/vid; for e in "$@"; do OMP_NUM_THREADS=1 python3 prac.py $e audio > ep/p$e.aud 2>&1 && touch ep/p$e.ok; done
