import { generateDesign, validateSettings } from './generator'
import {
  hasPendingChanges,
  restoreTextureSetting,
  type AppliedInputs,
} from './editorHistory'
import {
  getComponentLimits,
  isValidComponentLimit,
  MAX_COMPONENT_DIMENSION,
} from './componentLimits'
import { isValidGridDimension } from './gridLimits'
import {
  EMPTY_COLOR_KIT,
  getKitSize,
  isColorKitDraft,
  isKitDraft,
  KIT_SIZES,
  kitMatches,
  kitTotals,
  type ColorKit,
} from './kit'
import { MAX_SEED_LENGTH, newSeed } from './seeds'
import { readFiniteAreaRules } from './areaRules'
import { isValidTextureRotation } from './textureOrientation'
import {
  COLORS,
  TEXTURES,
  DEFAULT_SETTINGS,
  DEFAULT_TEXTURE_RULES,
  type ColorId,
  type Design,
  type GenerationMode,
  type GeneratorSettings,
  type WallComponent,
  type TextureId,
} from './types'

export const STORAGE_KEY = 'worby-generator-v1'
const STORAGE_VERSION = 2
const MAX_RECORD_BYTES = 128 * 1024
const COMPONENT_ID = /^[A-Za-z0-9_-]{1,80}$/
const COLOR_IDS = COLORS.map(({ id }) => id)
const TEXTURE_IDS = TEXTURES.map(({ id }) => id)
const defaultComponentLimits = getComponentLimits({})

export interface SavedState {
  settings: GeneratorSettings
  design: Design
  seedInput: string
  showGrid: boolean
  dirty: boolean
  edited: boolean
  appliedInputs?: AppliedInputs | null
}

type StorageReader = Pick<Storage, 'getItem'>
type StorageWriter = Pick<Storage, 'setItem'>

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isSeedText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_SEED_LENGTH
}

function readMode(value: unknown): GenerationMode | null {
  if (value === undefined) return 'balanced'
  return value === 'balanced' || value === 'mondrian' || value === 'kit'
    ? value
    : null
}

function readAdjacencySettings(
  value: Record<string, unknown>,
): Pick<
  GeneratorSettings,
  'avoidAdjacentColors' | 'avoidAdjacentTextures'
> | null {
  const avoidAdjacentColors =
    value.avoidAdjacentColors === undefined ? true : value.avoidAdjacentColors
  const avoidAdjacentTextures =
    value.avoidAdjacentTextures === undefined
      ? false
      : value.avoidAdjacentTextures
  return typeof avoidAdjacentColors === 'boolean' &&
    typeof avoidAdjacentTextures === 'boolean'
    ? { avoidAdjacentColors, avoidAdjacentTextures }
    : null
}

function readTextureRules(value: unknown) {
  return value === undefined
    ? structuredClone(DEFAULT_TEXTURE_RULES)
    : readFiniteAreaRules(value, TEXTURE_IDS)
}

function readComponentLimits(value: Record<string, unknown>): {
  maxComponentWidth: number
  maxComponentHeight: number
} | null {
  const maxComponentWidth =
    value.maxComponentWidth === undefined
      ? defaultComponentLimits.maxWidth
      : value.maxComponentWidth
  const maxComponentHeight =
    value.maxComponentHeight === undefined
      ? defaultComponentLimits.maxHeight
      : value.maxComponentHeight
  if (!isFiniteNumber(maxComponentWidth) || !isFiniteNumber(maxComponentHeight))
    return null
  return { maxComponentWidth, maxComponentHeight }
}

/** The earlier size controls permitted whole-unit limits through twenty. */
function capLegacyLimit(value: number): number {
  return isValidGridDimension(value)
    ? Math.min(value, MAX_COMPONENT_DIMENSION)
    : value
}

