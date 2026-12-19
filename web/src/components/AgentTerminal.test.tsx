import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'

import { makeEvent } from '../testing'
import type { Run } from '../types'
import { AgentTerminal } from './AgentTerminal'

afterEach(cleanup)

test('reused IDs only match their own run, and filtering excludes unrelated events', () => {
  const runs: Run[] = [1, 2].map((id) => ({
    id,
    task_id: 7,
    trigger: 'initial',
    input_text: `request ${id}`,
    source_head_sha: null,
    started_at: '2026-12-18T00:00:00Z',
    ended_at: null,
    exit_status: null,
    tokens_in: null,
    tokens_out: null,
    cost_usd: null,
  }))
  const events = [
    makeEvent(0, 'agent_message', { kind: 'message', text: 'No commands needed.' }),
    makeEvent(1, 'command', { phase: 'started', tool_use_id: 'same', command: 'first' }),
    {
      ...makeEvent(2, 'command', { phase: 'started', tool_use_id: 'same', command: 'second' }),
      run_id: 2,
    },
    makeEvent(3, 'command', { phase: 'finished', tool_use_id: 'same', output: 'only first' }),
    {
      ...makeEvent(4, 'permission_denied', { tool: 'Bash', reason: 'policy', input: 'sensitive' }),
      run_id: 2,
    },
    {
      ...makeEvent(5, 'command', {
        phase: 'finished',
        command: 'unpaired',
        output: 'complete',
        exit_code: 0,
      }),
      run_id: 2,
    },
  ]
  render(<AgentTerminal runs={runs} events={events} agentName="Fake" />)
  const log = screen.getByRole('log')
  expect(log.textContent).toContain('You › request 1')
  expect(log.textContent).toContain('Fake › No commands needed.')
  expect(log.querySelector('article')?.textContent).toContain('only first')
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } })
  expect(log.textContent).not.toContain('request 1')
  expect(log.textContent).not.toContain('No commands needed.')
  expect(log.textContent).toContain('request 2')
  expect(log.textContent).not.toContain('first')
  expect(log.textContent).toContain('second')
  expect(log.textContent).toContain('Start recorded')
  expect(log.textContent).toContain('Blocked · Bash')
  expect(log.textContent).toContain('policy')
  expect(log.textContent).not.toContain('sensitive')
  expect(log.textContent).toContain('Exit 0')
  expect(log.textContent).toContain('complete')
  expect(screen.getByText(/no verified handoff/)).toBeTruthy()
})
