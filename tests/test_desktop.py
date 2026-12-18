"""Desktop startup using temporary ports, a fake agent, and no GitHub account."""

import asyncio
import os
import socket
import sys
from pathlib import Path

import httpx
import pytest

from agent_supervisor import desktop
from agent_supervisor.config import Config
from agent_supervisor.recovery import InstanceLock
from tests.test_daemon import free_port

# Run the production stdin / stdout protocol in a separate interpreter. The
# access log from the readiness GET must not reach the host's control channel.
LAUNCH = """
import sys
from pathlib import Path
from agent_supervisor import desktop
from tests.fake_adapter import FakeAdapter
from tests.test_stages import FakeGitHub

desktop.load_adapters = lambda: {"test": FakeAdapter([])}
desktop.GitHub = FakeGitHub
desktop.daemon.WEB_DIST = Path(sys.argv[1])
if sys.platform != "darwin":
    desktop._listens = lambda pid, port: True
desktop.main()
"""


def test_finder_path_ignores_relative_entries_and_ambiguous_nvm(tmp_path: Path) -> None:
    """Finder can use one Node installation without executing shell profiles."""
    base = tmp_path / ".nvm/versions/node"
    (base / "v22/bin").mkdir(parents=True)
    paths = desktop._finder_path(tmp_path, "/custom:.:/custom::relative").split(":")
    assert paths[0] == "/custom" and paths.count("/custom") == 1
    assert all(Path(p).is_absolute() for p in paths)
    assert str(base / "v22/bin") in paths
    assert "/opt/homebrew/bin" in paths
    (base / "v24/bin").mkdir(parents=True)
    assert ".nvm" not in desktop._finder_path(tmp_path, "")


def test_rejects_unrelated_listener_and_stale_lock(tmp_path: Path) -> None:
    """A stale PID file and an occupied port must not authorize a connection."""
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        config = Config(data_dir=tmp_path, api_port=listener.getsockname()[1])
        InstanceLock.acquire(config.lock_path).release()
        assert desktop._owner(config.lock_path) is None
        with pytest.raises(RuntimeError, match="Another application"):
            desktop._ready(config, b"board")


def test_rejects_listener_owned_by_another_process(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A lock without a matching listener is insufficient."""
    monkeypatch.setattr(desktop, "_listens", lambda pid, port: False)
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        config = Config(data_dir=tmp_path, api_port=listener.getsockname()[1])
        lock = InstanceLock.acquire(config.lock_path)
        try:
            with pytest.raises(RuntimeError, match="Another application"):
                desktop._ready(config, b"board")
        finally:
            lock.release()


async def launch(home: Path, board: Path) -> asyncio.subprocess.Process:
    """Start a test host's child with an isolated home directory."""
    return await asyncio.create_subprocess_exec(
        sys.executable,
        "-c",
        LAUNCH,
        str(board),
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        env={"HOME": str(home), "PATH": "/usr/bin:/bin"},
    )


async def test_host_ownership_and_board_compatibility(tmp_path: Path) -> None:
    """Attach without a second daemon, reject a different board, stop only on owner EOF."""
    port = free_port()
    data = tmp_path / ".agent-supervisor"
    data.mkdir()
    (data / "config.toml").write_text(f"api_port = {port}\n")
    (tmp_path / "index.html").write_text("board")
    other = tmp_path / "different"
    other.mkdir()
    (other / "index.html").write_text("older board")
    config = Config(data_dir=data)
    owner = await launch(tmp_path, tmp_path)
    assert owner.stdout and owner.stdin
    try:
        assert await asyncio.wait_for(owner.stdout.readline(), 30) == f"owned {port}\n".encode()
        assert InstanceLock.read_owner_pid(config.lock_path) == owner.pid
        attached = await launch(tmp_path, tmp_path)
        assert attached.stdout
        assert (
            await asyncio.wait_for(attached.stdout.readline(), 20) == f"attached {port}\n".encode()
        )
        assert await asyncio.wait_for(attached.wait(), 10) == 0
        incompatible = await launch(tmp_path, other)
        assert incompatible.stdout
        assert b"different board" in await asyncio.wait_for(incompatible.stdout.readline(), 20)
        assert await asyncio.wait_for(incompatible.wait(), 10) == 1
        async with httpx.AsyncClient(trust_env=False) as client:
            assert (await client.get(f"http://127.0.0.1:{port}/")).text == "board"
    finally:
        owner.stdin.close()
        await asyncio.wait_for(owner.wait(), 20)
    assert owner.returncode == 0
    assert desktop._owner(config.lock_path) is None


async def test_invalid_port_returns_an_actionable_error(tmp_path: Path) -> None:
    """An invalid configuration must fail before serving or creating a database."""
    data = tmp_path / ".agent-supervisor"
    data.mkdir()
    (data / "config.toml").write_text("api_port = 0\n")
    child = await launch(tmp_path, tmp_path)
    output, _ = await asyncio.wait_for(child.communicate(), 20)
    assert child.returncode == 1
    assert output.startswith(b"error Invalid api_port")
    assert not (data / "agent-supervisor.db").exists()


async def test_exit_during_startup_never_dispatches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Closing the app before readiness must not start a background poll."""
    (tmp_path / "index.html").write_text("board")
    config = Config(data_dir=tmp_path / "data", api_port=free_port())
    closed = asyncio.Event()
    closed.set()
    monkeypatch.setattr(desktop.daemon, "WEB_DIST", tmp_path)
    await desktop._run(config, closed, lambda _: pytest.fail("unexpected startup"))
    assert not config.db_path.exists()


def test_host_exits_before_startup_report() -> None:
    """Losing the host must not turn a startup report into another write on a dead pipe."""
    reader, writer = os.pipe()
    os.close(reader)
    try:
        desktop._report(writer, "owned 8765")
        desktop._report(writer, "error Startup timed out.")
    finally:
        os.close(writer)
