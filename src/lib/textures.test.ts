import { describe, expect, it, vi } from 'vitest'
import { generateDesign, getColorAreas } from './generator'
import {
  hasPendingChanges,
  getAppliedInputs,
  restoreHistoryEntry,
} from './editorHistory'
import { loadState, saveState, type SavedState } from './storage'
import { transformDesign } from './transforms'
import {
  COLORS,
  DEFAULT_SETTINGS,
  TEXTURES,
  type GeneratorSettings,
} from './types'

function read(value: unknown) {
  return loadState({ getItem: () => JSON.stringify(value) })
}

function texturedState(): SavedState {
  const settings = {
    ...structuredClone(DEFAULT_SETTINGS),
    texturesEnabled: true,
  }
  return {
    settings,
    design: generateDesign(settings).design!,
    seedInput: '',
    showGrid: true,
    dirty: false,
    edited: false,
  }
}

describe.each(['balanced', 'mondrian'] as const)('%s textures', (mode) => {
  it('reproduces textures without changing layout or colors when enabled', () => {
    for (const seed of ['texture-one', 'texture-two', 'texture-three']) {
      const settings = { ...DEFAULT_SETTINGS, mode, seed }
      const smooth = generateDesign(settings).design!
      const textured = generateDesign({
        ...settings,
        texturesEnabled: true,
      }).design!
      expect(textured).toEqual(
        generateDesign({ ...settings, texturesEnabled: true }).design,
      )
      expect(textured.texturesEnabled).toBe(true)
      expect(smooth.texturesEnabled).toBe(false)
      expect(
        smooth.components.every(({ texture }) => texture === 'smooth'),
      ).toBe(true)
      expect(
        textured.components.map(({ texture: _texture, ...panel }) => panel),
      ).toEqual(
        smooth.components.map(({ texture: _texture, ...panel }) => panel),
      )
      expect(getColorAreas(textured)).toEqual(getColorAreas(smooth))
      expect(
        textured.components.some(({ texture }) => texture !== 'smooth'),
      ).toBe(true)
      expect(
        textured.components.every(({ texture }) =>
          TEXTURES.some(({ id }) => id === texture),
        ),
      ).toBe(true)
    }
  })

  it('supports every one of the fifty color and texture combinations', () => {
    const combinations = new Set<string>()
    let textureSequence: unknown[] | undefined
    for (const { id: color } of COLORS) {
      const settings: GeneratorSettings = {
        ...DEFAULT_SETTINGS,
        mode,
        width: 10,
        height: 10,
        maxComponentWidth: 1,
        maxComponentHeight: 1,
        texturesEnabled: true,
        seed: 'texture-catalog',
        colorRules: Object.fromEntries(
          COLORS.map(({ id }) => [
            id,
            { min: id === color ? 100 : 0, max: id === color ? 100 : 0 },
          ]),
        ) as GeneratorSettings['colorRules'],
      }
      const design = generateDesign(settings).design!
      for (const panel of design.components)
        combinations.add(`${panel.color}:${panel.texture}`)
      const sequence = design.components.map(({ texture }) => texture)
      if (textureSequence) expect(sequence).toEqual(textureSequence)
      else textureSequence = sequence
    }
    expect(combinations.size).toBe(50)
    for (const color of COLORS)
      for (const texture of TEXTURES)
        expect(combinations.has(`${color.id}:${texture.id}`)).toBe(true)
  })
})

