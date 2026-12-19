import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import {
  archiveTask,
  errorMessage,
  getTask,
  listEventsAfter,
  listTerminals,
  type TaskTerminal,
  sendMessage,
  stopTask,
} from '../api'
import { formatCount, formatUsage, mergeEvents, pullRequestUrl } from '../format'
import { currentSubmitShortcutLabel, submitOnShortcut } from '../keys'
import type { Card, EventRow, Project, TaskDetail } from '../types'
import { WorkspaceIcon } from './WorkspaceBar'
import { Dialog } from './Dialog'
import { DiffTab } from './DiffTab'
import { ArtifactsTab, collectArtifacts } from './ArtifactsTab'
import { ChatTab } from './ChatTab'
import { AgentTerminal } from './AgentTerminal'
import { ResizeHandle } from './ResizeHandle'
import { TerminalDock } from './TerminalDock'
import { EventsTab, RunsTab } from './TaskTabs'
import { StatusLabel } from './StatusLabel'
import { Attempts, Checks, useAgentName } from './TaskCard'
import { readPreference, savePreference } from '../preferences'

interface TaskPageProps {
  shellSlot?: HTMLDivElement | null
  draft?: string
  onDraftChange?: (text: string, sent?: string) => void
  taskId: number
  /** This task's latest card on the board; replaced with a new object when a push updates it. */
  card: Card | undefined
  project: Project | undefined
  /** How many times the daemon was connected. A change means a reconnect: catch up on what was missed. */
  connectionCount: number
  subscribeToEvents: (listener: (event: EventRow) => void) => () => void
  /** Report the task's latest state after a successful action, so its card on the board updates. */
  onTaskChanged: (task: TaskDetail) => void
}

const AGENT_TABS = ['Chat', 'Agent Terminal'] as const
const DETAILS = ['Diff', 'Artifacts', 'Events', 'Runs'] as const
const panelIcons = { Diff: 'diff', Artifacts: 'artifact', Events: 'events', Runs: 'runs' } as const
const TABS = [...AGENT_TABS, 'Diff', 'Artifacts', 'Shell', 'Events', 'Runs'] as const
type Tab = (typeof TABS)[number]