function subdivideLegacyComponents(
  components: WallComponent[],
  maxWidth: number,
  maxHeight: number,
): WallComponent[] {
  if (
    components.every(
      (component) =>
        component.width <= maxWidth && component.height <= maxHeight,
    )
  )
    return components

  const resized: WallComponent[] = []
  for (const component of components) {
    for (let dy = 0; dy < component.height; dy += maxHeight) {
      for (let dx = 0; dx < component.width; dx += maxWidth) {
        resized.push({
          ...component,
          id: `component-${resized.length + 1}`,
          x: component.x + dx,
          y: component.y + dy,
          width: Math.min(maxWidth, component.width - dx),
          height: Math.min(maxHeight, component.height - dy),
        })
      }
    }
  }
  return resized
}

function readKit(value: unknown, design: Design): ColorKit | undefined {
  if (isColorKitDraft(value)) return value
  if (!isKitDraft(value)) return undefined

  // Older drafts only specified sizes. Recover colors from matching pieces
  // on the canvas and keep any unplaced quantities in the white inventory.
  const kit = structuredClone(EMPTY_COLOR_KIT)
  const remaining = { ...value }
  for (const { width, height, color } of design.components) {
    const size = getKitSize(width, height)
    if (size && remaining[size.id] >= 1) {
      kit[color][size.id]++
      remaining[size.id]--
    }
  }
  for (const { id } of KIT_SIZES) kit.white[id] += remaining[id]
  return kit
}

function readSettings(
  value: unknown,
  migrateLegacyLimits: boolean,
  design: Design,
): GeneratorSettings | null {
  if (!isRecord(value)) return null
  const { width, height, seed, colorRules } = value
  const mode = readMode(value.mode)
  // An invalid, inactive inventory must not prevent saving another mode.
  const kit = readKit(value.kit, design)
  const texturesEnabled =
    value.texturesEnabled === undefined ? false : value.texturesEnabled
  const adjacencySettings = readAdjacencySettings(value)
  const textureRules = readTextureRules(value.textureRules)
  const componentLimits = readComponentLimits(value)
  const rules = readFiniteAreaRules(colorRules, COLOR_IDS)
  if (
    !isFiniteNumber(width) ||
    !isFiniteNumber(height) ||
    !isSeedText(seed) ||
    !rules ||
    !mode ||
    (mode === 'kit' && kit === undefined) ||
    typeof texturesEnabled !== 'boolean' ||
    !adjacencySettings ||
    !textureRules ||
    !componentLimits
  )
    return null

  // Preserve finite, unfinished edits; semantic validation belongs to Generate.
  return {
    width,
    height,
    mode,
    ...(kit !== undefined && { kit }),
    seed,
    colorRules: rules,
    texturesEnabled,
    textureRules,
    ...adjacencySettings,
    maxComponentWidth: migrateLegacyLimits
      ? capLegacyLimit(componentLimits.maxComponentWidth)
      : componentLimits.maxComponentWidth,
    maxComponentHeight: migrateLegacyLimits
      ? capLegacyLimit(componentLimits.maxComponentHeight)
      : componentLimits.maxComponentHeight,
  }
}

