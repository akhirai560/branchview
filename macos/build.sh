#!/bin/bash
# Run in a clean arm64 checkout, with a Python 3.12 virtualenv activated.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -m) == arm64 ]]
out=$(mktemp -d)
echo "Build directory: $out"
app="$out/image/Branchview.app"
mkdir -p "$out/image"
python -m PyInstaller --noconfirm --windowed --onedir --name Branchview \
  --osx-bundle-identifier com.akhirai560.branchview --runtime-hook "$PWD/macos/runtime.py" \
  --add-data "$PWD/dist:dist" --add-data "$PWD/LICENSE:." --specpath "$out" \
  --workpath "$out/build" --distpath "$out/dist" --log-level WARN branchview.py
mv "$out/dist/Branchview.app" "$app"
mv "$app/Contents/MacOS/Branchview" "$app/Contents/MacOS/BranchviewServer"
swiftc -O -target arm64-apple-macosx13.0 macos/Launcher.swift -o "$app/Contents/MacOS/Branchview"
plist="$app/Contents/Info.plist"
version=$(python -c 'import upgrades;print(upgrades.VERSION)')
plutil -replace CFBundleShortVersionString -string "$version" "$plist"
plutil -replace CFBundleVersion -string "$version.1" "$plist"
plutil -replace LSMinimumSystemVersion -string 13.0 "$plist"
plutil -replace CFBundleIconFile -string Branchview.icns "$plist"
swift macos/Icon.swift "$out/Branchview.iconset"
iconutil -c icns "$out/Branchview.iconset" -o "$app/Contents/Resources/Branchview.icns"
licenses="$app/Contents/Resources/Licenses"
mkdir -p "$licenses"
cp "$(python -c 'import sysconfig; print(sysconfig.get_path("stdlib"))')/LICENSE.txt" "$licenses/Python.txt"
cp "$(python -c 'import sysconfig; print(sysconfig.get_path("purelib"))')"/pyinstaller-*.dist-info/licenses/COPYING.txt "$licenses/PyInstaller.txt"
cp branchview "$app/Contents/Resources/branchview"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
ln -s /Applications "$out/image/Applications"
cp macos/ReadMe.txt "$out/image/"
dmg="$out/Branchview-$version-macOS-arm64.dmg"
hdiutil create -quiet -volname Branchview -srcfolder "$out/image" -fs HFS+ -format UDZO "$dmg"
hdiutil verify -quiet "$dmg"
echo "$dmg"
