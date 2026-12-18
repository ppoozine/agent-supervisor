#!/bin/bash
# Called from the repo root with a new, empty staging directory.
set -euo pipefail
tmp=$1
[[ -d "$tmp" && ! -e "$tmp/runtime" && ! -e "$tmp/wheels" ]] || exit 1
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
if [[ "${2:-}" == "--example" ]]; then
    uv build --wheel --out-dir "$tmp/wheels" examples/example-adapter
fi
uv pip install --python "$python" --target "$site" --no-deps "$tmp"/wheels/*.whl
# Use a fresh frontend build without overwriting the developer's installed board.
(cd web && npm run build -- --outDir "$site/agent_supervisor/web_dist")
