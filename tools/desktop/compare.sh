#!/bin/bash
# Build two disposable runtimes, relocate them, and check them from outside the repo.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
tmp=$(cd "$tmp" && pwd -P)
probe=$root/tools/desktop/probe.py
version=$(uv run --locked python -c 'import platform; print(platform.python_version())')
uv python install --no-bin --install-dir "$tmp/python" "$version"
mv "$tmp/python/cpython-$version-"* "$tmp/runtime"
python="$tmp/runtime/bin/python3"
site=$("$python" -I -c 'import sysconfig; print(sysconfig.get_path("purelib"))')
# Never install or clear an output directory outside the disposable interpreter.
[[ "$site" == "$tmp/runtime/"* ]] || exit 1
uv export --locked --no-dev --no-emit-project -o "$tmp/requirements.txt" >/dev/null
uv pip install --python "$python" --target "$site" --require-hashes -r "$tmp/requirements.txt"
uv build --wheel --out-dir "$tmp/wheels"
uv build --wheel --out-dir "$tmp/wheels" examples/example-adapter
uv pip install --python "$python" --target "$site" --no-deps "$tmp"/wheels/*.whl
# Use a fresh frontend build without overwriting the developer's installed board.
(cd web && npm run build -- --outDir "$site/agent_supervisor/web_dist")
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
