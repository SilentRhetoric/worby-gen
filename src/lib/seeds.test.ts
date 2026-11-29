import { afterEach, describe, expect, it, vi } from 'vitest'
import { newSeed } from './seeds'

afterEach(() => vi.unstubAllGlobals())

function useRandomValues(draws: number[][]) {
  const getRandomValues = vi.fn((values: Uint32Array) => {
    const draw = draws.shift()
    if (!draw) throw new Error('Unexpected extra random draw')
    values.set(draw)
    return values
  })
  vi.stubGlobal('crypto', { getRandomValues })
  return getRandomValues
}

describe('readable random design seeds', () => {
  it('creates filename-safe names with three readable words and a compact nonce', () => {
    useRandomValues([
      [0, 0, 0],
      [0xffff_ffff, 0xffff_ffff, 0xffff_ffff],
      [0x1357_9bdf, 0x2468_ace0, 0xabcd_1234],
    ])
    for (let index = 0; index < 3; index++) {
      const seed = newSeed()
      expect(seed).toMatch(/^[a-z]{3,7}-[a-z]{3,6}-[a-z]{3,6}-[a-z0-9]{13}$/)
      expect(seed.length).toBeLessThanOrEqual(40)
      expect(seed.length).toBeLessThanOrEqual(80)
    }
  })

  it('gives designs different identifiers even when their readable words coincide', () => {
    const getRandomValues = useRandomValues([
      [123, 0, 1],
      [123, 0, 2],
      [123, 1, 1],
    ])
    const seeds = [newSeed(), newSeed(), newSeed()]
    expect(new Set(seeds).size).toBe(3)
    expect(
      new Set(seeds.map((seed) => seed.split('-').slice(0, 3).join('-'))).size,
    ).toBe(1)
    expect(getRandomValues).toHaveBeenCalledTimes(3)
  })

  it('uses the word choices as well as the nonce to distinguish designs', () => {
    useRandomValues([
      [0, 7, 9],
      [1, 7, 9],
      [32, 7, 9],
      [1024, 7, 9],
    ])
    const seeds = [newSeed(), newSeed(), newSeed(), newSeed()]
    expect(new Set(seeds).size).toBe(4)
    expect(new Set(seeds.map((seed) => seed.split('-').at(-1))).size).toBe(1)
  })
})
