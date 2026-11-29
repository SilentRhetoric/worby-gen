import { assignTextures, sharedEdgeLength } from './adjacency'
import {
  DEFAULT_TEXTURE_RULES,
  TEXTURES,
  type ColorRule,
  type TextureId,
  type WallComponent,
} from './types'

type TextureRules = Record<TextureId, ColorRule>
type TextureBounds = Record<TextureId, [number, number]>
export interface TextureAreaSettings {
  width: number
  height: number
  textureRules?: TextureRules
}

function validGrid({ width, height }: TextureAreaSettings): boolean {
  return [width, height].every(
    (value) => Number.isInteger(value) && value >= 1 && value <= 20,
  )
}

export function isValidTextureRules(value: unknown): value is TextureRules {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const rules = value as Partial<TextureRules>
  return TEXTURES.every(({ id }) => {
    const rule = rules[id]
    return (
      rule !== null &&
      typeof rule === 'object' &&
      !Array.isArray(rule) &&
      typeof rule.min === 'number' &&
      typeof rule.max === 'number' &&
      Number.isFinite(rule.min) &&
      Number.isFinite(rule.max) &&
      rule.min >= 0 &&
      rule.max <= 100 &&
      rule.min <= rule.max
    )
  })
}

/** Use the same whole-unit rounding and palette-order ties as color limits. */
export function getTextureUnitBounds(
  settings: TextureAreaSettings,
): TextureBounds {
  const bounds = Object.fromEntries(
    TEXTURES.map(({ id }) => [id, [0, 0]]),
  ) as TextureBounds
  const rules =
    settings.textureRules === undefined
      ? DEFAULT_TEXTURE_RULES
      : settings.textureRules
  if (!validGrid(settings) || !isValidTextureRules(rules)) return bounds
  const area = settings.width * settings.height
  for (const { id } of TEXTURES) {
    const round = (percentage: number) =>
      percentage === 0
        ? 0
        : Math.max(1, Math.ceil((percentage * area) / 100 - 1e-9))
    bounds[id] = [round(rules[id].min), round(rules[id].max)]
  }
  const reduceLargest = (bound: 0 | 1) => {
    let total = TEXTURES.reduce((sum, { id }) => sum + bounds[id][bound], 0)
    while (total > area) {
      let largest: TextureId | undefined
      for (const { id } of TEXTURES) {
        const positiveFloor = rules[id][bound === 0 ? 'min' : 'max'] > 0 ? 1 : 0
        const floor =
          bound === 0 ? positiveFloor : Math.max(bounds[id][0], positiveFloor)
        if (
          bounds[id][bound] > floor &&
          (largest === undefined || bounds[id][bound] > bounds[largest][bound])
        )
          largest = id
      }
      if (largest === undefined) break
      bounds[largest][bound]--
      if (bound === 0 && rules[largest].min === rules[largest].max)
        bounds[largest][1]--
      total--
    }
  }
  reduceLargest(0)
  if (TEXTURES.reduce((sum, { id }) => sum + rules[id].max, 0) <= 100 + 1e-9)
    reduceLargest(1)
  return bounds
}

/** Call when textures are enabled; disabled finishes do not constrain a wall. */
export function validateTextureSettings(
  settings: TextureAreaSettings,
): string[] {
  const rules =
    settings.textureRules === undefined
      ? DEFAULT_TEXTURE_RULES
      : settings.textureRules
  if (!isValidTextureRules(rules))
    return [
      'Every texture needs a minimum and maximum between 0% and 100%, with minimum ≤ maximum.',
    ]
  // The generator reports invalid canvas dimensions separately.
  if (!validGrid(settings)) return []
  const area = settings.width * settings.height
  const bounds = getTextureUnitBounds(settings)
  const positive = TEXTURES.filter(({ id }) => rules[id].min > 0).length
  const minimum = TEXTURES.reduce((sum, { id }) => sum + bounds[id][0], 0)
  const maximum = TEXTURES.reduce((sum, { id }) => sum + bounds[id][1], 0)
  if (positive > area)
    return [
      `The ${positive} textures with positive minimums need at least ${positive} units, but the grid has ${area} units. Set a texture minimum to 0% or increase the grid.`,
    ]
  if (minimum > area)
    return [
      `The rounded texture minimums require ${minimum} units, but the grid has ${area} units. Lower a texture minimum or increase the grid.`,
    ]
  if (maximum < area)
    return [
      `The rounded texture maximums allow only ${maximum} units, but the grid has ${area} units. Raise a texture maximum to fill the grid.`,
    ]
  return []
}

