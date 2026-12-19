"""Opt-in macOS smoke test for a trusted, locally built preview archive."""

import asyncio
import hashlib
import os
import re
import subprocess
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
from websockets.asyncio.client import connect

from agent_supervisor.desktop import _listens, _owner
from tests.test_daemon import free_port
from tests.test_shell import wait_until_gone
from tests.test_shell_api import read_until

CODEX = """#!/bin/sh
case "$1" in
    --version) echo 'codex-cli 1.0'; exit ;;
    login) echo 'Logged in using ChatGPT'; exit ;;
    exec) cat >/dev/null ;;
    *) exit 1 ;;
esac
echo "$$" >> "$HOME/calls"
echo '{"type":"thread.started","thread_id":"offline"}'
if [ "$2" = resume ]; then
    echo unfinished > pending.txt
    exec sleep 90
fi
echo done > result.txt
echo '{"type":"turn.completed","usage":{"input_tokens":3,"output_tokens":1}}'
"""

GH = """#!/bin/sh
pr='{"number":42,"state":"OPEN","headRefOid":"abc","url":"https://example.invalid/pull/42"}'
case "$1 $2" in
    "--version ") echo 'gh version 2.0' ;;
    "auth status") echo '{"hosts":{"github.com":[{"active":true,"state":"success"}]}}' ;;
    "pr create") echo created >> "$HOME/published" ;;
    "pr list") if test -e "$HOME/published"; then echo "[$pr]"; else echo '[]'; fi ;;
    "pr view") echo "$pr"; touch "$HOME/polled" ;;
    api*) echo '[]' ;;
    *) exit 1 ;;
esac
"""


def _prepare(home: Path, port: int) -> dict[str, str]:
    tools = home / "bin"
    tools.mkdir()
    for name, script in {"gh": GH, "codex": CODEX, "claude": "#!/bin/sh\nexit 1\n"}.items():
        path = tools / name
        path.write_text(script)
        path.chmod(0o700)
    env = {
        "HOME": str(home),
        "PATH": f"{tools}:/usr/bin:/bin",
        "SHELL": "/bin/sh",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_ALLOW_PROTOCOL": "file",
    }
    data = home / ".agent-supervisor"
    data.mkdir()
    (data / "config.toml").write_text(
        f"api_port = {port}\nnotify_needs_you = false\npoll_interval_seconds = 1.0\n"
    )
    repo = home / "repo"
    repo.mkdir()
    for args in [
        ["init", "--bare", "-b", "main", "../remote.git"],
        ["init", "-b", "main"],
        ["config", "user.name", "Preview"],
        ["config", "user.email", "preview@example.invalid"],
        ["commit", "--allow-empty", "-m", "Initial"],
        ["remote", "add", "origin", str(home / "remote.git")],
        ["push", "-u", "origin", "main"],
    ]:
        subprocess.run(["git", *args], cwd=repo, env=env, check=True)
    return env


@asynccontextmanager
async def _launch(home: Path, env: dict[str, str], port: int) -> AsyncIterator[httpx.AsyncClient]:
    binary = home / "Agent Supervisor.app/Contents/MacOS/agent-supervisor-desktop"
    log = home / "host.log"
    with log.open("wb") as output:
        host = await asyncio.create_subprocess_exec(binary, cwd=home, env=env, stderr=output)
    daemon = None
    try:
        async with asyncio.timeout(45):
            while True:
                assert host.returncode is None
                daemon = _owner(home / ".agent-supervisor/daemon.lock")
                # Only the webview subscribes to the board stream in this test.
                connected = b'"GET /api/stream HTTP/1.1" 200' in log.read_bytes()
                if daemon and connected and await asyncio.to_thread(_listens, daemon, port):
                    break
                await asyncio.sleep(0.1)
        origin = f"http://127.0.0.1:{port}"
        async with httpx.AsyncClient(
            base_url=origin, headers={"Origin": origin}, trust_env=False
        ) as client:
            # Check the webview's navigation before making our own HTTP probes.
            requests = log.read_text(errors="replace")
            assert re.search(r'"GET /\?launch=\d+ HTTP/1.1" 200', requests)
            page = (await client.get("/")).raise_for_status()
            assert page.headers["cache-control"] == "no-store"
            entry = re.search(r'src="(/assets/index-[\w-]+\.js)"', page.text)
            assert entry, "Missing desktop UI entry point"
            # On reopen WebKit can revalidate the same content-hashed script.
            assert any(f'"GET {entry[1]} HTTP/1.1" {code}' in requests for code in (200, 304))
            bundle = (await client.get(entry[1])).raise_for_status()
            assert "Agent Terminal" in bundle.text, "Outdated desktop UI"
            assert "Agent instruction" in bundle.text and "Managed session" in bundle.text
            assert "Color scheme" in bundle.text and "UI build" in bundle.text
            yield client
    except Exception:
        print(log.read_text(errors="replace"))
        raise
    finally:
        if host.returncode is None:
            host.kill()
        await host.wait()
        if daemon:
            await wait_until_gone(daemon, timeout=20)
    assert b"Traceback" not in log.read_bytes(), log.read_text(errors="replace")


