import { isValidGrid, MAX_GRID_DIMENSION } from './gridLimits'
import { COLORS, type ColorId, type WallComponent } from './types'

/** Rectangular tiles can be turned, so each size has only one inventory entry. */
export const KIT_SIZES = [
  { id: '4x4', width: 4, height: 4 },
  { id: '4x3', width: 4, height: 3 },
  { id: '3x3', width: 3, height: 3 },
  { id: '4x2', width: 4, height: 2 },
  { id: '3x2', width: 3, height: 2 },
  { id: '4x1', width: 4, height: 1 },
  { id: '2x2', width: 2, height: 2 },
  { id: '3x1', width: 3, height: 1 },
  { id: '2x1', width: 2, height: 1 },
  { id: '1x1', width: 1, height: 1 },
] as const

export type KitSizeId = (typeof KIT_SIZES)[number]['id']
export type KitCounts = Record<KitSizeId, number>
export type ColorKit = Record<ColorId, KitCounts>
export const EMPTY_KIT = Object.fromEntries(
  KIT_SIZES.map(({ id }) => [id, 0]),
) as KitCounts
export const EMPTY_COLOR_KIT = Object.fromEntries(
  COLORS.map(({ id }) => [id, { ...EMPTY_KIT }]),
) as ColorKit
export const MAX_KIT_COUNT = MAX_GRID_DIMENSION ** 2
export const MAX_KIT_DIMENSION = Math.max(
  ...KIT_SIZES.map(({ width }) => width),
)

/** Finite drafts can be saved while editing. Only validated counts reach the solver. */
export function isKitDraft(value: unknown): value is KitCounts {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const counts = value as Record<string, unknown>
  return (
    Object.keys(counts).length === KIT_SIZES.length &&
    KIT_SIZES.every(
      ({ id }) => Object.hasOwn(counts, id) && Number.isFinite(counts[id]),
    )
  )
}

export function isValidKitCounts(value: unknown): value is KitCounts {
  return (
    isKitDraft(value) &&
    KIT_SIZES.every(
      ({ id }) =>
        Number.isInteger(value[id]) &&
        value[id] >= 0 &&
        value[id] <= MAX_KIT_COUNT,
    )
  )
}

export function isColorKitDraft(value: unknown): value is ColorKit {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return (
    Object.keys(value).length === COLORS.length &&
    COLORS.every(
      ({ id }) =>
        Object.hasOwn(value, id) &&
        isKitDraft((value as Record<string, unknown>)[id]),
    )
  )
}

export function getKitSize(width: number, height: number) {
  return KIT_SIZES.find(
    (size) =>
      size.width === Math.max(width, height) &&
      size.height === Math.min(width, height),
  )
}

/** Packing depends only on dimensions. Colors can be assigned to matching slots afterward. */
export function kitTotals(kit: ColorKit): KitCounts {
  const counts = { ...EMPTY_KIT }
  for (const { id: color } of COLORS)
    for (const { id } of KIT_SIZES) counts[id] += kit[color][id]
  return counts
}

export function sameKit(a?: ColorKit, b?: ColorKit): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return COLORS.every(({ id: color }) =>
    KIT_SIZES.every(({ id }) => a[color][id] === b[color][id]),
  )
}

export function kitMatches(
  kit: ColorKit,
  components: readonly WallComponent[],
): boolean {
  const actual = structuredClone(EMPTY_COLOR_KIT)
  for (const { width, height, color } of components) {
    const size = getKitSize(width, height)
    if (!size) return false
    actual[color][size.id]++
  }
  return sameKit(kit, actual)
}

export function kitArea(counts: KitCounts): number {
  return KIT_SIZES.reduce(
    (total, { id, width, height }) => total + counts[id] * width * height,
    0,
  )
}

export function validateKit(
  width: number,
  height: number,
  kit: unknown,
): string | undefined {
  if (!isColorKitDraft(kit))
    return `Enter a whole number from 0 to ${MAX_KIT_COUNT} for each tile size and color.`
  for (const { id, name } of COLORS) {
    if (!isValidKitCounts(kit[id]))
      return `Enter a whole number from 0 to ${MAX_KIT_COUNT} for each ${name.toLowerCase()} tile size.`
  }
  if (!isValidGrid(width, height)) return
  const counts = kitTotals(kit)
  const difference = width * height - kitArea(counts)
  if (difference !== 0) {
    const units = Math.abs(difference) === 1 ? 'unit' : 'units'
    return difference > 0
      ? `The kit needs ${difference} more grid ${units} to fill the canvas.`
      : `The kit exceeds the canvas by ${-difference} grid ${units}.`
  }
  const oversized = KIT_SIZES.find(
    (size) =>
      counts[size.id] > 0 &&
      (size.width > Math.max(width, height) ||
        size.height > Math.min(width, height)),
  )
  if (oversized)
    return `A ${oversized.width} × ${oversized.height} tile cannot fit on a ${width} × ${height} canvas in either orientation.`
}
