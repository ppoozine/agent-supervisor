#!/bin/bash
# Build two disposable runtimes, relocate them, and check them from outside the repo.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
tmp=$(cd "$tmp" && pwd -P)
probe=$root/tools/desktop/probe.py
bash tools/desktop/runtime.sh "$tmp" --example
python="$tmp/runtime/bin/python3"
site=$("$python" -I -c 'import sysconfig; print(sysconfig.get_path("purelib"))')
cp "$probe" "$tmp/runtime/probe.py"

uv venv --python "$python" --system-site-packages "$tmp/builder"
uv pip install --python "$tmp/builder/bin/python" pyinstaller==6.22.3
(
    cd "$tmp"
    "$tmp/builder/bin/python" -m PyInstaller --onedir --log-level WARN --name frozen \
        --additional-hooks-dir "$root/tools/desktop" \
        --add-data "$site/agent_supervisor/web_dist:agent_supervisor/web_dist" \
        --add-data "$site/claude_agent_sdk/_bundled:claude_agent_sdk/_bundled" \
        "$probe"
)
mkdir "$tmp/Relocated bundles"
mv "$tmp/runtime" "$tmp/dist/frozen" "$tmp/Relocated bundles/"
du -sh "$tmp/Relocated bundles/"*
AGSV_PROBE_DIR="$tmp/Relocated bundles" uv run --locked python -m pytest -v --basetemp "$tmp/tests" tools/desktop/check.py
