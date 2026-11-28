import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPreview } from '../components/WallPreview'
import { COLORS, TEXTURES, type Design, type TextureId } from './types'
import {
  getComponentTexture,
  renderTextureDefinitions,
  TextureDefinitions,
  TextureSwatch,
} from './textures'

const allTextures = TEXTURES.map(({ id }) => id)

describe('texture rendering', () => {
  it('uses the same self-contained motifs in the canvas and exported images', () => {
    const preview = renderToStaticMarkup(
      <svg>
        <defs>
          <TextureDefinitions idPrefix="test" textures={allTextures} />
        </defs>
      </svg>,
    )
    const exported = renderTextureDefinitions('test', allTextures)
    const paths = (svg: string) =>
      [...svg.matchAll(/ d="([^"]+)"/g)].map((match) => match[1])
    expect(paths(preview)).toEqual(paths(exported))
    expect(exported.match(/<pattern /g)).toHaveLength(9)
    expect(exported).not.toMatch(/<(?:image|filter|script)|href=|https?:/)
    expect(exported).toContain('stroke="#fff"')
    expect(exported).toContain('stroke="#000"')
    expect(exported).toContain('patternUnits="userSpaceOnUse"')
  })

  it('omits smooth patterns and deduplicates definitions for repeated textures', () => {
    expect(renderTextureDefinitions('test', ['smooth'])).toBe('')
    const definitions = renderTextureDefinitions('test', [
      'dots',
      'dots',
      'smooth',
    ])
    expect(definitions.match(/<pattern /g)).toHaveLength(1)
  })

  it('normalizes disabled, missing, and unknown texture values to smooth', () => {
    expect(getComponentTexture({}, { texture: 'dots' })).toBe('smooth')
    expect(
      getComponentTexture({ texturesEnabled: false }, { texture: 'dots' }),
    ).toBe('smooth')
    expect(getComponentTexture({ texturesEnabled: true }, {})).toBe('smooth')
    expect(
      getComponentTexture(
        { texturesEnabled: true },
        { texture: '<script>' as TextureId },
      ),
    ).toBe('smooth')
    expect(renderTextureDefinitions('test', ['<script>' as TextureId])).toBe('')
  })

  it('keeps swatches decorative and smooth swatches free of pattern references', () => {
    const smooth = renderToStaticMarkup(<TextureSwatch texture="smooth" />)
    expect(smooth).toContain('aria-hidden="true"')
    expect(smooth).not.toContain('<pattern ')
    expect(smooth).not.toContain('url(')
  })

  it('names every color/texture combination for assistive technology without extra tab stops', () => {
    const design: Design = {
      width: 10,
      height: 5,
      seed: 'texture-accessibility',
      texturesEnabled: true,
      components: COLORS.flatMap((color, y) =>
        TEXTURES.map((texture, x) => ({
          id: `${color.id}-${texture.id}`,
          x,
          y,
          width: 1,
          height: 1,
          color: color.id,
          texture: texture.id,
        })),
      ),
    }
    const html = renderToStaticMarkup(
      <WallPreview
        design={design}
        showGrid={false}
        selectedId={null}
        onSelect={() => {}}
        zoom={100}
      />,
    )
    for (const color of COLORS) {
      for (const texture of TEXTURES) {
        expect(html).toContain(
          `${color.id}, ${texture.name} texture, 1 by 1 units`,
        )
      }
    }
    expect(html.match(/tabindex="0"/g)).toHaveLength(1)
    expect(html.match(/role="button"/g)).toHaveLength(50)
    expect(html.match(/<pattern /g)).toHaveLength(9)
    const disabled = renderToStaticMarkup(
      <WallPreview
        design={{ ...design, texturesEnabled: false }}
        showGrid={false}
        selectedId={null}
        onSelect={() => {}}
        zoom={100}
      />,
    )
    expect(disabled).not.toContain('<pattern ')
    expect(disabled.match(/Smooth texture/g)).toHaveLength(50)
  })
})
