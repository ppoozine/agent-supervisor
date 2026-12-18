"""macOS desktop sidecar. Only the owning app's pipe can stop a desktop daemon."""

import asyncio
import contextlib
import fcntl
import logging
import os
import subprocess
import sys
from collections.abc import Callable
from http.client import HTTPConnection, HTTPException
from pathlib import Path

from agent_supervisor import daemon
from agent_supervisor.adapters.loading import load_adapters
from agent_supervisor.config import Config, load_config
from agent_supervisor.github import GitHub
from agent_supervisor.recovery import InstanceLock, SystemProcessTable

STARTUP_SECONDS = 90


def _finder_path(home: Path, inherited: str) -> str:
    """Keep explicit PATH entries first and cover common GUI launch environments."""
    paths = [p for p in inherited.split(os.pathsep) if os.path.isabs(p)]
    paths.extend(["/opt/homebrew/bin", "/usr/local/bin", str(home / ".local/bin")])
    # Do not source interactive shell profiles or guess between multiple Node installs.
    node = list((home / ".nvm/versions/node").glob("v*/bin"))
    if len(node) == 1:
        paths.append(str(node[0]))
    paths.extend(["/usr/bin", "/bin", "/usr/sbin", "/sbin"])
    return os.pathsep.join(dict.fromkeys(paths))


def _owner(path: Path) -> int | None:
    """A stale PID after a clean exit is not proof of a running instance."""
    try:
        with path.open() as file:
            try:
                fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return InstanceLock.read_owner_pid(path)
    except FileNotFoundError:
        pass
    return None


def _listens(pid: int, port: int) -> bool:
    """Check the listener against the daemon lock, without relying on a page title."""
    result = subprocess.run(
        ["/usr/sbin/lsof", "-nP", "-a", "-p", str(pid), f"-iTCP:{port}", "-sTCP:LISTEN", "-Fn"],
        capture_output=True,
        text=True,
        timeout=5,
        check=False,
    )
    return result.returncode == 0 and f"n{daemon.HOST}:{port}" in result.stdout.splitlines()


def _ready(config: Config, expected: bytes) -> bool:
    connection = HTTPConnection(daemon.HOST, config.api_port, timeout=2)
    try:
        connection.connect()
        owner = _owner(config.lock_path)
        if owner is None or owner <= 0 or not _listens(owner, config.api_port):
            raise RuntimeError("Another application is using the configured port.")
        connection.request("GET", "/")
        page = connection.getresponse()
        if page.status != 200 or page.read(len(expected) + 1) != expected:
            raise RuntimeError("The running daemon serves a different board. Check its version.")
        return True
    except ConnectionRefusedError:
        return False
    finally:
        connection.close()


async def _run(
    config: Config, quit_requested: asyncio.Event, report: Callable[[str], None]
) -> None:
    if type(config.api_port) is not int or not 1 <= config.api_port <= 65535:
        raise ValueError("Invalid api_port in config.toml.")
    page = (daemon.WEB_DIST / "index.html").read_bytes()
    if await asyncio.to_thread(_ready, config, page):
        report(f"attached {config.api_port}")
        return

    if quit_requested.is_set():
        return
    serving = asyncio.create_task(
        daemon.serve(
            config, load_adapters(), SystemProcessTable(), GitHub(), quit_requested=quit_requested
        )
    )
    try:
        async with asyncio.timeout(STARTUP_SECONDS):
            while not quit_requested.is_set():
                if serving.done() and serving.result() != daemon.EXIT_ALREADY_RUNNING:
                    raise RuntimeError("The local service stopped during startup.")
                if await asyncio.to_thread(_ready, config, page):
                    owned = _owner(config.lock_path) == os.getpid()
                    mode = "owned" if owned else "attached"
                    report(f"{mode} {config.api_port}")
                    break
                await asyncio.sleep(0.2)
        await serving
    finally:
        if not serving.done():
            quit_requested.set()
            await serving


async def _watch_parent(fd: int, report: Callable[[str], None]) -> None:
    # The host holds the only write end. Even an abnormal app exit closes it.
    loop = asyncio.get_running_loop()
    finished = asyncio.Event()

    def shutdown() -> None:
        loop.remove_reader(fd)
        finished.set()

    loop.add_reader(fd, shutdown)
    try:
        await _run(load_config(), finished, report)
    finally:
        loop.remove_reader(fd)


def _report(fd: int, line: str) -> None:
    # The host can exit between the readiness check and this write. Its stdin
    # pipe signals shutdown independently. Never buffer a retry for interpreter exit.
    with contextlib.suppress(BrokenPipeError):
        os.write(fd, (line + "\n").encode())


def main() -> None:
    """Run under the desktop host, reporting only a fixed startup protocol on stdout."""
    os.environ["PATH"] = _finder_path(Path.home(), os.environ.get("PATH", ""))
    try:
        # Uvicorn uses stdout for access logs. The host expects a single protocol line.
        channel = sys.stdout.fileno()
        with contextlib.redirect_stdout(sys.stderr):
            asyncio.run(_watch_parent(sys.stdin.fileno(), lambda line: _report(channel, line)))
    except (
        OSError,
        ValueError,
        RuntimeError,
        TypeError,
        HTTPException,
        subprocess.SubprocessError,
    ) as error:
        logging.exception("Desktop startup failed")
        detail = str(error).splitlines()[0] if str(error) else "Startup timed out."
        _report(sys.stdout.fileno(), f"error {detail}")
        sys.exit(1)


if __name__ == "__main__":
    main()