function allocateTargets(
  settings: TextureAreaSettings,
  random: () => number,
): Record<TextureId, number> {
  const bounds = getTextureUnitBounds(settings)
  const remaining = Object.fromEntries(
    TEXTURES.map(({ id }) => [id, bounds[id][0]]),
  ) as Record<TextureId, number>
  let cellsLeft =
    settings.width * settings.height -
    TEXTURES.reduce((sum, { id }) => sum + remaining[id], 0)
  while (cellsLeft > 0) {
    const capacity = TEXTURES.reduce(
      (sum, { id }) => sum + bounds[id][1] - remaining[id],
      0,
    )
    let pick = random() * capacity
    for (const { id } of TEXTURES) {
      pick -= bounds[id][1] - remaining[id]
      if (pick < 0) {
        remaining[id]++
        cellsLeft--
        break
      }
    }
  }
  return remaining
}

/**
 * Texture quotas count unit area, so a color tile may need smaller printable
 * rectangles. Subdivision keeps its color and never exceeds its original size.
 * Unbounded rules retain the original layout and seeded texture sequence.
 */
export function assignTextureAreas(
  components: readonly WallComponent[],
  settings: TextureAreaSettings,
  random: () => number,
  avoidAdjacentTextures: boolean,
): WallComponent[] {
  const errors = validateTextureSettings(settings)
  if (errors.length || !validGrid(settings))
    throw new Error(
      errors.join(' ') || 'Texture allocation requires a valid grid.',
    )
  const rules =
    settings.textureRules === undefined
      ? DEFAULT_TEXTURE_RULES
      : settings.textureRules
  if (TEXTURES.every(({ id }) => rules[id].min === 0 && rules[id].max === 100))
    return assignTextures(components, random, avoidAdjacentTextures)

  const remaining = allocateTargets(settings, random)
  const textured: WallComponent[] = []
  const reservedIds = new Set(components.map(({ id }) => id))
  let nextId = 1
  const uniqueId = () => {
    let id: string
    do id = `component-texture-${nextId++}`
    while (reservedIds.has(id))
    reservedIds.add(id)
    return id
  }
  for (const component of components) {
    const pending = [{ ...component }]
    while (pending.length) {
      const rectangle = pending.pop()!
      const area = rectangle.width * rectangle.height
      const whole = TEXTURES.filter(({ id }) => remaining[id] >= area)
      const feasible = whole.length
        ? whole
        : TEXTURES.filter(({ id }) => remaining[id] > 0)
      const candidates = feasible.map(({ id }) => {
        let pieceWidth = rectangle.width
        let pieceHeight = rectangle.height
        if (remaining[id] < area) {
          let largest = 0
          for (let height = 1; height <= rectangle.height; height++) {
            const width = Math.min(
              rectangle.width,
              Math.floor(remaining[id] / height),
            )
            if (width * height > largest) {
              largest = width * height
              pieceWidth = width
              pieceHeight = height
            }
          }
        }
        const piece = { ...rectangle, width: pieceWidth, height: pieceHeight }
        const contacts = avoidAdjacentTextures
          ? textured.reduce(
              (sum, neighbor) =>
                sum +
                (neighbor.texture === id
                  ? sharedEdgeLength(piece, neighbor)
                  : 0),
              0,
            )
          : 0
        return { id, piece, contacts }
      })
      if (!candidates.length)
        throw new Error(
          'The texture budgets cannot cover the supplied components.',
        )
      const minimum = Math.min(...candidates.map(({ contacts }) => contacts))
      const choices = candidates.filter(({ contacts }) => contacts === minimum)
      let pick =
        random() * choices.reduce((sum, { id }) => sum + remaining[id], 0)
      const chosen = choices.find(({ id }) => (pick -= remaining[id]) < 0)!
      const { piece, id: texture } = chosen
      const unchanged =
        piece.x === component.x &&
        piece.y === component.y &&
        piece.width === component.width &&
        piece.height === component.height
      textured.push({
        ...piece,
        id: unchanged ? component.id : uniqueId(),
        texture,
      })
      remaining[texture] -= piece.width * piece.height
      if (piece.width < rectangle.width)
        pending.push({
          ...rectangle,
          x: rectangle.x + piece.width,
          width: rectangle.width - piece.width,
          height: piece.height,
        })
      if (piece.height < rectangle.height)
        pending.push({
          ...rectangle,
          y: rectangle.y + piece.height,
          height: rectangle.height - piece.height,
        })
    }
  }
  if (TEXTURES.some(({ id }) => remaining[id] !== 0))
    throw new Error('The supplied components do not cover the texture budgets.')
  return textured
}
