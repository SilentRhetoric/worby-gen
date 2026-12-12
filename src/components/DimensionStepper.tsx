import { Minus, Plus } from 'lucide-react'
import { NumericInput } from './NumericInput'
import { stepNumericValue } from '../lib/numericInput'
import { MAX_GRID_DIMENSION } from '../lib/gridLimits'

export function DimensionStepper({
  id,
  label,
  accessibleLabel = label,
  value,
  onChange,
  min = 1,
  max = MAX_GRID_DIMENSION,
  emptyValue,
}: {
  id: string
  label: string
  accessibleLabel?: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  emptyValue?: number
}) {
  return (
    <div className="dimension-field">
      <label htmlFor={id}>{label}</label>
      <div className="stepper">
        <button
          type="button"
          aria-label={`Decrease ${accessibleLabel.toLowerCase()}`}
          onClick={() => onChange(stepNumericValue(value, -1, 1, min, max))}
          disabled={value <= min}
        >
          <Minus size={14} />
        </button>
        <NumericInput
          id={id}
          aria-label={accessibleLabel}
          min={min}
          max={max}
          integer
          emptyValue={emptyValue}
          value={value}
          onValueChange={onChange}
        />
        <button
          type="button"
          aria-label={`Increase ${accessibleLabel.toLowerCase()}`}
          onClick={() => onChange(stepNumericValue(value, 1, 1, min, max))}
          disabled={value >= max}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  )
}
