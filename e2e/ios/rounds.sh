#!/bin/sh
# Runs whole rounds of the suite in one language, one after the other, each on a simulator that is made for it and thrown away.
# Usage: sh rounds.sh ar|en <round> [<round> ...]     Leaves done/ios-<round>-<language>/ for each round.
# Every round runs, also after one that was not as expected; the last word is red when any of them was.
set -u
cd "$(dirname "$0")"
locale=$1
shift
runtime=$(xcrun simctl list runtimes -j | node -e 'const all = JSON.parse(require("fs").readFileSync(0)).runtimes.filter((r) => r.platform === "iOS" && r.isAvailable); console.log(all.at(-1).identifier)')
red=0
for round in "$@"; do
  echo "::group::Round $round, $locale: a fresh simulator"
  date -u
  IOS_UDID=$(xcrun simctl create "QA $round" "iPhone 17" "$runtime")
  export IOS_UDID
  xcrun simctl boot "$IOS_UDID" && xcrun simctl bootstatus "$IOS_UDID" -b | tail -1
  xcrun simctl install "$IOS_UDID" Rihla.app && xcrun simctl install "$IOS_UDID" wda/WebDriverAgentRunner-Runner.app || red=1
  # Apple's photo analysis, which nothing here uses, took more than two of the three processors for minutes.
  for service in mediaanalysisd photoanalysisd; do
    xcrun simctl spawn "$IOS_UDID" launchctl disable "user/$(id -u)/com.apple.$service"
    xcrun simctl spawn "$IOS_UDID" launchctl bootout "system/com.apple.$service" 2>/dev/null
  done
  echo "Photo analysis still there: $(xcrun simctl spawn "$IOS_UDID" launchctl list | grep -cE 'com.apple.(media|photo)analysisd$')"
  sh calm.sh
  date -u
  echo "::endgroup::"
  rm -rf out appium-raw.log
  QA_ROUND=$round node dist/run.mjs "$locale" || red=1
  # The next round must not start on a machine that a broken test left offline, or with a test tool that is still running.
  pkill -f 'appium --log-level'
  sleep 3
  sh network.sh on || red=1
  mkdir -p done
  if [ -d out ]; then mv out "done/ios-$round-$locale"; fi
  xcrun simctl shutdown "$IOS_UDID"
  xcrun simctl delete "$IOS_UDID"
done
exit $red
