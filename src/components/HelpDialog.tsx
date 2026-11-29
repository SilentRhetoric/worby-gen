import { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Layers3, X } from 'lucide-react'
import { MAX_COMPONENT_DIMENSION } from '../lib/componentLimits'
import { MAX_GRID_DIMENSION } from '../lib/gridLimits'

const SHORT_HELP = '(max-height: 760px)'
const steps = [
  {
    title: 'Choose a mode',
    text: 'Balanced spreads colors across the wall. Mondrian uses asymmetric rectangular fields, long horizontal and vertical divisions, and concentrated primary-color accents. Both use your color-area rules and printable component sizes.',
  },
  {
    title: 'Make room',
    text: `Set a wall from 1 × 1 to ${MAX_GRID_DIMENSION} × ${MAX_GRID_DIMENSION} grid units.`,
  },
  {
    title: 'Find your balance',
    text: 'Expand Color area limits to choose the minimum and maximum area for each color. Percentages round up to whole grid units, then the largest counts are reduced to fit the canvas. Positive minimums keep at least one unit, and 0% stays zero. Use Avoid matching color neighbors to prefer different colors across shared edges, or turn it off for random placement within your rules.',
  },
  {
    title: 'Make it yours',
    text: 'Generate a design, then select components to change their color or texture independently. Use the toolbar to flip or rotate the canvas. Undo restores the previous design. Recoloring may change the color balance. Textures stay visible in PNG and SVG exports.',
  },
  {
    title: 'Choose component sizes',
    text: `Set component width and height limits from 1 to ${MAX_COMPONENT_DIMENSION} grid units (default 4 × 4). Enable textures and expand Texture area limits to set each finish’s min/max share. Avoid matching texture neighbors prefers different bordering finishes. Turning it off uses random placement within your limits. Generate applies both preferences and area limits, splitting tiles if needed. Turn textures off to make every component smooth immediately. Undo restores them.`,
  },
  {
    title: 'Save and reproduce your design',
    text: 'Everything runs in your browser. Your latest wall and settings are saved on this device. Leave Seed blank for a new readable design name. The name below the canvas is also the PNG or SVG filename; select it to copy and reuse the seed with the same settings.',
  },
]

export function HelpDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const helpRef = useRef<HTMLDialogElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const stepId = useId()
  const [page, setPage] = useState(0)
  const [short, setShort] = useState(
    () => window.matchMedia(SHORT_HELP).matches,
  )

  useEffect(() => {
    const query = window.matchMedia(SHORT_HELP)
    const update = () => setShort(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const dialog = helpRef.current
    if (open) {
      setPage(0)
      if (dialog && !dialog.open) dialog.showModal()
    } else if (dialog?.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={helpRef}
      className={`help-dialog${short ? ' paginated' : ''}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="dialog-inner">
        <button
          type="button"
          className="dialog-close icon-button"
          aria-label="Close help"
          onClick={onClose}
        >
          <X size={20} />
        </button>
        <h2 id={titleId}>How it works</h2>
        {short ? (
          <>
            <div
              className="help-step"
              id={stepId}
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              <p className="help-step-count">
                Step {page + 1} of {steps.length}
              </p>
              <h3>{steps[page].title}</h3>
              <p>{steps[page].text}</p>
            </div>
            <div
              className="help-navigation"
              role="group"
              aria-label="Help pages"
            >
              <button
                type="button"
                className="help-previous"
                aria-controls={stepId}
                disabled={page === 0}
                onClick={() => {
                  if (page === 1) nextRef.current?.focus()
                  setPage((current) => current - 1)
                }}
              >
                <ArrowLeft size={16} /> Previous
              </button>
              <button
                ref={nextRef}
                type="button"
                className="generate-button"
                aria-controls={stepId}
                onClick={() => {
                  if (page === steps.length - 1) onClose()
                  else setPage((current) => current + 1)
                }}
              >
                {page === steps.length - 1 ? 'Done' : 'Next'}
                <ArrowRight size={16} />
              </button>
            </div>
          </>
        ) : (
          <>
            <ol>
              {steps.slice(0, 4).map((step) => (
                <li key={step.title}>
                  <strong>{step.title}.</strong> {step.text}
                </li>
              ))}
            </ol>
            <div className="sizes-note">
              <Layers3 size={19} />
              <div>
                <strong>{steps[4].title}</strong>
                <p>{steps[4].text}</p>
              </div>
            </div>
            <p className="privacy-note">{steps[5].text}</p>
            <button type="button" className="generate-button" onClick={onClose}>
              Done <ArrowRight size={18} />
            </button>
          </>
        )}
      </div>
    </dialog>
  )
}
