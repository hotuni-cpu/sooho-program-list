#!/bin/bash
cd /home/claude/vid; for e in "$@"; do ./render.sh e$e > ep/e$e.log 2>&1; ./key.sh e$e $e > ep/e$e.key 2>&1; done
