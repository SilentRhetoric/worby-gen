import { ArrowUpRight } from 'lucide-react'
import { isValidColorRule, isValidGrid } from '../lib/generator'
import { getTextureUnitBounds } from '../lib/textureAllocation'
import {
  DEFAULT_TEXTURE_RULES,
  TEXTURES,
  type GeneratorSettings,
} from '../lib/types'
import { NeighborPreference } from './NeighborPreference'
import { NumericInput } from './NumericInput'

const percentFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 8,
})

export function TextureSettings({
  settings,
  busy,
  onChange,
}: {
  settings: GeneratorSettings
  busy: boolean
  onChange: (update: Partial<GeneratorSettings>) => void
}) {
  const rules = settings.textureRules ?? DEFAULT_TEXTURE_RULES
  const enabled = settings.texturesEnabled ?? false
  const bounds =
    isValidGrid(settings.width, settings.height) &&
    TEXTURES.every(({ id }) => isValidColorRule(rules[id]))
      ? getTextureUnitBounds(settings)
      : null
  const area = settings.width * settings.height
  const totals = TEXTURES.reduce(
    (sum, { id }) => [sum[0] + rules[id].min, sum[1] + rules[id].max],
    [0, 0],
  )
  const unitTotals = bounds
    ? TEXTURES.reduce(
        (sum, { id }) => [sum[0] + bounds[id][0], sum[1] + bounds[id][1]],
        [0, 0],
      )
    : null
  const valid = unitTotals && unitTotals[0] <= area && unitTotals[1] >= area

  return (
    <section
      id="texture-settings"
      className="control-section texture-section"
      aria-labelledby="texture-settings-heading"
    >
      <div className="section-heading">
        <h3 id="texture-settings-heading">Textures</h3>
      </div>
      <label className="setting-toggle" htmlFor="textures-enabled">
        Enable textures
        <input
          id="textures-enabled"
          className="setting-switch"
          type="checkbox"
          role="switch"
          checked={enabled}
          aria-describedby="textures-hint"
          disabled={busy}
          onChange={(event) =>
            onChange({ texturesEnabled: event.target.checked })
          }
        />
      </label>
      <p id="textures-hint" className="section-footnote">
        {enabled
          ? '10 finishes · Apply limits on Generate'
          : 'Off · All components smooth'}
      </p>
      <NeighborPreference
        kind="texture"
        checked={settings.avoidAdjacentTextures ?? false}
        disabled={busy || !enabled}
        onChange={(avoidAdjacentTextures) =>
          onChange({ avoidAdjacentTextures })
        }
      />
      <details className="area-limits">
        <summary>Texture area limits</summary>
        <div className="area-table">
          <div className="area-table-head">
            <span>FINISH</span>
            <span>MIN %</span>
            <span>MAX %</span>
          </div>
          {TEXTURES.map(({ id, name }) => (
            <div className="area-rule" key={id}>
              <label htmlFor={`texture-${id}-min`}>{name}</label>
              {(['min', 'max'] as const).map((bound) => (
                <div className="area-bound" key={bound}>
                  <NumericInput
                    id={`texture-${id}-${bound}`}
                    aria-label={`${name} texture ${bound === 'min' ? 'minimum' : 'maximum'} percentage`}
                    aria-describedby={`texture-${id}-${bound}-units`}
                    aria-invalid={rules[id].min > rules[id].max || undefined}
                    min={0}
                    max={100}
                    value={rules[id][bound]}
                    disabled={busy || !enabled}
                    onValueChange={(value) =>
                      onChange({
                        textureRules: {
                          ...rules,
                          [id]: { ...rules[id], [bound]: value },
                        },
                      })
                    }
                  />
                  <span
                    id={`texture-${id}-${bound}-units`}
                    className="unit-hint"
                  >
                    {bounds?.[id][bound === 'min' ? 0 : 1] ?? '—'}{' '}
                    {bounds?.[id][bound === 'min' ? 0 : 1] === 1
                      ? 'unit'
                      : 'units'}
                  </span>
                </div>
              ))}
            </div>
          ))}
          <div className={`area-total ${valid ? '' : 'invalid'}`}>
            <span>Range totals</span>
            <span>{percentFormatter.format(totals[0])}%</span>
            <span>{percentFormatter.format(totals[1])}%</span>
          </div>
          <div className={`area-total unit-total ${valid ? '' : 'invalid'}`}>
            <span>Adjusted units</span>
            <span>{unitTotals?.[0] ?? '—'}</span>
            <span>{unitTotals?.[1] ?? '—'}</span>
          </div>
        </div>
        <p className="input-hint">
          Percent of canvas area. Rounded like colors. Min must be at most max.
          Max 0% excludes a finish; 0–100% leaves it unrestricted. Limits may
          split tiles to fit.
        </p>
      </details>
      <a
        className="texture-pack-link"
        href="https://makerworld.com/en/models/2751300-worby-fine-texture-pack-all-sizes"
        target="_blank"
        rel="noopener noreferrer"
      >
        FINE Texture Pack by Smilios <ArrowUpRight size={11} />
      </a>
    </section>
  )
}
