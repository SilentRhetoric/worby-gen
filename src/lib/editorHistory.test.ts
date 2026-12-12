import { describe, expect, it } from 'vitest'
import {
  appendHistory,
  getAppliedInputs,
  hasPendingChanges,
  restoreHistoryEntry,
  type HistoryEntry,
} from './editorHistory'
import { EMPTY_COLOR_KIT, EMPTY_KIT } from './kit'
import {
  DEFAULT_SETTINGS,
  DEFAULT_TEXTURE_RULES,
  type GeneratorSettings,
} from './types'

function undoPoint(): HistoryEntry {
  const settings = structuredClone(DEFAULT_SETTINGS)
  settings.width = 1
  settings.height = 1
  settings.seed = 'original'
  for (const [color, rule] of Object.entries(settings.colorRules)) {
    rule.min = rule.max = color === 'white' ? 100 : 0
  }
  return {
    design: {
      width: 1,
      height: 1,
      seed: 'original',
      components: [
        { id: 'component-1', x: 0, y: 0, width: 1, height: 1, color: 'white' },
      ],
    },
    settings,
    seedInput: '',
    dirty: false,
    edited: false,
  }
}

function rectangularUndoPoint(): HistoryEntry {
  const original = undoPoint()
  const settings = {
    ...original.settings,
    width: 6,
    height: 4,
    maxComponentWidth: 3,
    maxComponentHeight: 2,
  }
  return {
    ...original,
    settings,
    design: {
      ...original.design,
      width: 6,
      height: 4,
      maxComponentWidth: 3,
      maxComponentHeight: 2,
      components: [
        { id: 'a', x: 0, y: 0, width: 3, height: 2, color: 'white' },
        { id: 'b', x: 3, y: 0, width: 3, height: 2, color: 'white' },
        { id: 'c', x: 0, y: 2, width: 3, height: 2, color: 'white' },
        { id: 'd', x: 3, y: 2, width: 3, height: 2, color: 'white' },
      ],
    },
  }
}

