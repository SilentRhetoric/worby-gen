import { improveComposition } from './composition'
import {
  assignTextureAreas,
  validateTextureSettings,
} from './textureAllocation'
import { getComponentLimits, isValidComponentLimit } from './componentLimits'
import { generateMondrianComponents } from './mondrian'
import {
  COLORS,
  DEFAULT_TEXTURE_RULES,
  type ColorId,
  type ColorRule,
  type Design,
  type GenerationResult,
  type GeneratorSettings,
  type WallComponent,
} from './types'

const COLOR_IDS = COLORS.map(({ id }) => id)

/** Shared by generation, editing, and persisted-state validation. */
export function isValidGrid(width: unknown, height: unknown): boolean {
  return [width, height].every(
    (dimension) =>
      typeof dimension === 'number' &&
      Number.isInteger(dimension) &&
      dimension >= 1 &&
      dimension <= 20,
  )
}

export function isValidColorRule(value: unknown): value is ColorRule {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const rule = value as Partial<ColorRule>
  return (
    typeof rule.min === 'number' &&
    typeof rule.max === 'number' &&
    Number.isFinite(rule.min) &&
    Number.isFinite(rule.max) &&
    rule.min >= 0 &&
    rule.max <= 100 &&
    rule.min <= rule.max
  )
}

