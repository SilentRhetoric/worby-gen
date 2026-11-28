import { afterEach, describe, expect, it, vi } from 'vitest'
import * as generator from './generator'
import { loadState, saveState, STORAGE_KEY, type SavedState } from './storage'
import { DEFAULT_SETTINGS } from './types'

function snapshot(): SavedState {
  return {
    settings: {
      width: 2,
      height: 1,
      maxComponentWidth: 4,
      maxComponentHeight: 4,
      mode: 'balanced',
      texturesEnabled: false,
      seed: 'saved-wall',
      colorRules: {
        white: { min: 50, max: 50 },
        black: { min: 50, max: 50 },
        red: { min: 0, max: 0 },
        blue: { min: 0, max: 0 },
        yellow: { min: 0, max: 0 },
      },
    },
    design: {
      width: 2,
      height: 1,
      maxComponentWidth: 4,
      maxComponentHeight: 4,
      mode: 'balanced',
      texturesEnabled: false,
      seed: 'saved-wall',
      components: [
        {
          id: 'component-1',
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          color: 'white',
          texture: 'smooth',
        },
        {
          id: 'component-2',
          x: 1,
          y: 0,
          width: 1,
          height: 1,
          color: 'black',
          texture: 'smooth',
        },
      ],
    },
    seedInput: '',
    showGrid: false,
    dirty: false,
    edited: false,
  }
}

function largePanelState(width: number, height: number): SavedState {
  const state = snapshot()
  state.settings = {
    ...state.settings,
    width,
    height,
    maxComponentWidth: width,
    maxComponentHeight: height,
  }
  for (const [color, rule] of Object.entries(state.settings.colorRules)) {
    rule.min = rule.max = color === 'white' ? 100 : 0
  }
  state.design = {
    ...state.design,
    width,
    height,
    maxComponentWidth: width,
    maxComponentHeight: height,
    components: [
      {
        id: 'component-1',
        x: 0,
        y: 0,
        width,
        height,
        color: 'white',
        texture: 'smooth',
      },
    ],
  }
  return state
}

function coloredCells(design: SavedState['design']): string[] {
  const cells = Array<string>(design.width * design.height)
  for (const panel of design.components) {
    for (let y = panel.y; y < panel.y + panel.height; y++) {
      for (let x = panel.x; x < panel.x + panel.width; x++) {
        cells[y * design.width + x] = panel.color
      }
    }
  }
  return cells
}

function read(value: unknown) {
  return loadState({ getItem: () => JSON.stringify(value) })
}

afterEach(() => vi.restoreAllMocks())

