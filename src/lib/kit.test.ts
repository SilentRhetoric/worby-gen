import { describe, expect, it } from 'vitest'
import { renderDesignSvg } from './export'
import {
  generateDesign,
  getColorAreas,
  getColorUnitBounds,
  validateSettings,
} from './generator'
import {
  EMPTY_COLOR_KIT,
  EMPTY_KIT,
  KIT_SIZES,
  kitArea,
  kitMatches,
  kitTotals,
  type ColorKit,
} from './kit'
import { COLORS, DEFAULT_SETTINGS, type GeneratorSettings } from './types'

const totals = {
  '4x4': 2,
  '4x3': 2,
  '3x3': 2,
  '4x2': 1,
  '3x2': 2,
  '4x1': 2,
  '2x2': 2,
  '3x1': 2,
  '2x1': 1,
  '1x1': 2,
}
const kit: ColorKit = {
  white: { ...EMPTY_KIT, '4x4': 1, '4x3': 2, '4x1': 2 },
  black: { ...EMPTY_KIT, '4x4': 1, '3x3': 2, '1x1': 1 },
  red: { ...EMPTY_KIT, '4x2': 1, '1x1': 1 },
  blue: { ...EMPTY_KIT, '2x2': 2, '2x1': 1, '3x2': 1 },
  yellow: { ...EMPTY_KIT, '3x1': 2, '3x2': 1 },
}
const settings: GeneratorSettings = {
  ...DEFAULT_SETTINGS,
  mode: 'kit',
  maxComponentWidth: 1,
  maxComponentHeight: 1,
  kit,
}

describe('Kit rules', () => {
  it('counts grid area and identifies a shortfall or surplus before packing', () => {
    expect(KIT_SIZES.map(({ id }) => id)).toEqual(Object.keys(totals))
    expect(kitTotals(kit)).toEqual(totals)
    expect(kitArea(kitTotals(kit))).toBe(120)
    expect(validateSettings(settings)).toEqual([])
    expect(
      validateSettings({ ...settings, kit: EMPTY_COLOR_KIT })[0],
    ).toContain('120 more grid units')
    expect(
      generateDesign({
        ...settings,
        kit: { ...kit, red: { ...kit.red, '1x1': 0 } },
      }).error,
    ).toContain('1 more grid unit')
    expect(generateDesign({ ...settings, width: 10 }).error).toContain(
      'exceeds the canvas by 20 grid units',
    )
  })

  it('rejects malformed, missing, inherited and unexpected counts', () => {
    for (const invalid of [
      undefined,
      null,
      [],
      {},
      EMPTY_KIT,
      Object.create(kit),
      { ...kit, purple: EMPTY_KIT },
      { ...kit, red: undefined },
      { ...kit, yellow: Object.create(kit.yellow) },
      { ...kit, white: { ...kit.white, '1x2': 0 } },
      ...[-1, 401, 0.5, NaN, Infinity, '2', null].map((value) => ({
        ...kit,
        black: { ...kit.black, '4x4': value },
      })),
    ]) {
      const result = generateDesign({ ...settings, kit: invalid as ColorKit })
      expect(result.design).toBeUndefined()
      expect(result.error).toContain('whole number')
    }
  })

  it('distinguishes oversized tiles from impossible combinations of valid sizes', () => {
    expect(
      generateDesign({
        ...settings,
        width: 2,
        height: 6,
        kit: { ...EMPTY_COLOR_KIT, red: { ...EMPTY_KIT, '4x3': 1 } },
      }).error,
    ).toContain('either orientation')
    const impossible = generateDesign({
      ...settings,
      width: 3,
      height: 3,
      kit: {
        ...EMPTY_COLOR_KIT,
        white: { ...EMPTY_KIT, '2x2': 1 },
        black: { ...EMPTY_KIT, '2x2': 1, '1x1': 1 },
      },
    })
    expect(impossible.error).toContain('cannot fit together')
    expect(impossible.design).toBeUndefined()
  })

  it('leaves Balanced and Mondrian unchanged with an inactive kit', () => {
    for (const mode of ['balanced', 'mondrian'] as const) {
      const base = { ...DEFAULT_SETTINGS, mode }
      expect(generateDesign({ ...base, kit })).toEqual(generateDesign(base))
    }
  })
})

