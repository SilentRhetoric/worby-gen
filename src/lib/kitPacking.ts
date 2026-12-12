import { KIT_SIZES, type KitCounts } from './kit'

interface Tile {
  x: number
  y: number
  width: number
  height: number
}

// Bound work and memory by states, not time, so the same seed replays even on
// slower devices. Exhausting the budget is distinct from proving no fit.
const SEARCH_BUDGETS = [...Array<number>(48).fill(500), 4_000, 32_000]

/** Check the maximum imbalance the tiles could cover on a striped board. */
function failsGridChecks(width: number, height: number, counts: KitCounts) {
  for (const step of [2, 3, 4]) {
    // A repeating stripe (+−, +0−, or ++−−) sums to zero every period.
    // The maximum absolute sum in any span is attained at the origin.
    // Multiply the two axes to get a checkerboard independent of tile rotation.
    const imbalance = (length: number) =>
      Math.min(length % step, step - (length % step))
    let maxImbalance = 0
    for (const tile of KIT_SIZES) {
      const count = counts[tile.id]
      maxImbalance += count * imbalance(tile.width) * imbalance(tile.height)
    }
    if (maxImbalance < imbalance(width) * imbalance(height)) return true
  }
  return false
}

// Each step × step block must cross one of every step columns. In those
// columns the remaining height must hold all such blocks, in either rotation.
const blockCounts = [4, 3, 2].map((step) => ({
  step,
  blocks: KIT_SIZES.map(
    ({ width, height }) => Math.floor(width / step) * Math.floor(height / step),
  ),
}))

function hasCapacity(skyline: number[], rows: number, remaining: number[]) {
  for (const { step, blocks } of blockCounts) {
    let needed = 0
    for (let i = 0; i < blocks.length; i++) needed += remaining[i] * blocks[i]
    if (!needed) continue
    for (let offset = 0; offset < step; offset++) {
      let available = 0
      for (let x = offset; x < skyline.length; x += step) {
        available += Math.floor((rows - skyline[x]) / step)
      }
      if (available < needed) return false
    }
  }
  return true
}

// Favor exact fits and avoid slivers that depend on scarce one-unit tiles.
function fitWeight(spaceLeft: number) {
  return spaceLeft === 0 ? 1.5 : spaceLeft === 1 ? 0.6 : 1
}

/** Exact cover of a validated, area-matched inventory, allowing quarter turns. */
export function packKit(
  width: number,
  height: number,
  counts: KitCounts,
  random: () => number,
): Tile[] | 'impossible' | 'limit' {
  if (failsGridChecks(width, height, counts)) return 'impossible'
  // Use the shorter dimension for the skyline to reduce the search space.
  const columns = Math.min(width, height)
  const rows = Math.max(width, height)
  const skyline = Array<number>(columns).fill(0)
  const remaining = KIT_SIZES.map(({ id }) => counts[id])
  const shapes = KIT_SIZES.flatMap(({ width, height }, index) => {
    const upright = { width, height, index }
    return width === height
      ? [upright]
      : [upright, { width: height, height: width, index }]
  })
  const placed: Tile[] = []
  const failed = new Set<string>()
  let budget = 0
  let alignEdges = false

  function search(): boolean {
    if (--budget < 0) return false
    const key = String.fromCharCode(...skyline, ...remaining)
    if (failed.has(key)) return false
    if (!hasCapacity(skyline, rows, remaining)) return false

    // In a local valley, the first empty cell has occupied neighbors above
    // and to its left (or edges). It must be the corner of a remaining tile.
    // Choose the smallest such gap to constrain the branching factor.
    let x = 0
    let y = 0
    let gap = Infinity
    for (let start = 0; start < columns;) {
      const top = skyline[start]
      let end = start + 1
      while (skyline[end] === top) end++
      if (
        top < rows &&
        (start === 0 || skyline[start - 1] > top) &&
        (end === columns || skyline[end] > top) &&
        end - start < gap
      ) {
        x = start
        y = top
        gap = end - start
      }
      start = end
    }
    if (gap === Infinity) return true

    // Both the rest of this gap and the space below the tile must admit
    // at least the smallest remaining side. KIT_SIZES lists long sides first.
    const minSide = KIT_SIZES.reduce(
      (min, tile, i) => (remaining[i] ? Math.min(min, tile.height) : min),
      Infinity,
    )
    // Prioritize large pieces while giving abundant smaller pieces a chance
    // to appear throughout the layout, instead of only along the last edge.
    const choices = shapes
      .filter((shape) => {
        const right = gap - shape.width
        const below = rows - y - shape.height
        return (
          remaining[shape.index] > 0 &&
          (right === 0 || right >= minSide) &&
          (below === 0 || below >= minSide)
        )
      })
      .map((shape) => ({
        ...shape,
        priority:
          shape.width *
          shape.height *
          remaining[shape.index] ** 0.75 *
          fitWeight(gap - shape.width) *
          fitWeight(rows - y - shape.height) *
          (alignEdges && skyline[x - 1] === y + shape.height ? 4 : 1) *
          (0.1 + random()),
      }))
      .sort((a, b) => b.priority - a.priority)
    for (const { width, height, index } of choices) {
      skyline.fill(y + height, x, x + width)
      remaining[index]--
      placed.push({ x, y, width, height })
      if (search()) return true
      placed.pop()
      remaining[index]++
      skyline.fill(y, x, x + width)
      if (budget < 0) return false
    }
    failed.add(key)
    return false
  }

  // Retry with fresh priorities before spending the full budget deep in
  // one unlucky branch. Proven failures remain valid across restarts.
  for (const [attempt, limit] of SEARCH_BUDGETS.entries()) {
    budget = limit
    alignEdges = attempt % 2 === 1
    if (search())
      return width <= height
        ? placed
        : placed.map(({ x, y, width, height }) => ({
            x: y,
            y: x,
            width: height,
            height: width,
          }))
    if (budget >= 0) return 'impossible'
  }
  return 'limit'
}
