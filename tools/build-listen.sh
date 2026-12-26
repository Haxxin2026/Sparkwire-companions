#!/usr/bin/env bash
# Builds Goo's ears (desktop/native/goo-listen.swift) as one universal binary at desktop/bin/goo-listen.
# macOS only (needs Xcode's command line tools). CI runs this before packaging; locally: bash tools/build-listen.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(uname)" = "Darwin" ] || { echo "build-listen: macOS only, skipped"; exit 0; }
mkdir -p desktop/bin build/listen
SRC=desktop/native/goo-listen.swift
for arch in arm64 x86_64; do
  swiftc -O -target "$arch-apple-macos12" -framework AVFoundation -framework Speech "$SRC" -o "build/listen/goo-listen-$arch"
done
lipo -create build/listen/goo-listen-arm64 build/listen/goo-listen-x86_64 -output desktop/bin/goo-listen
chmod 755 desktop/bin/goo-listen
lipo -archs desktop/bin/goo-listen
