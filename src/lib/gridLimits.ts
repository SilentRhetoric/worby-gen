export const MAX_GRID_DIMENSION = 20

export function isValidGridDimension(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_GRID_DIMENSION
  )
}

export function isValidGrid(width: unknown, height: unknown): boolean {
  return isValidGridDimension(width) && isValidGridDimension(height)
}
