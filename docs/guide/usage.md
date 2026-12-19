# Using agent-supervisor

This page explains what you see on the board, what the config file controls, and every limit that
stops the agents. For installing and the first task, see the [README](../../README.md).

## Mac desktop preview

On an Apple Silicon Mac, install the Xcode Command Line Tools, stable Rust with Cargo, uv,
Node.js 22 and npm. From a checkout of this branch, run the following once to build the app.

```sh
(cd web && npm ci)
bash tools/desktop/build-macos.sh
```

Double-click **Agent Supervisor.app** in `dist/`. The local build is ad hoc signed for testing on
the build machine. It has no Apple notarization or automatic updates. Quit the app before rebuilding
because the build replaces that copy. The app includes Python, the two built-in adapters, and the
current workspace with [multiple terminals](#multiple-terminals).

To keep an existing build in place, run `bash tools/desktop/build-macos.sh --archive` instead.
Each build creates a new `dist/preview.*` directory. In the directory printed by the script
use the following commands to check the ZIP and extract a fresh copy.

```sh
shasum -a 256 -c Agent-Supervisor-macOS-arm64.zip.sha256 &&
  ditto -x -k Agent-Supervisor-macOS-arm64.zip . &&
  codesign --verify --strict "Agent Supervisor.app"
```

Open the extracted app in Finder after quitting the previous copy. Both use the same settings
by default. The checksum detects accidental changes. Only use an archive you built yourself.
This preview is for local testing on the build machine.

- **First launch.** The app reads `~/.agent-supervisor/config.toml` and uses the same database,
  worktrees, recovery and automatic polling as `agsv serve`. Existing tasks may resume automatic
  processing. To start fresh, configure an absolute `data_dir` and an unused `api_port` before launch.
  Relative paths are resolved from your home directory. Open Settings to check agent and GitHub
  availability. Git, gh, account sign-in and any external Codex CLI are still your responsibility.
- **Finder environment.** The app keeps absolute PATH entries and adds Homebrew, `/usr/local/bin`,
  `~/.local/bin` and the bin directory of a single nvm Node installation. It does not read shell
  startup scripts. If you rely on custom paths, environment variables or external adapters, start a
  matching `agsv serve` in that environment first. The app does not install third-party adapters.
- **Existing service.** An “Existing service” title means the window is attached to a daemon you
  started separately. Closing the app leaves that daemon running. The app checks the configured
  port, lock owner, listening process and board entry page before connecting. If the port is occupied
  or the board differs, check the config and service version, then choose Retry. It never kills the
  conflicting process. Restart the app if an external daemon goes away.
- **App-owned service.** Closing the window or quitting asks for confirmation. Keep Running cancels
  the request. Quit ends task shells and interrupts active runs, including work visible in a browser
  connected to this daemon. The app waits for graceful shutdown. Uncommitted work stays on disk.

## Tasks, runs, and the event log

- A **task** is one piece of work: one branch, one worktree, at most one pull request, and one
  agent session that is kept across everything below.
- A **run** is one turn of the agent inside that session. The first run does the task; later runs
  fix CI, address PR comments, resolve a merge conflict, or follow a message you sent. A task has at
  most one active run at a time.
- Every run, agent message, tool call, permission denial, push, and PR comment is written to an
  **event log** that is never edited. The task's page shows it in the **Chat** and **Events** tabs.

Worktrees live in `~/.agent-supervisor/worktrees/<project>/task-<id>`, on a branch named
`asv/task-<id>-<title>`. They branch from the remote default branch (`origin/<branch>`) after a
fetch, so your own checkout is never touched.

After each run that ends normally, the supervisor (not the agent) does the publishing:

1. Commits anything the agent left uncommitted, as
   `chore(agent): save uncommitted changes from run <id>`.
2. Pushes the branch. If the agent rewrote commits it had already pushed, the supervisor
   force-pushes only when the remote still points at its own last push; if someone else pushed to
   the branch, it stops with an error instead of overwriting their work.
3. Opens a pull request if there is none yet. Its title is the task title.

If the branch has no commits, no pull request is opened and the card goes to **Needs you** with
**No changes**.

## The board

Columns are never stored; they are worked out from the run, pull request, CI, and review state each
time anything changes. A task is in exactly one place.

| Column | Meaning |
| --- | --- |
| **Working** | A run is active, or one is about to start automatically. |
| **Needs you** | Nothing more will happen without you. The label says why. |
| **In review** | The pull request is open and waiting on CI, on GitHub, or on a review. |
| **Ready to merge** | CI passed, no conflicts, and (if the project requires it) a review approved. Merge on GitHub. |
| **Archive** | Its own view at `#/archive`: the pull request was merged or closed, or you archived the task. |

The header switches between **Board** and **Archive**, filters by project, and sums up the cards
shown (`6 active · 2 need you`). Pick a project from the filter, or click its name in the sidebar
(click again for all projects): the board then shows only that project's cards, and **New task**
opens with that project already chosen. The browser remembers the
filter, and the Archive uses the same one.

The Mac window opens centered and fits the available display area up to 1520 × 960.
All four columns stay in one row. Scroll the board horizontally or collapse the sidebar
to reach **Ready to merge** in a narrow window.

The top bar shows the current project and task number or page name. On the board, select **New task**
in the board header. On other pages, use **New task** in the top bar. Use **Theme** on the right to choose System (the default), Light or Dark.
You can also change this preference under **Settings → Appearance**. The **UI build** label in
Settings identifies the frontend loaded by this window. If **Agent Terminal** is missing, check
which copy of the app you opened and whether it is attached to an older service.
Open terminals change colors without reconnecting. On an unarchived task, **Toggle shell**
opens or hides the terminal. In a narrow window, hiding it returns to the previous tab.

Use the arrow next to a project to hide or show its tasks without changing the board filter.
Colored dots match the board columns. A pulsing dot means a run is active. **Board**, **Archive**,
the connection status and **Settings** are at the bottom of the sidebar. The browser remembers
your theme and whether you chose the full sidebar or the compact icon rail.

### The Archive

The Archive lists finished tasks in a table, newest first: title, project, agent, outcome, pull
request, when it finished, and usage. Filter by outcome (**Merged**, **PR closed**, **Archived by
you**; the counts follow the project filter) or search titles and branch names. Opening an
archived task shows its Chat, Diff and history read-only. If nothing matches, **Clear search and
outcome** keeps the current project selected.

### Settings

Settings is read-only. **Agents** and **GitHub** show whether each agent and `gh` can be used,
with the commands to run in a terminal (each with a **Copy** button) for those that cannot; press
**Check again** afterwards. **Projects** lists each project's path, GitHub repo, review rule and
task counts. **Usage** totals cost and tokens over every task, archived ones included. **Limits and
permissions** lists the limits and the permission policy the daemon is running with, and names the
config file it read them from; to change them, edit that file (described below) and restart `agsv
serve`. The automatic fix and comment round limits are marked *fixed*: they are built in.

### Labels

**Working**

| Label | Meaning |
| --- | --- |
| Working | The agent is doing the task or following your message. |
| Fixing CI | CI failed; the agent has the failing log. |
| Addressing review | New comments on the pull request were sent to the agent. |
| Resolving conflict | The pull request conflicts with the base branch; the supervisor started a merge and the agent is fixing the conflicted files. |

**Needs you**

| Label | Meaning | What to do |
| --- | --- | --- |
| Agent error | The run failed: the agent crashed, could not start, or a git or GitHub step after it failed. The task's events say which. | Fix the cause, then send a message to continue. |
| Stopped | You pressed Stop. | Send a message to continue, or archive. |
| Limit reached | The run hit its turn or time limit. | Send a message to continue. |
| Interrupted | The daemon stopped or crashed during the run. | Send a message to continue. |
| No changes | The agent finished without changing anything, so there is no pull request. | Send a message, or archive. |
| Changes requested | PR comments are waiting but will not be sent automatically: the 5 automatic rounds are used up. Also shown when a reviewer requested changes without a comment that could be sent. | Send a message. |
| Merge conflict | The conflict will not be resolved automatically: the 3 attempts are used up or the agent already tried on this commit without fixing it. | Send a message, or resolve it yourself. |
| CI failed | CI failed and will not be fixed automatically: the 3 attempts are used up, or the agent already tried on this commit without producing a new one. | Send a message, or fix it yourself. |

The first four labels describe how the last run ended and take precedence: while the last run did
not end normally, the card shows one of them whatever else is pending, and nothing runs
automatically until you send a message.

**In review**

| Label | Meaning |
| --- | --- |
| CI running | Checks are still running on the latest commit. |
| No checks | The pull request has no CI checks at all. Nothing will be fixed automatically. |
| Checking mergeability | CI passed, but GitHub has not yet said whether the branch conflicts. Usually a few seconds. |
| Review pending | CI passed, and the project requires an approving review that has not happened yet. |

**Ready to merge**: the label is **Ready**.

**Archive**: **Merged**, **Closed** (the pull request was closed without merging), or **Archived**
(you archived the task while its pull request was still open, or it never had one).

When several automatic actions could happen at once, the order is: PR comments, then the merge
conflict, then the CI failure.

### The task page

Open **Needs you** in the sidebar to see tasks across all projects that currently need attention.
Select an entry to open that task. This list tracks board state and has no read history. System
notifications remain separate. **New task** defaults to the open task's project. Going back to
the board restores its filter. Unsent messages stay with each task until you reload or close the window.

On windows at least 1100px wide, Chat stays on the left and Diff, Artifacts, Events, and Runs occupy
the right panel. **Open shell** puts the terminal below both panes. You can expand or collapse it
without disconnecting. Drag the divider to resize it, or focus it and press Left or Right. Narrower
windows show one tab at a time, starting with Chat. The browser remembers the last detail panel
selected. A single-file diff opens directly. Multi-file diffs include a file index. The header shows the status, the project and agent, the branch with a copy button, the
pull request and CI, and usage; a review, a merge conflict and the automatic rounds appear only when
there is something to say. **Archive** is on the right, and **Stop** appears there while a run is
active.

Diff includes a file list and totals; each file can be folded. Like on GitHub, each line shows its
number in the old and the new file, and added and removed lines use GitHub's colors. Events lists
the newest first and filters by source (Agent, You, Reviewer, Automatic, System), by event type and by run; click a row
to see its full payload and copy it as JSON. Runs shows the task's tokens, the agent's total time
and the automatic rounds used, then one card per run; select a card to jump to that run in Chat.

**Artifacts** lists excerpts from agent replies. For example, ask the agent to put a summary table
in a fenced code block labelled `md`. Open the excerpt card in Chat to see the formatted result
with the task, agent, run and event. **Source** shows the excerpt as text. The viewer accepts
`md` and `markdown` for preview. It shows `html`, `json`, `csv`, `text` and `txt` as text only.
These excerpts come from the conversation. The viewer never opens worktree paths or runs HTML.

### Agent Terminal

Select **Agent Terminal** beside Chat. Type an instruction and press **Cmd/Ctrl+Enter**
or click **Send** to continue the task. Both views share a draft. A successful send returns
the log to **All runs**. A rejected send keeps the draft. Wait for a running turn to finish
or use **Stop** before sending another instruction.

The log shows prompts and plain-text replies even when the agent runs no commands.
Filter by run to see command output, exit codes when reported, and permission denials.
Use the event IDs to find the original records in Events. **Start recorded** means that the
log has no matching result yet. Output can be truncated by the adapter.

Open **Managed session** for details. Claude Code and Codex cannot currently hand control to a native
interactive session under supervisor safeguards. Switching views leaves the agent running,
preserves your Chat draft and keeps the lower terminals connected. Use **Shell** to run your own commands.
The agent prompt accepts instructions, not raw keystrokes or native CLI menus.

### Multiple terminals

Select **Open shell** (or the **Shell** tab on a narrow screen). The board lists the task's
existing terminals and opens the first one. If there are none, it starts your shell
(`$SHELL`) in the task worktree. Each task supports up to eight terminals.

- Select **＋** for a new tab. **Split right** and **Split down** open a second terminal
  beside or below the current one. Once two panes are visible, those buttons change the
  layout without starting another process.
- To see two existing terminals together, use **Pair…**. Click inside a pane to direct
  input to it. **Unsplit** keeps the focused pane visible. Other tabs keep running.
- Drag the divider above the dock on wide windows or between two panes. Focus a divider
  and use the arrow keys for small changes, Home or End for the limits, and Enter or a
  double-click to reset. **Expand shell** and **Restore height** preserve your chosen height.
  The two split directions remember their sizes separately while you stay on the task.
- **Clear** clears the local screen. **Restart** replaces that terminal's process.
  **×** closes the terminal and frees its slot. Both destructive actions ask first.
  Exited terminals keep their slot and recent output until you restart or close them.
- **Refresh terminals** updates the list after changes in another window. Leaving a task
  or collapsing the dock keeps the processes running. When you return, open Shell again.
  Connections use the [terminal ID](http-api.md#task-terminals) and replay up to 256 KiB of
  output. Offline keystrokes are discarded. Reloading resets the pane layout.

Terminals have independent working directories, environments and output, but share files
with the agent. Your edits can end up in its commit. Terminal input never enters the task
events or agent session. **Stop** only stops the agent. **Archive** lists all terminals
before ending them. If the list changes, review it again. Stopping the daemon ends all
terminals.

### The Chat tab

The task's page opens on **Chat**: the task as a conversation, split into runs. Each run starts
with a line saying its number, why it started, how it ended, how long it took and what it cost,
followed by what it was given and what the agent did. Every entry is marked with where it came
from:

| Entry | What it is |
| --- | --- |
| **You** (right) | The task description or a message you sent |
| **Automatic** (centered, amber) | Instructions agent-supervisor sent on its own: failing CI logs, a merge conflict, or PR comments. Folded; open it to see exactly what the agent was given |
| **Reviewer** (left, purple) | A comment on the pull request, with the file and line for inline comments. Faded, with the reason, when it was not passed to the agent (a bot, an author who is not a collaborator, an approval, no text) |
| **Agent** (left) | What the agent said, with its formatting (lists, tables, code), and one line per command, tool call or thought; open a line to see its output. Three or more actions in a row fold into one line such as "23 actions · 18 commands, 5 tool calls". Failed commands and actions blocked by the policy are red |
| System lines (centered) | Pushes, the pull request, CI results, and runs that ended badly |

The header shows the automatic rounds used since you last stepped in, against their limits:
`fixes 1/3` (failed CI and merge conflicts together) and `comments 0/5`.

### Sending a message, Stop, and Archive

- **Message** (on the task's page): starts a new run in the same session with your text. It is how
  you continue after anything in **Needs you**. Sending a message resets the automatic attempt
  counters. It is refused while a run is active, after archiving, and once the pull request is merged or closed.
  Press **Cmd+Enter** (or **Ctrl+Enter**) to send; Enter alone adds a new line. The same shortcut
  starts a task from the **New task** form's description. While a run is active you can type a
  draft, but Send stays disabled until the run ends; press Stop first to send at once.
- **Stop**: ends the active run. The agent's process and everything it started are killed, and
  nothing is published; changes stay in the worktree. Stopped tasks are never retried automatically.
- **Archive**: removes the worktree. Stop the active run first; archiving is refused while one is
  running. Uncommitted changes are committed to the task's branch locally (not pushed) before the
  worktree goes, so nothing is lost. The branch and the pull request stay; archiving does not close
  the pull request, and its label still follows it on GitHub. There is no unarchive.

## Comments on the pull request

New comments on the pull request are sent back to the agent automatically: plain comments, review
summaries, and line comments, from the repo's owner, members of its organization, and collaborators.
Comments from anyone else, from bots, empty review shells, and approvals are recorded in the task's
events but not sent; see the [trust model](trust-model.md#untrusted-text-reaches-the-agent). Several comments in a row are batched: the supervisor waits one polling interval after the
last new one.

The supervisor does not reply to comments or resolve them. If the agent disagrees with a comment,
its reasons are in its last message on the task's page.

Comments do not count as you stepping in, because the agent uses the same GitHub account as you:
the supervisor cannot tell your comments from comments the agent might post itself. Only a message
from the board or the CLI resets the counters.

## Limits

The supervisor limits automatic attempts and run time. Agents that support turn limits enforce them.

| Limit | Default | Where it is set | When it is reached |
| --- | --- | --- | --- |
| Automatic CI fixes and conflict resolutions | 3 per task, shared | Fixed | No more automatic runs; the card goes to Needs you. |
| Automatic rounds of PR comments | 5 per task | Fixed | Same. |
| Turns per run | 50 | `max_turns_per_run` | The run ends as Limit reached. |
| Time per run | 30 minutes | `run_timeout_seconds` | The supervisor stops the run; Limit reached. |

- A commit's CI failure, a commit's conflict, and a comment are each handled once, no matter how
  often they are seen.
- Cost and token totals cover the whole task. They never stop a run or block a retry.
- The attempt counters reset only when you send a message. After Stop, an error, an interruption, or a limit,
  nothing restarts automatically until you send one and that run ends normally.
- Limits only decide whether to keep retrying. They never block a result: if the third fix makes CI
  pass, the card goes to Ready to merge as usual.
- Cost is the agent's own estimate from list prices, not your bill. With a subscription it is only a
  measure of relative use.
- Codex cards show only tokens because Codex does not report cost.
- Claude Code enforces the turn limit. The supervisor enforces the time limit for all agents.

## The config file

The daemon reads `~/.agent-supervisor/config.toml` if it exists; every key is optional. Use another
file with `agsv --config <path> serve`. Unknown keys are an error, so a typo does not go unnoticed.
Restart the daemon after editing it.

**Upgrading from 0.4.0** — Remove `task_cost_limit_usd` and `task_token_limit` from your file.
The daemon warns and ignores these keys. Automatic runs can now continue past either former limit.

```toml
# Where the database, worktrees, and lock file go.
data_dir = "~/.agent-supervisor"

# Limits per run.
max_turns_per_run = 50
run_timeout_seconds = 1800

# How often GitHub is polled, in seconds.
poll_interval_seconds = 30

# The port of the board and the API. The daemon only listens on 127.0.0.1.
api_port = 8765

# How much of the failing CI logs is sent to the agent, in characters, shared by all failed checks.
ci_log_max_chars = 20_000

# Desktop notification when a card enters Needs you.
notify_needs_you = true

[permission]
# "workspace-write" or "read-only".
sandbox_level = "workspace-write"
allow_network = true

[permission.tool_rules]
# Claude Code only. Tools the agent may use; anything else is denied.
allowed_tools = ["Read", "Glob", "Grep", "Write", "Edit", "MultiEdit", "Bash", "TodoWrite"]
# Claude Code only. Shell commands starting with these are denied.
denied_commands = ["git push", "gh", "sudo", "rm -rf /"]
```

The defaults are the values shown. `[permission.tool_rules]` replaces the default table as a whole:
if you set only `denied_commands`, `allowed_tools` is no longer limited and every tool is allowed.
Copy both keys when you change either. What each agent actually does with `[permission]` differs; see
the [trust model](trust-model.md#what-the-permission-policy-does) before relying on it.

## Projects

A project is a local clone registered with the supervisor. **Add project** (in the sidebar, the project
filter, or Settings) asks for the path and whether an approving review is required before **Ready to merge**. The GitHub repo and the
base branch are read from `origin`.

To choose a different base branch or GitHub repo, register it from the command line instead. Running
it again for the same path updates the settings:

```sh
agsv project add ~/code/my-app --default-branch develop --require-review
```

Requiring a review only helps if someone else reviews: GitHub does not let you approve your own pull
request, and the pull requests are opened with your account.

## Notifications

When a card enters **Needs you**, the daemon shows a desktop notification: through `osascript` on
macOS, `notify-send` on Linux (skipped if it is missing). It fires once on entering, not again while
the card stays there, and not for cards already there when the daemon starts. Turn it off with
`notify_needs_you = false`.

## The command line

`agsv serve` is the main command. The board and the [HTTP API](http-api.md) cover everything else.
The other commands come from before the daemon existed. `start`, `message`, `watch`, and `archive`
do the work in the foreground themselves, so they refuse to run while a daemon is running:

| Command | What it does |
| --- | --- |
| `agsv serve` | Start the daemon: the board, the API, polling, and automatic fixes. |
| `agsv project add <path>` | Register a repo, or update its settings. |
| `agsv list` | List tasks with their column and label. |
| `agsv show <task>` | Show a task's runs and events. |
| `agsv stop` | Stop every active run (not one task; use Stop on the board for that). |
| `agsv start`, `agsv message`, `agsv watch`, `agsv archive` | Foreground versions of opening a task, sending a message, polling, and archiving. |

Run any of them with `--help` for the options.
