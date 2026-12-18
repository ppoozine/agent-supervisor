"""A terminal in a task's worktree, for the person to run commands in (decision 173).

The shell never controls the agent: it does not write to the agent's session or go through an
adapter. Each terminal keeps running while nobody is watching, so the page
can reconnect and see recent output. It ends on Restart, when the task is archived, when the
daemon stops, or when the shell exits by itself.

The shell runs in a pseudo-terminal whose slave side is its controlling terminal, so Ctrl-C and
job control work. Making it the controlling terminal needs `login_tty()` in the child; a short
Python launcher does that and then execs the shell, instead of `preexec_fn`, which the
`subprocess` docs call unsafe in a process with threads.
"""

import asyncio
import contextlib
import errno
import fcntl
import logging
import os
import pty
import signal
import struct
import sys
import termios
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

logger = logging.getLogger(__name__)

SCROLLBACK_BYTES = 256 * 1024
READ_CHUNK_BYTES = 64 * 1024
DEFAULT_SIZE = (24, 80)
# A page that falls this many chunks behind is dropped; it reconnects and gets the scrollback.
LISTENER_BACKLOG = 512
# After a hangup, how long the shell gets to exit before it is killed.
HANGUP_GRACE_SECONDS = 2.0
DEFAULT_SHELL = "/bin/sh"

# Run in the child: make the pty (stdin) the controlling terminal of a new session, then become
# the shell.
_LAUNCHER = "import os, sys; os.login_tty(0); os.execvp(sys.argv[1], sys.argv[1:])"


class ShellClosedError(RuntimeError):
    """The shell has ended; nothing more can be written to it."""


@dataclass(frozen=True)
class Closed:
    """End of a stream: exited, restarted, closed, archived, shutdown."""

    reason: str
    exit_code: int | None


@dataclass(frozen=True)
class Lagged:
    """Sent instead of output to a listener that fell too far behind; it has been dropped."""


Listener = asyncio.Queue[bytes | Closed | Lagged]


def default_shell() -> str:
    """The user's login shell from `$SHELL`, or `/bin/sh`."""
    return os.environ.get("SHELL") or DEFAULT_SHELL


