import { describe, expect, it } from 'vitest'
import { generateMondrianComponents } from './mondrian'
import {
  getComponentLimits,
  type ComponentSizeSettings,
} from './componentLimits'
import { COLORS, type ColorId, type WallComponent } from './types'

function randomFromSeed(seed: number) {
  let value = seed >>> 0
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return value / 4294967296
  }
}

function assertValid(
  width: number,
  height: number,
  targets: Record<ColorId, number>,
  components: WallComponent[],
  sizeSettings: ComponentSizeSettings = {},
) {
  const { maxWidth, maxHeight } = getComponentLimits(sizeSettings)
  const cells: Array<ColorId | undefined> = Array(width * height)
  const counts = { white: 0, black: 0, red: 0, blue: 0, yellow: 0 }
  expect(new Set(components.map((component) => component.id)).size).toBe(
    components.length,
  )
  for (const component of components) {
    expect(
      [component.x, component.y, component.width, component.height].every(
        Number.isInteger,
      ),
    ).toBe(true)
    expect(component.x).toBeGreaterThanOrEqual(0)
    expect(component.y).toBeGreaterThanOrEqual(0)
    expect(component.width).toBeGreaterThanOrEqual(1)
    expect(component.height).toBeGreaterThanOrEqual(1)
    expect(component.width).toBeLessThanOrEqual(maxWidth)
    expect(component.height).toBeLessThanOrEqual(maxHeight)
    expect(component.x + component.width).toBeLessThanOrEqual(width)
    expect(component.y + component.height).toBeLessThanOrEqual(height)
    for (let y = component.y; y < component.y + component.height; y++)
      for (let x = component.x; x < component.x + component.width; x++) {
        const index = y * width + x
        expect(cells[index]).toBeUndefined()
        cells[index] = component.color
        counts[component.color]++
      }
  }
  expect(cells.every((color) => color !== undefined)).toBe(true)
  expect(counts).toEqual(targets)
  return cells as ColorId[]
}

function largestColorRegion(
  width: number,
  height: number,
  cells: ColorId[],
  color: ColorId,
) {
  const visited = new Set<number>()
  let largest = 0
  for (let index = 0; index < cells.length; index++) {
    if (cells[index] !== color || visited.has(index)) continue
    const queue = [index]
    visited.add(index)
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const cell = queue[cursor]
      const x = cell % width
      const y = Math.floor(cell / width)
      for (const next of [
        x > 0 ? cell - 1 : -1,
        x + 1 < width ? cell + 1 : -1,
        y > 0 ? cell - width : -1,
        y + 1 < height ? cell + width : -1,
      ]) {
        if (next >= 0 && cells[next] === color && !visited.has(next)) {
          visited.add(next)
          queue.push(next)
        }
      }
    }
    largest = Math.max(largest, queue.length)
  }
  return largest
}

