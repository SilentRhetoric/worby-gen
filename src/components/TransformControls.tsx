import {
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
} from 'lucide-react'
import type { CanvasTransform } from '../lib/transforms'

const controls = [
  {
    action: 'flip-horizontal',
    label: 'Flip canvas horizontally',
    Icon: FlipVertical2,
  },
  {
    action: 'flip-vertical',
    label: 'Flip canvas vertically',
    Icon: FlipHorizontal2,
  },
  {
    action: 'rotate-clockwise',
    label: 'Rotate canvas 90 degrees clockwise',
    Icon: RotateCw,
  },
  {
    action: 'rotate-counterclockwise',
    label: 'Rotate canvas 90 degrees counterclockwise',
    Icon: RotateCcw,
  },
] as const

export function TransformControls({
  busy,
  onTransform,
}: {
  busy: boolean
  onTransform: (action: CanvasTransform) => void
}) {
  return (
    <div
      className="transform-controls toolbar-control-group"
      role="group"
      aria-label="Canvas orientation"
    >
      <div className="toolbar-group-buttons">
        {controls.map(({ action, label, Icon }) => (
          <button
            key={action}
            type="button"
            aria-label={label}
            title={label}
            aria-disabled={busy}
            onClick={() => {
              if (!busy) onTransform(action)
            }}
          >
            <Icon size={15} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  )
}
