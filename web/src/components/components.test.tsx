import type { ReactNode } from 'react'
import { ThemeProvider } from '../theme'
import { App } from '../App'
import { Sidebar } from './Sidebar'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import * as api from '../api'
import { makeCard, makeDetail, makeEvent } from '../testing'
import type { Project, ServerConfig, Setup, ToolStatus } from '../types'
import { AddProjectForm } from './AddProjectForm'
import { Board } from './Board'
import { DiffTab } from './DiffTab'
import { NewTaskDialog } from './NewTaskDialog'
import { SettingsPage } from './SettingsPage'
import { AgentNames, TaskCard } from './TaskCard'
import { TaskPage } from './TaskPage'

// The dock and its xterm connections have their own tests.
vi.mock('./TerminalDock', () => ({
  TerminalDock: ({ taskId, dockControls }: { taskId: number; dockControls?: ReactNode }) => (
    <>
      {' '}
      <div>Shell for task {taskId}</div>
      {dockControls}
    </>
  ),
}))

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  listProjects: vi.fn(),
  listAgents: vi.fn(),
  listTasks: vi.fn(),
  addProject: vi.fn(),
  createTask: vi.fn(),
  getTask: vi.fn(),
  listEventsAfter: vi.fn(),
  sendMessage: vi.fn(),
  stopTask: vi.fn(),
  archiveTask: vi.fn(),
  listTerminals: vi.fn().mockResolvedValue([]),
  getDiff: vi.fn(),
  getSetup: vi.fn(),
  checkSetup: vi.fn(),
  // Never resolves: the settings tests are about the tools, not the usage totals.
  getUsage: vi.fn(() => new Promise(() => undefined)),
  // Same for the limits, unless a test gives it a result.
  getConfig: vi.fn(() => new Promise(() => undefined)),
}))

const project: Project = {
  id: 1,
  name: 'demo',
  repo_path: '/repos/demo',
  github_repo: 'owner/demo',
  default_branch: 'main',
  require_review: false,
}
const agents = [
  { agent_type: 'claude_code', display_name: 'Claude Code', usable: true, reports_cost: true },
  { agent_type: 'codex', display_name: 'Codex', usable: true, reports_cost: false },
]

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

function button(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name }) as HTMLButtonElement
}

const onTaskChanged = vi.fn()
const run = {
  id: 1,
  task_id: 7,
  trigger: 'initial',
  input_text: null as string | null,
  source_head_sha: null,
  started_at: '2026-11-19T10:00:00+00:00',
  ended_at: '2026-11-19T10:03:00+00:00' as string | null,
  exit_status: 'success' as string | null,
  tokens_in: 10,
  tokens_out: 5,
  cost_usd: null,
}
const idle = makeCard({ has_open_run: false, column: 'Needs you', label: 'Stopped' })

function renderTaskPage(card = makeCard(), shellSlot?: HTMLDivElement) {
  vi.mocked(api.getTask).mockResolvedValue(makeDetail(card))
  vi.mocked(api.listEventsAfter).mockResolvedValue([
    makeEvent(1, 'agent_message', { kind: 'message', text: 'working on it' }),
    makeEvent(2, 'pushed', { branch: 'asv/task-7', head_sha: 'abcdef123456' }),
  ])
  return render(
    <TaskPage
      shellSlot={shellSlot}
      taskId={card.id}
      card={card}
      project={project}
      connectionCount={1}
      subscribeToEvents={() => () => undefined}
      onTaskChanged={onTaskChanged}
    />,
  )
}

test('a card shows the title, branch, label from the api and estimated cost', () => {
  render(<TaskCard card={makeCard({ label: 'Fixing CI' })} />)

  expect(screen.getByText('Add a power function')).toBeTruthy()
  expect(screen.getByText('asv/task-7-add-power')).toBeTruthy()
  expect(screen.getByText('Fixing CI')).toBeTruthy()
  expect(screen.getByText(/~\$0\.42/)).toBeTruthy()
  expect(screen.queryByText(/PR #/)).toBeNull()
})

test('a card for an agent without cost shows tokens, and the pr once there is one', () => {
  const card = makeCard({ agent_type: 'codex', cost_usd: null, pr_number: 12, pr_state: 'open' })

  render(<TaskCard card={card} />)

  expect(screen.getByText(/12\.3k tok/)).toBeTruthy()
  expect(screen.queryByText(/\$/)).toBeNull()
  expect(screen.getByText(/PR #12/)).toBeTruthy()
})

test('the board puts each card in the column the api names', () => {
  const cards = [
    makeCard({ id: 1, title: 'one', column: 'Needs you', label: 'Stopped' }),
    makeCard({ id: 2, title: 'two', column: 'Ready to merge', label: 'Ready' }),
    makeCard({ id: 3, title: 'three', column: 'Archive', label: 'Merged' }),
  ]

  render(<Board cards={cards} projects={[project]} />)

  expect(screen.getByRole('region', { name: 'Needs you' }).textContent).toContain('one')
  expect(screen.getByRole('region', { name: 'Ready to merge' }).textContent).toContain('two')
  expect(screen.queryByText('three')).toBeNull()
})

test('the project filter shows one project on the board', () => {
  const other: Project = { ...project, id: 2, name: 'api-service' }
  const cards = [
    makeCard({ id: 1, title: 'one', project_id: 1 }),
    makeCard({ id: 2, title: 'two', project_id: 2, column: 'Needs you' }),
  ]
  const select = vi.fn()
  const view = render(
    <Board cards={cards} projects={[project, other]} onSelectProject={select} />,
  )
  expect(screen.getByText('2 active · 1 need you')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Project: All projects' }))
  const options = within(screen.getByRole('listbox', { name: 'Project' })).getAllByRole('option')
  expect(options.map((option) => option.textContent)).toEqual([
    '✓All projects 2',
    `${project.name} 1`,
    'api-service 1',
    'Add project…',
  ])
  fireEvent.click(options[2])
  expect(select).toHaveBeenCalledWith(2)
  expect(document.activeElement).toBe(button('Project: All projects'))
  expect(screen.queryByRole('listbox')).toBeNull()

  view.rerender(
    <Board cards={cards} projects={[project, other]} selectedProjectId={2} onSelectProject={select} />,
  )
  expect(screen.queryByText('one')).toBeNull()
  expect(screen.getByText('two')).toBeTruthy()
  expect(screen.getByText('1 active · 1 need you')).toBeTruthy()
  // The filter button already names the project, so the rest stays short.
  expect(screen.getByRole('button', { name: 'New task' })).toBeTruthy()
  expect(screen.getAllByText('Nothing here').length).toBeGreaterThan(0)
})

test('the archive lists finished tasks, filtered by outcome and searched by title or branch', async () => {
  const { Archive } = await import('./Archive')
  const cards = [
    makeCard({ id: 1, title: 'merged one', column: 'Archive', pr_number: 4, pr_state: 'merged', archived_at: '2026-11-20T10:00:00Z' }),
    makeCard({ id: 2, title: 'closed one', column: 'Archive', pr_number: 5, pr_state: 'closed', archived_at: '2026-11-21T10:00:00Z', branch: 'asv/task-2-special' }),
    makeCard({ id: 3, title: 'dropped', column: 'Archive', archived_at: '2026-11-22T10:00:00Z' }),
    makeCard({ id: 4, title: 'still working' }),
  ]
  render(
    <Archive
      cards={cards}
      projects={[project]}
      selectedProjectId={null}
      onSelectProject={vi.fn()}
      onAddProject={vi.fn()}
    />,
  )
  const titles = (): string[] =>
    within(screen.getByRole('table', { name: 'Archived tasks' }))
      .queryAllByRole('link')
      .map((link) => link.textContent ?? '')
  expect(titles()).toEqual(['dropped', 'closed one', 'merged one'])
  expect(screen.getByRole('button', { name: 'All 3' }).getAttribute('aria-pressed')).toBe('true')

  fireEvent.click(screen.getByRole('button', { name: 'Merged 1' }))
  expect(titles()).toEqual(['merged one'])
  fireEvent.click(screen.getByRole('button', { name: 'Archived by you 1' }))
  expect(titles()).toEqual(['dropped'])
  fireEvent.click(screen.getByRole('button', { name: 'All 3' }))
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search title or branch' }), {
    target: { value: 'SPECIAL' },
  })
  expect(titles()).toEqual(['closed one'])
  fireEvent.click(button('Merged 1'))
  expect(titles()).toEqual([])
  fireEvent.click(button('Clear search and outcome'))
  expect(titles()).toEqual(['dropped', 'closed one', 'merged one'])
})

test('a new task is sent with the chosen project and agent', async () => {
  const created = vi.fn()
  vi.mocked(api.createTask).mockResolvedValue(makeDetail())
  render(
    <NewTaskDialog projects={[project]} agents={agents} onCreated={created} onClose={vi.fn()} />,
  )

  fireEvent.click(screen.getByRole('radio', { name: /Codex/ }))
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'add cube(x)' } })
  fireEvent.click(button('Start task'))

  await waitFor(() => expect(created).toHaveBeenCalled())
  expect(api.createTask).toHaveBeenCalledWith({
    project_id: 1,
    agent_type: 'codex',
    title: null,
    prompt: 'add cube(x)',
  })
})

