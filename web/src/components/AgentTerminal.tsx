import { useEffect, useMemo, useRef, useState } from 'react'

import { runReason } from '../timeline'
import { clockTime } from '../format'
import type { EventRow, Run } from '../types'

interface Entry {
  event: EventRow
  command: string
  result?: EventRow
}

// The Claude SDK reports output separately. Codex may repeat the command in its result.
// A reused tool ID must never associate an output with a different run.
function terminalEntries(events: EventRow[]): Entry[] {
  const entries: Entry[] = []
  const pending = new Map<string, Entry>()
  for (const event of events) {
    const { payload } = event
    if (
      event.type === 'agent_message' &&
      payload.kind === 'message' &&
      typeof payload.text === 'string' &&
      payload.text.trim()
    ) {
      entries.push({ event, command: payload.text })
      continue
    }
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

/** Show task instructions and agent output beside the shared managed prompt. */
export function AgentTerminal({
  agentName,
  events,
  runs,
  reason,
  working,
}: {
  agentName: string
  events: EventRow[]
  runs: Run[]
  reason?: string
  working?: boolean
}) {
  const [filter, setFilter] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState(true)
  const groups = useMemo(() => {
    const prompts = new Map(
      runs.filter((run) => run.input_text?.trim()).map((run) => [run.id, run]),
    )
    const byRun = new Map<number | null, Entry[]>()
    for (const run of runs) byRun.set(run.id, [])
    for (const entry of terminalEntries(events)) {
      const id = entry.event.run_id
      const items = byRun.get(id)
      if (items) items.push(entry)
      else byRun.set(id, [entry])
    }
    return [...byRun]
      .filter(
        ([id, items]) =>
          (!filter || String(id) === filter) && (items.length || (id !== null && prompts.has(id))),
      )
      .map(([id, items]) => ({ id, items, prompt: id === null ? undefined : prompts.get(id) }))
  }, [filter, events, runs])
  const numbers = new Map(runs.map((run, i) => [run.id, i + 1]))
  useEffect(() => {
    if (follow && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [groups, follow, working])
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 text-xs">
        <strong className="text-source-agent-text">{agentName}</strong>
        <details className="relative text-text-muted">
          <summary className="cursor-pointer">Managed session</summary>
          <div className="absolute top-full left-0 z-10 mt-1 w-56 rounded-md border border-border bg-surface p-3 shadow-sm">
            Native takeover unavailable.{' '}
            {reason || 'This adapter has no verified handoff to an interactive session.'}
          </div>
        </details>
        <select
          aria-label="Filter session by run"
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
        aria-label="Agent session log"
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto bg-surface p-3"
        onScroll={(event) => {
          const el = event.currentTarget
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 40)
        }}
      >
        {!groups.length && (!working || filter) && (
          <p className="empty">No activity recorded for this run.</p>
        )}
        {groups.map(({ id, items, prompt }) => {
          const run =
            id === null ? 'No run' : numbers.has(id) ? `Run ${numbers.get(id)}` : `Run ID #${id}`
          const origin = prompt && runReason(prompt.trigger)
          return (
            <section key={id ?? 'none'} className="flex shrink-0 flex-col gap-2">
              {prompt && (
                <div className="font-mono text-xs whitespace-pre-wrap wrap-anywhere">
                  <strong className="text-accent">
                    {run} · {origin?.source === 'you' ? 'You' : origin?.reason} ›{' '}
                  </strong>
                  {prompt.input_text}
                </div>
              )}
              {items.map((entry) =>
                entry.event.type === 'agent_message' ? (
                  <div
                    key={entry.event.id}
                    className="font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere"
                  >
                    <strong className="text-source-agent-text">{agentName} › </strong>
                    {entry.command}
                  </div>
                ) : (
                  <Command entry={entry} key={entry.event.id} run={run} />
                ),
              )}
            </section>
          )
        })}
        {working && !filter && <p className="text-xs text-text-muted">{agentName} is working…</p>}
      </div>
      {!follow && (
        <button className="ghost text-xs" onClick={() => setFollow(true)}>
          Jump to latest ↓
        </button>
      )}
    </div>
  )
}
