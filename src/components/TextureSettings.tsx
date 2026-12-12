import { ArrowUpRight } from 'lucide-react'
import { isValidColorRule, isValidGrid } from '../lib/generator'
import { getTextureUnitBounds } from '../lib/textureAllocation'
import {
  DEFAULT_TEXTURE_RULES,
  TEXTURES,
  type GeneratorSettings,
} from '../lib/types'
import { NeighborPreference } from './NeighborPreference'
import { AreaLimits } from './AreaLimits'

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
      <AreaLimits
        kind="texture"
        options={TEXTURES}
        rules={rules}
        unitBounds={bounds}
        totalUnits={area}
        wholeTiles={settings.mode === 'kit'}
        disabled={busy || !enabled}
        onChange={(textureRules) => onChange({ textureRules })}
      >
        Percent of canvas area, rounded like colors.
        {settings.mode !== 'kit' &&
          ' Max 0% excludes a finish. Limits may split tiles to fit.'}
      </AreaLimits>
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
