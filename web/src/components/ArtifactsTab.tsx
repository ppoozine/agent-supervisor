import { useState } from 'react'

import { Markdown, parseBlocks } from '../markdown'
import type { EventRow, Run } from '../types'

export interface Artifact {
  id: string
  eventId: number
  runId: number | null
  language: string
  text: string
}

/** Index complete, labelled snippets in public agent replies, preserving event order. */
export function collectArtifacts(events: EventRow[]): Artifact[] {
  const artifacts: Artifact[] = []
  for (const event of events) {
    const { kind, text } = event.payload
    if (event.type !== 'agent_message' || kind !== 'message' || typeof text !== 'string') continue
    for (const [index, block] of parseBlocks(text.trim()).entries()) {
      if (block.kind !== 'code' || !block.language || !block.text.trim()) continue
      artifacts.push({
        id: `e${event.id}-${index}`,
        eventId: event.id,
        runId: event.run_id,
        language: block.language,
        text: block.text,
      })
    }
  }
  return artifacts
}

interface Props {
  taskId: number
  agent: string
  runs: Run[]
  items: Artifact[]
  selected: string | null
  onSelect: (id: string) => void
}

/** Preview a message excerpt without loading files or embedding agent HTML. */
export function ArtifactsTab({ taskId, agent, runs, items, selected, onSelect }: Props) {
  const [sourceId, setSourceId] = useState<string | null>(null)
  const item = items.find((entry) => entry.id === selected) ?? items[0]
  if (!item)
    return (
      <p className="empty">
        No artifacts yet. Ask the agent to include a fenced Markdown, HTML, JSON, CSV or text block
        in its reply.
      </p>
    )
  const run = [...runs].sort((a, b) => a.id - b.id).findIndex((entry) => entry.id === item.runId)
  const source = sourceId === item.id
  const markdown = ['md', 'markdown'].includes(item.language)
  return (
    <div className="flex flex-col gap-3 p-4">
      <label className="flex items-center gap-2 text-xs text-text-muted">
        Chat excerpts
        <select
          className="min-w-0 flex-1"
          value={item.id}
          onChange={(event) => onSelect(event.target.value)}
        >
          {items.map((entry, i) => (
            <option key={entry.id} value={entry.id}>
              {i + 1} · {entry.language.toUpperCase()} · Event #{entry.eventId}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
        Task #{taskId} · {agent} ·{' '}
        {run >= 0 ? `Run ${run + 1}` : item.runId === null ? 'No run' : `Run ID #${item.runId}`} ·
        Event #{item.eventId}
        {markdown && (
          <button className="btn ml-auto" onClick={() => setSourceId(source ? null : item.id)}>
            {source ? 'Preview' : 'Source'}
          </button>
        )}
      </div>
      <div className="rounded-md border border-border bg-surface p-4 wrap-anywhere">
        {markdown && !source ? (
          <Markdown text={item.text} />
        ) : (
          <pre className="m-0 overflow-auto font-mono text-xs leading-relaxed">{item.text}</pre>
        )}
      </div>
    </div>
  )
}
