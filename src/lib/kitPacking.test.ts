import { describe, expect, it } from 'vitest'
import { EMPTY_KIT, type KitCounts, type KitSizeId } from './kit'
import { packKit } from './kitPacking'

function seeded(state: number) {
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function expectCover(
  width: number,
  height: number,
  counts: Partial<KitCounts>,
  random = seeded(1),
) {
  const kit = Object.freeze({ ...EMPTY_KIT, ...counts })
  const result = packKit(width, height, kit, random)
  if (typeof result === 'string') throw new Error(result)
  const used = { ...EMPTY_KIT }
  const cells = new Uint8Array(width * height)
  for (const { x, y, width: w, height: h } of result) {
    expect(x >= 0 && x + w <= width && y >= 0 && y + h <= height).toBe(true)
    const id = `${Math.max(w, h)}x${Math.min(w, h)}` as KitSizeId
    used[id]++
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) cells[(y + dy) * width + x + dx]++
  }
  expect(cells.every((visits) => visits === 1)).toBe(true)
  expect(used).toEqual(kit)
  return result
}

describe('exact kit packing', () => {
  it('turns rectangular pieces as needed on either axis', () => {
    expectCover(1, 20, { '4x1': 5 })
    expectCover(20, 1, { '4x1': 5 })
    expectCover(5, 6, { '3x2': 5 })
    expectCover(6, 5, { '3x2': 5 })
  })

  it('recovers when an earlier placement blocks the remaining pieces', () => {
    expectCover(
      5,
      7,
      { '4x3': 1, '3x2': 2, '4x1': 2, '2x1': 1, '1x1': 1 },
      () => 0.5,
    )
  })

  it('covers the largest canvas with up to 400 individual pieces', () => {
    expectCover(20, 20, { '1x1': 400 })
    expectCover(20, 20, { '4x4': 25 })
  })

  it('replays the seed and varies a full-size kit with all ten shapes', () => {
    const kit = {
      '4x4': 7,
      '4x3': 7,
      '3x3': 7,
      '4x2': 3,
      '3x2': 8,
      '4x1': 3,
      '2x2': 8,
      '3x1': 3,
      '2x1': 4,
      '1x1': 8,
    }
    const first = expectCover(20, 20, kit, seeded(30))
    expect(expectCover(20, 20, kit, seeded(30))).toEqual(first)
    expect(expectCover(20, 20, kit, seeded(31))).not.toEqual(first)
  })

  it('detects impossible geometries with the right area', () => {
    for (const [size, counts] of [
      [5, { '4x3': 2, '1x1': 1 }],
      [18, { '4x1': 81 }],
      [20, { '3x3': 39, '1x1': 49 }],
    ] as const)
      expect(packKit(size, size, { ...EMPTY_KIT, ...counts }, seeded(1))).toBe(
        'impossible',
      )
  })

  it('finds layouts for tightly packed inventories across seeds', () => {
    const kit = {
      ...EMPTY_KIT,
      '4x4': 12,
      '4x3': 10,
      '2x1': 11,
      '1x1': 6,
    }
    expectCover(17, 20, kit, seeded(11))
    expectCover(17, 20, kit, seeded(1))
    expectCover(20, 19, { '4x4': 13, '3x3': 17, '1x1': 19 })
  })

  it('reports an inconclusive search separately from impossible layouts', () => {
    const kit = { ...EMPTY_KIT, '4x4': 11, '4x3': 12, '1x1': 4 }
    expect(packKit(18, 18, kit, seeded(1))).toBe('limit')
  })
})
