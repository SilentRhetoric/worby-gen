import {
  hasValidAreaRules,
  isValidAreaRule,
  readFiniteAreaRules,
  roundAreaRules,
} from './areaRules'
import { isValidGrid, MAX_GRID_DIMENSION } from './gridLimits'
import { MAX_SEED_LENGTH } from './seeds'
import { improveComposition } from './composition'
import {
  assignTextureAreas,
  getTextureUnitBounds,
  validateTextureSettings,
} from './textureAllocation'
import {
  getComponentLimits,
  isValidComponentLimit,
  MAX_COMPONENT_DIMENSION,
} from './componentLimits'
import { generateMondrianComponents } from './mondrian'
import { kitArea, kitTotals, MAX_KIT_DIMENSION, validateKit } from './kit'
import { packKit } from './kitPacking'
import { assignKitAreas } from './kitAllocation'
import { assignKitColors } from './kitColors'
import {
  COLORS,
  DEFAULT_TEXTURE_RULES,
  TEXTURES,
  type ColorId,
  type Design,
  type GenerationResult,
  type GeneratorSettings,
  type WallComponent,
} from './types'

const COLOR_IDS = COLORS.map(({ id }) => id)
const TEXTURE_IDS = TEXTURES.map(({ id }) => id)

export { isValidGrid } from './gridLimits'
export { isValidAreaRule as isValidColorRule } from './areaRules'

/** Aggregate feasibility is checked separately after whole-unit rounding. */
export function isValidColorRules(
  value: unknown,
): value is GeneratorSettings['colorRules'] {
  return hasValidAreaRules(value, COLOR_IDS)
}

function emptyAreas(): Record<ColorId, number> {
  return { white: 0, black: 0, red: 0, blue: 0, yellow: 0 }
}

/** Counts unit cells, rather than the number of printable components. */
export function getColorAreas(design: Design): Record<ColorId, number> {
  const areas = emptyAreas()
  for (const component of design.components)
    areas[component.color] += component.width * component.height
  return areas
}

/** Incomplete numeric input returns zero bounds; validateSettings reports it. */
export function getColorUnitBounds(
  settings: GeneratorSettings,
): Record<ColorId, [number, number]> {
  if (!settings || !isValidGrid(settings.width, settings.height))
    return roundAreaRules(COLOR_IDS, 0)
  if (settings.mode === 'kit') {
    const bounds = roundAreaRules(COLOR_IDS, 0)
    const { width, height, kit } = settings
    if (!kit || validateKit(width, height, kit)) return bounds
    for (const id of COLOR_IDS) {
      const units = kitArea(kit[id])
      bounds[id] = [units, units]
    }
    return bounds
  }
  if (!isValidColorRules(settings.colorRules))
    return roundAreaRules(COLOR_IDS, 0)
  return roundAreaRules(
    COLOR_IDS,
    settings.width * settings.height,
    settings.colorRules,
  )
}

export function getColorCellBounds(
  settings: GeneratorSettings,
  color: ColorId,
): [number, number] {
  return getColorUnitBounds(settings)[color]
}