test('Ctrl+Enter in the description starts the task', async () => {
  const created = vi.fn()
  vi.mocked(api.createTask).mockResolvedValue(makeDetail())
  render(
    <NewTaskDialog projects={[project]} agents={agents} onCreated={created} onClose={vi.fn()} />,
  )
  const description = screen.getByLabelText('Description')

  fireEvent.change(description, { target: { value: 'add cube(x)' } })
  fireEvent.keyDown(description, { key: 'Enter', ctrlKey: true })

  await waitFor(() => expect(created).toHaveBeenCalled())
  expect(api.createTask).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'add cube(x)' }))
})

test('the shortcut does not start a task while no agent can be used', () => {
  const noneReady = agents.map((agent) => ({ ...agent, usable: false }))
  render(
    <NewTaskDialog projects={[project]} agents={noneReady} onCreated={vi.fn()} onClose={vi.fn()} />,
  )
  const description = screen.getByLabelText('Description')

  fireEvent.change(description, { target: { value: 'do it' } })
  fireEvent.keyDown(description, { key: 'Enter', metaKey: true })

  expect(api.createTask).not.toHaveBeenCalled()
})

test('a refused task shows the reason and keeps the form open', async () => {
  const created = vi.fn()
  vi.mocked(api.createTask).mockRejectedValue(
    new api.ApiError(422, 'invalid_request', 'unknown agent type: nope'),
  )
  render(
    <NewTaskDialog projects={[project]} agents={agents} onCreated={created} onClose={vi.fn()} />,
  )

  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'do it' } })
  fireEvent.click(button('Start task'))

  expect((await screen.findByRole('alert')).textContent).toBe('unknown agent type: nope')
  expect(created).not.toHaveBeenCalled()
  expect(button('Start task').disabled).toBe(false)
})

test('a project is added with its path and review setting', async () => {
  const added = vi.fn()
  vi.mocked(api.addProject).mockResolvedValue(project)
  render(<AddProjectForm onAdded={added} onClose={vi.fn()} />)

  fireEvent.change(screen.getByLabelText('Repo path'), { target: { value: ' /repos/demo ' } })
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(button('Add project'))

  await waitFor(() => expect(added).toHaveBeenCalledWith(project))
  expect(api.addProject).toHaveBeenCalledWith({ repo_path: '/repos/demo', require_review: true })
})

test('a project that cannot be added shows the reason', async () => {
  vi.mocked(api.addProject).mockRejectedValue(
    new api.ApiError(409, 'project_exists', '/repos/demo is already project 1'),
  )
  render(<AddProjectForm onAdded={vi.fn()} onClose={vi.fn()} />)

  fireEvent.change(screen.getByLabelText('Repo path'), { target: { value: '/repos/demo' } })
  fireEvent.click(button('Add project'))

  expect((await screen.findByRole('alert')).textContent).toBe('/repos/demo is already project 1')
})

test('stop is there only while a run is active', async () => {
  renderTaskPage(makeCard({ has_open_run: true }))
  await screen.findByText('working on it')
  expect(button('Stop').disabled).toBe(false)
  cleanup()

  renderTaskPage(makeCard({ has_open_run: false, column: 'Needs you', label: 'Stopped' }))
  await screen.findByText('working on it')
  expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
})

test('the header leaves out states that say nothing', async () => {
  renderTaskPage(
    makeCard({ review_state: 'none', merge_state: 'clean', ci_fix_attempts: 0, feedback_attempts: 0 }),
  )
  await screen.findByText('working on it')

  const header = screen.getByRole('banner')
  expect(header.textContent).not.toMatch(/no conflict|review —|fixes 0|comments 0/)
})