function readDesign(
  value: unknown,
  migrateLegacyLimits: boolean,
): Design | null {
  if (!isRecord(value)) return null
  const { width, height, seed } = value
  const mode = readMode(value.mode)
  const texturesEnabled =
    value.texturesEnabled === undefined ? false : value.texturesEnabled
  const adjacencySettings = readAdjacencySettings(value)
  const textureRules = readTextureRules(value.textureRules)
  const componentLimits = readComponentLimits(value)
  const isAppliedLimit = migrateLegacyLimits
    ? isValidGridDimension
    : isValidComponentLimit
  if (
    !isValidGridDimension(width) ||
    !isValidGridDimension(height) ||
    !isSeedText(seed) ||
    !mode ||
    typeof texturesEnabled !== 'boolean' ||
    !adjacencySettings ||
    !textureRules ||
    !componentLimits ||
    !isAppliedLimit(componentLimits.maxComponentWidth) ||
    !isAppliedLimit(componentLimits.maxComponentHeight) ||
    !Array.isArray(value.components) ||
    value.components.length > width * height
  )
    return null

  const occupied = new Set<number>()
  const ids = new Set<string>()
  const components: WallComponent[] = []
  for (const component of value.components) {
    if (!isRecord(component)) return null
    const {
      id,
      x,
      y,
      width: panelWidth,
      height: panelHeight,
      color,
    } = component
    const texture =
      component.texture === undefined ? 'smooth' : component.texture
    const { textureRotation, textureMirrored } = component
    if (
      typeof id !== 'string' ||
      !COMPONENT_ID.test(id) ||
      ids.has(id) ||
      !isFiniteNumber(x) ||
      !Number.isInteger(x) ||
      !isFiniteNumber(y) ||
      !Number.isInteger(y) ||
      !isValidGridDimension(panelWidth) ||
      !isValidGridDimension(panelHeight) ||
      (mode === 'kit' && !getKitSize(panelWidth, panelHeight)) ||
      panelWidth > componentLimits.maxComponentWidth ||
      panelHeight > componentLimits.maxComponentHeight ||
      x < 0 ||
      y < 0 ||
      x + panelWidth > width ||
      y + panelHeight > height ||
      !COLORS.some(({ id: colorId }) => colorId === color) ||
      !TEXTURES.some(({ id: textureId }) => textureId === texture) ||
      (!texturesEnabled && texture !== 'smooth') ||
      (textureRotation !== undefined &&
        !isValidTextureRotation(textureRotation)) ||
      (textureMirrored !== undefined && typeof textureMirrored !== 'boolean')
    )
      return null

    ids.add(id)
    for (let row = y; row < y + panelHeight; row++) {
      for (let column = x; column < x + panelWidth; column++) {
        const cell = row * width + column
        if (occupied.has(cell)) return null
        occupied.add(cell)
      }
    }
    components.push({
      id,
      x,
      y,
      width: panelWidth,
      height: panelHeight,
      color: color as ColorId,
      texture: texture as TextureId,
      ...(textureRotation === undefined ? {} : { textureRotation }),
      ...(textureMirrored === undefined ? {} : { textureMirrored }),
    })
  }
  if (occupied.size !== width * height) return null
  const maxComponentWidth = Math.min(
    componentLimits.maxComponentWidth,
    MAX_COMPONENT_DIMENSION,
  )
  const maxComponentHeight = Math.min(
    componentLimits.maxComponentHeight,
    MAX_COMPONENT_DIMENSION,
  )
  return {
    width,
    height,
    seed,
    mode,
    maxComponentWidth,
    maxComponentHeight,
    texturesEnabled,
    textureRules,
    ...adjacencySettings,
    components: migrateLegacyLimits
      ? subdivideLegacyComponents(
          components,
          maxComponentWidth,
          maxComponentHeight,
        )
      : components,
  }
}

/** Only a matching inventory can describe an applied Kit, even after rotation. */
function matchesTileRules(
  settings: GeneratorSettings,
  design: Design,
  edited: boolean,
): boolean {
  if (settings.mode !== design.mode) return false
  if (settings.mode !== 'kit')
    return (
      settings.maxComponentWidth === design.maxComponentWidth &&
      settings.maxComponentHeight === design.maxComponentHeight
    )
  if (!settings.kit) return false
  if (!edited) return kitMatches(settings.kit, design.components)

  // Manual edits can change a tile's color but never its size.
  const remaining = kitTotals(settings.kit)
  for (const { width, height } of design.components) {
    const size = getKitSize(width, height)
    if (!size || --remaining[size.id] < 0) return false
  }
  return KIT_SIZES.every(({ id }) => remaining[id] === 0)
}

