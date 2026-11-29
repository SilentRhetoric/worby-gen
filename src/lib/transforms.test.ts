import { afterEach, describe, expect, it, vi } from 'vitest'
import { getComponentLimits } from './componentLimits'
import { renderDesignSvg } from './export'
import { getColorAreas } from './generator'
import { loadState, saveState, type SavedState } from './storage'
import { mockTextureMapDownloads } from './textureMapTestAssets'
import {
  transformDesign,
  transformSettings,
  type CanvasTransform,
} from './transforms'
import {
  DEFAULT_SETTINGS,
  DEFAULT_TEXTURE_RULES,
  type Design,
  type GeneratorSettings,
} from './types'

const actions: CanvasTransform[] = [
  'flip-horizontal',
  'flip-vertical',
  'rotate-clockwise',
  'rotate-counterclockwise',
]

afterEach(() => vi.unstubAllGlobals())

const design: Design = {
  width: 7,
  height: 4,
  maxComponentWidth: 5,
  maxComponentHeight: 2,
  mode: 'mondrian',
  texturesEnabled: false,
  avoidAdjacentColors: true,
  avoidAdjacentTextures: false,
  textureRules: structuredClone(DEFAULT_TEXTURE_RULES),
  seed: 'asymmetric-transform',
  components: [
    {
      id: 'red',
      x: 0,
      y: 0,
      width: 3,
      height: 2,
      color: 'red',
      texture: 'smooth',
    },
    {
      id: 'blue',
      x: 3,
      y: 0,
      width: 4,
      height: 1,
      color: 'blue',
      texture: 'smooth',
    },
    {
      id: 'white',
      x: 3,
      y: 1,
      width: 4,
      height: 1,
      color: 'white',
      texture: 'smooth',
    },
    {
      id: 'black',
      x: 0,
      y: 2,
      width: 2,
      height: 2,
      color: 'black',
      texture: 'smooth',
    },
    {
      id: 'yellow',
      x: 2,
      y: 2,
      width: 5,
      height: 2,
      color: 'yellow',
      texture: 'smooth',
    },
  ],
}

/** Assert coverage and component constraints while reading the actual color map. */
function colorRows(wall: Design): string[] {
  const colors = { red: 'R', blue: 'B', white: 'W', black: 'K', yellow: 'Y' }
  const cells = Array<string | undefined>(wall.width * wall.height)
  const { maxWidth, maxHeight } = getComponentLimits(wall)
  for (const panel of wall.components) {
    expect(panel.width).toBeGreaterThan(0)
    expect(panel.height).toBeGreaterThan(0)
    expect(panel.width).toBeLessThanOrEqual(maxWidth)
    expect(panel.height).toBeLessThanOrEqual(maxHeight)
    expect(panel.x).toBeGreaterThanOrEqual(0)
    expect(panel.y).toBeGreaterThanOrEqual(0)
    expect(panel.x + panel.width).toBeLessThanOrEqual(wall.width)
    expect(panel.y + panel.height).toBeLessThanOrEqual(wall.height)
    for (let y = panel.y; y < panel.y + panel.height; y++) {
      for (let x = panel.x; x < panel.x + panel.width; x++) {
        const index = y * wall.width + x
        expect(cells[index]).toBeUndefined()
        cells[index] = colors[panel.color]
      }
    }
  }
  expect(cells.filter(Boolean)).toHaveLength(wall.width * wall.height)
  return Array.from({ length: wall.height }, (_, y) =>
    cells.slice(y * wall.width, (y + 1) * wall.width).join(''),
  )
}