test('the task page shows the chat and the pull request link', async () => {
  renderTaskPage(makeCard({ pr_number: 12, pr_state: 'open' }))

  expect(await screen.findByText('working on it')).toBeTruthy()
  expect(screen.getByText(/Pushed abcdef12 to asv\/task-7/)).toBeTruthy()
  const link = screen.getByRole('link', { name: /PR #12/ }) as HTMLAnchorElement
  expect(link.href).toBe('https://github.com/owner/demo/pull/12')
})

test('a refused message shows the reason and keeps the text', async () => {
  vi.mocked(api.sendMessage).mockRejectedValue(
    new api.ApiError(409, 'task_not_runnable', 'task 7 cannot run again'),
  )
  renderTaskPage(idle)
  await screen.findByText('working on it')
  const input = screen.getByLabelText('Message') as HTMLTextAreaElement

  fireEvent.change(input, { target: { value: 'also add tests' } })
  fireEvent.click(button('Send'))

  expect((await screen.findByRole('alert')).textContent).toBe('task 7 cannot run again')
  expect(api.sendMessage).toHaveBeenCalledWith(7, 'also add tests')
  expect(input.value).toBe('also add tests')
})

test('Cmd+Enter sends a message; plain Enter and composing text do not', async () => {
  vi.mocked(api.sendMessage).mockResolvedValue(makeDetail())
  renderTaskPage(idle)
  await screen.findByText('working on it')
  const input = screen.getByLabelText('Message') as HTMLTextAreaElement

  fireEvent.change(input, { target: { value: 'also add tests' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true, isComposing: true })
  expect(api.sendMessage).not.toHaveBeenCalled()

  fireEvent.keyDown(input, { key: 'Enter', metaKey: true })

  await waitFor(() => expect(api.sendMessage).toHaveBeenCalledWith(7, 'also add tests'))
  await waitFor(() => expect(input.value).toBe(''))
})

test('Cmd+Enter does not send an empty message', async () => {
  renderTaskPage(idle)
  await screen.findByText('working on it')
  const input = screen.getByLabelText('Message')

  fireEvent.change(input, { target: { value: '   ' } })
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true })

  expect(api.sendMessage).not.toHaveBeenCalled()
})

test('while the agent is working a message can be drafted but not sent', async () => {
  renderTaskPage(makeCard({ has_open_run: true }))
  await screen.findByText('working on it')
  const input = screen.getByLabelText('Message') as HTMLTextAreaElement

  fireEvent.change(input, { target: { value: 'next, add docs' } })
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true })

  expect(screen.getByText(/The agent is working/)).toBeTruthy()
  expect(button('Send').disabled).toBe(true)
  expect(api.sendMessage).not.toHaveBeenCalled()
  expect(input.value).toBe('next, add docs')
})

test('an archived task or a merged PR takes no more messages; a closed PR still does', async () => {
  renderTaskPage(makeCard({ has_open_run: false, archived_at: '2026-11-19T11:00:00+00:00' }))
  await screen.findByText('working on it')
  expect(screen.queryByLabelText('Message')).toBeNull()
  expect(screen.getByText(/This task is archived/)).toBeTruthy()
  cleanup()

  renderTaskPage(makeCard({ has_open_run: false, pr_number: 12, pr_state: 'merged' }))
  await screen.findByText('working on it')
  expect(screen.getByText(/The pull request was merged/)).toBeTruthy()
  cleanup()

  // The PR may have been reopened on GitHub; the daemon checks when the message is sent.
  renderTaskPage(makeCard({ has_open_run: false, pr_number: 12, pr_state: 'closed' }))
  await screen.findByText('working on it')
  expect(screen.getByLabelText('Message')).toBeTruthy()
})

test('the header shows automatic rounds against their limits', async () => {
  renderTaskPage(makeCard({ ci_fix_attempts: 1, feedback_attempts: 2 }))
  await screen.findByText('working on it')

  expect(screen.getByText('fixes 1/3')).toBeTruthy()
  expect(screen.getByText('comments 2/5')).toBeTruthy()
})

test('the chat labels who each entry came from and keeps long content folded', async () => {
  const detail = makeDetail({
    runs: [
      { ...run, id: 1, trigger: 'initial', input_text: 'add power(base, exponent)' },
      {
        ...run,
        id: 2,
        trigger: 'ci_failure',
        input_text: 'CI failed\nlong log',
        started_at: '2026-11-19T10:05:00+00:00',
        ended_at: null,
        exit_status: null,
      },
    ],
  })
  vi.mocked(api.getTask).mockResolvedValue(detail)
  vi.mocked(api.listEventsAfter).mockResolvedValue([
    {
      ...makeEvent(1, 'agent_message', { kind: 'message', text: 'done with it' }),
      ts: '2026-11-19T10:01:00+00:00',
    },
    {
      ...makeEvent(2, 'review_comment', { kind: 'comment', author: 'alice', body: 'rename it' }),
      run_id: null,
      ts: '2026-11-19T10:02:00+00:00',
    },
    {
      ...makeEvent(3, 'command', { phase: 'started', tool_use_id: 't', command: 'pytest' }),
      run_id: 2,
      ts: '2026-11-19T10:06:00+00:00',
    },
  ])
  const card = makeCard({ has_open_run: true })
  render(
    <AgentNames.Provider value={{ claude_code: 'Claude Code' }}>
      <TaskPage
        taskId={card.id}
        card={card}
        project={project}
        connectionCount={1}
        subscribeToEvents={() => () => undefined}
        onTaskChanged={onTaskChanged}
      />
    </AgentNames.Provider>,
  )
  const chat = await screen.findByRole('log', { name: 'Chat' })
  await within(chat).findByText('done with it')

  const sources = [...chat.querySelectorAll('[data-source]')].map((element) =>
    element.getAttribute('data-source'),
  )
  expect(sources).toEqual(['you', 'agent', 'reviewer', 'auto', 'agent', 'agent'])
  expect(within(chat).getByText('add power(base, exponent)')).toBeTruthy()
  expect(within(chat).getByText('Run 2').parentElement?.textContent).toContain(
    'Automatic: CI failed',
  )
  const automatic = chat.querySelector('[data-source="auto"]') as HTMLDetailsElement
  expect(automatic.tagName).toBe('DETAILS')
  expect(automatic.open).toBe(false)
  expect(within(chat).getByText('$ pytest')).toBeTruthy()
  expect(within(chat).getByText('Working…')).toBeTruthy()
  expect(within(chat).getAllByText('CC').length).toBeGreaterThan(0)
})

test('new events pushed while the page is open appear in the chat', async () => {
  let push: (event: ReturnType<typeof makeEvent>) => void = () => undefined
  const card = makeCard()
  vi.mocked(api.getTask).mockResolvedValue(makeDetail(card))
  vi.mocked(api.listEventsAfter).mockResolvedValue([])
  render(
    <TaskPage
      taskId={card.id}
      card={card}
      project={project}
      connectionCount={1}
      subscribeToEvents={(listener) => {
        push = listener
        return () => undefined
      }}
      onTaskChanged={onTaskChanged}
    />,
  )
  const chat = await screen.findByRole('log', { name: 'Chat' })

  act(() => push(makeEvent(9, 'agent_message', { kind: 'message', text: 'live update' })))

  expect(await within(chat).findByText('live update')).toBeTruthy()
})

test('events can be filtered by type', async () => {
  renderTaskPage()
  await screen.findByText('working on it')

  fireEvent.click(screen.getByRole('tab', { name: 'Events' }))
  const rows = (): HTMLElement[] =>
    within(screen.getByRole('list', { name: 'Events' })).getAllByRole('listitem')
  expect(rows()).toHaveLength(2)
  fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'pushed' } })

  expect(rows()).toHaveLength(1)
})

