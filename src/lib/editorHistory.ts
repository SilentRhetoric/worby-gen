import { COLORS, type Design, type GeneratorSettings } from './types'

export interface AppliedInputs {
  settings: GeneratorSettings
  seedInput: string
}

export interface HistoryEntry {
  design: Design
  edited: boolean
  dirty: boolean
  settings: GeneratorSettings
  seedInput: string
  appliedInputs?: AppliedInputs | null
}

function sameRules(a: GeneratorSettings, b: GeneratorSettings): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    (a.mode ?? 'balanced') === (b.mode ?? 'balanced') &&
    COLORS.every(
      ({ id }) =>
        a.colorRules[id].min === b.colorRules[id].min &&
        a.colorRules[id].max === b.colorRules[id].max,
    )
  )
}

/** Older pending records do not identify which rules produced their design. */
export function getAppliedInputs(entry: HistoryEntry): AppliedInputs | null {
  if (entry.appliedInputs !== undefined) return entry.appliedInputs
  return entry.dirty
    ? null
    : {
        settings: { ...entry.settings, seed: entry.design.seed },
        seedInput: entry.seedInput,
      }
}

export function hasPendingChanges(
  appliedInputs: AppliedInputs | null,
  settings: GeneratorSettings,
  seedInput: string,
): boolean {
  if (!appliedInputs) return true
  const currentSeed = seedInput.trim()
  const appliedSeed = appliedInputs.seedInput.trim()
  // Copying the current design's seed still describes the applied design.
  const seedMatches =
    currentSeed === appliedSeed ||
    (currentSeed !== '' && currentSeed === appliedInputs.settings.seed)
  return !sameRules(appliedInputs.settings, settings) || !seedMatches
}

/** Keep the most recent twenty undo points without mutating earlier state. */
export function appendHistory(
  history: readonly HistoryEntry[],
  entry: HistoryEntry,
): HistoryEntry[] {
  return [...history.slice(-19), entry]
}

/** Undo restores the design while retaining rules the user is still editing. */
export function restoreHistoryEntry(
  entry: HistoryEntry,
  settings: GeneratorSettings,
  seedInput: string,
): Pick<HistoryEntry, 'design' | 'edited' | 'dirty'> & {
  appliedInputs: AppliedInputs | null
} {
  const appliedInputs = getAppliedInputs(entry)
  return {
    design: entry.design,
    edited: entry.edited,
    dirty: hasPendingChanges(appliedInputs, settings, seedInput),
    appliedInputs,
  }
}
