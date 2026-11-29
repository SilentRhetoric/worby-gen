import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WallPreview } from '../components/WallPreview'
import { mockTextureMapDownloads } from './textureMapTestAssets'
import { COLORS, TEXTURES, type Design, type TextureId } from './types'
import {
  getComponentTexture,
  renderTextureDefinitions,
  TextureDefinitions,
  TextureSwatch,
} from './textures'

const allTextures = TEXTURES.map(({ id }) => id)
const allUses = allTextures.map((texture) => ({ texture, width: 1, height: 1 }))

describe('texture rendering', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('uses the same STL-derived map identities in the canvas and exported images', async () => {
    mockTextureMapDownloads()
    const preview = renderToStaticMarkup(
      <svg>
        <defs>
          <TextureDefinitions idPrefix="test" uses={allUses} />
        </defs>
      </svg>,
    )
    const exported = await renderTextureDefinitions('test', allUses)
    const ids = (svg: string) =>
      [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])
    expect(ids(preview)).toEqual(ids(exported))
    expect(exported.match(/<pattern /g)).toHaveLength(9)
    expect(exported.match(/data:image\/png;base64,/g)).toHaveLength(9)
    expect(exported).not.toMatch(
      /<(?:filter|script)|href="(?:https?:|\/|javascript:)/,
    )
    expect(preview).not.toContain('data:image/png;base64,')
    for (const match of exported.matchAll(
      /href="data:image\/png;base64,([A-Za-z\d+/=]+)"/g,
    )) {
      expect(
        Buffer.from(match[1], 'base64').subarray(0, 8).toString('hex'),
      ).toBe('89504e470d0a1a0a')
    }
    expect(exported).toContain('patternUnits="userSpaceOnUse"')
  })

  it('omits smooth patterns and deduplicates source images and repeated size definitions', async () => {
    mockTextureMapDownloads()
    expect(
      await renderTextureDefinitions('test', [
        { texture: 'smooth', width: 1, height: 1 },
      ]),
    ).toBe('')
    const definitions = await renderTextureDefinitions('test', [
      { texture: 'dots', width: 2, height: 1 },
      { texture: 'dots', width: 2, height: 1 },
      { texture: 'dots', width: 1, height: 2 },
      { texture: 'smooth', width: 1, height: 1 },
    ])
    expect(definitions.match(/<pattern /g)).toHaveLength(2)
    expect(definitions.match(/data:image\/png;base64,/g)).toHaveLength(1)
  })

  it('normalizes disabled, missing, and unknown texture values to smooth', async () => {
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
    expect(
      await renderTextureDefinitions('test', [
        { texture: '<script>' as TextureId, width: 1, height: 1 },
      ]),
    ).toBe('')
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