test('events can be filtered by source and a row opens to its payload', async () => {
  renderTaskPage()
  await screen.findByText('working on it')

  fireEvent.click(screen.getByRole('tab', { name: 'Events' }))
  const list = (): HTMLElement => screen.getByRole('list', { name: 'Events' })
  fireEvent.click(screen.getByRole('button', { name: 'System' }))
  expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true')
  expect(within(list()).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
    expect.stringContaining('pushed'),
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Agent' }))
  const row = within(list()).getByRole('button', { expanded: false })
  expect(row.textContent).toContain('agent_message')
  fireEvent.click(row)
  expect(within(list()).getByRole('button', { name: 'Copy JSON' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Reviewer' }))
  expect(screen.getByText('No events match.')).toBeTruthy()
})

test('a successful stop reports the new state so the board card follows', async () => {
  const stopped = makeDetail({ has_open_run: false, column: 'Needs you', label: 'Stopped' })
  vi.mocked(api.stopTask).mockResolvedValue(stopped)
  renderTaskPage()
  await screen.findByText('working on it')

  fireEvent.click(button('Stop'))

  await waitFor(() => expect(onTaskChanged).toHaveBeenCalledWith(stopped))
})

test('events pushed while a catch-up fails do not hide the gap from the next catch-up', async () => {
  let push: (event: ReturnType<typeof makeEvent>) => void = () => undefined
  const subscribe = (listener: typeof push) => {
    push = listener
    return () => undefined
  }
  const page = (connectionCount: number) => (
    <TaskPage
      taskId={7}
      card={makeCard()}
      project={project}
      connectionCount={connectionCount}
      subscribeToEvents={subscribe}
      onTaskChanged={vi.fn()}
    />
  )
  vi.mocked(api.getTask).mockResolvedValue(makeDetail())
  vi.mocked(api.listEventsAfter).mockResolvedValueOnce([makeEvent(100, 'pushed', {})])
  const view = render(page(1))
  await waitFor(() => expect(api.listEventsAfter).toHaveBeenCalledTimes(1))

  // The catch-up after reconnecting fails, while event 121 arrives by push.
  vi.mocked(api.listEventsAfter).mockRejectedValueOnce(new Error('offline'))
  view.rerender(page(2))
  await waitFor(() => expect(api.listEventsAfter).toHaveBeenCalledTimes(2))
  push(makeEvent(121, 'pushed', {}))
  vi.mocked(api.listEventsAfter).mockResolvedValueOnce([])
  view.rerender(page(3))

  await waitFor(() => expect(api.listEventsAfter).toHaveBeenCalledTimes(3))
  expect(vi.mocked(api.listEventsAfter).mock.calls.map(([, after]) => after)).toEqual([0, 100, 100])
})

test('a form cannot be closed while its request is in flight', async () => {
  const closed = vi.fn()
  vi.mocked(api.addProject).mockReturnValue(new Promise(() => undefined))
  render(<AddProjectForm onAdded={vi.fn()} onClose={closed} />)

  fireEvent.change(screen.getByLabelText('Repo path'), { target: { value: '/repos/demo' } })
  fireEvent.click(button('Add project'))

  await waitFor(() => expect(button('Cancel').disabled).toBe(true))
  fireEvent(screen.getByRole('dialog', { hidden: true }), new Event('cancel', { cancelable: true }))
  expect(closed).not.toHaveBeenCalled()
})

test('archiving a task with an open pull request asks first', async () => {
  const archived = makeDetail({ archived_at: 't', column: 'Archive', label: 'Archived' })
  vi.mocked(api.archiveTask).mockResolvedValue(archived)
  renderTaskPage(makeCard({ pr_number: 12, pr_state: 'open' }))
  await screen.findByText('working on it')

  fireEvent.click(button('Archive'))
  expect(await screen.findByText(/PR #12 is still open/)).toBeTruthy()
  fireEvent.click(button('Cancel'))

  expect(screen.queryByText(/PR #12 is still open/)).toBeNull()
  expect(api.archiveTask).not.toHaveBeenCalled()

  fireEvent.click(button('Archive'))
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Archive' }))

  await waitFor(() => expect(onTaskChanged).toHaveBeenCalledWith(archived))
  expect(api.archiveTask).toHaveBeenCalledWith(7, [])
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('archiving a task without an open pull request does not ask', async () => {
  const archived = makeDetail({ archived_at: 't', column: 'Archive', label: 'Closed' })
  vi.mocked(api.archiveTask).mockResolvedValue(archived)
  renderTaskPage(makeCard({ pr_number: 12, pr_state: 'closed' }))
  await screen.findByText('working on it')

  fireEvent.click(button('Archive'))

  await waitFor(() => expect(api.archiveTask).toHaveBeenCalledWith(7, []))
  expect(screen.queryByRole('dialog')).toBeNull()
})

const ONE_FILE = `diff --git a/calc.py b/calc.py
index 1111111..2222222 100644
--- a/calc.py
+++ b/calc.py
@@ -1,2 +1,2 @@
 def add(a, b):
-    return a - b
+    return a + b
`

function diffOf(diff: string, isTruncated = false) {
  return { diff, is_truncated: isTruncated, base_branch: 'main' }
}

test('the diff tab shows each changed file with its added and removed lines', async () => {
  vi.mocked(api.getDiff).mockResolvedValue(diffOf(ONE_FILE))
  render(<DiffTab taskId={7} headSha="sha-1" connectionCount={1} />)

  const file = await screen.findByRole('region', { name: 'calc.py' })

  expect(screen.queryByRole('navigation', { name: 'Changed files' })).toBeNull()
  expect(within(file).getByText('+1')).toBeTruthy()
  expect(within(file).getByText('−1')).toBeTruthy()
  // GitHub's layout: the code without its sign, in a row marked added or removed, with line numbers.
  const added = within(file).getByText(/return a \+ b/).closest('tr')!
  const removed = within(file).getByText(/return a - b/).closest('tr')!
  expect(added.className).toContain('is-added')
  expect(removed.className).toContain('is-removed')
  expect(added.querySelector('.diff-sign')?.textContent).toBe('+')
  expect([...added.querySelectorAll('.diff-num')].map((cell) => cell.textContent)).toEqual(['', '2'])
  expect(screen.getByText(/1 file changed against main/)).toBeTruthy()
})

test('the diff tab reloads when the task gets a new commit', async () => {
  vi.mocked(api.getDiff).mockResolvedValue(diffOf(ONE_FILE))
  const { rerender } = render(<DiffTab taskId={7} headSha="sha-1" connectionCount={1} />)
  await screen.findByRole('region', { name: 'calc.py' })

  vi.mocked(api.getDiff).mockResolvedValue(diffOf(ONE_FILE.replaceAll('calc.py', 'other.py')))
  rerender(<DiffTab taskId={7} headSha="sha-2" connectionCount={1} />)

  expect(await screen.findByRole('region', { name: 'other.py' })).toBeTruthy()
  expect(api.getDiff).toHaveBeenCalledTimes(2)
})

test('a task without commits says there are no changes instead of failing', async () => {
  vi.mocked(api.getDiff).mockResolvedValue(diffOf(''))
  render(<DiffTab taskId={7} headSha={null} connectionCount={1} />)

  expect(await screen.findByText(/No changes/)).toBeTruthy()
})

test('a truncated diff says so', async () => {
  vi.mocked(api.getDiff).mockResolvedValue(diffOf(ONE_FILE, true))
  render(<DiffTab taskId={7} headSha="sha-1" connectionCount={1} />)

  expect(await screen.findByText(/the rest is not shown/)).toBeTruthy()
})

test('the new task form offers only the agents that can be used', () => {
  const someReady = [agents[0], { ...agents[1], usable: false }]
  render(
    <NewTaskDialog projects={[project]} agents={someReady} onCreated={vi.fn()} onClose={vi.fn()} />,
  )

  const radios = screen.getAllByRole('radio') as HTMLInputElement[]
  expect(radios.map((radio) => radio.disabled)).toEqual([false, true])
  expect(radios[0].checked).toBe(true)
  expect(screen.getByRole('link', { name: 'See Settings' }).getAttribute('href')).toBe('#/settings')
  expect(button('Start task').disabled).toBe(false)
})

test('the new task form cannot be sent when no agent can be used', () => {
  const noneReady = agents.map((agent) => ({ ...agent, usable: false }))
  render(
    <NewTaskDialog projects={[project]} agents={noneReady} onCreated={vi.fn()} onClose={vi.fn()} />,
  )

  expect(screen.getByText(/No agent can be used yet/)).toBeTruthy()
  expect(button('Start task').disabled).toBe(true)
})

const ready: ToolStatus = {
  usable: true,
  installed: true,
  version: '2.1.325',
  auth: 'subscription',
  auth_label: 'claude.ai (max)',
  detail: null,
  fix: [],
  notice: 'Claude Code is signed in with a Claude subscription.',
}

function makeSetup(codex: Partial<ToolStatus> = {}): Setup {
  return {
    checked_at: new Date().toISOString(),
    agents: [
      { agent_type: 'claude_code', display_name: 'Claude Code', ...ready },
      {
        agent_type: 'codex',
        display_name: 'Codex',
        ...ready,
        usable: false,
        installed: false,
        version: null,
        auth: 'none',
        auth_label: null,
        detail: 'not installed',
        fix: ['npm install -g @openai/codex'],
        notice: null,
        ...codex,
      },
    ],
    github: { ...ready, auth: 'account', auth_label: 'keyring', notice: null },
  }
}

test('the settings page shows each tool, what to run for the ones not ready, and notices', async () => {
  vi.mocked(api.getSetup).mockResolvedValue(makeSetup())
  render(<SettingsPage onChecked={vi.fn()} />)

  const claude = await screen.findByRole('region', { name: 'Claude Code' })
  expect(claude.textContent).toContain('Ready')
  expect(claude.textContent).toContain('Signed in with claude.ai (max)')
  expect(claude.textContent).toContain('signed in with a Claude subscription')
  const codex = screen.getByRole('region', { name: 'Codex' })
  expect(codex.textContent).toContain('Not installed')
  expect(within(codex).getByText('npm install -g @openai/codex')).toBeTruthy()
  expect(screen.getByRole('region', { name: 'gh' }).textContent).toContain('Signed in with keyring')
})

test('checking again shows the new result and tells the page', async () => {
  const checked = vi.fn()
  vi.mocked(api.getSetup).mockResolvedValue(makeSetup())
  vi.mocked(api.checkSetup).mockResolvedValue(
    makeSetup({
      usable: true,
      installed: true,
      auth: 'subscription',
      auth_label: 'ChatGPT',
      fix: [],
    }),
  )
  render(<SettingsPage onChecked={checked} />)
  await screen.findByRole('region', { name: 'Codex' })

  fireEvent.click(button('Check again'))

  await waitFor(() => expect(checked).toHaveBeenCalled())
  expect(screen.getByRole('region', { name: 'Codex' }).textContent).toContain(
    'Signed in with ChatGPT',
  )
})

const serverConfig: ServerConfig = {
  config_path: '/home/me/.agent-supervisor/config.toml',
  limits: {
    max_turns_per_run: 50,
    run_timeout_seconds: 1800,
    max_ci_fix_attempts: 3,
    max_feedback_attempts: 5,
  },
  poll_interval_seconds: 30,
  notify_needs_you: true,
  permission: {
    sandbox_level: 'workspace-write',
    allow_network: true,
    tool_rules: { allowed_tools: ['Read', 'Bash'], denied_commands: ['git push', 'gh'] },
  },
}

test('the settings page lists the limits in effect and the file to edit', async () => {
  vi.mocked(api.getSetup).mockResolvedValue(makeSetup())
  vi.mocked(api.getConfig).mockResolvedValueOnce(serverConfig)
  render(<SettingsPage onChecked={vi.fn()} />)

  const limits = await screen.findByLabelText('Limits and permissions')
  expect(limits.textContent).not.toMatch(/Cost limit per task|Token limit per task/)
  const text = limits.textContent ?? ''
  expect(text).toContain('Time per run30 min')
  expect(text).toContain('Automatic fixes per taskfixed3')
  expect(text).toContain('GitHub pollingevery 30 s')
  expect(text).toContain('Denied commandsgit push, gh')
  expect(screen.getByText('/home/me/.agent-supervisor/config.toml')).toBeTruthy()
})

test('when the limits cannot be read, only that section says so', async () => {
  vi.mocked(api.getSetup).mockResolvedValue(makeSetup())
  vi.mocked(api.getConfig).mockRejectedValueOnce(new Error('daemon went away'))
  render(<SettingsPage onChecked={vi.fn()} />)

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('daemon went away')
  expect(alert.closest('section')?.id).toBe('settings-limits')
  expect(await screen.findByRole('region', { name: 'Claude Code' })).toBeTruthy()
})

test('a card names its agent as the daemon does, and an unknown agent by its type', () => {
  render(
    <AgentNames.Provider value={{ example: 'Example agent' }}>
      <TaskCard card={makeCard({ agent_type: 'example' })} />
      <TaskCard card={makeCard({ id: 8, agent_type: 'not_installed' })} />
    </AgentNames.Provider>,
  )

  expect(screen.getByText('Example agent')).toBeTruthy()
  expect(screen.getByText('not_installed')).toBeTruthy()
})

test('the sidebar remembers its compact state and keeps primary actions available', async () => {
  const newTask = vi.fn()
  const addProject = vi.fn()
  const props = {
    projects: [project],
    cards: [makeCard()],
    openTaskId: 7,
    onNewTask: newTask,
    onAddProject: addProject,
    newTaskBlocker: null,
  }
  const view = render(<Sidebar {...props} />)
  fireEvent.click(button('Collapse sidebar'))
  expect(localStorage.getItem('agsv.sidebar-collapsed')).toBe('true')
  fireEvent.click(button('+ New task'))
  fireEvent.click(button('+ Add project'))
  expect(newTask).toHaveBeenCalledOnce()
  expect(addProject).toHaveBeenCalledOnce()
  view.unmount()
  render(<Sidebar {...props} />)
  expect(button('Expand sidebar')).toBeTruthy()
  fireEvent.click(button('Expand sidebar'))
  expect(screen.getByText('Add a power function')).toBeTruthy()
  expect(button('Needs you (0)')).toBeTruthy()
})

test('branch copy reports success and clipboard failures without changing the task', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  renderTaskPage()
  await screen.findByText('working on it')
  fireEvent.click(button('Copy branch name'))
  expect(await screen.findByText('Branch copied')).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith('asv/task-7-add-power')
  writeText.mockRejectedValue(new Error('denied'))
  fireEvent.click(button('Copy branch name'))
  expect(await screen.findByText('Could not copy branch name')).toBeTruthy()
  expect(onTaskChanged).not.toHaveBeenCalled()
})

test('wide layout remembers the detail panel and supports keyboard resizing', async () => {
  localStorage.setItem('agsv.task-panel', 'Events')
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  renderTaskPage()
  await within(await screen.findByRole('log', { name: 'Chat' })).findByText('working on it')
  expect(screen.getByRole('tab', { name: 'Events' }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('log', { name: 'Chat' })).toBeTruthy()
  const separator = screen.getByRole('separator', { name: 'Resize detail panel' })
  fireEvent.keyDown(separator, { key: 'ArrowLeft' })
  expect(separator.getAttribute('aria-valuenow')).toBe('44')
  for (let index = 0; index < 30; index++) fireEvent.keyDown(separator, { key: 'ArrowRight' })
  expect(separator.getAttribute('aria-valuenow')).toBe('30')
  fireEvent.click(button('Open shell'))
  expect(localStorage.getItem('agsv.task-panel')).toBe('Events')
  const shell = screen.getByText('Shell for task 7')
  const height = screen.getByRole('separator', { name: 'Resize shell height' })
  fireEvent.keyDown(height, { key: 'ArrowUp' })
  expect(height.getAttribute('aria-valuenow')).toBe('36')
  fireEvent.click(button('Expand shell'))
  expect(height.getAttribute('aria-valuenow')).toBe('56')
  fireEvent.click(button('Restore height'))
  expect(height.getAttribute('aria-valuenow')).toBe('36')
  fireEvent.keyDown(height, { key: 'End' })
  fireEvent.click(button('Restore height'))
  expect(height.getAttribute('aria-valuenow')).toBe('36')
  fireEvent.keyDown(height, { key: 'Enter' })
  expect(height.getAttribute('aria-valuenow')).toBe('34')
  fireEvent.click(button('Expand shell'))
  expect(button('Restore height')).toBeTruthy()
  fireEvent.click(button('Collapse shell'))
  expect(shell.closest('[hidden]')).toBeTruthy()
  fireEvent.click(button('Show shell'))
  expect(screen.getByText('Shell for task 7')).toBe(shell)
  expect(await screen.findByText('Shell for task 7')).toBeTruthy()
})

test('a Shell tab remembered from last time does not start a shell until asked', async () => {
  vi.mocked(api.getDiff).mockResolvedValue(diffOf(ONE_FILE))
  localStorage.setItem('agsv.task-panel', 'Shell')
  // The detail panel, and the tab it remembers, belong to the wide layout.
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  renderTaskPage()
  await screen.findByText('working on it')

  expect(screen.queryByText('Shell for task 7')).toBeNull()
  fireEvent.click(button('Open shell'))
  expect(await screen.findByText('Shell for task 7')).toBeTruthy()
  expect(await screen.findByRole('region', { name: 'calc.py' })).toBeTruthy()
  expect(screen.getByRole('log', { name: 'Chat' })).toBeTruthy()
})

test('Runs jumps to its Chat divider and can jump to the same run again', async () => {
  vi.mocked(api.getTask).mockResolvedValue(makeDetail({ runs: [run] }))
  vi.mocked(api.listEventsAfter).mockResolvedValue([])
  render(
    <TaskPage
      taskId={7}
      card={idle}
      project={project}
      connectionCount={1}
      subscribeToEvents={() => () => undefined}
      onTaskChanged={vi.fn()}
    />,
  )
  await screen.findByRole('log', { name: 'Chat' })
  for (let repeat = 0; repeat < 2; repeat++) {
    fireEvent.click(screen.getByRole('tab', { name: /Runs/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Run 1/ }))
    expect(screen.getByRole('tab', { name: 'Chat' }).getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement?.getAttribute('data-run')).toBe('1')
  }
})

test('the narrow layout opens on Chat even with a saved panel and keeps a message draft', async () => {
  localStorage.setItem('agsv.task-panel', 'Events')
  renderTaskPage(idle)
  await screen.findByText('working on it')
  expect(screen.getByRole('tab', { name: 'Chat' }).getAttribute('aria-selected')).toBe('true')
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'keep this draft' } })
  fireEvent.click(screen.getByRole('tab', { name: 'Events' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
  expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('keep this draft')
})

test('storage failures do not prevent switching panels or collapsing the sidebar', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  render(
    <Sidebar
      projects={[project]}
      cards={[]}
      openTaskId={null}
      onNewTask={vi.fn()}
      onAddProject={vi.fn()}
      newTaskBlocker={null}
    />,
  )
  fireEvent.click(button('Collapse sidebar'))
  expect(button('Expand sidebar')).toBeTruthy()
  cleanup()
  renderTaskPage()
  await screen.findByText('working on it')
  fireEvent.click(screen.getByRole('tab', { name: 'Shell' }))
  expect(await screen.findByText('Shell for task 7')).toBeTruthy()
})

test('an archived task explains why its shell is unavailable', async () => {
  renderTaskPage(makeCard({ archived_at: '2026-11-19T11:00:00Z' }))
  await screen.findByText('working on it')
  fireEvent.click(screen.getByRole('tab', { name: 'Shell' }))
  expect(screen.getByText('The worktree was removed when the task was archived.')).toBeTruthy()
})

test('a diff file can be folded without losing its summary', async () => {
  vi.mocked(api.getDiff).mockResolvedValue(diffOf(ONE_FILE))
  render(<DiffTab taskId={7} headSha="sha-1" connectionCount={1} />)
  const file = await screen.findByRole('region', { name: 'calc.py' })
  const details = file.querySelector('details')!
  expect(details.open).toBe(true)
  fireEvent.click(file.querySelector('summary')!)
  expect(details.open).toBe(false)
  expect(within(file).getByText('+1')).toBeTruthy()
})

test('switching window widths preserves the selected detail panel and chat draft', async () => {
  let matches = true
  let update = (): void => undefined
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return matches
    },
    addEventListener: (_: string, callback: () => void) => {
      update = callback
    },
    removeEventListener: vi.fn(),
  }))
  localStorage.setItem('agsv.task-panel', 'Events')
  renderTaskPage(idle)
  await within(await screen.findByRole('log', { name: 'Chat' })).findByText('working on it')
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'draft across resize' } })
  act(() => {
    matches = false
    update()
  })
  expect(screen.getByRole('tab', { name: 'Chat' }).getAttribute('aria-selected')).toBe('true')
  fireEvent.click(screen.getByRole('tab', { name: 'Shell' }))
  act(() => {
    matches = true
    update()
  })
  expect(screen.queryByRole('tab', { name: 'Chat' })).toBeNull()
  expect(button('Collapse shell')).toBeTruthy()
  expect(screen.getByRole('tab', { name: 'Events' }).getAttribute('aria-selected')).toBe('true')
  expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe(
    'draft across resize',
  )
})

test('returning to Chat follows the latest content after its hidden pane had no height', async () => {
  renderTaskPage()
  const chat = await screen.findByRole('log', { name: 'Chat' })
  fireEvent.click(screen.getByRole('tab', { name: 'Events' }))
  Object.defineProperty(chat, 'scrollHeight', { configurable: true, value: 1200 })
  fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
  expect(chat.scrollTop).toBe(1200)
})

test('notifications link same-title tasks across projects using the server column', () => {
  render(
    <Sidebar
      projects={[project, { ...project, id: 2, name: 'other' }]}
      cards={[idle, makeCard({ ...idle, id: 9, project_id: 2 }), makeCard({ id: 8 })]}
      openTaskId={7}
      selectedProjectId={1}
      onNewTask={vi.fn()}
      onAddProject={vi.fn()}
      newTaskBlocker={null}
    />,
  )
  fireEvent.click(button('Needs you (2)'))
  const inbox = within(screen.getByRole('region', { name: 'Notifications' }))
  expect(inbox.getAllByRole('link')).toHaveLength(2)
  expect(inbox.getByRole('link', { name: /other · #9 · Stopped/ }).getAttribute('href')).toBe(
    '#/tasks/9',
  )
})

test('agent snippets link to the correct event and HTML stays inert', async () => {
  const html = '<img src="/api/tasks"><script>alert(1)</script>'
  const snippet = '```html\n' + html + '\n```'
  vi.mocked(api.getTask).mockResolvedValue(makeDetail({ runs: [run] }))
  vi.mocked(api.listEventsAfter).mockResolvedValue([
    makeEvent(2, 'agent_message', { kind: 'reasoning', text: snippet }),
    makeEvent(3, 'agent_message', { kind: 'message', text: '```md\n**Summary**\n```\n' + snippet }),
    makeEvent(4, 'agent_message', { kind: 'message', text: '```md\nunfinished' }),
  ])
  render(
    <TaskPage
      taskId={7}
      card={idle}
      project={project}
      connectionCount={1}
      subscribeToEvents={() => () => undefined}
      onTaskChanged={vi.fn()}
    />,
  )
  const buttons = await screen.findAllByRole('button', { name: /excerpt from event #3/ })
  expect(buttons).toHaveLength(2)
  expect(buttons[1].textContent).toContain('HTML excerpt')
  expect(screen.queryByText(html)).toBeNull()
  fireEvent.click(buttons[1])
  const panel = screen.getByRole('region', { name: 'Details' })
  expect(panel.textContent).toContain('Run 1 · Event #3')
  expect(panel.querySelector('pre')?.textContent).toBe(html)
  expect(document.querySelector('script,img,iframe')).toBeNull()
  fireEvent.click(buttons[0])
  expect(panel.querySelector('strong')?.textContent).toBe('Summary')
  fireEvent.click(button('Source'))
  expect(panel.querySelector('pre')?.textContent).toBe('**Summary**')
})

vi.mock('../stream', () => ({
  connectStream: ({ onOpen }: { onOpen: () => void }) => {
    onOpen()
    return () => undefined
  },
}))

test('drafts follow the task across project notifications without changing the board filter', async () => {
  const second = makeCard({ ...idle, id: 8, project_id: 2, title: 'Second task' })
  vi.mocked(api.listProjects).mockResolvedValue([project, { ...project, id: 2, name: 'other' }])
  vi.mocked(api.listAgents).mockResolvedValue(agents)
  vi.mocked(api.listTasks).mockResolvedValue([idle, second])
  vi.mocked(api.getTask).mockImplementation(async (id) => makeDetail(id === 7 ? idle : second))
  vi.mocked(api.listEventsAfter).mockResolvedValue([])
  localStorage.setItem('agsv.project-filter', '1')
  window.history.replaceState(null, '', '#/tasks/7')
  const view = render(<App />)
  fireEvent.change(await screen.findByLabelText('Message'), { target: { value: 'private draft' } })
  fireEvent.click(await screen.findByRole('button', { name: 'Needs you (2)' }))
  fireEvent.click(
    within(screen.getByRole('region', { name: 'Notifications' })).getByText('Second task'),
  )
  await screen.findByRole('heading', { name: 'Second task' })
  expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('')
  expect(screen.getByRole('button', { name: /^other/ }).getAttribute('aria-current')).toBe('true')
  fireEvent.click(screen.getByText(idle.title))
  await screen.findByRole('heading', { name: idle.title })
  expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('private draft')
  expect(localStorage.getItem('agsv.project-filter')).toBe('1')
  view.unmount()
  window.history.replaceState(null, '', '#/')
})

test('archive checks all terminal IDs even if the dock was never opened', async () => {
  vi.mocked(api.listTerminals).mockResolvedValueOnce([
    {id:'first',default:true,shell:'zsh',state:'running'},
    {id:'second',default:false,shell:'sh',state:'exited'},
  ])
  vi.mocked(api.archiveTask).mockRejectedValueOnce(new Error('Terminals changed'))
  renderTaskPage(idle)
  await screen.findByText('working on it')
  fireEvent.click(button('Archive'))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.textContent).toContain('Shell 1 · zsh · running · first')
  expect(dialog.textContent).toContain('Shell 2 · sh · exited · second')
  expect(api.archiveTask).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getByRole('button',{name:'Archive'}))
  await screen.findByText('Terminals changed')
  expect(api.archiveTask).toHaveBeenCalledWith(7,['first','second'])
})

test('agent terminal follows recorded output without starting a shell or taking control', async () => {
  const socket = vi.fn()
  vi.stubGlobal('WebSocket', socket)
  vi.mocked(api.getTask).mockResolvedValue(makeDetail({ runs: [run] }))
  vi.mocked(api.listEventsAfter).mockResolvedValue([
    makeEvent(20, 'command', { phase: 'started', tool_use_id: 'call', command: 'npm test' }),
    makeEvent(21, 'agent_message', { kind: 'reasoning', text: 'private thought' }),
  ])
  let push: (event: ReturnType<typeof makeEvent>) => void = () => undefined
  render(
    <TaskPage
      taskId={7}
      card={idle}
      project={project}
      connectionCount={1}
      subscribeToEvents={(listener) => {
        push = listener
        return () => undefined
      }}
      onTaskChanged={onTaskChanged}
    />,
  )
  fireEvent.change(await screen.findByLabelText('Message'), {
    target: { value: 'keep this draft' },
  })
  fireEvent.click(screen.getByRole('tab', { name: 'Agent Terminal' }))
  const log = screen.getByRole('log', { name: 'Agent session log' })
  expect(log.textContent).toContain('npm test')
  expect(log.textContent).not.toContain('private thought')
  expect(screen.getByText('Managed session')).toBeTruthy()
  expect(screen.getByText(/Native tool checks/)).toBeTruthy()
  expect((screen.getByLabelText('Agent instruction') as HTMLTextAreaElement).value).toBe('keep this draft')
  act(() =>
    push(
      makeEvent(22, 'command', {
        phase: 'finished',
        tool_use_id: 'call',
        output: '<img src="/api/tasks">',
        exit_code: 1,
      }),
    ),
  )
  expect(log.querySelectorAll('article')).toHaveLength(1)
  expect(log.textContent).toContain('Exit 1')
  expect(log.textContent).toContain('#20 → #22')
  expect(log.textContent).toContain('<img')
  expect(log.querySelector('img')).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
  expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('keep this draft')
  expect(socket).not.toHaveBeenCalled()
  expect(api.listTerminals).not.toHaveBeenCalled()
  expect(api.sendMessage).not.toHaveBeenCalled()
  expect(api.stopTask).not.toHaveBeenCalled()
  expect(api.archiveTask).not.toHaveBeenCalled()
})

test('wide agent terminal keeps Diff and the shell mounted, and Runs returns to Chat', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.mocked(api.getDiff).mockResolvedValue(diffOf(ONE_FILE))
  vi.mocked(api.getTask).mockResolvedValue(makeDetail({ runs: [run] }))
  vi.mocked(api.listEventsAfter).mockResolvedValue([])
  render(
    <TaskPage
      taskId={7}
      card={idle}
      project={project}
      connectionCount={1}
      subscribeToEvents={() => () => undefined}
      onTaskChanged={onTaskChanged}
    />,
  )
  const file = await screen.findByRole('region', { name: 'calc.py' })
  fireEvent.click(button('Open shell'))
  const shell = screen.getByText('Shell for task 7')
  fireEvent.click(screen.getByRole('tab', { name: 'Agent Terminal' }))
  expect(screen.getByText(/No activity recorded/)).toBeTruthy()
  expect(screen.getByRole('region', { name: 'calc.py' })).toBe(file)
  expect(screen.getByText('Shell for task 7')).toBe(shell)
  fireEvent.click(screen.getByRole('tab', { name: /Runs/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Run 1/ }))
  expect(screen.getByRole('tab', { name: 'Agent Chat' }).getAttribute('aria-selected')).toBe('true')
  expect(document.activeElement?.getAttribute('data-run')).toBe('1')
})

test('project disclosure does not navigate or change the board filter', () => {
  const select = vi.fn()
  render(
    <Sidebar
      projects={[project]}
      cards={[makeCard()]}
      openTaskId={7}
      selectedProjectId={1}
      view="task"
      onSelectProject={select}
      onNewTask={vi.fn()}
      onAddProject={vi.fn()}
      newTaskBlocker={null}
    />,
  )
  const bar = within(screen.getByRole('banner'))
  expect(bar.getByText('demo').title).toBe('/repos/demo')
  expect(bar.getByText('Task #7')).toBeTruthy()
  fireEvent.click(button('Collapse demo'))
  expect(screen.queryByText('Add a power function')).toBeNull()
  expect(button('Expand demo').getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(button('Expand demo'))
  expect(screen.getByText('Add a power function').closest('a')?.getAttribute('aria-current')).toBe(
    'page',
  )
  expect(select).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /^demo/ }))
  expect(select).toHaveBeenCalledWith(1)
})

test('the toolbar remembers an explicit theme and can return to system colors', () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const nav = (
    <Sidebar
      projects={[]}
      cards={[]}
      openTaskId={null}
      onNewTask={vi.fn()}
      onAddProject={vi.fn()}
      newTaskBlocker={null}
    />
  )
  const view = render(<ThemeProvider>{nav}</ThemeProvider>)
  const choose = (value: string) =>
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value } })
  const root = document.documentElement
  expect(root.dataset.theme).toBe('dark')
  choose('light')
  expect(root.dataset.theme).toBe('light')
  view.unmount()
  vi.mocked(api.getSetup).mockResolvedValue(makeSetup())
  render(<ThemeProvider>{nav}<SettingsPage onChecked={vi.fn()} /></ThemeProvider>)
  expect(root.dataset.theme).toBe('light')
  const modes = within(screen.getByRole('group', { name: 'Color scheme' }))
  expect(modes.getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(modes.getByRole('button', { name: 'Dark' }))
  expect((screen.getByLabelText('Theme') as HTMLSelectElement).value).toBe('dark')
  expect(root.dataset.theme).toBe('dark')
  expect(screen.getByText(/UI build/)).toBeTruthy()
  choose('system')
  expect(modes.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true')
  expect(root.dataset.theme).toBe('dark')
})

