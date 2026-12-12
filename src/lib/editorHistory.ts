import {
  COLORS,
  DEFAULT_TEXTURE_RULES,
  TEXTURES,
  type Design,
  type GeneratorSettings,
} from './types'
import { getComponentLimits } from './componentLimits'
import { sameKit } from './kit'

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
  /** Settings changed by the action itself, such as a canvas rotation. */
  settingsAfter?: GeneratorSettings
}

function sameRules(
  a: GeneratorSettings,
  b: GeneratorSettings,
  includeInactiveRules = false,
): boolean {
  if ((includeInactiveRules || a.mode === 'kit') && !sameKit(a.kit, b.kit))
    return false
  if (includeInactiveRules || a.mode !== 'kit') {
    const aLimits = getComponentLimits(a)
    const bLimits = getComponentLimits(b)
    if (
      aLimits.maxWidth !== bLimits.maxWidth ||
      aLimits.maxHeight !== bLimits.maxHeight ||
      COLORS.some(
        ({ id }) =>
          a.colorRules[id].min !== b.colorRules[id].min ||
          a.colorRules[id].max !== b.colorRules[id].max,
      )
    )
      return false
  }
  const aTextures = a.textureRules ?? DEFAULT_TEXTURE_RULES
  const bTextures = b.textureRules ?? DEFAULT_TEXTURE_RULES
  return (
    a.width === b.width &&
    a.height === b.height &&
    (a.mode ?? 'balanced') === (b.mode ?? 'balanced') &&
    (a.texturesEnabled ?? false) === (b.texturesEnabled ?? false) &&
    (a.avoidAdjacentColors ?? true) === (b.avoidAdjacentColors ?? true) &&
    (a.avoidAdjacentTextures ?? false) === (b.avoidAdjacentTextures ?? false) &&
    TEXTURES.every(
      ({ id }) =>
        aTextures[id].min === bTextures[id].min &&
        aTextures[id].max === bTextures[id].max,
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

/** Restored texture data must keep its editor enabled; retain other pending rules. */
export function restoreTextureSetting(
  settings: GeneratorSettings,
  design: Design,
): GeneratorSettings {
  return design.texturesEnabled && !settings.texturesEnabled
    ? { ...settings, texturesEnabled: true }
    : settings
}

/** Undo restores action-owned settings unless the user has edited them since. */
export function restoreHistoryEntry(
  entry: HistoryEntry,
  settings: GeneratorSettings,
  seedInput: string,
): Pick<HistoryEntry, 'design' | 'edited' | 'dirty' | 'settings'> & {
  appliedInputs: AppliedInputs | null
} {
  const appliedInputs = getAppliedInputs(entry)
  const restoredSettings = restoreTextureSetting(
    entry.settingsAfter &&
      // Preserve later drafts even if the user has switched back to another mode.
      sameRules(entry.settingsAfter, settings, true) &&
      entry.settingsAfter.seed === settings.seed
      ? entry.settings
      : settings,
    entry.design,
  )
  return {
    design: entry.design,
    edited: entry.edited,
    settings: restoredSettings,
    dirty: hasPendingChanges(appliedInputs, restoredSettings, seedInput),
    appliedInputs,
  }
}