describe('saved compositions', () => {
  it('round-trips a composition without generating a fallback wall', () => {
    const state = snapshot()
    const setItem = vi.fn()
    saveState(state, { setItem })
    expect(setItem).toHaveBeenCalledOnce()
    const [key, record] = setItem.mock.calls[0]
    expect(key).toBe(STORAGE_KEY)
    const generate = vi.spyOn(generator, 'generateDesign')
    expect(loadState({ getItem: () => record })).toEqual(state)
    expect(generate).not.toHaveBeenCalled()
  })

  it('restores legacy compositions without a mode as Balanced', () => {
    const state = snapshot()
    delete state.settings.mode
    delete state.design.mode
    const restored = read(state)
    expect(restored.design.mode).toBe('balanced')
    expect(restored.settings.mode).toBe('balanced')
    expect(restored.dirty).toBe(false)
  })

  it('restores missing legacy component limits as four units on both axes', () => {
    const state = snapshot()
    delete state.settings.maxComponentWidth
    delete state.settings.maxComponentHeight
    delete state.design.maxComponentWidth
    delete state.design.maxComponentHeight
    const restored = read(state)
    expect(restored.settings.maxComponentWidth).toBe(4)
    expect(restored.settings.maxComponentHeight).toBe(4)
    expect(restored.design.maxComponentWidth).toBe(4)
    expect(restored.design.maxComponentHeight).toBe(4)
    expect(restored.design.components).toEqual(state.design.components)
    expect(restored.dirty).toBe(false)
  })

  it.each([
    [5, 2],
    [2, 5],
    [5, 5],
  ])(
    'round-trips components larger than four units with %i×%i applied limits',
    (width, height) => {
      const state = largePanelState(width, height)
      const setItem = vi.fn()
      saveState(state, { setItem })
      expect(setItem).toHaveBeenCalledOnce()
      expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
        state,
      )
    },
  )

  it.each([
    [7, 2],
    [2, 7],
    [7, 7],
    [20, 20],
  ])(
    'migrates former %i×%i limits without losing the design',
    (width, height) => {
      const state = largePanelState(width, height)
      state.seedInput = 'keep-this-seed'
      const restored = read(state)
      expect(restored.design.width).toBe(width)
      expect(restored.design.height).toBe(height)
      expect(restored.design.seed).toBe(state.design.seed)
      expect(restored.settings.seed).toBe(state.settings.seed)
      expect(restored.seedInput).toBe(state.seedInput)
      expect(restored.settings.colorRules).toEqual(state.settings.colorRules)
      expect(restored.settings.maxComponentWidth).toBe(Math.min(width, 5))
      expect(restored.settings.maxComponentHeight).toBe(Math.min(height, 5))
      expect(restored.design.maxComponentWidth).toBe(Math.min(width, 5))
      expect(restored.design.maxComponentHeight).toBe(Math.min(height, 5))
      expect(restored.dirty).toBe(false)
      expect(new Set(restored.design.components.map(({ id }) => id)).size).toBe(
        restored.design.components.length,
      )
      for (const component of restored.design.components) {
        expect(component.width).toBeLessThanOrEqual(5)
        expect(component.height).toBeLessThanOrEqual(5)
      }
      expect(coloredCells(restored.design)).toEqual(coloredCells(state.design))
      expect(read(state)).toEqual(restored)
      const setItem = vi.fn()
      saveState(restored, { setItem })
      expect(read(JSON.parse(setItem.mock.calls[0][1]))).toEqual(restored)
    },
  )

  it('preserves colored cells and unique IDs when legacy pieces are subdivided', () => {
    const state = largePanelState(7, 7)
    state.settings.width = state.design.width = 8
    state.settings.colorRules.white = { min: 87.5, max: 87.5 }
    state.settings.colorRules.black = { min: 12.5, max: 12.5 }
    state.design.components.push({
      id: 'component-2',
      x: 7,
      y: 0,
      width: 1,
      height: 7,
      color: 'black',
    })
    const restored = read(state)
    expect(restored.design.seed).toBe(state.design.seed)
    expect(coloredCells(restored.design)).toEqual(coloredCells(state.design))
    expect(restored.design.components).toHaveLength(6)
    expect(new Set(restored.design.components.map(({ id }) => id)).size).toBe(6)
    expect(
      restored.design.components.every(
        ({ width, height }) => width <= 5 && height <= 5,
      ),
    ).toBe(true)
  })

  it('validates former geometry before attempting to split it', () => {
    const state = largePanelState(7, 7)
    state.design.maxComponentWidth = 6
    expect(read(state).settings).toEqual(DEFAULT_SETTINGS)
  })

  it('caps former whole-unit settings while retaining invalid drafts for correction', () => {
    for (const limit of [6, 7, 20]) {
      const state = snapshot()
      state.settings.maxComponentWidth = limit
      state.settings.maxComponentHeight = limit
      const restored = read(state)
      expect(restored.settings.maxComponentWidth).toBe(5)
      expect(restored.settings.maxComponentHeight).toBe(5)
      expect(restored.design).toEqual(state.design)
      expect(restored.dirty).toBe(true)
    }
  })

  it('keeps the existing design when pending component limits are reduced', () => {
    const state = largePanelState(5, 2)
    state.settings.maxComponentWidth = 1
    state.settings.maxComponentHeight = 1
    const restored = read(state)
    expect(restored.design).toEqual(state.design)
    expect(restored.settings).toEqual(state.settings)
    expect(restored.dirty).toBe(true)
    const setItem = vi.fn()
    saveState(restored, { setItem })
    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
      restored,
    )
  })

  it.each(['maxComponentWidth', 'maxComponentHeight'] as const)(
    'marks a changed %s as pending even if every existing component still fits',
    (axis) => {
      const state = snapshot()
      state.settings[axis] = 3
      const restored = read(state)
      expect(restored.design).toEqual(state.design)
      expect(restored.dirty).toBe(true)
    },
  )

  it.each([0, -1, 1.5, 21])(
    'preserves finite invalid component limit %s for correction',
    (limit) => {
      const state = snapshot()
      state.settings.maxComponentWidth = limit
      state.settings.maxComponentHeight = limit
      const restored = read(state)
      expect(restored.settings).toEqual(state.settings)
      expect(restored.design).toEqual(state.design)
      expect(restored.dirty).toBe(true)
    },
  )

  it.each([0, 1.5, 21, null, '7'])(
    'rejects invalid applied component limit %s',
    (limit) => {
      const state = largePanelState(5, 2)
      const raw = {
        ...state,
        design: { ...state.design, maxComponentWidth: limit },
      }
      expect(read(raw).settings).toEqual(DEFAULT_SETTINGS)
    },
  )

  it.each([
    [5, 2],
    [2, 5],
  ])(
    'rejects a %i×%i panel outside its applied component limits',
    (width, height) => {
      const state = largePanelState(width, height)
      if (width > height) state.design.maxComponentWidth = width - 1
      else state.design.maxComponentHeight = height - 1
      expect(read(state).settings).toEqual(DEFAULT_SETTINGS)
    },
  )

  it('preserves finite invalid edits and marks them as unapplied', () => {
    const state = snapshot()
    state.settings.width = 0
    state.settings.height = 1.5
    state.settings.colorRules.white = { min: -1, max: 101 }
    const restored = read(state)
    expect(restored.settings).toEqual(state.settings)
    expect(restored.design).toEqual(state.design)
    expect(restored.dirty).toBe(true)
  })

  it('marks changed dimensions and modes as unapplied even with a stale flag', () => {
    const state = snapshot()
    state.settings.width = 3
    state.settings.mode = 'mondrian'
    expect(read(state).dirty).toBe(true)
  })

  it('discards unknown fields at every restored boundary', () => {
    const state = snapshot()
    const raw = {
      ...state,
      unexpected: 'top-level',
      design: {
        ...state.design,
        unexpected: 'design',
        components: state.design.components.map((panel) => ({
          ...panel,
          unexpected: 'panel',
        })),
      },
      settings: {
        ...state.settings,
        unexpected: 'settings',
        colorRules: {
          ...state.settings.colorRules,
          white: { ...state.settings.colorRules.white, unexpected: 'rule' },
        },
      },
    }
    expect(read(raw)).toEqual(state)
    const setItem = vi.fn()
    saveState(raw, { setItem })
    expect(JSON.parse(setItem.mock.calls[0][1])).toEqual(state)
  })

  it.each([
    [
      'duplicate IDs',
      (state: SavedState) => {
        state.design.components[1].id = 'component-1'
      },
    ],
    [
      'overlap',
      (state: SavedState) => {
        state.design.components[1].x = 0
      },
    ],
    [
      'unfilled cells',
      (state: SavedState) => {
        state.design.components.pop()
      },
    ],
    [
      'out-of-bounds panels',
      (state: SavedState) => {
        state.design.components[1].x = 2
      },
    ],
    [
      'fractional geometry',
      (state: SavedState) => {
        state.design.components[0].width = 0.5
      },
    ],
    [
      'oversized walls',
      (state: SavedState) => {
        state.design.width = 21
      },
    ],
    [
      'invalid colors',
      (state: SavedState) => {
        Object.assign(state.design.components[0], { color: 'purple' })
      },
    ],
    [
      'empty IDs',
      (state: SavedState) => {
        state.design.components[0].id = ''
      },
    ],
    [
      'whitespace IDs',
      (state: SavedState) => {
        state.design.components[0].id = 'two words'
      },
    ],
    [
      'long IDs',
      (state: SavedState) => {
        state.design.components[0].id = 'x'.repeat(81)
      },
    ],
    [
      'long design seeds',
      (state: SavedState) => {
        state.design.seed = 'x'.repeat(81)
      },
    ],
    [
      'long settings seeds',
      (state: SavedState) => {
        state.settings.seed = 'x'.repeat(81)
      },
    ],
    [
      'long seed inputs',
      (state: SavedState) => {
        state.seedInput = 'x'.repeat(81)
      },
    ],
  ])('rejects %s', (_name, invalidate) => {
    const state = snapshot()
    invalidate(state)
    const restored = read(state)
    expect(restored.settings).toEqual(DEFAULT_SETTINGS)
    expect(restored.design.seed).toBe(DEFAULT_SETTINGS.seed)
  })

  it.each(['{broken', 'null', '[]', '42', '{}'])(
    'recovers from malformed records: %s',
    (record) => {
      expect(loadState({ getItem: () => record }).settings).toEqual(
        DEFAULT_SETTINGS,
      )
    },
  )

  it('rejects oversized records before parsing them', () => {
    const record = JSON.stringify({
      ...snapshot(),
      padding: 'x'.repeat(128 * 1024),
    })
    const parse = vi.spyOn(JSON, 'parse')
    expect(loadState({ getItem: () => record }).settings).toEqual(
      DEFAULT_SETTINGS,
    )
    expect(parse).not.toHaveBeenCalledWith(record)
  })

  it('bounds UTF-8 bytes as well as JavaScript character count', () => {
    const record = JSON.stringify({
      ...snapshot(),
      padding: '😀'.repeat(40_000),
    })
    expect(record.length).toBeLessThan(128 * 1024)
    const parse = vi.spyOn(JSON, 'parse')
    expect(loadState({ getItem: () => record }).settings).toEqual(
      DEFAULT_SETTINGS,
    )
    expect(parse).not.toHaveBeenCalledWith(record)
  })

  it('keeps editing usable when storage reads or writes are blocked', () => {
    const blocked = () => {
      throw new Error('Storage is blocked')
    }
    expect(loadState({ getItem: blocked }).settings).toEqual(DEFAULT_SETTINGS)
    expect(() => saveState(snapshot(), { setItem: blocked })).not.toThrow()
  })

  it('does not share mutable defaults between fresh sessions', () => {
    const first = loadState({ getItem: () => null })
    first.settings.width = 20
    first.settings.colorRules.white.min = 0
    expect(loadState({ getItem: () => null }).settings).toEqual(
      DEFAULT_SETTINGS,
    )
  })
})
