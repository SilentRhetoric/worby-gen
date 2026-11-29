import { describe, expect, it } from 'vitest'
import { assignTextures, sharedEdgeLength } from './adjacency'
import {
  assignTextureAreas,
  getTextureUnitBounds,
  isValidTextureRules,
  validateTextureSettings,
  type TextureAreaSettings,
} from './textureAllocation'
import {
  DEFAULT_TEXTURE_RULES,
  TEXTURES,
  type ColorRule,
  type TextureId,
  type WallComponent,
} from './types'

function rules(updates: Partial<Record<TextureId, ColorRule>>) {
  return Object.fromEntries(
    TEXTURES.map(({ id }) => [id, updates[id] ?? { min: 0, max: 0 }]),
  ) as Record<TextureId, ColorRule>
}

function tile(
  id: string,
  x: number,
  y: number,
  width = 1,
  height = 1,
): WallComponent {
  return { id, x, y, width, height, color: 'white' }
}

function random(seed = 1) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function assertAllocation(
  original: readonly WallComponent[],
  textured: readonly WallComponent[],
  settings: TextureAreaSettings,
) {
  const colorCells = (components: readonly WallComponent[]) => {
    const cells = new Map<string, string>()
    for (const component of components) {
      for (let y = component.y; y < component.y + component.height; y++) {
        for (let x = component.x; x < component.x + component.width; x++) {
          expect(cells.has(`${x},${y}`)).toBe(false)
          cells.set(`${x},${y}`, component.color)
        }
      }
    }
    return cells
  }
  expect(colorCells(textured)).toEqual(colorCells(original))
  expect(new Set(textured.map(({ id }) => id)).size).toBe(textured.length)
  const bounds = getTextureUnitBounds(settings)
  for (const { id } of TEXTURES) {
    const area = textured.reduce(
      (sum, component) =>
        sum +
        (component.texture === id ? component.width * component.height : 0),
      0,
    )
    expect(area).toBeGreaterThanOrEqual(bounds[id][0])
    expect(area).toBeLessThanOrEqual(bounds[id][1])
  }
  for (const component of textured) {
    expect(component.id).toMatch(/^[A-Za-z0-9_-]{1,80}$/)
    expect(Number.isInteger(component.width) && component.width >= 1).toBe(true)
    expect(Number.isInteger(component.height) && component.height >= 1).toBe(
      true,
    )
    expect(
      original.some(
        (source) =>
          source.color === component.color &&
          component.x >= source.x &&
          component.y >= source.y &&
          component.x + component.width <= source.x + source.width &&
          component.y + component.height <= source.y + source.height,
      ),
    ).toBe(true)
  }
}

describe('texture area bounds', () => {
  it('rounds fixed shares consistently with colors and leaves zero at zero', () => {
    const settings = {
      width: 16,
      height: 16,
      textureRules: rules({
        smooth: { min: 70, max: 70 },
        dots: { min: 30, max: 30 },
      }),
    }
    expect(getTextureUnitBounds(settings).smooth).toEqual([179, 179])
    expect(getTextureUnitBounds(settings).dots).toEqual([77, 77])
    expect(getTextureUnitBounds(settings).hexagon).toEqual([0, 0])
    expect(validateTextureSettings(settings)).toEqual([])
  })

  it('balances overfull minimums and retains flexible maximum capacity', () => {
    const settings = {
      width: 5,
      height: 2,
      textureRules: rules({
        smooth: { min: 60, max: 100 },
        dots: { min: 60, max: 100 },
      }),
    }
    expect(getTextureUnitBounds(settings).smooth).toEqual([5, 10])
    expect(getTextureUnitBounds(settings).dots).toEqual([5, 10])
    expect(validateTextureSettings(settings)).toEqual([])
  })

  it('explains positive minimums and maximums that cannot cover a small wall', () => {
    const textureRules = Object.fromEntries(
      TEXTURES.map(({ id }) => [id, { min: 1, max: 100 }]),
    ) as Record<TextureId, ColorRule>
    expect(
      validateTextureSettings({ width: 2, height: 2, textureRules })[0],
    ).toContain('10 textures with positive minimums')
    expect(
      validateTextureSettings({
        width: 10,
        height: 10,
        textureRules: rules({
          smooth: { min: 0, max: 10 },
          dots: { min: 0, max: 20 },
        }),
      })[0],
    ).toContain('allow only 30 units')
  })

  it.each([
    null,
    false,
    [],
    {},
    { smooth: { min: 0, max: 100 } },
    { ...DEFAULT_TEXTURE_RULES, smooth: { min: 50, max: 20 } },
    { ...DEFAULT_TEXTURE_RULES, smooth: { min: '0', max: 100 } },
    { ...DEFAULT_TEXTURE_RULES, smooth: { min: 0, max: Number.NaN } },
  ])('rejects malformed rules without coercion: %j', (value) => {
    expect(isValidTextureRules(value)).toBe(false)
    const settings = {
      width: 2,
      height: 2,
      textureRules: value,
    } as TextureAreaSettings
    expect(validateTextureSettings(settings)).not.toEqual([])
    expect(Object.values(getTextureUnitBounds(settings))).toEqual(
      TEXTURES.map(() => [0, 0]),
    )
  })
})

