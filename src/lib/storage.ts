import { generateDesign, validateSettings } from './generator'
import { restoreTextureSetting } from './editorHistory'
import { getComponentLimits, MAX_COMPONENT_DIMENSION } from './componentLimits'
import { newSeed } from './seeds'
import {
  COLORS,
  TEXTURES,
  DEFAULT_SETTINGS,
  DEFAULT_TEXTURE_RULES,
  type ColorId,
  type ColorRule,
  type Design,
  type GenerationMode,
  type GeneratorSettings,
  type WallComponent,
  type TextureId,
  type TextureRotation,
} from './types'

export const STORAGE_KEY = 'worby-generator-v1'
const MAX_RECORD_BYTES = 128 * 1024
const MAX_TEXT_LENGTH = 80
const componentId = /^[A-Za-z0-9_-]{1,80}$/
const defaultComponentLimits = getComponentLimits({})

export interface SavedState {
  settings: GeneratorSettings
  design: Design
  seedInput: string
  showGrid: boolean
  dirty: boolean
  edited: boolean
}

type StorageReader = Pick<Storage, 'getItem'>
type StorageWriter = Pick<Storage, 'setItem'>

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isGridDimension(value: unknown): value is number {
  return (
    isFiniteNumber(value) &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 20
  )
}

function isShortText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT_LENGTH
}

function readMode(value: unknown): GenerationMode | null {
  if (value === undefined) return 'balanced'
  return value === 'balanced' || value === 'mondrian' ? value : null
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

/** Preserve finite drafts while discarding unknown fields and unsafe values. */
function readTextureRules(value: unknown): Record<TextureId, ColorRule> | null {
  if (value === undefined) return structuredClone(DEFAULT_TEXTURE_RULES)
  if (!isRecord(value)) return null
  const rules = {} as Record<TextureId, ColorRule>
  for (const { id } of TEXTURES) {
    const rule = value[id]
    if (
      !isRecord(rule) ||
      !isFiniteNumber(rule.min) ||
      !isFiniteNumber(rule.max)
    )
      return null
    rules[id] = { min: rule.min, max: rule.max }
  }
  return rules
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
  return isGridDimension(value)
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

function readSettings(value: unknown): GeneratorSettings | null {
  if (!isRecord(value)) return null
  const { width, height, seed, colorRules } = value
  const mode = readMode(value.mode)
  const texturesEnabled =
    value.texturesEnabled === undefined ? false : value.texturesEnabled
  const adjacencySettings = readAdjacencySettings(value)
  const textureRules = readTextureRules(value.textureRules)
  const componentLimits = readComponentLimits(value)
  if (
    !isFiniteNumber(width) ||
    !isFiniteNumber(height) ||
    !isShortText(seed) ||
    !isRecord(colorRules) ||
    !mode ||
    typeof texturesEnabled !== 'boolean' ||
    !adjacencySettings ||
    !textureRules ||
    !componentLimits
  )
    return null

  const rules = {} as Record<ColorId, ColorRule>
  for (const { id } of COLORS) {
    const rule = colorRules[id]
    if (
      !isRecord(rule) ||
      !isFiniteNumber(rule.min) ||
      !isFiniteNumber(rule.max)
    ) {
      return null
    }
    rules[id] = { min: rule.min, max: rule.max }
  }
  // Preserve finite, unfinished edits; semantic validation belongs to Generate.
  return {
    width,
    height,
    mode,
    seed,
    colorRules: rules,
    texturesEnabled,
    textureRules,
    ...adjacencySettings,
    maxComponentWidth: capLegacyLimit(componentLimits.maxComponentWidth),
    maxComponentHeight: capLegacyLimit(componentLimits.maxComponentHeight),
  }
}

function readDesign(value: unknown): Design | null {
  if (!isRecord(value)) return null
  const { width, height, seed } = value
  const mode = readMode(value.mode)
  const texturesEnabled =
    value.texturesEnabled === undefined ? false : value.texturesEnabled
  const adjacencySettings = readAdjacencySettings(value)
  const textureRules = readTextureRules(value.textureRules)
  const componentLimits = readComponentLimits(value)
  if (
    !isGridDimension(width) ||
    !isGridDimension(height) ||
    !isShortText(seed) ||
    !mode ||
    typeof texturesEnabled !== 'boolean' ||
    !adjacencySettings ||
    !textureRules ||
    !componentLimits ||
    !isGridDimension(componentLimits.maxComponentWidth) ||
    !isGridDimension(componentLimits.maxComponentHeight) ||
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
      !componentId.test(id) ||
      ids.has(id) ||
      !isFiniteNumber(x) ||
      !Number.isInteger(x) ||
      !isFiniteNumber(y) ||
      !Number.isInteger(y) ||
      !isGridDimension(panelWidth) ||
      !isGridDimension(panelHeight) ||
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
        (typeof textureRotation !== 'number' ||
          ![0, 90, 180, 270].includes(textureRotation))) ||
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
      ...(textureRotation === undefined
        ? {}
        : { textureRotation: textureRotation as TextureRotation }),
      ...(textureMirrored === undefined ? {} : { textureMirrored }),
    })
  }
  if (occupied.size !== width * height) return null
  const maxComponentWidth = capLegacyLimit(componentLimits.maxComponentWidth)
  const maxComponentHeight = capLegacyLimit(componentLimits.maxComponentHeight)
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
    components: subdivideLegacyComponents(
      components,
      maxComponentWidth,
      maxComponentHeight,
    ),
  }
}

function readState(value: unknown): SavedState | null {
  if (!isRecord(value)) return null
  const design = readDesign(value.design)
  const settings = readSettings(value.settings)
  const seedInput = value.seedInput ?? ''
  if (!design || !settings || !isShortText(seedInput)) return null
  const settingTextures = settings.textureRules ?? DEFAULT_TEXTURE_RULES
  const designTextures = design.textureRules ?? DEFAULT_TEXTURE_RULES
  return {
    design,
    settings: restoreTextureSetting(settings, design),
    seedInput,
    showGrid: value.showGrid !== false,
    dirty:
      value.dirty === true ||
      settings.width !== design.width ||
      settings.height !== design.height ||
      settings.mode !== design.mode ||
      settings.texturesEnabled !== design.texturesEnabled ||
      settings.avoidAdjacentColors !== design.avoidAdjacentColors ||
      settings.avoidAdjacentTextures !== design.avoidAdjacentTextures ||
      TEXTURES.some(
        ({ id }) =>
          settingTextures[id].min !== designTextures[id].min ||
          settingTextures[id].max !== designTextures[id].max,
      ) ||
      settings.maxComponentWidth !== design.maxComponentWidth ||
      settings.maxComponentHeight !== design.maxComponentHeight ||
      validateSettings(settings).length > 0,
    edited: value.edited === true,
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
    const safeState = readState(state)
    if (!safeState) return
    const record = JSON.stringify(safeState)
    if (isWithinSizeLimit(record))
      (storage ?? localStorage).setItem(STORAGE_KEY, record)
  } catch {
    // Quota and permission failures must not interrupt editing or export.
  }
}
