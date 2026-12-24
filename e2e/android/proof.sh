#!/usr/bin/env bash
# The smallest proof: install the app on the emulator, tap once, show that the tap arrived.
set -euo pipefail
mkdir -p out
adb install -r app.apk
adb shell "am start -W -a android.intent.action.VIEW -d 'rihla://app/trip/1?lang=en&bugs=none' demo.rihla"
sleep 2
adb exec-out screencap -p > out/before.png
adb shell uiautomator dump /sdcard/before.xml && adb pull /sdcard/before.xml out/before.xml
bounds=$(grep -o 'text="Add a seat"[^>]*bounds="[^"]*"' out/before.xml | grep -o 'bounds="[^"]*"' | grep -oE '[0-9]+' | tr '\n' ' ')
echo "The button is at: $bounds"
read -r x1 y1 x2 y2 <<< "$bounds"
adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
sleep 1
adb exec-out screencap -p > out/after.png
adb shell uiautomator dump /sdcard/after.xml && adb pull /sdcard/after.xml out/after.xml
adb logcat -d -s Rihla > out/app.log
grep -q 'text="240 SAR"' out/after.xml
grep -q 'opened by link: trip/1' out/app.log
echo "PROOF OK: one tap on 'Add a seat' and the total is 240 SAR"

# The same screen through Appium, to know early whether its server works on this machine.
cd e2e/android
APPIUM_HOME="$PWD" npx appium --log-level info --log ../../out/appium.log > /dev/null 2>&1 &
for _ in $(seq 1 40); do curl -fs http://127.0.0.1:4723/status > /dev/null && break; sleep 1; done
curl -sS -X POST http://127.0.0.1:4723/session -H 'content-type: application/json' -d '{"capabilities":{"alwaysMatch":{"platformName":"Android","appium:automationName":"UiAutomator2","appium:appPackage":"demo.rihla","appium:appActivity":".MainActivity","appium:noReset":true,"appium:uiautomator2ServerInstallTimeout":90000,"appium:adbExecTimeout":90000}}}' > ../../out/session.json
head -c 600 ../../out/session.json; echo
id=$(node -p "JSON.parse(require('fs').readFileSync('../../out/session.json','utf8')).value.sessionId")
curl -fsS "http://127.0.0.1:4723/session/$id/source" > ../../out/appium-source.json
grep -q 'demo.rihla' ../../out/appium-source.json
curl -fsS -X DELETE "http://127.0.0.1:4723/session/$id" > /dev/null
echo "PROOF OK: Appium reads the same screen"
