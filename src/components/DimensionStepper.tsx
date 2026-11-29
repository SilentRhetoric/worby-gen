import { Minus, Plus } from 'lucide-react'
import { NumericInput } from './NumericInput'
import { stepNumericValue } from '../lib/numericInput'
import { MAX_GRID_DIMENSION } from '../lib/gridLimits'

export function DimensionStepper({
  id,
  label,
  value,
  onChange,
  max = MAX_GRID_DIMENSION,
}: {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
  max?: number
}) {
  return (
    <div className="dimension-field">
      <label htmlFor={id}>{label}</label>
      <div className="stepper">
        <button
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          onClick={() => onChange(stepNumericValue(value, -1, 1, 1, max))}
          disabled={value <= 1}
        >
          <Minus size={14} />
        </button>
        <NumericInput
          id={id}
          min={1}
          max={max}
          integer
          value={value}
          onValueChange={onChange}
        />
        <button
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          onClick={() => onChange(stepNumericValue(value, 1, 1, 1, max))}
          disabled={value >= max}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  )
}
