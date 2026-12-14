#!/bin/bash
# Package native builds from each Mac runner. When repackaging a previously
# shipped universal app, preserve the signed slice of each architecture.
set -euo pipefail
if [[ $# != 2 ]]; then
  echo "Usage: $0 APPLICATION.app OUTPUT_DIRECTORY" >&2
  exit 2
fi
app=$1
output=$2
name=$(basename "$app")
info="$app/Contents/Info.plist"
binary="Contents/MacOS/$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$info")"
version=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$info")
identifier=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$info")
minimum=$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$info")
[[ "$identifier" == com.chinesedora.desktoppet && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
codesign --verify --deep --strict "$app"
architectures=$(lipo -archs "$app/$binary")
case "$architectures" in
  arm64|x86_64|"x86_64 arm64"|"arm64 x86_64") ;;
  *) echo "Unsupported architectures: $architectures" >&2; exit 1 ;;
esac
mkdir -p "$output"
work=$(mktemp -d "${TMPDIR:-/tmp}/dora-pack.XXXXXXXX")
mounted=false
cleanup() {
  if [[ "$mounted" == true ]]; then
    hdiutil detach "$work/mount" -quiet || return 1
  fi
  rm -rf "$work"
}
trap cleanup EXIT
mkdir "$work/mount"
for arch in $architectures; do
  if [[ "$arch" == arm64 ]]; then
    chip=apple-silicon
  else
    chip=intel
  fi
  folder="$work/$arch"
  root="$folder/root"
  thin="$root/$name"
  base="Doraemon-$version-macos-$chip"
  mkdir -p "$root"
  ditto --norsrc --noextattr "$app" "$thin"
  if [[ "$architectures" != "$arch" ]]; then
    lipo "$app/$binary" -thin "$arch" -output "$thin/$binary"
  fi
  [[ $(lipo -archs "$thin/$binary") == "$arch" ]]
  codesign --verify --deep --strict "$thin"

  # Updater archives contain only the signed .app, never the DMG alias or
  # AppleDouble metadata. Sign the final file on the release runner.
  COPYFILE_DISABLE=1 tar --format ustar --no-xattrs --no-acls --no-fflags \
    -czf "$folder/$base.app.tar.gz" -C "$root" "$name"
  mkdir "$folder/unpacked"
  tar -xzf "$folder/$base.app.tar.gz" -C "$folder/unpacked"
  cmp "$thin/$binary" "$folder/unpacked/$name/$binary"
  codesign --verify --deep --strict "$folder/unpacked/$name"

  # Restrict the destination to /Applications, even if a copy was launched
  # from Downloads. No installer scripts, credentials or additional payloads.
  pkgbuild --analyze --root "$root" "$folder/components.plist"
  plutil -replace 0.BundleIsRelocatable -bool NO "$folder/components.plist"
  pkgbuild --root "$root" --component-plist "$folder/components.plist" \
    --install-location /Applications --ownership recommended \
    --identifier "$identifier.pkg" --version "$version" "$folder/pet.pkg"
  cat > "$folder/requirements.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>arch</key><array><string>$arch</string></array>
  <key>os</key><array><string>$minimum</string></array>
</dict></plist>
PLIST
  productbuild --synthesize --product "$folder/requirements.plist" \
    --package "$folder/pet.pkg" "$folder/Distribution"
  # Give the Installer window a readable title, even when productbuild omits it.
  sed -i '' -e '/<title>/d' -e "s|<installer-gui-script [^>]*>|&<title>哆啦 A 梦 $version ($chip)</title>|" "$folder/Distribution"
  productbuild --distribution "$folder/Distribution" --package-path "$folder" "$folder/$base.pkg"
  pkgutil --expand-full "$folder/$base.pkg" "$folder/expanded"
  grep -Fq "<title>哆啦 A 梦 $version ($chip)</title>" "$folder/expanded/Distribution"
  grep -Fq "hostArchitectures=\"$arch\"" "$folder/expanded/Distribution"
  grep -Fq "min=\"$minimum\"" "$folder/expanded/Distribution"
  grep -Fq 'install-location="/Applications"' "$folder/expanded/pet.pkg/PackageInfo"
  installed="$folder/expanded/pet.pkg/Payload/$name"
  cmp "$thin/$binary" "$installed/$binary"
  codesign --verify --deep --strict "$installed"

  ln -s /Applications "$root/Applications"
  hdiutil create -quiet -fs HFS+ -format UDZO -volname "哆啦 A 梦" \
    -srcfolder "$root" "$folder/$base.dmg"
  hdiutil verify -quiet "$folder/$base.dmg"
  hdiutil attach -quiet -readonly -nobrowse -mountpoint "$work/mount" "$folder/$base.dmg"
  mounted=true
  [[ $(readlink "$work/mount/Applications") == /Applications ]]
  cmp "$thin/$binary" "$work/mount/$name/$binary"
  codesign --verify --deep --strict "$work/mount/$name"
  hdiutil detach -quiet "$work/mount"
  mounted=false
  for ext in pkg dmg app.tar.gz; do
    cp "$folder/$base.$ext" "$output/$base.$ext"
  done
  echo "Verified $chip ($arch) PKG, DMG and updater archive"
done
