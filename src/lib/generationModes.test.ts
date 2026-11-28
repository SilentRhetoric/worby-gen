import { describe, expect, it } from 'vitest'
import { getComponentLimits } from './componentLimits'
import { generateDesign, getColorAreas, getColorUnitBounds } from './generator'
import {
  COLORS,
  DEFAULT_SETTINGS,
  type Design,
  type ColorId,
  type GeneratorSettings,
} from './types'

function assertPrintableCover(design: Design, settings: GeneratorSettings) {
  const { maxWidth, maxHeight } = getComponentLimits(settings)
  const cells = new Map<number, string>()
  expect(new Set(design.components.map(({ id }) => id)).size).toBe(
    design.components.length,
  )
  for (const component of design.components) {
    expect(
      [component.x, component.y, component.width, component.height].every(
        Number.isInteger,
      ),
    ).toBe(true)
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
        const cell = y * design.width + x
        expect(cells.has(cell)).toBe(false)
        cells.set(cell, component.color)
      }
    }
  }
  expect(cells.size).toBe(settings.width * settings.height)
  const bounds = getColorUnitBounds(settings)
  for (const { id } of COLORS) {
    const area = [...cells.values()].filter((color) => color === id).length
    expect(area).toBeGreaterThanOrEqual(bounds[id][0])
    expect(area).toBeLessThanOrEqual(bounds[id][1])
  }
}

function fixedPalette(values: number[]): GeneratorSettings['colorRules'] {
  return Object.fromEntries(
    COLORS.map(({ id }, index) => [
      id,
      { min: values[index], max: values[index] },
    ]),
  ) as GeneratorSettings['colorRules']
}

function colorGrid(design: Design) {
  const grid = Array<ColorId>(design.width * design.height)
  for (const component of design.components) {
    for (let y = component.y; y < component.y + component.height; y++) {
      for (let x = component.x; x < component.x + component.width; x++) {
        grid[y * design.width + x] = component.color
      }
    }
  }
  return grid
}

/** Runs cross printable module seams, so a tiled band still counts as one line. */
function longestBlackRun(design: Design) {
  const grid = colorGrid(design)
  let longest = 0
  for (let y = 0; y < design.height; y++) {
    let run = 0
    for (let x = 0; x < design.width; x++) {
      run = grid[y * design.width + x] === 'black' ? run + 1 : 0
      longest = Math.max(longest, run)
    }
  }
  for (let x = 0; x < design.width; x++) {
    let run = 0
    for (let y = 0; y < design.height; y++) {
      run = grid[y * design.width + x] === 'black' ? run + 1 : 0
      longest = Math.max(longest, run)
    }
  }
  return longest
}

function primaryRegionCount(design: Design) {
  const grid = colorGrid(design)
  const visited = new Set<number>()
  let regions = 0
  for (let start = 0; start < grid.length; start++) {
    const color = grid[start]
    if (visited.has(start) || !['red', 'blue', 'yellow'].includes(color))
      continue
    regions++
    const pending = [start]
    visited.add(start)
    while (pending.length) {
      const cell = pending.pop()!
      const x = cell % design.width
      const y = Math.floor(cell / design.width)
      const neighbors = [
        x > 0 ? cell - 1 : -1,
        x + 1 < design.width ? cell + 1 : -1,
        y > 0 ? cell - design.width : -1,
        y + 1 < design.height ? cell + design.width : -1,
      ]
      for (const next of neighbors) {
        if (next >= 0 && !visited.has(next) && grid[next] === color) {
          visited.add(next)
          pending.push(next)
        }
      }
    }
  }
  return regions
}