/** Task detail page: header, the Chat / Diff / Events / Runs tabs, follow-up messages, Stop and Archive. */
export function TaskPage(props: TaskPageProps) {
  const { taskId, card, project, connectionCount, subscribeToEvents, onTaskChanged } = props
  const agentName = useAgentName()
  const shortcutLabel = currentSubmitShortcutLabel()
  const [detail, setDetail] = useState<TaskDetail | null>(null)
  const [events, setEvents] = useState<EventRow[]>([])
  const [tab, setTab] = useState<Tab>('Chat')
  const [agentTab, setAgentTab] = useState<(typeof AGENT_TABS)[number]>('Chat')
  const [panel, setPanel] = useState<(typeof DETAILS)[number]>(() => {
    const saved = readPreference('task-panel')
    return DETAILS.find((name) => name === saved) ?? 'Diff'
  })
  const [wide, setWide] = useState(
    () => window.matchMedia?.('(min-width: 1100px)').matches ?? false,
  )
  const [panelWidth, setPanelWidth] = useState(42)
  const workspace = useRef<HTMLDivElement>(null)
  const [jump, setJump] = useState<{ number: number } | null>(null)
  const [copyStatus, setCopyStatus] = useState('')
  useEffect(() => {
    const query = window.matchMedia?.('(min-width: 1100px)')
    if (!query) return
    const update = (): void => setWide(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const previousTab = useRef<Tab>('Chat')
  const selectTab = (name: Tab): void => {
    if (name === 'Shell' && tab !== 'Shell') previousTab.current = tab
    setTab(name)
    if (name === 'Shell') {
      setHasOpenedShell(true)
      setDockOpen(true)
    } else if (name === 'Chat' || name === 'Agent Terminal') {
      setAgentTab(name)
    } else {
      setPanel(name)
      savePreference('task-panel', name)
    }
  }
  const resizePanel = (clientX: number): void => {
    const rect = workspace.current?.getBoundingClientRect()
    if (rect?.width)
      setPanelWidth(Math.max(30, Math.min(65, ((rect.right - clientX) / rect.width) * 100)))
  }
  const selected = wide ? panel : tab
  const chatVisible = wide ? agentTab === 'Chat' : tab === 'Chat'
  const terminalVisible = wide ? agentTab === 'Agent Terminal' : tab === 'Agent Terminal'
  const [hasOpenedShell, setHasOpenedShell] = useState(false)
  const [dockOpen, setDockOpen] = useState(false)
  const [dockHeight, setDockHeight] = useState(34)
  const [expanded, setExpanded] = useState(false)
  const height = expanded ? 56 : dockHeight
  const shellVisible = wide ? dockOpen : tab === 'Shell'
  const [terminalRevision, setTerminalRevision] = useState(0)
  const [localDraft, setLocalDraft] = useState('')
  const messageText = props.draft ?? localDraft
  const setMessageText = props.onDraftChange ?? setLocalDraft
  const [artifactId, setArtifactId] = useState<string | null>(null)
  const artifacts = useMemo(() => collectArtifacts(events), [events])
  const artifactMap = useMemo(() => new Map(artifacts.map((item) => [item.id, item])), [artifacts])
  const [error, setError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [archiveList, setArchiveList] = useState<TaskTerminal[] | null>(null)
  // The last event up to which catching up is complete. Only a successful catch-up moves it
  // forward; pushed events do not count, otherwise a failed catch-up would leave a gap that is
  // never filled.
  const backfilledUpTo = useRef(0)

  const addEvents = (incoming: EventRow[]): void =>
    setEvents((current) => mergeEvents(current, incoming))

  // Refetch the details when the card changes (e.g. a run ends) so the Runs tab keeps up.
  useEffect(() => {
    let isCurrent = true
    getTask(taskId)
      .then((loaded) => isCurrent && setDetail(loaded))
      .catch((failure: unknown) => isCurrent && setError(errorMessage(failure)))
    return () => {
      isCurrent = false
    }
  }, [taskId, card, connectionCount])

  // On first open and every reconnect: catch up from after the last event we already have.
  useEffect(() => {
    let isCurrent = true
    listEventsAfter(taskId, backfilledUpTo.current)
      .then((loaded) => {
        if (!isCurrent) return
        if (loaded.length > 0) backfilledUpTo.current = loaded[loaded.length - 1].id
        addEvents(loaded)
      })
      .catch((failure: unknown) => isCurrent && setError(errorMessage(failure)))
    return () => {
      isCurrent = false
    }
  }, [taskId, connectionCount])

  useEffect(
    () => subscribeToEvents((event) => event.task_id === taskId && addEvents([event])),
    [taskId, subscribeToEvents],
  )

  const perform = async (name: string, action: () => Promise<TaskDetail>): Promise<boolean> => {
    setBusyAction(name)
    setError(null)
    try {
      const updated = await action()
      setDetail(updated)
      onTaskChanged(updated)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusyAction(null)
    }
  }

  const send = async (): Promise<void> => {
    if (await perform('send', () => sendMessage(taskId, messageText.trim()))) {
      if (terminalVisible) setTerminalRevision((revision) => revision + 1)
      if (props.onDraftChange) props.onDraftChange('', messageText)
      else setLocalDraft((draft) => (draft === messageText ? '' : draft))
    }
  }

  // The pushed card is newer than the fetched details, so its state wins.
  const current: Card | null = card ?? detail
  if (current === null || detail === null) {
    return error ? (
      <div className="alert" role="alert">
        {error}
      </div>
    ) : (
      <div className="skeleton" aria-busy="true">
        <span className="sr-only">Loading…</span>
        <span className="w-1/3" />
        <span className="w-2/3" />
        <span className="w-1/2" />
      </div>
    )
  }
  const prUrl = pullRequestUrl(project, current)
  const isArchived = current.archived_at !== null
  const hasOpenPullRequest = current.pr_number !== null && current.pr_state === 'open'
  // A closed PR may have been reopened on GitHub, which the daemon checks when a message is sent,
  // so only archived tasks and merged PRs rule out messages here.
  const closedReason = isArchived
    ? 'This task is archived, so it cannot run again.'
    : current.pr_state === 'merged'
      ? 'The pull request was merged, so this task cannot run again.'
      : null
  const archive = async (terminals: TaskTerminal[]): Promise<void> => {
    await perform('archive', () =>
      archiveTask(
        taskId,
        terminals.map((item) => item.id),
      ),
    )
    setArchiveList(null)
  }
  const requestArchive = async (): Promise<void> => {
    setBusyAction('checking')
    setError(null)
    try {
      const terminals = await listTerminals(taskId)
      if (hasOpenPullRequest || terminals.length) {
        setArchiveList(terminals)
        setBusyAction(null)
      } else await archive(terminals)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusyAction(null)
    }
  }

  const hideShell = (): void => {
    setDockOpen(false)
    if (tab === 'Shell') setTab(wide ? agentTab : previousTab.current)
  }

  return (
    <div className="task-page">
      {props.shellSlot &&
        !isArchived &&
        createPortal(
          <button
            className="frame-control"
            title="Toggle shell"
            aria-label="Toggle shell"
            aria-expanded={shellVisible}
            onClick={() => (shellVisible ? hideShell() : selectTab('Shell'))}
          >
            <WorkspaceIcon name="terminal" />
          </button>,
          props.shellSlot,
        )}
      <header className="task-header">
        <div className="task-title-row">
          <h1 className="task-title" title={current.title}>
            {current.title}
          </h1>
          <div className="task-actions">
            <StatusLabel
              label={current.label}
              column={current.column}
              active={current.has_open_run}
            />
            {current.pr_number !== null && (
              <span className="pr-link">
                <WorkspaceIcon name="pr" />
                {prUrl ? (
                  <a href={prUrl} target="_blank" rel="noreferrer">
                    PR #{current.pr_number}
                  </a>
                ) : (
                  `PR #${current.pr_number}`
                )}
                {current.pr_state !== 'open' && current.pr_state && ` ${current.pr_state}`}
              </span>
            )}
            <button
              className="btn"
              onClick={requestArchive}
              disabled={isArchived || busyAction !== null}
            >
              {busyAction === 'archive' ? 'Archiving…' : isArchived ? 'Archived' : 'Archive'}
            </button>
            {/* Only while a run is active: a greyed-out red button reads like an error. */}
            {(current.has_open_run || busyAction === 'stop') && (
              <button
                className="btn btn-danger"
                onClick={() => void perform('stop', () => stopTask(taskId))}
                disabled={busyAction !== null}
              >
                {busyAction === 'stop' ? 'Stopping…' : 'Stop'}
              </button>
            )}
          </div>
        </div>
        <div className="task-meta">
          {current.branch && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <WorkspaceIcon name="branch" />
              <span className="branch" title={current.branch}>
                {current.branch}
              </span>
              <button
                className="ghost px-1 py-0"
                aria-label="Copy branch name"
                title="Copy branch name"
                onClick={() => {
                  void (async () => {
                    try {
                      await navigator.clipboard.writeText(current.branch!)
                      setCopyStatus('Branch copied')
                    } catch {
                      setCopyStatus('Could not copy branch name')
                    }
                  })()
                }}
              >
                ⧉
              </button>
              <span role="status" className="text-xs">
                {copyStatus}
              </span>
            </span>
          )}
          <span>
            {project?.name} · {agentName(current.agent_type)}
          </span>
          {/* Only what tells something: no "no conflict" or "fixes 0/3". */}
          <Checks card={current} detailed />
          <Attempts card={current} />
          <span
            title={`All runs: ${formatCount(detail.tokens_in)} in · ${formatCount(detail.tokens_out)} out. Cost is an estimate; agents that do not report cost show tokens only`}
          >
            {formatUsage(current)}
            {current.cost_usd !== null && ` · ${formatCount(current.tokens)} tok`}
          </span>
        </div>
      </header>
      {archiveList && (
        <Dialog
          title="Archive this task?"
          submitLabel="Archive"
          isBusy={busyAction === 'archive'}
          error={null}
          onSubmit={() => void archive(archiveList)}
          onClose={() => setArchiveList(null)}
        >
          {hasOpenPullRequest && (
            <p>PR #{current.pr_number} is still open. Merge or close it on GitHub.</p>
          )}
          {archiveList.length > 0 && (
            <>
              <p>Archiving ends these terminals and discards their output before Git cleanup.</p>
              <ul>
                {archiveList.map((item, index) => (
                  <li key={item.id}>
                    Shell {index + 1} · {item.shell} · {item.state} · {item.id.slice(0, 8)}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p>
            After archiving, CI failures are no longer fixed automatically and you cannot send
            messages. Archiving cannot be undone.
          </p>
        </Dialog>
      )}
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      <div
        className="task-workspace"
        data-shell-only={!wide && shellVisible}
        ref={workspace}
        style={{ '--panel-width': `${panelWidth}%` } as CSSProperties}
      >
        {!wide && (
          <div className="tabs page-tabs" role="tablist">
            {TABS.map((name) => (
              <button
                key={name}
                role="tab"
                aria-selected={tab === name}
                className={tab === name ? 'tab is-active' : 'tab'}
                onClick={() => selectTab(name)}
              >
                {name}
                {name === 'Runs' && <span className="count">{detail.runs.length}</span>}
                {name === 'Events' && (
                  <span className="count" aria-hidden="true">
                    {events.length}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <section className="chat-pane" data-visible={chatVisible || terminalVisible}>
          {wide && (
            <div className="tabs" role="tablist" aria-label="Agent">
              {AGENT_TABS.map((name) => (
                <button
                  role="tab"
                  key={name}
                  aria-selected={agentTab === name}
                  className={agentTab === name ? 'tab is-active' : 'tab'}
                  onClick={() => selectTab(name)}
                >
                  <WorkspaceIcon name={name === 'Chat' ? 'chat' : 'terminal'} />
                  {name === 'Chat' ? 'Agent Chat' : name}
                </button>
              ))}
              <span className="ml-auto self-center truncate text-xs text-text-muted">
                {agentName(current.agent_type)}
              </span>
            </div>
          )}
          {terminalVisible && (
            <AgentTerminal
              key={terminalRevision}
              working={current.has_open_run}
              agentName={agentName(current.agent_type)}
              runs={detail.runs}
              events={events}
              reason={detail.agent_terminal?.reason}
            />
          )}
          <div hidden={terminalVisible} className="tab-body">
            <ChatTab
              artifacts={artifactMap}
              onOpenArtifact={(id) => {
                setArtifactId(id)
                selectTab('Artifacts')
              }}
              runs={detail.runs}
              events={events}
              agentName={agentName(current.agent_type)}
              jump={jump}
              visible={chatVisible}
            />
          </div>
          {closedReason !== null ? (
            <p className="composer-closed">{closedReason}</p>
          ) : (
            <form
              className="composer"
              onSubmit={(event) => {
                event.preventDefault()
                void send()
              }}
            >
              <div className="composer-box">
                <textarea
                  value={messageText}
                  onChange={(event) => setMessageText(event.target.value)}
                  onKeyDown={submitOnShortcut}
                  className={terminalVisible ? 'font-mono' : undefined}
                  placeholder={
                    terminalVisible
                      ? `› Give ${agentName(current.agent_type)} an instruction…`
                      : 'Ask for a change…'
                  }
                  rows={terminalVisible ? 1 : 2}
                  aria-label={terminalVisible ? 'Agent instruction' : 'Message'}
                  aria-keyshortcuts="Meta+Enter Control+Enter"
                />
                <div className="composer-foot">
                  <span>
                    {current.has_open_run
                      ? 'The agent is working. Stop it to send a message now.'
                      : terminalVisible
                        ? 'Sends to the agent. Use Shell for commands.'
                        : 'Continues the same agent session.'}
                  </span>
                  <kbd className="key-hint ml-auto" aria-hidden="true">
                    {shortcutLabel}
                  </kbd>
                  <button
                    type="submit"
                    aria-label={busyAction === 'send' ? 'Sending…' : 'Send'}
                    title={`Send (${shortcutLabel})`}
                    className="primary"
                    disabled={
                      messageText.trim() === '' || busyAction !== null || current.has_open_run
                    }
                  >
                    <WorkspaceIcon name="arrow" />
                  </button>
                </div>
              </div>
            </form>
          )}
        </section>
        <div
          className="panel-resizer"
          role="separator"
          aria-label="Resize detail panel"
          aria-orientation="vertical"
          aria-valuemin={30}
          aria-valuemax={65}
          aria-valuenow={Math.round(panelWidth)}
          tabIndex={0}
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) resizePanel(event.clientX)
          }}
          onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault()
              setPanelWidth((width) =>
                Math.max(30, Math.min(65, width + (event.key === 'ArrowLeft' ? 2 : -2))),
              )
            }
          }}
        />
        <section
          className="detail-panel"
          data-visible={wide || (!chatVisible && !terminalVisible && !shellVisible)}
          aria-label="Details"
        >
          {wide && (
            <div className="tabs panel-tabs" role="tablist">
              {DETAILS.map((name) => (
                <button
                  key={name}
                  role="tab"
                  aria-selected={panel === name}
                  className={panel === name ? 'tab is-active' : 'tab'}
                  onClick={() => selectTab(name)}
                >
                  <WorkspaceIcon name={panelIcons[name]} />
                  {name}
                  {name === 'Runs' && <span className="count">{detail.runs.length}</span>}
                  {name === 'Events' && (
                    <span className="count" aria-hidden="true">
                      {events.length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          <div className="tab-body">
            {selected === 'Diff' && (
              <DiffTab
                taskId={taskId}
                headSha={current.head_sha}
                connectionCount={connectionCount}
              />
            )}
            {selected === 'Artifacts' && (
              <ArtifactsTab
                taskId={taskId}
                agent={agentName(current.agent_type)}
                runs={detail.runs}
                items={artifacts}
                selected={artifactId}
                onSelect={setArtifactId}
              />
            )}
            {selected === 'Events' && <EventsTab events={events} runs={detail.runs} />}
            {selected === 'Runs' && (
              <RunsTab
                runs={detail.runs}
                events={events}
                card={current}
                onSelectRun={(number) => {
                  selectTab('Chat')
                  setJump({ number })
                }}
              />
            )}
          </div>
        </section>
      </div>
      {wide && !isArchived && !dockOpen && (
        <div className="shell-dock">
          <button className="ghost" aria-expanded={false} onClick={() => selectTab('Shell')}>
            <span aria-hidden="true" className="font-mono">
              &gt;_{' '}
            </span>
            {hasOpenedShell ? 'Show shell' : 'Open shell'}
          </button>
          <span className="shell-cwd" title={detail.worktree_path ?? undefined}>
            {detail.worktree_path}
          </span>
        </div>
      )}
      {shellVisible && isArchived && (
        <p className="shell-placeholder">The worktree was removed when the task was archived.</p>
      )}
      {wide && shellVisible && !isArchived && (
        <ResizeHandle
          label="Resize shell height"
          orientation="horizontal"
          fromEnd
          minimum={24}
          maximum={56}
          initial={34}
          value={height}
          onChange={(next) => {
            setExpanded(next === 56)
            if (next < 56) setDockHeight(next)
          }}
        />
      )}
      {!isArchived && hasOpenedShell && (
        <div
          className="shell-host"
          hidden={!shellVisible}
          style={wide ? { flexBasis: height + '%' } : undefined}
        >
          <TerminalDock
            onExpand={() => setExpanded(true)}
            taskId={taskId}
            isAgentWorking={current.has_open_run}
            visible={shellVisible}
            dockControls={
              wide && (
                <>
                  <button
                    className="frame-control"
                    aria-label={expanded ? 'Restore height' : 'Expand shell'}
                    title={expanded ? 'Restore height' : 'Expand shell'}
                    onClick={() => setExpanded(!expanded)}
                  >
                    <WorkspaceIcon name={expanded ? 'restore' : 'expand'} />
                  </button>
                  <button
                    className="frame-control"
                    aria-expanded={true}
                    aria-label="Collapse shell"
                    title="Collapse shell"
                    onClick={hideShell}
                  >
                    <WorkspaceIcon name="chevron" />
                  </button>
                </>
              )
            }
          />
        </div>
      )}
    </div>
  )
}
