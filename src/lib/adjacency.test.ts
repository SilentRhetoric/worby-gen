import { describe, expect, it } from 'vitest'
import {
  assignTextures,
  matchingColorEdgeShare,
  sharedEdgeLength,
} from './adjacency'
import { generateDesign, getColorAreas } from './generator'
import {
  COLORS,
  DEFAULT_SETTINGS,
  TEXTURES,
  type GeneratorSettings,
  type WallComponent,
} from './types'

function tile(
  id: string,
  x: number,
  y: number,
  width = 1,
  height = 1,
): WallComponent {
  return { id, x, y, width, height, color: 'white' }
}

describe('bordering tile detection and texture assignment', () => {
  const center = tile('center', 2, 2, 2, 2)

  it.each([
    [tile('left', 0, 3, 2, 2), 1],
    [tile('right', 4, 1, 3, 4), 2],
    [tile('above', 1, 0, 2, 2), 1],
    [tile('below', 2, 4, 2, 2), 2],
    [tile('corner', 4, 4), 0],
    [tile('distant', 5, 2), 0],
  ])('measures the shared edge with %j in either order', (other, expected) => {
    expect(sharedEdgeLength(center, other)).toBe(expected)
    expect(sharedEdgeLength(other, center)).toBe(expected)
  })

  it('avoids partial borders on all four sides in arbitrary component order', () => {
    const components = [
      tile('below', 2, 4, 2, 1),
      tile('right', 4, 2, 1, 2),
      tile('above', 2, 0, 2, 2),
      tile('left', 0, 3, 2, 1),
      center,
    ]
    const random = assignTextures(components, () => 0, false)
    expect(random.every(({ texture }) => texture === 'smooth')).toBe(true)
    const separated = assignTextures(components, () => 0, true)
    expect(separated.at(-1)?.texture).not.toBe('smooth')
    for (let index = 0; index < separated.length; index++) {
      for (let other = 0; other < index; other++) {
        if (sharedEdgeLength(separated[index], separated[other]))
          expect(separated[index].texture).not.toBe(separated[other].texture)
      }
    }
    expect(components.every(({ texture }) => texture === undefined)).toBe(true)
  })

  it('does not separate textures that only touch at a corner', () => {
    expect(
      assignTextures(
        [tile('first', 0, 0), tile('second', 1, 1)],
        () => 0,
        true,
      ).map(({ texture }) => texture),
    ).toEqual(['smooth', 'smooth'])
  })

  it('still assigns a texture when a large tile borders every finish', () => {
    // Give ten adjacent one-unit neighbors different finishes. The large tile
    // must repeat one, so the preference cannot be treated as a hard rule.
    let call = 0
    const random = () => {
      const index = call++
      if (index === 0 || index >= TEXTURES.length) return 0
      return (index - 1 + 0.5) / (TEXTURES.length - 1)
    }
    const components = Array.from({ length: TEXTURES.length }, (_, y) =>
      tile(`neighbor-${y}`, 0, y),
    )
    components.push(tile('large', 1, 0, 1, TEXTURES.length))
    const textured = assignTextures(components, random, true)
    expect(
      new Set(textured.slice(0, -1).map(({ texture }) => texture)).size,
    ).toBe(TEXTURES.length)
    expect(TEXTURES.some(({ id }) => id === textured.at(-1)?.texture)).toBe(
      true,
    )
  })
})

