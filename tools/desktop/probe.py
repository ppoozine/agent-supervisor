"""Disposable daemon for packaging tests. No real agent is checked or run."""

import os
import sys


def main() -> int:
    """Serve a temporary board or dispatch the frozen PTY child."""
    from agent_supervisor.shell import _LAUNCHER

    # A frozen executable re-enters this file instead of interpreting Python -c.
    # Recognize only Shell.start's exact request. Never evaluate the supplied string.
    if sys.argv[1:2] == ["-c"]:
        if len(sys.argv) != 4 or sys.argv[2] != _LAUNCHER or sys.argv[3] != "/bin/sh":
            return 2
        os.login_tty(0)
        os.execv("/bin/sh", ["/bin/sh"])

    import asyncio
    from pathlib import Path

    from agent_supervisor.adapters.claude_code import find_sdk_cli
    from agent_supervisor.adapters.loading import load_adapters
    from agent_supervisor.config import Config
    from agent_supervisor.daemon import serve
    from agent_supervisor.github import GitHub
    from agent_supervisor.recovery import SystemProcessTable
    from agent_supervisor.tool_status import ToolStatus

    class OfflineGitHub(GitHub):
        async def check_cli(self) -> ToolStatus:
            """Avoid consulting real accounts during readiness checks."""
            return ToolStatus(installed=False)

    adapters = load_adapters()
    if set(adapters) != {"claude_code", "codex", "example"}:
        raise RuntimeError(f"unexpected adapter registration: {sorted(adapters)}")
    cli = find_sdk_cli()
    if cli is None or not os.access(cli, os.X_OK):
        raise RuntimeError("missing bundled SDK CLI")
    config = Config(data_dir=Path.cwd(), api_port=int(sys.argv[1]), notify_needs_you=False)
    return asyncio.run(
        serve(config, {"example": adapters["example"]}, SystemProcessTable(), OfflineGitHub())
    )


if __name__ == "__main__":
    sys.exit(main())
