#!/bin/sh
# Builds Rihla.app for the iOS simulator with Apple's compiler alone: no project file, no signing key, no account.
# Usage: sh apps/ios-demo/build.sh <folder for Rihla.app>     (on a Mac; the iOS workflow does this)
set -eu
here=$(cd "$(dirname "$0")" && pwd)
app="$1/Rihla.app"
rm -rf "$app"
mkdir -p "$app"
cp "$here/Info.plist" "$app/Info.plist"
xcrun -sdk iphonesimulator swiftc -swift-version 5 -O -target "$(uname -m)-apple-ios17.0-simulator" -module-name Rihla "$here"/Sources/*.swift -o "$app/Rihla"
echo "Built $app"
