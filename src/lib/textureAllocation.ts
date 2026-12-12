import { assignTextures, sharedEdgeLength } from './adjacency'
import { hasValidAreaRules, roundAreaRules } from './areaRules'
import { isValidGrid } from './gridLimits'
import {
  DEFAULT_TEXTURE_RULES,
  TEXTURES,
  type ColorRule,
  type GenerationMode,
  type TextureId,
  type WallComponent,
} from './types'

type TextureRules = Record<TextureId, ColorRule>
type TextureBounds = Record<TextureId, [number, number]>
const TEXTURE_IDS = TEXTURES.map(({ id }) => id)
export interface TextureAreaSettings {
  mode?: GenerationMode
  width: number
  height: number
  textureRules?: TextureRules
}

export function isValidTextureRules(value: unknown): value is TextureRules {
  return hasValidAreaRules(value, TEXTURE_IDS)
}

function getTextureRules(settings: TextureAreaSettings): TextureRules {
  return settings.textureRules === undefined
    ? DEFAULT_TEXTURE_RULES
    : settings.textureRules
}

/** Use the same whole-unit rounding and palette-order ties as color limits. */
export function getTextureUnitBounds(
  settings: TextureAreaSettings,
): TextureBounds {
  const rules = getTextureRules(settings)
  if (
    !isValidGrid(settings.width, settings.height) ||
    !isValidTextureRules(rules)
  )
    return roundAreaRules(TEXTURE_IDS, 0)
  return roundAreaRules(TEXTURE_IDS, settings.width * settings.height, rules)
}

/** Call when textures are enabled; disabled finishes do not constrain a wall. */
export function validateTextureSettings(
  settings: TextureAreaSettings,
): string[] {
  const rules = getTextureRules(settings)
  if (!isValidTextureRules(rules))
    return [
      'Every texture needs a minimum and maximum between 0% and 100%, with minimum ≤ maximum.',
    ]
  // The generator reports invalid canvas dimensions separately.
  if (!isValidGrid(settings.width, settings.height)) return []
  const area = settings.width * settings.height
  const bounds = getTextureUnitBounds(settings)
  const positive = TEXTURES.filter(({ id }) => rules[id].min > 0).length
  const minimum = TEXTURES.reduce((sum, { id }) => sum + bounds[id][0], 0)
  const maximum = TEXTURES.reduce((sum, { id }) => sum + bounds[id][1], 0)
  if (settings.mode === 'kit' && maximum >= area) return []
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
  const cellsLeft =
    settings.width * settings.height -
    TEXTURES.reduce((sum, { id }) => sum + remaining[id], 0)
  for (let cell = 0; cell < cellsLeft; cell++) {
    const capacity = TEXTURES.reduce(
      (sum, { id }) => sum + bounds[id][1] - remaining[id],
      0,
    )
    let pick = random() * capacity
    const selected = TEXTURE_IDS.find(
      (id) => (pick -= bounds[id][1] - remaining[id]) < 0,
    )
    if (selected === undefined)
      throw new Error('Unable to assign the remaining texture area.')
    remaining[selected]++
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
  if (errors.length || !isValidGrid(settings.width, settings.height))
    throw new Error(
      errors.join(' ') || 'Texture allocation requires a valid grid.',
    )
  const { width, height } = settings
  if (
    components.length > width * height ||
    components.some(
      (tile) =>
        !isValidGrid(tile.width, tile.height) ||
        !Number.isInteger(tile.x) ||
        !Number.isInteger(tile.y) ||
        tile.x < 0 ||
        tile.y < 0 ||
        tile.x + tile.width > width ||
        tile.y + tile.height > height,
    )
  )
    throw new Error('Texture allocation requires bounded component geometry.')

  const rules = getTextureRules(settings)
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
      const chosen = choices.find(({ id }) => (pick -= remaining[id]) < 0)
      if (!chosen)
        throw new Error('Unable to select a texture for the component.')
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