class Shell:
    """One shell process on a pty: output fans out to listeners and is kept as scrollback."""

    def __init__(self, process: asyncio.subprocess.Process, master_fd: int, name: str) -> None:
        self.name = name
        self._process = process
        self._master = master_fd
        self._loop = asyncio.get_running_loop()
        self._scrollback = bytearray()
        self._listeners: set[Listener] = set()
        self._pending = bytearray()  # input not yet accepted by the pty
        self._closed: Closed | None = None
        self._exit_task: asyncio.Task[None] | None = None
        self.ended = asyncio.Event()
        os.set_blocking(master_fd, False)
        self._loop.add_reader(master_fd, self._on_readable)
        # The pty only reaches end-of-file when nothing holds it any more; a background job the
        # shell left behind keeps it open, so also watch the shell process itself.
        self._watcher = self._loop.create_task(self._watch_process())

    @classmethod
    async def start(
        cls,
        cwd: Path,
        *,
        command: str | None = None,
        env: Mapping[str, str] | None = None,
        size: tuple[int, int] = DEFAULT_SIZE,
    ) -> "Shell":
        """Start `command` (default: the user's shell) in `cwd` on a new pty."""
        program = command or default_shell()
        master, slave = pty.openpty()
        try:
            _set_size(master, *size)
            shell_env = {**os.environ, **(env or {}), "TERM": "xterm-256color"}
            process = await asyncio.create_subprocess_exec(
                sys.executable,
                "-c",
                _LAUNCHER,
                program,
                cwd=cwd,
                env=shell_env,
                stdin=slave,
                stdout=slave,
                stderr=slave,
            )
        except BaseException:
            os.close(master)
            raise
        finally:
            os.close(slave)
        return cls(process, master, Path(program).name)

    @property
    def pid(self) -> int:
        """Process id of the shell, which is also its session and process group id."""
        return self._process.pid

    @property
    def scrollback(self) -> bytes:
        """The most recent output, for a page that connects late."""
        return bytes(self._scrollback)

    def subscribe(self) -> Listener:
        """Receive output from now on; a `Closed` item ends the stream."""
        listener: Listener = asyncio.Queue(LISTENER_BACKLOG)
        if self._closed is not None:
            listener.put_nowait(self._closed)
        else:
            self._listeners.add(listener)
        return listener

    def unsubscribe(self, listener: Listener) -> None:
        """Stop receiving output; the shell keeps running."""
        self._listeners.discard(listener)

    def write(self, data: bytes) -> None:
        """Send keystrokes or pasted text. Never blocks: what the pty cannot take yet waits."""
        if self._closed is not None:
            raise ShellClosedError("the shell has ended")
        if not self._pending:
            written = self._try_write(data)
            data = data[written:]
            if not data:
                return
            self._loop.add_writer(self._master, self._flush_pending)
        self._pending += data

    def resize(self, rows: int, cols: int) -> None:
        """Change the terminal size; the kernel tells the foreground job with SIGWINCH."""
        if self._closed is None:
            _set_size(self._master, rows, cols)

    async def close(self, reason: str) -> None:
        """End the shell and everything in its foreground: hang up, then kill if needed."""
        if self._closed is None:
            # A hangup goes to the shell, which passes it on to its jobs; closing the pty then
            # hangs up the terminal, which reaches whatever job is in the foreground.
            _signal_group(self.pid, signal.SIGHUP)
            self._finish(reason)
        try:
            await asyncio.wait_for(self._process.wait(), HANGUP_GRACE_SECONDS)
        except TimeoutError:
            _signal_group(self.pid, signal.SIGKILL)
            await self._process.wait()
        self.ended.set()

    def _on_readable(self) -> None:
        try:
            data = os.read(self._master, READ_CHUNK_BYTES)
        except BlockingIOError:
            return
        except OSError as error:
            # EIO: every process holding the slave side has gone, i.e. the shell exited.
            if error.errno != errno.EIO:
                logger.warning("reading the shell's terminal failed: %s", error)
            data = b""
        if not data:
            if self._exit_task is None:
                self._exit_task = self._loop.create_task(self._exited())
            return
        self._scrollback += data
        if len(self._scrollback) > SCROLLBACK_BYTES:
            del self._scrollback[: len(self._scrollback) - SCROLLBACK_BYTES]
        for listener in list(self._listeners):
            try:
                listener.put_nowait(data)
            except asyncio.QueueFull:
                self._drop(listener)

    def _drop(self, listener: Listener) -> None:
        """Stop feeding a listener that cannot keep up, so memory stays bounded."""
        self._listeners.discard(listener)
        # What it has not read is stale anyway: on reconnecting it gets the scrollback.
        while not listener.empty():
            listener.get_nowait()
        listener.put_nowait(Lagged())

    async def _watch_process(self) -> None:
        await self._process.wait()
        if self._exit_task is None:
            self._exit_task = asyncio.current_task()
            await self._exited()

    async def _exited(self) -> None:
        if self._closed is not None:
            return
        self._finish("exited")
        await self._process.wait()
        self._closed = Closed("exited", self._process.returncode)
        for listener in self._listeners:
            _put_last(listener, self._closed)
        self._listeners.clear()
        self.ended.set()

    def _finish(self, reason: str) -> None:
        """Stop reading and writing, close the pty and tell the listeners."""
        self._loop.remove_reader(self._master)
        if self._pending:
            self._loop.remove_writer(self._master)
            self._pending.clear()
        with contextlib.suppress(OSError):
            os.close(self._master)
        self._closed = Closed(reason, None)
        if reason != "exited":
            for listener in self._listeners:
                _put_last(listener, self._closed)
            self._listeners.clear()

    def _try_write(self, data: bytes) -> int:
        try:
            return os.write(self._master, data)
        except BlockingIOError:
            return 0

    def _flush_pending(self) -> None:
        written = self._try_write(bytes(self._pending))
        del self._pending[:written]
        if not self._pending:
            self._loop.remove_writer(self._master)


# Reserve one slot for the original /shell endpoint, even if opened last.
MAX_EXTRA_TERMINALS = 7


class TerminalUnavailableError(RuntimeError):
    """A new shell cannot start because the daemon is stopping or the task is full."""


class TerminalNotFoundError(LookupError):
    """There is no terminal with that ID in this task."""


@dataclass
class Terminal:
    """A task-local terminal that keeps its identity across explicit restarts."""

    id: str
    shell: Shell
    default: bool = False

    def describe(self) -> dict[str, str | bool]:
        """Public metadata, excluding process IDs, environment and terminal output."""
        return {
            "id": self.id,
            "default": self.default,
            "shell": self.shell.name,
            "state": "exited" if self.shell.ended.is_set() else "running",
        }