describe('Mondrian field composition', () => {
  const signature = { white: 48, black: 36, red: 12, blue: 12, yellow: 12 }

  it('changes module seams while retaining the same colored fields', () => {
    const original = generateMondrianComponents(
      12,
      10,
      signature,
      randomFromSeed(42),
    )
    const limits = { maxComponentWidth: 2, maxComponentHeight: 5 }
    const resized = generateMondrianComponents(
      12,
      10,
      signature,
      randomFromSeed(42),
      limits,
    )
    const originalCells = assertValid(12, 10, signature, original)
    const resizedCells = assertValid(12, 10, signature, resized, limits)
    expect(resizedCells).toEqual(originalCells)
    expect(resized).not.toEqual(original)
  })

  it('uses the requested limits on the single-color fast path', () => {
    const targets = { white: 120, black: 0, red: 0, blue: 0, yellow: 0 }
    const limits = { maxComponentWidth: 5, maxComponentHeight: 5 }
    const components = generateMondrianComponents(
      12,
      10,
      targets,
      randomFromSeed(1),
      limits,
    )
    assertValid(12, 10, targets, components, limits)
    expect(components).toHaveLength(6)
    expect(components.some(({ height }) => height === 5)).toBe(true)
  })

  it.each([0, 6, 20])(
    'rejects direct component limit %i on either axis',
    (invalid) => {
      for (const field of [
        'maxComponentWidth',
        'maxComponentHeight',
      ] as const) {
        expect(() =>
          generateMondrianComponents(12, 10, signature, randomFromSeed(1), {
            [field]: invalid,
          }),
        ).toThrow('Maximum component width and height')
      }
    },
  )

  it('covers the wall with printable components while preserving every color budget', () => {
    for (let seed = 1; seed <= 12; seed++)
      assertValid(
        12,
        10,
        signature,
        generateMondrianComponents(12, 10, signature, randomFromSeed(seed)),
      )
  })

  it('repeats with the same seeded randomness and varies with another seed', () => {
    const first = generateMondrianComponents(
      12,
      10,
      signature,
      randomFromSeed(42),
    )
    expect(
      generateMondrianComponents(12, 10, signature, randomFromSeed(42)),
    ).toEqual(first)
    expect(
      generateMondrianComponents(12, 10, signature, randomFromSeed(43)),
    ).not.toEqual(first)
  })

  it('uses actual black quota for spanning structural lines and decisive primary fields', () => {
    const components = generateMondrianComponents(
      12,
      10,
      signature,
      randomFromSeed(42),
    )
    const cells = assertValid(12, 10, signature, components)
    const fullColumn = Array.from({ length: 12 }, (_, x) =>
      Array.from({ length: 10 }, (_, y) => cells[y * 12 + x]).every(
        (color) => color === 'black',
      ),
    ).some(Boolean)
    const fullRow = Array.from({ length: 10 }, (_, y) =>
      cells.slice(y * 12, (y + 1) * 12).every((color) => color === 'black'),
    ).some(Boolean)
    expect(fullColumn || fullRow).toBe(true)
    for (const color of ['red', 'blue', 'yellow'] as const)
      expect(largestColorRegion(12, 10, cells, color)).toBeGreaterThanOrEqual(8)
    expect(largestColorRegion(12, 10, cells, 'white')).toBeGreaterThanOrEqual(
      16,
    )
  })

  it('handles thin, tiny, prime-area, sparse-black, and black-dominant walls', () => {
    const cases: Array<[number, number, Record<ColorId, number>]> = [
      [1, 1, { white: 0, black: 0, red: 0, blue: 1, yellow: 0 }],
      [1, 20, { white: 10, black: 4, red: 2, blue: 2, yellow: 2 }],
      [20, 1, { white: 10, black: 4, red: 2, blue: 2, yellow: 2 }],
      [2, 2, { white: 1, black: 1, red: 1, blue: 0, yellow: 1 }],
      [7, 9, { white: 31, black: 7, red: 11, blue: 9, yellow: 5 }],
      [16, 16, { white: 141, black: 30, red: 28, blue: 28, yellow: 29 }],
      [20, 20, { white: 240, black: 40, red: 40, blue: 40, yellow: 40 }],
      [20, 20, { white: 397, black: 1, red: 1, blue: 1, yellow: 0 }],
      [20, 20, { white: 20, black: 350, red: 11, blue: 13, yellow: 6 }],
      [16, 16, { white: 180, black: 0, red: 31, blue: 29, yellow: 16 }],
    ]
    for (const [width, height, targets] of cases)
      for (let seed = 1; seed <= 4; seed++)
        assertValid(
          width,
          height,
          targets,
          generateMondrianComponents(
            width,
            height,
            targets,
            randomFromSeed(seed),
          ),
        )
  })

  it('fills a maximum-size wall in any single color', () => {
    for (const { id } of COLORS) {
      const targets = { white: 0, black: 0, red: 0, blue: 0, yellow: 0 }
      targets[id] = 400
      const components = generateMondrianComponents(
        20,
        20,
        targets,
        randomFromSeed(1),
      )
      assertValid(20, 20, targets, components)
      expect(components.every((component) => component.color === id)).toBe(true)
    }
  })

  it('rejects incomplete or invalid exact budgets instead of leaving gaps', () => {
    expect(() =>
      generateMondrianComponents(
        12,
        10,
        { ...signature, white: 47 },
        randomFromSeed(1),
      ),
    ).toThrow('exact whole-unit color budgets')
    expect(() =>
      generateMondrianComponents(0, 10, signature, randomFromSeed(1)),
    ).toThrow()
    expect(() =>
      generateMondrianComponents(
        12,
        10,
        { ...signature, red: -1, white: 61 },
        randomFromSeed(1),
      ),
    ).toThrow()
  })
})
