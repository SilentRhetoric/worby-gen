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
    Icon: FlipHorizontal2,
  },
  {
    action: 'flip-vertical',
    label: 'Flip canvas vertically',
    Icon: FlipVertical2,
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
      className="transform-controls"
      role="group"
      aria-label="Canvas orientation"
    >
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
  )
}
