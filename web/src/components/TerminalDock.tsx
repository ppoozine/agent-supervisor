import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import {
  closeTerminal,
  createTerminal,
  errorMessage,
  listTerminals,
  restartTerminal,
  type TaskTerminal,
} from '../api'
import { ResizeHandle } from './ResizeHandle'
import { WorkspaceIcon } from './WorkspaceBar'
import { Dialog } from './Dialog'
import { ShellTab, type Status } from './ShellTab'

interface Props {
  taskId: number
  visible: boolean
  isAgentWorking: boolean
  dockControls?: ReactNode
  onExpand: () => void
}

type Direction = 'right' | 'down'
type Confirmation = { action: 'Restart' | 'Close'; item: TaskTerminal; label: string }

/** Switch and pair terminals by daemon ID, keeping visited xterm instances connected. */
export function TerminalDock({ taskId, visible, isAgentWorking, dockControls, onExpand }: Props) {
  const [items, setItems] = useState<TaskTerminal[]>([])
  const [focus, setFocus] = useState('')
  const [pair, setPair] = useState<string[]>([])
  const [ratios, setRatios] = useState({ right: 50, down: 50 })
  const [direction, setDirection] = useState<Direction>('right')
  const [visited, setVisited] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<Record<string, Status>>({})
  const [revisions, setRevisions] = useState<Record<string, number>>({})
  const [focusRequest, setFocusRequest] = useState(0)
  const activeTab = useRef<HTMLButtonElement>(null)
  const ended = useRef(new Set<string>())
  const [confirm, setConfirm] = useState<Confirmation | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)
  const onStatus = useCallback((id: string, value: Status) => {
    if (value === 'ended') ended.current.add(id)
    else ended.current.delete(id)
    setStatus((previous) => ({ ...previous, [id]: value }))
  }, [])

  // Only the first explicit Open shell may start a process when the list is empty.
  const refresh = useCallback(
    async (initial = false) => {
      const request = ++generation.current
      setError(null)
      try {
        let loaded = await listTerminals(taskId)
        if (request !== generation.current) return
        if (initial && !loaded.length) loaded = [await createTerminal(taskId)]
        if (request !== generation.current) return
        // A terminal restarted in another window after exit has no live socket to notify us.
        const changed = loaded.filter(
          (item) => item.state === 'running' && ended.current.has(item.id),
        )
        if (changed.length)
          setRevisions((previous) => {
            const next = { ...previous }
            for (const item of changed) next[item.id] = (next[item.id] ?? 0) + 1
            return next
          })
        setItems(loaded)
      } catch (failure) {
        if (request === generation.current) setError(errorMessage(failure))
      } finally {
        if (request === generation.current) setBusy(false)
      }
    },
    [taskId],
  )

  useEffect(() => {
    void refresh(true)
    return () => {
      generation.current++
    }
  }, [refresh])

  useEffect(() => {
    if (busy || confirm || !visible) return
    const sync = () => void refresh()
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [busy, confirm, visible, refresh])

  const ids = items.map((item) => item.id)
  const remaining = pair.filter((id) => ids.includes(id))
  const active = ids.includes(focus) ? focus : (remaining[0] ?? ids[0])
  const split = remaining.length === 2 && remaining.includes(active)
  const panes = split ? remaining : [active]
  const full = items.length >= 8
  const labelFor = (id: string) => `Shell ${ids.indexOf(id) + 1}`

  useEffect(() => {
    if (!active) return
    activeTab.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    setVisited((current) => (current.has(active) ? current : new Set([...current, active])))
  }, [active])

  const select = (id: string) => {
    if (!panes.includes(id)) setPair([])
    setFocus(id)
  }

  const showPair = (id: string, axis: Direction) => {
    setDirection(axis)
    setPair([active, id])
    setFocus(id)
    if (axis === 'down') onExpand()
  }

  const mutate = async (operation: () => Promise<void>) => {
    if (busy) return
    generation.current++
    setBusy(true)
    setError(null)
    try {
      await operation()
      setConfirm(null)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const add = (axis?: Direction) =>
    void mutate(async () => {
      const item = await createTerminal(taskId)
      setItems((current) => [...current, item])
      if (axis && active) showPair(item.id, axis)
      else select(item.id)
    })

  const apply = ({ action, item }: Confirmation) =>
    void mutate(async () => {
      const id = item.id
      if (action === 'Close') {
        await closeTerminal(taskId, id)
        setItems((current) => current.filter((other) => other.id !== id))
        setPair([])
        setFocus(panes.find((other) => other !== id) ?? ids.find((other) => other !== id) ?? '')
      } else {
        const updated = await restartTerminal(taskId, id)
        setItems((current) => current.map((other) => (other.id === id ? updated : other)))
        // An exited shell has no socket left to receive the restart notice.
        if (status[id] !== 'connected')
          setRevisions((previous) => ({ ...previous, [id]: (previous[id] ?? 0) + 1 }))
      }
    })

  return (
    <>
      <div className="terminal-strip">
        <div role="group" aria-label="Terminals" className="flex min-w-24 overflow-x-auto">
          {items.map((item) => (
            <button
              key={item.id}
              ref={item.id === active ? activeTab : undefined}
              className="terminal-tab"
              aria-pressed={item.id === active}
              data-shown={panes.includes(item.id)}
              title={`${item.shell} · ${item.id}`}
              onClick={() => {
                select(item.id)
                setFocusRequest((value) => value + 1)
              }}
            >
              <span
                aria-hidden="true"
                className={`shell-status is-${status[item.id] ?? (item.state === 'running' ? 'connected' : 'ended')}`}
              />
              {labelFor(item.id)}
            </button>
          ))}
        </div>
        <button
          className="ghost"
          aria-label="New terminal"
          title={full ? 'Eight terminals open. Close one to add another.' : 'New terminal'}
          disabled={busy || full}
          onClick={() => add()}
        >
          <WorkspaceIcon name="add" />
        </button>
        <span className="flex-1" />
        {active && (
          <>
            {(['right', 'down'] as const).map((axis) => (
              <button
                key={axis}
                className="ghost"
                aria-label={`Split ${axis}`}
                title={split ? `Arrange panes ${axis}` : `Split ${axis} with a new terminal`}
                disabled={busy || (!split && full)}
                onClick={() => {
                  if (!split) add(axis)
                  else {
                    setDirection(axis)
                    if (axis === 'down') onExpand()
                  }
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  className="fill-none stroke-current stroke-[1.3]"
                  aria-hidden="true"
                >
                  <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
                  <path d={axis === 'right' ? 'M8 3v10' : 'M2 8h12'} />
                </svg>
              </button>
            ))}
            {split ? (
              <button className="ghost" onClick={() => setPair([])}>
                Unsplit
              </button>
            ) : (
              items.length > 1 && (
                <select
                  aria-label="Pair with existing terminal"
                  value=""
                  className="w-20 text-xs"
                  onChange={(event) => showPair(event.target.value, direction)}
                >
                  <option value="" disabled>
                    Pair…
                  </option>
                  {ids
                    .filter((id) => id !== active)
                    .map((id) => (
                      <option key={id} value={id}>
                        {labelFor(id)}
                      </option>
                    ))}
                </select>
              )
            )}
          </>
        )}
        <button
          className="ghost"
          aria-label="Refresh terminals"
          title="Refresh terminals"
          disabled={busy}
          onClick={() => void refresh()}
        >
          <WorkspaceIcon name="refresh" />
        </button>
        {dockControls}
      </div>
      {isAgentWorking && (
        <p className="shell-warning" role="note">
          The agent is working in this worktree. Files you change here end up in the same commit.
        </p>
      )}
      {error && !confirm && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {!active && (
        <div className="m-auto p-3 text-xs text-text-muted">
          {busy ? 'Loading terminals…' : <span>No terminals open. Select ＋ to start one.</span>}
        </div>
      )}
      {active && (
        <div className="terminal-panes" data-direction={direction} data-split={split}>
          {items.map((item) => {
            const id = item.id
            const shown = panes.includes(id)
            if (!shown && !visited.has(id)) return null
            const label = labelFor(id)
            return (
              <section
                key={id}
                aria-label={label}
                hidden={!shown}
                data-focused={active === id}
                style={{
                  order: panes.indexOf(id) * 2,
                  flexGrow: panes[0] === id ? ratios[direction] : 100 - ratios[direction],
                }}
                className="terminal-pane"
                onPointerDown={() => setFocus(id)}
                onFocus={() => setFocus(id)}
              >
                <ShellTab
                  key={revisions[id] ?? 0}
                  taskId={taskId}
                  terminalId={id}
                  label={label}
                  focused={id === active}
                  focusRequest={focusRequest}
                  visible={visible && shown}
                  onStatus={onStatus}
                  onAction={(action) => {
                    setError(null)
                    setConfirm({ action, item, label })
                  }}
                />
              </section>
            )
          })}
          {split && (
            <ResizeHandle
              label="Resize terminal panes"
              orientation={direction === 'right' ? 'vertical' : 'horizontal'}
              minimum={30}
              maximum={70}
              initial={50}
              value={ratios[direction]}
              onChange={(value) => setRatios((current) => ({ ...current, [direction]: value }))}
            />
          )}
        </div>
      )}
      {confirm && (
        <Dialog
          title={`${confirm.action} ${confirm.label}?`}
          submitLabel={confirm.action === 'Close' ? 'Close terminal' : 'Restart terminal'}
          isBusy={busy}
          error={error}
          onClose={() => {
            setConfirm(null)
            setError(null)
          }}
          onSubmit={() => apply(confirm)}
        >
          <p>
            Task #{taskId} · {confirm.item.shell} · {confirm.item.id.slice(0, 8)}
          </p>
          <p>
            This ends the process in {confirm.label} and discards its output. Other terminals stay
            open.
          </p>
        </Dialog>
      )}
    </>
  )
}