export function validateSettings(settings: GeneratorSettings): string[] {
  if (!settings || typeof settings !== 'object')
    return [
      'Generation settings are missing. Reset the generation rules and try again.',
    ]
  const errors: string[] = []
  if (
    settings.mode !== undefined &&
    settings.mode !== 'balanced' &&
    settings.mode !== 'mondrian' &&
    settings.mode !== 'kit'
  )
    errors.push('Choose Balanced, Mondrian or Kit generation mode.')
  if (
    settings.texturesEnabled !== undefined &&
    typeof settings.texturesEnabled !== 'boolean'
  )
    errors.push('Textures must be enabled or disabled.')
  if (
    settings.avoidAdjacentColors !== undefined &&
    typeof settings.avoidAdjacentColors !== 'boolean'
  )
    errors.push('Avoid matching color neighbors must be enabled or disabled.')
  if (
    settings.avoidAdjacentTextures !== undefined &&
    typeof settings.avoidAdjacentTextures !== 'boolean'
  )
    errors.push('Avoid matching texture neighbors must be enabled or disabled.')
  if (settings.texturesEnabled === true)
    errors.push(...validateTextureSettings(settings))
  if (typeof settings.seed !== 'string')
    errors.push(
      'The seed must be text. Clear the seed field to generate a new one.',
    )
  else if (settings.seed.length > MAX_SEED_LENGTH)
    errors.push(
      `The seed must contain no more than ${MAX_SEED_LENGTH} characters.`,
    )
  if (!isValidGrid(settings.width, settings.height)) {
    errors.push(
      `Grid width and height must be whole numbers between 1 and ${MAX_GRID_DIMENSION}.`,
    )
  }
  if (settings.mode === 'kit') {
    const error = validateKit(settings.width, settings.height, settings.kit)
    if (error) errors.push(error)
    return errors
  }
  const { maxWidth, maxHeight } = getComponentLimits(settings)
  if (!isValidComponentLimit(maxWidth) || !isValidComponentLimit(maxHeight)) {
    errors.push(
      `Maximum component width and height must be whole numbers between 1 and ${MAX_COMPONENT_DIMENSION}.`,
    )
  }
  const rules = settings.colorRules
  const hasRuleMap = rules && typeof rules === 'object' && !Array.isArray(rules)
  for (const { id, name } of COLORS) {
    const rule = hasRuleMap && Object.hasOwn(rules, id) ? rules[id] : undefined
    if (!isValidAreaRule(rule)) {
      errors.push(
        `${name} needs a minimum and maximum between 0% and 100%, with minimum ≤ maximum.`,
      )
    }
  }
  if (errors.length) return errors

  const area = settings.width * settings.height
  const unitBounds = getColorUnitBounds(settings)
  const positiveMinimumCount = COLORS.filter(
    ({ id }) => settings.colorRules[id].min > 0,
  ).length
  let totalMinimum = 0
  let totalMaximum = 0
  for (const { id } of COLORS) {
    const [minimum, maximum] = unitBounds[id]
    totalMinimum += minimum
    totalMaximum += maximum
  }
  if (positiveMinimumCount > area)
    errors.push(
      `The ${positiveMinimumCount} colors with positive minimums need at least ${positiveMinimumCount} units, but the grid has ${area} units. Set a minimum to 0% or increase the grid.`,
    )
  else if (totalMinimum > area)
    errors.push(
      `The rounded color minimums require ${totalMinimum} units, but the grid has ${area} units. Lower a minimum or increase the grid.`,
    )
  if (totalMaximum < area)
    errors.push(
      `The rounded color maximums allow only ${totalMaximum} units, but the grid has ${area} units. Raise a maximum to fill the grid.`,
    )
  return errors
}

