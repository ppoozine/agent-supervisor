import { useLayoutEffect, type Ref } from 'react'
import { useThemePreference } from '../theme'
import type { Project } from '../types'
import type { SidebarView } from './Sidebar'

const paths = {
  system: 'M2 4h20v13H2z M12 17v4 M8 21h8',
  dark: 'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11z',
  working: 'M12 3a9 9 0 1 1-9 9 M3 8l1-2 M7 4l1-1',
  attention: 'M12 3a9 9 0 1 0 .01 0 M12 7v6m0 3v.4',
  review: 'M2 12q10-16 20 0-10 16-20 0z M12 9a3 3 0 1 0 .01 0',
  ready: 'M12 3a9 9 0 1 0 .01 0 M8 12l3 3 5-6',
  usage: 'M4 20v-6h3v6z M11 20V9h3v11z M18 20V4h3v16z',
  shield: 'M12 2l9 4v5q0 7-9 11-9-4-9-11V6z M8 12l3 3 5-6',

  close: 'M6 6l12 12M18 6 6 18',
  folder: 'M2 5h7l2 2h11v12H2z',
  search: 'M10 3a7 7 0 1 0 .01 0 M15 15l6 6',
  expand: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  restore: 'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6',
  refresh: 'M20 10a8 8 0 1 0 0 5M20 4v6h-6',
  clear: 'M3 6h18M5 12h14M8 18h8',

  chat: 'M3 4h18v13H9l-6 4z',
  artifact: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  diff: 'M5 2h10l4 4v16H5z M9 9h6m-3-3v6m-3 4h6',
  events: 'M2 12h5l3-8 4 16 3-8h5',
  runs: 'M12 2a10 10 0 1 0 .01 0 M12 6v6l4 2',
  arrow: 'M12 20V4m-7 7 7-7 7 7',

  sidebar: 'M3 4h18v16H3z M9 4v16',
  logo: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  chevron: 'M5 9l7 7 7-7',
  branch: 'M6 3v12 M6 15a3 3 0 1 0 .01 0 M18 3a3 3 0 1 0 .01 0 M18 9c0 6-12 2-12 7',
  pr: 'M5 8v8 M5 2a3 3 0 1 0 .01 0 M5 16a3 3 0 1 0 .01 0 M19 16a3 3 0 1 0 .01 0 M19 16V9q0-4-4-4h-3m3-3-3 3 3 3',
  terminal: 'M2 4h20v16H2z M6 9l3 3-3 3 M12 15h5',
  sun: 'M12 7a5 5 0 1 0 .01 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  board: 'M3 4h18v16H3z M9 4v16 M15 4v16',
  archive: 'M2 4h20v4H2z M4 8v12h16V8 M10 12h4',
  settings: 'M3 6h5m4 0h9M3 17h10m4 0h4 M10 4a2 2 0 1 0 .01 0 M15 15a2 2 0 1 0 .01 0',
  add: 'M5 12h14 M12 5v14',
}

/** Small line icons for workspace navigation. */
export function WorkspaceIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      className="shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

function Appearance() {
  const [theme, setTheme] = useThemePreference()
  useLayoutEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const root = document.documentElement
    const update = () => {
      root.dataset.theme = theme === 'system' ? (media?.matches ? 'dark' : 'light') : theme
    }
    update()
    media?.addEventListener('change', update)
    return () => {
      media?.removeEventListener('change', update)
      delete root.dataset.theme
    }
  }, [theme])
  return (
    <label className="frame-control relative" title={`Theme: ${theme}`}>
      <WorkspaceIcon name="sun" />
      <select
        className="absolute inset-0 w-full cursor-pointer opacity-0"
        aria-label="Theme"
        value={theme}
        onChange={(event) => {
          setTheme(event.target.value)
        }}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}

interface BarProps {
  compact: boolean
  toggle: () => void
  view: SidebarView
  project?: Project
  taskId: number | null
  shellSlot?: Ref<HTMLDivElement>
  newTaskBlocker: string | null
  onNewTask: () => void
}

/** Shared workspace toolbar below any platform-owned window controls. */
export function WorkspaceBar({
  compact,
  toggle,
  view,
  project,
  taskId,
  shellSlot,
  newTaskBlocker,
  onNewTask,
}: BarProps) {
  const action = compact ? 'Expand sidebar' : 'Collapse sidebar'
  return (
    <header className="workspace-bar">
      <div className="flex items-center gap-2">
        <button className="frame-control" aria-label={action} title={action} onClick={toggle}>
          <WorkspaceIcon name="sidebar" />
        </button>
        {view !== 'board' && (
          <button
            className="frame-create"
            onClick={onNewTask}
            disabled={newTaskBlocker !== null}
            title={newTaskBlocker ?? 'New task'}
            aria-label="+ New task"
          >
            <WorkspaceIcon name="add" />
            New task
          </button>
        )}
      </div>
      <div className="flex min-w-0 items-center justify-center gap-2 text-xs text-text-muted">
        {project && view !== 'settings' && (
          <>
            <span className="truncate" title={project.repo_path}>
              {project.name}
            </span>
            <span>/</span>
          </>
        )}
        <strong className="shrink-0 font-semibold text-text">
          {taskId !== null ? `Task #${taskId}` : view[0].toUpperCase() + view.slice(1)}
        </strong>
      </div>
      <div className="flex items-center justify-end gap-1">
        <Appearance />
        <div ref={shellSlot} />
      </div>
    </header>
  )
}
