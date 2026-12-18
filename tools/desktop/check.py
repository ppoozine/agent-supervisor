"""Exercise relocated sidecars built by compare.sh against a disposable task."""

import asyncio
import json
import os
import re
import subprocess
from pathlib import Path

import httpx
import pytest
from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus

from agent_supervisor import db
from agent_supervisor.config import Config
from agent_supervisor.enums import ExitStatus
from agent_supervisor.recovery import InstanceLock
from tests.test_daemon import free_port
from tests.test_shell import wait_until_gone
from tests.test_shell_api import read_until


@pytest.mark.parametrize("kind", ["runtime", "frozen"])
async def test_bundle(kind: str, tmp_path: Path) -> None:
    """Check recovery, board assets, origin checks, PTY job control and shutdown."""
    root = Path(os.environ["AGSV_PROBE_DIR"]) / kind
    command = (
        [root / "frozen"] if kind == "frozen" else [root / "bin/python3", "-I", root / "probe.py"]
    )
    env = {"HOME": str(tmp_path), "PATH": "/usr/bin:/bin", "SHELL": "/bin/sh"}
    config = Config(data_dir=tmp_path, api_port=free_port())
    origin = f"http://127.0.0.1:{config.api_port}"
    cwd = tmp_path / "task with spaces"
    cwd.mkdir()
    conn = await db.connect(config.db_path)
    try:
        await db.init_schema(conn)
        project = await db.upsert_project(conn, str(tmp_path))
        task, run = await db.create_task_with_initial_run(
            conn,
            project_id=project.id,
            title="probe",
            prompt="probe",
            agent_type="example",
            model=None,
            worktree_path=str(cwd),
        )
    finally:
        await conn.close()

    async def start() -> asyncio.subprocess.Process:
        return await asyncio.create_subprocess_exec(
            *command, str(config.api_port), cwd=tmp_path, env=env
        )

    process = await start()
    try:
        async with httpx.AsyncClient(base_url=origin, trust_env=False) as client:
            async with asyncio.timeout(30):
                while True:
                    assert process.returncode is None
                    try:
                        page = await client.get("/")
                        break
                    except httpx.ConnectError:
                        await asyncio.sleep(0.1)
            assert InstanceLock.read_owner_pid(config.lock_path) == process.pid
            assets = re.findall(r'"/assets/([^"]+)"', page.text)
            assert assets
            for asset in assets:
                assert (await client.get("/assets/" + asset)).status_code == 200
            assert [a["agent_type"] for a in (await client.get("/api/agents")).json()] == [
                "example"
            ]
        other = await start()
        try:
            assert await asyncio.wait_for(other.wait(), 20) == 2
        finally:
            if other.returncode is None:
                other.kill()
                await other.wait()
        url = f"ws://127.0.0.1:{config.api_port}/api/tasks/{task.id}/shell"
        with pytest.raises(InvalidStatus) as error:
            async with connect(url, origin="http://localhost:1", proxy=None):
                pytest.fail("cross-origin shell accepted")
        assert error.value.response.status_code == 403
        async with connect(url, origin=origin, proxy=None) as ws:
            await ws.send(json.dumps({"type": "resize", "rows": 37, "cols": 91}))
            await ws.send(b"pwd; stty size; echo pid-$$\n")
            output = await read_until(ws, r"pid-\d+")
            assert str(cwd.resolve()) in output and "37 91" in output
            pid = int(re.findall(r"pid-(\d+)", output)[-1])
            await ws.send(b"sh -c 'echo ready-$((1+1)); exec sleep 30'\n")
            await read_until(ws, "ready-2")
            await ws.send(b"\x03")
            await ws.send(b"echo alive-$((2+2))\n")
            await read_until(ws, "alive-4")
        os.kill(pid, 0)  # Disconnecting must leave the shell alive until shutdown.
    finally:
        if process.returncode is None:
            process.terminate()
            try:
                await asyncio.wait_for(process.wait(), 15)
            except TimeoutError:
                process.kill()
                await process.wait()
                raise
    assert process.returncode == 0
    await wait_until_gone(pid)
    conn = await db.connect(config.db_path)
    try:
        assert (await db.get_run(conn, run.id)).exit_status == ExitStatus.INTERRUPTED
    finally:
        await conn.close()


def test_frozen_launcher_rejects_python(tmp_path: Path) -> None:
    """The PTY shim must not run arbitrary Python source."""
    executable = Path(os.environ["AGSV_PROBE_DIR"]) / "frozen" / "frozen"
    result = subprocess.run(
        [executable, "-c", "raise SystemExit(42)", "/bin/sh"],
        cwd=tmp_path,
        env={"HOME": str(tmp_path), "PATH": "/usr/bin:/bin"},
        timeout=15,
        check=False,
    )
    assert result.returncode == 2
