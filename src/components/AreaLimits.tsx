import type { ReactNode } from 'react'
import type { ColorRule } from '../lib/types'
import { NumericInput } from './NumericInput'

const percentFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 8,
})
const limits = ['min', 'max'] as const

export function AreaLimits<Id extends string>({
  kind,
  options,
  rules,
  unitBounds,
  totalUnits,
  wholeTiles = false,
  disabled,
  onChange,
  children,
}: {
  kind: 'color' | 'texture'
  options: readonly { id: Id; name: string; hex?: string }[]
  rules: Record<Id, ColorRule>
  unitBounds: Record<Id, readonly [number, number]> | null
  totalUnits: number
  wholeTiles?: boolean
  disabled?: boolean
  onChange: (rules: Record<Id, ColorRule>) => void
  children: ReactNode
}) {
  const isTexture = kind === 'texture'
  const totals = limits.map((limit) =>
    options.reduce((sum, { id }) => sum + rules[id][limit], 0),
  )
  const adjusted = unitBounds
    ? limits.map((_, index) =>
        options.reduce((sum, { id }) => sum + unitBounds[id][index], 0),
      )
    : null
  const adjustedValid =
    adjusted &&
    (wholeTiles || adjusted[0] <= totalUnits) &&
    adjusted[1] >= totalUnits
  const totalClass = disabled || adjustedValid ? '' : 'invalid'
  const ruleHintId = `${kind}-area-rule-hint`

  return (
    <details className="area-limits">
      <summary>{isTexture ? 'Texture' : 'Color'} area limits</summary>
      <div className="area-table">
        <div className="area-table-head">
          <span>{isTexture ? 'FINISH' : 'COLOR'}</span>
          <span>MIN %</span>
          <span>MAX %</span>
        </div>
        {options.map(({ id, name, hex }) => {
          const invalidRange = rules[id].min > rules[id].max
          const inputPrefix = isTexture ? `texture-${id}` : id
          return (
            <div className="area-rule" key={id}>
              <label htmlFor={`${inputPrefix}-min`}>
                {hex && (
                  <span
                    className={`color-dot ${id}`}
                    style={{ background: hex }}
                  />
                )}
                {name}
              </label>
              {limits.map((limit, index) => {
                const inputId = `${inputPrefix}-${limit}`
                const unitsId = `${inputId}-units`
                const units = unitBounds?.[id][index]
                return (
                  <div className="area-bound" key={limit}>
                    <NumericInput
                      id={inputId}
                      aria-label={`${name}${isTexture ? ' texture' : ''} ${limit === 'min' ? 'minimum' : 'maximum'} percentage`}
                      aria-describedby={
                        invalidRange ? `${unitsId} ${ruleHintId}` : unitsId
                      }
                      aria-invalid={invalidRange || undefined}
                      min={0}
                      max={100}
                      value={rules[id][limit]}
                      disabled={disabled}
                      onValueChange={(value) =>
                        onChange({
                          ...rules,
                          [id]: { ...rules[id], [limit]: value },
                        })
                      }
                    />
                    <span id={unitsId} className="unit-hint">
                      {units === undefined
                        ? '—'
                        : `${units} ${units === 1 ? 'unit' : 'units'}`}
                    </span>
                  </div>
                )
              })}
            </div>
          )
        })}
        <div className={`area-total ${totalClass}`}>
          <span>Range totals</span>
          <span>{percentFormatter.format(totals[0])}%</span>
          <span>{percentFormatter.format(totals[1])}%</span>
        </div>
        <div className={`area-total unit-total ${totalClass}`}>
          <span>Adjusted units</span>
          <span>{adjusted?.[0] ?? '—'}</span>
          <span>{adjusted?.[1] ?? '—'}</span>
        </div>
      </div>
      {!disabled && adjusted && !adjustedValid && (
        <p className="input-hint invalid">
          The adjusted ranges must cover {totalUnits} units.
        </p>
      )}
      <p id={ruleHintId} className="input-hint">
        {children} Minimums must be at most their maximums.
        {wholeTiles &&
          ' Kit keeps tiles whole, so actual areas may differ. Max 0% always excludes an option.'}
      </p>
    </details>
  )
}