/** Aggregate feasibility is checked separately after whole-unit rounding. */
export function isValidColorRules(
  value: unknown,
): value is GeneratorSettings['colorRules'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const rules = value as Partial<GeneratorSettings['colorRules']>
  return COLORS.every(({ id }) => isValidColorRule(rules[id]))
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

function emptyBounds(): Record<ColorId, [number, number]> {
  return {
    white: [0, 0],
    black: [0, 0],
    red: [0, 0],
    blue: [0, 0],
    yellow: [0, 0],
  }
}

/**
 * Convert all colors together: round up, then remove excess units from the
 * largest eligible count. Palette order breaks ties. Positive bounds stay at
 * least one; fixed rules stay fixed when their minimum is adjusted.
 * Incomplete numeric input returns zero bounds; validateSettings reports it.
 */
export function getColorUnitBounds(
  settings: GeneratorSettings,
): Record<ColorId, [number, number]> {
  const bounds = emptyBounds()
  if (
    !settings ||
    !isValidGrid(settings.width, settings.height) ||
    !isValidColorRules(settings.colorRules)
  )
    return bounds

  const area = settings.width * settings.height
  // Tolerance handles numerical noise at whole-unit boundaries, while the explicit
  // positive floor prevents even a very small positive percentage becoming zero.
  const roundUp = (percentage: number) =>
    percentage === 0
      ? 0
      : Math.max(1, Math.ceil((percentage * area) / 100 - 1e-9))
  for (const { id } of COLORS) {
    const { min, max } = settings.colorRules[id]
    bounds[id] = [roundUp(min), roundUp(max)]
  }

  function reduceLargest(bound: 0 | 1) {
    let total = COLORS.reduce((sum, { id }) => sum + bounds[id][bound], 0)
    while (total > area) {
      let largest: ColorId | undefined
      for (const { id } of COLORS) {
        const rule = settings.colorRules[id]
        const positiveFloor = rule[bound === 0 ? 'min' : 'max'] > 0 ? 1 : 0
        const floor =
          bound === 0 ? positiveFloor : Math.max(bounds[id][0], positiveFloor)
        if (
          bounds[id][bound] > floor &&
          (largest === undefined || bounds[id][bound] > bounds[largest][bound])
        )
          largest = id
      }
      // A tiny grid may not fit one unit per positive bound. Preserve those
      // bounds; minimum conflicts are explained by validateSettings.
      if (largest === undefined) break
      bounds[largest][bound]--
      if (
        bound === 0 &&
        settings.colorRules[largest].min === settings.colorRules[largest].max
      )
        bounds[largest][1]--
      total--
    }
  }

  reduceLargest(0)
  // Maximums totaling more than 100% express flexible ranges, so retain their
  // capacity rather than forcing every generated design to use the same mix.
  const maxPercentageTotal = COLORS.reduce(
    (sum, { id }) => sum + settings.colorRules[id].max,
    0,
  )
  if (maxPercentageTotal <= 100 + 1e-9) reduceLargest(1)
  return bounds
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
    settings.mode !== 'mondrian'
  )
    errors.push('Choose Balanced or Mondrian generation mode.')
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
  if (settings.texturesEnabled)
    errors.push(...validateTextureSettings(settings))
  if (typeof settings.seed !== 'string')
    errors.push(
      'The seed must be text. Clear the seed field to generate a new one.',
    )
  if (!isValidGrid(settings.width, settings.height)) {
    errors.push('Grid width and height must be whole numbers between 1 and 20.')
  }
  const { maxWidth, maxHeight } = getComponentLimits(settings)
  if (!isValidComponentLimit(maxWidth) || !isValidComponentLimit(maxHeight)) {
    errors.push(
      'Maximum component width and height must be whole numbers between 1 and 5.',
    )
  }
  for (const { id, name } of COLORS) {
    const rule = settings.colorRules?.[id]
    if (!isValidColorRule(rule)) {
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
  let cellsLeft = totalArea

  while (cellsLeft > 0) {
    let anchor = 0
    if (scanColumns) {
      let found = false
      for (let x = 0; x < width && !found; x++) {
        for (let y = 0; y < height; y++) {
          if (!grid[y * width + x]) {
            anchor = y * width + x
            found = true
            break
          }
        }
      }
    } else while (grid[anchor]) anchor++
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
        // Inspect every occupied cell along all four edges, including neighbors
        // below or to the right of a gap in a partially completed tiling.
        const contacts = new Uint8Array(5)
        const contact = (index: number) => {
          if (grid[index]) contacts[grid[index] - 1]++
        }
        for (let dx = 0; dx < w; dx++) {
          if (y > 0) contact((y - 1) * width + x + dx)
          if (y + h < height) contact((y + h) * width + x + dx)
        }
        for (let dy = 0; dy < h; dy++) {
          if (x > 0) contact((y + dy) * width + x - 1)
          if (x + w < width) contact((y + dy) * width + x + w)
        }
        const contactCount = contacts.reduce((sum, count) => sum + count, 0)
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

/** Allocate one color budget, then compose it with the selected seeded planner. */
export function generateDesign(settings: GeneratorSettings): GenerationResult {
  const errors = validateSettings(settings)
  if (errors.length) return { error: errors.join(' '), warnings: [] }

  const random = randomFromSeed(settings.seed)
  const targets = allocateCells(settings, random)
  const { width, height } = settings
  const { maxWidth, maxHeight } = getComponentLimits(settings)
  const mode = settings.mode ?? 'balanced'
  const avoidAdjacentColors = settings.avoidAdjacentColors ?? true
  const avoidAdjacentTextures = settings.avoidAdjacentTextures ?? false
  const activeColors = COLOR_IDS.filter((color) => targets[color] > 0).length
  const attempts =
    !avoidAdjacentColors || activeColors <= 1
      ? 1
      : width * height <= 25
        ? 6
        : 14
  let best: WallComponent[] = []
  let bestScore = Infinity
  if (mode === 'mondrian') {
    best = generateMondrianComponents(width, height, targets, random, settings)
  } else {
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
  }
  const flipX = random() < 0.5
  const flipY = random() < 0.5
  // Keep the texture stream separate so adding surfaces never changes the
  // composition, color quotas, or legacy seed output.
  const textureRandom = randomFromSeed(`textures:${settings.seed}`)
  const texturesEnabled = settings.texturesEnabled ?? false
  const components = texturesEnabled
    ? assignTextureAreas(best, settings, textureRandom, avoidAdjacentTextures)
    : best.map((component) => ({ ...component, texture: 'smooth' as const }))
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
      textureRules: structuredClone(
        settings.textureRules ?? DEFAULT_TEXTURE_RULES,
      ),
      components: components.map((component) => ({
        ...component,
        x: flipX ? width - component.x - component.width : component.x,
        y: flipY ? height - component.y - component.height : component.y,
      })),
      seed: settings.seed,
    },
    warnings: [],
  }
}
