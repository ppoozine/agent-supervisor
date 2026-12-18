import { StrictMode, type ComponentProps } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import * as api from '../api'
import { TerminalDock } from './TerminalDock'
import type { ShellTab } from './ShellTab'

vi.mock('../api', () => ({
  listTerminals: vi.fn(),
  createTerminal: vi.fn(),
  closeTerminal: vi.fn(),
  restartTerminal: vi.fn(),
  errorMessage: (error: Error) => error.message,
}))
vi.mock('./ShellTab', () => ({
  ShellTab: ({ terminalId, focused, onAction }: ComponentProps<typeof ShellTab>) => (
    <div data-focused={focused}>
      {terminalId}
      <button onClick={() => onAction('Close')}>Close</button>
      <button onClick={() => onAction('Restart')}>Restart</button>
    </div>
  ),
}))
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

const item = (id: string): api.TaskTerminal => ({
  id,
  default: false,
  shell: 'sh',
  state: 'running',
})
const button = (name: string) => screen.getByRole('button', { name })
const pane = (name: string) => screen.getByRole('region', { name })
const props = { taskId: 7, visible: true, isAgentWorking: false, onExpand: vi.fn() }

test('explicit open starts once, split creates a second terminal and rotation preserves both', async () => {
  vi.mocked(api.listTerminals).mockResolvedValue([])
  vi.mocked(api.createTerminal)
    .mockResolvedValueOnce(item('left'))
    .mockResolvedValueOnce(item('right'))
  render(
    <StrictMode>
      <TerminalDock {...props} isAgentWorking />
    </StrictMode>,
  )
  const first = await screen.findByText('left')
  expect(screen.getByRole('note').textContent).toMatch(/end up in the same commit/)
  fireEvent.click(button('Split right'))
  const second = await screen.findByText('right')
  expect(second.dataset.focused).toBe('true')
  fireEvent.pointerDown(first)
  expect(first.dataset.focused).toBe('true')
  expect(second.dataset.focused).toBe('false')
  const divider = screen.getByRole('separator', { name: 'Resize terminal panes' })
  fireEvent.keyDown(divider, { key: 'ArrowRight' })
  expect(divider.getAttribute('aria-valuenow')).toBe('52')
  fireEvent.keyDown(divider, { key: 'End' })
  expect(divider.getAttribute('aria-valuenow')).toBe('70')
  fireEvent.click(button('Split down'))
  expect(divider.getAttribute('aria-orientation')).toBe('horizontal')
  expect(divider.getAttribute('aria-valuenow')).toBe('50')
  fireEvent.keyDown(divider, { key: 'ArrowUp' })
  expect(divider.getAttribute('aria-valuenow')).toBe('48')
  fireEvent.click(button('Split right'))
  expect(divider.getAttribute('aria-valuenow')).toBe('70')
  fireEvent.doubleClick(divider)
  expect(divider.getAttribute('aria-valuenow')).toBe('50')
  fireEvent.click(button('Split down'))
  expect(props.onExpand).toHaveBeenCalledTimes(2)
  expect(first.closest('[data-direction]')?.getAttribute('data-direction')).toBe('down')
  fireEvent.click(button('Unsplit'))
  expect(second.closest('[hidden]')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Pair with existing terminal'), {
    target: { value: 'right' },
  })
  expect(screen.getByText('right')).toBe(second)
  expect(second.closest('[hidden]')).toBeNull()
  expect(api.createTerminal).toHaveBeenCalledTimes(2)
})

test('restores exited terminals without spawning, confirms by ID and only closes the selected tab', async () => {
  vi.mocked(api.listTerminals).mockResolvedValue([
    { ...item('first'), state: 'exited' },
    item('second'),
  ])
  vi.mocked(api.restartTerminal).mockResolvedValue(item('first'))
  vi.mocked(api.closeTerminal).mockResolvedValue({ closed: true })
  render(<TerminalDock {...props} />)
  await screen.findByText('first')
  expect(api.createTerminal).not.toHaveBeenCalled()
  fireEvent.click(button('Restart'))
  fireEvent.click(button('Cancel'))
  expect(api.restartTerminal).not.toHaveBeenCalled()
  fireEvent.click(button('Restart'))
  fireEvent.click(button('Restart terminal'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(api.restartTerminal).toHaveBeenCalledWith(7, 'first')
  fireEvent.click(button('Shell 2'))
  fireEvent.click(within(pane('Shell 2')).getByText('Close'))
  expect(screen.getByRole('dialog').textContent).toContain('second')
  expect(api.closeTerminal).not.toHaveBeenCalled()
  fireEvent.click(button('Close terminal'))
  await waitFor(() => expect(screen.queryByText('second')).toBeNull())
  expect(api.closeTerminal).toHaveBeenCalledWith(7, 'second')
  expect(pane('Shell 1').textContent).toContain('first')
})

test('a failed lookup never creates a shell and a full dock can still pair existing ones', async () => {
  vi.mocked(api.listTerminals)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(Array.from({ length: 8 }, (_, i) => item(String(i))))
  render(<TerminalDock {...props} />)
  expect((await screen.findByRole('alert')).textContent).toBe('offline')
  fireEvent.click(button('Refresh terminals'))
  await screen.findByRole('button', {name: 'Shell 8'})
  expect((button('New terminal') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Pair with existing terminal'), { target: { value: '7' } })
  expect(pane('Shell 8')).toBeTruthy()
  expect(api.createTerminal).not.toHaveBeenCalled()
})
