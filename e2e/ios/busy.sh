#!/bin/bash
# Trial only: what keeps the Mac busy while a new simulator is up and nobody uses it?
look() { echo "--- $1 $(date -u +%T) $(top -l 2 -n 0 -s 5 | awk '/^CPU usage/ { l = $0 } END { print l }') $(vm_stat | awk '/Pages free/ {f=$3} /occupied by compressor/ {c=$5} END {print "freeMB", int(f*16/1024), "compressedMB", int(c*16/1024)}') swap $(sysctl -n vm.swapusage | awk '{print $6}')"; ps -A -r -o %cpu=,time=,comm= | head -${2:-9} | awk '{n=split($0,p,"/"); print "   ", $1, $2, p[n], (/RuntimeRoot|CoreSimulator/ ? "[sim]" : "[mac]")}'; }
sysctl -n hw.ncpu hw.memsize
look "before any simulator" 6
runtime=$(xcrun simctl list runtimes -j | node -e 'const all = JSON.parse(require("fs").readFileSync(0)).runtimes.filter((r) => r.platform === "iOS" && r.isAvailable); console.log(all.at(-1).identifier)')
run() {
  U=$(xcrun simctl create "QA $1" "iPhone 17" "$runtime"); date -u
  xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1; date -u
  xcrun simctl install "$U" Rihla.app; xcrun simctl install "$U" wda/WebDriverAgentRunner-Runner.app
  for i in $(seq 1 "$2"); do look "$1 $i"; sleep 20; done
}
run first 14
echo "=== total time by program"; ps -A -o time=,comm= | sort -rn | head -14
xcrun simctl shutdown "$U"; xcrun simctl delete "$U"; sleep 5
look "simulator gone"
sudo mdutil -a -i off; 
run "second, no Spotlight" 14
xcrun simctl shutdown "$U"; sleep 3; echo "=== shut down and started again"; date -u; xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1; date -u
for i in $(seq 1 6); do look "restarted $i"; sleep 20; done
