import { useState, type Ref } from 'react'

import { columnTone } from '../format'
import { readPreference, savePreference } from '../preferences'
import type { Card, Project } from '../types'
import { WorkspaceBar, WorkspaceIcon } from './WorkspaceBar'
import { BOARD_COLUMNS } from './Board'

export type SidebarView = 'board' | 'archive' | 'task' | 'settings'

/** The settings page's own sections, listed in the sidebar while it is open. */
export const SETTINGS_SECTIONS = [
  ['settings-appearance', 'Appearance', 'sun'],
  ['settings-agents', 'Agents', 'terminal'],
  ['settings-github', 'GitHub', 'pr'],
  ['settings-projects', 'Projects', 'folder'],
  ['settings-usage', 'Usage', 'usage'],
  ['settings-limits', 'Limits and permissions', 'shield'],
] as const

interface SidebarProps {
  shellSlot?: Ref<HTMLDivElement>
  projects: Project[]
  cards: Card[]
  view?: SidebarView
  openTaskId: number | null
  selectedProjectId?: number | null
  /** Choose a project; choosing the selected one again goes back to all projects. */
  onSelectProject?: (projectId: number | null) => void
  onAddProject: () => void
  onNewTask: () => void
  newTaskBlocker: string | null
  connection?: { status: string; text: string }
}

/**
 * Workspace navigation: toolbar, projects with active tasks, Board and Archive, and the
 * connection and Settings at the bottom. On the settings page it lists the page's sections.
 */
