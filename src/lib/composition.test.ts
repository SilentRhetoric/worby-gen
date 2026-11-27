import { describe, expect, it } from 'vitest'
import { compositionScore, improveComposition } from './composition'
import { type ColorId, type WallComponent } from './types'

function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function unitsByColor(components: WallComponent[]) {
  const units: Record<ColorId, number> = {
    white: 0,
    black: 0,
    red: 0,
    blue: 0,
    yellow: 0,
  }
  for (const component of components) {
    units[component.color] += component.width * component.height
  }
  return units
}

function geometry(components: WallComponent[]) {
  return components.map(({ id, x, y, width, height }) => ({
    id,
    x,
    y,
    width,
    height,
  }))
}

/** Compare rectangle pairs directly, independently of the scoring cell grid. */
function repeatedEdgeLength(components: WallComponent[]) {
  let repeated = 0
  for (let first = 0; first < components.length; first++) {
    const a = components[first]
    for (let second = first + 1; second < components.length; second++) {
      const b = components[second]
      if (a.color !== b.color) continue
      if (a.x + a.width === b.x || b.x + b.width === a.x) {
        repeated += Math.max(
          0,
          Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
        )
      }
      if (a.y + a.height === b.y || b.y + b.height === a.y) {
        repeated += Math.max(
          0,
          Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
        )
      }
    }
  }
  return repeated
}

function fourPanels(colors: ColorId[]): WallComponent[] {
  return colors.map((color, index) => ({
    id: `panel-${index}`,
    x: (index % 2) * 4,
    y: Math.floor(index / 2) * 4,
    width: 4,
    height: 4,
    color,
  }))
}

describe('composition improvement', () => {
  it('separates clustered large panels without changing their geometry or color quotas', () => {
    const components = fourPanels(['black', 'black', 'white', 'white'])
    const originalGeometry = geometry(components)
    const originalUnits = unitsByColor(components)
    const originalContact = repeatedEdgeLength(components)
    expect(originalContact).toBe(8)

    improveComposition(8, 8, components, seededRandom(42))

    expect(repeatedEdgeLength(components)).toBeLessThan(originalContact)
    expect(geometry(components)).toEqual(originalGeometry)
    expect(unitsByColor(components)).toEqual(originalUnits)
    expect(components).toHaveLength(4)
  })

  it('restores both colors when a proposed swap would worsen a separated arrangement', () => {
    const components = fourPanels(['black', 'white', 'white', 'black'])
    const original = structuredClone(components)
    let call = 0
    // Repeatedly propose swapping the neighboring top-left/top-right panels.
    const neighboringPair = () => (call++ % 2 === 0 ? 0 : 0.3)

    improveComposition(8, 8, components, neighboringPair)

    expect(components).toEqual(original)
    expect(repeatedEdgeLength(components)).toBe(0)
  })

  it('preserves exact budgets when equal-area panels have different orientations and sizes', () => {
    const components: WallComponent[] = [
      { id: 'a', x: 0, y: 0, width: 4, height: 2, color: 'black' },
      { id: 'b', x: 4, y: 0, width: 2, height: 4, color: 'white' },
      { id: 'c', x: 0, y: 2, width: 4, height: 2, color: 'white' },
      { id: 'd', x: 0, y: 4, width: 2, height: 2, color: 'black' },
      { id: 'e', x: 2, y: 4, width: 4, height: 2, color: 'red' },
    ]
    const originalGeometry = geometry(components)
    const originalUnits = unitsByColor(components)

    const score = improveComposition(6, 6, components, seededRandom(18))

    expect(Number.isFinite(score)).toBe(true)
    expect(geometry(components)).toEqual(originalGeometry)
    expect(unitsByColor(components)).toEqual(originalUnits)
    expect(originalUnits).toEqual({
      white: 16,
      black: 12,
      red: 8,
      blue: 0,
      yellow: 0,
    })
  })

  it('handles single-color strips and a one-cell wall without invalid scores or edits', () => {
    for (const [width, height] of [
      [1, 20],
      [20, 1],
      [1, 1],
    ]) {
      const components: WallComponent[] = []
      for (let y = 0; y < height; y += 4) {
        for (let x = 0; x < width; x += 4) {
          components.push({
            id: `panel-${components.length}`,
            x,
            y,
            width: Math.min(4, width - x),
            height: Math.min(4, height - y),
            color: 'black',
          })
        }
      }
      const original = structuredClone(components)

      expect(Number.isFinite(compositionScore(width, height, components))).toBe(
        true,
      )
      const score = improveComposition(
        width,
        height,
        components,
        seededRandom(3),
      )

      expect(Number.isFinite(score)).toBe(true)
      expect(components).toEqual(original)
    }
  })
})
