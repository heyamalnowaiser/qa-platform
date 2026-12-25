#!/bin/bash
# Trial only: does switching off Apple's background services inside the simulator make the Mac calm?
look() { echo "--- $1 $(date -u +%T) $(top -l 2 -n 0 -s 5 | awk '/^CPU usage/ { l = $0 } END { print l }')"; ps -A -r -o %cpu=,time=,comm= 2>/dev/null | awk 'NR<=6 {n=split($0,p,"/"); print "   ", $1, $2, p[n], (/RuntimeRoot|CoreSimulator/ ? "[sim]" : "[mac]")}'; }
runtime=$(xcrun simctl list runtimes -j | node -e 'const all = JSON.parse(require("fs").readFileSync(0)).runtimes.filter((r) => r.platform === "iOS" && r.isAvailable); console.log(all.at(-1).identifier)')
U=$(xcrun simctl create "QA quiet" "iPhone 17" "$runtime"); date -u
xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1; date -u
echo "== who am I"; xcrun simctl spawn "$U" launchctl managerinfo 2>&1 | head; xcrun simctl spawn "$U" launchctl managername; xcrun simctl spawn "$U" launchctl manageruid
echo "== names"; xcrun simctl spawn "$U" launchctl list | grep -iE "mediaanalysis|photoanalysis|apsd|amsengage|duet|dasd|chronod|assistantd|siri|news|healthd|fitcore|searchd|spotlight|triald|diagnosticd|suggest|poster" 
look before
for s in mediaanalysisd photoanalysisd apsd amsengagementd; do
  for d in system user/501 gui/501 "user/$(xcrun simctl spawn "$U" launchctl manageruid)"; do
    echo "disable $d $s: $(xcrun simctl spawn "$U" launchctl disable "$d/com.apple.$s" 2>&1 | tr '\n' ' ') $? / bootout: $(xcrun simctl spawn "$U" launchctl bootout "$d/com.apple.$s" 2>&1 | tr '\n' ' ')"
  done
done
echo "== after"; xcrun simctl spawn "$U" launchctl list | grep -iE "mediaanalysis|photoanalysis|apsd|amsengage"
xcrun simctl install "$U" Rihla.app; xcrun simctl install "$U" wda/WebDriverAgentRunner-Runner.app
for i in $(seq 1 12); do look "quiet $i"; sleep 15; done
xcrun simctl openurl "$U" 'rihla://app/trips?lang=en&bugs=none'; sleep 5; xcrun simctl io "$U" screenshot out.png && mkdir -p out && mv out.png out/
ps -A -o time=,comm= | sort -rn 2>/dev/null | head -12 | sed 's#/.*/##'
