#!/usr/bin/env bash
# Starts Kartei behind HTTPS on this Mac and plays through it on a simulated iPhone.
set -uo pipefail
cd "$(dirname "$0")"
mkdir -p out
sw_vers; xcodebuild -version
xcrun simctl list runtimes | tee out/runtimes.txt
udid=$(xcrun simctl list devices available -j | jq -r '
  [.devices | to_entries[] | select(.key | test("iOS")) | .key as $runtime | .value[]
    | select(.name | test("^iPhone 1[678]( Pro)?$")) | {udid, name, runtime: $runtime}]
  | sort_by([(.runtime | capture("iOS-(?<a>\\d+)-(?<b>\\d+)") | [(.a | tonumber), (.b | tonumber)]), .name]) | last | .udid')
xcrun simctl list devices | grep "$udid" | tee out/device.txt

# A certificate of an own authority the simulated iPhone trusts, like the real one of a server at home.
sudo sh -c 'echo "127.0.0.1 kartei.test" >> /etc/hosts'
openssl req -x509 -newkey rsa:2048 -nodes -days 300 -subj '/CN=Kartei Test CA' -keyout ca.key -out ca.pem \
  -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj '/CN=kartei.test' -keyout tls.key -out tls.csr 2>/dev/null
printf 'subjectAltName=DNS:kartei.test\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n' > ext.txt
openssl x509 -req -in tls.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 200 -extfile ext.txt -out tls.pem 2>/dev/null

(cd ../.. && node tests/e2e/server.ts 4280 > tools/iphone/out/server.log 2>&1) &
REPORT=1 node server.ts > out/proxy.log 2>&1 &
for _ in $(seq 60); do grep -q ready out/proxy.log && break; sleep 1; done
cat out/proxy.log
curl --cacert ca.pem -s -o /dev/null -w 'https %{http_code}\n' https://kartei.test:8443/api/session

xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b | tail -3
xcrun simctl keychain "$udid" add-root-cert ca.pem
xcrun simctl status_bar "$udid" override --time '9:41' || true
# No introduction of the keyboard in front of the app.
xcrun simctl spawn "$udid" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
xcrun simctl addmedia "$udid" ../../src/web/public/icons/icon-512.png || true

which xcodegen || brew install --quiet xcodegen
if ! which xcodegen; then
  curl -sSL -o xcodegen.zip https://github.com/yonaskolb/XcodeGen/releases/latest/download/xcodegen.zip
  unzip -q xcodegen.zip && export PATH="$PWD/xcodegen/bin:$PATH"
fi
xcodegen --quiet
xcodebuild build-for-testing -project Kartei.xcodeproj -scheme Kartei -destination "id=$udid" -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO -quiet || exit 1
# In its first minutes the simulated iPhone is busy with itself.
for _ in $(seq 18); do
  load=$(sysctl -n vm.loadavg | awk '{print int($2)}'); echo "Last: $load"
  [ "$load" -lt 5 ] && break
  sleep 10
done
# Which processes show the app, and a film of every transition.
(while sleep 15; do date '+%T'; xcrun simctl spawn "$udid" launchctl list | grep -iE 'webapp|UIKitApplication' ; done) > out/processes.txt 2>&1 &
watcher=$!
xcrun simctl io "$udid" recordVideo --codec h264 --force out/film.mp4 > /dev/null 2>&1 &
film=$!
play() {
  xcodebuild test-without-building -project Kartei.xcodeproj -scheme Kartei -destination "id=$udid" -derivedDataPath build \
    -resultBundlePath "$1.xcresult" "${@:2}" 2>&1 | grep --line-buffered -E "Test Case|error:|Executed|Nicht gefunden|GESTE" | tee -a out/tests.txt
  xcrun xcresulttool export attachments --path "$1.xcresult" --output-path "out/$1" > /dev/null
}
install=UITests/KarteiTests/test01Install
clips="$HOME/Library/Developer/CoreSimulator/Devices/$udid/data/Library/WebClips"
play install "-only-testing:$install"
ls -R "$clips" | tee out/webclips.txt
for info in "$clips"/*.webclip/Info.plist; do [ -f "$info" ] && plutil -p "$info" | tee -a out/webclips.txt; done
mkdir -p out/webclip && cp "$clips"/*.webclip/*.png out/webclip/ 2>/dev/null
if ! ls "$clips"/*.webclip/Info.plist > /dev/null 2>&1; then
  rm -rf "$clips"/*.webclip
  echo 'Safari did not install it, so the entry on the home screen is written by hand.' | tee -a out/tests.txt
  clip="$clips/$(uuidgen).webclip"; mkdir -p "$clip"; cp ../../src/web/public/icons/apple-touch-icon.png "$clip/icon.png"
  python3 - "$clip/Info.plist" <<'PLIST'
import plistlib, sys
plistlib.dump({
    'ApplicationBundleIdentifier': 'com.apple.webapp', 'ApplicationBundleVersion': 1, 'ClassicMode': False,
    'ConfigurationIsManaged': False, 'ContentMode': 'UIWebClipContentModeRecommended', 'FullScreen': True,
    'IconIsPrecomposed': False, 'IconIsScreenShotBased': False, 'IgnoreManifestScope': False, 'IsAppClip': False,
    'Orientations': 0, 'ScenelessBackgroundLaunches': False, 'Title': 'Kartei', 'URL': 'https://kartei.test:8443/',
    'WebClipStatusBarStyle': 'UIWebClipStatusBarStyleDefault'}, open(sys.argv[1], 'wb'))
PLIST
  xcrun simctl shutdown "$udid"; xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b | tail -1
fi
# What iOS itself says about the swipes.
xcrun simctl spawn "$udid" log stream --level debug --style compact --predicate '(process == "Web" OR process == "MobileSafari" OR process == "Preferences") AND (category CONTAINS[c] "gesture" OR category CONTAINS[c] "transition" OR eventMessage CONTAINS[c] "swipe" OR eventMessage CONTAINS[c] "interactive")' > out/gestures.log 2>&1 &
messages=$!
appearance() {
  xcrun simctl ui "$udid" appearance "$1"; sleep "${2:-5}"
  echo "Erscheinung: $(xcrun simctl ui "$udid" appearance)" | tee -a out/tests.txt
}
if [ -f only.txt ]; then
  (until grep -q "test19Switch.*started" out/tests.txt; do sleep 1; done; sleep 40; appearance dark 0) &
  play rest $(sed 's#^#-only-testing:UITests/#' only.txt)
  if [ -s dark.txt ]; then
    # Otherwise the test may fail to end what the one before has left open.
    xcrun simctl terminate "$udid" com.apple.webapp || true
    appearance dark
    play dark $(sed 's#^#-only-testing:UITests/#' dark.txt)
  fi
  kill "$messages"
else
  play gestures "-only-testing:UITests/GestureTests"
  kill "$messages"; gzip -9 out/gestures.log
  play rest "-skip-testing:$install" "-skip-testing:UITests/GestureTests"
fi
kill "$watcher"; kill -INT "$film"; wait "$film" 2>/dev/null
xcrun simctl spawn "$udid" log show --last 20m --style compact \
  --predicate 'process CONTAINS "WebContent" OR process == "Web" OR eventMessage CONTAINS "kartei"' 2>/dev/null \
  | grep -iE 'crash|terminat|jetsam|exception|error' | tail -200 > out/web.log || true
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | tee out/crashes.txt
mkdir -p out/crashes && cp ~/Library/Logs/DiagnosticReports/*WebContent* out/crashes/ 2>/dev/null
exit 0
