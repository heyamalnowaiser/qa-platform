#!/bin/sh
# Switches the network of the whole Mac on or off, and fails when that did not work.
# The simulator has no network of its own and Apple gives no switch for it, so this is the only real way to be offline.
# Only for a machine that is thrown away afterwards (the iOS job). Usage: network.sh on|off
set -eu
remembered="${TMPDIR:-/tmp}/qa-network-device"
device() { route -n get default 2>/dev/null | awk '/interface:/{print $2}'; }

case "$1" in
  off)
    now=$(device)
    [ -n "$now" ] || exit 0
    echo "$now" > "$remembered"
    # Whatever happens to the test, the machine is back on the network after two minutes.
    nohup sh -c "sleep 120; sudo ifconfig $now up" >/dev/null 2>&1 &
    echo $! > "$remembered.guard"
    sudo ifconfig "$now" down
    ;;
  on)
    # A guard left from an earlier test would switch the network on in the middle of the next one.
    if [ -f "$remembered.guard" ]; then kill "$(cat "$remembered.guard")" 2>/dev/null || true; rm -f "$remembered.guard"; fi
    [ -z "$(device)" ] || exit 0
    [ -f "$remembered" ] || exit 1
    sudo ifconfig "$(cat "$remembered")" up
    ;;
  *) exit 2 ;;
esac

i=0
while [ $i -lt 200 ]; do
  if [ "$1" = off ] && [ -z "$(device)" ]; then exit 0; fi
  if [ "$1" = on ] && [ -n "$(device)" ]; then exit 0; fi
  sleep 0.3
  i=$((i + 1))
done
exit 1
