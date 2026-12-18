"""Collect adapter modules and their entry point metadata for the frozen probe."""

from PyInstaller.utils.hooks import collect_entry_point

datas, hiddenimports = collect_entry_point("agent_supervisor.adapters")
