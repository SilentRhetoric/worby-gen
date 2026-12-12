import { describe, expect, it } from 'vitest'
import { assignKitAreas } from './kitAllocation'

function row(widths: number[]) {
  let x = 0
  return widths.map((width) => {
    const tile = { x, y: 0, width, height: 1 }
    x += width
    return tile
  })
}

describe('whole-tile area allocation', () => {
  it('backtracks when competing colors need the same singles, preserving input order', () => {
    const tiles = row([3, 1, 4, 3, 1])
    const result = assignKitAreas(
      tiles,
      ['white', 'red', 'blue'],
      { white: [1, 1], red: [6, 6], blue: [5, 5] },
      () => 0,
      false,
    )
    expect(result).toEqual({
      values: ['red', 'white', 'blue', 'red', 'blue'],
      met: true,
    })
    expect(tiles).toEqual(row([3, 1, 4, 3, 1]))
  })

  it('uses attainable totals inside flexible ranges and excludes zero maxima', () => {
    const result = assignKitAreas(
      row([3, 3, 3]),
      ['smooth', 'hexagons', 'dots'],
      { smooth: [0, 0], hexagons: [2, 5], dots: [4, 7] },
      () => 0.5,
      true,
    )
    expect(result.met).toBe(true)
    expect(result.values.toSorted()).toEqual(['dots', 'dots', 'hexagons'])
  })

  it('favors the closest share when a single piece cannot meet the budgets', () => {
    const result = assignKitAreas(
      [{ x: 0, y: 0, width: 4, height: 4 }],
      ['red', 'black', 'white'],
      { red: [0, 0], black: [4, 4], white: [12, 12] },
      () => 0,
      false,
    )
    expect(result).toEqual({ values: ['white'], met: false })
  })

  it('keeps exclusions even when positive minimums outnumber the available cells', () => {
    const result = assignKitAreas(
      row([1]),
      ['smooth', 'dots', 'brick'],
      { smooth: [0, 0], dots: [1, 1], brick: [1, 1] },
      () => 0,
      true,
    )
    expect(result).toEqual({ values: ['dots'], met: false })
  })

  it('prefers different neighbors when enabled and uses the random stream otherwise', () => {
    const assign = (avoid: boolean, random: () => number) =>
      assignKitAreas(
        row([1, 1, 1, 1]),
        ['black', 'white'],
        { black: [0, 4], white: [0, 4] },
        random,
        avoid,
      ).values
    expect(assign(true, () => 0)).toEqual(['black', 'white', 'black', 'white'])
    expect(assign(false, () => 0)).toEqual(Array(4).fill('black'))
    let call = 0
    expect(assign(false, () => ++call % 2)).toEqual(Array(4).fill('white'))
  })

  it('handles a full 20 × 20 canvas with exact quotas', () => {
    const tiles = Array.from({ length: 400 }, (_, index) => ({
      x: index % 20,
      y: Math.floor(index / 20),
      width: 1,
      height: 1,
    }))
    const result = assignKitAreas(
      tiles,
      ['black', 'white'],
      { black: [183, 183], white: [217, 217] },
      () => 0.5,
      true,
    )
    expect(result.met).toBe(true)
    expect(result.values.filter((value) => value === 'white')).toHaveLength(217)
  })
})
