"""Turn database data into API response content. All pure functions."""

from dataclasses import asdict
from pathlib import Path
from typing import Any

from agent_supervisor import db, status
from agent_supervisor.adapters.base import AdapterCapabilities
from agent_supervisor.config import Config
from agent_supervisor.readiness import Readiness
from agent_supervisor.tool_status import ToolStatus


def agent_terminal_view(capabilities: AdapterCapabilities | None) -> dict[str, str]:
    """Explain why recorded commands are viewable but native control is unavailable."""
    # Managed run capabilities never grant interactive ownership of a session.
    if capabilities is None:
        reason = "The adapter for this task is not loaded. Only recorded activity is available."
    elif not capabilities.can_resume_session:
        reason = "This adapter cannot resume a managed session in a native terminal."
    elif capabilities.can_gate_tool_calls:
        reason = (
            "A native session would bypass the adapter's tool checks. "
            "Use Chat to keep those checks in effect."
        )
    else:
        reason = (
            "The adapter cannot supervise tool approvals or hand control back safely "
            "from a native session."
        )
    return {"mode": "read_only", "reason": reason}


def project_view(project: db.Project) -> dict[str, Any]:
    """A project."""
    return asdict(project)


def card_view(
    snapshot: db.TaskSnapshot, board: status.BoardStatus, *, reports_cost: bool
) -> dict[str, Any]:
    """A card on the board. The column and status label are derived, not stored in the database.

    `cost_usd` of `None` means this agent type doesn't report cost, so cost is unknown; the UI
    then shows the token count instead. `usage_is_complete` being false means some run's usage
    was unavailable (e.g. it was stopped), so the numbers are understated.
    """
    task = snapshot.task
    return {
        "id": task.id,
        "project_id": task.project_id,
        "title": task.title,
        "agent_type": task.agent_type,
        "branch": task.branch,
        "column": str(board.column),
        "label": board.label,
        "has_open_run": snapshot.has_open_run,
        "pr_number": task.pr_number,
        "pr_state": task.pr_state,
        "head_sha": task.head_sha,
        "ci_state": task.ci_state,
        "review_state": task.review_state,
        "merge_state": task.merge_state,
        "ci_fix_attempts": task.ci_fix_attempts,
        "max_ci_fix_attempts": status.MAX_CI_FIX_ATTEMPTS,
        "feedback_attempts": task.feedback_attempts,
        "max_feedback_attempts": status.MAX_FEEDBACK_ATTEMPTS,
        "cost_usd": snapshot.usage.cost_usd if reports_cost else None,
        "tokens": snapshot.usage.tokens,
        "usage_is_complete": snapshot.usage.is_complete,
        "archived_at": task.archived_at,
        "created_at": task.created_at,
        "updated_at": task.updated_at,
    }


def run_view(run: db.Run) -> dict[str, Any]:
    """A run."""
    return {
        "id": run.id,
        "task_id": run.task_id,
        "trigger": str(run.trigger),
        "input_text": run.input_text,
        "source_head_sha": run.source_head_sha,
        "started_at": run.started_at,
        "ended_at": run.ended_at,
        "exit_status": None if run.exit_status is None else str(run.exit_status),
        "tokens_in": run.tokens_in,
        "tokens_out": run.tokens_out,
        "cost_usd": run.cost_usd,
    }


def event_view(event: db.Event) -> dict[str, Any]:
    """An audit log entry."""
    return asdict(event)


MAX_DIFF_CHARS = 400_000


def diff_view(text: str, *, base_branch: str) -> dict[str, Any]:
    """A diff. If too long, cut at the last complete line and mark it as truncated."""
    is_truncated = len(text) > MAX_DIFF_CHARS
    if is_truncated:
        text = text[:MAX_DIFF_CHARS]
        text = text[: text.rfind("\n") + 1]
    return {"diff": text, "is_truncated": is_truncated, "base_branch": base_branch}


def tool_status_view(tool: ToolStatus) -> dict[str, Any]:
    """Whether one tool can be used, what it is signed in with, and how to fix it if not."""
    return {
        "usable": tool.usable,
        "installed": tool.installed,
        "version": tool.version,
        "auth": str(tool.auth),
        "auth_label": tool.auth_label,
        "detail": tool.detail,
        "fix": list(tool.fix),
        "notice": tool.notice,
    }


def config_view(config: Config, config_path: Path) -> dict[str, Any]:
    """The limits and permission policy in effect, for the settings page. Read-only.

    Leaves out local details the page does not show (data directory, port, log size). The two
    attempt limits are constants in `status.py`, not settings.
    """
    policy = config.permission
    return {
        "config_path": str(config_path),
        "limits": {
            "max_turns_per_run": config.max_turns_per_run,
            "run_timeout_seconds": config.run_timeout_seconds,
            "max_ci_fix_attempts": status.MAX_CI_FIX_ATTEMPTS,
            "max_feedback_attempts": status.MAX_FEEDBACK_ATTEMPTS,
        },
        "poll_interval_seconds": config.poll_interval_seconds,
        "notify_needs_you": config.notify_needs_you,
        "permission": {
            "sandbox_level": policy.sandbox_level.value,
            "allow_network": policy.allow_network,
            "tool_rules": dict(policy.tool_rules),
        },
    }


def readiness_view(readiness: Readiness, display_names: dict[str, str]) -> dict[str, Any]:
    """Every agent's and gh's status, and when they were checked."""
    return {
        "checked_at": readiness.checked_at,
        "agents": [
            {
                "agent_type": agent_type,
                "display_name": display_names[agent_type],
                **tool_status_view(tool),
            }
            for agent_type, tool in readiness.agents.items()
        ],
        "github": tool_status_view(readiness.github),
    }
