import { describe, expect, it } from 'vitest'
import { getComponentLimits } from './componentLimits'
import { MAX_SEED_LENGTH } from './seeds'
import {
  generateDesign,
  getColorAreas,
  getColorCellBounds,
  getColorUnitBounds,
  isValidColorRule,
  isValidColorRules,
  isValidGrid,
  validateSettings,
} from './generator'
import {
  COLORS,
  DEFAULT_SETTINGS,
  DEFAULT_TEXTURE_RULES,
  type Design,
  type GeneratorSettings,
} from './types'

describe('shared generation input validation', () => {
  it('accepts only whole grid dimensions from 1 through 20', () => {
    expect(isValidGrid(1, 20)).toBe(true)
    expect(isValidGrid(20, 1)).toBe(true)
    for (const invalid of [
      0,
      21,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '12',
      null,
      undefined,
    ]) {
      expect(isValidGrid(invalid, 10)).toBe(false)
      expect(isValidGrid(12, invalid)).toBe(false)
    }
  })

  it('keeps fractional, fixed, and aggregate color rules consistent with generation', () => {
    for (const rule of [
      { min: 0, max: 0 },
      { min: 100, max: 100 },
      { min: 1e-20, max: 0.5 },
      { min: 25.5, max: 45.5 },
    ])
      expect(isValidColorRule(rule)).toBe(true)

    // Overfull minimum percentages are balanced after rounding, not rejected
    // as malformed individual rules.
    const rules = Object.fromEntries(
      COLORS.map(({ id }) => [id, { min: 30, max: 100 }]),
    )
    expect(isValidColorRules(rules)).toBe(true)
    expect(
      validateSettings({
        ...DEFAULT_SETTINGS,
        colorRules: rules as GeneratorSettings['colorRules'],
      }),
    ).toEqual([])
  })

  it('rejects incomplete palettes and malformed numeric rules', () => {
    for (const invalid of [
      null,
      [],
      {},
      { min: 0 },
      { min: -1, max: 100 },
      { min: 0, max: 101 },
      { min: 20, max: 10 },
      { min: '0', max: 100 },
      { min: 0, max: Number.POSITIVE_INFINITY },
      { min: Number.NaN, max: 100 },
    ]) {
      expect(isValidColorRule(invalid)).toBe(false)
      expect(
        isValidColorRules({ ...DEFAULT_SETTINGS.colorRules, red: invalid }),
      ).toBe(false)
    }
    expect(isValidColorRules(DEFAULT_SETTINGS.colorRules)).toBe(true)
    expect(isValidColorRules({ white: { min: 0, max: 100 } })).toBe(false)
    expect(isValidColorRules(null)).toBe(false)
    expect(isValidColorRules([])).toBe(false)
  })

  it('does not read area rules or bounds from an object prototype', () => {
    const colorRules = Object.create(
      DEFAULT_SETTINGS.colorRules,
    ) as GeneratorSettings['colorRules']
    expect(isValidColorRules(colorRules)).toBe(false)
    expect(isValidColorRule(Object.create({ min: 0, max: 100 }))).toBe(false)
    expect(generateDesign({ ...DEFAULT_SETTINGS, colorRules }).error).toContain(
      'White needs a minimum and maximum',
    )
  })
})

function assertValidDesign(design: Design, settings: GeneratorSettings) {
  const { maxWidth, maxHeight } = getComponentLimits(settings)
  const occupied = new Set<string>()
  expect(new Set(design.components.map((component) => component.id)).size).toBe(
    design.components.length,
  )
  for (const component of design.components) {
    expect(component.width).toBeGreaterThanOrEqual(1)
    expect(component.width).toBeLessThanOrEqual(maxWidth)
    expect(component.height).toBeGreaterThanOrEqual(1)
    expect(component.height).toBeLessThanOrEqual(maxHeight)
    expect(component.x).toBeGreaterThanOrEqual(0)
    expect(component.y).toBeGreaterThanOrEqual(0)
    expect(component.x + component.width).toBeLessThanOrEqual(settings.width)
    expect(component.y + component.height).toBeLessThanOrEqual(settings.height)
    for (let y = component.y; y < component.y + component.height; y++) {
      for (let x = component.x; x < component.x + component.width; x++) {
        const key = `${x},${y}`
        expect(occupied.has(key)).toBe(false)
        occupied.add(key)
      }
    }
  }
  const area = settings.width * settings.height
  expect(occupied.size).toBe(area)
  const colorAreas = getColorAreas(design)
  for (const { id } of COLORS) {
    const [minimum, maximum] = getColorCellBounds(settings, id)
    expect(colorAreas[id]).toBeGreaterThanOrEqual(minimum)
    expect(colorAreas[id]).toBeLessThanOrEqual(maximum)
  }
}