describe('texture settings validation and persistence', () => {
  it('keeps legacy omitted settings equivalent to disabled textures', () => {
    const legacy = { ...DEFAULT_SETTINGS }
    delete legacy.texturesEnabled
    expect(generateDesign(legacy)).toEqual(
      generateDesign({ ...legacy, texturesEnabled: false }),
    )
    const state = texturedState()
    delete state.settings.texturesEnabled
    delete state.design.texturesEnabled
    for (const panel of state.design.components) delete panel.texture
    const restored = read(state)
    expect(restored.settings.texturesEnabled).toBe(false)
    expect(restored.design.texturesEnabled).toBe(false)
    expect(restored.design.components).toEqual(
      state.design.components.map((panel) => ({ ...panel, texture: 'smooth' })),
    )
    expect(restored.dirty).toBe(false)
  })

  it('round-trips generated and manually selected textures', () => {
    const state = texturedState()
    state.design.components[0].texture = TEXTURES[9].id
    state.edited = true
    const setItem = vi.fn()
    saveState(state, { setItem })
    expect(setItem).toHaveBeenCalledOnce()
    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
      state,
    )
  })

  it.each([null, 0, 1, 'false', [], {}])(
    'rejects malformed enabled flags: %j',
    (value) => {
      expect(
        generateDesign({
          ...DEFAULT_SETTINGS,
          texturesEnabled: value,
        } as unknown as GeneratorSettings).error,
      ).toContain('Textures')
      const state = texturedState()
      expect(
        read({
          ...state,
          settings: { ...state.settings, texturesEnabled: value },
        }).settings,
      ).toEqual({ ...DEFAULT_SETTINGS, seed: expect.any(String) })
      expect(
        read({ ...state, design: { ...state.design, texturesEnabled: value } })
          .settings,
      ).toEqual({ ...DEFAULT_SETTINGS, seed: expect.any(String) })
    },
  )

  it.each([
    null,
    'unknown',
    'url(https://example.com/asset.svg)',
    '<script>',
    {},
    1,
  ])('rejects unknown or malformed texture IDs: %j', (value) => {
    const state = texturedState()
    Object.assign(state.design.components[0], { texture: value })
    expect(read(state).settings).toEqual({
      ...DEFAULT_SETTINGS,
      seed: expect.any(String),
    })
    const setItem = vi.fn()
    saveState(state, { setItem })
    expect(setItem).not.toHaveBeenCalled()
  })

  it('rejects textured components on a disabled design', () => {
    const state = texturedState()
    state.design.texturesEnabled = false
    expect(read(state).settings).toEqual({
      ...DEFAULT_SETTINGS,
      seed: expect.any(String),
    })
  })

  it('repairs an inconsistent off flag on reload without losing texture data or pending rules', () => {
    const state = texturedState()
    state.settings.texturesEnabled = false
    state.settings.width += 1
    const restored = read(state)
    expect(restored.design).toEqual(state.design)
    expect(restored.settings).toEqual({
      ...state.settings,
      texturesEnabled: true,
    })
    expect(restored.dirty).toBe(true)
  })

  it('preserves texture identity through every canvas transform', () => {
    const state = texturedState()
    for (const action of [
      'flip-horizontal',
      'flip-vertical',
      'rotate-clockwise',
      'rotate-counterclockwise',
    ] as const) {
      const transformed = transformDesign(state.design, action)
      expect(transformed.texturesEnabled).toBe(true)
      expect(
        transformed.components.map(({ id, color, texture }) => ({
          id,
          color,
          texture,
        })),
      ).toEqual(
        state.design.components.map(({ id, color, texture }) => ({
          id,
          color,
          texture,
        })),
      )
    }
  })

  it('undoes disabling textures while preserving rules edited after the toggle', () => {
    const state = texturedState()
    const settingsAfter = { ...state.settings, texturesEnabled: false }
    const currentSettings = {
      ...settingsAfter,
      width: state.settings.width + 1,
      maxComponentWidth: 2,
      colorRules: {
        ...state.settings.colorRules,
        white: { min: 20, max: 80 },
      },
    }
    const restored = restoreHistoryEntry(
      { ...state, settingsAfter },
      currentSettings,
      'later-seed',
    )
    expect(restored.design).toBe(state.design)
    expect(restored.settings).toEqual({
      ...currentSettings,
      texturesEnabled: true,
    })
    expect(restored.dirty).toBe(true)
    expect(restored.edited).toBe(false)
  })

  it('tracks toggled rules through pending changes and undo', () => {
    const state = texturedState()
    const appliedInputs = getAppliedInputs(state)
    const changed = { ...state.settings, texturesEnabled: false }
    expect(hasPendingChanges(appliedInputs, changed, '')).toBe(true)
    expect(hasPendingChanges(appliedInputs, state.settings, '')).toBe(false)
    const restored = restoreHistoryEntry(
      { ...state, appliedInputs },
      changed,
      '',
    )
    expect(restored.design).toBe(state.design)
    expect(restored.settings.texturesEnabled).toBe(true)
    expect(restored.dirty).toBe(false)
    const undoneToggle = restoreHistoryEntry(
      { ...state, appliedInputs, settingsAfter: changed },
      changed,
      '',
    )
    expect(undoneToggle.settings).toBe(state.settings)
    expect(undoneToggle.dirty).toBe(false)
    const legacy = { ...state.settings }
    delete legacy.texturesEnabled
    expect(
      hasPendingChanges(
        { settings: legacy, seedInput: '' },
        { ...legacy, texturesEnabled: false },
        '',
      ),
    ).toBe(false)
  })
})