test('toolbar opens and hides the same shell in the narrow layout', async () => {
  const slot = document.createElement('div')
  renderTaskPage(idle, slot)
  const toggle = await within(slot).findByRole('button', { name: 'Toggle shell' })
  expect(screen.queryByText('Shell for task 7')).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: /^Runs/ }))
  fireEvent.click(toggle)
  const shell = screen.getByText('Shell for task 7')
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(toggle)
  expect(shell.closest('[hidden]')).toBeTruthy()
  expect(screen.getByRole('tab', { name: /^Runs/ }).getAttribute('aria-selected')).toBe('true')
  fireEvent.click(toggle)
  expect(screen.getByText('Shell for task 7')).toBe(shell)
})


test('terminal sends to the same task, restores live output and clears the shared draft', async () => {
  vi.mocked(api.sendMessage).mockResolvedValue(makeDetail({runs:[run]}))
  renderTaskPage(idle)
  await screen.findByText('working on it')
  fireEvent.click(screen.getByRole('tab', {name:'Agent Terminal'}))
  const log = screen.getByRole('log', {name:'Agent session log'})
  expect(log.textContent).toContain('working on it')
  const input = screen.getByLabelText('Agent instruction') as HTMLTextAreaElement
  fireEvent.change(input, {target:{value:'  run tests  '}})
  fireEvent.keyDown(input, {key:'Enter', metaKey:true, isComposing:true})
  expect(api.sendMessage).not.toHaveBeenCalled()
  fireEvent.keyDown(input, {key:'Enter', ctrlKey:true})
  await waitFor(() => expect(input.value).toBe(''))
  expect(api.sendMessage).toHaveBeenCalledWith(7,'run tests')
  expect(api.sendMessage).toHaveBeenCalledTimes(1)
  expect(api.listTerminals).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('tab', {name:'Chat'}))
  expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('')
})

