#!/bin/sh
# Waits until the Mac has little to do, for at most 8 minutes. A simulator that was just made keeps setting itself up for
# minutes after iOS says that it has started, and in that time a tap can get lost and a look at the screen can take 40 seconds.
# Usage: sh calm.sh
calm=0
for look in $(seq 1 48); do
  idle=$(top -l 2 -n 0 -s 8 | awk '/^CPU usage/ { idle = $7 } END { print int(idle) }')
  if [ "$idle" -ge 60 ]; then calm=$((calm + 1)); else calm=0; fi
  echo "$(date -u +%T) idle: $idle%"
  # Three calm looks in a row, about half a minute.
  if [ $calm -ge 3 ]; then exit 0; fi
done
echo "The Mac did not become calm in time; the round starts anyway"
