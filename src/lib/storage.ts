import { generateDesign, validateSettings } from './generator'
import {
  COLORS,
  DEFAULT_SETTINGS,
  type ColorId,
  type ColorRule,
  type Design,
  type GenerationMode,
  type GeneratorSettings,
  type WallComponent,
} from './types'

export const STORAGE_KEY = 'worby-generator-v1'
const MAX_RECORD_BYTES = 128 * 1024
const MAX_TEXT_LENGTH = 80
const componentId = /^[A-Za-z0-9_-]{1,80}$/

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

function readSettings(value: unknown): GeneratorSettings | null {
  if (!isRecord(value)) return null
  const { width, height, seed, colorRules } = value
  const mode = readMode(value.mode)
  if (
    !isFiniteNumber(width) ||
    !isFiniteNumber(height) ||
    !isShortText(seed) ||
    !isRecord(colorRules) ||
    !mode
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
  return { width, height, mode, seed, colorRules: rules }
}

function readDesign(value: unknown): Design | null {
  if (!isRecord(value)) return null
  const { width, height, seed } = value
  const mode = readMode(value.mode)
  if (
    !isGridDimension(width) ||
    !isGridDimension(height) ||
    !isShortText(seed) ||
    !mode ||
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
      panelWidth > 4 ||
      panelHeight > 4 ||
      x < 0 ||
      y < 0 ||
      x + panelWidth > width ||
      y + panelHeight > height ||
      !COLORS.some(({ id: colorId }) => colorId === color)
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
    })
  }
  if (occupied.size !== width * height) return null
  return { width, height, seed, mode, components }
}

function readState(value: unknown): SavedState | null {
  if (!isRecord(value)) return null
  const design = readDesign(value.design)
  const settings = readSettings(value.settings)
  const seedInput = value.seedInput ?? ''
  if (!design || !settings || !isShortText(seedInput)) return null
  return {
    design,
    settings,
    seedInput,
    showGrid: value.showGrid !== false,
    dirty:
      value.dirty === true ||
      settings.width !== design.width ||
      settings.height !== design.height ||
      settings.mode !== design.mode ||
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