describe.each(['balanced', 'mondrian'] as const)(
  '%s adjacency preferences',
  (mode) => {
    it.each([
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ])(
      'keeps seed reproduction, coverage and color quotas with color=%s texture=%s',
      (avoidAdjacentColors, avoidAdjacentTextures) => {
        const settings = {
          ...DEFAULT_SETTINGS,
          mode,
          texturesEnabled: true,
          avoidAdjacentColors,
          avoidAdjacentTextures,
          seed: 'independent-adjacency-preferences',
        }
        const design = generateDesign(settings).design!
        expect(design).toEqual(generateDesign(settings).design)
        expect(design.avoidAdjacentColors).toBe(avoidAdjacentColors)
        expect(design.avoidAdjacentTextures).toBe(avoidAdjacentTextures)
        expect(getColorAreas(design)).toEqual({
          white: 48,
          black: 36,
          red: 12,
          blue: 12,
          yellow: 12,
        })
        const occupied = new Set<string>()
        for (const component of design.components) {
          expect(component.width).toBeLessThanOrEqual(4)
          expect(component.height).toBeLessThanOrEqual(4)
          for (let y = component.y; y < component.y + component.height; y++) {
            for (let x = component.x; x < component.x + component.width; x++) {
              expect(occupied.has(`${x},${y}`)).toBe(false)
              occupied.add(`${x},${y}`)
            }
          }
        }
        expect(occupied.size).toBe(settings.width * settings.height)
      },
    )

    it('keeps texture preferences independent of layout and color choices', () => {
      for (const avoidAdjacentColors of [false, true]) {
        const settings = {
          ...DEFAULT_SETTINGS,
          mode,
          texturesEnabled: true,
          avoidAdjacentColors,
        }
        const random = generateDesign({
          ...settings,
          avoidAdjacentTextures: false,
        }).design!
        const separated = generateDesign({
          ...settings,
          avoidAdjacentTextures: true,
        }).design!
        const layout = (components: WallComponent[]) =>
          components.map(({ texture: _texture, ...component }) => component)
        expect(layout(separated.components)).toEqual(layout(random.components))
        for (let index = 0; index < separated.components.length; index++) {
          for (let other = 0; other < index; other++) {
            if (
              sharedEdgeLength(
                separated.components[index],
                separated.components[other],
              )
            )
              expect(separated.components[index].texture).not.toBe(
                separated.components[other].texture,
              )
          }
        }
      }
    })

    it('reduces matching color borders across seeded designs when enabled', () => {
      let randomRepetition = 0
      let separatedRepetition = 0
      let changed = 0
      for (let index = 0; index < 20; index++) {
        const settings = {
          ...DEFAULT_SETTINGS,
          mode,
          seed: `color-neighbors-${index}`,
        }
        const random = generateDesign({
          ...settings,
          avoidAdjacentColors: false,
        }).design!
        const separated = generateDesign({
          ...settings,
          avoidAdjacentColors: true,
        }).design!
        randomRepetition += matchingColorEdgeShare(random.components)
        separatedRepetition += matchingColorEdgeShare(separated.components)
        if (
          JSON.stringify(random.components) !==
          JSON.stringify(separated.components)
        )
          changed++
      }
      expect(changed).toBeGreaterThan(0)
      expect(separatedRepetition).toBeLessThan(randomRepetition)
    })

    it('uses legacy defaults when either preference is omitted', () => {
      const legacy = { ...DEFAULT_SETTINGS, mode }
      delete legacy.avoidAdjacentColors
      delete legacy.avoidAdjacentTextures
      expect(generateDesign(legacy)).toEqual(
        generateDesign({
          ...legacy,
          avoidAdjacentColors: true,
          avoidAdjacentTextures: false,
        }),
      )
    })

    it('allows unavoidable matching colors without relaxing quotas or failing', () => {
      const settings: GeneratorSettings = {
        ...DEFAULT_SETTINGS,
        mode,
        maxComponentWidth: 1,
        maxComponentHeight: 1,
        avoidAdjacentColors: true,
        avoidAdjacentTextures: true,
        colorRules: Object.fromEntries(
          COLORS.map(({ id }) => [
            id,
            { min: id === 'red' ? 100 : 0, max: id === 'red' ? 100 : 0 },
          ]),
        ) as GeneratorSettings['colorRules'],
      }
      const result = generateDesign(settings)
      expect(result.error).toBeUndefined()
      expect(getColorAreas(result.design!).red).toBe(
        settings.width * settings.height,
      )
      expect(
        result.design!.components.every(({ texture }) => texture === 'smooth'),
      ).toBe(true)
    })
  },
)

describe('adjacency preference validation', () => {
  it.each(['avoidAdjacentColors', 'avoidAdjacentTextures'] as const)(
    'rejects malformed %s flags instead of treating strings as booleans',
    (setting) => {
      for (const value of [null, 0, 1, 'false', [], {}])
        expect(
          generateDesign({
            ...DEFAULT_SETTINGS,
            [setting]: value,
          } as GeneratorSettings).error,
        ).toContain('must be enabled or disabled')
    },
  )
})
