import { Check } from 'lucide-react'
import { useState } from 'react'
import { isValidGrid } from '../lib/gridLimits'
import {
  isValidKitCounts,
  KIT_SIZES,
  kitArea,
  kitTotals,
  MAX_KIT_COUNT,
  validateKit,
  type ColorKit,
  type KitCounts,
} from '../lib/kit'
import { COLORS, type ColorId } from '../lib/types'
import { DimensionStepper } from './DimensionStepper'

function tileCount(counts: KitCounts) {
  return KIT_SIZES.reduce((sum, { id }) => sum + counts[id], 0)
}

function TileIcon({ width, height }: { width: number; height: number }) {
  const x = Math.round((20 - width * 5) / 2)
  const y = Math.round((20 - height * 5) / 2)
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      {Array.from({ length: width * height }, (_, index) => (
        <rect
          key={index}
          x={x + (index % width) * 5}
          y={y + Math.floor(index / width) * 5}
          width="4"
          height="4"
          fill="currentColor"
        />
      ))}
    </svg>
  )
}

export function KitSettings({
  width,
  height,
  kit,
  status,
  onChange,
}: {
  width: number
  height: number
  kit: ColorKit
  status: 'pending' | 'matched' | 'recolored'
  onChange: (kit: ColorKit) => void
}) {
  const [color, setColor] = useState<ColorId>('white')
  const counts = kit[color]
  const selected = COLORS.find(({ id }) => id === color)!
  const totals = kitTotals(kit)
  const validCounts = COLORS.every(({ id }) => isValidKitCounts(kit[id]))
  const area = validCounts ? kitArea(totals) : null
  const target = isValidGrid(width, height) ? width * height : null
  const error = validateKit(width, height, kit)
  const needsMore = area !== null && target !== null && area < target
  const total = tileCount(totals)

  return (
    <section
      id="component-settings"
      className="control-section component-size-section kit-section"
      aria-labelledby="component-settings-heading"
    >
      <div className="section-heading">
        <h3 id="component-settings-heading">Tile kit</h3>
        {validCounts && (
          <span className="section-meta">
            {total} {total === 1 ? 'tile' : 'tiles'}
          </span>
        )}
      </div>
      <p className="section-footnote">
        Set counts by color. Tiles can rotate 90°.
      </p>
      <fieldset className="kit-colors">
        <legend className="sr-only">Tile color</legend>
        {COLORS.map(({ id, name, hex }) => {
          const count = tileCount(kit[id])
          const valid = isValidKitCounts(kit[id])
          const units = kitArea(kit[id])
          const summary = valid
            ? `${count} ${count === 1 ? 'tile' : 'tiles'} · ${units} grid ${units === 1 ? 'unit' : 'units'}`
            : 'Check tile counts'
          return (
            <label key={id} title={`${name} · ${summary}`}>
              <input
                type="radio"
                name="kit-color"
                value={id}
                checked={color === id}
                onChange={() => setColor(id)}
                aria-controls="kit-counts"
                aria-describedby={`kit-${id}-summary`}
              />
              <span
                className={`kit-swatch ${id}`}
                style={{ backgroundColor: hex }}
                aria-hidden="true"
              >
                {valid ? count : '!'}
              </span>
              {name}
              <span hidden id={`kit-${id}-summary`}>
                {summary}
              </span>
            </label>
          )
        })}
      </fieldset>
      <ul
        key={color}
        id="kit-counts"
        className="kit-list"
        aria-label={`${selected.name} tile counts`}
      >
        {KIT_SIZES.map((size) => (
          <li key={size.id} className={counts[size.id] > 0 ? 'in-kit' : ''}>
            <TileIcon width={size.width} height={size.height} />
            <DimensionStepper
              id={`kit-${color}-${size.id}`}
              label={`${size.width} × ${size.height} tiles`}
              accessibleLabel={`${selected.name} ${size.width} × ${size.height} tiles`}
              min={0}
              max={MAX_KIT_COUNT}
              emptyValue={0}
              value={counts[size.id]}
              onChange={(count) =>
                onChange({
                  ...kit,
                  [color]: { ...counts, [size.id]: count },
                })
              }
            />
          </li>
        ))}
      </ul>
      <div className="kit-coverage" role="status" aria-atomic="true">
        {area !== null && target !== null && (
          <>
            <div className="section-heading">
              Total coverage
              <strong>
                {area} / {target} {target === 1 ? 'unit' : 'units'}
              </strong>
            </div>
            <div className="kit-meter" aria-hidden="true">
              <span
                style={{ width: `${Math.min(100, (area / target) * 100)}%` }}
              />
            </div>
          </>
        )}
        {error ? (
          <p className={needsMore ? 'input-hint' : 'input-hint invalid'}>
            {error}
          </p>
        ) : target === null ? (
          <p className="input-hint invalid">Check the canvas dimensions.</p>
        ) : status === 'recolored' ? (
          <p className="input-hint">Generate to restore the kit colors.</p>
        ) : (
          <p className="section-footnote">
            <Check size={13} aria-hidden="true" />
            {status === 'matched'
              ? 'All tile sizes and colors match the kit.'
              : 'Area matches. Generate to check fit.'}
          </p>
        )}
      </div>
    </section>
  )
}