def test_install() -> None:
    """Install a preview, publish locally, kill its host with live jobs, then reopen."""
    with TemporaryDirectory(prefix="Preview Home ") as directory:
        _install(Path(directory).resolve())


def _install(home: Path) -> None:
    archive = Path(os.environ["AGSV_ARCHIVE"]).resolve(strict=True)
    port = free_port()
    env = _prepare(home, port)
    start = time.monotonic()
    with archive.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    assert archive.with_suffix(".zip.sha256").read_text() == f"{digest}  {archive.name}\n"
    subprocess.run(["ditto", "-x", "-k", archive, home], check=True)
    app = home / "Agent Supervisor.app"
    subprocess.run(["codesign", "--verify", "--strict", app], check=True)
    # Prevent the SDK readiness probe from reading the login keychain. Only alter this test copy.
    (cli,) = app.glob(
        "Contents/Resources/runtime/lib/python*/site-packages/claude_agent_sdk/_bundled/claude"
    )
    cli.unlink()
    asyncio.run(_exercise(home, env, port, start))


async def _exercise(home: Path, env: dict[str, str], port: int, start: float) -> None:
    async with _launch(home, env, port) as client:
        assert (await client.get("/api/projects")).json() == []
        project = await client.post(
            "/api/projects",
            json={
                "repo_path": str(home / "repo"),
                "github_repo": "offline/demo",
                "default_branch": "main",
            },
        )
        task = await client.post(
            "/api/tasks",
            json={
                "project_id": project.raise_for_status().json()["id"],
                "agent_type": "codex",
                "prompt": "preview",
            },
        )
        url = f"/api/tasks/{task.raise_for_status().json()['id']}"
        async with asyncio.timeout(30):
            while (detail := (await client.get(url)).json())["has_open_run"]:  # noqa: ASYNC110
                await asyncio.sleep(0.1)
        assert detail["pr_number"] == 42, detail
        print(f"Verified archive to simulated PR in {time.monotonic() - start:.1f}s")
        tree = Path(detail["worktree_path"])
        assert tree.is_relative_to(home)
        result = await asyncio.to_thread(
            subprocess.check_output,
            ["git", "show", f"{detail['branch']}:result.txt"],
            cwd=home / "remote.git",
            env=env,
        )
        assert result == b"done\n"
        terminals = url + "/terminals"
        pids = []
        for _ in range(2):
            terminal = (
                (await client.post(terminals + "?prefer_default=true")).raise_for_status().json()
            )
            async with connect(
                f"ws://127.0.0.1:{port}{terminals}/{terminal['id']}",
                origin=f"http://127.0.0.1:{port}",
                proxy=None,
            ) as ws:
                await ws.send(b'echo ran >> "$HOME/commands"; echo pid-$$\n')
                output = await read_until(ws, r"pid-\d+")
                pids.append(int(re.findall(r"pid-(\d+)", output)[-1]))
        assert len(set(pids)) == 2
        (await client.post(url + "/messages", json={"text": "continue"})).raise_for_status()
        async with asyncio.timeout(15):
            while not (tree / "pending.txt").exists():  # noqa: ASYNC110
                await asyncio.sleep(0.1)
        calls = (home / "calls").read_text().splitlines()
        assert len(calls) == 2
        assert (await client.get(url)).json()["has_open_run"]
    for pid in [*pids, int(calls[-1])]:
        await wait_until_gone(pid)
    (home / "polled").unlink(missing_ok=True)
    async with _launch(home, env, port) as client:
        async with asyncio.timeout(10):
            while not (home / "polled").exists():  # noqa: ASYNC110
                await asyncio.sleep(0.1)
        assert (await client.get(terminals)).json() == []
        final = (await client.get(url)).json()
        assert [r["exit_status"] for r in final["runs"]] == ["success", "interrupted"]
        assert final["column"] == "Needs you" and final["label"] == "Interrupted"
        assert final["pr_number"] == 42 and not final["has_open_run"]
        assert (tree / "pending.txt").read_text() == "unfinished\n"
        assert (home / "calls").read_text().splitlines() == calls
        assert (home / "commands").read_text().splitlines() == ["ran", "ran"]
        assert (home / "published").read_text().splitlines() == ["created"]