export function Sidebar({
  shellSlot,
  projects,
  cards,
  openTaskId,
  view = openTaskId === null ? 'board' : 'task',
  selectedProjectId = null,
  onSelectProject = () => undefined,
  onAddProject,
  onNewTask,
  newTaskBlocker,
  connection,
}: SidebarProps) {
  const [isCompact, setCompact] = useState(() => readPreference('sidebar-collapsed') === 'true')
  const [folded, setFolded] = useState<number[]>([])
  const active = cards.filter((card) => BOARD_COLUMNS.includes(card.column))
  const [showInbox, setShowInbox] = useState(false)
  const inbox = active
    .filter((card) => card.column === 'Needs you')
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const archivedCount = cards.length - active.length

  return (
    <>
      <WorkspaceBar
        compact={isCompact}
        toggle={() => {
          setCompact(!isCompact)
          savePreference('sidebar-collapsed', String(!isCompact))
        }}
        view={view}
        project={projects.find((p) => p.id === selectedProjectId)}
        taskId={openTaskId}
        shellSlot={shellSlot}
        onNewTask={onNewTask}
        newTaskBlocker={newTaskBlocker}
      />
      <nav className={`sidebar${isCompact ? ' is-collapsed' : ''}`} aria-label="Main">
        {!isCompact && (
          <a className="brand" href="#/">
            <span className="brand-mark">
              <WorkspaceIcon name="logo" />
            </span>
            Agent Supervisor
          </a>
        )}
        <button
          className="nav-item inbox-link"
          aria-expanded={!isCompact && showInbox}
          aria-label={`Needs you (${inbox.length})`}
          onClick={() => {
            setShowInbox(isCompact || !showInbox)
            if (isCompact) {
              setCompact(false)
              savePreference('sidebar-collapsed', 'false')
            }
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            className="shrink-0 fill-none stroke-current stroke-[1.7]"
            aria-hidden="true"
          >
            <path d="M5 11a7 7 0 0 1 14 0v3l2 3H3l2-3zM9 20q3 3 6 0" />
          </svg>
          {!isCompact && (
            <>
              Needs you{' '}
              <span className="count" aria-live="polite">
                {inbox.length}
              </span>
            </>
          )}
        </button>
        {!isCompact && showInbox && (
          <div aria-label="Notifications" role="region" className="mb-2">
            {inbox.length === 0 && <p className="px-2 text-xs text-text-muted">All caught up.</p>}
            {inbox.map((card) => (
              <a
                key={card.id}
                href={`#/tasks/${card.id}`}
                className="nav-item"
                onClick={() => setShowInbox(false)}
              >
                <span className="min-w-0">
                  <span className="block truncate">{card.title}</span>
                  <span className="block truncate text-xs text-text-muted">
                    {projects.find((p) => p.id === card.project_id)?.name} · #{card.id} ·{' '}
                    {card.label}
                  </span>
                </span>
              </a>
            ))}
          </div>
        )}
        {isCompact ? (
          <button
            className="frame-control"
            onClick={onAddProject}
            aria-label="+ Add project"
            title="Add project"
          >
            <WorkspaceIcon name="add" />
          </button>
        ) : view === 'settings' ? (
          <div className="sidebar-section">
            <div className="sidebar-heading">Settings</div>
            {SETTINGS_SECTIONS.map(([id, name, icon]) => (
              <button
                key={id}
                className="nav-item"
                onClick={() => document.getElementById(id)?.scrollIntoView?.({ block: 'start' })}
              >
                <WorkspaceIcon name={icon} /> {name}
              </button>
            ))}
          </div>
        ) : (
          <div className="sidebar-section sidebar-projects">
            <div className="sidebar-heading">
              <span>Projects</span>
            </div>
            {projects.map((project) => {
              const tasks = active
                .filter((card) => card.project_id === project.id)
                .sort((first, second) => second.id - first.id)
              const isSelected = project.id === selectedProjectId
              const expandable = view !== 'archive' && tasks.length > 0
              const expanded = !folded.includes(project.id)
              return (
                <div className="sidebar-project" key={project.id}>
                  <div className="project-row">
                    {expandable ? (
                      <button
                        className="project-fold"
                        aria-expanded={expanded}
                        aria-label={`${expanded ? 'Collapse' : 'Expand'} ${project.name}`}
                        onClick={() =>
                          setFolded((ids) =>
                            ids.includes(project.id)
                              ? ids.filter((id) => id !== project.id)
                              : [...ids, project.id],
                          )
                        }
                      >
                        <WorkspaceIcon name="chevron" />
                      </button>
                    ) : (
                      <span className="w-5 shrink-0" />
                    )}
                    <button
                      className={`nav-item${view !== 'task' && selectedProjectId !== null && !isSelected ? ' is-dimmed' : ''}`}
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() =>
                        onSelectProject(isSelected && view !== 'task' ? null : project.id)
                      }
                      title={project.repo_path}
                    >
                      <svg className="project-icon" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M1.75 3.5h4l1.5 1.5h7a.75.75 0 0 1 .75.75v6.5a.75.75 0 0 1-.75.75H1.75a.75.75 0 0 1-.75-.75V4.25a.75.75 0 0 1 .75-.75Z" />
                      </svg>
                      <span className="truncate">{project.name}</span>
                      <span className="count">{tasks.length}</span>
                    </button>
                  </div>
                  {/* The Archive lists only project names; archived tasks live in its table. */}
                  {expandable && expanded && (
                    <div className="sidebar-tasks">
                      {tasks.map((card) => (
                        <a
                          key={card.id}
                          href={`#/tasks/${card.id}`}
                          className={`sidebar-task tone-${columnTone(card.column)}${card.id === openTaskId ? ' is-open' : ''}`}
                          aria-current={card.id === openTaskId ? 'page' : undefined}
                          title={`${card.title} — ${card.label}`}
                        >
                          <span className={`dot${card.has_open_run ? ' is-live' : ''}`} />
                          <span className="truncate">{card.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
            <button className="nav-item text-text-muted" onClick={onAddProject}>
              + Add project
            </button>
          </div>
        )}
        <div className="sidebar-foot">
          {(['board', 'archive'] as const).map((item) => {
            const name = item === 'board' ? 'Board' : 'Archive'
            return (
              <a
                key={item}
                className="nav-item"
                href={item === 'board' ? '#/' : '#/archive'}
                aria-label={isCompact ? name : undefined}
                title={name}
                aria-current={view === item ? 'page' : undefined}
              >
                <WorkspaceIcon name={item} />
                {!isCompact && (
                  <>
                    {name}
                    <span className="count">
                      {item === 'board' ? active.length : archivedCount}
                    </span>
                  </>
                )}
              </a>
            )
          })}
          {connection && (
            <span
              title={connection.text}
              aria-label={connection.text}
              className={`connection connection-${connection.status}`}
            >
              {!isCompact && connection.text}
            </span>
          )}
          <a
            aria-label="Settings"
            title="Settings"
            className="nav-item"
            aria-current={view === 'settings' ? 'page' : undefined}
            href="#/settings"
          >
            <WorkspaceIcon name="settings" />
            {!isCompact && 'Settings'}
          </a>
        </div>
      </nav>
    </>
  )
}