test('terminal keeps rejected input for retry', async () => {
  vi.mocked(api.sendMessage).mockRejectedValue(new api.ApiError(409,'task_not_runnable','Already busy'))
  renderTaskPage(idle)
  fireEvent.click(await screen.findByRole('tab', {name:'Agent Terminal'}))
  const input = screen.getByLabelText('Agent instruction') as HTMLTextAreaElement
  fireEvent.change(input, {target:{value:'retry me'}})
  fireEvent.click(button('Send'))
  expect((await screen.findByRole('alert')).textContent).toBe('Already busy')
  expect(input.value).toBe('retry me')
})

test.each([makeCard(),makeCard({archived_at:run.started_at}),makeCard({pr_state:'merged'})])(
  'terminal respects busy and closed task restrictions', async (card) => {
    renderTaskPage(card)
    fireEvent.click(await screen.findByRole('tab', {name:'Agent Terminal'}))
    const input = screen.queryByLabelText('Agent instruction')
    if (!card.archived_at && card.pr_state !== 'merged') {
      fireEvent.change(input!, {target:{value:'wait'}})
      expect((button('Send') as HTMLButtonElement).disabled).toBe(true)
    } else expect(input).toBeNull()
    expect(api.sendMessage).not.toHaveBeenCalled()
  }
)
