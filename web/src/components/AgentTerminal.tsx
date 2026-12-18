import { useEffect, useMemo, useRef, useState } from 'react'

import { clockTime } from '../format'
import type { EventRow, Run } from '../types'

interface Entry {
  event: EventRow
  command: string
  result?: EventRow
}

// The Claude SDK reports output separately. Codex may repeat the command in its result.
// A reused tool ID must never associate an output with a different run.
function commandEntries(events: EventRow[]): Entry[] {
  const entries: Entry[] = []
  const pending = new Map<string, Entry>()
  for (const event of events) {
    const { payload } = event
    if (event.type === 'permission_denied') {
      entries.push({ event, command: `Blocked · ${String(payload.tool ?? 'Tool')}`, result: event })
      continue
    }
    if (event.type !== 'command') continue
    const key =
      event.run_id !== null && typeof payload.tool_use_id === 'string' && payload.tool_use_id
        ? `${event.run_id}:${payload.tool_use_id}`
        : null
    const command = typeof payload.command === 'string' ? payload.command : ''
    const entry: Entry = { event, command }
    if (payload.phase === 'finished') {
      const start = key && pending.get(key)
      if (start) {
        start.result = event
        pending.delete(key)
        continue
      }
      entry.result = event
    } else if (key) pending.set(key, entry)
    entries.push(entry)
  }
  return entries
}

function Command({ entry, run }: { entry: Entry; run: string }) {
  const { event, command, result } = entry
  const denied = event.type === 'permission_denied'
  const payload = result?.payload
  const output = denied ? payload?.reason : payload?.output
  const failed =
    denied ||
    payload?.is_error === true ||
    (typeof payload?.exit_code === 'number' && payload.exit_code !== 0)
  const outcome = denied
    ? 'Denied'
    : typeof payload?.exit_code === 'number'
      ? `Exit ${payload.exit_code}`
      : failed
        ? 'Failed'
        : result
          ? 'Finished'
          : 'Start recorded'
  return (
    <article className="shrink-0 rounded-md border border-border bg-bg px-4 py-3">
      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
        <span>{run}</span>
        <span>{clockTime(event.ts)}</span>
        <span>
          #{event.id}
          {result && result.id !== event.id && ` → #${result.id}`}
        </span>
        <span className={`ml-auto ${failed ? 'text-danger' : result ? 'text-success' : ''}`}>
          {outcome}
        </span>
      </div>
      <pre className="m-0 font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-text">
        {!denied && command && (
          <span className="text-source-agent-text" aria-hidden="true">
            ${' '}
          </span>
        )}
        {command || 'Command output'}
      </pre>
      {output != null && output !== '' && (
        <pre className="mt-1 mb-0 font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-text-muted">
          {typeof output === 'string' ? output : JSON.stringify(output, null, 2)}
        </pre>
      )}
    </article>
  )
}

/** A read-only view of managed events. No PTY, session control or command input. */
export function AgentTerminal({
  agentName,
  events,
  runs,
  reason,
}: {
  agentName: string
  events: EventRow[]
  runs: Run[]
  reason?: string
}) {
  const [filter, setFilter] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState(true)
  const entries = useMemo(
    () => commandEntries(filter ? events.filter((e) => String(e.run_id) === filter) : events),
    [filter, events],
  )
  const numbers = new Map(runs.map((run, i) => [run.id, i + 1]))
  useEffect(() => {
    if (follow && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [entries, follow])
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 text-xs">
        <strong className="text-source-agent-text">{agentName}</strong>
        <span>Command log</span>
        <span className="rounded-sm bg-surface-raised px-2 py-1 text-text-muted">Read only</span>
        <select
          aria-label="Filter commands by run"
          className="ml-auto text-xs"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value)
            setFollow(true)
          }}
        >
          <option value="">All runs</option>
          {runs.map((run, i) => (
            <option key={run.id} value={run.id}>
              Run {i + 1}
            </option>
          ))}
        </select>
      </div>
      <div
        ref={log}
        role="log"
        aria-label="Recorded agent commands"
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto bg-surface p-3"
        onScroll={(event) => {
          const el = event.currentTarget
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 40)
        }}
      >
        {!entries.length && <p className="empty">No commands or permission denials recorded.</p>}
        {entries.map((entry) => {
          const id = entry.event.run_id
          const run =
            id === null ? 'No run' : numbers.has(id) ? `Run ${numbers.get(id)}` : `Run ID #${id}`
          return <Command entry={entry} key={entry.event.id} run={run} />
        })}
      </div>
      {!follow && (
        <button className="ghost text-xs" onClick={() => setFollow(true)}>
          Jump to latest ↓
        </button>
      )}
      <div className="max-h-[40%] overflow-auto border-t border-border bg-surface px-4 py-3 text-xs leading-relaxed text-text-muted">
        <strong className="text-text">Native takeover unavailable. </strong>
        {reason || 'This adapter has no verified handoff to an interactive session.'}
      </div>
    </div>
  )
}
