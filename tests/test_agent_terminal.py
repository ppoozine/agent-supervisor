"""Offline checks of native terminal boundaries. No agent process or real transcript."""

import json
from dataclasses import replace
from pathlib import Path
from uuid import uuid4

import claude_agent_sdk as sdk
import pytest

from agent_supervisor.adapters.base import AdapterCapabilities
from agent_supervisor.adapters.claude_code import ClaudeCodeAdapter
from agent_supervisor.adapters.codex import CodexAdapter
from agent_supervisor.api.views import agent_terminal_view
from tests.fake_adapter import FULL_CAPABILITIES


@pytest.mark.parametrize(
    ("capabilities", "reason"),
    [
        (ClaudeCodeAdapter.capabilities, "tool checks"),
        (CodexAdapter.capabilities, "tool approvals"),
        (FULL_CAPABILITIES, "tool checks"),
        (replace(FULL_CAPABILITIES, can_resume_session=False), "cannot resume"),
        (None, "not loaded"),
    ],
)
def test_managed_capabilities_do_not_authorize_takeover(
    capabilities: AdapterCapabilities | None, reason: str
) -> None:
    view = agent_terminal_view(capabilities)
    assert view["mode"] == "read_only"
    assert reason in view["reason"]


def test_sdk_fork_copies_history_without_changing_the_original(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Fork a synthetic local transcript, without loading the user's Claude configuration."""
    config = tmp_path / "config"
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    worktree = tmp_path / "worktree"
    worktree.mkdir()
    project = config / "projects" / sdk.project_key_for_directory(worktree)
    project.mkdir(parents=True)
    session_id, message_id = str(uuid4()), str(uuid4())
    message = {"role": "user", "content": "synthetic history"}
    source = (
        json.dumps(
            {
                "type": "user",
                "uuid": message_id,
                "sessionId": session_id,
                "parentUuid": None,
                "cwd": str(worktree),
                "timestamp": "2026-12-18T00:00:00Z",
                "message": message,
            }
        )
        + "\n"
    )
    path = project / f"{session_id}.jsonl"
    path.write_text(source)
    fork = sdk.fork_session(session_id, directory=str(worktree))
    assert fork.session_id != session_id
    assert path.read_text() == source
    (copied,) = sdk.get_session_messages(fork.session_id, directory=str(worktree))
    assert copied.message == message and copied.uuid != message_id
    with pytest.raises(FileNotFoundError):
        sdk.fork_session(str(uuid4()), directory=str(worktree))