describe('editor undo history', () => {
  it('undoes the first recolor back to an unedited, applied design', () => {
    const original = undoPoint()
    const history = appendHistory([], original)
    const recolored = {
      ...original.design,
      components: original.design.components.map((panel) => ({
        ...panel,
        color: 'red' as const,
      })),
    }
    expect(recolored.components[0].color).toBe('red')
    const restored = restoreHistoryEntry(history.at(-1)!, original.settings, '')
    expect(restored.design.components[0].color).toBe('white')
    expect(restored.edited).toBe(false)
    expect(restored.dirty).toBe(false)
  })

  it('retains an earlier manual-edit state when undoing another edit', () => {
    const earlierEdit = { ...undoPoint(), edited: true }
    expect(
      restoreHistoryEntry(earlierEdit, earlierEdit.settings, '').edited,
    ).toBe(true)
  })

  it.each([
    [
      'grid width',
      (settings: GeneratorSettings) => {
        settings.width += 1
      },
    ],
    [
      'grid height',
      (settings: GeneratorSettings) => {
        settings.height += 1
      },
    ],
    [
      'maximum component width',
      (settings: GeneratorSettings) => {
        settings.maxComponentWidth = 5
      },
    ],
    [
      'maximum component height',
      (settings: GeneratorSettings) => {
        settings.maxComponentHeight = 2
      },
    ],
    [
      'generation mode',
      (settings: GeneratorSettings) => {
        settings.mode = 'mondrian'
      },
    ],
    [
      'color adjacency preference',
      (settings: GeneratorSettings) => {
        settings.avoidAdjacentColors = false
      },
    ],
    [
      'texture adjacency preference',
      (settings: GeneratorSettings) => {
        settings.avoidAdjacentTextures = true
      },
    ],
    [
      'texture area percentage',
      (settings: GeneratorSettings) => {
        settings.textureRules!.dots.min = 30
      },
    ],
    [
      'minimum color area',
      (settings: GeneratorSettings) => {
        settings.colorRules.white.min -= 1
      },
    ],
    [
      'maximum color area',
      (settings: GeneratorSettings) => {
        settings.colorRules.black.max += 1
      },
    ],
  ])('keeps a pending %s change visible after undo', (_name, changeRules) => {
    const original = undoPoint()
    const currentSettings = structuredClone(original.settings)
    changeRules(currentSettings)
    const restored = restoreHistoryEntry(original, currentSettings, '')
    expect(restored.dirty).toBe(true)
    expect(restored.design).toBe(original.design)
    expect(restored.edited).toBe(false)
    expect(currentSettings).not.toEqual(original.settings)
  })

  it('keeps a newly entered seed pending after undo', () => {
    const original = undoPoint()
    expect(
      restoreHistoryEntry(original, original.settings, 'next-seed').dirty,
    ).toBe(true)
  })

  it('compares Kit counts by size and color across edits, undo, and reversion', () => {
    const original = rectangularUndoPoint()
    original.settings.mode = original.design.mode = 'kit'
    original.settings.kit = {
      ...EMPTY_COLOR_KIT,
      white: { ...EMPTY_KIT, '3x2': 4 },
    }
    const replacement = {
      ...original.settings,
      kit: { ...EMPTY_COLOR_KIT, blue: { ...EMPTY_KIT, '3x2': 4 } },
    }
    const restored = restoreHistoryEntry(original, replacement, '')
    expect(restored.settings).toBe(replacement)
    expect(restored.dirty).toBe(true)
    const reverted = structuredClone(original.settings)
    reverted.maxComponentWidth = 1
    reverted.colorRules.white.min = 5
    expect(hasPendingChanges(restored.appliedInputs, reverted, '')).toBe(false)
    reverted.kit!.white = { ...EMPTY_KIT, '4x3': 2 }
    expect(hasPendingChanges(restored.appliedInputs, reverted, '')).toBe(true)
  })

  it('preserves an inactive Kit draft without marking Balanced rules pending', () => {
    const original = rectangularUndoPoint()
    const settingsAfter = { ...original.settings, width: 4, height: 6 }
    const kit = { ...EMPTY_COLOR_KIT, red: { ...EMPTY_KIT, '2x1': 3 } }
    const restored = restoreHistoryEntry(
      { ...original, settingsAfter },
      { ...settingsAfter, kit },
      '',
    )
    expect(restored.settings.kit).toEqual(kit)
    expect(
      hasPendingChanges(
        restored.appliedInputs,
        { ...original.settings, kit },
        '',
      ),
    ).toBe(false)
  })

  it('retains inactive percentage edits when undoing an action in Kit mode', () => {
    const original = undoPoint()
    original.settings.mode = original.design.mode = 'kit'
    original.settings.kit = {
      ...EMPTY_COLOR_KIT,
      white: { ...EMPTY_KIT, '1x1': 1 },
    }
    const changed = structuredClone(original.settings)
    changed.colorRules.white.min = 30
    const restored = restoreHistoryEntry(
      { ...original, settingsAfter: original.settings },
      changed,
      '',
    )
    expect(restored.settings.colorRules.white.min).toBe(30)
    expect(restored.dirty).toBe(false)
  })

  it('preserves an already pending snapshot even when its rules match', () => {
    const pending = { ...undoPoint(), dirty: true }
    expect(restoreHistoryEntry(pending, pending.settings, '').dirty).toBe(true)
  })

  it('treats legacy Balanced mode and generated seed changes as applied', () => {
    const original = undoPoint()
    delete original.settings.mode
    const currentSettings = {
      ...original.settings,
      mode: 'balanced' as const,
      seed: 'new-random-seed',
    }
    expect(restoreHistoryEntry(original, currentSettings, '').dirty).toBe(false)
  })

  it('treats missing legacy component limits as explicit four-unit limits', () => {
    const original = undoPoint()
    delete original.settings.maxComponentWidth
    delete original.settings.maxComponentHeight
    const currentSettings = {
      ...original.settings,
      maxComponentWidth: 4,
      maxComponentHeight: 4,
    }
    expect(restoreHistoryEntry(original, currentSettings, '').dirty).toBe(false)
  })

  it('treats missing legacy adjacency preferences as their explicit defaults', () => {
    const original = undoPoint()
    delete original.settings.avoidAdjacentColors
    delete original.settings.avoidAdjacentTextures
    const currentSettings = {
      ...original.settings,
      avoidAdjacentColors: true,
      avoidAdjacentTextures: false,
    }
    expect(restoreHistoryEntry(original, currentSettings, '').dirty).toBe(false)
  })

  it('treats missing legacy texture rules as unconstrained percentages', () => {
    const original = undoPoint()
    delete original.settings.textureRules
    const currentSettings = {
      ...original.settings,
      textureRules: structuredClone(DEFAULT_TEXTURE_RULES),
    }
    expect(restoreHistoryEntry(original, currentSettings, '').dirty).toBe(false)
  })

  it('retains later texture percentages when undo restores disabled textures', () => {
    const original = undoPoint()
    original.settings.texturesEnabled = true
    original.design.texturesEnabled = true
    const settingsAfter = { ...original.settings, texturesEnabled: false }
    const currentSettings = structuredClone(settingsAfter)
    currentSettings.textureRules!.dots = { min: 20, max: 80 }
    const restored = restoreHistoryEntry(
      { ...original, settingsAfter },
      currentSettings,
      '',
    )
    expect(restored.design).toBe(original.design)
    expect(restored.settings).toEqual({
      ...currentSettings,
      texturesEnabled: true,
    })
    expect(restored.dirty).toBe(true)
  })

  it.each([
    [
      'dimension',
      (settings: GeneratorSettings) => {
        settings.width = 18
      },
    ],
    [
      'component width',
      (settings: GeneratorSettings) => {
        settings.maxComponentWidth = 5
      },
    ],
    [
      'component height',
      (settings: GeneratorSettings) => {
        settings.maxComponentHeight = 1
      },
    ],
    [
      'mode',
      (settings: GeneratorSettings) => {
        settings.mode = 'mondrian'
      },
    ],
    [
      'color adjacency preference',
      (settings: GeneratorSettings) => {
        settings.avoidAdjacentColors = false
      },
    ],
    [
      'texture adjacency preference',
      (settings: GeneratorSettings) => {
        settings.avoidAdjacentTextures = true
      },
    ],
    [
      'texture minimum percentage',
      (settings: GeneratorSettings) => {
        settings.textureRules!.dots.min = 30
      },
    ],
    [
      'texture maximum percentage',
      (settings: GeneratorSettings) => {
        settings.textureRules!.dots.max = 50
      },
    ],
    [
      'color rule',
      (settings: GeneratorSettings) => {
        settings.colorRules.white.min = 75
      },
    ],
  ])('clears a pending %s edit when its value is restored', (_name, change) => {
    const original = undoPoint()
    const applied = getAppliedInputs(original)
    const changed = structuredClone(original.settings)
    change(changed)
    expect(hasPendingChanges(applied, changed, '')).toBe(true)
    expect(
      hasPendingChanges(applied, structuredClone(original.settings), ''),
    ).toBe(false)
  })

  it('clears pending status when Reset returns to the applied defaults', () => {
    const applied = {
      settings: structuredClone(DEFAULT_SETTINGS),
      seedInput: '',
    }
    expect(
      hasPendingChanges(applied, { ...DEFAULT_SETTINGS, width: 18 }, ''),
    ).toBe(true)
    expect(
      hasPendingChanges(applied, structuredClone(DEFAULT_SETTINGS), ''),
    ).toBe(false)
  })

  it('compares trimmed seed drafts and clears changes when they are reverted', () => {
    const original = undoPoint()
    original.seedInput = 'original'
    const applied = getAppliedInputs(original)
    expect(hasPendingChanges(applied, original.settings, 'different')).toBe(
      true,
    )
    expect(hasPendingChanges(applied, original.settings, ' original ')).toBe(
      false,
    )
  })

  it('does not mark copying the current generated seed as a pending change', () => {
    const original = undoPoint()
    const applied = getAppliedInputs(original)
    expect(original.seedInput).toBe('')
    expect(
      hasPendingChanges(applied, original.settings, original.design.seed),
    ).toBe(false)
  })

  it('keeps an unknown restored baseline pending until generation establishes one', () => {
    const pending = { ...undoPoint(), dirty: true }
    const unknown = getAppliedInputs(pending)
    expect(unknown).toBeNull()
    expect(
      hasPendingChanges(unknown, pending.settings, pending.seedInput),
    ).toBe(true)
    const generated = {
      settings: pending.settings,
      seedInput: pending.seedInput,
    }
    expect(
      hasPendingChanges(generated, pending.settings, pending.seedInput),
    ).toBe(false)
  })

  it('undoes a recolor against its applied baseline after a pending edit was cancelled', () => {
    const original = undoPoint()
    const appliedInputs = getAppliedInputs(original)
    const capturedWithPendingEdit = {
      ...original,
      dirty: true,
      settings: { ...original.settings, width: 18 },
      appliedInputs,
    }
    const restored = restoreHistoryEntry(
      capturedWithPendingEdit,
      original.settings,
      '',
    )
    expect(restored.dirty).toBe(false)
    expect(restored.edited).toBe(false)
    expect(restored.appliedInputs).toBe(appliedInputs)
  })

  it('restores the original component limits as the undo baseline after size edits', () => {
    const original = undoPoint()
    const appliedInputs = getAppliedInputs(original)
    const capturedWithPendingEdit = {
      ...original,
      dirty: true,
      settings: {
        ...original.settings,
        maxComponentWidth: 2,
        maxComponentHeight: 5,
      },
      appliedInputs,
    }
    const pending = restoreHistoryEntry(
      capturedWithPendingEdit,
      capturedWithPendingEdit.settings,
      '',
    )
    expect(pending.dirty).toBe(true)
    expect(pending.appliedInputs).toBe(appliedInputs)
    const cancelled = restoreHistoryEntry(
      capturedWithPendingEdit,
      original.settings,
      '',
    )
    expect(cancelled.dirty).toBe(false)
    expect(cancelled.edited).toBe(false)
  })

  it('compares later edits against the request that completed asynchronous generation', () => {
    const capturedRequest = structuredClone(DEFAULT_SETTINGS)
    const applied = { settings: capturedRequest, seedInput: 'request-seed' }
    const laterSettings = { ...capturedRequest, width: 18 }
    expect(hasPendingChanges(applied, laterSettings, 'request-seed')).toBe(true)
    expect(hasPendingChanges(applied, capturedRequest, 'later-seed')).toBe(true)
    expect(hasPendingChanges(applied, capturedRequest, 'request-seed')).toBe(
      false,
    )
  })

  it('restores canvas dimensions and component limits when undoing a quarter turn', () => {
    const original = rectangularUndoPoint()
    const settingsAfter = {
      ...original.settings,
      width: 4,
      height: 6,
      maxComponentWidth: 2,
      maxComponentHeight: 3,
    }
    const entry = { ...original, settingsAfter }
    const restored = restoreHistoryEntry(entry, settingsAfter, '')
    expect(restored.settings).toBe(original.settings)
    expect(restored.design).toBe(original.design)
    expect(restored.edited).toBe(false)
    expect(restored.dirty).toBe(false)
  })

  it.each([
    ['canvas width', { width: 7 }],
    ['component height', { maxComponentHeight: 5 }],
    ['generation mode', { mode: 'mondrian' as const }],
    ['color adjacency preference', { avoidAdjacentColors: false }],
    ['texture adjacency preference', { avoidAdjacentTextures: true }],
    [
      'texture area percentages',
      {
        textureRules: {
          ...DEFAULT_TEXTURE_RULES,
          dots: { min: 20, max: 80 },
        },
      },
    ],
    ['settings seed', { seed: 'later-seed' }],
  ])('preserves a later %s edit when undoing rotation', (_name, edit) => {
    const original = rectangularUndoPoint()
    const settingsAfter = {
      ...original.settings,
      width: 4,
      height: 6,
      maxComponentWidth: 2,
      maxComponentHeight: 3,
    }
    const currentSettings = { ...settingsAfter, ...edit }
    const restored = restoreHistoryEntry(
      { ...original, settingsAfter },
      currentSettings,
      '',
    )
    expect(restored.settings).toBe(currentSettings)
    expect(restored.design).toBe(original.design)
    expect(restored.dirty).toBe(true)
  })

  it('retains later color rule edits rather than restoring pre-rotation settings', () => {
    const original = rectangularUndoPoint()
    const settingsAfter = {
      ...original.settings,
      width: 4,
      height: 6,
      maxComponentWidth: 2,
      maxComponentHeight: 3,
    }
    const currentSettings = structuredClone(settingsAfter)
    currentSettings.colorRules.white.min = 90
    const restored = restoreHistoryEntry(
      { ...original, settingsAfter },
      currentSettings,
      '',
    )
    expect(restored.settings).toBe(currentSettings)
    expect(restored.settings.colorRules.white.min).toBe(90)
    expect(restored.dirty).toBe(true)
  })

  it('restores rotation-owned dimensions while preserving a later seed draft', () => {
    const original = rectangularUndoPoint()
    const settingsAfter = {
      ...original.settings,
      width: 4,
      height: 6,
      maxComponentWidth: 2,
      maxComponentHeight: 3,
    }
    const restored = restoreHistoryEntry(
      { ...original, settingsAfter },
      settingsAfter,
      'next-seed',
    )
    expect(restored.settings).toBe(original.settings)
    expect(restored.dirty).toBe(true)
    expect(
      hasPendingChanges(restored.appliedInputs, restored.settings, ''),
    ).toBe(false)
  })

  it('restores orientation settings through consecutive rotation undo points', () => {
    const original = rectangularUndoPoint()
    const settingsAfter = {
      ...original.settings,
      width: 4,
      height: 6,
      maxComponentWidth: 2,
      maxComponentHeight: 3,
    }
    const first = { ...original, settingsAfter }
    const second: HistoryEntry = {
      ...original,
      edited: true,
      settings: settingsAfter,
      settingsAfter: original.settings,
      appliedInputs: { settings: settingsAfter, seedInput: '' },
      design: {
        ...original.design,
        width: 4,
        height: 6,
        maxComponentWidth: 2,
        maxComponentHeight: 3,
        components: [
          { id: 'a', x: 2, y: 0, width: 2, height: 3, color: 'white' },
          { id: 'b', x: 2, y: 3, width: 2, height: 3, color: 'white' },
          { id: 'c', x: 0, y: 0, width: 2, height: 3, color: 'white' },
          { id: 'd', x: 0, y: 3, width: 2, height: 3, color: 'white' },
        ],
      },
    }
    const once = restoreHistoryEntry(second, original.settings, '')
    expect(once.settings).toBe(settingsAfter)
    expect(once.design).toBe(second.design)
    expect(once.edited).toBe(true)
    expect(once.dirty).toBe(false)
    const twice = restoreHistoryEntry(first, once.settings, '')
    expect(twice.settings).toBe(original.settings)
    expect(twice.design).toBe(original.design)
    expect(twice.edited).toBe(false)
    expect(twice.dirty).toBe(false)
  })

  it('retains invalid pending input edits across rotation undo', () => {
    const original = rectangularUndoPoint()
    const appliedInputs = getAppliedInputs(original)
    const pendingSettings = { ...original.settings, width: 0 }
    const settingsAfter = {
      ...pendingSettings,
      width: 4,
      height: 0,
      maxComponentWidth: 2,
      maxComponentHeight: 3,
    }
    const restored = restoreHistoryEntry(
      {
        ...original,
        dirty: true,
        settings: pendingSettings,
        appliedInputs,
        settingsAfter,
      },
      settingsAfter,
      '',
    )
    expect(restored.settings).toBe(pendingSettings)
    expect(restored.appliedInputs).toBe(appliedInputs)
    expect(restored.dirty).toBe(true)
  })

  it('preserves current settings for undo points without action-owned settings', () => {
    const original = rectangularUndoPoint()
    const currentSettings = { ...original.settings, height: 8 }
    const restored = restoreHistoryEntry(original, currentSettings, '')
    expect(restored.settings).toBe(currentSettings)
    expect(restored.dirty).toBe(true)
  })

  it('retains only the newest twenty undo points without changing the old stack', () => {
    let history: HistoryEntry[] = []
    for (let index = 0; index < 20; index++) {
      history = appendHistory(history, {
        ...undoPoint(),
        seedInput: String(index),
      })
    }
    const previousHistory = [...history]
    const next = appendHistory(history, { ...undoPoint(), seedInput: '20' })
    expect(next).toHaveLength(20)
    expect(next.map(({ seedInput }) => seedInput)).toEqual(
      Array.from({ length: 20 }, (_, index) => String(index + 1)),
    )
    expect(history).toEqual(previousHistory)
    expect(history[0].seedInput).toBe('0')
  })
})
