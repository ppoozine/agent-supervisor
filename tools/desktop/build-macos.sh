#!/bin/bash
# Local arm64 build. Ad hoc signing is for running this copy on the build machine.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ $(uname -s) != Darwin || $(uname -m) != arm64 ]]; then
    echo 'Build on Apple Silicon macOS.' >&2
    exit 1
fi
if [[ $# -gt 1 || ( $# -eq 1 && $1 != --archive ) ]]; then
    echo "Usage: $0 [--archive]" >&2
    exit 2
fi
mkdir -p dist
tmp=$(mktemp -d "$PWD/dist/stage.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
name="Agent Supervisor.app"
bundle="$tmp/$name/Contents"
mkdir -p "$bundle/MacOS" "$bundle/Resources"
cargo build --locked --release --manifest-path desktop/Cargo.toml --target-dir desktop/target
cp desktop/target/release/agent-supervisor-desktop "$bundle/MacOS/"
bash tools/desktop/runtime.sh "$tmp"
mv "$tmp/runtime" "$bundle/Resources/runtime"
cp desktop/Info.plist "$bundle/"
plutil -replace CFBundleShortVersionString -string "$(uv version --short)" "$bundle/Info.plist"
icons="$tmp/Agent.iconset"
mkdir "$icons"
for size in 16 32 128 256 512; do
    sips -z "$size" "$size" desktop/icons/icon.png --out "$icons/icon_${size}x${size}.png" >/dev/null
    double=$((size * 2))
    sips -z "$double" "$double" desktop/icons/icon.png --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$bundle/Resources/Agent.icns"
codesign --force --sign - "$tmp/$name"
codesign --verify --strict "$tmp/$name"
if [[ ${1:-} == --archive ]]; then
    archive=Agent-Supervisor-macOS-arm64.zip
    (
        cd "$tmp"
        ditto -c -k --sequesterRsrc --keepParent "$name" "$archive"
        shasum -a 256 "$archive" > "$archive.sha256"
    )
    output=$(mktemp -d "$PWD/dist/preview.XXXXXX")
    mv "$tmp/$archive" "$tmp/$archive.sha256" "$output/"
    echo "Built $output/$archive"
    exit 0
fi
if [[ -e "dist/$name" ]]; then
    mv "dist/$name" "$tmp/previous.app"
fi
mv "$tmp/$name" dist/
echo "Built $PWD/dist/$name"