describe('WORBY constrained generation', () => {
  it('fills the default grid with printable modules and exact requested color areas', () => {
    const result = generateDesign(DEFAULT_SETTINGS)
    expect(result.error).toBeUndefined()
    expect(result.design).toBeDefined()
    assertValidDesign(result.design!, DEFAULT_SETTINGS)
    expect(getColorAreas(result.design!)).toEqual({
      white: 48,
      black: 36,
      red: 12,
      blue: 12,
      yellow: 12,
    })
  })

  it('is repeatable from a seed and varies for another seed', () => {
    expect(generateDesign(DEFAULT_SETTINGS)).toEqual(
      generateDesign(DEFAULT_SETTINGS),
    )
    expect(
      generateDesign({ ...DEFAULT_SETTINGS, seed: 'another-wall' }).design,
    ).not.toEqual(generateDesign(DEFAULT_SETTINGS).design)
  })

  it('uses the same seed limit as the editor and saved designs', () => {
    const seed = 's'.repeat(MAX_SEED_LENGTH)
    expect(generateDesign({ ...DEFAULT_SETTINGS, seed }).design?.seed).toBe(
      seed,
    )
    expect(
      generateDesign({ ...DEFAULT_SETTINGS, seed: `${seed}s` }).error,
    ).toContain(`no more than ${MAX_SEED_LENGTH} characters`)
  })

  it('keeps finite inactive texture drafts in a bounded snapshot', () => {
    const textureRules = {
      ...DEFAULT_TEXTURE_RULES,
      smooth: { min: 70, max: 30, extra: () => {} },
      extra: () => {},
    }
    const result = generateDesign({ ...DEFAULT_SETTINGS, textureRules })
    expect(result.design?.textureRules).toEqual({
      ...DEFAULT_TEXTURE_RULES,
      smooth: { min: 70, max: 30 },
    })
    const malformed = generateDesign({
      ...DEFAULT_SETTINGS,
      textureRules: { ...textureRules, smooth: { min: NaN, max: 100 } },
    })
    expect(malformed.design?.textureRules).toEqual(DEFAULT_TEXTURE_RULES)
  })

  it('balances rounded fixed shares by lowering the largest count to fit the grid', () => {
    const settings = { ...DEFAULT_SETTINGS, width: 3, height: 3 }
    const result = generateDesign(settings)
    expect(result.error).toBeUndefined()
    assertValidDesign(result.design!, settings)
    expect(getColorAreas(result.design!)).toEqual({
      white: 3,
      black: 3,
      red: 1,
      blue: 1,
      yellow: 1,
    })
  })

  it('balances 70% and 30% on 256 units to 179 and 77 units', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 16,
      height: 16,
      colorRules: {
        white: { min: 70, max: 70 },
        black: { min: 30, max: 30 },
        red: { min: 0, max: 0 },
        blue: { min: 0, max: 0 },
        yellow: { min: 0, max: 0 },
      },
    }
    expect(getColorUnitBounds(settings)).toEqual({
      white: [179, 179],
      black: [77, 77],
      red: [0, 0],
      blue: [0, 0],
      yellow: [0, 0],
    })
    const result = generateDesign(settings)
    expect(result.error).toBeUndefined()
    assertValidDesign(result.design!, settings)
    expect(getColorAreas(result.design!).white).toBe(179)
    expect(getColorAreas(result.design!).black).toBe(77)
  })

  it('repeatedly lowers the current largest count and uses palette order for ties', () => {
    const settings = { ...DEFAULT_SETTINGS, width: 3, height: 2 }
    expect(getColorUnitBounds(settings)).toEqual({
      white: [1, 1],
      black: [2, 2],
      red: [1, 1],
      blue: [1, 1],
      yellow: [1, 1],
    })
    const overfull: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 5,
      height: 1,
      colorRules: {
        white: { min: 100, max: 100 },
        black: { min: 100, max: 100 },
        red: { min: 100, max: 100 },
        blue: { min: 0, max: 0 },
        yellow: { min: 0, max: 0 },
      },
    }
    expect(getColorUnitBounds(overfull)).toEqual({
      white: [1, 1],
      black: [2, 2],
      red: [2, 2],
      blue: [0, 0],
      yellow: [0, 0],
    })
    expect(generateDesign(overfull).error).toBeUndefined()
  })

  it('adjusts fixed rules together and keeps mixed ranges in order', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 3,
      height: 3,
      colorRules: {
        ...DEFAULT_SETTINGS.colorRules,
        black: { min: 30, max: 50 },
      },
    }
    const bounds = getColorUnitBounds(settings)
    expect(bounds.white).toEqual([3, 3])
    expect(bounds.black).toEqual([3, 5])
    for (const { id } of COLORS)
      expect(bounds[id][0]).toBeLessThanOrEqual(bounds[id][1])
    assertValidDesign(generateDesign(settings).design!, settings)
  })

  it('balances rounded maximums totaling at most 100% without dropping below minimums', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 3,
      height: 3,
      colorRules: {
        white: { min: 40, max: 40 },
        black: { min: 0, max: 30 },
        red: { min: 0, max: 10 },
        blue: { min: 0, max: 10 },
        yellow: { min: 0, max: 10 },
      },
    }
    expect(getColorUnitBounds(settings)).toEqual({
      white: [4, 4],
      black: [0, 2],
      red: [0, 1],
      blue: [0, 1],
      yellow: [0, 1],
    })
    assertValidDesign(generateDesign(settings).design!, settings)
  })

  it('keeps broad maximum ranges flexible instead of forcing a fixed mix', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 3,
      height: 3,
      colorRules: Object.fromEntries(
        COLORS.map(({ id }) => [id, { min: 0, max: 100 }]),
      ) as GeneratorSettings['colorRules'],
    }
    for (const { id } of COLORS)
      expect(getColorUnitBounds(settings)[id]).toEqual([0, 9])
    assertValidDesign(generateDesign(settings).design!, settings)
  })

  it('explains when the canvas cannot give every positive minimum at least one unit', () => {
    const result = generateDesign({ ...DEFAULT_SETTINGS, width: 2, height: 2 })
    expect(result.design).toBeUndefined()
    expect(result.error).toContain(
      '5 colors with positive minimums need at least 5 units',
    )
    expect(result.error).toContain('grid has 4 units')
    expect(result.error).toContain('Set a minimum to 0%')
  })

  it('rounds a fractional fixed percentage up when the other colors can fill the grid', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 3,
      height: 3,
      colorRules: {
        white: { min: 10, max: 10 },
        black: { min: 0, max: 100 },
        red: { min: 0, max: 0 },
        blue: { min: 0, max: 0 },
        yellow: { min: 0, max: 0 },
      },
    }
    const result = generateDesign(settings)
    expect(result.error).toBeUndefined()
    assertValidDesign(result.design!, settings)
    expect(getColorAreas(result.design!)).toEqual({
      white: 1,
      black: 8,
      red: 0,
      blue: 0,
      yellow: 0,
    })
  })

  it('rounds both fractional bounds up, preserving exactly zero and every positive bound', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 3,
      height: 3,
      colorRules: {
        white: { min: 10, max: 20 },
        black: { min: 0, max: 0 },
        red: { min: 1e-20, max: 1e-20 },
        blue: { min: 0, max: 100 },
        yellow: { min: 0, max: 0 },
      },
    }
    expect(getColorCellBounds(settings, 'white')).toEqual([1, 2])
    expect(getColorCellBounds(settings, 'black')).toEqual([0, 0])
    expect(getColorCellBounds(settings, 'red')).toEqual([1, 1])
    const result = generateDesign(settings)
    expect(result.error).toBeUndefined()
    assertValidDesign(result.design!, settings)
    expect(getColorAreas(result.design!).red).toBe(1)
    expect(getColorAreas(result.design!).black).toBe(0)
    expect(getColorAreas(result.design!).yellow).toBe(0)
  })

  it('uses rounded-up maximums to fill a grid that rounded-down maximums cannot fill', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 3,
      height: 3,
      colorRules: {
        white: { min: 0, max: 10 },
        black: { min: 0, max: 80 },
        red: { min: 0, max: 0 },
        blue: { min: 0, max: 0 },
        yellow: { min: 0, max: 0 },
      },
    }
    const result = generateDesign(settings)
    expect(result.error).toBeUndefined()
    assertValidDesign(result.design!, settings)
    expect(getColorAreas(result.design!)).toEqual({
      white: 1,
      black: 8,
      red: 0,
      blue: 0,
      yellow: 0,
    })
  })

  it('rejects impossible aggregate bounds and invalid inputs', () => {
    const lowMax = Object.fromEntries(
      COLORS.map(({ id }) => [id, { min: 0, max: 10 }]),
    ) as GeneratorSettings['colorRules']
    const highMin = Object.fromEntries(
      COLORS.map(({ id }) => [id, { min: 30, max: 100 }]),
    ) as GeneratorSettings['colorRules']
    expect(
      validateSettings({ ...DEFAULT_SETTINGS, colorRules: lowMax }).join(' '),
    ).toContain('maximums')
    const balancedHighMin = { ...DEFAULT_SETTINGS, colorRules: highMin }
    expect(validateSettings(balancedHighMin)).toHaveLength(0)
    assertValidDesign(generateDesign(balancedHighMin).design!, balancedHighMin)
    expect(
      validateSettings({ ...DEFAULT_SETTINGS, width: 21 }),
    ).not.toHaveLength(0)
    expect(
      validateSettings({ ...DEFAULT_SETTINGS, height: Number.NaN }),
    ).not.toHaveLength(0)
    expect(
      validateSettings({
        ...DEFAULT_SETTINGS,
        seed: null,
      } as unknown as GeneratorSettings),
    ).not.toHaveLength(0)
    expect(
      validateSettings(null as unknown as GeneratorSettings),
    ).not.toHaveLength(0)
  })

  it('safely handles incomplete numeric input without producing NaN or looping', () => {
    const empty = {
      white: [0, 0],
      black: [0, 0],
      red: [0, 0],
      blue: [0, 0],
      yellow: [0, 0],
    }
    expect(
      getColorUnitBounds({
        ...DEFAULT_SETTINGS,
        width: Number.POSITIVE_INFINITY,
      }),
    ).toEqual(empty)
    expect(getColorUnitBounds({ ...DEFAULT_SETTINGS, height: 0 })).toEqual(
      empty,
    )
    expect(
      getColorUnitBounds({
        ...DEFAULT_SETTINGS,
        colorRules: {
          ...DEFAULT_SETTINGS.colorRules,
          red: { min: 0, max: Number.NaN },
        },
      }),
    ).toEqual(empty)
    expect(getColorUnitBounds(null as unknown as GeneratorSettings)).toEqual(
      empty,
    )
  })

  it('stops maximum balancing when all positive bounds are already one unit', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 1,
      height: 1,
      colorRules: Object.fromEntries(
        COLORS.map(({ id }) => [id, { min: 0, max: 1 }]),
      ) as GeneratorSettings['colorRules'],
    }
    for (const { id } of COLORS)
      expect(getColorUnitBounds(settings)[id]).toEqual([0, 1])
    assertValidDesign(generateDesign(settings).design!, settings)
  })

  it('covers edge dimensions, broad ranges, rotation, and the maximum grid', () => {
    const flexible = Object.fromEntries(
      COLORS.map(({ id }) => [id, { min: 0, max: 100 }]),
    ) as GeneratorSettings['colorRules']
    for (const [width, height] of [
      [1, 1],
      [1, 20],
      [20, 1],
      [3, 7],
      [20, 20],
    ]) {
      for (let index = 0; index < 5; index++) {
        const settings = {
          ...DEFAULT_SETTINGS,
          width,
          height,
          colorRules: flexible,
          seed: `edge-${index}`,
        }
        const result = generateDesign(settings)
        expect(result.error).toBeUndefined()
        assertValidDesign(result.design!, settings)
      }
    }
  })

  it('fills the maximum single-color grid with printable components', () => {
    const colorRules = Object.fromEntries(
      COLORS.map(({ id }) => [
        id,
        { min: id === 'white' ? 100 : 0, max: id === 'white' ? 100 : 0 },
      ]),
    ) as GeneratorSettings['colorRules']
    const settings = {
      ...DEFAULT_SETTINGS,
      width: 20,
      height: 20,
      colorRules,
    }
    const result = generateDesign(settings)
    assertValidDesign(result.design!, settings)
    expect(
      result.design!.components.every(
        (component) => component.color === 'white',
      ),
    ).toBe(true)
  })

  it('honors fractional percentage bounds with printable components', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 7,
      height: 9,
      colorRules: {
        white: { min: 25.5, max: 45.5 },
        black: { min: 20.5, max: 40.5 },
        red: { min: 5.5, max: 15.5 },
        blue: { min: 5.5, max: 15.5 },
        yellow: { min: 5.5, max: 15.5 },
      },
    }
    const result = generateDesign(settings)
    expect(result.error).toBeUndefined()
    assertValidDesign(result.design!, settings)
  })
})
