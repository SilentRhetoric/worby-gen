import { describe, expect, it } from 'vitest'
import { generateDesign, getColorAreas } from './generator'
import { getTextureUnitBounds } from './textureAllocation'
import {
  DEFAULT_SETTINGS,
  DEFAULT_TEXTURE_RULES,
  TEXTURES,
  type Design,
  type GeneratorSettings,
  type TextureId,
} from './types'

function textureAreas(design: Design) {
  const areas = Object.fromEntries(TEXTURES.map(({ id }) => [id, 0])) as Record<
    TextureId,
    number
  >
  for (const tile of design.components)
    areas[tile.texture ?? 'smooth'] += tile.width * tile.height
  return areas
}

function limitedRules() {
  return {
    ...Object.fromEntries(TEXTURES.map(({ id }) => [id, { min: 0, max: 0 }])),
    smooth: { min: 20, max: 30 },
    dots: { min: 25, max: 40 },
    hexagons: { min: 25, max: 50 },
    'weave-2': { min: 0, max: 20 },
  } as NonNullable<GeneratorSettings['textureRules']>
}

describe.each(['balanced', 'mondrian'] as const)(
  '%s generation with texture area limits',
  (mode) => {
    it.each([
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ])(
      'honors both sets of limits with color avoidance=%s, texture avoidance=%s',
      (avoidAdjacentColors, avoidAdjacentTextures) => {
        for (const seed of ['texture-limits-1', 'texture-limits-2']) {
          const settings = {
            ...DEFAULT_SETTINGS,
            mode,
            seed,
            texturesEnabled: true,
            avoidAdjacentColors,
            avoidAdjacentTextures,
            textureRules: limitedRules(),
          }
          const result = generateDesign(settings)
          expect(result.error).toBeUndefined()
          const design = result.design!
          expect(design).toEqual(generateDesign(settings).design)
          expect(design.textureRules).toEqual(settings.textureRules)
          expect(getColorAreas(design)).toEqual({
            white: 48,
            black: 36,
            red: 12,
            blue: 12,
            yellow: 12,
          })
          const bounds = getTextureUnitBounds(settings)
          const areas = textureAreas(design)
          for (const { id } of TEXTURES) {
            expect(areas[id]).toBeGreaterThanOrEqual(bounds[id][0])
            expect(areas[id]).toBeLessThanOrEqual(bounds[id][1])
          }
          const occupied = new Set<number>()
          for (const tile of design.components) {
            expect(tile.width).toBeGreaterThanOrEqual(1)
            expect(tile.width).toBeLessThanOrEqual(4)
            expect(tile.height).toBeGreaterThanOrEqual(1)
            expect(tile.height).toBeLessThanOrEqual(4)
            for (let y = tile.y; y < tile.y + tile.height; y++) {
              for (let x = tile.x; x < tile.x + tile.width; x++) {
                expect(occupied.has(y * design.width + x)).toBe(false)
                occupied.add(y * design.width + x)
              }
            }
          }
          expect(occupied.size).toBe(settings.width * settings.height)
          expect(new Set(design.components.map(({ id }) => id)).size).toBe(
            design.components.length,
          )
        }
      },
    )

    it('reports texture quota conflicts before generation and ignores inactive limits', () => {
      const settings = {
        ...DEFAULT_SETTINGS,
        mode,
        texturesEnabled: true,
        textureRules: Object.fromEntries(
          TEXTURES.map(({ id }) => [id, { min: 0, max: 0 }]),
        ) as NonNullable<GeneratorSettings['textureRules']>,
      }
      expect(generateDesign(settings).error).toContain(
        'texture maximums allow only 0 units',
      )
      const disabled = generateDesign({ ...settings, texturesEnabled: false })
      expect(disabled.error).toBeUndefined()
      expect(textureAreas(disabled.design!).smooth).toBe(
        settings.width * settings.height,
      )
    })

    it('uses unrestricted legacy texture rules when omitted', () => {
      const legacy = { ...DEFAULT_SETTINGS, mode, texturesEnabled: true }
      delete legacy.textureRules
      expect(generateDesign(legacy)).toEqual(
        generateDesign({ ...legacy, textureRules: DEFAULT_TEXTURE_RULES }),
      )
    })
  },
)