class ShellManager:
    """Own task terminals for the daemon lifetime, including the legacy default shell."""

    def __init__(self, start: Callable[..., Awaitable["Shell"]] | None = None) -> None:
        self._tasks: dict[int, dict[str, Terminal]] = {}
        self._locks: dict[int, asyncio.Lock] = {}
        self._start = start or Shell.start
        self._stopping = False

    def _lock_for(self, task_id: int) -> asyncio.Lock:
        return self._locks.setdefault(task_id, asyncio.Lock())

    def terminals(self, task_id: int) -> list[Terminal]:
        """Return terminals in creation order, including exited ones with recent output."""
        return list(self._tasks.get(task_id, {}).values())

    def lookup(self, task_id: int, terminal_id: str) -> Terminal:
        """Look up a terminal without starting or reviving a process."""
        try:
            return self._tasks[task_id][terminal_id]
        except KeyError:
            raise TerminalNotFoundError("terminal not found in this task") from None

    def _default(self, task_id: int) -> Terminal | None:
        return next((t for t in self.terminals(task_id) if t.default), None)

    async def _spawn(self, task_id: int, cwd: Path, size: tuple[int, int]) -> Shell:
        if self._stopping:
            raise TerminalUnavailableError("daemon is shutting down")
        shell = await self._start(cwd, size=size)
        logger.info("started a shell for task %s (pid %s)", task_id, shell.pid)
        return shell

    async def create(self, task_id: int, cwd: Path, *, prefer_default: bool = False) -> Terminal:
        """Start a separate shell, bounded even if previous shells have exited."""
        async with self._lock_for(task_id):
            default = prefer_default and self._default(task_id) is None
            if (
                not default
                and sum(not t.default for t in self.terminals(task_id)) >= MAX_EXTRA_TERMINALS
            ):
                raise TerminalUnavailableError("close a terminal before opening another")
            terminal = Terminal(
                uuid4().hex, await self._spawn(task_id, cwd, DEFAULT_SIZE), default=default
            )
            self._tasks.setdefault(task_id, {})[terminal.id] = terminal
            return terminal

    async def open(self, task_id: int, cwd: Path, size: tuple[int, int] = DEFAULT_SIZE) -> Shell:
        """Get or start the default shell for a legacy connection."""
        async with self._lock_for(task_id):
            current = self._default(task_id)
            if current and not current.shell.ended.is_set():
                return current.shell
            shell = await self._spawn(task_id, cwd, size)
            terminals = self._tasks.setdefault(task_id, {})
            if current:
                del terminals[current.id]
            terminal = Terminal(uuid4().hex, shell, default=True)
            terminals[terminal.id] = terminal
            return shell

    def get(self, task_id: int) -> Shell | None:
        """Return the default shell if it is still running."""
        current = self._default(task_id)
        return current.shell if current and not current.shell.ended.is_set() else None

    async def restart(self, task_id: int, terminal_id: str, cwd: Path) -> Terminal:
        """Replace only the selected process and its scrollback."""
        async with self._lock_for(task_id):
            terminal = self.lookup(task_id, terminal_id)
            await terminal.shell.close("restarted")
            terminal.shell = await self._spawn(task_id, cwd, DEFAULT_SIZE)
            return terminal

    async def close(self, task_id: int, reason: str, terminal_id: str | None = None) -> bool:
        """Remove one terminal, defaulting to the legacy shell."""
        async with self._lock_for(task_id):
            terminal = (
                self._default(task_id) if terminal_id is None else self.lookup(task_id, terminal_id)
            )
            if terminal is None:
                return False
            await terminal.shell.close(reason)
            del self._tasks[task_id][terminal.id]
            if not self._tasks[task_id]:
                del self._tasks[task_id]
            return True

    async def _end_task(self, task_id: int, reason: str) -> None:
        async with self._lock_for(task_id):
            terminals = self._tasks.pop(task_id, {})
            await asyncio.gather(*(t.shell.close(reason) for t in terminals.values()))

    async def close_task(self, task_id: int) -> None:
        """Clear all terminals before removing this task's worktree."""
        await self._end_task(task_id, "archived")

    async def close_all(self) -> None:
        """Prevent new starts and wait for in-flight starts and closes on daemon shutdown."""
        self._stopping = True
        # A task can hold the lock while starting its first process, before it has an entry.
        active = [key for key, lock in self._locks.items() if lock.locked() or key in self._tasks]
        await asyncio.gather(*(self._end_task(key, "shutdown") for key in active))


def _put_last(listener: Listener, item: Closed) -> None:
    """Give a listener its final item, discarding unread output if its queue is full."""
    while listener.full():
        listener.get_nowait()
    listener.put_nowait(item)


def _set_size(fd: int, rows: int, cols: int) -> None:
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def _signal_group(pgid: int, signal_number: int) -> None:
    with contextlib.suppress(ProcessLookupError, PermissionError):
        os.killpg(pgid, signal_number)
