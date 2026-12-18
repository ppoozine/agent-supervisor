interface Props {
  label: string
  orientation: 'horizontal' | 'vertical'
  value: number
  minimum: number
  maximum: number
  initial: number
  fromEnd?: boolean
  onChange: (value: number) => void
}

/** Resize sibling panes as a percentage of their shared parent, with keyboard parity. */
export function ResizeHandle({
  label,
  orientation,
  value,
  minimum,
  maximum,
  initial,
  fromEnd = false,
  onChange,
}: Props) {
  const vertical = orientation === 'vertical'
  const update = (next: number) => onChange(Math.min(maximum, Math.max(minimum, Math.round(next))))
  return (
    <div
      className="resize-handle"
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      title={label + ' · Double-click to reset'}
      aria-valuenow={value}
      aria-valuetext={value + '%'}
      aria-valuemin={minimum}
      aria-valuemax={maximum}
      onDoubleClick={() => update(initial)}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const handle = event.currentTarget
        if (!handle.hasPointerCapture(event.pointerId)) return
        const box = handle.parentElement?.getBoundingClientRect()
        if (!box || !box.width || !box.height) return
        const fraction = vertical
          ? (event.clientX - box.left) / box.width
          : (event.clientY - box.top) / box.height
        update(100 * (fromEnd ? 1 - fraction : fraction))
      }}
      onKeyDown={(event) => {
        const step = fromEnd ? -2 : 2
        switch (event.key) {
          case vertical ? 'ArrowLeft' : 'ArrowUp':
            update(value - step)
            break
          case vertical ? 'ArrowRight' : 'ArrowDown':
            update(value + step)
            break
          case 'Home':
            update(minimum)
            break
          case 'End':
            update(maximum)
            break
          case 'Enter':
            update(initial)
            break
          default:
            return
        }
        event.preventDefault()
      }}
    />
  )
}