describe('Kit designs', () => {
  it('uses the exact quantities by size and color, and exports every piece', async () => {
    const result = generateDesign(settings)
    expect(result.error).toBeUndefined()
    expect(result.warnings).toEqual([])
    const design = result.design!
    expect(design.mode).toBe('kit')
    expect(design.maxComponentWidth).toBe(4)
    expect(design.maxComponentHeight).toBe(4)
    expect(design.components).toHaveLength(18)
    expect(new Set(design.components.map(({ id }) => id)).size).toBe(18)
    for (const { id, width, height } of KIT_SIZES) {
      const matches = design.components.filter(
        (tile) =>
          Math.max(tile.width, tile.height) === width &&
          Math.min(tile.width, tile.height) === height,
      )
      for (const { id: color } of COLORS) {
        expect(matches.filter((tile) => tile.color === color)).toHaveLength(
          kit[color][id],
        )
      }
    }
    expect(getColorAreas(design)).toEqual({
      white: 48,
      black: 35,
      red: 9,
      blue: 16,
      yellow: 12,
    })
    expect(generateDesign(settings)).toEqual(result)
    expect(
      generateDesign({ ...settings, seed: 'other' }).design?.components,
    ).not.toEqual(design.components)
    const svg = await renderDesignSvg(design, false)
    expect(svg.match(/<title>Component /g)).toHaveLength(18)
    expect(svg.match(/: blue, Smooth texture, 2 by 2 units/g)).toHaveLength(2)
  })

  it('uses the kit for all color bounds and ignores inactive color limits', () => {
    expect(getColorUnitBounds(settings)).toEqual({
      white: [48, 48],
      black: [35, 35],
      red: [9, 9],
      blue: [16, 16],
      yellow: [12, 12],
    })
    const result = generateDesign({
      ...settings,
      colorRules: {
        ...settings.colorRules,
        white: { min: 40, max: 10 },
        blue: { min: 0, max: 0 },
      },
    })
    expect(result).toEqual(generateDesign(settings))
  })

  it('detects a color swap between different shapes even if every color area stays the same', () => {
    const design = generateDesign(settings).design!
    expect(kitMatches(kit, design.components)).toBe(true)
    const square = design.components.find(
      ({ width, height }) => width === 2 && height === 2,
    )!
    const strip = design.components.find(
      ({ width, height }) => width * height === 4 && width !== height,
    )!
    const before = getColorAreas(design)
    square.color = 'white'
    strip.color = 'blue'
    expect(getColorAreas(design)).toEqual(before)
    expect(kitMatches(kit, design.components)).toBe(false)
  })

  it('fills the largest grid with all five colors of one size with either neighbor setting', () => {
    const singles = structuredClone(EMPTY_COLOR_KIT)
    for (const { id } of COLORS) singles[id]['1x1'] = 80
    for (const avoidAdjacentColors of [true, false]) {
      const result = generateDesign({
        ...settings,
        width: 20,
        height: 20,
        kit: singles,
        avoidAdjacentColors,
      })
      expect(result.warnings).toEqual([])
      expect(kitMatches(singles, result.design!.components)).toBe(true)
    }
  })

  it('meets feasible texture limits without changing the layout or colors', () => {
    const smooth = generateDesign(settings).design!
    const result = generateDesign({
      ...settings,
      texturesEnabled: true,
      avoidAdjacentTextures: true,
      textureRules: {
        ...settings.textureRules!,
        dots: { min: 50, max: 50 },
        brick: { min: 50, max: 50 },
      },
    })
    expect(result.warnings).toEqual([])
    const tiles = result.design!.components
    expect(tiles.map((tile) => ({ ...tile, texture: 'smooth' }))).toEqual(
      smooth.components,
    )
    for (const finish of ['dots', 'brick']) {
      const area = tiles.reduce(
        (sum, tile) =>
          sum + (tile.texture === finish ? tile.width * tile.height : 0),
        0,
      )
      expect(area).toBe(60)
    }
  })

  it('keeps a single tile intact and reports conflicting area targets', () => {
    const result = generateDesign({
      ...settings,
      width: 1,
      height: 4,
      kit: { ...EMPTY_COLOR_KIT, yellow: { ...EMPTY_KIT, '4x1': 1 } },
      texturesEnabled: true,
      textureRules: {
        ...settings.textureRules!,
        dots: { min: 50, max: 50 },
        brick: { min: 50, max: 50 },
      },
    })
    expect(result.warnings[0]).toContain('texture')
    expect(result.warnings[0]).not.toContain('color')
    expect(result.design?.components).toMatchObject([
      { width: 1, height: 4, x: 0, y: 0, color: 'yellow' },
    ])
  })
})
