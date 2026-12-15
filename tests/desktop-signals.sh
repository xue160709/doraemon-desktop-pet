#!/bin/sh
set -eu
dir=$(mktemp -d /private/tmp/dora-signals.XXXXXX)
trap 'rm -rf -- "$dir"' EXIT
app="$dir/Pet Signal Test.app/Contents"
mkdir -p "$app/MacOS"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.chinesedora.desktoppet.signals.test</string>
<key>CFBundleExecutable</key><string>signals</string>
<key>CFBundleName</key><string>Pet Signal Test</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
PLIST
clang -fobjc-arc -mmacosx-version-min=13.0 -framework AppKit -framework AVFoundation -framework CoreAudio -framework ApplicationServices tests/desktop-signals.m -o "$app/MacOS/signals"
codesign --force -s - "$dir/Pet Signal Test.app"
"$app/MacOS/signals"