describe('generation modes', () => {
  it('keeps legacy settings on the same Balanced path as an explicit mode', () => {
    const { mode: _mode, ...legacySettings } = DEFAULT_SETTINGS
    const implicit = generateDesign(legacySettings)
    const explicit = generateDesign({ ...legacySettings, mode: 'balanced' })

    expect(implicit.error).toBeUndefined()
    expect(implicit).toEqual(explicit)
    expect(implicit.design?.mode).toBe('balanced')
    expect(DEFAULT_SETTINGS.mode).toBe('balanced')
  })

  it('makes Mondrian reproducible while producing a different arrangement from Balanced', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'mondrian',
      seed: 'mode-comparison',
    }
    const mondrian = generateDesign(settings)
    const balanced = generateDesign({ ...settings, mode: 'balanced' })

    expect(mondrian.error).toBeUndefined()
    expect(mondrian).toEqual(generateDesign(settings))
    expect(mondrian.design?.mode).toBe('mondrian')
    expect(mondrian.design?.components).not.toEqual(balanced.design?.components)
    expect(getColorAreas(mondrian.design!)).toEqual(
      getColorAreas(balanced.design!),
    )
    assertPrintableCover(mondrian.design!, settings)
  })

  it('uses the same preallocated color budgets across modes when ranges are flexible', () => {
    const settings: GeneratorSettings = {
      ...DEFAULT_SETTINGS,
      width: 16,
      height: 16,
      seed: 'flexible-mode-budgets',
      colorRules: {
        white: { min: 20, max: 70 },
        black: { min: 10, max: 30 },
        red: { min: 5, max: 30 },
        blue: { min: 5, max: 30 },
        yellow: { min: 5, max: 30 },
      },
    }
    const balanced = generateDesign({ ...settings, mode: 'balanced' })
    const mondrian = generateDesign({ ...settings, mode: 'mondrian' })

    expect(balanced.error).toBeUndefined()
    expect(mondrian.error).toBeUndefined()
    expect(getColorAreas(mondrian.design!)).toEqual(
      getColorAreas(balanced.design!),
    )
    assertPrintableCover(mondrian.design!, settings)
  })

  it('creates longer black lines and more consolidated primary fields across a seed catalog', () => {
    let balancedRuns = 0
    let mondrianRuns = 0
    let balancedPrimaryRegions = 0
    let mondrianPrimaryRegions = 0
    for (let index = 0; index < 6; index++) {
      const settings = {
        ...DEFAULT_SETTINGS,
        width: 16,
        height: 16,
        seed: `mode-style-${index}`,
      }
      const balanced = generateDesign({ ...settings, mode: 'balanced' }).design!
      const mondrian = generateDesign({ ...settings, mode: 'mondrian' }).design!
      expect(getColorAreas(mondrian)).toEqual(getColorAreas(balanced))
      balancedRuns += longestBlackRun(balanced)
      mondrianRuns += longestBlackRun(mondrian)
      balancedPrimaryRegions += primaryRegionCount(balanced)
      mondrianPrimaryRegions += primaryRegionCount(mondrian)
    }

    expect(mondrianRuns).toBeGreaterThan(balancedRuns)
    expect(mondrianPrimaryRegions).toBeLessThan(balancedPrimaryRegions)
  })

  it('rejects unknown modes instead of silently choosing a different generator', () => {
    const result = generateDesign({
      ...DEFAULT_SETTINGS,
      mode: 'unknown',
    } as unknown as GeneratorSettings)

    expect(result.design).toBeUndefined()
    expect(result.error).toBeTruthy()
  })

  it('fills thin and one-cell Mondrian walls without requiring black separators', () => {
    for (const [width, height] of [
      [1, 20],
      [20, 1],
      [1, 1],
    ]) {
      const settings: GeneratorSettings = {
        ...DEFAULT_SETTINGS,
        mode: 'mondrian',
        width,
        height,
        colorRules: fixedPalette(
          width * height === 1 ? [100, 0, 0, 0, 0] : [70, 0, 10, 10, 10],
        ),
      }
      const result = generateDesign(settings)

      expect(result.error).toBeUndefined()
      assertPrintableCover(result.design!, settings)
      expect(getColorAreas(result.design!).black).toBe(0)
    }
  })

  it('honors extreme palettes even when broad white fields or black bands are impossible', () => {
    for (const values of [
      [100, 0, 0, 0, 0],
      [0, 100, 0, 0, 0],
      [0, 20, 30, 30, 20],
      [99.75, 0.25, 0, 0, 0],
    ]) {
      const settings: GeneratorSettings = {
        ...DEFAULT_SETTINGS,
        mode: 'mondrian',
        width: 20,
        height: 20,
        seed: 'extreme-mode-palette',
        colorRules: fixedPalette(values),
      }
      const result = generateDesign(settings)

      expect(result.error).toBeUndefined()
      assertPrintableCover(result.design!, settings)
      for (const { id } of COLORS) {
        expect(getColorAreas(result.design!)[id]).toBe(
          (settings.colorRules[id].min * 400) / 100,
        )
      }
    }
  })
})