describe('canvas transforms', () => {
  it.each([
    ['flip-horizontal', ['BBBBRRR', 'WWWWRRR', 'YYYYYKK', 'YYYYYKK']],
    ['flip-vertical', ['KKYYYYY', 'KKYYYYY', 'RRRWWWW', 'RRRBBBB']],
    [
      'rotate-clockwise',
      ['KKRR', 'KKRR', 'YYRR', 'YYWB', 'YYWB', 'YYWB', 'YYWB'],
    ],
    [
      'rotate-counterclockwise',
      ['BWYY', 'BWYY', 'BWYY', 'BWYY', 'RRYY', 'RRKK', 'RRKK'],
    ],
  ] as const)(
    'moves every colored cell correctly for %s',
    (action, expected) => {
      expect(colorRows(design)).toEqual([
        'RRRBBBB',
        'RRRWWWW',
        'KKYYYYY',
        'KKYYYYY',
      ])
      expect(colorRows(transformDesign(design, action))).toEqual(expected)
    },
  )

  it.each(actions)(
    'preserves color budgets, IDs, and metadata for %s',
    (action) => {
      const transformed = transformDesign(design, action)
      expect(getColorAreas(transformed)).toEqual(getColorAreas(design))
      expect(transformed.components.map(({ id }) => id)).toEqual(
        design.components.map(({ id }) => id),
      )
      expect(transformed.mode).toBe(design.mode)
      expect(transformed.seed).toBe(design.seed)
    },
  )

  it.each(['flip-horizontal', 'flip-vertical'] as const)(
    'returns to the original design after %s twice',
    (action) => {
      expect(transformDesign(transformDesign(design, action), action)).toEqual(
        design,
      )
    },
  )

  it.each(['rotate-clockwise', 'rotate-counterclockwise'] as const)(
    'returns to the original design after four %s turns',
    (action) => {
      let transformed = design
      for (let index = 0; index < 4; index++)
        transformed = transformDesign(transformed, action)
      expect(transformed).toEqual(design)
    },
  )

  it('reverses clockwise rotation with counterclockwise rotation', () => {
    expect(
      transformDesign(
        transformDesign(design, 'rotate-clockwise'),
        'rotate-counterclockwise',
      ),
    ).toEqual(design)
  })

  it.each(actions)('does not mutate the input for %s', (action) => {
    const original = structuredClone(design)
    const frozen = Object.freeze({
      ...original,
      components: original.components.map((panel) => Object.freeze(panel)),
    })
    const transformed = transformDesign(frozen, action)
    expect(frozen).toEqual(design)
    expect(transformed).not.toBe(frozen)
    expect(transformed.components).not.toBe(frozen.components)
    for (let index = 0; index < transformed.components.length; index++)
      expect(transformed.components[index]).not.toBe(frozen.components[index])
  })

  it.each(['rotate-clockwise', 'rotate-counterclockwise'] as const)(
    'swaps the canvas and applied component dimensions for %s',
    (action) => {
      const transformed = transformDesign(design, action)
      expect(transformed).toMatchObject({
        width: 4,
        height: 7,
        maxComponentWidth: 2,
        maxComponentHeight: 5,
      })
      colorRows(transformed)
    },
  )

  it('uses four-unit defaults when rotating a legacy design', () => {
    const legacy: Design = {
      width: 3,
      height: 2,
      seed: 'legacy',
      components: [{ ...design.components[0] }],
    }
    const rotated = transformDesign(legacy, 'rotate-clockwise')
    expect(rotated).toMatchObject({
      maxComponentWidth: 4,
      maxComponentHeight: 4,
    })
    expect(colorRows(rotated)).toEqual(['RR', 'RR', 'RR'])
  })

  it.each(actions)(
    'round-trips transformed geometry through storage for %s',
    (action) => {
      const transformed = transformDesign(design, action)
      const settings = transformSettings(
        {
          ...structuredClone(DEFAULT_SETTINGS),
          width: design.width,
          height: design.height,
          maxComponentWidth: design.maxComponentWidth,
          maxComponentHeight: design.maxComponentHeight,
          mode: design.mode,
          seed: design.seed,
        },
        action,
      )
      const state: SavedState = {
        settings,
        design: transformed,
        seedInput: design.seed,
        showGrid: true,
        dirty: false,
        edited: true,
      }
      const setItem = vi.fn()
      saveState(state, { setItem })
      expect(setItem).toHaveBeenCalledOnce()
      const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
      expect(restored).toEqual(state)
      expect(colorRows(restored.design)).toEqual(colorRows(transformed))
    },
  )

  it('exports rotated dimensions and rectangle geometry', async () => {
    mockTextureMapDownloads()
    const clockwise = transformDesign(design, 'rotate-clockwise')
    const svg = await renderDesignSvg(clockwise, false)
    expect(svg).toContain('WORBY wall design, 4 by 7 units')
    expect(svg).toContain(
      `<rect x="${2 + 2.5 / 70}" y="${2.5 / 70}" width="${2 - 5 / 70}" height="${3 - 5 / 70}"`,
    )
  })
})

describe('transforming generation settings', () => {
  const settings: GeneratorSettings = {
    ...DEFAULT_SETTINGS,
    width: 7,
    height: 4,
    maxComponentWidth: 5,
    maxComponentHeight: 2,
    mode: 'mondrian',
    seed: 'pending-seed',
  }

  it.each(['flip-horizontal', 'flip-vertical'] as const)(
    'retains settings for %s',
    (action) => {
      expect(transformSettings(settings, action)).toEqual(settings)
    },
  )

  it.each(['rotate-clockwise', 'rotate-counterclockwise'] as const)(
    'swaps both axes without changing rules or seed for %s',
    (action) => {
      const transformed = transformSettings(settings, action)
      expect(transformed).toEqual({
        ...settings,
        width: 4,
        height: 7,
        maxComponentWidth: 2,
        maxComponentHeight: 5,
      })
      expect(settings.width).toBe(7)
      expect(settings.maxComponentWidth).toBe(5)
    },
  )

  it('preserves invalid drafts while swapping their axes', () => {
    const invalid = {
      ...settings,
      width: 0,
      height: 2.5,
      maxComponentWidth: -1,
      maxComponentHeight: 6,
    }
    expect(transformSettings(invalid, 'rotate-clockwise')).toEqual({
      ...invalid,
      width: 2.5,
      height: 0,
      maxComponentWidth: 6,
      maxComponentHeight: -1,
    })
  })
})
