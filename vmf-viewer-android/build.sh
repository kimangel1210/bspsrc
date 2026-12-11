#!/usr/bin/env bash
# Builds VmfViewer.apk (WebView + three.js map viewer) without Gradle.
# Needs (Ubuntu/Debian): apt install android-sdk-build-tools android-sdk-platform-23 apksigner zipalign
# plus a JDK (8 or newer).
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_SDK:-/usr/lib/android-sdk}
JAR=$SDK/platforms/android-23/android.jar
BT=$SDK/build-tools/debian
# dx left Ubuntu after 22.04: point DX at a dx wrapper (dalvik-exchange jar) if $BT/dx is missing
DX=${DX:-$BT/dx}

rm -rf build && mkdir -p build/classes

echo "== resources"
"$BT/aapt" package -f -M AndroidManifest.xml -S res -A assets -I "$JAR" \
  -0 vmfz -F build/unaligned.apk

echo "== java"
javac --release 8 -Xlint:-options -classpath "$JAR" -d build/classes \
  src/com/kimangel/vmfviewer/MainActivity.java
"$DX" --dex --min-sdk-version=24 --output=build/classes.dex build/classes
(cd build && "$BT/aapt" add unaligned.apk classes.dex >/dev/null)

echo "== align and sign"
zipalign -f -p 4 build/unaligned.apk build/aligned.apk
KS=${KEYSTORE:-debug.keystore}
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias debug \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=VMF Viewer Debug" >/dev/null 2>&1
fi
apksigner sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias debug --out VmfViewer.apk build/aligned.apk
apksigner verify --verbose VmfViewer.apk | head -4
echo "done: vmf-viewer-android/VmfViewer.apk"
