import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAppliedInputs, hasPendingChanges } from './editorHistory'
import * as generator from './generator'
import { EMPTY_COLOR_KIT, EMPTY_KIT, kitMatches } from './kit'
import * as seeds from './seeds'
import { loadState, saveState, STORAGE_KEY, type SavedState } from './storage'
import { transformDesign, transformSettings } from './transforms'
import { DEFAULT_SETTINGS, DEFAULT_TEXTURE_RULES, TEXTURES } from './types'

const FALLBACK_SEED = 'amber-quiet-otter-12345678'
const FALLBACK_SETTINGS = { ...DEFAULT_SETTINGS, seed: FALLBACK_SEED }

beforeEach(() => vi.spyOn(seeds, 'newSeed').mockReturnValue(FALLBACK_SEED))

function snapshot(): SavedState {
  return {
    settings: {
      width: 2,
      height: 1,
      maxComponentWidth: 4,
      maxComponentHeight: 4,
      mode: 'balanced',
      texturesEnabled: false,
      avoidAdjacentColors: true,
      avoidAdjacentTextures: false,
      textureRules: structuredClone(DEFAULT_TEXTURE_RULES),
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
      avoidAdjacentColors: true,
      avoidAdjacentTextures: false,
      textureRules: structuredClone(DEFAULT_TEXTURE_RULES),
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

function kitState(): SavedState {
  const state = largePanelState(4, 1)
  state.settings.mode = state.design.mode = 'kit'
  state.settings.kit = {
    ...EMPTY_COLOR_KIT,
    blue: { ...EMPTY_KIT, '4x1': 1 },
  }
  state.design.components[0].color = 'blue'
  state.settings.maxComponentWidth = 1
  state.design.maxComponentHeight = 4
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
    expect(seeds.newSeed).not.toHaveBeenCalled()
  })

  it('uses a new design identifier for each fresh session while retaining random-seed mode', () => {
    const nextSeed = 'coral-lively-fox-87654321'
    vi.mocked(seeds.newSeed)
      .mockReturnValueOnce(FALLBACK_SEED)
      .mockReturnValueOnce(nextSeed)
    const first = loadState({ getItem: () => null })
    const second = loadState({ getItem: () => null })
    expect(seeds.newSeed).toHaveBeenCalledTimes(2)
    expect(first.settings).toEqual(FALLBACK_SETTINGS)
    expect(second.settings).toEqual({ ...DEFAULT_SETTINGS, seed: nextSeed })
    expect(first.design.seed).toBe(FALLBACK_SEED)
    expect(second.design.seed).toBe(nextSeed)
    expect(first.design).toEqual(
      generator.generateDesign(first.settings).design,
    )
    expect(second.design).toEqual(
      generator.generateDesign(second.settings).design,
    )
    expect(first.seedInput).toBe('')
    expect(second.seedInput).toBe('')
    expect(first.dirty).toBe(false)
    expect(second.dirty).toBe(false)
    expect(DEFAULT_SETTINGS.seed).toBe('WORBY-001')
  })

  it('retains the generated identifier when a fresh design is saved and restored', () => {
    const state = loadState({ getItem: () => null })
    const setItem = vi.fn()
    saveState(state, { setItem })
    vi.mocked(seeds.newSeed).mockClear()
    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
      state,
    )
    expect(seeds.newSeed).not.toHaveBeenCalled()
    expect(state.seedInput).toBe('')
  })

  it('retains the applied rules and seed so a pending edit can be reverted after reload', () => {
    const state = snapshot()
    const appliedInputs = getAppliedInputs(state)
    const setItem = vi.fn()
    saveState(
      {
        ...state,
        appliedInputs,
        settings: { ...state.settings, maxComponentWidth: 6 },
        seedInput: 'next-seed',
        dirty: true,
      },
      { setItem },
    )

    const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
    expect(restored.settings.maxComponentWidth).toBe(6)
    expect(restored.seedInput).toBe('next-seed')
    expect(restored.design).toEqual(state.design)
    expect(restored.dirty).toBe(true)
    expect(restored.appliedInputs).toEqual(appliedInputs)
    expect(
      hasPendingChanges(getAppliedInputs(restored), state.settings, ''),
    ).toBe(false)
  })

  it('keeps the wall when stored applied inputs are unrelated to its seed', () => {
    const state = snapshot()
    const setItem = vi.fn()
    saveState(
      {
        ...state,
        appliedInputs: {
          settings: { ...state.settings, seed: 'unrelated-seed' },
          seedInput: 'unrelated-seed',
        },
      },
      { setItem },
    )
    const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
    expect(restored.design).toEqual(state.design)
    expect(restored.settings).toEqual(state.settings)
    expect(restored.appliedInputs).toBeNull()
    expect(restored.dirty).toBe(true)
  })

  it('saves a rotated Kit and its incomplete draft independently', () => {
    const state = kitState()
    state.design = transformDesign(state.design, 'rotate-clockwise')
    state.settings = transformSettings(state.settings, 'rotate-clockwise')
    state.appliedInputs = getAppliedInputs(state)
    const draft = {
      ...state,
      settings: {
        ...state.settings,
        kit: {
          ...EMPTY_COLOR_KIT,
          red: { ...EMPTY_KIT, '1x1': 1 },
          yellow: { ...EMPTY_KIT, '1x1': 2 },
        },
      },
    }
    const setItem = vi.fn()
    saveState(draft, { setItem })
    const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
    expect(restored).toEqual({ ...draft, dirty: true })
    expect(
      hasPendingChanges(getAppliedInputs(restored), state.settings, ''),
    ).toBe(false)
  })

  it.each([false, true])(
    'rejects an applied inventory with matching area but different tile sizes, edited %s',
    (edited) => {
      const state = kitState()
      state.edited = edited
      state.settings.kit = {
        ...EMPTY_COLOR_KIT,
        blue: { ...EMPTY_KIT, '2x1': 2 },
      }
      expect(read(state).dirty).toBe(true)
      const restored = read({
        ...state,
        version: 2,
        appliedInputs: getAppliedInputs(state),
      })
      expect(restored.design).toEqual(state.design)
      expect(restored.appliedInputs).toBeNull()
      expect(restored.dirty).toBe(true)
    },
  )

  it('keeps the original applied Kit after a manual recolor only when marked edited', () => {
    const state = kitState()
    state.appliedInputs = getAppliedInputs(state)
    state.design.components[0].color = 'red'
    const unedited = read({ ...state, version: 2 })
    expect(unedited.appliedInputs).toBeNull()
    expect(unedited.dirty).toBe(true)

    state.edited = true
    const setItem = vi.fn()
    saveState(state, { setItem })
    const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
    expect(restored).toEqual(state)
    expect(
      kitMatches(
        restored.appliedInputs!.settings.kit!,
        restored.design.components,
      ),
    ).toBe(false)
  })

  it('migrates size-only Kit drafts and applied inputs using the colors of matching tiles', () => {
    const state = kitState()
    state.design = transformDesign(state.design, 'rotate-clockwise')
    const settings = transformSettings(state.settings, 'rotate-clockwise')
    const applied = { ...settings, kit: { ...EMPTY_KIT, '4x1': 1 } }
    const restored = read({
      ...state,
      version: 2,
      appliedInputs: { seedInput: '', settings: applied },
      settings: { ...settings, kit: { ...EMPTY_KIT, '4x1': 2, '2x2': 3 } },
    })
    expect(restored.design).toEqual(state.design)
    expect(restored.appliedInputs?.settings).toEqual(settings)
    expect(restored.settings.kit).toEqual({
      ...settings.kit,
      white: { ...EMPTY_KIT, '4x1': 1, '2x2': 3 },
    })
    expect(restored.dirty).toBe(true)
  })

  it('keeps finite draft counts separate from the last valid design', () => {
    for (const count of [-1, 1.5, 401]) {
      const state = kitState()
      state.appliedInputs = getAppliedInputs(state)
      state.settings = {
        ...state.settings,
        kit: { ...EMPTY_COLOR_KIT, blue: { ...EMPTY_KIT, '4x1': count } },
      }
      state.design.components[0].color = 'red'
      state.edited = true
      const setItem = vi.fn()
      saveState(state, { setItem })
      const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
      expect(restored).toEqual({ ...state, dirty: true })
      expect(generator.generateDesign(restored.settings).design).toBeUndefined()
    }
  })

  it('rejects malformed Kit counts before restoring or saving settings', () => {
    for (const kit of [
      undefined,
      null,
      [],
      { '1x1': 4 },
      { ...EMPTY_KIT, '5x1': 0 },
      { ...EMPTY_KIT, '1x1': '4' },
      { ...EMPTY_KIT, '1x1': NaN },
      { ...EMPTY_KIT, '1x1': Infinity },
      { blue: EMPTY_KIT },
      { ...EMPTY_COLOR_KIT, purple: EMPTY_KIT },
      { ...EMPTY_COLOR_KIT, white: { '1x1': 4 } },
      { ...EMPTY_COLOR_KIT, blue: { ...EMPTY_KIT, '1x1': '4' } },
      { ...EMPTY_COLOR_KIT, yellow: { ...EMPTY_KIT, '1x1': Infinity } },
    ]) {
      const state = kitState()
      Object.assign(state.settings, { kit })
      expect(read(state).settings).toEqual(FALLBACK_SETTINGS)
      const setItem = vi.fn()
      saveState(state, { setItem })
      expect(setItem).not.toHaveBeenCalled()
    }
  })

  it('rejects unsupported tile sizes in a saved Kit design', () => {
    const state = largePanelState(5, 1)
    state.design.mode = 'kit'
    expect(read(state).settings).toEqual(FALLBACK_SETTINGS)
  })

  it('saves other modes with valid Kit drafts and drops only malformed inactive counts', () => {
    const state = snapshot()
    const draft = { ...EMPTY_COLOR_KIT, red: { ...EMPTY_KIT, '2x2': 3 } }
    for (const kit of [
      draft,
      { ...draft, red: { ...draft.red, '1x1': Infinity } },
    ]) {
      const settings = { ...state.settings, kit }
      const setItem = vi.fn()
      saveState({ ...state, settings }, { setItem })
      const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
      expect(restored).toEqual(kit === draft ? { ...state, settings } : state)
    }
  })

  it('derives the pending status from persisted applied inputs instead of a stale flag', () => {
    const state = snapshot()
    const setItem = vi.fn()
    saveState(
      { ...state, appliedInputs: getAppliedInputs(state), dirty: true },
      { setItem },
    )
    const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
    expect(restored.dirty).toBe(false)
  })

  it('keeps the textures draft independent from a textured wall', () => {
    const state = snapshot()
    state.settings.texturesEnabled = true
    state.design.texturesEnabled = true
    state.design.components[0].texture = 'dots'
    const setItem = vi.fn()
    const pending = {
      ...state,
      appliedInputs: getAppliedInputs(state),
      settings: { ...state.settings, texturesEnabled: false },
      dirty: true,
    }

    saveState(pending, { setItem })

    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
      pending,
    )
  })

  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    'round-trips independent adjacency preferences: colors %s, textures %s',
    (avoidAdjacentColors, avoidAdjacentTextures) => {
      const state = snapshot()
      Object.assign(state.settings, {
        avoidAdjacentColors,
        avoidAdjacentTextures,
      })
      Object.assign(state.design, {
        avoidAdjacentColors,
        avoidAdjacentTextures,
      })
      const setItem = vi.fn()
      saveState(state, { setItem })
      expect(setItem).toHaveBeenCalledOnce()
      expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
        state,
      )
    },
  )

  it('restores legacy adjacency behavior without replacing the saved design', () => {
    const state = snapshot()
    delete state.settings.avoidAdjacentColors
    delete state.settings.avoidAdjacentTextures
    delete state.design.avoidAdjacentColors
    delete state.design.avoidAdjacentTextures
    const generate = vi.spyOn(generator, 'generateDesign')
    const restored = read(state)
    expect(generate).not.toHaveBeenCalled()
    expect(restored.settings.avoidAdjacentColors).toBe(true)
    expect(restored.settings.avoidAdjacentTextures).toBe(false)
    expect(restored.design.avoidAdjacentColors).toBe(true)
    expect(restored.design.avoidAdjacentTextures).toBe(false)
    expect(restored.design.components).toEqual(state.design.components)
    expect(restored.design.seed).toBe(state.design.seed)
    expect(restored.dirty).toBe(false)
  })

  it('restores missing texture rules without regenerating a legacy design', () => {
    const state = snapshot()
    delete state.settings.textureRules
    delete state.design.textureRules
    const generate = vi.spyOn(generator, 'generateDesign')
    const restored = read(state)
    expect(generate).not.toHaveBeenCalled()
    expect(restored.settings.textureRules).toEqual(DEFAULT_TEXTURE_RULES)
    expect(restored.design.textureRules).toEqual(DEFAULT_TEXTURE_RULES)
    expect(restored.design.components).toEqual(state.design.components)
    expect(restored.design.seed).toBe(state.design.seed)
    expect(restored.dirty).toBe(false)
    restored.settings.textureRules!.dots.min = 25
    expect(DEFAULT_TEXTURE_RULES.dots.min).toBe(0)
    expect(restored.design.textureRules!.dots.min).toBe(0)
    expect(read(state).settings.textureRules!.dots.min).toBe(0)
  })

  it('round-trips applied texture percentages alongside manual texture edits', () => {
    const state = snapshot()
    state.settings.texturesEnabled = true
    state.design.texturesEnabled = true
    state.design.components[1].texture = 'dots'
    state.edited = true
    const rules = Object.fromEntries(
      TEXTURES.map(({ id }) => [
        id,
        { min: id === 'dots' ? 40 : 0, max: id === 'dots' ? 70 : 100 },
      ]),
    ) as NonNullable<SavedState['settings']['textureRules']>
    state.settings.textureRules = rules
    state.design.textureRules = structuredClone(rules)
    const setItem = vi.fn()
    saveState(state, { setItem })
    expect(setItem).toHaveBeenCalledOnce()
    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
      state,
    )
  })

  it('keeps unapplied texture percentages pending while textures are off', () => {
    const state = snapshot()
    state.settings.textureRules!.dots.min = 25
    const restored = read(state)
    expect(restored.design).toEqual(state.design)
    expect(restored.settings).toEqual(state.settings)
    expect(restored.dirty).toBe(true)
    const setItem = vi.fn()
    saveState(state, { setItem })
    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual({
      ...state,
      dirty: true,
    })
  })

  it('preserves inactive finite texture drafts in settings and design metadata', () => {
    const state = snapshot()
    state.settings.textureRules!.dots = { min: -5, max: 101 }
    state.design.textureRules = structuredClone(state.settings.textureRules)
    expect(read(state)).toEqual(state)
    const setItem = vi.fn()
    saveState(state, { setItem })
    expect(setItem).toHaveBeenCalledOnce()
    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
      state,
    )
  })

  it('preserves an unfinished finite texture edit without replacing the applied design', () => {
    const state = snapshot()
    state.settings.texturesEnabled = true
    state.design.texturesEnabled = true
    state.settings.textureRules!.dots = { min: 80, max: 20 }
    const restored = read(state)
    expect(restored.design).toEqual(state.design)
    expect(restored.settings).toEqual(state.settings)
    expect(restored.dirty).toBe(true)
    const setItem = vi.fn()
    saveState(state, { setItem })
    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual({
      ...state,
      dirty: true,
    })
  })

  it.each(['settings', 'design'] as const)(
    'rejects malformed or incomplete texture rules in %s',
    (boundary) => {
      for (const value of [
        null,
        [],
        'rules',
        {},
        { ...DEFAULT_TEXTURE_RULES, dots: { min: 0 } },
        { ...DEFAULT_TEXTURE_RULES, dots: { min: '0', max: 100 } },
        { ...DEFAULT_TEXTURE_RULES, dots: { min: Number.NaN, max: 100 } },
        {
          ...DEFAULT_TEXTURE_RULES,
          dots: { min: 0, max: Number.POSITIVE_INFINITY },
        },
      ]) {
        const state = snapshot()
        Object.assign(state[boundary], { textureRules: value })
        expect(read(state).settings).toEqual(FALLBACK_SETTINGS)
        const setItem = vi.fn()
        saveState(state, { setItem })
        expect(setItem).not.toHaveBeenCalled()
      }
    },
  )

  it.each(['avoidAdjacentColors', 'avoidAdjacentTextures'] as const)(
    'keeps a pending %s change across saves even with a stale dirty flag',
    (setting) => {
      const state = snapshot()
      state.settings[setting] = !state.settings[setting]
      const restored = read(state)
      expect(restored.design).toEqual(state.design)
      expect(restored.settings).toEqual(state.settings)
      expect(restored.dirty).toBe(true)
      const setItem = vi.fn()
      saveState(state, { setItem })
      expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
        restored,
      )
    },
  )

  it.each(['avoidAdjacentColors', 'avoidAdjacentTextures'] as const)(
    'rejects malformed %s flags in settings and applied designs',
    (setting) => {
      for (const boundary of ['settings', 'design'] as const) {
        for (const value of [null, 0, 1, 'false', [], {}]) {
          const state = snapshot()
          Object.assign(state[boundary], { [setting]: value })
          expect(read(state).settings).toEqual(FALLBACK_SETTINGS)
          const setItem = vi.fn()
          saveState(state, { setItem })
          expect(setItem).not.toHaveBeenCalled()
        }
      }
    },
  )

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
    expect(read(state).settings).toEqual(FALLBACK_SETTINGS)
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
      expect(read(raw).settings).toEqual(FALLBACK_SETTINGS)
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
      expect(read(state).settings).toEqual(FALLBACK_SETTINGS)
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
        textureRules: {
          ...(state.design.textureRules ?? DEFAULT_TEXTURE_RULES),
          dots: { min: 0, max: 100, unexpected: 'texture rule' },
          unexpected: { min: 0, max: 100 },
        },
        components: state.design.components.map((panel) => ({
          ...panel,
          unexpected: 'panel',
        })),
      },
      settings: {
        ...state.settings,
        unexpected: 'settings',
        textureRules: {
          ...(state.settings.textureRules ?? DEFAULT_TEXTURE_RULES),
          dots: { min: 0, max: 100, unexpected: 'texture rule' },
          unexpected: { min: 0, max: 100 },
        },
        colorRules: {
          ...state.settings.colorRules,
          white: { ...state.settings.colorRules.white, unexpected: 'rule' },
        },
      },
    }
    expect(read(raw)).toEqual(state)
    const setItem = vi.fn()
    saveState(raw, { setItem })
    expect(JSON.parse(setItem.mock.calls[0][1])).toEqual({
      ...state,
      version: 2,
    })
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
    expect(restored.settings).toEqual(FALLBACK_SETTINGS)
    expect(restored.design.seed).toBe(FALLBACK_SEED)
  })

  it.each(['{broken', 'null', '[]', '42', '{}'])(
    'recovers from malformed records: %s',
    (record) => {
      expect(loadState({ getItem: () => record }).settings).toEqual(
        FALLBACK_SETTINGS,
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
      FALLBACK_SETTINGS,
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
      FALLBACK_SETTINGS,
    )
    expect(parse).not.toHaveBeenCalledWith(record)
  })

  it('keeps editing usable when storage reads or writes are blocked', () => {
    const blocked = () => {
      throw new Error('Storage is blocked')
    }
    expect(loadState({ getItem: blocked }).settings).toEqual(FALLBACK_SETTINGS)
    expect(() => saveState(snapshot(), { setItem: blocked })).not.toThrow()
  })

  it('does not share mutable defaults between fresh sessions', () => {
    const first = loadState({ getItem: () => null })
    first.settings.width = 20
    first.settings.colorRules.white.min = 0
    expect(loadState({ getItem: () => null }).settings).toEqual(
      FALLBACK_SETTINGS,
    )
  })
})
