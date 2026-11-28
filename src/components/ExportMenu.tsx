import { useEffect, useId, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowUpRight, ChevronDown } from 'lucide-react'

type ExportFormat = 'png' | 'svg'

export function ExportMenu({
  busy,
  onExport,
}: {
  busy: boolean
  onExport: (format: ExportFormat) => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const dismiss = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }
    window.addEventListener('pointerdown', dismiss)
    return () => window.removeEventListener('pointerdown', dismiss)
  }, [open])

  function choose(format: ExportFormat) {
    setOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
    onExport(format)
  }

  return (
    <div
      className="export-menu"
      ref={menuRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
          triggerRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      <button
        id={`${id}-trigger`}
        ref={triggerRef}
        className="export-button"
        aria-label={busy ? 'Exporting image' : 'Export image'}
        title="Export image"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        aria-disabled={busy}
        onClick={() => {
          if (!busy) setOpen(!open)
        }}
      >
        <ArrowDownToLine size={15} />
        <span>{busy ? 'Exporting…' : 'Export image'}</span>
        <ChevronDown size={13} />
      </button>
      <div
        id={`${id}-options`}
        className="export-options"
        role="group"
        aria-labelledby={`${id}-trigger`}
        hidden={!open}
      >
        <button onClick={() => choose('png')}>
          <span>
            PNG image<small>High resolution · ready to share</small>
          </span>
          <ArrowUpRight size={16} />
        </button>
        <button onClick={() => choose('svg')}>
          <span>
            SVG image<small>Scalable layout · textures included</small>
          </span>
          <ArrowUpRight size={16} />
        </button>
        <p>Includes the current grid visibility.</p>
      </div>
    </div>
  )
}