function readAppliedInputs(
  value: unknown,
  design: Design,
  edited: boolean,
): AppliedInputs | null {
  if (!isRecord(value) || !isSeedText(value.seedInput)) return null
  const settings = readSettings(value.settings, false, design)
  if (
    !settings ||
    settings.seed !== design.seed ||
    settings.width !== design.width ||
    settings.height !== design.height ||
    !matchesTileRules(settings, design, edited) ||
    validateSettings(settings).length > 0
  )
    return null
  return { settings, seedInput: value.seedInput }
}

function legacyInputsAreDirty(
  settings: GeneratorSettings,
  design: Design,
  edited: boolean,
): boolean {
  const settingTextures = settings.textureRules ?? DEFAULT_TEXTURE_RULES
  const designTextures = design.textureRules ?? DEFAULT_TEXTURE_RULES
  return (
    settings.width !== design.width ||
    settings.height !== design.height ||
    !matchesTileRules(settings, design, edited) ||
    settings.texturesEnabled !== design.texturesEnabled ||
    settings.avoidAdjacentColors !== design.avoidAdjacentColors ||
    settings.avoidAdjacentTextures !== design.avoidAdjacentTextures ||
    TEXTURES.some(
      ({ id }) =>
        settingTextures[id].min !== designTextures[id].min ||
        settingTextures[id].max !== designTextures[id].max,
    ) ||
    validateSettings(settings).length > 0
  )
}

function readState(value: unknown): SavedState | null {
  if (!isRecord(value)) return null
  const migrateLegacyLimits = value.version === undefined
  if (!migrateLegacyLimits && value.version !== STORAGE_VERSION) return null
  const design = readDesign(value.design, migrateLegacyLimits)
  if (!design) return null
  const settings = readSettings(value.settings, migrateLegacyLimits, design)
  const seedInput = value.seedInput ?? ''
  if (!settings || !isSeedText(seedInput)) return null
  const edited = value.edited === true
  const restoredSettings = migrateLegacyLimits
    ? restoreTextureSetting(settings, design)
    : settings
  const appliedInputs =
    migrateLegacyLimits || value.appliedInputs === undefined
      ? undefined
      : readAppliedInputs(value.appliedInputs, design, edited)
  return {
    design,
    settings: restoredSettings,
    seedInput,
    showGrid: value.showGrid !== false,
    dirty:
      appliedInputs === undefined
        ? value.dirty === true || legacyInputsAreDirty(settings, design, edited)
        : hasPendingChanges(appliedInputs, restoredSettings, seedInput),
    edited,
    ...(appliedInputs === undefined ? {} : { appliedInputs }),
  }
}

function isWithinSizeLimit(record: string): boolean {
  return (
    record.length <= MAX_RECORD_BYTES &&
    new TextEncoder().encode(record).byteLength <= MAX_RECORD_BYTES
  )
}

function defaultState(): SavedState {
  const settings = structuredClone(DEFAULT_SETTINGS)
  settings.seed = newSeed()
  const { design } = generateDesign(settings)
  if (!design) throw new Error('The default wall could not be generated.')
  return {
    settings,
    design,
    seedInput: '',
    showGrid: true,
    dirty: false,
    edited: false,
  }
}

/** Local storage is untrusted and optional; only restore known, bounded fields. */
export function loadState(storage?: StorageReader): SavedState {
  try {
    const record = (storage ?? localStorage).getItem(STORAGE_KEY)
    if (record && isWithinSizeLimit(record)) {
      const state = readState(JSON.parse(record))
      if (state) return state
    }
  } catch {
    // Malformed, outdated, or blocked storage starts a fresh composition.
  }
  return defaultState()
}

export function saveState(state: SavedState, storage?: StorageWriter): void {
  try {
    const safeState = readState({ ...state, version: STORAGE_VERSION })
    if (!safeState) return
    const record = JSON.stringify({ ...safeState, version: STORAGE_VERSION })
    if (isWithinSizeLimit(record))
      (storage ?? localStorage).setItem(STORAGE_KEY, record)
  } catch {
    // Quota and permission failures must not interrupt editing or export.
  }
}
