import { describe, expect, it } from 'vitest'
import {
  appendHistory,
  getAppliedInputs,
  hasPendingChanges,
  restoreHistoryEntry,
  type HistoryEntry,
} from './editorHistory'
import { DEFAULT_SETTINGS, type GeneratorSettings } from './types'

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
      'generation mode',
      (settings: GeneratorSettings) => {
        settings.mode = 'mondrian'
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

  it.each([
    [
      'dimension',
      (settings: GeneratorSettings) => {
        settings.width = 18
      },
    ],
    [
      'mode',
      (settings: GeneratorSettings) => {
        settings.mode = 'mondrian'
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