function randomFromSeed(seed: string): () => number {
  let state = 2166136261
  for (let index = 0; index < seed.length; index++)
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function allocateCells(
  settings: GeneratorSettings,
  random: () => number,
): Record<ColorId, number> {
  const areas = emptyAreas()
  const capacity = emptyAreas()
  const unitBounds = getColorUnitBounds(settings)
  let remaining = settings.width * settings.height
  for (const color of COLOR_IDS) {
    const [minimum, maximum] = unitBounds[color]
    areas[color] = minimum
    capacity[color] = maximum - minimum
    remaining -= minimum
  }
  // Sampling each available slot gives every feasible cell a place, without relaxing a rule.
  while (remaining > 0) {
    const totalCapacity = COLOR_IDS.reduce(
      (total, color) => total + capacity[color],
      0,
    )
    let pick = random() * totalCapacity
    for (const color of COLOR_IDS) {
      pick -= capacity[color]
      if (pick < 0) {
        areas[color]++
        capacity[color]--
        remaining--
        break
      }
    }
  }
  return areas
}

/** Place a complete tiling without relaxing the preallocated color budgets. */
function packComponents(
  width: number,
  height: number,
  targets: Record<ColorId, number>,
  random: () => number,
  componentMaxWidth: number,
  componentMaxHeight: number,
  avoidAdjacentColors: boolean,
): WallComponent[] {
  const remaining = { ...targets }
  const totalArea = width * height
  const grid = new Uint8Array(totalArea)
  const maxWidth = Math.min(width, componentMaxWidth)
  const maxHeight = Math.min(height, componentMaxHeight)
  const components: WallComponent[] = []
  const scanColumns = random() < 0.5
  // Occupancy only grows, so the first free cell never moves back in scan order.
  const gridIndex = scanColumns
    ? (offset: number) =>
        (offset % height) * width + Math.floor(offset / height)
    : (offset: number) => offset
  const contacts = new Uint8Array(COLOR_IDS.length)
  const contact = (index: number) => {
    const colorIndex = grid[index] - 1
    if (colorIndex >= 0) contacts[colorIndex]++
  }
  let cursor = 0
  let cellsLeft = totalArea

  while (cellsLeft > 0) {
    let anchor = gridIndex(cursor)
    while (grid[anchor]) anchor = gridIndex(++cursor)
    const x = anchor % width
    const y = Math.floor(anchor / width)
    let availableWidth = Math.min(maxWidth, width - x)
    let chosen: Omit<WallComponent, 'id'> | undefined
    let totalWeight = 0
    for (let h = 1; h <= maxHeight && y + h <= height; h++) {
      let rowWidth = 0
      while (
        rowWidth < availableWidth &&
        !grid[(y + h - 1) * width + x + rowWidth]
      )
        rowWidth++
      availableWidth = Math.min(availableWidth, rowWidth)
      if (!availableWidth) break
      for (let w = 1; w <= availableWidth; w++) {
        const area = w * h
        const compactness = Math.sqrt(Math.min(w, h) / Math.max(w, h))
        let contactCount = 0
        if (avoidAdjacentColors) {
          // Include neighbors below or to the right of a partially filled gap.
          contacts.fill(0)
          for (let dx = 0; dx < w; dx++) {
            if (y > 0) contact((y - 1) * width + x + dx)
            if (y + h < height) contact((y + h) * width + x + dx)
          }
          for (let dy = 0; dy < h; dy++) {
            if (x > 0) contact((y + dy) * width + x - 1)
            if (x + w < width) contact((y + dy) * width + x + w)
          }
          contactCount = contacts.reduce((sum, count) => sum + count, 0)
        }
        for (let colorIndex = 0; colorIndex < COLOR_IDS.length; colorIndex++) {
          const color = COLOR_IDS[colorIndex]
          if (remaining[color] < area) continue
          const separation = avoidAdjacentColors
            ? Math.exp((-3 * contacts[colorIndex]) / Math.max(1, contactCount))
            : 1
          // Spend each color through the composition, rather than exhausting
          // the accents first and leaving the dominant color in one corner.
          const spent = targets[color] - remaining[color] + area
          const expected =
            (targets[color] * (totalArea - cellsLeft + area)) / totalArea
          const paceError =
            (spent - expected) / Math.max(4, targets[color] * 0.5)
          const pacing = avoidAdjacentColors
            ? Math.exp(-1.1 * Math.max(-2, Math.min(2, paceError)))
            : 1
          const availability = (remaining[color] / cellsLeft) ** 0.7
          const weight =
            area ** 1.8 * compactness * availability * separation * pacing
          totalWeight += weight
          if (random() * totalWeight < weight)
            chosen = { x, y, width: w, height: h, color }
        }
      }
    }
    // Every nonempty budget permits the 1×1 candidate, so valid inputs finish.
    if (!chosen)
      throw new Error('Unable to fill the grid with printable components.')
    components.push({ ...chosen, id: `component-${components.length + 1}` })
    const colorIndex = COLOR_IDS.indexOf(chosen.color) + 1
    for (let dy = 0; dy < chosen.height; dy++) {
      for (let dx = 0; dx < chosen.width; dx++)
        grid[(y + dy) * width + x + dx] = colorIndex
    }
    remaining[chosen.color] -= chosen.width * chosen.height
    cellsLeft -= chosen.width * chosen.height
  }
  return components
}

/** Balanced and Mondrian can cut tiles to spend a preallocated color budget. */
function composeByColor(
  settings: GeneratorSettings,
  random: () => number,
): WallComponent[] {
  const targets = allocateCells(settings, random)
  const { width, height } = settings
  if (settings.mode === 'mondrian')
    return generateMondrianComponents(width, height, targets, random, settings)

  const { maxWidth, maxHeight } = getComponentLimits(settings)
  const avoidAdjacentColors = settings.avoidAdjacentColors ?? true
  const activeColors = COLOR_IDS.filter((color) => targets[color] > 0).length
  const attempts =
    !avoidAdjacentColors || activeColors <= 1
      ? 1
      : width * height <= 25
        ? 6
        : 14
  let best: WallComponent[] = []
  let bestScore = Infinity
  for (let attempt = 0; attempt < attempts; attempt++) {
    const components = packComponents(
      width,
      height,
      targets,
      random,
      maxWidth,
      maxHeight,
      avoidAdjacentColors,
    )
    const score =
      !avoidAdjacentColors || activeColors <= 1
        ? 0
        : improveComposition(width, height, components, random)
    if (score < bestScore) {
      best = components
      bestScore = score
    }
  }
  return best
}

export function generateDesign(settings: GeneratorSettings): GenerationResult {
  const errors = validateSettings(settings)
  if (errors.length) return { error: errors.join(' '), warnings: [] }

  const {
    width,
    height,
    mode = 'balanced',
    texturesEnabled = false,
    avoidAdjacentColors = true,
    avoidAdjacentTextures = false,
  } = settings
  const { maxWidth, maxHeight } =
    mode === 'kit'
      ? { maxWidth: MAX_KIT_DIMENSION, maxHeight: MAX_KIT_DIMENSION }
      : getComponentLimits(settings)
  const random = randomFromSeed(settings.seed)
  // Keep the texture stream separate so adding surfaces never changes the
  // composition, color quotas, or legacy seed output.
  const textureRandom = randomFromSeed(`textures:${settings.seed}`)
  const warnings: string[] = []
  let components: WallComponent[]
  if (mode === 'kit') {
    const kit = settings.kit!
    const tiles = packKit(width, height, kitTotals(kit), random)
    if (tiles === 'impossible')
      return {
        error:
          'The kit covers the right area, but the tiles cannot fit together on this canvas. Change the counts or canvas dimensions.',
        warnings,
      }
    if (tiles === 'limit')
      return {
        error:
          'The search reached its limit without finding a layout for this kit. Try another seed or change the tile counts.',
        warnings,
      }
    const colors = assignKitColors(tiles, kit, random, avoidAdjacentColors)
    const textures = texturesEnabled
      ? assignKitAreas(
          tiles,
          TEXTURE_IDS,
          getTextureUnitBounds(settings),
          textureRandom,
          avoidAdjacentTextures,
        )
      : undefined
    components = tiles.map((tile, index) => ({
      ...tile,
      id: `component-${index + 1}`,
      color: colors[index],
      texture: textures?.values[index] ?? 'smooth',
    }))
    if (textures?.met === false)
      warnings.push(
        'All kit tiles were used. Some texture areas fall outside your limits because tiles stay whole.',
      )
  } else {
    const layout = composeByColor(settings, random)
    components = texturesEnabled
      ? assignTextureAreas(
          layout,
          settings,
          textureRandom,
          avoidAdjacentTextures,
        )
      : layout.map((component) => ({ ...component, texture: 'smooth' }))
  }
  const flipX = random() < 0.5
  const flipY = random() < 0.5
  return {
    design: {
      mode,
      width,
      height,
      maxComponentWidth: maxWidth,
      maxComponentHeight: maxHeight,
      texturesEnabled,
      avoidAdjacentColors,
      avoidAdjacentTextures,
      textureRules:
        readFiniteAreaRules(settings.textureRules, TEXTURE_IDS) ??
        structuredClone(DEFAULT_TEXTURE_RULES),
      components: components.map((component) => ({
        ...component,
        x: flipX ? width - component.x - component.width : component.x,
        y: flipY ? height - component.y - component.height : component.y,
      })),
      seed: settings.seed,
    },
    warnings,
  }
}
