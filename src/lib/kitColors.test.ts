import { describe, expect, it } from 'vitest'
import { EMPTY_COLOR_KIT, EMPTY_KIT } from './kit'
import { assignKitColors } from './kitColors'

const row = Array.from({ length: 4 }, (_, x) => ({
  x,
  y: 0,
  width: 1,
  height: 1,
}))

describe('kit colors', () => {
  it.each([false, true])(
    'keeps equal-area shapes distinct with avoidance %s',
    (avoid) => {
      const tiles = [
        { x: 0, y: 0, width: 1, height: 4 },
        { x: 1, y: 0, width: 2, height: 2 },
        { x: 1, y: 2, width: 2, height: 2 },
        { x: 0, y: 4, width: 4, height: 1 },
        { x: 3, y: 0, width: 1, height: 4 },
      ]
      const kit = {
        ...EMPTY_COLOR_KIT,
        red: { ...EMPTY_KIT, '4x1': 2 },
        blue: { ...EMPTY_KIT, '4x1': 1 },
        yellow: { ...EMPTY_KIT, '2x2': 2 },
      }
      const colors = assignKitColors(tiles, kit, () => 0.7, avoid)
      expect(colors.slice(1, 3)).toEqual(['yellow', 'yellow'])
      expect([colors[0], colors[3], colors[4]].sort()).toEqual([
        'blue',
        'red',
        'red',
      ])
      expect(assignKitColors(tiles, kit, () => 0.7, avoid)).toEqual(colors)
    },
  )

  it('draws from remaining pieces proportionally without avoidance', () => {
    const kit = {
      ...EMPTY_COLOR_KIT,
      white: { ...EMPTY_KIT, '1x1': 3 },
      blue: { ...EMPTY_KIT, '1x1': 1 },
    }
    expect(assignKitColors(row, kit, () => 0.7, false)[0]).toBe('white')
    expect(assignKitColors(row, kit, () => 0.8, false)[0]).toBe('blue')
  })

  it('avoids matching a fixed neighbor even when it appears last', () => {
    const tiles = [...row.slice(2), { x: 0, y: 0, width: 2, height: 1 }]
    const kit = {
      ...EMPTY_COLOR_KIT,
      white: { ...EMPTY_KIT, '1x1': 1, '2x1': 1 },
      black: { ...EMPTY_KIT, '1x1': 1 },
    }
    expect(assignKitColors(tiles, kit, () => 0, false)).toEqual([
      'white',
      'black',
      'white',
    ])
    expect(assignKitColors(tiles, kit, () => 0, true)).toEqual([
      'black',
      'white',
      'white',
    ])
  })
})