describe('texture area assignment', () => {
  it('rejects invalid geometry and terminates when a random draw cannot select a finish', () => {
    const settings = {
      width: 2,
      height: 2,
      textureRules: rules({
        smooth: { min: 0, max: 75 },
        dots: { min: 0, max: 75 },
      }),
    }
    expect(() =>
      assignTextureAreas(
        [tile('invalid', 0, 0, 2, Number.POSITIVE_INFINITY)],
        settings,
        random(),
        false,
      ),
    ).toThrow('bounded component geometry')
    expect(() =>
      assignTextureAreas([tile('one', 0, 0, 2, 2)], settings, () => NaN, false),
    ).toThrow('Unable to assign the remaining texture area')
  })

  it.each([false, true])(
    'keeps unbounded seeded behavior and geometry with avoidance=%s',
    (avoid) => {
      const components = [tile('one', 0, 0, 2, 2), tile('two', 2, 0, 2, 2)]
      const expected = assignTextures(components, random(7), avoid)
      for (const textureRules of [undefined, DEFAULT_TEXTURE_RULES])
        expect(
          assignTextureAreas(
            components,
            { width: 4, height: 2, textureRules },
            random(7),
            avoid,
          ),
        ).toEqual(expected)
    },
  )

  it('uses whole tiles when their areas fit the remaining finish budgets', () => {
    const components = [
      tile('one', 0, 0, 2, 2),
      { ...tile('two', 2, 0, 2, 2), color: 'blue' as const },
    ]
    const settings = {
      width: 4,
      height: 2,
      textureRules: rules({
        smooth: { min: 50, max: 50 },
        dots: { min: 50, max: 50 },
      }),
    }
    const result = assignTextureAreas(components, settings, random(), true)
    expect(result).toHaveLength(2)
    expect(
      result.map(({ texture: _texture, ...component }) => component),
    ).toEqual(components)
    assertAllocation(components, result, settings)
  })

  it('subdivides oversized color tiles into quota-fitting rectangles without ID collisions', () => {
    const components = [tile('component-texture-1', 0, 0, 4, 4)]
    const before = structuredClone(components)
    const settings = {
      width: 4,
      height: 4,
      textureRules: rules({
        smooth: { min: 43.75, max: 43.75 },
        dots: { min: 56.25, max: 56.25 },
      }),
    }
    const result = assignTextureAreas(components, settings, random(), true)
    expect(result.length).toBeGreaterThan(1)
    expect(result.map(({ id }) => id)).not.toContain('component-texture-1')
    expect(components).toEqual(before)
    assertAllocation(components, result, settings)
    expect(result).toEqual(
      assignTextureAreas(components, settings, random(), true),
    )
  })

  it.each(TEXTURES.map(({ id }) => id))(
    'supports a forced 100%% %s finish despite avoidance',
    (texture) => {
      const components = [tile('one', 0, 0, 2, 2), tile('two', 2, 0, 2, 2)]
      const settings = {
        width: 4,
        height: 2,
        textureRules: rules({ [texture]: { min: 100, max: 100 } }),
      }
      const result = assignTextureAreas(components, settings, random(), true)
      expect(result.every((component) => component.texture === texture)).toBe(
        true,
      )
      assertAllocation(components, result, settings)
    },
  )

  it('prefers different bordering finishes when both are feasible within the quotas', () => {
    const components = [
      tile('one', 0, 0),
      tile('two', 1, 0),
      tile('three', 0, 1),
      tile('four', 1, 1),
    ]
    const settings = {
      width: 2,
      height: 2,
      textureRules: rules({
        smooth: { min: 50, max: 50 },
        dots: { min: 50, max: 50 },
      }),
    }
    const result = assignTextureAreas(components, settings, () => 0, true)
    for (let index = 0; index < result.length; index++) {
      for (let other = 0; other < index; other++) {
        if (sharedEdgeLength(result[index], result[other]))
          expect(result[index].texture).not.toBe(result[other].texture)
      }
    }
    const unconcerned = assignTextureAreas(components, settings, () => 0, false)
    expect(unconcerned[0].texture).toBe(unconcerned[1].texture)
    assertAllocation(components, result, settings)
  })

  it('fills varied rectangles within rounded ranges across seeds and avoidance choices', () => {
    const components = [
      tile('one', 0, 0, 5, 2),
      { ...tile('two', 0, 2, 2, 3), color: 'red' as const },
      { ...tile('three', 2, 2, 3, 3), color: 'black' as const },
    ]
    const settings = {
      width: 5,
      height: 5,
      textureRules: rules({
        smooth: { min: 20, max: 35 },
        dots: { min: 25, max: 50 },
        hexagon: { min: 20, max: 50 },
        'weave-2': { min: 0, max: 30 },
      }),
    }
    for (const avoid of [false, true]) {
      for (let seed = 0; seed < 30; seed++)
        assertAllocation(
          components,
          assignTextureAreas(components, settings, random(seed), avoid),
          settings,
        )
    }
  })
})