describe.each(['balanced', 'mondrian'] as const)(
  '%s component size limits',
  (mode) => {
    it('covers the maximum canvas at the smallest, asymmetric, and largest limits', () => {
      for (const [maxComponentWidth, maxComponentHeight] of [
        [1, 1],
        [2, 5],
        [5, 5],
      ]) {
        const settings: GeneratorSettings = {
          ...DEFAULT_SETTINGS,
          mode,
          width: 20,
          height: 20,
          maxComponentWidth,
          maxComponentHeight,
          seed: 'maximum-wall-component-limits',
        }
        const result = generateDesign(settings)
        expect(result.error).toBeUndefined()
        assertPrintableCover(result.design!, settings)
      }
    })

    it.each([
      [1, 1],
      [1, 5],
      [5, 1],
      [2, 5],
      [5, 2],
      [5, 5],
    ])(
      'fills the wall within independent %i×%i limits',
      (maxWidth, maxHeight) => {
        for (const seed of ['component-limits-a', 'component-limits-b']) {
          const settings: GeneratorSettings = {
            ...DEFAULT_SETTINGS,
            mode,
            maxComponentWidth: maxWidth,
            maxComponentHeight: maxHeight,
            seed,
          }
          const result = generateDesign(settings)
          expect(result.error).toBeUndefined()
          assertPrintableCover(result.design!, settings)
          expect(result.design!.maxComponentWidth).toBe(maxWidth)
          expect(result.design!.maxComponentHeight).toBe(maxHeight)
          expect(getColorAreas(result.design!)).toEqual({
            white: 48,
            black: 36,
            red: 12,
            blue: 12,
            yellow: 12,
          })
          if (maxWidth === 1 && maxHeight === 1) {
            expect(result.design!.components).toHaveLength(120)
          }
        }
      },
    )

    it('makes enlarged component limits useful without changing color budgets', () => {
      const settings: GeneratorSettings = {
        ...DEFAULT_SETTINGS,
        mode,
        maxComponentWidth: 5,
        maxComponentHeight: 5,
        colorRules: fixedPalette([100, 0, 0, 0, 0]),
        seed: 'large-components',
      }
      const enlarged = generateDesign(settings)
      const original = generateDesign({
        ...settings,
        maxComponentWidth: 4,
        maxComponentHeight: 4,
      })
      expect(enlarged.error).toBeUndefined()
      assertPrintableCover(enlarged.design!, settings)
      expect(
        enlarged.design!.components.some(
          ({ width, height }) => width > 4 || height > 4,
        ),
      ).toBe(true)
      expect(enlarged.design!.components.length).toBeLessThan(
        original.design!.components.length,
      )
      expect(getColorAreas(enlarged.design!)).toEqual(
        getColorAreas(original.design!),
      )
    })

    it('preserves repeatability and the legacy 4×4 default', () => {
      const settings = {
        ...DEFAULT_SETTINGS,
        mode,
        seed: 'component-limit-compatibility',
      }
      const legacy = { ...settings }
      delete legacy.maxComponentWidth
      delete legacy.maxComponentHeight
      expect(generateDesign(legacy)).toEqual(generateDesign(settings))

      const asymmetric = {
        ...settings,
        maxComponentWidth: 2,
        maxComponentHeight: 5,
      }
      expect(generateDesign(asymmetric)).toEqual(generateDesign(asymmetric))
      expect(generateDesign(asymmetric).design!.components).not.toEqual(
        generateDesign(settings).design!.components,
      )
    })

    it('accepts limits larger than a small canvas without losing coverage', () => {
      const settings: GeneratorSettings = {
        ...DEFAULT_SETTINGS,
        mode,
        width: 3,
        height: 5,
        maxComponentWidth: 5,
        maxComponentHeight: 5,
      }
      const result = generateDesign(settings)
      expect(result.error).toBeUndefined()
      assertPrintableCover(result.design!, settings)
    })

    it.each([
      0,
      -1,
      6,
      20,
      21,
      2.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '4',
      null,
    ])('rejects invalid component limit %s on either axis', (invalid) => {
      for (const field of [
        'maxComponentWidth',
        'maxComponentHeight',
      ] as const) {
        const settings = {
          ...DEFAULT_SETTINGS,
          mode,
          [field]: invalid,
        } as unknown as GeneratorSettings
        const result = generateDesign(settings)
        expect(result.design).toBeUndefined()
        expect(result.error).toContain('Maximum component width and height')
      }
    })
  },
)
