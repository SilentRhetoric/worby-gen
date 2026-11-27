import { afterEach, describe, expect, it, vi } from 'vitest'
import * as generator from './generator'
import { loadState, saveState, STORAGE_KEY, type SavedState } from './storage'
import { DEFAULT_SETTINGS } from './types'

function snapshot(): SavedState {
  return {
    settings: {
      width: 2,
      height: 1,
      mode: 'balanced',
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
      mode: 'balanced',
      seed: 'saved-wall',
      components: [
        { id: 'component-1', x: 0, y: 0, width: 1, height: 1, color: 'white' },
        { id: 'component-2', x: 1, y: 0, width: 1, height: 1, color: 'black' },
      ],
    },
    seedInput: '',
    showGrid: false,
    dirty: false,
    edited: false,
  }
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
